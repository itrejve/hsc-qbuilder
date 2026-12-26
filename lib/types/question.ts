import { z } from "zod";
import { COST_CONFIG } from "@/lib/config/cost";
import {
  getHscPaperPattern,
  isHigherMathPaper,
  type CqStructureType,
  type HigherMathSection,
} from "@/lib/config/hsc-pattern";

export const SUBJECT_GROUPS = ["bangla", "english", "ict", "science"] as const;
export type SubjectGroup = (typeof SUBJECT_GROUPS)[number];

export const PROGRAMMING_LANGS = ["none", "c", "python", "both"] as const;
export type ProgrammingLang = (typeof PROGRAMMING_LANGS)[number];

export const DIFFICULTY_TIERS = [
  "easy",
  "medium",
  "hard_unconventional",
] as const;
export type DifficultyTier = (typeof DIFFICULTY_TIERS)[number];

export const STYLE_TAGS = [
  "standard",
  "unconventional",
  "hidden_clue",
] as const;
export type StyleTag = (typeof STYLE_TAGS)[number];

export const FORMAT_TYPES = ["CQ", "MCQ", "GRAMMAR", "MIXED"] as const;
export type FormatType = (typeof FORMAT_TYPES)[number];

export const MCQ_ORDER_MODES = ["easy_to_hard", "shuffle"] as const;
export type McqOrderMode = (typeof MCQ_ORDER_MODES)[number];

export const COGNITIVE_DEPTHS = [
  "direct_concept",
  "indirect_application",
  "reverse_logic",
  "multi_chapter_synthesis",
] as const;
export type CognitiveDepth = (typeof COGNITIVE_DEPTHS)[number];

export const NOVELTY_MODES = [
  "board_standard",
  "unconventional",
  "admission_leaning",
] as const;
export type NoveltyMode = (typeof NOVELTY_MODES)[number];

export const CLUE_STEALTH_LEVELS = ["explicit", "partial", "hidden"] as const;
export type ClueStealth = (typeof CLUE_STEALTH_LEVELS)[number];

export const DISTRACTOR_STRENGTHS = [
  "normal",
  "close_values_common_traps",
] as const;
export type DistractorStrength = (typeof DISTRACTOR_STRENGTHS)[number];

export const GENERATION_MODES = ["standard", "deep_verify"] as const;
export type GenerationMode = (typeof GENERATION_MODES)[number];

export const DIAGRAM_MODES = ["none", "cq_only", "both"] as const;
export type DiagramMode = (typeof DIAGRAM_MODES)[number];

export const DIAGRAM_MODE_LABELS_BN: Record<DiagramMode, string> = {
  none: "চিত্র ছাড়া (শুধু টেক্সট ও সমীকরণ)",
  cq_only: "শুধু CQ-তে চিত্র (MCQ-তে চিত্র নেই)",
  both: "MCQ ও CQ উভয়েই চিত্রসহ",
};

export interface UserIntentOverrides {
  diagram_mode?: DiagramMode;
  board_mcq_pattern?: boolean;
  allow_tables?: boolean;
}

/**
 * Parses Bengali, English, and Banglish intent hints from both
 * `custom_instruction` and `source_text` (in case teachers put directives in notes).
 */
