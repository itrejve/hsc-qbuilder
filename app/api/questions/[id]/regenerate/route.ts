import { connection, NextResponse, type NextRequest } from "next/server";

// Runs on Node.js runtime by default under Next.js 16 `cacheComponents` (explicit `export const runtime` is disallowed).
// Vercel Hobby/default safe limit (60s). On Vercel Pro / Fluid Compute where longer durations are allowed, this can be raised to 180.
export const maxDuration = 60;
import { AiClientError } from "@/lib/ai/client";
import { runQuestionGenerationPipeline } from "@/lib/ai/pipeline";
import type { QuestionKind, QuestionSlotRequest } from "@/lib/ai/prompts";
import { getEffectiveCostConfig } from "@/lib/supabase/settings";
import { evaluateGenerationAccess } from "@/lib/types/billing";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  computeRemainingCredits,
  deductUserCredits,
  getUserProfileAdmin,
} from "@/lib/supabase/credits";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type {
  CqSubpartDifficulties,
  DifficultyTier,
  ProgrammingLang,
  QuestionBuilderPayload,
  StyleTag,
} from "@/lib/types/question";

interface QuestionWithSetRow {
  id: string;
  set_id: string;
  user_id?: string | null;
  question_type: QuestionKind;
  difficulty_tier: DifficultyTier;
  style_tag: StyleTag;
  sub_difficulty_json: CqSubpartDifficulties | null;
  stimulus_meta: Record<string, unknown> | null;
}

interface QuestionSetMetaRow {
  id: string;
  user_id: string;
  title: string | null;
  subject_group: QuestionBuilderPayload["subject_group"];
  paper_subject: string | null;
  chapter_topic: string | null;
  format_type: QuestionBuilderPayload["format_type"] | null;
  duration_minutes: number | null;
  total_marks: number | null;
  programming_lang: ProgrammingLang | null;
  settings_json: QuestionBuilderPayload | null;
}

