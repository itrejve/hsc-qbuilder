import type {
  DifficultyTier,
  FormatType,
  StyleTag,
  SubjectGroup,
} from "@/lib/types/question";

export type CqStructureType = "3_parts" | "4_parts";
export type HigherMathSection = "ক-বিভাগ" | "খ-বিভাগ";

export interface ChapterDistributionEntry {
  chapterNumber: number;
  count: number;
  difficulty_tier?: DifficultyTier;
  style_tag?: StyleTag;
  section?: HigherMathSection;
}

export interface ChapterPlanSlot {
  slot: number;
  chapterNumber: number;
  chapterTitle: string;
  difficulty_tier: DifficultyTier;
  style_tag: StyleTag;
  section?: HigherMathSection;
}

export interface HscChapterInfo {
  number: number;
  name: string;
  key_topics: string;
  section?: HigherMathSection;
}

export interface HscPaperPattern {
  paper_subject: string;
  subject_group: SubjectGroup;
  allowed_formats: readonly FormatType[];
  default_format: FormatType;
  has_omr_mcq: boolean;
  has_cq: boolean;
  board_mcq_count: number;
  board_cq_count: number;
  board_cq_answer_count: number;
  board_duration_minutes: number;
  board_total_marks: number;
  is_higher_math: boolean;
  default_cq_structure: CqStructureType;
  chapters?: readonly HscChapterInfo[];
  higher_math_sections?: {
    ka: string;
    kha: string;
    instruction: string;
  };
  no_mcq_cq_note?: string;
  format_label_override?: Partial<Record<FormatType, string>>;
}

const SCIENCE_DEFAULT_BASE = {
  subject_group: "science" as const,
  allowed_formats: ["CQ", "MCQ", "MIXED"] as readonly FormatType[],
  default_format: "MIXED" as const,
  has_omr_mcq: true,
  has_cq: true,
  board_mcq_count: 25,
  board_cq_count: 8,
  board_cq_answer_count: 5,
  board_duration_minutes: 180,
  board_total_marks: 75,
  is_higher_math: false,
  default_cq_structure: "4_parts" as CqStructureType,
};

export const HIGHER_MATH_INSTRUCTION_BN =
  "প্রতিটি বিভাগ থেকে কমপক্ষে ২টি করে মোট ৫টি প্রশ্নের উত্তর দাও";

