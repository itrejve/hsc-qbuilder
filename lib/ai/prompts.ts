import { getHscPaperPattern } from "@/lib/config/hsc-pattern";
import {
  resolveEffectiveSettings,
  type CqStructureType,
  type CqSubpartDifficulties,
  type DifficultyTier,
  type HigherMathSection,
  type ProgrammingLang,
  type QuestionBuilderPayload,
  type StyleTag,
} from "@/lib/types/question";
import type { ChatMessage } from "./client";

export type QuestionKind = "MCQ" | "CQ" | "GRAMMAR";
export type McqSubtype = "single" | "multi_statement" | "shared_stem";

export interface QuestionSlotRequest {
  slot_index: number;
  question_type: QuestionKind;
  difficulty_tier: DifficultyTier;
  style_tag: StyleTag;
  sub_difficulty_json: CqSubpartDifficulties | null;
  programming_lang: ProgrammingLang;
  section?: HigherMathSection;
  cq_structure?: CqStructureType;
  target_chapter?: string;
  target_chapter_number?: number;
  target_subtopic_hint?: string;
  mcq_subtype?: McqSubtype;
  shared_group_id?: string;
  group_label?: string;
  allow_diagram?: boolean;
}

export interface GeneratedCodeBlock {
  lang: "c" | "python" | "html" | "sql";
  code: string;
}

export interface GeneratedSubQuestion {
  label: "ক" | "খ" | "গ" | "ঘ";
  marks: number;
  text: string;
  difficulty_tier?: DifficultyTier;
}

export interface GeneratedPromptData {
  question?: string;
  options?: Array<{ key: "ক" | "খ" | "গ" | "ঘ"; text: string }>;
  section?: HigherMathSection;
  sub_questions?: GeneratedSubQuestion[];
  parts?: GeneratedSubQuestion[];
  instruction?: string;
  items?: Array<{ number: number; text: string }>;
  code_blocks?: GeneratedCodeBlock[];
}

export interface GeneratedAnswerData {
  correct_key?: "ক" | "খ" | "গ" | "ঘ";
  explanation?: string;
  answers?: Array<{ label: "ক" | "খ" | "গ" | "ঘ"; text: string }>;
  solutions?: Array<{ number: number; answer: string; explanation?: string }>;
  marking_rubric?: string;
  diagram?: Record<string, unknown>;
}

export interface GeneratedQuestionItem {
  question_type: QuestionKind;
  difficulty_tier: DifficultyTier;
  style_tag: StyleTag;
  sub_difficulty_json: CqSubpartDifficulties | null;
  programming_lang: ProgrammingLang;
  stimulus_text: string | null;
  stimulus_meta?: Record<string, unknown>;
  prompt_data: GeneratedPromptData;
  answer_data: GeneratedAnswerData;
  verification_status: "ai_verified" | "needs_review" | "program_verified";
  verification_notes: string | null;
}

