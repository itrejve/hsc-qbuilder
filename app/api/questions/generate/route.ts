import { connection, NextResponse, type NextRequest } from "next/server";

// Runs on Node.js runtime by default under Next.js 16 `cacheComponents` (explicit `export const runtime` is disallowed).
// Vercel Hobby/default safe limit (60s). On Vercel Pro / Fluid Compute where longer durations are allowed, this can be raised to 180.
export const maxDuration = 60;
import type { PostgrestError } from "@supabase/supabase-js";
import { AiClientError } from "@/lib/ai/client";
import {
  isDiagramAllowedForQuestion,
  runQuestionGenerationPipeline,
} from "@/lib/ai/pipeline";
import type {
  GeneratedQuestionItem,
  QuestionSlotRequest,
} from "@/lib/ai/prompts";
import { estimateGenerationCredits } from "@/lib/config/cost";
import { getEffectiveCostConfig } from "@/lib/supabase/settings";
import { evaluateGenerationAccess } from "@/lib/types/billing";
import {
  expandChapterDistributionToSlots,
  getHscPaperPattern,
  parseChapterDistributionPlan,
} from "@/lib/config/hsc-pattern";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  computeRemainingCredits,
  deductUserCredits,
  getUserProfileAdmin,
} from "@/lib/supabase/credits";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  createQuestionBuilderSchema,
  resolveEffectiveSettings,
  type DifficultyTier,
  type QuestionBuilderPayload,
} from "@/lib/types/question";

interface CachedQuestionRow {
  id: string;
  question_type?: string | null;
  difficulty_tier?: DifficultyTier | null;
  style_tag?: string | null;
  sub_difficulty_json?: GeneratedQuestionItem["sub_difficulty_json"];
  programming_lang?: string | null;
  stimulus_text?: string | null;
  stimulus_meta?: Record<string, unknown> | null;
  prompt_data?: GeneratedQuestionItem["prompt_data"];
  answer_data?: GeneratedQuestionItem["answer_data"];
  verification_status?: "ai_verified" | "program_verified" | "needs_review";
  verification_notes?: string | null;
  usage_count?: number | null;
}

interface CombinedQuestionEntry {
  item: GeneratedQuestionItem;
  sourceCacheId: string | null;
  stimulusMeta: Record<string, unknown>;
}

const DIFFICULTY_RANK: Record<DifficultyTier, number> = {
  easy: 1,
  medium: 2,
  hard_unconventional: 3,
};

// Per-user sliding-window rate limiter (max 8 generation requests per 5 minutes)
const GEN_RATE_WINDOW_MS = 5 * 60 * 1000;
const GEN_MAX_PER_WINDOW = 8;
const userGenTimestamps = new Map<string, number[]>();

function isGenerationRateLimited(userId: string): boolean {
  const now = Date.now();
  const recent = (userGenTimestamps.get(userId) ?? []).filter(
    (ts) => now - ts < GEN_RATE_WINDOW_MS
  );
  if (recent.length >= GEN_MAX_PER_WINDOW) {
    userGenTimestamps.set(userId, recent);
    return true;
  }
  recent.push(now);
  userGenTimestamps.set(userId, recent);
  return false;
}