export const HSC_PAPER_PATTERNS: readonly HscPaperPattern[] = [
  // বাংলা
  {
    paper_subject: "বাংলা ১ম পত্র",
    subject_group: "bangla",
    allowed_formats: ["CQ", "MCQ", "MIXED"],
    default_format: "MIXED",
    has_omr_mcq: true,
    has_cq: true,
    board_mcq_count: 30,
    board_cq_count: 11,
    board_cq_answer_count: 7,
    board_duration_minutes: 180,
    board_total_marks: 100,
    is_higher_math: false,
    default_cq_structure: "4_parts",
    chapters: [
      { number: 1, name: "গদ্য অংশ", key_topics: "অপরিচিতা, বিলাসী, আমার পথ, মানব-কল্যাণ, মাসি-পিসি, বায়ান্নর দিনগুলো, রেইনকোট" },
      { number: 2, name: "পদ্য অংশ", key_topics: "সোনার তরী, বিদ্রোহী, প্রতিদান, তাহারেই পড়ে মনে, আঠারো বছর বয়স, ফেব্রুয়ারি ১৯৬৯, আমি কিংবদন্তির কথা বলছি" },
      { number: 3, name: "সহপাঠ (উপন্যাস ও নাটক)", key_topics: "লালসালু উপন্যাস, সিরাজউদ্দৌলা নাটক" },
    ],
  },
  {
    paper_subject: "বাংলা ২য় পত্র",
    subject_group: "bangla",
    allowed_formats: ["GRAMMAR"],
    default_format: "GRAMMAR",
    has_omr_mcq: false,
    has_cq: false,
    board_mcq_count: 0,
    board_cq_count: 0,
    board_cq_answer_count: 0,
    board_duration_minutes: 180,
    board_total_marks: 100,
    is_higher_math: false,
    default_cq_structure: "4_parts",
    no_mcq_cq_note:
      "এই পত্রে HSC-তে আলাদা MCQ/CQ হয় না — নিচে ব্যাকরণ ও নির্মিতি আইটেম নির্বাচন করুন।",
    format_label_override: {
      GRAMMAR: "ব্যাকরণ ও নির্মিতি (বাংলা ২য় পত্র)",
    },
    chapters: [
      { number: 1, name: "ব্যাকরণ অংশ", key_topics: "উচ্চারণের নিয়ম, বানানের নিয়ম, ব্যাকরণিক শব্দশ্রেণি, উপসর্গ, সমাস, বাক্য রূপান্তর, অপপ্রয়োগ ও শুদ্ধ প্রয়োগ" },
      { number: 2, name: "নির্মিতি অংশ", key_topics: "পারিভাষিক শব্দ, অনুবাদ, দিনলিপি, অভিজ্ঞতা বর্ণনা, ভাষণ, প্রতিবেদন, বৈদ্যুতিন চিঠি, ক্ষুদে বার্তা, আবেদনপত্র, সারাংশ/ভাবসম্প্রসারণ, সংলাপ, খুদেগল্প, প্রবন্ধ" },
    ],
  },

  // ইংরেজি
  {
    paper_subject: "ইংরেজি ১ম পত্র",
    subject_group: "english",
    allowed_formats: ["GRAMMAR"],
    default_format: "GRAMMAR",
    has_omr_mcq: false,
    has_cq: false,
    board_mcq_count: 0,
    board_cq_count: 0,
    board_cq_answer_count: 0,
    board_duration_minutes: 180,
    board_total_marks: 100,
    is_higher_math: false,
    default_cq_structure: "4_parts",
    no_mcq_cq_note:
      "এই পত্রে HSC-তে আলাদা ২৫/৩০টি OMR MCQ বা CQ হয় না — নিচে প্যাসেজভিত্তিক Reading ও Writing আইটেম (৫ নম্বরের Passage MCQ সহ) নির্বাচন করুন।",
    format_label_override: {
      GRAMMAR: "প্যাসেজভিত্তিক Reading ও Writing (ইংরেজি ১ম পত্র)",
    },
    chapters: [
      { number: 1, name: "Reading Test", key_topics: "Seen Passage, Passage MCQ (5 marks), Short Questions, Flow-chart, Information Transfer, Summary, Cloze Test with/without clues, Rearranging" },
      { number: 2, name: "Writing Test", key_topics: "Graph/Chart Interpretation, Completing Story, Informal Letter/Email, Theme Appreciation" },
    ],
  },
  {
    paper_subject: "ইংরেজি ২য় পত্র",
    subject_group: "english",
    allowed_formats: ["GRAMMAR"],
    default_format: "GRAMMAR",
    has_omr_mcq: false,
    has_cq: false,
    board_mcq_count: 0,
    board_cq_count: 0,
    board_cq_answer_count: 0,
    board_duration_minutes: 180,
    board_total_marks: 100,
    is_higher_math: false,
    default_cq_structure: "4_parts",
    no_mcq_cq_note:
      "এই পত্রে HSC-তে কোনো MCQ বা CQ হয় না — নিচে Contextual Grammar ও Composition আইটেম নির্বাচন করুন।",
    format_label_override: {
      GRAMMAR: "Grammar ও Composition (ইংরেজি ২য় পত্র)",
    },
    chapters: [
      { number: 1, name: "Grammar", key_topics: "Prepositions, Special Words & Phrases, Completing Sentences, Right Form of Verbs, Narrative Style, Modifiers, Sentence Connectors, Synonym & Antonym, Punctuation" },
      { number: 2, name: "Composition", key_topics: "Formal Letter/Application, Report Writing, Paragraph Writing (Cause-Effect / Compare-Contrast)" },
    ],
  },

  // ICT
  {
    paper_subject: "তথ্য ও যোগাযোগ প্রযুক্তি (ICT)",
    subject_group: "ict",
    allowed_formats: ["CQ", "MCQ", "MIXED"],
    default_format: "MIXED",
    has_omr_mcq: true,
    has_cq: true,
    board_mcq_count: 25,
    board_cq_count: 8,
    board_cq_answer_count: 5,
    board_duration_minutes: 180,
    board_total_marks: 75,
    is_higher_math: false,
    default_cq_structure: "4_parts",
    chapters: [
      { number: 1, name: "অধ্যায় ১: বিশ্ব ও বাংলাদেশ প্রেক্ষিত", key_topics: "ভার্চুয়াল রিয়েলিটি, কৃত্রিম বুদ্ধিমত্তা, রোবটিক্স, ক্রায়োসার্জারি, বায়োমেট্রিক্স, বায়োইনফরমেটিক্স, জেনেটিক ইঞ্জিনিয়ারিং, ন্যানোটেকনোলজি" },
      { number: 2, name: "অধ্যায় ২: কমিউনিকেশন সিস্টেমস ও নেটওয়ার্কিং", key_topics: "ব্যান্ডউইথ, ডেটা ট্রান্সমিশন মেথড ও মোড, অপটিক্যাল ফাইবার, ওয়্যারলেস মিডিয়া, নেটওয়ার্ক টপোলজি, ক্লাউড কম্পিউটিং" },
      { number: 3, name: "অধ্যায় ৩: সংখ্যা পদ্ধতি ও ডিজিটাল ডিভাইস", key_topics: "বাইনারি/অক্টাল/হেক্সা রূপান্তর, 2's Complement, বুলিয়ান অ্যালজেবরা, ডি-মরগ্যান, লজিক গেট, সত্যক সারণি, অ্যাডার, এনকোডার, ডিকোডার, রেজিস্টার, কাউন্টার" },
      { number: 4, name: "অধ্যায় ৪: ওয়েব ডিজাইন পরিচিতি এবং HTML", key_topics: "ওয়েবসাইট কাঠামো, HTML ট্যাগ, লিস্ট, টেবিল, হাইপারলিংক, ইমেজ, ফর্ম, ওয়েব হোস্টিং" },
      { number: 5, name: "অধ্যায় ৫: প্রোগ্রামিং ভাষা (C ও Python)", key_topics: "অ্যালগরিদম, ফ্লোচার্ট, ডেটা টাইপ, কন্ডিশনাল, লুপ (for/while), অ্যারে, ফাংশন, C ও Python কোড ট্রেসিং ও ডিবাগিং" },
      { number: 6, name: "অধ্যায় ৬: ডেটাবেজ ম্যানেজমেন্ট সিস্টেম (SQL)", key_topics: "RDBMS, প্রাইমারি/ফরেন/কম্পোজিট কী, রিলেশনশিপ, SQL (SELECT, WHERE, ORDER BY, UPDATE, DELETE), ডেটা সিকিউরিটি" },
    ],
  },

  // পদার্থবিজ্ঞান ১ম ও ২য় পত্র
  {
    ...SCIENCE_DEFAULT_BASE,
    paper_subject: "পদার্থবিজ্ঞান ১ম পত্র",
    chapters: [
      { number: 1, name: "অধ্যায় ১: ভৌতজগৎ ও পরিমাপ", key_topics: "মাত্রা সমীকরণ, ত্রুটি ও অনিশ্চয়তা, ভার্নিয়ার ও স্ক্রু গজ" },
      { number: 2, name: "অধ্যায় ২: ভেক্টর", key_topics: "ভেক্টর যোজন-বিয়োজন, নদী-নৌকা, বৃষ্টি-ছাতা, ডট ও ক্রস গুণন, গ্রেডিয়েন্ট, ডাইভারজেন্স, কার্ল" },
      { number: 3, name: "অধ্যায় ৩: গতিবিদ্যা", key_topics: "একমাত্রিক গতি, প্রাসের গতি, বৃত্তাকার গতি, কৌণিক বেগ ও ত্বরণ" },
      { number: 4, name: "অধ্যায় ৪: নিউটনিয়ান বলবিদ্যা", key_topics: "ভরবেগের সংরক্ষণ, জড়তার ভ্রামক, টর্ক, কৌণিক ভরবেগ, ব্যাংকিং কোণ, ঘর্ষণ" },
      { number: 5, name: "অধ্যায় ৫: কাজ, শক্তি ও ক্ষমতা", key_topics: "কাজ-শক্তি উপপাদ্য, স্প্রিংয়ের বিভব শক্তি, কর্মদক্ষতা, পাম্প ও কুয়া" },
      { number: 6, name: "অধ্যায় ৬: মহাকর্ষ ও অভিকর্ষ", key_topics: "কেপলারের সূত্র, g-এর পরিবর্তন, মহাকর্ষীয় বিভব, মুক্তিবেগ, কৃত্রিম উপগ্রহ" },
      { number: 7, name: "অধ্যায় ৭: পদার্থের গাঠনিক ধর্ম", key_topics: "ইয়ংয়ের গুণাঙ্ক, পয়সনের অনুপাত, সান্দ্রতা, স্টোকসের সূত্র, পৃষ্ঠটান, কৈশিকতা" },
      { number: 8, name: "অধ্যায় ৮: পর্যায়বৃত্ত গতি", key_topics: "সরল ছন্দিত স্পন্দন, সরল দোলক, দোলনকাল, শক্তি সংরক্ষণ, স্প্রিং-ভর ব্যবস্থা" },
      { number: 9, name: "অধ্যায় ৯: তরঙ্গ", key_topics: "অগ্রগামী ও স্থির তরঙ্গ, বিট, তীব্রতা ও ডেসিবেল, টানা তারের কম্পন, অর্গান পাইপ" },
      { number: 10, name: "অধ্যায় ১০: আদর্শ গ্যাস ও গ্যাসের গতিতত্ত্ব", key_topics: "বয়েল/চার্লস, RMS বেগ, গড় মুক্ত পথ, স্বাধীনতার মাত্রা, শিশিরাঙ্ক ও আপেক্ষিক আর্দ্রতা" },
    ],
  },
  {
    ...SCIENCE_DEFAULT_BASE,
    paper_subject: "পদার্থবিজ্ঞান ২য় পত্র",
    chapters: [
      { number: 1, name: "অধ্যায় ১: তাপগতিবিদ্যা", key_topics: "তাপগতিবিদ্যার ১ম ও ২য় সূত্র, সমোষ্ণ ও রুদ্ধতাপীয় প্রক্রিয়া, কার্নো ইঞ্জিন, এনট্রপি" },
      { number: 2, name: "অধ্যায় ২: স্থির তড়িৎ", key_topics: "কুলম্বের সূত্র, তড়িৎ প্রাবল্য ও বিভব, গাউসের সূত্র, ধারক ও ধারকত্ব, সঞ্চিত শক্তি" },
      { number: 3, name: "অধ্যায় ৩: চল তড়িৎ", key_topics: "ওহমের সূত্র, কার্শফের সূত্র, হুইটস্টোন ব্রিজ, শান্ট, মিটার ব্রিজ, জুলের তাপীয় ক্রিয়া" },
      { number: 4, name: "অধ্যায় ৪: তড়িৎ প্রবাহের চৌম্বক ক্রিয়া ও চুম্বকত্ব", key_topics: "বায়ো-স্যাভার্ট সূত্র, অ্যাম্পিয়ারের সূত্র, লরেঞ্জ বল, হল ক্রিয়া, ভূ-চুম্বকত্ব" },
      { number: 5, name: "অধ্যায় ৫: তড়িৎচৌম্বকীয় আবেশ ও পরিবর্তী প্রবাহ", key_topics: "ফ্যারাডের সূত্র, লেঞ্জের সূত্র, স্বকীয় ও পারস্পরিক আবেশ, ট্রান্সফরমার, AC RMS মান" },
      { number: 6, name: "অধ্যায় ৬: জ্যামিতিক আলোকবিজ্ঞান", key_topics: "প্রিজম ও ন্যূনতম বিচ্যুতি, লেন্স নির্মাতার সমীকরণ, অণুবীক্ষণ ও দূরবীক্ষণ যন্ত্র" },
      { number: 7, name: "অধ্যায় ৭: ভৌত আলোকবিজ্ঞান", key_topics: "ইয়ংয়ের দ্বি-চিড় ব্যতিচার, অপবর্তন গ্রেটিং, সমবর্তন, ব্রুস্টারের সূত্র" },
      { number: 8, name: "অধ্যায় ৮: আধুনিক পদার্থবিজ্ঞানের সূচনা", key_topics: "আপেক্ষিকতা (সময় দীর্ঘায়ন, দৈর্ঘ্য সংকোচন, ভরবৃদ্ধি), ফটোতড়িৎ ক্রিয়া, কম্পটন ক্রিয়া, ডি-ব্রগলি তরঙ্গ" },
      { number: 9, name: "অধ্যায় ৯: পরমাণুর মডেল এবং নিউক্লিয়ার পদার্থবিজ্ঞান", key_topics: "বোর মডেল, তেজস্ক্রিয় ক্ষয় ও অর্ধায়ু, ভরত্রুটি, বন্ধনশক্তি, ফিশন ও ফিউশন" },
      { number: 10, name: "অধ্যায় ১০: সেমিকন্ডাক্টর ও ইলেকট্রনিক্স", key_topics: "p-n জংশন ডায়োড, রেক্টিফায়ার, ট্রানজিস্টর বিবর্ধক, লজিক গেট" },
    ],
  },

  // রসায়ন ১ম ও ২য় পত্র
  {
    ...SCIENCE_DEFAULT_BASE,
    paper_subject: "রসায়ন ১ম পত্র",
    chapters: [
      { number: 1, name: "অধ্যায় ১: ল্যাবরেটরির নিরাপদ ব্যবহার", key_topics: "গ্লাসসামগ্রী, নিরাপদ ব্যবহার, বিকারক সংরক্ষণ, প্রাথমিক চিকিৎসা" },
      { number: 2, name: "অধ্যায় ২: গুণগত রসায়ন", key_topics: "পরমাণু মডেল, কোয়ান্টাম সংখ্যা, বর্ণালি, দ্রাব্যতা ও Ksp, আয়ন শনাক্তকরণ" },
      { number: 3, name: "অধ্যায় ৩: মৌলের পর্যায়বৃত্ত ধর্ম ও রাসায়নিক বন্ধন", key_topics: "আয়নীকরণ শক্তি, তড়িৎ ঋণাত্মকতা, সংকরণ, VSEPR, ফাজানের নীতি, হাইড্রোজেন বন্ধন" },
      { number: 4, name: "অধ্যায় ৪: রাসায়নিক পরিবর্তন", key_topics: "বিক্রিয়ার হার, Kp ও Kc, লা-শাতেলিয়ার নীতি, pH, বাফার দ্রবণ, বিয়োজন মাত্রা α, তাপরসায়ন" },
      { number: 5, name: "অধ্যায় ৫: কর্মমুখী রসায়ন", key_topics: "খাদ্য নিরাপত্তা, প্রিজারভেটিভস, ভিনেগার, সাসপেনশন ও কোয়াগুলেশন" },
    ],
  },
  {
    ...SCIENCE_DEFAULT_BASE,
    paper_subject: "রসায়ন ২য় পত্র",
    chapters: [
      { number: 1, name: "অধ্যায় ১: পরিবেশ রসায়ন", key_topics: "বয়েল/চার্লস/আদর্শ গ্যাস সূত্র, ডাল্টনের আংশিক চাপ, RMS বেগ, গ্রাহামের ব্যাপন, ভ্যানডার ওয়ালস সমীকরণ, বায়ুমণ্ডল ও এসিড বৃষ্টি, BOD/COD" },
      { number: 2, name: "অধ্যায় ২: জৈব রসায়ন", key_topics: "IUPAC নামকরণ, সমাণুতা, অ্যারোমেটিক প্রতিস্থাপন, SN1/SN2, E1/E2, অ্যালকিন/অ্যালকাইন, অ্যালকোহল, অ্যালডিহাইড-কিটোন, কার্বক্সিলিক অ্যাসিড ও শনাক্তকরণ" },
      { number: 3, name: "অধ্যায় ৩: পরিমাণগত রসায়ন", key_topics: "মোলারিটি, প্রাইমারি/সেকেন্ডারি স্ট্যান্ডার্ড, অম্ল-ক্ষার টাইট্রেশন, জারণ-বিজারণ টাইট্রেশন, আয়োডোমিতি, বিয়ার-ল্যাম্বার্ট সূত্র" },
      { number: 4, name: "অধ্যায় ৪: তড়িৎ রসায়ন", key_topics: "ফ্যারাডের সূত্র, তড়িৎ বিশ্লেষণ, গ্যালভানিক কোষ, প্রমাণ ইলেকট্রোড বিভব, নার্নস্ট সমীকরণ, E°cell, লবণ সেতু" },
      { number: 5, name: "অধ্যায় ৫: অর্থনৈতিক রসায়ন", key_topics: "কয়লা, প্রাকৃতিক গ্যাস, ইউরিয়া, কাঁচ, সিরামিক, পাল্প ও কাগজ, সিমেন্ট ও চামড়া শিল্প" },
    ],
  },

  // উচ্চতর গণিত ১ম ও ২য় পত্র
  {
    ...SCIENCE_DEFAULT_BASE,
    paper_subject: "উচ্চতর গণিত ১ম পত্র",
    is_higher_math: true,
    default_cq_structure: "3_parts",
    higher_math_sections: {
      ka: "বীজগণিত ও জ্যামিতি",
      kha: "ত্রিকোণমিতি ও ক্যালকুলাস",
      instruction: HIGHER_MATH_INSTRUCTION_BN,
    },
    chapters: [
      { number: 1, name: "অধ্যায় ১: ম্যাট্রিক্স ও নির্ণায়ক", key_topics: "ম্যাট্রিক্স গুণন, বিপরীত ম্যাট্রিক্স, নির্ণায়কের ধর্ম, ক্রেমারের নিয়ম", section: "ক-বিভাগ" },
      { number: 2, name: "অধ্যায় ২: ভেক্টর", key_topics: "ডট ও ক্রস গুণন, ভেক্টর অভিক্ষেপ, সামান্তরিকের ক্ষেত্রফল", section: "ক-বিভাগ" },
      { number: 3, name: "অধ্যায় ৩: সরলরেখা", key_topics: "ঢাল, সমীকরণ, লম্ব দূরত্ব, অন্তঃ/বহিঃবিভক্তি, কোণের সমদ্বিখণ্ডক", section: "ক-বিভাগ" },
      { number: 4, name: "অধ্যায় ৪: বৃত্ত", key_topics: "বৃত্তের সমীকরণ, স্পর্শক ও অভিলম্ব, সাধারণ জ্যা", section: "ক-বিভাগ" },
      { number: 5, name: "অধ্যায় ৫: বিন্যাস ও সমাবেশ", key_topics: "বিন্যাস, সমাবেশ, শর্তসাপেক্ষ বাছাই", section: "ক-বিভাগ" },
      { number: 6, name: "অধ্যায় ৬: ত্রিকোণমিতিক অনুপাত", key_topics: "বৃত্তীয় পরিমাপ, বৃত্তকলার ক্ষেত্রফল", section: "খ-বিভাগ" },
      { number: 7, name: "অধ্যায় ৭: সংযুক্ত কোণের ত্রিকোণমিতিক অনুপাত", key_topics: "যৌগিক কোণ, গুণিতক ও উপগুণিতক কোণ, ত্রিভুজের ধর্ম", section: "খ-বিভাগ" },
      { number: 8, name: "অধ্যায় ৮: ফাংশন ও ফাংশনের লেখচিত্র", key_topics: "ডোমেন, রেঞ্জ, বিপরীত ফাংশন, সংযোজিত ফাংশন", section: "খ-বিভাগ" },
      { number: 9, name: "অধ্যায় ৯: অন্তরীকরণ", key_topics: "লিমিট, পর্যায়ক্রমিক অন্তরীকরণ, স্পর্শক, গুরুমান-লঘুমান", section: "খ-বিভাগ" },
      { number: 10, name: "অধ্যায় ১০: যোগজীকরণ", key_topics: "অনির্দিষ্ট ও নির্দিষ্ট যোগজ, প্রতিস্থাপন, আংশিক যোগজ, আবদ্ধ ক্ষেত্রের ক্ষেত্রফল", section: "খ-বিভাগ" },
    ],
  },
  {
    ...SCIENCE_DEFAULT_BASE,
    paper_subject: "উচ্চতর গণিত ২য় পত্র",
    is_higher_math: true,
    default_cq_structure: "3_parts",
    higher_math_sections: {
      ka: "বীজগণিত ও জ্যামিতি",
      kha: "ত্রিকোণমিতি, বলবিদ্যা ও সম্ভাবনা",
      instruction: HIGHER_MATH_INSTRUCTION_BN,
    },
    chapters: [
      { number: 1, name: "অধ্যায় ১: বাস্তব সংখ্যা ও অসমতা", key_topics: "পরমমান অসমতা, সংখ্যারেখা", section: "ক-বিভাগ" },
      { number: 2, name: "অধ্যায় ২: যোগাশ্রয়ী প্রোগ্রাম", key_topics: "সীমাবদ্ধতা, অনুকূল সমাধান", section: "ক-বিভাগ" },
      { number: 3, name: "অধ্যায় ৩: জটিল সংখ্যা", key_topics: "মডুলাস, আর্গুমেন্ট, এককের ঘনমূল, বর্গমূল, সঞ্চারপথ", section: "ক-বিভাগ" },
      { number: 4, name: "অধ্যায় ৪: বহুপদী ও বহুপদী সমীকরণ", key_topics: "মূল-সহগ সম্পর্ক, নিশ্চায়ক, প্রতিসম রাশি", section: "ক-বিভাগ" },
      { number: 5, name: "অধ্যায় ৫: দ্বিপদী বিস্তৃতি", key_topics: "সাধারণ পদ, মধ্যপদ, x-বর্জিত পদ", section: "ক-বিভাগ" },
      { number: 6, name: "অধ্যায় ৬: কনিকস", key_topics: "পরাবৃত্ত, উপবৃত্ত, অধিবৃত্ত, উপকেন্দ্র, নিয়ামক, উৎকেন্দ্রিকতা", section: "ক-বিভাগ" },
      { number: 7, name: "অধ্যায় ৭: বিপরীত ত্রিকোণমিতিক ফাংশন ও ত্রিকোণমিতিক সমীকরণ", key_topics: "বিপরীত বৃত্তীয় অভেদ, সাধারণ সমাধান", section: "খ-বিভাগ" },
      { number: 8, name: "অধ্যায় ৮: স্থিতিবিদ্যা", key_topics: "লামির উপপাদ্য, বলের সাম্যাবস্থা, সমান্তরাল বল, দণ্ডের ভারসাম্য", section: "খ-বিভাগ" },
      { number: 9, name: "অধ্যায় ৯: সমতলে বস্তুকণার গতি", key_topics: "আপেক্ষিক বেগ, প্রাসের গতিপথ, সর্বাধিক উচ্চতা ও পাল্লা", section: "খ-বিভাগ" },
      { number: 10, name: "অধ্যায় ১০: বিস্তার পরিমাপ ও সম্ভাবনা", key_topics: "পরিমিত ব্যবধান, বিভেদাঙ্ক, শর্তাধীন সম্ভাবনা, স্বাধীন ঘটনা", section: "খ-বিভাগ" },
    ],
  },

  // জীববিজ্ঞান ১ম ও ২য় পত্র
  {
    ...SCIENCE_DEFAULT_BASE,
    paper_subject: "জীববিজ্ঞান ১ম পত্র (উদ্ভিদবিজ্ঞান)",
    chapters: [
      { number: 1, name: "অধ্যায় ১: কোষ ও এর গঠন", key_topics: "ফ্লুইড মোজাইক মডেল, মাইটোকন্ড্রিয়া, ক্লোরোপ্লাস্ট, নিউক্লিয়াস, DNA-RNA প্রতিলিপন ও ট্রান্সলেশন" },
      { number: 2, name: "অধ্যায় ২: কোষ বিভাজন", key_topics: "মাইটোসিস, মিয়োসিস, ক্রসিং ওভার" },
      { number: 3, name: "অধ্যায় ৩: কোষ রসায়ন", key_topics: "কার্বোহাইড্রেট, অ্যামিনো অ্যাসিড, প্রোটিন, লিপিড, এনজাইম" },
      { number: 4, name: "অধ্যায় ৪: অণুজীব", key_topics: "ভাইরাস (T2 ফাজ, ডেঙ্গু), ব্যাকটেরিয়া, ম্যালেরিয়া পরজীবী" },
      { number: 5, name: "অধ্যায় ৫: শৈবাল ও ছত্রাক", key_topics: "Ulothrix, Agaricus, লাইকেন" },
      { number: 6, name: "অধ্যায় ৬: ব্রায়োফাইটা ও টেরিডোফাইটা", key_topics: "Riccia, Pteris, জনুক্রম" },
      { number: 7, name: "অধ্যায় ৭: নগ্নবীজী ও আবৃতবীজী উদ্ভিদ", key_topics: "Cycas, Poaceae ও Malvaceae গোত্র, পুষ্পসংকেত ও পুষ্পপ্রতীক" },
      { number: 8, name: "অধ্যায় ৮: টিস্যু ও টিস্যুতন্ত্র", key_topics: "ভাজক টিস্যু, এপিডার্মাল, ভাস্কুলার বান্ডল, একবীজপত্রী ও দ্বিবীজপত্রী মূল/কাণ্ড" },
      { number: 9, name: "অধ্যায় ৯: উদ্ভিদ শারীরতত্ত্ব", key_topics: "প্রস্বেদন, সালোকসংশ্লেষণ (C3, C4, ক্যালভিন চক্র), শ্বসন (গ্লাইকোলাইসিস, ক্রেবস চক্র)" },
      { number: 10, name: "অধ্যায় ১০: উদ্ভিদ প্রজনন", key_topics: "পুংগ্যামিটোফাইট, স্ত্রীগ্যামিটোফাইট, দ্বিনিষেক, পার্থেনোজেনেসিস" },
      { number: 11, name: "অধ্যায় ১১: জীবপ্রযুক্তি", key_topics: "টিস্যু কালচার, রিকম্বিন্যান্ট DNA প্রযুক্তি, জিন ক্লোনিং, ইনসুলিন উৎপাদন" },
      { number: 12, name: "অধ্যায় ১২: জীবের পরিবেশ, বিস্তার ও সংরক্ষণ", key_topics: "অভিযোজন (হাইড্রোফাইট, জেরোফাইট, হ্যালোফাইট), ইন-সিটু ও এক্স-সিটু সংরক্ষণ" },
    ],
  },
  {
    ...SCIENCE_DEFAULT_BASE,
    paper_subject: "জীববিজ্ঞান ২য় পত্র (প্রাণিবিজ্ঞান)",
    chapters: [
      { number: 1, name: "অধ্যায় ১: প্রাণীর বিভিন্নতা ও শ্রেণিবিন্যাস", key_topics: "প্রতিসাম্য, সিলোম, নটোকর্ড, নন-কর্ডাটা ও কর্ডাটা পর্বের বৈশিষ্ট্য" },
      { number: 2, name: "অধ্যায় ২: প্রাণীর পরিচিতি", key_topics: "Hydra (নিডোসাইট, চলন), ঘাসফড়িং (ওমাটিডিয়াম, ট্রাকিয়াল তন্ত্র), রুই মাছ (হৃৎপিণ্ড, বায়ুথলি)" },
      { number: 3, name: "অধ্যায় ৩: মানব শারীরতত্ত্ব — পরিপাক ও শোষণ", key_topics: "যকৃত, অগ্ন্যাশয়, এনজাইম ক্রিয়া, BMI, স্থূলতা" },
      { number: 4, name: "অধ্যায় ৪: রক্ত ও সংবহন", key_topics: "রক্তকণিকা, রক্ত তঞ্চন, হৃৎপিণ্ড ও কার্ডিয়াক চক্র, মায়োজেনিক নিয়ন্ত্রণ, পেসমেকার" },
      { number: 5, name: "অধ্যায় ৫: শ্বসন ও শ্বাসক্রিয়া", key_topics: "অ্যালভিওলাস, O2 ও CO2 পরিবহন, সাইনুসাইটিস, ওটাইটিস মিডিয়া" },
      { number: 6, name: "অধ্যায় ৬: বর্জ্য ও নিষ্কাশন", key_topics: "নেফ্রন, মূত্র সৃষ্টি, অসমোরেগুলেশন, ডায়ালাইসিস" },
      { number: 7, name: "অধ্যায় ৭: চলন ও অঙ্গচালনা", key_topics: "কঙ্কালতন্ত্র, অস্থি ও তরুণাস্থি, পেশি সংকোচন, লিভার তন্ত্র" },
      { number: 8, name: "অধ্যায় ৮: সমন্বয় ও নিয়ন্ত্রণ", key_topics: "মস্তিষ্ক, করোটিক স্নায়ু, চোখ ও কান, অন্তঃক্ষরা গ্রন্থি ও হরমোন" },
      { number: 9, name: "অধ্যায় ৯: মানব জীবনের ধারাবাহিকতা", key_topics: "গ্যামিটোজেনেসিস, নিষেক, ইমপ্লান্টেশন, অমরা, IVF" },
      { number: 10, name: "অধ্যায় ১০: মানবদেহের প্রতিরক্ষা", key_topics: "তিন স্তরের প্রতিরক্ষা, অ্যান্টিবডি, টিকা ও স্মৃতিকোষ" },
      { number: 11, name: "অধ্যায় ১১: জিনতত্ত্ব ও বিবর্তন", key_topics: "মেন্ডেলের সূত্র, ব্যতিক্রম (অসম্পূর্ণ প্রকটতা, এপিস্ট্যাসিস), সেক্স-লিঙ্কড ইনহেরিট্যান্স, পানেট স্কয়ার, রক্তের গ্রুপ" },
      { number: 12, name: "অধ্যায় ১২: প্রাণীর আচরণ", key_topics: "ট্যাক্সিস, রিফ্লেক্স, সহজাত ও শিক্ষালব্ধ আচরণ, মৌমাছির সামাজিক আচরণ" },
    ],
  },
];