function buildSubjectRulesText(
  payload: QuestionBuilderPayload,
  batchAllowsDiagram: boolean
): string {
  const lines: string[] = [];

  if (payload.subject_group === "bangla") {
    if (payload.paper_subject === "বাংলা ১ম পত্র" && payload.subject_options.bangla1) {
      const b1 = payload.subject_options.bangla1;
      lines.push(
        `বাংলা ১ম পত্র নির্দেশনা: সমান্তরাল উদ্দীপক=${b1.parallel_stimulus}, সোর্স-অনলি মোড=${b1.source_only_mode}, বহুপদী MCQ=${b1.multi_statement_mcq}, অভিন্ন তথ্যভিত্তিক MCQ=${b1.shared_stem_mcq}।`
      );
    }
    if (payload.paper_subject === "বাংলা ২য় পত্র" && payload.subject_options.bangla2) {
      lines.push(
        `বাংলা ২য় পত্র ব্যাকরণ আইটেম: ${payload.subject_options.bangla2.grammar_items.join(", ") || "বোর্ড স্ট্যান্ডার্ড ব্যাকরণ"}।`
      );
    }
  } else if (payload.subject_group === "english") {
    if (payload.paper_subject === "ইংরেজি ১ম পত্র" && payload.subject_options.english1) {
      const e1 = payload.subject_options.english1;
      lines.push(
        `English 1st Paper Reading & Writing items: ${e1.items.join(", ") || "Passage MCQ (5 marks), Flow-chart, Summary"}. Write questions & answers in standard HSC English. If Passage MCQ is selected, generate ONLY a short 5-mark reading comprehension MCQ set (e.g., 5 questions × 1 mark or 10 × 0.5 mark from the passage)—NEVER 25/30 standalone OMR MCQs.`
      );
      if (e1.passage.trim()) {
        lines.push(`Provided Passage:\n${e1.passage.trim()}`);
      }
    }
    if (payload.paper_subject === "ইংরেজি ২য় পত্র" && payload.subject_options.english2) {
      lines.push(
        `English 2nd Paper Contextual Passage-based Grammar & Composition items: ${e1Fallback(payload.subject_options.english2.grammar_items)}. NEVER generate MCQ or CQ questions for English 2nd Paper. Write questions & answers in standard HSC English.`
      );
    }
  } else if (payload.subject_group === "ict") {
    const isAutoRange = !payload.ict_chapter || payload.ict_chapter === 0;
    lines.push(
      isAutoRange
        ? "ICT অধ্যায়: প্রতিটি স্লটে নির্ধারিত `target_chapter` অনুযায়ী (অধ্যায় ১–৬ রেঞ্জ অটো) প্রশ্ন তৈরি করো।"
        : `ICT অধ্যায়: অধ্যায় ${payload.ict_chapter}।`
    );
    if (payload.ict_chapter === 5 || isAutoRange) {
      if (payload.programming_lang === "c") {
        lines.push(
          "অধ্যায় ৫ প্রোগ্রামিং ভাষা: শুধু নির্ভুল C প্রোগ্রামিং (ANSI C / stdio.h) ব্যবহার করো। কোড `prompt_data.code_blocks`-এ lang='c' দিয়ে দাও।"
        );
      } else if (payload.programming_lang === "python") {
        lines.push(
          "অধ্যায় ৫ প্রোগ্রামিং ভাষা: শুধু নির্ভুল Python 3 ব্যবহার করো। কোড `prompt_data.code_blocks`-এ lang='python' দিয়ে দাও।"
        );
      } else if (payload.programming_lang === "both") {
        lines.push(
          "অধ্যায় ৫ প্রোগ্রামিং ভাষা: C এবং Python 3 উভয় ভাষাতেই তুলনামূলক বা সমতুল্য কোড ও ট্রেসিং প্রশ্ন দাও (`code_blocks`-এ যথাক্রমে lang='c' ও lang='python')।"
        );
      }
    }
    if (payload.subject_options.ict) {
      const ict = payload.subject_options.ict;
      lines.push(
        `ICT বিশেষ অপশন: সংখ্যা পদ্ধতি/2's Complement=${ict.number_system_twos_complement}, লজিক গেট/সত্যক সারণি=${ict.logic_gate_truth_table}, HTML ডিবাগিং=${ict.html_debugging}, SQL টেবিল=${ict.sql_table_query}, কোড ট্রেসিং/ডিবাগিং=${ict.code_tracing_debugging}।`
      );
      if ((payload.ict_chapter === 3 || isAutoRange) && ict.logic_gate_truth_table && batchAllowsDiagram) {
        lines.push(
          'ICT অধ্যায় ৩ লজিক গেট ডায়াগ্রাম নিয়ম: লজিক সার্কিটের প্রশ্ন হলে অবশ্যই `stimulus_meta.diagram` এ বৈধ `{"type":"logic_circuit","title":"...","expression":"...","inputs":["A","B"],"gates":[{"id":"g1","gate":"NOT","inputs":["A"]},...],"output_from":"g_last","output_label":"Y"}` (চক্রাকার নয়, সব input ID বৈধ) দাও। সত্যক সারণি লাগলে `answer_data.diagram` বা `stimulus_meta.diagram`-এ `{"type":"truth_table","headers":[...],"rows":[...]}` দাও। কখনো কাঁচা `<svg>` লিখবে না।'
        );
      }
    }
    lines.push(
      [
        "ICT SQL / HTML / কোড উত্তর-ফাঁস প্রতিরোধ ও সামঞ্জস্য নিয়ম (অত্যন্ত জরুরি):",
        "- অধ্যায় ৬ (SQL/ডেটাবেজ), অধ্যায় ৪ (HTML), বা অধ্যায় ৫ (C/Python) প্রশ্নে (গ) বা (ঘ) যদি কোনো কুয়েরি বা প্রোগ্রাম লিখতে বলে, তবে উদ্দীপকের কোড ব্লকে কখনোই সেই কাঙ্ক্ষিত উত্তর কোডটি দেবে না! উদ্দীপকে কেবল টেবিল/ডেটা/স্কিমা/প্রয়োজনীয়তা থাকবে (অথবা ডিবাগিং প্রশ্ন হলে ইচ্ছাকৃতভাবে ত্রুটিপূর্ণ কোড থাকবে)।",
        "- SQL টেবিলের নাম উদ্দীপক, ডেটা টেবিল হেডার ও SQL উত্তরে হুবহু একরকম রাখো (যেমন `Order` নাকি `Orders` — বানান বদলাবে না)।",
        "- C/Python কোডে `stimulus_text`-এ যেসব ত্রুটি বা বৈশিষ্ট্যের কথা বলা হবে (যেমন পয়েন্টার, 2D অ্যারে, গ্লোবাল ভ্যারিয়েবল, স্ট্যাক ওভারফ্লো), সেগুলো অবশ্যই প্রদত্ত কোড ব্লকে বাস্তবে থাকতে হবে।",
      ].join("\n")
    );
  } else if (payload.subject_group === "science" && payload.subject_options.science) {
    const sc = payload.subject_options.science;
    lines.push(
      `বিজ্ঞান বিশেষ অপশন: একক পরিবর্তনের ফাঁদ=${sc.unit_conversion_trap}, বিপরীতমুখী প্রশ্ন=${sc.reverse_logic_question}, বিক্রিয়ার শর্ত/সমতা=${sc.reaction_condition_balancing}, পানেট স্কয়ার=${sc.punnett_square_table}, চিত্র প্লেসহোল্ডার=${batchAllowsDiagram ? sc.diagram_placeholder : false}।`
    );
    if (payload.paper_subject.includes("রসায়ন")) {
      if (batchAllowsDiagram) {
        lines.push(
          [
            "রসায়ন ১ম ও ২য় পত্র ডায়াগ্রাম ও সমীকরণ নিয়ম (অত্যন্ত জরুরি):",
            "- অজৈব/ভৌত রাসায়নিক বিক্রিয়ার জন্য সবসময় KaTeX `\\ce{...}` ব্যবহার করো এবং প্রয়োজনে `stimulus_meta.diagram` এ `{\"type\":\"chemical_reaction\",\"title\":\"...\",\"equations\":[{\"ce\":\"N2(g) + 3H2(g) <=> 2NH3(g)\",\"condition_above\":\"Fe, 450°C\",\"condition_below\":\"200 atm\",\"delta_h\":\"\\\\Delta H = -92 kJ/mol\"}]}` দাও।",
            "- গ্যালভানিক কোষ, তড়িৎ বিশ্লেষণ, টাইট্রেশন বা ২ বা ততোধিক গ্যাস সিলিন্ডার/পাত্রের প্রশ্ন (যেমন 2 L সিলিন্ডারে A গ্যাস ও 3 L সিলিন্ডারে B গ্যাস স্টপকক দিয়ে যুক্ত) হলে অবশ্যই সংশ্লিষ্ট `stimulus_meta.diagram` (`galvanic_cell` / `electrolysis_cell` / `titration_setup` / `gas_container` with `connected_stopcock: true`) JSON দাও এবং তখন `stimulus_text`-এ `[চিত্র যুক্ত করুন]` লিখবে না।",
            "- জৈব রসায়নের প্রশ্ন/বিক্রিয়া হলে `stimulus_meta.diagram` এ `{\"type\":\"organic_reaction\",\"steps\":[...]}` দাও। উদ্দীপকে ২ বা তার বেশি বিক্রিয়া থাকলে (যেমন ইথাইল ব্রোমাইড `CCBr`-এর সাথে `জলীয় NaOH` → ইথানল `CCO`, এবং `অ্যালকোহলীয় KOH` + `তাপ` → ইথিন `C=C`) `steps` অ্যারেতে প্রতিটি বিক্রিয়ার জন্যই আলাদা এন্ট্রি ও বৈধ canonical SMILES অবশ্যই দাও।",
            "- `stimulus_meta.diagram`-এ `data_table` বা `truth_table` দিলে `stimulus_text`-এ কখনো Markdown টেবিল (`|---|`) লিখবে না এবং উদ্দীপকের শেষে `[A দ্রবণের সাথে B দ্রবণ মিশ্রিত করলে...]` ধরনের ব্র্যাকেট-বদ্ধ মেটা-নোট লিখবে না।",
            "- একটি প্রশ্নে কখনো অপ্রাসঙ্গিক দুটি অধ্যায় বা অন্য পত্রের অধ্যায় (যেমন রসায়ন ২য় পত্রে ১ম পত্রের Ksp বা বাফার) ঢোকাবে না। কখনো কাঁচা `<svg>` লিখবে না।",
          ].join("\n")
        );
      } else {
        lines.push(
          [
            "রসায়ন টেক্সট-ভিত্তিক নিয়ম (চিত্র সম্পূর্ণ নিষিদ্ধ):",
            "- কোনো অবস্থাতেই `stimulus_meta.diagram` তৈরি করবে না এবং 'নিচের চিত্র', 'নিচের কোষ ডায়াগ্রাম', বা 'নিচের সারণি' নির্ভর প্রশ্ন লিখবে না।",
            "- সব রাসায়নিক সংকেত ও সমীকরণ পরিষ্কার KaTeX `$\\ce{...}$` টেক্সট আকারে লেখো।",
            "- একটি প্রশ্নে কখনো অপ্রাসঙ্গিক দুটি অধ্যায় বা অন্য পত্রের অধ্যায় ঢোকাবে না।",
          ].join("\n")
        );
      }
    }
  }

  const pattern = getHscPaperPattern(payload.paper_subject);
  if (pattern.is_higher_math && pattern.higher_math_sections) {
    const isThreeParts =
      (payload.cq_config?.cq_structure ?? "3_parts") === "3_parts";
    lines.push(
      `উচ্চতর গণিত বিশেষ নিয়ম (${payload.paper_subject}): প্রতিটি CQ-তে prompt_data.section অবশ্যই স্লট অনুযায়ী "ক-বিভাগ" (${pattern.higher_math_sections.ka}) অথবা "খ-বিভাগ" (${pattern.higher_math_sections.kha}) বসাও।`
    );
    lines.push(
      isThreeParts
        ? "উচ্চতর গণিত CQ কাঠামো (৩-অংশ): প্রতিটি CQ-তে ঠিক ৩টি অংশ রাখো — ক (২ নম্বর), খ (৪ নম্বর), গ (৪ নম্বর), মোট ১০ নম্বর (`sub_questions` ও `answers`-এ শুধু ক, খ, গ)।"
        : "উচ্চতর গণিত CQ কাঠামো (৪-অংশ): প্রতিটি CQ-তে ৪টি অংশ রাখো — ক (১), খ (২), গ (৩), ঘ (৪), মোট ১০ নম্বর।"
    );
  }

  return lines.join("\n");
}