export function parseUserIntentOverrides(
  customInstruction: string = "",
  sourceNotes: string = "",
  formatType?: FormatType
): UserIntentOverrides {
  const combined = `${customInstruction}\n${sourceNotes}`.toLowerCase();
  const overrides: UserIntentOverrides = {};

  const noDiagramPatterns: RegExp[] = [
    /চিত্র\s*(?:ছাড়া|ছাডা|ব্যতীত|লাগবে\s*না|দরকার\s*নেই|দরকার\s*নাই|দিও\s*না|দেবে\s*না|বাদ)/i,
    /(?:citro|chitro|diagram)\s*(?:chara|lagbe\s*na|dorkar\s*nai|dorkar\s*nei|dibe\s*na|bad)/i,
    /(?:citro\s*jukto|chitro\s*jukto|citrojukto|chitrojukto)\s*mcq[^.\n]{0,40}(?:nai|nei|na|chara|bad)/i,
    /\b(?:no|without)\s+diagrams?\b/i,
  ];

  if (noDiagramPatterns.some((re) => re.test(combined))) {
    if (
      formatType === "MIXED" &&
      /\bmcq\b/i.test(combined) &&
      !/\bcq\b/i.test(combined)
    ) {
      overrides.diagram_mode = "cq_only";
    } else {
      overrides.diagram_mode = "none";
    }
  }

  const boardMcqPatterns: RegExp[] = [
    /\b\d+\s*uddipok(?:er|ar)?\s*mcq\b/i,
    /\buddipok(?:er|ar)?\s*mcq\b/i,
    /অভিন্ন\s*তথ্যভিত্তিক/i,
    /বহুপদী\s*সমাপ্তিসূচক/i,
    /উদ্দীপকের?\s*আলোকে/i,
    /\bboard\s*mcq\b/i,
  ];

  if (boardMcqPatterns.some((re) => re.test(combined))) {
    overrides.board_mcq_pattern = true;
  }

  const noTablePatterns: RegExp[] = [
    /kono\s*table(?:\s*data)?\s*(?:hobe\s*na|thakbe\s*na|lagbe\s*na|dorkar\s*nai|dibe\s*na)/i,
    /(?:ojotha\s*)?table(?:\s*data)?\s*(?:chara|lagbe\s*na|hobe\s*na|dorkar\s*nai|dibe\s*na|bad)/i,
    /\b(?:no|without)\s+(?:data\s+)?tables?\b/i,
    /(?:ডেটা\s*)?টেবিল\s*(?:ছাড়া|ছাডা|হবে\s*না|লাগবে\s*না|থাকবে\s*না|দিও\s*না|দরকার\s*নেই|দরকার\s*নাই)/i,
  ];

  if (noTablePatterns.some((re) => re.test(combined))) {
    overrides.allow_tables = false;
  }

  return overrides;
}

export function getDefaultDiagramMode(formatType: FormatType): DiagramMode {
  if (formatType === "MCQ" || formatType === "GRAMMAR") return "none";
  return "cq_only";
}

export function getDefaultAllowTables(paperSubject?: string | null): boolean {
  return !isHigherMathPaper(paperSubject);
}

export function resolveEffectiveSettings(payload: {
  format_type: FormatType;
  paper_subject?: string;
  diagram_mode?: DiagramMode;
  board_mcq_pattern?: boolean;
  allow_tables?: boolean;
  mcq_config?: { total: number };
  design_controls: { custom_instruction: string; source_text: string };
}): {
  diagram_mode: DiagramMode;
  board_mcq_pattern: boolean;
  allow_tables: boolean;
} {
  const baseDiagramMode =
    payload.diagram_mode ?? getDefaultDiagramMode(payload.format_type);
  const baseBoardMcq =
    payload.board_mcq_pattern ?? (payload.mcq_config?.total ?? 0) >= 10;
  const baseAllowTables =
    payload.allow_tables ?? getDefaultAllowTables(payload.paper_subject);

  const overrides = parseUserIntentOverrides(
    payload.design_controls.custom_instruction,
    payload.design_controls.source_text,
    payload.format_type
  );

  return {
    diagram_mode: overrides.diagram_mode ?? baseDiagramMode,
    board_mcq_pattern: overrides.board_mcq_pattern ?? baseBoardMcq,
    allow_tables: overrides.allow_tables ?? baseAllowTables,
  };
}

export const SUBJECT_GROUP_LABELS_BN: Record<SubjectGroup, string> = {
  bangla: "বাংলা",
  english: "ইংরেজি",
  ict: "ICT (C ও Python)",
  science: "বিজ্ঞান",
};

export const PAPER_SUBJECTS_BY_GROUP: Record<SubjectGroup, readonly string[]> =
  {
    bangla: ["বাংলা ১ম পত্র", "বাংলা ২য় পত্র"],
    english: ["ইংরেজি ১ম পত্র", "ইংরেজি ২য় পত্র"],
    ict: ["তথ্য ও যোগাযোগ প্রযুক্তি (ICT)"],
    science: [
      "পদার্থবিজ্ঞান ১ম পত্র",
      "পদার্থবিজ্ঞান ২য় পত্র",
      "রসায়ন ১ম পত্র",
      "রসায়ন ২য় পত্র",
      "উচ্চতর গণিত ১ম পত্র",
      "উচ্চতর গণিত ২য় পত্র",
      "জীববিজ্ঞান ১ম পত্র (উদ্ভিদবিজ্ঞান)",
      "জীববিজ্ঞান ২য় পত্র (প্রাণিবিজ্ঞান)",
    ],
  };