const PATTERN_BY_PAPER = new Map<string, HscPaperPattern>(
  HSC_PAPER_PATTERNS.map((p) => [p.paper_subject, p])
);

export function getHscPaperPattern(paperSubject?: string | null): HscPaperPattern {
  if (paperSubject) {
    const exact = PATTERN_BY_PAPER.get(paperSubject);
    if (exact) return exact;

    if (paperSubject.includes("উচ্চতর গণিত")) {
      return PATTERN_BY_PAPER.get("উচ্চতর গণিত ১ম পত্র")!;
    }
    if (paperSubject.includes("পদার্থবিজ্ঞান")) {
      return PATTERN_BY_PAPER.get("পদার্থবিজ্ঞান ১ম পত্র")!;
    }
    if (paperSubject.includes("রসায়ন")) {
      return PATTERN_BY_PAPER.get("রসায়ন ১ম পত্র")!;
    }
    if (paperSubject.includes("জীববিজ্ঞান")) {
      return PATTERN_BY_PAPER.get("জীববিজ্ঞান ১ম পত্র (উদ্ভিদবিজ্ঞান)")!;
    }
  }

  return PATTERN_BY_PAPER.get("পদার্থবিজ্ঞান ১ম পত্র")!;
}

export function isHigherMathPaper(paperSubject?: string | null): boolean {
  if (!paperSubject) return false;
  return paperSubject.includes("উচ্চতর গণিত");
}