function e1Fallback(items: string[]): string {
  return items.length > 0
    ? items.join(", ")
    : "Articles, Prepositions, Right form of verbs";
}

export function buildDraftMessages(
  payload: QuestionBuilderPayload,
  slots: QuestionSlotRequest[],
  previousSubQuestions: string[] = [],
  previousStimuliSummaries: string[] = [],
  forbiddenTopics: string[] = []
): ChatMessage[] {
  const isEnglishSubject = payload.subject_group === "english";
  const effective = resolveEffectiveSettings(payload);
  const batchAllowsDiagram = slots.some((s) =>
    s.allow_diagram !== undefined
      ? s.allow_diagram
      : effective.diagram_mode === "both" ||
        (effective.diagram_mode === "cq_only" && s.question_type === "CQ")
  );
  const hasMultiStatement = slots.some((s) => s.mcq_subtype === "multi_statement");
  const hasSharedStem = slots.some((s) => s.mcq_subtype === "shared_stem");

  const systemPrompt = [
    "You are an expert Bangladesh NCTB HSC exam question author and curriculum specialist.",
    isEnglishSubject
      ? "Write all question stems, options, and answers in clear academic HSC English."
      : "Write all question stems, options, and answers in natural, accurate HSC Bengali (বাংলা). Keep technical terms, variable names, and code in English where standard.",
    "For mathematical equations, physics/chemistry formulas, and numbers with powers, ALWAYS use KaTeX-compatible LaTeX delimiters: inline `$...$` and display `$$...$$`.",
    "STRICT MATH/CHEM DELIMITER RULE: কখনোই `\\$` লিখবে না—প্রতিটি `\\ce{...}`, `\\text{...}`, `^\\circ`, `E^\\circ_{\\text{cell}}`, বা গাণিতিক চিহ্ন সবসময় সাধারণ `$ ... $`-এর ভেতরে লিখবে (বাইরে কাঁচা ব্যাকস্ল্যাশ কমান্ড নয়)। ডেটা টেবিলে আন্ডারস্কোরের বদলে `P₁`, `P₂`, `P₃` বা `$P_3$` ব্যবহার করবে। বাংলা ইউনিট (যেমন মিনিট, গ্রাম, বাইট) `\\text{}` ছাড়াই সাধারণ বাংলায় লেখো (যেমন `30 মিনিট`) এবং খালি `\\text{}` কখনো ব্যবহার করবে না।",
    "STRICT SINGLE-CHAPTER-PER-CQ RULE: ব্যবহারকারী একাধিক অধ্যায়ের রেঞ্জ (যেমন `chapter 1 to 4`) দিলে প্রশ্নপত্রে প্রশ্নগুলো আলাদা আলাদা অধ্যায়ে ভাগ করো (যেমন CQ-1 পরিবেশ রসায়ন, CQ-2 জৈব রসায়ন, CQ-3 পরিমাণগত রসায়ন, CQ-4 তড়িৎ রসায়ন)—কিন্তু একটি একক CQ-এর ভেতরে কখনো ২–৩টি অসম্পর্কিত অধ্যায় জোড়া দেবে না। উদ্দীপকে যে যৌগ/পাত্রের নাম ব্যবহার করবে (`A`, `B`, `C`), ক–ঘ প্রশ্নে হুবহু সেই নামই ব্যবহার করবে (অস্তিত্বহীন `'ঘ'` বা অন্য নাম লিখবে না)।",
    batchAllowsDiagram
      ? "UNIVERSAL DIAGRAM & ANTI-LEAK RULE (ALL 7 SUBJECTS): উদ্দীপকে কোনো পাত্র/সিলিন্ডার (`gas_container`), বুরেট/টাইট্রেশন (`titration_setup`), তড়িৎ বিশ্লেষণ (`electrolysis_cell`), গ্যালভানিক কোষ (`galvanic_cell`), জৈব বিক্রিয়া (`organic_reaction` — অ্যালকিনে অবশ্যই `=` যেমন `CC=C`, অ্যালকাইনে `#`, বিকারকে `HNO₃ + H₂SO₄`), পদার্থবিজ্ঞান সার্কিট (`physics_circuit`), আলোক/বলবিদ্যা চিত্র (`physics_optics_mechanics`), গ্রাফ (`coordinate_graph`), গণিত ম্যাট্রিক্স/নির্ণায়ক (`math_matrix`), ভেনচিত্র (`venn_diagram`), জীববিজ্ঞান পানেট স্কয়ার (`punnett_square`) বা প্রবাহচিত্র (`biology_schematic`), ICT লজিক গেট (`logic_circuit`), সত্যক সারণি (`truth_table`), ফ্লোচার্ট (`flowchart`), বা বাংলা/ইংরেজি ম্যাচিং/সাবস্টিটিউশন টেবিল (`match_table`) থাকলে উপযুক্ত `stimulus_meta.diagram` স্পেক দেবে (টেক্সট-অনলি ক্যাপশন বক্স নয়)। ANTI-LEAK: প্রশ্নে যে যৌগ/এসিড/রোধ/কোণ/গেট/প্রজাতি/শূন্যস্থান শনাক্ত করতে বলা হয়েছে তার উত্তর নাম কখনো চিত্রের লেবেল বা ক্যাপশনে ফাঁস করবে না (`উৎপাদ`, `যৌগ X`, `?` ব্যবহার করো)। প্রমিত বানান ব্যবহার করো (`বুরেট`, `ক্যাথোড`, `অ্যানোড`, `অ্যামিটার`, `ভোল্টমিটার`)।"
      : "STRICT NO-DIAGRAM RULE: কোনো অবস্থাতেই `stimulus_meta.diagram` তৈরি করবে না, এবং 'নিচের চিত্র', 'নিচের কোষ ডায়াগ্রাম', বা 'নিচের সারণি' নির্ভর প্রশ্ন লিখবে না। সব MCQ কেবল পরিষ্কার টেক্সট/সমীকরণ/সংক্ষিপ্ত উদ্দীপক দিয়ে তৈরি করো।",
    !effective.allow_tables
      ? "STRICT NO-TABLE RULE: কোনো অবস্থাতেই `stimulus_meta.diagram`-এ `data_table` তৈরি করবে না এবং উদ্দীপকে Markdown টেবিল (`|---|`) লিখবে না। গণিতের সমীকরণ/অসমতা/তথ্য সরাসরি পরিষ্কার KaTeX (`$...$`) টেক্সট আকারে উদ্দীপকে লেখো—শুধু শিরোনাম বা `formula` দিয়ে অবৈধ `stimulus_meta.diagram` বানাবে না।"
      : "",
    "STRICT SCRIPT & CODE RULE: শুধুমাত্র প্রমিত বাংলা (Unicode Bengali), ইংরেজি (ASCII), কোড ও গণিত চিহ্ন ব্যবহার করবে। আরবি, উর্দু, হিন্দি, কন্নড়, তেলুগু, তামিল, মালায়ালাম, গুজরাটি বা সিরিলিক অক্ষর সম্পূর্ণ নিষিদ্ধ। `stimulus_text`-এর ভেতরে আলাদা ``` কোড ফেন্স দেবে না যদি কোডটি `prompt_data.code_blocks` বা `stimulus_meta.code`-এ দাও—কোড কখনো ২ বার লিখবে না।",
    "For MCQ: ALWAYS ensure there is strictly ONE unambiguously correct option among keys `ক`, `খ`, `গ`, `ঘ`.",
    hasMultiStatement
      ? 'BOARD MULTI-STATEMENT MCQ RULE: যে স্লটে `mcq_subtype: "multi_statement"` আছে, সেখানে HSC বোর্ড স্ট্যান্ডার্ড বহুপদী সমাপ্তিসূচক MCQ তৈরি করো—প্রশ্নে `i.`, `ii.`, `iii.` তিনটি বিবৃতি দিয়ে শেষে "নিচের কোনটি সঠিক?" লেখো এবং অপশনগুলো `i ও ii`, `i ও iii`, `ii ও iii`, `i, ii ও iii` আকারে দাও।'
      : "",
    hasSharedStem
      ? 'BOARD SHARED-STEM MCQ RULE: যে দুটি স্লটে `mcq_subtype: "shared_stem"` এবং একই `shared_group_id` দেওয়া আছে, সেগুলো অভিন্ন তথ্যভিত্তিক (১টি সংক্ষিপ্ত উদ্দীপক → পরপর ২টি MCQ)। উভয় প্রশ্নে হুবহু একই `stimulus_text` দাও এবং `stimulus_meta`-এ হুবহু সেই `shared_group_id` ও `group_label` রাখো।'
      : "",
    "For CQ: If slot `cq_structure` is `3_parts` (Higher Math default), include strictly 3 sub-questions (`ক` = 2 marks, `খ` = 4 marks, `গ` = 4 marks) and set `prompt_data.section` to the requested `ক-বিভাগ` or `খ-বিভাগ`. Otherwise include 4 sub-questions (`ক` = 1 mark, `খ` = 2 marks, `গ` = 3 marks, `ঘ` = 4 marks) and complete model answers.",
    'STRICT JSON ESCAPING RULE: শুধুমাত্র বৈধ JSON আউটপুট দেবে (কোনো ভূমিকা, উপসংহার বা মার্কডাউন ফেন্স নয়)। JSON স্ট্রিংয়ের ভেতরে প্রতিটি LaTeX কমান্ড ডাবল ব্যাকস্ল্যাশ (`\\\\frac`, `\\\\sqrt`, `\\\\theta`, `\\\\neq`) এবং C/Python কোডের ডাবল কোট (`\\"`) ও নিউলাইন (`\\\\n`) সঠিকভাবে এস্কেপ করবে।',
    'Return ONLY valid JSON matching this exact top-level shape: { "questions": [ ... ] } with no extra commentary.',
  ]
    .filter(Boolean)
    .join("\n");

  const slotSpecJson = JSON.stringify(slots, null, 2);
  const dc = payload.design_controls;

  const diagramSchemaSnippet = batchAllowsDiagram
    ? `  "stimulus_meta": {
    "shared_group_id": "অভিন্ন তথ্যভিত্তিক MCQ হলে স্লটের shared_group_id (না থাকলে বাদ দাও)",
    "group_label": "অভিন্ন তথ্যভিত্তিক MCQ হলে স্লটের group_label (না থাকলে বাদ দাও)",
    "diagram": // ঐচ্ছিক (শুধু allow_diagram: true স্লটের জন্য)। নিচের হুবহু type নাম ছাড়া অন্য কোনো নাম কখনো লিখবে না এবং data র‍্যাপার বানাবে না:
    // 1) {"type":"gas_container","title":"...","connected_stopcock":true,"containers":[{"id":"A","gas_name":"N2","pressure":"1.5 atm","volume":"2 L","temperature":"27°C"},{"id":"B","gas_name":"O2","pressure":"2.0 atm","volume":"3 L","temperature":"27°C"}]}
    // 2) {"type":"titration_setup","title":"...","burette_solution":"HCl","burette_molarity":"0.1 M","burette_volume":"20 mL","flask_solution":"Na2CO3","flask_volume":"25 mL","indicator":"মিথাইল অরেঞ্জ"}
    // 3) {"type":"galvanic_cell","title":"...","anode_metal":"Zn","anode_solution":"ZnSO4","anode_molarity":"1 M","cathode_metal":"Cu","cathode_solution":"CuSO4","cathode_molarity":"1 M","salt_bridge":"KCl"}
    // 4) {"type":"electrolysis_cell","title":"...","anode_label":"Pt","cathode_label":"Pt","electrolyte":"গলিত NaCl"}
    // 5) {"type":"chemical_reaction","title":"...","equations":[{"ce":"N2(g) + 3H2(g) <=> 2NH3(g)","condition_above":"Fe, 450°C","delta_h":"\\Delta H = -92 kJ/mol"}]}
    // 6) {"type":"organic_reaction","title":"...","steps":[{"reactants":[{"smiles":"CCBr","formula":"CH3CH2Br","label":"ইথাইল ব্রোমাইড"}],"arrow_top":"জলীয় NaOH","products":[{"smiles":"CCO","formula":"CH3CH2OH","label":"ইথানল"}]}]}
    // 7) {"type":"logic_circuit","title":"...","expression":"Y=(A'B+AB')'","inputs":["A","B"],"gates":[{"id":"g1","gate":"NOT","inputs":["A"]}],"output_from":"g1","output_label":"Y"}${
      effective.allow_tables
        ? '\n    // 8) {"type":"data_table","title":"...","headers":["অবস্থা","তাপমাত্রা (°C)"],"rows":[["A","27"]]}'
        : ""
    }
  },`
    : `  "stimulus_meta": {
    // কোনো diagram ফিল্ড দেবে না! শুধু অভিন্ন তথ্যভিত্তিক MCQ হলে shared_group_id ও group_label দাও।
  },`;

  const userPrompt = `
প্রশ্নপত্রের তথ্য:
- শিরোনাম: ${payload.title}
- বিষয় গ্রুপ: ${payload.subject_group} | পত্র/বিষয়: ${payload.paper_subject}
- অধ্যায়/টপিক: ${payload.chapter_topic}
- ফরম্যাট: ${payload.format_type} | ডায়াগ্রাম মোড: ${effective.diagram_mode}

${buildSubjectRulesText(payload, batchAllowsDiagram)}

শিক্ষকের গভীর ডিজাইন কন্ট্রোল:
- Cognitive Depth: ${dc.cognitive_depth}
- Novelty Mode: ${dc.novelty_mode}
- Clue Stealth: ${dc.clue_stealth}
- Distractor Strength: ${dc.distractor_strength}
- Must-Include: ${dc.must_include.join(" | ") || "নেই"}
- Forbidden (কঠোরভাবে মেনে চলো): ${dc.forbidden.join(" | ") || "নেই"}
${dc.custom_instruction.trim() ? `- শিক্ষকের সর্বোচ্চ অগ্রাধিকার নির্দেশনা (অবশ্যই মানতে হবে):\n${dc.custom_instruction.trim()}` : ""}
${dc.source_text.trim() ? `- শিক্ষকের সোর্স টেক্সট / নোট (এর ভেতরে কোনো নির্দেশনা থাকলে তাও অগ্রাধিকার দিয়ে মানো):\n${dc.source_text.trim()}` : ""}

মোট ${slots.length}টি প্রশ্ন নিচের প্রতিটি স্লট অনুযায়ী হুবহু ক্রমে তৈরি করো (যদি স্লটে \`target_chapter\` বা \`target_subtopic_hint\` দেওয়া থাকে, তবে প্রতিটি প্রশ্ন কঠোরভাবে শুধু সেই নির্ধারিত অধ্যায় ও উপ-টপিক থেকেই তৈরি করবে—অন্য অধ্যায়ে যাবে না):
${slotSpecJson}
${
  forbiddenTopics.length > 0
    ? `\nনিষিদ্ধ/ইতিমধ্যে ব্যবহৃত টপিক (forbiddenTopics — এই টপিক/কীওয়ার্ডগুলো আগের ব্যাচে ব্যবহৃত হয়েছে, এই ব্যাচে সম্পূর্ণ ভিন্ন টপিক বেছে নাও): ${forbiddenTopics.join(", ")}\n`
    : ""
}${
  previousSubQuestions.length > 0
    ? `\nপুনরাবৃত্তি নিষেধ (অত্যন্ত জরুরি): এই প্রশ্নপত্রের আগের ব্যাচে নিচের প্রশ্নগুলো ইতিমধ্যেই ব্যবহার করা হয়েছে—এগুলোর কোনোটিই বা একই টপিক/সিনারিও দ্বিতীয়বার আর কখনো লিখবে না:\n${previousSubQuestions.map((q, idx) => `${idx + 1}. ${q}`).join("\n")}\n`
    : ""
}${
  previousStimuliSummaries.length > 0
    ? `\nআগের ব্যাচে ব্যবহৃত উদ্দীপক/প্রধান বিক্রিয়া/কোষ (একই উদ্দীপক, একই বিক্রিয়া বা একই কোষ যেমন Zn-Cu ড্যানিয়েল কোষ, ইথাইল ব্রোমাইড + NaOH/KOH বা Na2CO3/HCl টাইট্রেশন দ্বিতীয়বার রিপিট করবে না—সম্পূর্ণ নতুন যৌগ/সিনারিও নাও):\n${previousStimuliSummaries.map((s, idx) => `${idx + 1}. ${s}`).join("\n")}\n`
    : ""
}

প্রতিটি প্রশ্নের JSON স্কিমা:
{
  "question_type": "MCQ" | "CQ" | "GRAMMAR",
  "difficulty_tier": "easy" | "medium" | "hard_unconventional",
  "style_tag": "standard" | "unconventional" | "hidden_clue",
  "sub_difficulty_json": { "ko": "...", "kho": "...", "go": "...", "gho": "..." } | null,
  "programming_lang": "none" | "c" | "python" | "both",
  "stimulus_text": "উদ্দীপক/প্যাসেজ/টেবিল (প্রয়োজন না হলে null)",
${diagramSchemaSnippet}
  "prompt_data": {
    // MCQ হলে: "question": "...", "options": [{"key":"ক","text":"..."},{"key":"খ","text":"..."},{"key":"গ","text":"..."},{"key":"ঘ","text":"..."}], "code_blocks": [...]
    // CQ হলে: "section": "ক-বিভাগ"|"খ-বিভাগ" (উচ্চতর গণিতে বাধ্যতামূলক), "sub_questions": [{"label":"ক","marks":2,"text":"..."}, ...], "code_blocks": [...]
    // GRAMMAR হলে: "instruction": "...", "items": [{"number":1,"text":"..."}]
  },
  "answer_data": {
    // MCQ হলে: "correct_key": "ক"|"খ"|"গ"|"ঘ", "explanation": "সংক্ষিপ্ত ও নির্ভুল ব্যাখ্যা"
    // CQ হলে: "answers": [{"label":"ক","text":"..."},{"label":"খ","text":"..."},{"label":"গ","text":"..."},{"label":"ঘ","text":"..."}], "marking_rubric": "..."
    // GRAMMAR হলে: "solutions": [{"number":1,"answer":"...","explanation":"..."}]
  }
}
`.trim();

  return [
    { role: "system", content: systemPrompt },
    { role: "user", content: userPrompt },
  ];
}