export async function POST(
  _request: NextRequest,
  context: RouteContext<"/api/questions/[id]/regenerate">
) {
  await connection();

  try {
    const { id } = await context.params;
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

    const admin = getSupabaseAdminClient();
    const { data: questionRow, error: qErr } = await admin
      .from("questions")
      .select(
        "id, set_id, user_id, question_type, difficulty_tier, style_tag, sub_difficulty_json, stimulus_meta"
      )
      .eq("id", id)
      .maybeSingle<QuestionWithSetRow>();

    if (qErr) {
      console.error("[Supabase Error] regenerate question select:", {
        code: qErr.code,
        message: qErr.message,
        details: qErr.details,
        hint: qErr.hint,
      });
    }

    if (qErr || !questionRow) {
      return NextResponse.json(
        { error: "প্রশ্নটি পাওয়া যায়নি।" },
        { status: 404 }
      );
    }

    const { data: setRow, error: setErr } = await admin
      .from("question_sets")
      .select(
        "id, user_id, title, subject_group, paper_subject, chapter_topic, format_type, duration_minutes, total_marks, programming_lang, settings_json"
      )
      .eq("id", questionRow.set_id)
      .maybeSingle<QuestionSetMetaRow>();

    if (setErr) {
      console.error("[Supabase Error] regenerate question_set select:", {
        code: setErr.code,
        message: setErr.message,
        details: setErr.details,
        hint: setErr.hint,
      });
    }

    if (!setRow || setRow.user_id !== user.id) {
      return NextResponse.json(
        { error: "এই প্রশ্নটি পুনরায় তৈরি করার অনুমতি আপনার নেই।" },
        { status: 403 }
      );
    }

    const { costConfig, settings } = await getEffectiveCostConfig();
    const creditsToCharge = costConfig.REGENERATE_CREDIT_COST;
    const profile = await getUserProfileAdmin(user.id);
    if (!profile) {
      return NextResponse.json(
        { error: "ব্যবহারকারীর প্রোফাইল পাওয়া যায়নি।" },
        { status: 404 }
      );
    }

    const accessCheck = evaluateGenerationAccess(
      profile,
      settings.maintenance_mode
    );
    if (!accessCheck.allowed) {
      return NextResponse.json(
        { error: accessCheck.reason },
        { status: accessCheck.status }
      );
    }

    const remainingBefore = computeRemainingCredits(profile);
    if (remainingBefore < creditsToCharge) {
      return NextResponse.json(
        {
          error: `প্রশ্নটি পুনরায় তৈরির জন্য ${creditsToCharge} ক্রেডিট প্রয়োজন, কিন্তু আপনার অবশিষ্ট আছে ${remainingBefore} ক্রেডিট।`,
        },
        { status: 402 }
      );
    }

    const metaLang =
      typeof questionRow.stimulus_meta?.programming_lang === "string"
        ? (questionRow.stimulus_meta.programming_lang as ProgrammingLang)
        : null;
    const resolvedLang: ProgrammingLang =
      metaLang ?? setRow.programming_lang ?? "none";

    const basePayload: QuestionBuilderPayload = setRow.settings_json ?? {
      title: setRow.title ?? "HSC প্রশ্নপত্র",
      institute_name: profile.institute_name ?? "",
      duration_minutes: setRow.duration_minutes ?? 40,
      total_marks: setRow.total_marks ?? 30,
      subject_group: setRow.subject_group ?? "science",
      paper_subject: setRow.paper_subject ?? "পদার্থবিজ্ঞান",
      ict_chapter: setRow.subject_group === "ict" ? 5 : null,
      programming_lang: resolvedLang,
      chapter_topic: setRow.chapter_topic ?? "অধ্যায়ভিত্তিক মূল্যায়ন",
      format_type: setRow.format_type ?? "MIXED",
      subject_options: {},
      design_controls: {
        cognitive_depth: "indirect_application",
        novelty_mode: "unconventional",
        clue_stealth: "partial",
        distractor_strength: "close_values_common_traps",
        must_include: [],
        forbidden: [],
        source_text: "",
        custom_instruction:
          "আগের প্রশ্নের চেয়ে সম্পূর্ণ ভিন্ন ও নতুন উদ্দীপক/প্রশ্ন তৈরি করো।",
      },
      generation_mode: "standard",
    };

    const regeneratePayload: QuestionBuilderPayload = {
      ...basePayload,
      design_controls: {
        ...basePayload.design_controls,
        custom_instruction: [
          basePayload.design_controls.custom_instruction,
          "আগের প্রশ্ন থেকে সম্পূর্ণ ভিন্ন একটি নতুন, মৌলিক ও নির্ভুল প্রশ্ন তৈরি করো।",
        ]
          .filter(Boolean)
          .join("\n"),
      },
    };

    const slot: QuestionSlotRequest = {
      slot_index: 0,
      question_type: questionRow.question_type,
      difficulty_tier: questionRow.difficulty_tier,
      style_tag: questionRow.style_tag,
      sub_difficulty_json: questionRow.sub_difficulty_json,
      programming_lang: resolvedLang,
    };

    const generated = await runQuestionGenerationPipeline(regeneratePayload, [
      slot,
    ]);
    const replacement = generated[0];

    if (!replacement) {
      return NextResponse.json(
        { error: "নতুন প্রশ্ন তৈরি করা যায়নি। আবার চেষ্টা করুন।" },
        { status: 502 }
      );
    }

    const { data: updatedQuestion, error: updateErr } = await admin
      .from("questions")
      .update({
        stimulus_text: replacement.stimulus_text ?? "",
        stimulus_meta: {
          ...(replacement.stimulus_meta ?? {}),
          programming_lang: resolvedLang,
        },
        prompt_data: replacement.prompt_data ?? {},
        answer_data: replacement.answer_data ?? {},
        sub_difficulty_json: replacement.sub_difficulty_json ?? {},
        style_tag: replacement.style_tag || "standard",
        verification_status: replacement.verification_status || "ai_verified",
        verification_notes: replacement.verification_notes ?? "",
        source_cache_id: null,
      })
      .eq("id", id)
      .select("*")
      .single();

    if (updateErr || !updatedQuestion) {
      if (updateErr) {
        console.error("[Supabase Error] regenerate question update:", {
          code: updateErr.code,
          message: updateErr.message,
          details: updateErr.details,
          hint: updateErr.hint,
        });
      }
      const msg =
        process.env.NODE_ENV !== "production" && updateErr
          ? `আপডেট সংরক্ষণ করা যায়নি। [${updateErr.code}: ${updateErr.message}]`
          : "আপডেট সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।";
      return NextResponse.json({ error: msg }, { status: 500 });
    }

    const remainingCredits = await deductUserCredits(profile, creditsToCharge);

    return NextResponse.json({
      question: updatedQuestion,
      creditsCharged: creditsToCharge,
      remainingCredits,
    });
  } catch (err) {
    if (err instanceof AiClientError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode }
      );
    }
    console.error("[Regenerate API Unexpected Error]", err);
    return NextResponse.json(
      { error: "প্রশ্ন পুনরায় তৈরি করতে সমস্যা হয়েছে। আবার চেষ্টা করুন।" },
      { status: 500 }
    );
  }
}