function bengaliDigitsToAscii(text: string): string {
  const map: Record<string, string> = {
    "০": "0",
    "১": "1",
    "২": "2",
    "৩": "3",
    "৪": "4",
    "৫": "5",
    "৬": "6",
    "৭": "7",
    "৮": "8",
    "৯": "9",
  };
  return text.replace(/[০-৯]/g, (d) => map[d] ?? d);
}

/**
 * Parses chapter ranges/lists/topic names in Bengali or English:
 * e.g. "chapter 1 theke chapter 4", "1-4", "অধ্যায় ১ থেকে ৪", "1, 3, 5", or topic name.
 */
export function parseChapterRange(
  input: string,
  paperChapters: readonly HscChapterInfo[]
): HscChapterInfo[] {
  if (!input || paperChapters.length === 0) return [];

  const ascii = bengaliDigitsToAscii(input).toLowerCase();

  // 1. Range patterns: "1-4", "1 to 4", "1 theke 4", "অধ্যায় ১ থেকে ৪", "chapter 1 theke chapter 4"
  const rangeMatch = ascii.match(
    /(?:chapter|অধ্যায়|অধ্যায়|ch)?\s*(\d+)\s*(?:-|–|—|to|theke|থেকে)\s*(?:chapter|অধ্যায়|অধ্যায়|ch)?\s*(\d+)/
  );
  if (rangeMatch) {
    const start = Math.min(Number(rangeMatch[1]), Number(rangeMatch[2]));
    const end = Math.max(Number(rangeMatch[1]), Number(rangeMatch[2]));
    const matched = paperChapters.filter(
      (c) => c.number >= start && c.number <= end
    );
    if (matched.length > 0) return matched;
  }

  // 2. Explicit comma/list numbers (e.g. "1, 3, 5" or "chapter 2, 4")
  const explicitNums = Array.from(ascii.matchAll(/\b(\d+)\b/g))
    .map((m) => Number(m[1]))
    .filter((n) => n >= 1 && n <= paperChapters.length);
  if (explicitNums.length > 0) {
    const unique = Array.from(new Set(explicitNums));
    const matched = paperChapters.filter((c) => unique.includes(c.number));
    if (matched.length > 0) return matched;
  }

  // 3. Topic/name keyword fallback
  const tokens = input
    .toLowerCase()
    .split(/[\s,।;/()]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3);
  if (tokens.length > 0) {
    const matched = paperChapters.filter((c) => {
      const hay = `${c.name} ${c.key_topics}`.toLowerCase();
      return tokens.some((tok) => hay.includes(tok));
    });
    if (matched.length > 0) return matched;
  }

  return [];
}