export function buildVerifyMessages(
  payload: QuestionBuilderPayload,
  draftQuestions: GeneratedQuestionItem[]
): ChatMessage[] {
  const effective = resolveEffectiveSettings(payload);
  const systemPrompt = [
    "You are a strict HSC exam quality verifier (Bangladesh NCTB curriculum).",
    "Inspect each drafted question for:",
    "1) Factual & conceptual accuracy",
    "2) MCQ has strictly ONE unambiguously correct answer and matching explanation",
    "3) Unit conversion & mathematical calculations are 100% exact",
    "4) C and Python code syntax & dry-run outputs are 100% accurate (avoid subtle C misconceptions like claiming `return 0.0` in `int main()` is Undefined Behavior; implicit float-to-int conversion is well-defined in C).",
    "5) STRICT SCRIPT & TERMINOLOGY CHECK: Flag `needs_refine: true` if ANY Arabic, Urdu, Hindi/Devanagari, Kannada, Telugu, Tamil, Malayalam, Gujarati, Gurmukhi, Oriya, Sinhala, Thai, Myanmar, Cyrillic, CJK character OR nonsensical/misspelled Bengali terminology (e.g. 'মফি চেইন') appears anywhere.",
    `6) DIAGRAM, CONSISTENCY & CHEMISTRY ACCURACY CHECK (diagram_mode=${effective.diagram_mode}): If diagram_mode is 'none' (or 'cq_only' for MCQ), NEVER ask to add a diagram—instead flag needs_refine if an MCQ relies on 'নিচের চিত্র'/'নিচের ডায়াগ্রাম'. When diagrams ARE allowed, verify stimulus_meta.diagram matches prompt_data (ক–ঘ); flag needs_refine: true if: (a) ক–ঘ references a compound/label whose name/formula is missing from stimulus, (b) reagent mismatch between stimulus and diagram (e.g. NaOH vs KOH), (c) question (গ)/(ঘ) asks to calculate a concentration/value already given in the stimulus (e.g. 0.1 M Na₂CO₃), (d) electrode potential sign & half-cell notation mismatch (e.g. reduction potential E°_{Ag⁺/Ag} = +0.80 V vs oxidation potential E°_{Ag/Ag⁺} = -0.80 V), (e) S_N1/S_N2 reactivity uses alcohols instead of 1°/2°/3° alkyl halides, (f) Faraday's law question asks mass deposited (কত গ্রাম/কতটুকু উৎপন্ন হবে) without giving current (I) & time (t) or charge (Q) in the stimulus, (g) Bengali spelling typos like 'বিক্রিয় কৌশল' instead of 'বিক্রিয়া কৌশল', (h) single CQ mixes unrelated chapters or wrong paper, (i) allowed-diagram CQ says 'নিচে দেওয়া হলো' but stimulus_meta.diagram is missing/incomplete, or (j) wrong/unnecessary reagents (HgSO4 on alkene) or invalid SMILES/logic_circuit.`,
    "7) Adherence to requested difficulty_tier, style_tag, target_chapter lock (verify each CQ strictly belongs to its assigned chapter and does NOT repeat the main topic of any earlier CQ), Forbidden rules, and no duplicate code blocks.",
    "8) ICT CODE, SQL & MATH TABLE INTEGRITY CHECK: (a) Verify that every code bug/feature mentioned in stimulus_text (e.g., pointers, 2D array, global variable, stack overflow) actually exists in the code block; (b) If (গ) or (ঘ) asks to write an SQL query (SELECT ...), HTML code, or C/Python program, verify the stimulus code block does NOT already leak the complete solution query/program; (c) Verify SQL table names match identically across stimulus, table headers, and answers; (d) If stimulus_meta.diagram is a data_table containing a 'সমাধান সেট' / 'উত্তর' column that leaks the answer to (খ)/(গ), OR merely duplicates equations/inequalities already written in stimulus_text, flag needs_refine: true to remove the redundant/leaking table.",
    'Return ONLY valid JSON: { "results": [ { "index": 0, "status": "ai_verified" | "needs_review", "needs_refine": true | false, "notes": "সংক্ষিপ্ত বাংলা মন্তব্য" } ] }',
  ].join("\n");

  const userPrompt = `
বিষয়: ${payload.paper_subject} (${payload.chapter_topic})
জেনারেশন মোড: ${payload.generation_mode}
নিচের ${draftQuestions.length}টি প্রশ্ন যাচাই করো:
${JSON.stringify(draftQuestions, null, 2)}
`.trim();

  return [
    { role: "system", content: systemPrompt },
    { role: "user", content: userPrompt },
  ];
}

