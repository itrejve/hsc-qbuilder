import { Molecule } from "openchemlib";
import {
  buildBalancedChapterSlots,
  expandChapterDistributionToSlots,
  getHscPaperPattern,
  parseChapterDistributionPlan,
  resolveTargetChapters,
} from "@/lib/config/hsc-pattern";
import {
  deduplicateStimulusAndQuestion,
  detectDuplicateMcqOptions,
} from "@/lib/rendering/rich-token-pipeline";
import {
  parseDiagramWithError,
  validateLogicCircuit,
} from "@/lib/types/diagram";
import {
  resolveEffectiveSettings,
  type DiagramMode,
  type QuestionBuilderPayload,
} from "@/lib/types/question";
import { callAiJson, unwrapJsonArray } from "./client";
import {
  buildDraftMessages,
  buildRefineMessages,
  buildVerifyMessages,
  type GeneratedQuestionItem,
  type QuestionKind,
  type QuestionSlotRequest,
} from "./prompts";
import {
  detectForbiddenInQuestionItem,
  sanitizeQuestionItem,
  stripDuplicateFencedCode,
  validateKatexInQuestionItem,
} from "./script-guard";

interface VerifyResultItem {
  index: number;
  status: "ai_verified" | "needs_review";
  needs_refine?: boolean;
  notes?: string;
}

interface VerifyResponse {
  results?: VerifyResultItem[];
}

interface RefineResponse {
  refined?: Array<{
    index: number;
    question: Partial<GeneratedQuestionItem>;
  }>;
}

// Safer batch sizes to prevent output truncation on Higher Math & C/Python code
const MAX_MCQ_PER_BATCH = 5;
const MAX_CQ_PER_BATCH = 2;
const MAX_GRAMMAR_PER_BATCH = 3;
const MAX_VERIFY_PER_BATCH = 8;
const MAX_REFINE_PER_BATCH = 4;
const MAX_HEAL_PASSES = 1;
const BATCH_PACE_DELAY_MS = 650;
const DEFAULT_PIPELINE_BUDGET_MS = 180000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const DIAGRAM_REFERENCE_REGEX =
  /(?:নিচে\s*দে[ওো]?[য়য]া\s*হলো|নিচের\s*(?:বিক্রি[য়য]া|চিত্র|সারণি|ছক|উদ্দীপক)|উদ্দীপকের\s*(?:প্রথম|দ্বিতীয়|১ম|২য়)\s*বিক্রি[য়য]া)/;

const FORBIDDEN_MCQ_DIAGRAM_PHRASE_REGEX =
  /(?:নিচের\s*(?:চিত্র|কোষ\s*ডা[য়য]াগ্রাম|ডা[য়য]াগ্রাম|সারণি|ছক|বর্তনী)|উপরের\s*চিত্র|প্রদত্ত\s*চিত্র)/;

const NONSENSICAL_TERMS_REGEX = /(?:মফি\s*চেইন)/;