export function resolveTargetChapters(
  paperSubject: string,
  chapterTopic: string
): HscChapterInfo[] {
  const pattern = getHscPaperPattern(paperSubject);
  return parseChapterRange(chapterTopic, pattern.chapters ?? []);
}

function normalizeChapterTypos(text: string): string {
  return bengaliDigitsToAscii(text)
    .toLowerCase()
    .replace(/\b(?:vhapter|chater|chapte|chaptr|ch\.?)\b/gi, "chapter")
    .replace(/অধ্যা[য়য]/g, "chapter")
    .replace(/chapter\s+(\d+)\s+\1\b/gi, "chapter $1");
}

function parseDifficultyAndStyle(text: string): {
  difficulty_tier?: DifficultyTier;
  style_tag?: StyleTag;
} {
  let difficulty_tier: DifficultyTier | undefined;
  let style_tag: StyleTag | undefined;

  if (
    /kothin|কঠিন|\bhard\b|ogatanugotik|অগতানুগতিক|unconventional|challenging/i.test(
      text
    )
  ) {
    difficulty_tier = "hard_unconventional";
  } else if (/sohoj|sahoj|সহজ|\beasy\b/i.test(text)) {
    difficulty_tier = "easy";
  } else if (/moddhom|madhyam|মধ্যম|\bmedium\b/i.test(text)) {
    difficulty_tier = "medium";
  }

  if (/ogatanugotik|অগতানুগতিক|unconventional/i.test(text)) {
    style_tag = "unconventional";
  } else if (/hidden\s*clue|লুকানো\s*ক্লু/i.test(text)) {
    style_tag = "hidden_clue";
  }

  return { difficulty_tier, style_tag };
}