export const ICT_CHAPTERS = [
  { value: 1, label: "অধ্যায় ১: বিশ্ব ও বাংলাদেশ প্রেক্ষিত" },
  { value: 2, label: "অধ্যায় ২: কমিউনিকেশন সিস্টেমস ও নেটওয়ার্কিং" },
  { value: 3, label: "অধ্যায় ৩: সংখ্যা পদ্ধতি ও ডিজিটাল ডিভাইস" },
  { value: 4, label: "অধ্যায় ৪: ওয়েব ডিজাইন পরিচিতি এবং HTML" },
  { value: 5, label: "অধ্যায় ৫: প্রোগ্রামিং ভাষা (C ও Python)" },
  { value: 6, label: "অধ্যায় ৬: ডেটাবেজ ম্যানেজমেন্ট সিস্টেম (SQL)" },
] as const;

export const PROGRAMMING_LANG_LABELS_BN: Record<ProgrammingLang, string> = {
  none: "প্রযোজ্য নয়",
  c: "শুধু C",
  python: "শুধু Python",
  both: "C ও Python দুটোই / তুলনামূলক",
};

export const DIFFICULTY_TIER_LABELS_BN: Record<DifficultyTier, string> = {
  easy: "সহজ",
  medium: "মধ্যম",
  hard_unconventional: "কঠিন / অগতানুগতিক",
};

export const STYLE_TAG_LABELS_BN: Record<StyleTag, string> = {
  standard: "স্ট্যান্ডার্ড বোর্ড ধাঁচ",
  unconventional: "অগতানুগতিক / ব্যতিক্রমী",
  hidden_clue: "হিডেন ক্লু / বিশ্লেষণধর্মী",
};

export const FORMAT_TYPE_LABELS_BN: Record<FormatType, string> = {
  CQ: "সৃজনশীল (CQ)",
  MCQ: "বহুনির্বাচনী (MCQ)",
  GRAMMAR: "ব্যাকরণ / গ্রামার (GRAMMAR)",
  MIXED: "মিশ্র (CQ + MCQ)",
};

export const COGNITIVE_DEPTH_LABELS_BN: Record<CognitiveDepth, string> = {
  direct_concept: "সরাসরি ধারণা",
  indirect_application: "পরোক্ষ প্রয়োগ",
  reverse_logic: "বিপরীত যুক্তি",
  multi_chapter_synthesis: "বহু-অধ্যায় সমন্বয়",
};

export const NOVELTY_MODE_LABELS_BN: Record<NoveltyMode, string> = {
  board_standard: "বোর্ড স্ট্যান্ডার্ড",
  unconventional: "অগতানুগতিক",
  admission_leaning: "অ্যাডমিশন-ঘেঁষা",
};

export const CLUE_STEALTH_LABELS_BN: Record<ClueStealth, string> = {
  explicit: "স্পষ্ট ক্লু",
  partial: "আংশিক ইঙ্গিত",
  hidden:
    "লুকানো ক্লু (সরাসরি উত্তর ধরা কঠিন, কিন্তু যৌক্তিকভাবে একটিই সমাধানযোগ্য)",
};

export const DISTRACTOR_STRENGTH_LABELS_BN: Record<DistractorStrength, string> =
  {
    normal: "সাধারণ",
    close_values_common_traps: "কাছাকাছি মান ও সাধারণ ভুলনির্ভর",
  };

export const BANGLA2_GRAMMAR_OPTIONS = [
  "উচ্চারণ",
  "বানান",
  "সমাস",
  "বাক্য রূপান্তর",
  "অপপ্রয়োগ/শুদ্ধি",
  "নির্মিতি/প্রতিবেদন/সংলাপ",
] as const;

export const ENGLISH1_ITEM_OPTIONS = [
  "Passage MCQ (Reading আইটেম, ৫ নম্বর)",
  "Flow-chart",
  "Summary",
  "Cloze with clues",
  "Cloze without clues",
  "Rearrange",
  "Graph/Chart",
] as const;

export const ENGLISH2_GRAMMAR_OPTIONS = [
  "Articles",
  "Prepositions",
  "Right form of verbs",
  "Modifiers",
  "Connectors",
  "Narration",
  "Completing sentences",
] as const;