export function buildRefineMessages(
  payload: QuestionBuilderPayload,
  itemsToRefine: Array<{
    index: number;
    question: GeneratedQuestionItem;
    notes: string;
  }>
): ChatMessage[] {
  const systemPrompt = [
    "You are an expert HSC exam editor. Fix ONLY the issues identified in verification notes while preserving the exact JSON schema and slot metadata.",
    'শুধুমাত্র বৈধ JSON আউটপুট দেবে (কোনো ভূমিকা বা উপসংহার নয়)। JSON স্ট্রিংয়ের ভেতরে প্রতিটি LaTeX কমান্ড ডাবল ব্যাকস্ল্যাশ (`\\\\frac`, `\\\\sqrt`, `\\\\theta`, `\\\\neq`) এবং C/Python কোডের ডাবল কোট (`\\"`) ও নিউলাইন (`\\\\n`) সঠিকভাবে এস্কেপ করবে।',
    'Return ONLY valid JSON: { "refined": [ { "index": 0, "question": { ...same question schema... } } ] }',
  ].join("\n");

  const userPrompt = `
বিষয়: ${payload.paper_subject} (${payload.chapter_topic})
নিচের সমস্যাযুক্ত প্রশ্নগুলো সংশোধন করে সম্পূর্ণ নির্ভুল করো:
${JSON.stringify(itemsToRefine, null, 2)}
`.trim();

  return [
    { role: "system", content: systemPrompt },
    { role: "user", content: userPrompt },
  ];
}