function parseSectionChunkEntries(
  chunk: string,
  section: HigherMathSection,
  maxChapterNumber: number
): ChapterDistributionEntry[] {
  const entries: ChapterDistributionEntry[] = [];
  const { difficulty_tier, style_tag } = parseDifficultyAndStyle(chunk);

  // 1. Check explicit per-chapter counts inside this section (e.g. "chapter 6 theke 2 ta cq ebong chapter 8 theke 1 ta cq")
  const explicitMatches = Array.from(
    chunk.matchAll(
      /chapter\s*(\d+)\s*(?:theke|থেকে|from|:|-)\s*(\d+)\s*(?:ti|ta|টি|টা)?\s*(?:cq|সৃজনশীল|question|প্রশ্ন)/gi
    )
  );
  if (explicitMatches.length > 0) {
    for (const m of explicitMatches) {
      const chNum = Number(m[1]);
      const count = Number(m[2]);
      if (chNum >= 1 && chNum <= maxChapterNumber && count > 0) {
        entries.push({
          chapterNumber: chNum,
          count,
          section,
          ...(difficulty_tier ? { difficulty_tier } : {}),
          ...(style_tag ? { style_tag } : {}),
        });
      }
    }
    return entries;
  }

  // 2. Pooled range + total count (e.g. "chapter 1 theke 5 ebong chapter 7 theke total 4 ta cq")
  const totalMatch = chunk.match(
    /(?:total|মোট)\s*(\d+)\s*(?:ti|ta|টি|টা)?\s*(?:cq|সৃজনশীল|question|প্রশ্ন)/i
  );
  if (totalMatch) {
    const targetTotal = Number(totalMatch[1]);
    const poolSet = new Set<number>();

    // Collect ranges like "chapter 1 theke 5"
    for (const rm of chunk.matchAll(
      /chapter\s*(\d+)\s*(?:-|–|—|to|theke|থেকে)\s*(?:chapter\s*)?(\d+)(?!\s*(?:ti|ta|টি|টা|cq))/gi
    )) {
      const a = Math.min(Number(rm[1]), Number(rm[2]));
      const b = Math.max(Number(rm[1]), Number(rm[2]));
      for (let n = a; n <= b && n <= maxChapterNumber; n++) {
        if (n >= 1) poolSet.add(n);
      }
    }

    // Collect standalone mentioned chapters like "ebong chapter 7"
    const extraChapters: number[] = [];
    for (const sm of chunk.matchAll(/chapter\s*(\d+)/gi)) {
      const n = Number(sm[1]);
      if (n >= 1 && n <= maxChapterNumber) {
        if (!poolSet.has(n)) extraChapters.push(n);
        poolSet.add(n);
      }
    }

    const pool = Array.from(poolSet).sort((a, b) => a - b);
    if (pool.length > 0 && targetTotal > 0) {
      // Ensure explicitly added chapters outside the range (e.g. chapter 7) are included
      const chosen: number[] = [];
      for (const ex of extraChapters) {
        if (chosen.length < targetTotal && !chosen.includes(ex)) {
          chosen.push(ex);
        }
      }
      for (const chNum of pool) {
        if (chosen.length >= targetTotal) break;
        if (!chosen.includes(chNum)) chosen.push(chNum);
      }
      chosen.sort((a, b) => a - b);

      // If targetTotal > chosen.length, cycle cleanly
      const counts = new Map<number, number>();
      for (let i = 0; i < targetTotal; i++) {
        const c = chosen[i % chosen.length];
        counts.set(c, (counts.get(c) ?? 0) + 1);
      }
      for (const chNum of chosen) {
        entries.push({
          chapterNumber: chNum,
          count: counts.get(chNum) ?? 1,
          section,
          ...(difficulty_tier ? { difficulty_tier } : {}),
          ...(style_tag ? { style_tag } : {}),
        });
      }
    }
  }

  return entries;
}