export const MUST_INCLUDE_CHIPS = [
  "বাস্তব ডেটা টেবিল",
  "কমপক্ষে ২টি ধারণার সমন্বয়",
  "অপ্রাসঙ্গিক তথ্য (Distractor)",
  "একক পরিবর্তনের ফাঁদ",
  "বিপরীতমুখী হিসাব",
] as const;

export const FORBIDDEN_CHIPS = [
  "উদ্দীপকে মূল সূত্র/অধ্যায়ের নাম লেখা নিষেধ",
  "পরিচিত গাইডের উদাহরণ/গোল সংখ্যা নিষেধ",
  "সরাসরি হ্যাঁ/না প্রশ্ন নিষেধ",
] as const;

export interface CqSubpartDifficulties {
  ko: DifficultyTier;
  kho: DifficultyTier;
  go: DifficultyTier;
  gho?: DifficultyTier;
}

export interface CqSlotConfig {
  slot_number: number;
  difficulty_tier: DifficultyTier;
  style_tag: StyleTag;
  section?: HigherMathSection;
  subparts?: CqSubpartDifficulties;
}

const difficultyTierSchema = z.enum(DIFFICULTY_TIERS);
const styleTagSchema = z.enum(STYLE_TAGS);
const cqStructureSchema = z.enum(["3_parts", "4_parts"]);
const higherMathSectionSchema = z.enum(["ক-বিভাগ", "খ-বিভাগ"]);

const cqSubpartSchema = z.object({
  ko: difficultyTierSchema,
  kho: difficultyTierSchema,
  go: difficultyTierSchema,
  gho: difficultyTierSchema.optional(),
});

const cqSlotSchema = z.object({
  slot_number: z.number().int().min(1),
  difficulty_tier: difficultyTierSchema,
  style_tag: styleTagSchema,
  section: higherMathSectionSchema.optional(),
  subparts: cqSubpartSchema.optional(),
});

const chapterPlanSlotSchema = z.object({
  slot: z.number().int().min(1),
  chapterNumber: z.number().int().min(1),
  chapterTitle: z.string().trim().min(1),
  difficulty_tier: difficultyTierSchema,
  style_tag: styleTagSchema,
  section: higherMathSectionSchema.optional(),
});

export type ChapterPlanSlotConfig = z.infer<typeof chapterPlanSlotSchema>;

export type { CqStructureType, HigherMathSection };

export interface QuestionBuilderLimits {
  maxMcq: number;
  maxCq: number;
}