const TRACKED_TOPIC_KEYWORDS: ReadonlyArray<readonly [RegExp, string]> = [
  [/ক্রা[য়য]োসার্জারি|cryosurgery/i, "ক্রায়োসার্জারি"],
  [/-196\s*°?\s*C/i, "-196°C"],
  [/বা[য়য]োমেট্রিক্স|biometrics/i, "বায়োমেট্রিক্স"],
  [/রোবটিক্স|robotics/i, "রোবটিক্স"],
  [/কৃত্রিম\s*বুদ্ধিমত্তা|\bAI\b/i, "AI / কৃত্রিম বুদ্ধিমত্তা"],
  [/ভার্চু[য়য]াল\s*রি[য়ে]লিটি|virtual\s*reality|\bVR\b/i, "ভার্চুয়াল রিয়েলিটি"],
  [/জেনেটিক\s*ইঞ্জিনি[য়য]ারিং|genetic\s*engineering/i, "জেনেটিক ইঞ্জিনিয়ারিং"],
  [/ন্যানোটেকনোলজি|nanotechnology/i, "ন্যানোটেকনোলজি"],
  [/অপটিক্যাল\s*ফাইবার|optical\s*fiber/i, "অপটিক্যাল ফাইবার"],
  [/টপোলজি|topology/i, "নেটওয়ার্ক টপোলজি"],
  [/ক্লাউড\s*কম্পিউটিং|cloud\s*computing/i, "ক্লাউড কম্পিউটিং"],
  [/2['’]?s\s*complement|২-এর\s*পরিপূরক/i, "২-এর পরিপূরক"],
  [/ড্যানি[য়ে]ল\s*কোষ|daniell/i, "ড্যানিয়েল কোষ (Zn-Cu)"],
  [/ইথাইল\s*ব্রোমাইড|CCBr/i, "ইথাইল ব্রোমাইড + NaOH/KOH"],
];

/**
 * Deterministic SQL / Code Answer-Leak Detector:
 * Flags when (গ)/(ঘ) asks the student to write an SQL query (or HTML/C/Python program)
 * while the stimulus or stimulus code block ALREADY leaks the full solution query/code.
 */
export function detectAnswerLeakInStimulus(q: GeneratedQuestionItem): string | null {
  if (q.question_type !== "CQ" || !Array.isArray(q.prompt_data?.sub_questions)) {
    return null;
  }

  // Check data_table answer leak (e.g. "সমাধান সেট" / "উত্তর" column in data_table when খ/গ/ঘ asks to solve it)
  const parsedDiag = parseDiagramWithError(q.stimulus_meta?.diagram).diagram;
  if (parsedDiag && parsedDiag.type === "data_table") {
    const headerBlob = parsedDiag.headers.join(" ");
    const allSubText = q.prompt_data.sub_questions.map((s) => s.text).join(" ");
    const hasAnswerColumn = /(?:সমাধান\s*সেট|চূড়ান্ত\s*উত্তর|উত্তর|সমাধান\s*মান)/i.test(
      headerBlob
    );
    const asksToSolve = /(?:সমাধান\s*সেট|সমাধান\s*করো|নির্ণয়\s*করো|দেখাও)/i.test(
      allSubText
    );
    if (hasAnswerColumn && asksToSolve) {
      return "stimulus_meta.diagram-এর data_table-এ 'সমাধান সেট/উত্তর' কলামে প্রশ্নের চূড়ান্ত উত্তর ফাঁস হয়ে গেছে! উত্তর কলামটি বাদ দাও অথবা অপ্রয়োজনীয় টেবিলটি সরিয়ে নাও।";
    }
  }

  const goGhoText = q.prompt_data.sub_questions
    .filter((s) => s.label === "গ" || s.label === "ঘ")
    .map((s) => s.text)
    .join(" ");

  if (!goGhoText) return null;

  // Gather all code present in stimulus or code_blocks
  const codeSources: string[] = [];
  if (typeof q.stimulus_meta?.code === "string") {
    codeSources.push(q.stimulus_meta.code);
  }
  if (Array.isArray(q.prompt_data?.code_blocks)) {
    for (const blk of q.prompt_data.code_blocks) {
      if (blk?.code) codeSources.push(blk.code);
    }
  }
  const combinedStimCode = `${q.stimulus_text ?? ""}\n${codeSources.join("\n")}`;

  const asksToWriteSql =
    /(?:SQL\s*(?:কু(?:য়ে|য়ে|এ)রি|কমান্ড|স্টেটমেন্ট|query)\s*(?:লেখ|লিখ|তৈরি)|write\s+an?\s+SQL|কু(?:য়ে|য়ে|এ)রি\s*(?:লেখ|লিখ))/i.test(
      goGhoText
    );
  const isDebuggingQuestion =
    /(?:ভুল|ত্রুটি|সংশোধন|ডিবাগ|debug|fix|error|আউটপুট\s*নির্ণয়)/i.test(
      goGhoText
    );

  if (asksToWriteSql && !isDebuggingQuestion) {
    const hasFullSelectQuery =
      /\bSELECT\b[\s\S]{1,220}\bFROM\b[\s\S]{0,220}(?:\bGROUP\s+BY\b|\bHAVING\b|\bWHERE\b|\bORDER\s+BY\b|\bJOIN\b)/i.test(
        combinedStimCode
      );
    if (hasFullSelectQuery) {
      return "উদ্দীপক/কোড ব্লকে ইতিমধ্যেই সম্পূর্ণ SQL SELECT কুয়েরির উত্তর ফাঁস হয়ে গেছে! উদ্দীপক থেকে সমাধান SQL কোড সরিয়ে কেবল টেবিলের ডেটা/স্কিমা ও শর্ত রাখো।";
    }
  }

  return null;
}

function extractTrackedTopics(q: GeneratedQuestionItem): string[] {
  const hay = `${q.stimulus_text ?? ""} ${JSON.stringify(q.prompt_data ?? {})}`;
  const found: string[] = [];
  for (const [regex, label] of TRACKED_TOPIC_KEYWORDS) {
    if (regex.test(hay)) found.push(label);
  }
  return found;
}

export function isDiagramAllowedForQuestion(
  questionType: QuestionKind,
  diagramMode: DiagramMode
): boolean {
  if (diagramMode === "both") return true;
  if (diagramMode === "cq_only") return questionType === "CQ";
  return false;
}

function stripDisallowedDiagram(
  item: GeneratedQuestionItem,
  allowDiagram: boolean,
  allowTables: boolean = true
): GeneratedQuestionItem {
  if (!item.stimulus_meta || !("diagram" in item.stimulus_meta)) {
    return item;
  }

  let shouldStrip = !allowDiagram;
  if (!shouldStrip) {
    const parsed = parseDiagramWithError(item.stimulus_meta.diagram).diagram;
    if (!allowTables && parsed?.type === "data_table") {
      shouldStrip = true;
    }
  }

  if (!shouldStrip) return item;

  const nextMeta = { ...item.stimulus_meta };
  delete nextMeta.diagram;
  return {
    ...item,
    stimulus_meta: nextMeta,
  };
}

function normalizeGeneratedQuestion(
  raw: Partial<GeneratedQuestionItem>,
  slot: QuestionSlotRequest
): GeneratedQuestionItem {
  const promptData = { ...(raw.prompt_data ?? {}) };

  if (
    slot.question_type === "CQ" &&
    (!Array.isArray(promptData.sub_questions) ||
      promptData.sub_questions.length === 0) &&
    Array.isArray(promptData.parts) &&
    promptData.parts.length > 0
  ) {
    promptData.sub_questions = promptData.parts;
  }

  if (slot.question_type === "CQ" && slot.section) {
    promptData.section = slot.section;
  }

  const nextMeta: Record<string, unknown> =
    raw.stimulus_meta && typeof raw.stimulus_meta === "object"
      ? { ...raw.stimulus_meta, programming_lang: slot.programming_lang }
      : { programming_lang: slot.programming_lang };

  if (slot.shared_group_id) {
    nextMeta.shared_group_id = slot.shared_group_id;
  }
  if (slot.group_label && !nextMeta.group_label) {
    nextMeta.group_label = slot.group_label;
  }

  const allowDiagram = slot.allow_diagram ?? slot.question_type === "CQ";
  if (!allowDiagram && "diagram" in nextMeta) {
    delete nextMeta.diagram;
  }

  return {
    question_type: raw.question_type ?? slot.question_type,
    difficulty_tier: raw.difficulty_tier ?? slot.difficulty_tier,
    style_tag: raw.style_tag ?? slot.style_tag,
    sub_difficulty_json: raw.sub_difficulty_json ?? slot.sub_difficulty_json,
    programming_lang: raw.programming_lang ?? slot.programming_lang,
    stimulus_text:
      typeof raw.stimulus_text === "string" && raw.stimulus_text.trim().length > 0
        ? raw.stimulus_text.trim()
        : null,
    stimulus_meta: nextMeta,
    prompt_data: promptData,
    answer_data: raw.answer_data ?? {},
    verification_status:
      raw.verification_status === "ai_verified" ||
      raw.verification_status === "program_verified"
        ? raw.verification_status
        : "needs_review",
    verification_notes:
      typeof raw.verification_notes === "string"
        ? raw.verification_notes
        : null,
  };
}

/**
 * Deterministic Post-Generation Validation Gate (checks a–g):
 * Returns a list of concrete Bengali issue descriptions if anything needs healing.
 */
export function checkQuestionIntegrity(
  q: GeneratedQuestionItem,
  options?: { allowDiagram?: boolean }
): string[] {
  const issues: string[] = [];
  const allowDiagram = options?.allowDiagram ?? q.question_type === "CQ";

  // (b) Forbidden scripts (Arabic, Devanagari, Kannada, Telugu, Tamil, Malayalam, Gujarati, etc.)
  const forbidden = detectForbiddenInQuestionItem(q);
  if (forbidden.hasForbidden) {
    issues.push(
      `নিষিদ্ধ বিদেশি অক্ষর (${forbidden.scripts.join(", ")}: ${forbidden.samples.join(", ")}) সরিয়ে বিশুদ্ধ প্রমিত বাংলা/ইংরেজিতে লেখো।`
    );
  }

  // (c) KaTeX dry-run syntax validation
  const katexCheck = validateKatexInQuestionItem(q);
  if (!katexCheck.valid) {
    issues.push(
      `ভাঙা KaTeX সূত্র ঠিক করো: ${katexCheck.errors.slice(0, 2).join("; ")}`
    );
  }

  // (d) Diagram Hard-Guard + Zod + Presence Guard + SMILES & Logic Circuit checks
  const rawDiag = q.stimulus_meta?.diagram;
  const stim = q.stimulus_text ?? "";

  if (!allowDiagram) {
    if (rawDiag) {
      issues.push(
        "এই প্রশ্নে চিত্র/ডায়াগ্রাম নিষিদ্ধ (diagram_mode); stimulus_meta.diagram সম্পূর্ণ বাদ দাও।"
      );
    }
    const mcqBody = `${stim} ${q.prompt_data?.question ?? ""}`;
    if (
      q.question_type === "MCQ" &&
      FORBIDDEN_MCQ_DIAGRAM_PHRASE_REGEX.test(mcqBody)
    ) {
      issues.push(
        'এই MCQ-তে চিত্র নিষিদ্ধ—তাই "নিচের চিত্র/ডায়াগ্রাম/সারণি" নির্ভর প্রশ্ন না লিখে সম্পূর্ণ টেক্সট ও সমীকরণভিত্তিক MCQ তৈরি করো।'
      );
    }
  } else if (!rawDiag) {
    const hasInlineReactionOrTable =
      stim.includes("\\ce{") ||
      stim.includes("->") ||
      stim.includes("<=>") ||
      stim.includes("→") ||
      stim.includes("|---|");

    if (
      q.question_type === "CQ" &&
      DIAGRAM_REFERENCE_REGEX.test(stim) &&
      !hasInlineReactionOrTable
    ) {
      issues.push(
        'উদ্দীপকে "নিচে দেওয়া হলো/নিচের বিক্রিয়া/চিত্র/সারণি" বলা হয়েছে কিন্তু stimulus_meta.diagram খালি! বৈধ stimulus_meta.diagram যুক্ত করো।'
      );
    }
  } else {
    const { diagram, error } = parseDiagramWithError(rawDiag);
    if (!diagram) {
      console.warn("[Diagram Validation Warning]", {
        question_type: q.question_type,
        reason: error,
      });
      issues.push(
        `stimulus_meta.diagram-এর JSON কাঠামো সঠিক নয় (${error}); বৈধ স্কিমা অনুযায়ী ঠিক করো।`
      );
    } else if (diagram.type === "logic_circuit") {
      const check = validateLogicCircuit(diagram);
      if (!check.valid) {
        issues.push(`লজিক সার্কিট ত্রুটি: ${check.error}`);
      }
    } else if (diagram.type === "organic_reaction") {
      // Verify every SMILES parses cleanly in OpenChemLib
      for (const step of diagram.steps) {
        for (const mol of [...step.reactants, ...step.products]) {
          try {
            const parsedMol = Molecule.fromSmiles(mol.smiles.trim());
            if (!parsedMol || parsedMol.getAllAtoms() === 0) {
              issues.push(`অবৈধ SMILES "${mol.smiles}" সঠিক canonical SMILES দিয়ে প্রতিস্থাপন করো।`);
            }
          } catch {
            issues.push(`অবৈধ SMILES "${mol.smiles}" সঠিক canonical SMILES দিয়ে প্রতিস্থাপন করো।`);
          }
        }
      }
    }
  }

  // (e) Cross-Reference Guard: quoted compound/vessel labels in ক–ঘ must exist in stimulus or diagram
  if (q.question_type === "CQ" && Array.isArray(q.prompt_data?.sub_questions)) {
    const stimAndDiagText = `${stim} ${JSON.stringify(q.stimulus_meta ?? {})}`;
    const refRegex =
      /(?:যৌগ|পাত্র|সিলিন্ডার|দ্রবণ|বিকারক|গ্যাস)\s*['‘"“]([A-Za-zক-ঙ])['’"”]/g;

    for (const sub of q.prompt_data.sub_questions) {
      let m: RegExpExecArray | null;
      refRegex.lastIndex = 0;
      while ((m = refRegex.exec(sub.text)) !== null) {
        const label = m[1];
        if (!stimAndDiagText.includes(label)) {
          issues.push(
            `প্রশ্ন (${sub.label})-এ উল্লিখিত '${label}' উদ্দীপক বা ডায়াগ্রামে নেই—উদ্দীপকের সঠিক নাম ব্যবহার করো।`
          );
        }
      }
    }
  }

  // (g) Nonsensical Bengali terminology & Faraday missing I/t/Q sanity check
  const allCombined = `${stim} ${JSON.stringify(q.prompt_data)} ${JSON.stringify(q.answer_data)}`;
  if (NONSENSICAL_TERMS_REGEX.test(allCombined)) {
    issues.push("অর্থহীন বা ভুল বানানের বাংলা পরিভাষা ঠিক করো।");
  }

  if (q.question_type === "CQ" && Array.isArray(q.prompt_data?.sub_questions)) {
    const subTexts = q.prompt_data.sub_questions.map((s) => s.text).join(" ");
    const asksFaradayMass =
      /(?:ফ্যারাডে|তড়িৎ\s*বিশ্লেষণ|ক্যাথোডে|অ্যানোডে)/.test(`${stim} ${subTexts}`) &&
      /(?:কত\s*গ্রাম|কতটুকু\s*(?:উৎপন্ন|সঞ্চিত|জমা)|ভর\s*নির্ণয়)/.test(subTexts);

    if (asksFaradayMass) {
      const stimContext = `${stim} ${JSON.stringify(q.stimulus_meta ?? {})} ${subTexts}`;
      const hasCurrentAndTime =
        /(?:\d+\s*(?:A|অ্যাম্পিয়ার|mA)\b|I\s*=)/i.test(stimContext) &&
        /(?:\d+\s*(?:s|sec|min|hr|h|সেকেন্ড|মিনিট|ঘণ্টা)|t\s*=)/i.test(stimContext);
      const hasCharge =
        /(?:\d+\s*(?:C|F|কুলম্ব|ফ্যারাডে)|Q\s*=)/i.test(stimContext);

      if (!hasCurrentAndTime && !hasCharge) {
        issues.push(
          "ফ্যারাডের সূত্রের প্রশ্নে ভর জানতে চাওয়া হয়েছে কিন্তু উদ্দীপকে তড়িৎ প্রবাহ (I) ও সময় (t) বা চার্জ (Q) দেওয়া নেই—উদ্দীপকে প্রয়োজনীয় মান যুক্ত করো।"
        );
      }
    }
  }

  // (h) SQL / Code Answer-Leak check in CQ stimulus
  const answerLeakIssue = detectAnswerLeakInStimulus(q);
  if (answerLeakIssue) {
    issues.push(answerLeakIssue);
  }

  return issues;
}

function buildDraftBatches(slots: QuestionSlotRequest[]): QuestionSlotRequest[][] {
  const batches: QuestionSlotRequest[][] = [];

  const mcqSlots = slots.filter((s) => s.question_type === "MCQ");
  const cqSlots = slots.filter((s) => s.question_type === "CQ");
  const grammarSlots = slots.filter((s) => s.question_type === "GRAMMAR");

  // Keep shared_group_id MCQ pairs strictly in the same batch!
  let currentMcqBatch: QuestionSlotRequest[] = [];
  let i = 0;
  while (i < mcqSlots.length) {
    const slot = mcqSlots[i];
    if (
      slot.shared_group_id &&
      i + 1 < mcqSlots.length &&
      mcqSlots[i + 1].shared_group_id === slot.shared_group_id
    ) {
      const pair = [slot, mcqSlots[i + 1]];
      if (
        currentMcqBatch.length > 0 &&
        currentMcqBatch.length + pair.length > MAX_MCQ_PER_BATCH
      ) {
        batches.push(currentMcqBatch);
        currentMcqBatch = [];
      }
      currentMcqBatch.push(...pair);
      i += 2;
    } else {
      if (currentMcqBatch.length >= MAX_MCQ_PER_BATCH) {
        batches.push(currentMcqBatch);
        currentMcqBatch = [];
      }
      currentMcqBatch.push(slot);
      i += 1;
    }
  }
  if (currentMcqBatch.length > 0) {
    batches.push(currentMcqBatch);
  }

  for (let j = 0; j < cqSlots.length; j += MAX_CQ_PER_BATCH) {
    batches.push(cqSlots.slice(j, j + MAX_CQ_PER_BATCH));
  }
  for (let j = 0; j < grammarSlots.length; j += MAX_GRAMMAR_PER_BATCH) {
    batches.push(grammarSlots.slice(j, j + MAX_GRAMMAR_PER_BATCH));
  }

  return batches;
}

function getDiversifiedSubtopicHint(
  isIct: boolean,
  chapterNumber: number,
  keyTopics: string,
  occurrenceIndex: number
): string | undefined {
  if (isIct) {
    if (chapterNumber === 3) {
      return occurrenceIndex === 0
        ? "সংখ্যা পদ্ধতি রূপান্তর ও ২-এর পরিপূরক (2's Complement)"
        : "বুলিয়ান সরলীকরণ ও লজিক গেট (logic_circuit ডায়াগ্রামসহ)";
    }
    if (chapterNumber === 4) {
      return occurrenceIndex === 0
        ? "HTML টেবিল (rowspan/colspan) ও হাইপারলিংক"
        : "HTML ফর্ম/লিস্ট ও ওয়েবসাইট স্ট্রাকচার";
    }
    if (chapterNumber === 5) {
      return occurrenceIndex === 0
        ? "লুপ/অ্যারে/ফাংশন প্রোগ্রামিং ও অ্যালগরিদম"
        : "কোড ট্রেসিং ও ডিবাগিং (ইচ্ছাকৃত ত্রুটি শনাক্তকরণ)";
    }
  }

  const parts = keyTopics
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  if (parts.length >= 2) {
    const mid = Math.ceil(parts.length / 2);
    return occurrenceIndex % 2 === 0
      ? parts.slice(0, mid).join(", ")
      : parts.slice(mid).join(", ");
  }
  return undefined;
}

function assignPlanAndChaptersToSlots(
  payload: QuestionBuilderPayload,
  slots: QuestionSlotRequest[]
): QuestionSlotRequest[] {
  const effective = resolveEffectiveSettings(payload);
  const pattern = getHscPaperPattern(payload.paper_subject);
  const allPaperChapters = pattern.chapters ?? [];
  const chaptersByNumber = new Map(allPaperChapters.map((c) => [c.number, c]));
  const isIct = payload.subject_group === "ict";

  const targetChapters = resolveTargetChapters(
    payload.paper_subject,
    payload.chapter_topic
  );
  const fallbackChapters =
    targetChapters.length > 0 ? targetChapters : [...allPaperChapters];

  // Resolve explicit CQ chapter_plan (from UI or parsed Banglish/Bengali notes)
  const cqSlotsTotal = slots.filter((s) => s.question_type === "CQ").length;
  let explicitCqPlan = payload.chapter_plan ?? [];
  if (explicitCqPlan.length !== cqSlotsTotal && cqSlotsTotal > 0) {
    const parsedFromNotes = parseChapterDistributionPlan(
      payload.design_controls.custom_instruction,
      payload.design_controls.source_text,
      allPaperChapters.length || 12
    );
    const parsedSum = parsedFromNotes.reduce((a, b) => a + b.count, 0);
    if (parsedSum === cqSlotsTotal) {
      explicitCqPlan = expandChapterDistributionToSlots(
        parsedFromNotes,
        allPaperChapters
      );
    }
  }

  const balancedCqChapters =
    explicitCqPlan.length === cqSlotsTotal && cqSlotsTotal > 0
      ? []
      : buildBalancedChapterSlots(fallbackChapters, cqSlotsTotal, isIct);

  // Track per-chapter CQ occurrence counts for subtopic diversification
  const cqOccurrenceByChapter = new Map<number, number>();
  const chapterTotalCqCounts = new Map<number, number>();
  if (explicitCqPlan.length === cqSlotsTotal) {
    for (const p of explicitCqPlan) {
      chapterTotalCqCounts.set(
        p.chapterNumber,
        (chapterTotalCqCounts.get(p.chapterNumber) ?? 0) + 1
      );
    }
  } else {
    for (const ch of balancedCqChapters) {
      chapterTotalCqCounts.set(
        ch.number,
        (chapterTotalCqCounts.get(ch.number) ?? 0) + 1
      );
    }
  }

  const kaPool = fallbackChapters.filter((c) => c.section === "ক-বিভাগ");
  const khaPool = fallbackChapters.filter((c) => c.section === "খ-বিভাগ");
  let kaCursor = 0;
  let khaCursor = 0;

  let mcqCounter = 0;
  let cqCounter = 0;
  let grammarCounter = 0;

  const enriched = slots.map((slot) => {
    const allowDiagram =
      slot.allow_diagram ??
      isDiagramAllowedForQuestion(slot.question_type, effective.diagram_mode);

    let targetChapter = slot.target_chapter;
    let targetChapterNumber = slot.target_chapter_number;
    let targetSubtopicHint = slot.target_subtopic_hint;
    let difficultyTier = slot.difficulty_tier;
    let styleTag = slot.style_tag;
    let section = slot.section;

    if (slot.question_type === "CQ") {
      const cqIdx = cqCounter++;
      const planSlot =
        explicitCqPlan.length === cqSlotsTotal ? explicitCqPlan[cqIdx] : undefined;

      // Higher Math: if no explicit chapter plan, pick chapter matching requested ক/খ division!
      let ch = planSlot
        ? chaptersByNumber.get(planSlot.chapterNumber)
        : undefined;
      if (!ch && pattern.is_higher_math && slot.section === "ক-বিভাগ" && kaPool.length > 0) {
        ch = kaPool[kaCursor++ % kaPool.length];
      } else if (
        !ch &&
        pattern.is_higher_math &&
        slot.section === "খ-বিভাগ" &&
        khaPool.length > 0
      ) {
        ch = khaPool[khaCursor++ % khaPool.length];
      } else if (!ch) {
        ch = balancedCqChapters[cqIdx];
      }

      if (planSlot) {
        difficultyTier = planSlot.difficulty_tier;
        styleTag = planSlot.style_tag;
        targetChapterNumber = planSlot.chapterNumber;
      } else if (ch) {
        targetChapterNumber = ch.number;
      }

      if (ch) {
        const occ = cqOccurrenceByChapter.get(ch.number) ?? 0;
        cqOccurrenceByChapter.set(ch.number, occ + 1);
        const totalInChap = chapterTotalCqCounts.get(ch.number) ?? 1;
        if (totalInChap >= 2) {
          targetSubtopicHint = getDiversifiedSubtopicHint(
            isIct,
            ch.number,
            ch.key_topics,
            occ
          );
        }
        targetChapter = targetSubtopicHint
          ? `${ch.name} — বাধ্যতামূলক উপ-টপিক: ${targetSubtopicHint}`
          : `${ch.name} (মূল টপিক: ${ch.key_topics})`;
        // Honor teacher's custom section from chapter_plan first, otherwise chapter's true NCTB section
        section = planSlot?.section ?? ch.section ?? section;
      } else if (planSlot) {
        targetChapter = planSlot.chapterTitle;
        section = planSlot.section ?? section;
      }
    } else if (!targetChapter && fallbackChapters.length > 0) {
      const idx =
        slot.question_type === "MCQ"
          ? mcqCounter++ % fallbackChapters.length
          : grammarCounter++ % fallbackChapters.length;
      const ch = fallbackChapters[idx];
      targetChapterNumber = ch.number;
      targetChapter = `${ch.name} (মূল টপিক: ${ch.key_topics})`;
      section = section ?? ch.section;
    }

    return {
      ...slot,
      difficulty_tier: difficultyTier,
      style_tag: styleTag,
      allow_diagram: allowDiagram,
      target_chapter: targetChapter,
      target_chapter_number: targetChapterNumber,
      target_subtopic_hint: targetSubtopicHint,
      section,
    };
  });

  // Assign HSC Board MCQ pattern (multi_statement + 2 shared_stem pairs)
  const mcqIndices = enriched
    .map((s, idx) => (s.question_type === "MCQ" ? idx : -1))
    .filter((idx) => idx !== -1);

  if (effective.board_mcq_pattern && mcqIndices.length >= 6) {
    const totalMcq = mcqIndices.length;
    const sharedPairCount = totalMcq >= 10 ? 2 : 1; // 2 pairs = 4 questions for 10+ MCQs
    const multiStatementCount = Math.max(
      1,
      Math.min(Math.round(totalMcq * 0.16), totalMcq - sharedPairCount * 2 - 1)
    );

    // Place shared_stem pairs at the end of the MCQ list so each pair stays consecutive
    let cursor = totalMcq - sharedPairCount * 2;
    for (let g = 1; g <= sharedPairCount; g++) {
      const idxA = mcqIndices[cursor];
      const idxB = mcqIndices[cursor + 1];
      if (idxA !== undefined && idxB !== undefined) {
        const groupId = `shared_mcq_group_${g}`;
        const sharedChapter = enriched[idxA].target_chapter;
        const label = `নিচের উদ্দীপকের আলোকে পরবর্তী ২টি প্রশ্নের উত্তর দাও:`;
        enriched[idxA] = {
          ...enriched[idxA],
          mcq_subtype: "shared_stem",
          shared_group_id: groupId,
          group_label: label,
        };
        enriched[idxB] = {
          ...enriched[idxB],
          mcq_subtype: "shared_stem",
          shared_group_id: groupId,
          group_label: label,
          target_chapter: sharedChapter,
        };
      }
      cursor += 2;
    }

    // Place multi_statement MCQs just before the shared_stem pairs
    const multiStart = Math.max(0, totalMcq - sharedPairCount * 2 - multiStatementCount);
    for (let m = 0; m < multiStatementCount; m++) {
      const targetIdx = mcqIndices[multiStart + m];
      if (targetIdx !== undefined && !enriched[targetIdx].mcq_subtype) {
        enriched[targetIdx] = {
          ...enriched[targetIdx],
          mcq_subtype: "multi_statement",
        };
      }
    }

    for (const idx of mcqIndices) {
      if (!enriched[idx].mcq_subtype) {
        enriched[idx] = { ...enriched[idx], mcq_subtype: "single" };
      }
    }
  }

  return enriched;
}

export async function runQuestionGenerationPipeline(
  payload: QuestionBuilderPayload,
  slots: QuestionSlotRequest[],
  options?: { deadlineMs?: number }
): Promise<GeneratedQuestionItem[]> {
  if (slots.length === 0) {
    return [];
  }

  const pipelineStart = Date.now();
  const deadlineMs =
    options?.deadlineMs ?? pipelineStart + DEFAULT_PIPELINE_BUDGET_MS;
  const effectiveSettings = resolveEffectiveSettings(payload);
  const assignedSlots = assignPlanAndChaptersToSlots(payload, slots);

  // Step 1: Batched Draft with AI_MODEL_CHEAP (temperature 0.25)
  const batches = buildDraftBatches(assignedSlots);
  const cheapModelName = (process.env.AI_MODEL_CHEAP ?? "cheap").trim();
  const verifyModelName =
    (process.env.AI_MODEL_VERIFY ?? cheapModelName).trim();

  console.info(
    `[gen] start | paper="${payload.paper_subject}" | slots=${slots.length} | draftBatches=${batches.length} | mode=${payload.generation_mode}`
  );

  const draftedBySlotIndex = new Map<number, GeneratedQuestionItem>();
  const usedSubQuestions: string[] = [];
  const usedStimuliSummaries: string[] = [];
  const forbiddenTopics = new Set<string>();

  for (let batchIdx = 0; batchIdx < batches.length; batchIdx++) {
    const batch = batches[batchIdx];
    if (batchIdx > 0) {
      await sleep(BATCH_PACE_DELAY_MS);
    }
    const batchStart = Date.now();
    console.info(
      `[gen] batch ${batchIdx + 1}/${batches.length} draft model=${cheapModelName} (size=${batch.length})`
    );
    const draftRes = await callAiJson<unknown>({
      modelTier: "cheap",
      messages: buildDraftMessages(
        payload,
        batch,
        usedSubQuestions,
        usedStimuliSummaries,
        Array.from(forbiddenTopics)
      ),
      temperature: 0.25,
      maxTokens: 8192,
      deadlineMs,
    });
    console.info(
      `[gen] batch ${batchIdx + 1}/${batches.length} done in ${Date.now() - batchStart}ms`
    );

    const rawDrafts = unwrapJsonArray<Partial<GeneratedQuestionItem>>(draftRes, [
      "questions",
      "items",
    ]);

    batch.forEach((slot, idx) => {
      const normalized = sanitizeQuestionItem(
        normalizeGeneratedQuestion(rawDrafts[idx] ?? {}, slot)
      );
      draftedBySlotIndex.set(slot.slot_index, normalized);

      for (const topic of extractTrackedTopics(normalized)) {
        forbiddenTopics.add(topic);
      }

      const subs = normalized.prompt_data?.sub_questions;
      if (Array.isArray(subs)) {
        for (const sub of subs) {
          if ((sub.label === "ক" || sub.label === "খ") && sub.text?.trim()) {
            usedSubQuestions.push(`${sub.label}) ${sub.text.trim()}`);
          }
        }
      }
      if (normalized.question_type === "MCQ" && normalized.prompt_data?.question) {
        // Strip verbatim stem-question repetition (e.g. same sentence at end of stimulus & prompt)
        const deduped = deduplicateStimulusAndQuestion(
          normalized.stimulus_text,
          normalized.prompt_data.question
        );
        normalized.stimulus_text = deduped.stimulus;

        // Check for duplicate/equivalent options (e.g. 0.5 vs 0.50, CH3COCH2CH3 vs CH3CH2COCH3)
        if (Array.isArray(normalized.prompt_data.options)) {
          const dupCheck = detectDuplicateMcqOptions(
            normalized.prompt_data.options
          );
          if (dupCheck.hasDuplicates) {
            normalized.verification_status = "needs_review";
            normalized.verification_notes = [
              normalized.verification_notes,
              `সমতুল্য/ডুপ্লিকেট MCQ অপশন পাওয়া গেছে (${dupCheck.duplicatePairs.map(([a, b]) => `${a}≡${b}`).join(", ")})`,
            ]
              .filter(Boolean)
              .join(" | ");
          }
          const validKeys = new Set(
            normalized.prompt_data.options.map((o) => o.key)
          );
          if (
            normalized.answer_data?.correct_key &&
            !validKeys.has(normalized.answer_data.correct_key)
          ) {
            normalized.verification_status = "needs_review";
          }
        }

        const qSnippet = normalized.prompt_data.question.slice(0, 90);
        usedSubQuestions.push(`MCQ: ${qSnippet}`);
        const stimHead = (normalized.stimulus_text ?? "").slice(0, 70);
        const topicSummary = [stimHead, qSnippet].filter(Boolean).join(" | ");
        if (topicSummary) usedStimuliSummaries.push(topicSummary);
      }
      if (normalized.question_type === "CQ") {
        const diagTitle =
          typeof (normalized.stimulus_meta?.diagram as { title?: unknown } | undefined)?.title === "string"
            ? (normalized.stimulus_meta?.diagram as { title: string }).title
            : "";
        const stimHead = (normalized.stimulus_text ?? "").slice(0, 90);
        const summary = [diagTitle, stimHead].filter(Boolean).join(" — ");
        if (summary) usedStimuliSummaries.push(summary);
      }
    });
  }

  const questions: GeneratedQuestionItem[] = assignedSlots.map(
    (slot) =>
      draftedBySlotIndex.get(slot.slot_index) ??
      sanitizeQuestionItem(normalizeGeneratedQuestion({}, slot))
  );

  // Sync shared_stem pairs so both MCQs in a pair carry the exact same stimulus_text
  const sharedStimulusByGroup = new Map<string, string>();
  for (let i = 0; i < questions.length; i++) {
    const groupId = assignedSlots[i]?.shared_group_id;
    if (groupId && questions[i].stimulus_text && !sharedStimulusByGroup.has(groupId)) {
      sharedStimulusByGroup.set(groupId, questions[i].stimulus_text as string);
    }
  }
  for (let i = 0; i < questions.length; i++) {
    const groupId = assignedSlots[i]?.shared_group_id;
    if (groupId && sharedStimulusByGroup.has(groupId)) {
      questions[i].stimulus_text = sharedStimulusByGroup.get(groupId) ?? null;
    }
  }

  // Step 2: Batched Verify with AI_MODEL_VERIFY (temperature 0.1) — skip gracefully if time budget is tight
  const verifyResultByIndex = new Map<number, VerifyResultItem>();
  let verifyHadFailure = false;

  for (let offset = 0; offset < questions.length; offset += MAX_VERIFY_PER_BATCH) {
    if (deadlineMs - Date.now() < 20000) {
      console.warn("[gen] verify skipped due to remaining time budget");
      verifyHadFailure = true;
      break;
    }
    if (offset > 0) {
      await sleep(BATCH_PACE_DELAY_MS);
    }
    const slice = questions.slice(offset, offset + MAX_VERIFY_PER_BATCH);
    const vStart = Date.now();
    try {
      const verifyRes = await callAiJson<VerifyResponse>({
        modelTier: "verify",
        messages: buildVerifyMessages(payload, slice),
        temperature: 0.1,
        maxTokens: 4096,
        deadlineMs,
      });
      console.info(
        `[gen] verify model=${verifyModelName} slice=${offset + 1}-${offset + slice.length} done in ${Date.now() - vStart}ms`
      );
      const results = Array.isArray(verifyRes.results) ? verifyRes.results : [];
      for (const item of results) {
        if (
          typeof item.index === "number" &&
          item.index >= 0 &&
          item.index < slice.length
        ) {
          verifyResultByIndex.set(offset + item.index, {
            ...item,
            index: offset + item.index,
          });
        }
      }
    } catch {
      verifyHadFailure = true;
    }
  }

  // Step 3: Deterministic Validation & Auto-Heal Gate (up to 2 targeted Refine passes)
  for (let pass = 0; pass < MAX_HEAL_PASSES; pass++) {
    const refineQueue: Array<{
      index: number;
      question: GeneratedQuestionItem;
      notes: string;
    }> = [];

    for (let i = 0; i < questions.length; i++) {
      const allowDiagram =
        assignedSlots[i]?.allow_diagram ?? questions[i].question_type === "CQ";
      questions[i] = stripDisallowedDiagram(
        questions[i],
        allowDiagram,
        effectiveSettings.allow_tables
      );

      const vr = pass === 0 ? verifyResultByIndex.get(i) : undefined;
      const gateIssues = checkQuestionIntegrity(questions[i], { allowDiagram });

      if (pass === 0) {
        if (!vr) {
          questions[i].verification_status = "needs_review";
          questions[i].verification_notes = verifyHadFailure
            ? "স্বয়ংক্রিয় যাচাই ধাপ আংশিক সম্পন্ন হয়নি; শিক্ষকের রিভিউ সুপারিশকৃত।"
            : "যাচাই নোট পাওয়া যায়নি।";
        } else {
          questions[i].verification_status =
            vr.status === "ai_verified" && gateIssues.length === 0
              ? "ai_verified"
              : "needs_review";
          questions[i].verification_notes = vr.notes?.trim() || null;
        }
      }

      const shouldRefine =
        gateIssues.length > 0 ||
        (pass === 0 &&
          Boolean(
            vr?.needs_refine ||
              vr?.status === "needs_review" ||
              (payload.generation_mode === "deep_verify" &&
                vr?.notes &&
                vr.notes.trim().length > 0 &&
                vr.status !== "ai_verified")
          ));

      if (shouldRefine) {
        refineQueue.push({
          index: i,
          question: questions[i],
          notes:
            [pass === 0 ? vr?.notes?.trim() : "", ...gateIssues]
              .filter(Boolean)
              .join(" ") || "নির্ভুলতা ও স্পষ্টতা উন্নত করুন।",
        });
      }
    }

    if (refineQueue.length === 0) break;

    for (
      let offset = 0;
      offset < refineQueue.length;
      offset += MAX_REFINE_PER_BATCH
    ) {
      if (deadlineMs - Date.now() < 15000) {
        console.warn("[gen] refine skipped due to remaining time budget");
        break;
      }
      if (offset > 0) {
        await sleep(BATCH_PACE_DELAY_MS);
      }
      const refineChunk = refineQueue.slice(
        offset,
        offset + MAX_REFINE_PER_BATCH
      );
      const rStart = Date.now();
      try {
        const refineRes = await callAiJson<RefineResponse>({
          modelTier:
            payload.generation_mode === "deep_verify" ? "verify" : "cheap",
          messages: buildRefineMessages(payload, refineChunk),
          temperature: 0.1,
          maxTokens: 8192,
          deadlineMs,
        });
        console.info(
          `[gen] refine slice=${offset + 1}-${offset + refineChunk.length} done in ${Date.now() - rStart}ms`
        );

        const refinedList = Array.isArray(refineRes.refined)
          ? refineRes.refined
          : [];

        for (const item of refinedList) {
          if (
            typeof item.index === "number" &&
            item.index >= 0 &&
            item.index < questions.length &&
            item.question
          ) {
            questions[item.index] = sanitizeQuestionItem({
              ...normalizeGeneratedQuestion(
                item.question,
                assignedSlots[item.index]
              ),
              verification_status: "ai_verified",
              verification_notes:
                "স্বয়ংক্রিয় যাচাই ও সংশোধনের পর চূড়ান্তকৃত।",
            });
          }
        }
      } catch {
        // Non-fatal: keep current question and let graceful fallback mark needs_review
      }
    }
  }

  // Final pass: sanitize, strip disallowed diagrams, deduplicate stimulus code, and mark graceful fallback
  const finalQuestions = questions.map((q, idx) => {
    const allowDiagram =
      assignedSlots[idx]?.allow_diagram ?? q.question_type === "CQ";
    const cleaned = stripDisallowedDiagram(
      sanitizeQuestionItem(q),
      allowDiagram,
      effectiveSettings.allow_tables
    );
    if (cleaned.stimulus_text && Array.isArray(cleaned.prompt_data?.code_blocks)) {
      const existingCodes = cleaned.prompt_data.code_blocks.map((b) => b.code);
      const deduped = stripDuplicateFencedCode(
        cleaned.stimulus_text,
        existingCodes
      );
      cleaned.stimulus_text = deduped.length > 0 ? deduped : null;
    }

    const residualIssues = checkQuestionIntegrity(cleaned, { allowDiagram });
    if (residualIssues.length > 0) {
      cleaned.verification_status = "needs_review";
      const summary = residualIssues.slice(0, 2).join(" ");
      cleaned.verification_notes = cleaned.verification_notes
        ? `${cleaned.verification_notes} | ${summary}`
        : summary;
    }

    return cleaned;
  });

  console.info(
    `[gen] normalize/validate done | count=${finalQuestions.length} | totalMs=${Date.now() - pipelineStart}`
  );
  return finalQuestions;
}