/**
 * Parses Bengali, English, and Banglish chapter-by-chapter CQ distribution plans
 * from `custom_instruction` and `source_text` — including typos (`chapte`, `chater`,
 * `vhapter`, `chapter 1 1 theke 5`), pooled ranges, and custom ক-বিভাগ / খ-বিভাগ sections.
 */
export function parseChapterDistributionPlan(
  customInstruction: string = "",
  sourceNotes: string = "",
  maxChapterNumber: number = 12
): ChapterDistributionEntry[] {
  const normalized = normalizeChapterTypos(`${customInstruction}\n${sourceNotes}`);
  if (!normalized.trim()) return [];

  // Mode A: Sectioned Banglish/Bengali plan mentioning ka bivag / kha bivag
  const sectionMarkerRegex =
    /(?:ka\s*bivag\w*|ক-?বিভাগ\w*|kha\s*bivag\w*|খ-?বিভাগ\w*)/gi;
  const sectionMatches = Array.from(normalized.matchAll(sectionMarkerRegex));

  if (sectionMatches.length > 0) {
    const sectionedEntries: ChapterDistributionEntry[] = [];
    let cursor = 0;

    for (const sm of sectionMatches) {
      const markerText = sm[0];
      const endIdx = (sm.index ?? 0) + markerText.length;
      const chunk = normalized.slice(cursor, endIdx).trim();
      cursor = endIdx;

      const section: HigherMathSection =
        /kha|খ/i.test(markerText) ? "খ-বিভাগ" : "ক-বিভাগ";
      const parsed = parseSectionChunkEntries(chunk, section, maxChapterNumber);
      sectionedEntries.push(...parsed);
    }

    if (sectionedEntries.length > 0) {
      return sectionedEntries;
    }
  }

  // Mode B: Standard comma/clause-based chapter distribution plan
  const clauses = normalized
    .split(/[,;\n।]+/)
    .map((c) => c.trim())
    .filter(Boolean);

  const byChapter = new Map<number, ChapterDistributionEntry>();
  const order: number[] = [];

  for (const clause of clauses) {
    const chapMatches = Array.from(clause.matchAll(/chapter\s*(\d+)/gi));
    if (chapMatches.length === 0) continue;

    const chapterNum = Number(chapMatches[0][1]);
    if (
      !Number.isInteger(chapterNum) ||
      chapterNum < 1 ||
      chapterNum > maxChapterNumber
    ) {
      continue;
    }

    const countMatch =
      clause.match(
        /(?:theke|থেকে|from|:|-)?\s*(\d+)\s*(?:ti|ta|টি|টা)?\s*(?:cq|সৃজনশীল|question|প্রশ্ন)/i
      ) ??
      clause.match(/(?:theke|থেকে|from)\s*(\d+)\s*(?:ti|ta|টি|টা)\b/i);

    const parsedCount = countMatch ? Number(countMatch[1]) : undefined;
    const { difficulty_tier, style_tag } = parseDifficultyAndStyle(clause);

    const existing = byChapter.get(chapterNum);
    if (existing) {
      if (parsedCount !== undefined && parsedCount > 0) {
        existing.count = parsedCount;
      }
      if (difficulty_tier) existing.difficulty_tier = difficulty_tier;
      if (style_tag) existing.style_tag = style_tag;
    } else if (parsedCount !== undefined && parsedCount > 0) {
      byChapter.set(chapterNum, {
        chapterNumber: chapterNum,
        count: parsedCount,
        ...(difficulty_tier ? { difficulty_tier } : {}),
        ...(style_tag ? { style_tag } : {}),
      });
      order.push(chapterNum);
    }
  }

  return order
    .map((num) => byChapter.get(num)!)
    .filter((entry) => entry && entry.count > 0);
}