export function createQuestionBuilderSchema(
  limits: QuestionBuilderLimits = {
    maxMcq: COST_CONFIG.MAX_MCQ_PER_REQUEST,
    maxCq: COST_CONFIG.MAX_CQ_PER_REQUEST,
  }
) {
  return z
    .object({
      title: z
        .string()
        .trim()
        .min(3, "প্রশ্নপত্রের শিরোনাম কমপক্ষে ৩ অক্ষরের হতে হবে।")
        .max(160, "প্রশ্নপত্রের শিরোনাম সর্বোচ্চ ১৬০ অক্ষরের হতে পারবে।"),
      institute_name: z
        .string()
        .trim()
        .max(120, "প্রতিষ্ঠানের নাম সর্বোচ্চ ১২০ অক্ষরের হতে পারবে।")
        .default(""),
      duration_minutes: z
        .number()
        .int("সময় পূর্ণসংখ্যা (মিনিট) হতে হবে।")
        .min(5, "সময় কমপক্ষে ৫ মিনিট হতে হবে।")
        .max(300, "সময় সর্বোচ্চ ৩০০ মিনিট হতে পারবে।"),
      total_marks: z
        .number()
        .int("পূর্ণমান পূর্ণসংখ্যা হতে হবে।")
        .min(1, "পূর্ণমান কমপক্ষে ১ হতে হবে।")
        .max(200, "পূর্ণমান সর্বোচ্চ ২০০ হতে পারবে।"),
      subject_group: z.enum(SUBJECT_GROUPS),
      paper_subject: z
        .string()
        .trim()
        .min(1, "অনুগ্রহ করে বিষয়/পত্র নির্বাচন করুন।"),
      ict_chapter: z.number().int().min(0).max(6).nullable().optional(),
      programming_lang: z.enum(PROGRAMMING_LANGS).default("none"),
      chapter_topic: z
        .string()
        .trim()
        .min(2, "অধ্যায় বা টপিকের নাম লিখুন (কমপক্ষে ২ অক্ষর)।")
        .max(200, "অধ্যায় বা টপিক সর্বোচ্চ ২০০ অক্ষরের হতে পারবে।"),
      format_type: z.enum(FORMAT_TYPES),

      subject_options: z.object({
        bangla1: z
          .object({
            parallel_stimulus: z.boolean(),
            source_only_mode: z.boolean(),
            multi_statement_mcq: z.boolean(),
            shared_stem_mcq: z.boolean(),
          })
          .optional(),
        bangla2: z
          .object({
            grammar_items: z.array(z.string()),
          })
          .optional(),
        english1: z
          .object({
            passage: z.string().max(8000, "প্যাসেজ সর্বোচ্চ ৮,০০০ অক্ষরের হতে পারবে।"),
            items: z.array(z.string()),
          })
          .optional(),
        english2: z
          .object({
            grammar_items: z.array(z.string()),
          })
          .optional(),
        ict: z
          .object({
            number_system_twos_complement: z.boolean(),
            logic_gate_truth_table: z.boolean(),
            html_debugging: z.boolean(),
            sql_table_query: z.boolean(),
            code_tracing_debugging: z.boolean(),
          })
          .optional(),
        science: z
          .object({
            unit_conversion_trap: z.boolean(),
            reverse_logic_question: z.boolean(),
            reaction_condition_balancing: z.boolean(),
            punnett_square_table: z.boolean(),
            diagram_placeholder: z.boolean(),
          })
          .optional(),
      }),

      mcq_config: z
        .object({
          total: z.number().int().min(0),
          easy: z.number().int().min(0),
          medium: z.number().int().min(0),
          hard_unconventional: z.number().int().min(0),
          order_mode: z.enum(MCQ_ORDER_MODES),
        })
        .optional(),

      cq_config: z
        .object({
          total: z.number().int().min(0),
          cq_structure: cqStructureSchema.default("4_parts"),
          per_subpart_difficulty: z.boolean(),
          slots: z.array(cqSlotSchema),
        })
        .optional(),

      design_controls: z.object({
        cognitive_depth: z.enum(COGNITIVE_DEPTHS),
        novelty_mode: z.enum(NOVELTY_MODES),
        clue_stealth: z.enum(CLUE_STEALTH_LEVELS),
        distractor_strength: z.enum(DISTRACTOR_STRENGTHS),
        must_include: z.array(z.string()),
        forbidden: z.array(z.string()),
        source_text: z
          .string()
          .max(10000, "শিক্ষকের সোর্স টেক্সট সর্বোচ্চ ১০,০০০ অক্ষরের হতে পারবে।"),
        custom_instruction: z
          .string()
          .max(2000, "অতিরিক্ত নির্দেশনা সর্বোচ্চ ২,০০০ অক্ষরের হতে পারবে।"),
      }),

      generation_mode: z.enum(GENERATION_MODES),
      diagram_mode: z.enum(DIAGRAM_MODES).optional(),
      board_mcq_pattern: z.boolean().optional(),
      allow_tables: z.boolean().optional(),
      chapter_plan: z.array(chapterPlanSlotSchema).optional(),
    })
    .superRefine((data, ctx) => {
      // Validate paper_subject belongs to subject_group
      const allowedPapers = PAPER_SUBJECTS_BY_GROUP[data.subject_group];
      if (!allowedPapers.includes(data.paper_subject)) {
        ctx.addIssue({
          code: "custom",
          path: ["paper_subject"],
          message: "নির্বাচিত বিষয় গ্রুপের সাথে পত্র/বিষয়ের মিল নেই।",
        });
      }

      // Validate format_type against official HSC pattern for this paper
      const pattern = getHscPaperPattern(data.paper_subject);
      if (!pattern.allowed_formats.includes(data.format_type)) {
        ctx.addIssue({
          code: "custom",
          path: ["format_type"],
          message:
            pattern.no_mcq_cq_note ??
            `${data.paper_subject}-এর জন্য নির্বাচিত ফরম্যাট অনুমোদিত নয়।`,
        });
      }

      // ICT chapter 5 requires programming_lang in c/python/both; chapter 0/null means auto/range
      if (data.subject_group === "ict") {
        if (data.ict_chapter === 5 && data.programming_lang === "none") {
          ctx.addIssue({
            code: "custom",
            path: ["programming_lang"],
            message:
              "ICT অধ্যায় ৫-এর জন্য C, Python অথবা C ও Python উভয়ই নির্বাচন করুন।",
          });
        }
      }

      // Subject-specific item selection hints when GRAMMAR format is selected
      if (
        data.format_type === "GRAMMAR" &&
        data.paper_subject === "বাংলা ২য় পত্র" &&
        (data.subject_options.bangla2?.grammar_items.length ?? 0) === 0
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["subject_options", "bangla2", "grammar_items"],
          message: "বাংলা ২য় পত্রের জন্য কমপক্ষে ১টি ব্যাকরণ আইটেম নির্বাচন করুন।",
        });
      }

      if (
        data.format_type === "GRAMMAR" &&
        data.paper_subject === "ইংরেজি ২য় পত্র" &&
        (data.subject_options.english2?.grammar_items.length ?? 0) === 0
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["subject_options", "english2", "grammar_items"],
          message: "ইংরেজি ২য় পত্রের জন্য কমপক্ষে ১টি গ্রামার আইটেম নির্বাচন করুন।",
        });
      }

      // MCQ validation
      if (data.format_type === "MCQ" || data.format_type === "MIXED") {
        const mcq = data.mcq_config;
        if (!mcq || mcq.total < 1) {
          ctx.addIssue({
            code: "custom",
            path: ["mcq_config", "total"],
            message: "MCQ সংখ্যা কমপক্ষে ১ হতে হবে।",
          });
        } else {
          if (mcq.total > limits.maxMcq) {
            ctx.addIssue({
              code: "custom",
              path: ["mcq_config", "total"],
              message: `প্রতি রিকোয়েস্টে সর্বোচ্চ ${limits.maxMcq}টি MCQ নির্বাচন করা যাবে।`,
            });
          }
          const sum = mcq.easy + mcq.medium + mcq.hard_unconventional;
          if (sum !== mcq.total) {
            ctx.addIssue({
              code: "custom",
              path: ["mcq_config"],
              message: `MCQ-এর সহজ (${mcq.easy}) + মধ্যম (${mcq.medium}) + কঠিন (${mcq.hard_unconventional}) = ${sum}, যা মোট সংখ্যার (${mcq.total}) সমান হতে হবে।`,
            });
          }
        }
      }

      // CQ validation
      if (data.format_type === "CQ" || data.format_type === "MIXED") {
        const cq = data.cq_config;
        if (!cq || cq.total < 1) {
          ctx.addIssue({
            code: "custom",
            path: ["cq_config", "total"],
            message: "CQ সংখ্যা কমপক্ষে ১ হতে হবে।",
          });
        } else {
          if (cq.total > limits.maxCq) {
            ctx.addIssue({
              code: "custom",
              path: ["cq_config", "total"],
              message: `প্রতি রিকোয়েস্টে সর্বোচ্চ ${limits.maxCq}টি CQ নির্বাচন করা যাবে।`,
            });
          }
          if (cq.slots.length !== cq.total) {
            ctx.addIssue({
              code: "custom",
              path: ["cq_config", "slots"],
              message: "প্রতিটি CQ স্লটের কনফিগারেশন সম্পূর্ণ হতে হবে।",
            });
          }
        }
      }
    });
}

export const questionBuilderPayloadSchema = createQuestionBuilderSchema();
export type QuestionBuilderPayload = z.infer<
  typeof questionBuilderPayloadSchema
>;

export interface ProfileRecord {
  id: string;
  institute_name: string | null;
  plan: string | null;
  plan_slug?: string | null;
  role?: "user" | "admin" | string | null;
  is_suspended?: boolean | null;
  monthly_credits_limit: number;
  monthly_credits_used: number;
  bonus_credits: number;
}

export interface QuestionSetRecord {
  id: string;
  user_id?: string;
  title?: string | null;
  subject_group?: SubjectGroup | string | null;
  subject?: string | null;
  chapter?: string | null;
  programming_lang?: ProgrammingLang | string | null;
  difficulty_tier?: DifficultyTier | string | null;
  style_tag?: StyleTag | string | null;
  created_at?: string | null;
}