function logAndFormatDbError(
  context: string,
  baseMessageBn: string,
  error: PostgrestError | null
): string {
  if (error) {
    console.error(`[Supabase Error] ${context}:`, {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
    if (process.env.NODE_ENV !== "production") {
      return `${baseMessageBn} [${error.code ?? "DB_ERR"}: ${error.message}]`;
    }
  }
  return baseMessageBn;
}

function buildSlotRequests(
  payload: QuestionBuilderPayload
): QuestionSlotRequest[] {
  const slots: QuestionSlotRequest[] = [];
  let idx = 0;

  if (
    (payload.format_type === "MCQ" || payload.format_type === "MIXED") &&
    payload.mcq_config
  ) {
    const pushMcq = (count: number, tier: DifficultyTier) => {
      for (let i = 0; i < count; i++) {
        slots.push({
          slot_index: idx++,
          question_type: "MCQ",
          difficulty_tier: tier,
          style_tag:
            payload.design_controls.clue_stealth === "hidden"
              ? "hidden_clue"
              : payload.design_controls.novelty_mode === "unconventional"
                ? "unconventional"
                : "standard",
          sub_difficulty_json: null,
          programming_lang: payload.programming_lang,
        });
      }
    };

    pushMcq(payload.mcq_config.easy, "easy");
    pushMcq(payload.mcq_config.medium, "medium");
    pushMcq(payload.mcq_config.hard_unconventional, "hard_unconventional");
  }

  if (
    (payload.format_type === "CQ" || payload.format_type === "MIXED") &&
    payload.cq_config
  ) {
    const pattern = getHscPaperPattern(payload.paper_subject);
    const cqStructure =
      payload.cq_config.cq_structure ?? pattern.default_cq_structure;

    for (const cqSlot of payload.cq_config.slots) {
      slots.push({
        slot_index: idx++,
        question_type: "CQ",
        difficulty_tier: cqSlot.difficulty_tier,
        style_tag: cqSlot.style_tag,
        sub_difficulty_json: payload.cq_config.per_subpart_difficulty
          ? (cqSlot.subparts ?? null)
          : null,
        programming_lang: payload.programming_lang,
        section: pattern.is_higher_math
          ? (cqSlot.section ?? "ক-বিভাগ")
          : undefined,
        cq_structure: cqStructure,
      });
    }
  }

  if (payload.format_type === "GRAMMAR") {
    slots.push({
      slot_index: idx++,
      question_type: "GRAMMAR",
      difficulty_tier:
        payload.design_controls.novelty_mode === "admission_leaning"
          ? "hard_unconventional"
          : "medium",
      style_tag:
        payload.design_controls.novelty_mode === "unconventional"
          ? "unconventional"
          : "standard",
      sub_difficulty_json: null,
      programming_lang: "none",
    });
  }

  return slots;
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function orderQuestions(
  entries: CombinedQuestionEntry[],
  payload: QuestionBuilderPayload
): CombinedQuestionEntry[] {
  const mcqs = entries.filter((e) => e.item.question_type === "MCQ");
  const others = entries.filter((e) => e.item.question_type !== "MCQ");

  // Group shared_group_id MCQs into atomic blocks so pairs never split during sort/shuffle
  const blocks: CombinedQuestionEntry[][] = [];
  const groupedIndices = new Set<number>();

  for (let i = 0; i < mcqs.length; i++) {
    if (groupedIndices.has(i)) continue;
    const gid =
      typeof mcqs[i].stimulusMeta?.shared_group_id === "string"
        ? (mcqs[i].stimulusMeta.shared_group_id as string)
        : null;
    if (gid) {
      const group: CombinedQuestionEntry[] = [];
      for (let j = i; j < mcqs.length; j++) {
        if (mcqs[j].stimulusMeta?.shared_group_id === gid) {
          group.push(mcqs[j]);
          groupedIndices.add(j);
        }
      }
      blocks.push(group);
    } else {
      blocks.push([mcqs[i]]);
      groupedIndices.add(i);
    }
  }

  const orderedBlocks =
    payload.mcq_config?.order_mode === "shuffle"
      ? shuffleArray(blocks)
      : [...blocks].sort((a, b) => {
          // Keep shared-stem blocks at the end of the MCQ section (standard HSC board style)
          const aShared = a.length > 1 ? 1 : 0;
          const bShared = b.length > 1 ? 1 : 0;
          if (aShared !== bShared) return aShared - bShared;
          return (
            DIFFICULTY_RANK[a[0].item.difficulty_tier] -
            DIFFICULTY_RANK[b[0].item.difficulty_tier]
          );
        });

  const orderedMcqs = orderedBlocks.flat();
  const finalList = [...orderedMcqs, ...others];

  // Update group_label with exact 1-based question numbers after ordering
  const positionsByGroup = new Map<string, number[]>();
  finalList.forEach((entry, idx) => {
    const gid =
      typeof entry.stimulusMeta?.shared_group_id === "string"
        ? (entry.stimulusMeta.shared_group_id as string)
        : null;
    if (gid) {
      const arr = positionsByGroup.get(gid) ?? [];
      arr.push(idx + 1);
      positionsByGroup.set(gid, arr);
    }
  });

  for (const entry of finalList) {
    const gid =
      typeof entry.stimulusMeta?.shared_group_id === "string"
        ? (entry.stimulusMeta.shared_group_id as string)
        : null;
    if (gid) {
      const nums = positionsByGroup.get(gid) ?? [];
      if (nums.length >= 2) {
        entry.stimulusMeta = {
          ...entry.stimulusMeta,
          group_label: `নিচের উদ্দীপকের আলোকে ${nums[0]} ও ${nums[nums.length - 1]} নং প্রশ্নের উত্তর দাও:`,
        };
      }
    }
  }

  return finalList;
}

export async function POST(request: NextRequest) {
  await connection();
  const startedAtMs = Date.now();
  let logUserId: string | null = null;
  let logSubjectGroup: string | null = null;
  let logPaperSubject: string | null = null;
  let logFormatType: string | null = null;

  const recordGenerationLog = async (entry: {
    status: "success" | "failed";
    http_status: number;
    set_id?: string | null;
    credits_charged?: number;
    error_summary?: string | null;
  }) => {
    try {
      const admin = getSupabaseAdminClient();
      await admin.from("generation_logs").insert({
        user_id: logUserId,
        set_id: entry.set_id ?? null,
        subject_group: logSubjectGroup,
        paper_subject: logPaperSubject,
        format_type: logFormatType,
        model_used: (process.env.AI_MODEL_CHEAP ?? "").trim() || null,
        status: entry.status,
        http_status: entry.http_status,
        latency_ms: Math.max(0, Date.now() - startedAtMs),
        credits_charged: entry.credits_charged ?? 0,
        error_summary: entry.error_summary
          ? entry.error_summary.slice(0, 240)
          : null,
      });
    } catch {
      // Ignore if generation_logs table is not created yet
    }
  };

  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "অনুগ্রহ করে প্রথমে লগইন করুন।" },
        { status: 401 }
      );
    }
    logUserId = user.id;

    if (isGenerationRateLimited(user.id)) {
      return NextResponse.json(
        {
          error:
            "অনেকগুলো প্রশ্নপত্র একসাথে তৈরি করার চেষ্টা করা হয়েছে। অনুগ্রহ করে কয়েক মিনিট পর আবার চেষ্টা করুন।",
        },
        { status: 429 }
      );
    }

    const rawBody = await request.json().catch(() => null);
    if (!rawBody || typeof rawBody !== "object") {
      return NextResponse.json(
        { error: "রিকোয়েস্ট ডেটা সঠিক নয়।" },
        { status: 400 }
      );
    }

    const { costConfig, settings } = await getEffectiveCostConfig();
    const schema = createQuestionBuilderSchema({
      maxMcq: costConfig.MAX_MCQ_PER_REQUEST,
      maxCq: costConfig.MAX_CQ_PER_REQUEST,
    });

    const parsed = schema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ??
            "প্রশ্নপত্রের কনফিগারেশন সঠিক নয়।",
          details: parsed.error.issues.map((issue) => issue.message),
        },
        { status: 400 }
      );
    }

    const payload = parsed.data;
    logSubjectGroup = payload.subject_group;
    logPaperSubject = payload.paper_subject;
    logFormatType = payload.format_type;
    const effectiveSettings = resolveEffectiveSettings(payload);
    const paperPattern = getHscPaperPattern(payload.paper_subject);
    let resolvedChapterPlan = payload.chapter_plan;
    if (
      (!resolvedChapterPlan || resolvedChapterPlan.length === 0) &&
      (payload.format_type === "CQ" || payload.format_type === "MIXED") &&
      payload.cq_config &&
      payload.cq_config.total > 0
    ) {
      const parsedPlan = parseChapterDistributionPlan(
        payload.design_controls.custom_instruction,
        payload.design_controls.source_text,
        paperPattern.chapters?.length ?? 12
      );
      const parsedSum = parsedPlan.reduce((a, b) => a + b.count, 0);
      if (parsedSum === payload.cq_config.total) {
        resolvedChapterPlan = expandChapterDistributionToSlots(
          parsedPlan,
          paperPattern.chapters ?? []
        );
      }
    }

    const effectivePayload: QuestionBuilderPayload = {
      ...payload,
      diagram_mode: effectiveSettings.diagram_mode,
      board_mcq_pattern: effectiveSettings.board_mcq_pattern,
      allow_tables: effectiveSettings.allow_tables,
      ...(resolvedChapterPlan && resolvedChapterPlan.length > 0
        ? { chapter_plan: resolvedChapterPlan }
        : {}),
    };

    const profile = await getUserProfileAdmin(user.id);
    if (!profile) {
      return NextResponse.json(
        { error: "আপনার প্রোফাইল পাওয়া যায়নি। অনুগ্রহ করে আবার লগইন করুন।" },
        { status: 404 }
      );
    }

    const accessCheck = evaluateGenerationAccess(profile, settings.maintenance_mode);
    if (!accessCheck.allowed) {
      return NextResponse.json(
        { error: accessCheck.reason },
        { status: accessCheck.status }
      );
    }

    const remainingBefore = computeRemainingCredits(profile);
    const slots = buildSlotRequests(effectivePayload);
    if (slots.length === 0) {
      return NextResponse.json(
        { error: "কমপক্ষে ১টি প্রশ্ন নির্বাচন করুন।" },
        { status: 400 }
      );
    }

    const totalMcqSlots = slots.filter((s) => s.question_type === "MCQ").length;
    const totalCqSlots = slots.filter((s) => s.question_type === "CQ").length;
    const baseCreditCost = estimateGenerationCredits(costConfig, {
      generationMode: payload.generation_mode,
      mcqCount: totalMcqSlots,
      cqCount: totalCqSlots,
    });

    const admin = getSupabaseAdminClient();
    const hasPrivateSource =
      payload.design_controls.source_text.trim().length > 0;
    const hasCustomInstruction =
      payload.design_controls.custom_instruction.trim().length > 0;
    const canUseCache =
      costConfig.ENABLE_SHARED_CACHE &&
      !hasPrivateSource &&
      !hasCustomInstruction &&
      !effectiveSettings.board_mcq_pattern;

    const matchedBySlotIndex = new Map<number, CombinedQuestionEntry>();
    const usedCacheIds = new Set<string>();
    const cacheUsageUpdates: Array<{ id: string; nextCount: number }> = [];

    // 1. Shared cache lookup (service_role)
    if (canUseCache) {
      try {
        const { data: cachedRows, error: cacheReadError } = await admin
          .from("cached_questions")
          .select("*")
          .eq("subject_group", payload.subject_group)
          .eq("paper_subject", payload.paper_subject)
          .ilike("chapter_topic", `%${payload.chapter_topic}%`)
          .in("verification_status", ["program_verified", "ai_verified"])
          .limit(30);

        if (cacheReadError) {
          console.error("[Supabase Error] cached_questions select:", {
            code: cacheReadError.code,
            message: cacheReadError.message,
            details: cacheReadError.details,
            hint: cacheReadError.hint,
          });
        }

        const pool = (cachedRows ?? []) as CachedQuestionRow[];

        for (const slot of slots) {
          const allowDiag = isDiagramAllowedForQuestion(
            slot.question_type,
            effectiveSettings.diagram_mode
          );
          const hit = pool.find(
            (row) =>
              !usedCacheIds.has(row.id) &&
              row.question_type === slot.question_type &&
              row.difficulty_tier === slot.difficulty_tier &&
              (row.programming_lang ?? "none") === slot.programming_lang &&
              (allowDiag || !row.stimulus_meta?.diagram)
          );

          if (hit && hit.prompt_data && hit.answer_data) {
            usedCacheIds.add(hit.id);
            cacheUsageUpdates.push({
              id: hit.id,
              nextCount: (hit.usage_count ?? 0) + 1,
            });
            matchedBySlotIndex.set(slot.slot_index, {
              sourceCacheId: hit.id,
              stimulusMeta: hit.stimulus_meta ?? {
                programming_lang: slot.programming_lang,
              },
              item: {
                question_type: slot.question_type,
                difficulty_tier: slot.difficulty_tier,
                style_tag:
                  (hit.style_tag as GeneratedQuestionItem["style_tag"]) ??
                  slot.style_tag,
                sub_difficulty_json:
                  hit.sub_difficulty_json ?? slot.sub_difficulty_json,
                programming_lang: slot.programming_lang,
                stimulus_text: hit.stimulus_text ?? null,
                prompt_data: hit.prompt_data,
                answer_data: hit.answer_data,
                verification_status: hit.verification_status ?? "ai_verified",
                verification_notes:
                  hit.verification_notes ??
                  "শেয়ার্ড যাচাইকৃত ক্যাশ থেকে নেওয়া হয়েছে।",
              },
            });
          }
        }
      } catch (cacheErr) {
        console.error("[Cache Lookup Exception]", cacheErr);
      }
    }

    const cacheHits = matchedBySlotIndex.size;
    const missingSlots = slots.filter(
      (slot) => !matchedBySlotIndex.has(slot.slot_index)
    );

    const creditsToCharge =
      missingSlots.length === 0
        ? costConfig.FULL_CACHE_CREDIT_COST
        : baseCreditCost;

    if (remainingBefore < creditsToCharge) {
      return NextResponse.json(
        {
          error: `আপনার পর্যাপ্ত ক্রেডিট নেই। এই প্রশ্নপত্র তৈরির জন্য ${creditsToCharge} ক্রেডিট প্রয়োজন, কিন্তু আপনার অবশিষ্ট আছে ${remainingBefore} ক্রেডিট।`,
        },
        { status: 402 }
      );
    }

    // 2. Generate only the remaining slots with AI pipeline (overall 180s budget)
    const requestDeadlineMs = Date.now() + 180000;
    const newlyGenerated = await runQuestionGenerationPipeline(
      effectivePayload,
      missingSlots,
      { deadlineMs: requestDeadlineMs }
    );

    // 3. Increment usage_count on used cached questions
    if (cacheUsageUpdates.length > 0) {
      await Promise.allSettled(
        cacheUsageUpdates.map((item) =>
          admin
            .from("cached_questions")
            .update({ usage_count: item.nextCount })
            .eq("id", item.id)
        )
      );
    }

    // 4. Save newly verified questions to shared cache ONLY when source_text is empty
    if (
      costConfig.ENABLE_SHARED_CACHE &&
      !hasPrivateSource &&
      newlyGenerated.length > 0
    ) {
      const cacheableRows = newlyGenerated
        .filter((q) => q.verification_status === "ai_verified")
        .map((q) => ({
          subject_group: payload.subject_group,
          paper_subject: payload.paper_subject,
          chapter_topic: payload.chapter_topic || "",
          question_type: q.question_type,
          programming_lang: q.programming_lang || "none",
          difficulty_tier: q.difficulty_tier,
          style_tag: q.style_tag || "standard",
          sub_difficulty_json: q.sub_difficulty_json ?? {},
          stimulus_text: q.stimulus_text ?? "",
          prompt_data: q.prompt_data ?? {},
          answer_data: q.answer_data ?? {},
          verification_status: q.verification_status || "ai_verified",
          verification_notes: q.verification_notes ?? "",
          usage_count: 1,
        }));

      if (cacheableRows.length > 0) {
        const { error: cacheInsertError } = await admin
          .from("cached_questions")
          .insert(cacheableRows);
        if (cacheInsertError) {
          console.error("[Supabase Error] cached_questions insert:", {
            code: cacheInsertError.code,
            message: cacheInsertError.message,
            details: cacheInsertError.details,
            hint: cacheInsertError.hint,
          });
        }
      }
    }

    // 5. Combine & order questions according to easy->hard or shuffle
    const combined: CombinedQuestionEntry[] = [];
    let genPointer = 0;
    for (const slot of slots) {
      const cached = matchedBySlotIndex.get(slot.slot_index);
      if (cached) {
        combined.push(cached);
      } else if (newlyGenerated[genPointer]) {
        const genItem = newlyGenerated[genPointer++];
        combined.push({
          item: genItem,
          sourceCacheId: null,
          stimulusMeta: {
            ...(genItem.stimulus_meta ?? {}),
            programming_lang: genItem.programming_lang,
          },
        });
      }
    }

    const orderedQuestions = orderQuestions(combined, payload);

    // 6. Save question_sets (strictly matching Supabase schema & NOT NULL constraints)
    const { data: createdSet, error: setInsertError } = await admin
      .from("question_sets")
      .insert({
        user_id: user.id,
        title: payload.title,
        subject_group: payload.subject_group,
        paper_subject: payload.paper_subject,
        chapter_topic: payload.chapter_topic || "",
        programming_lang: payload.programming_lang || "none",
        format_type: payload.format_type,
        duration_minutes: payload.duration_minutes,
        total_marks: payload.total_marks,
        settings_json: effectivePayload ?? {},
      })
      .select("id")
      .single<{ id: string }>();

    if (setInsertError || !createdSet) {
      const msg = logAndFormatDbError(
        "question_sets insert",
        "প্রশ্নপত্র ডেটাবেজে সংরক্ষণ করা যায়নি।",
        setInsertError
      );
      return NextResponse.json({ error: msg }, { status: 500 });
    }

    // 7. Save questions (strictly matching Supabase schema & NOT NULL constraints)
    const questionRows = orderedQuestions.map((entry, index) => ({
      set_id: createdSet.id,
      user_id: user.id,
      position: index + 1,
      question_type: entry.item.question_type,
      difficulty_tier: entry.item.difficulty_tier,
      style_tag: entry.item.style_tag || "standard",
      sub_difficulty_json: entry.item.sub_difficulty_json ?? {},
      stimulus_text: entry.item.stimulus_text ?? "",
      stimulus_meta: entry.stimulusMeta ?? {},
      prompt_data: entry.item.prompt_data ?? {},
      answer_data: entry.item.answer_data ?? {},
      source_cache_id: entry.sourceCacheId ?? null,
      verification_status: entry.item.verification_status || "ai_verified",
      verification_notes: entry.item.verification_notes ?? "",
    }));

    const { error: questionsInsertError } = await admin
      .from("questions")
      .insert(questionRows);

    if (questionsInsertError) {
      // Rollback orphaned question_set if questions insert fails (no credits deducted)
      await admin.from("question_sets").delete().eq("id", createdSet.id);
      const msg = logAndFormatDbError(
        "questions insert",
        "প্রশ্নগুলো ডেটাবেজে সংরক্ষণ করা যায়নি।",
        questionsInsertError
      );
      return NextResponse.json({ error: msg }, { status: 500 });
    }

    // 8. Deduct credits after successful save
    const remainingCredits = await deductUserCredits(
      profile,
      creditsToCharge,
      `${payload.paper_subject} (${payload.format_type})`
    );
    await recordGenerationLog({
      status: "success",
      http_status: 200,
      set_id: createdSet.id,
      credits_charged: creditsToCharge,
    });
    console.info(
      `[gen] db insert done | setId=${createdSet.id} | questions=${orderedQuestions.length}`
    );

    return NextResponse.json({
      setId: createdSet.id,
      questionsCount: orderedQuestions.length,
      cacheHits,
      creditsCharged: creditsToCharge,
      remainingCredits,
    });
  } catch (err) {
    if (err instanceof AiClientError) {
      await recordGenerationLog({
        status: "failed",
        http_status: err.statusCode,
        error_summary: err.message,
      });
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }

    console.error("[Generate API Unexpected Error]", err);
    await recordGenerationLog({
      status: "failed",
      http_status: 500,
      error_summary: "Unexpected server error",
    });
    return NextResponse.json(
      {
        error:
          "প্রশ্নপত্র তৈরি করতে অপ্রত্যাশিত সমস্যা হয়েছে। অনুগ্রহ করে একটু পর আবার চেষ্টা করুন।",
      },
      { status: 500 }
    );
  }
}