/**
 * Expands a ChapterDistributionEntry list into ordered per-slot ChapterPlanSlot entries.
 */
export function expandChapterDistributionToSlots(
  plan: ChapterDistributionEntry[],
  paperChapters: readonly HscChapterInfo[]
): ChapterPlanSlot[] {
  const byNum = new Map(paperChapters.map((c) => [c.number, c]));
  const slots: ChapterPlanSlot[] = [];
  let slotIdx = 1;

  for (const entry of plan) {
    const ch = byNum.get(entry.chapterNumber);
    const title = ch?.name ?? `অধ্যায় ${entry.chapterNumber}`;
    for (let k = 0; k < entry.count; k++) {
      slots.push({
        slot: slotIdx++,
        chapterNumber: entry.chapterNumber,
        chapterTitle: title,
        difficulty_tier: entry.difficulty_tier ?? "medium",
        style_tag: entry.style_tag ?? "standard",
        section: entry.section ?? ch?.section,
      });
    }
  }

  return slots;
}

/**
 * Distributes `cqCount` slots cleanly across `chapters` so every chapter gets at least 1
 * (when cqCount >= chapters.length) and NO chapter gets > 2 when avoidable.
 * For ICT chapters 1–6 with 8 CQs, extras default to chapters 3 and 5.
 */
export function buildBalancedChapterSlots(
  chapters: readonly HscChapterInfo[],
  cqCount: number,
  isIct: boolean = false
): HscChapterInfo[] {
  if (chapters.length === 0 || cqCount <= 0) return [];
  if (cqCount <= chapters.length) {
    return chapters.slice(0, cqCount);
  }

  const counts = new Map<number, number>();
  for (const ch of chapters) {
    counts.set(ch.number, 1);
  }

  let remaining = cqCount - chapters.length;
  const preferredOrder = isIct
    ? [
        ...chapters.filter((c) => c.number === 3 || c.number === 5),
        ...chapters.filter((c) => c.number !== 3 && c.number !== 5),
      ]
    : [...chapters];

  let passIdx = 0;
  while (remaining > 0) {
    const target = preferredOrder[passIdx % preferredOrder.length];
    counts.set(target.number, (counts.get(target.number) ?? 0) + 1);
    remaining--;
    passIdx++;
  }

  const result: HscChapterInfo[] = [];
  for (const ch of chapters) {
    const n = counts.get(ch.number) ?? 0;
    for (let i = 0; i < n; i++) {
      result.push(ch);
    }
  }
  return result;
}
