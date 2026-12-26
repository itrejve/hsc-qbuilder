import type {
  ViewerQuestionItem,
  ViewerQuestionSetMeta,
} from "@/app/dashboard/sets/[id]/question-set-viewer";
import {
  getHscPaperPattern,
  isHigherMathPaper,
} from "@/lib/config/hsc-pattern";
import {
  normalizeCodeForCompare,
  sanitizeText,
  stripDuplicateFencedCode,
  stripMarkdownTables,
  toPlainReadableFormula,
} from "@/lib/content/normalize";
import { parseDiagramSafe } from "@/lib/types/diagram";

export interface BijoyRun {
  text: string;
  isBijoy: boolean;
}

const BENGALI_CONSONANTS = "কখগঘঙচছজঝঞটঠডঢণতথদধনপফবভমযরলশষসহড়ঢ়য়";
const HASANTA = "্";

// Normalize decomposed Unicode Bengali characters to canonical forms
function normalizeUnicodeBengali(input: string): string {
  return input
    .replaceAll("য়", "য়")
    .replaceAll("ড়", "ড়")
    .replaceAll("ঢ়", "ঢ়")
    .replaceAll("\u09C7\u09BE", "\u09CB") // ে + া -> ো
    .replaceAll("\u09C7\u09D7", "\u09CC"); // ে + ৗ -> ৌ
}

/**
 * Reorders Unicode Bengali vowel signs (pre-base ি, ে, ৈ; split ো, ৌ)
 * and Reph (র্) into visual Bijoy (SutonnyMJ) order.
 */
function reorderForBijoy(text: string): string {
  // 1. Split ো -> ে...া and ৌ -> ে...ৗ, and move pre-base kars (ি, ে, ৈ)
  // before the full consonant cluster (C + (্ + C)*).
  const clusterPattern = new RegExp(
    `([${BENGALI_CONSONANTS}](?:${HASANTA}[${BENGALI_CONSONANTS}])*)([িেৈোৌ])`,
    "g"
  );

  let out = text.replace(clusterPattern, (_match, cluster: string, kar: string) => {
    if (kar === "ো") {
      return `ে${cluster}া`;
    }
    if (kar === "ৌ") {
      return `ে${cluster}ৗ`;
    }
    return `${kar}${cluster}`;
  });

  // 2. Move Reph (র্ at the beginning of a consonant cluster) to AFTER the cluster
  // (and after post-base vowel marks like া, ী, ু, ূ, ৃ, ৗ if present).
  // Note: We mark Reph with a temporary placeholder \uE001 so it doesn't collide
  // with regular র + ্ + C during conjunct mapping.
  const rephPattern = new RegExp(
    `র্([${BENGALI_CONSONANTS}](?:${HASANTA}[${BENGALI_CONSONANTS}])*)([াীুূৃৗ]?)`,
    "g"
  );

  out = out.replace(
    rephPattern,
    (_match, cluster: string, postKar: string) => `${cluster}${postKar}\uE001`
  );

  // Also handle pre-kar + Reph case (e.g. ি + র্ + ক -> ি + ক + Reph)
  const preKarRephPattern = new RegExp(
    `([িেৈ])র্([${BENGALI_CONSONANTS}](?:${HASANTA}[${BENGALI_CONSONANTS}])*)([াীুূৃৗ]?)`,
    "g"
  );

  out = out.replace(
    preKarRephPattern,
    (_match, preKar: string, cluster: string, postKar: string) =>
      `${preKar}${cluster}${postKar}\uE001`
  );

  return out;
}

// Longest-match-first Unicode -> Bijoy (SutonnyMJ ANSI) mapping
const CONJUNCT_MAP: ReadonlyArray<readonly [string, string]> = [
  // 3-letter & special ligatures (longest-match-first)
  ["ক্ষ্ম", "\u00B6\u00A5"],
  ["ক্ত্র", "\u00B3\u00AA"],
  ["ক্ত্ব", "\u00B3\u00A1"],
  ["ত্ত্ব", "\u00CB\u00A1"],
  ["ন্ত্ব", "\u0161\u00CD\u00A1"],
  ["ন্ত্র", "\u0161\u00BF"],
  ["ন্দ্ব", "\u203A\u00D8"],
  ["ন্দ্র", "\u203A`\u00AA"],
  ["স্ত্র", "\u00AF\u00BF"],
  ["স্তু", "\u00AF\u2018"],
  ["স্থ্য", "\u00AF\u2019\u00A8"],
  ["স্ট্র", "\u00F7\u00AA"],
  ["চ্ছ্ব", "\u201DQ\u00A1"],
  ["জ্জ্ব", "\u00BE\u00A1"],
  ["ম্প্র", "\u00A4\u00FA\u00AA"],
  ["ম্ব্র", "\u00A4^\u00AA"],
  ["ষ্ক্র", "\u00AE\u2039\u00AA"],
  ["স্ক্র", "\u00AF\u2039\u00AA"],
  ["স্প্র", "\u00AF\u00FA\u00AA"],
  ["ঙ্গ্র", "\u00BD\u00AA"],

  // Special consonant + u/uu/ri ligatures
  ["গু", "\u00B8"],
  ["শু", "\u00EF"],
  ["হু", "\u00FB"],
  ["হৃ", "\u00FC"],
  ["রু", "i\u00E6"],
  ["রূ", "i\u0192"],

  // 2-letter conjuncts (HSC high-frequency & standard SutonnyMJ)
  ["ক্ষ", "\u00B6"],
  ["জ্ঞ", "\u00C1"],
  ["ক্ত", "\u00B3"],
  ["ন্ত", "\u0161\u00CD"],
  ["ন্দ", "\u203A`"],
  ["ন্ধ", "\u00DC"],
  ["ন্ব", "\u0161^"],
  ["ঙ্ক", "\u00BC"],
  ["ঙ্গ", "\u00BD"],
  ["ঞ্চ", "\u00C2"],
  ["ঞ্জ", "\u00C4"],
  ["ণ্ট", "\u00C8"],
  ["ণ্ঠ", "\u00C9"],
  ["ণ্ড", "\u00CA"],
  ["ণ্ঢ", "Y\u00D0"],
  ["ত্ত", "\u00CB"],
  ["ত্থ", "\u00CC"],
  ["ত্ব", "Z\u00A1"],
  ["ত্র", "\u00CE"],
  ["দ্ধ", "\u00D7"],
  ["দ্ভ", "\u2122\u00A2"],
  ["দ্ব", "\u00D8"],
  ["ধ্ব", "a\u0178"],
  ["ন্ন", "b\u0153"],
  ["ম্প", "\u00A4\u00FA"],
  ["ম্ফ", "\u00E7"],
  ["ম্ব", "\u00A4^"],
  ["ম্ভ", "\u00A4\u00A2"],
  ["ম্ম", "\u00A4\u00A7"],
  ["ম্ন", "g\u0153"],
  ["ম্ল", "g\u00F8"],
  ["ল্ল", "j\u00F8"],
  ["শ্চ", "\u00F0"],
  ["ষ্ট", "\u00F3"],
  ["ষ্ঠ", "\u00F4"],
  ["ষ্ণ", "\u00F2"],
  ["স্ক", "\u00AF\u2039"],
  ["স্ট", "\u00F7"],
  ["স্ত", "\u00AF\u00CD"],
  ["স্থ", "\u00AF\u2019"],
  ["স্প", "\u00AF\u00FA"],
  ["স্ফ", "\u00F9"],
  ["স্ব", "\u00AF^"],
  ["স্ম", "\u00AF\u00A7"],
  ["শ্র", "k\u00D6"],
  ["ক্র", "\u00B5"],
  ["গ্র", "M\u00D6"],
  ["প্র", "c\u00D6"],
  ["ব্র", "e\u00AA"],
  ["ভ্র", "\u00E5"],
  ["হ্ম", "\u00FE"],
  ["হ্র", "n\u00AA"],
  ["হ্ল", "n\u00AC"],

  // Additional common HSC conjuncts
  ["ক্ক", "\u00B0"],
  ["ক্ট", "\u00B1"],
  ["ক্ল", "K\u00AC"],
  ["ক্স", "\u00B7"],
  ["গ্ধ", "\u00BB"],
  ["গ্ন", "M\u0153"],
  ["গ্ল", "M\u00F8"],
  ["ঘ্ন", "N\u0153"],
  ["ঙ্খ", "\u00B9"],
  ["ঙ্ঘ", "\u00BE"],
  ["চ্চ", "\u201DP"],
  ["চ্ছ", "\u201DQ"],
  ["জ্জ", "\u00BE"],
  ["জ্ব", "R\u00A1"],
  ["ঞ্ছ", "\u00C3"],
  ["ঞ্ঝ", "\u00C5"],
  ["ট্ট", "\u00C6"],
  ["ড্ড", "\u00C7"],
  ["ণ্ম", "Y\u00A5"],
  ["ত্ম", "Z\u00A5"],
  ["দ্গ", "\u02DCM"],
  ["দ্ঘ", "\u02DCN"],
  ["দ্দ", "\u00CF"],
  ["দ্ম", "\u00D9"],
  ["ধ্ন", "a\u0153"],
  ["ধ্ম", "a\u00A5"],
  ["ন্ট", "\u203AU"],
  ["ন্ঠ", "\u203AV"],
  ["ন্ড", "\u00DB"],
  ["ন্থ", "\u0161\u2019"],
  ["ন্ম", "b\u00A5"],
  ["ন্স", "\u0161m"],
  ["প্ট", "\u00DE"],
  ["প্ত", "\u00DF"],
  ["প্ন", "c\u0153"],
  ["প্প", "\u00E0"],
  ["প্ল", "c\u00F8"],
  ["প্স", "\u00E1"],
  ["ফ্ল", "d\u00AC"],
  ["ব্জ", "\u00E2"],
  ["ব্দ", "\u00E3"],
  ["ব্ধ", "\u00E4"],
  ["ব্ব", "e\u0178"],
  ["ব্ল", "e\u00F8"],
  ["ভ্ল", "f\u00F8"],
  ["ল্ক", "\u00E9"],
  ["ল্গ", "\u00EA"],
  ["ল্ট", "\u00EB"],
  ["ল্ড", "\u00EC"],
  ["ল্প", "\u00ED"],
  ["ল্ব", "j\u00A6"],
  ["ল্ম", "j\u00A5"],
  ["শ্ন", "k\u0153"],
  ["শ্ব", "k\u00A6"],
  ["শ্ম", "k\u00A5"],
  ["শ্ল", "k\u00F8"],
  ["ষ্ক", "\u00AE\u2039"],
  ["ষ্প", "\u00AE\u00FA"],
  ["ষ্ম", "\u00AE\u00A7"],
  ["স্খ", "\u00AF\u2018"],
  ["স্ন", "m\u0153"],
  ["স্ল", "m\u00F8"],
  ["হ্ণ", "n\u00E8"],
  ["হ্ন", "\u00FD"],

  // Phalas
  ["্র", "\u00AA"],
  ["্য", "\u00A8"],
];

const SINGLE_CHAR_MAP: Readonly<Record<string, string>> = {
  // Vowels
  অ: "A",
  আ: "Av",
  ই: "B",
  ঈ: "C",
  উ: "D",
  ঊ: "E",
  ঋ: "F",
  এ: "G",
  ঐ: "H",
  ও: "I",
  ঔ: "J",

  // Consonants
  ক: "K",
  খ: "L",
  গ: "M",
  ঘ: "N",
  ঙ: "O",
  চ: "P",
  ছ: "Q",
  জ: "R",
  ঝ: "S",
  ঞ: "T",
  ট: "U",
  ঠ: "V",
  ড: "W",
  ঢ: "X",
  ণ: "Y",
  ত: "Z",
  থ: "_",
  দ: "`",
  ধ: "a",
  ন: "b",
  প: "c",
  ফ: "d",
  ব: "e",
  ভ: "f",
  ম: "g",
  য: "h",
  র: "i",
  ল: "j",
  শ: "k",
  ষ: "l",
  স: "m",
  হ: "n",
  ড়: "o",
  ঢ়: "p",
  য়: "q",
  ৎ: "r",

  // Diacritics & Vowel Signs (Kars)
  "ং": "s",
  "ঃ": "t",
  "ঁ": "u",
  "া": "v",
  "ি": "w",
  "ী": "x",
  "ু": "y",
  "ূ": "~",
  "ৃ": "\u2026",
  "ে": "\u2021",
  "ৈ": "\u2030",
  "ৗ": "\u0160",
  "্": "&",
  "\uE001": "\u00A9", // Reph ©

  // Punctuation & Bengali Digits
  "।": "|",
  "॥": "||",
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

// Sort conjunct map strictly longest-match-first
const SORTED_CONJUNCTS = [...CONJUNCT_MAP].sort(
  (a, b) => b[0].length - a[0].length
);

/**
 * Converts a pure Bengali Unicode segment into Bijoy (SutonnyMJ ANSI) encoding.
 */
export function convertBengaliToBijoy(bengaliText: string): string {
  if (!bengaliText) return "";

  const normalized = normalizeUnicodeBengali(bengaliText);
  const reordered = reorderForBijoy(normalized);

  let result = "";
  let i = 0;

  while (i < reordered.length) {
    let matched = false;

    for (const [uni, bijoy] of SORTED_CONJUNCTS) {
      if (reordered.startsWith(uni, i)) {
        result += bijoy;
        i += uni.length;
        matched = true;
        break;
      }
    }

    if (matched) continue;

    const ch = reordered[i];
    if (ch in SINGLE_CHAR_MAP) {
      result += SINGLE_CHAR_MAP[ch];
    } else if (ch === "\u200C" || ch === "\u200D") {
      // Drop ZWNJ / ZWJ in Bijoy ANSI output
    } else {
      result += ch;
    }
    i++;
  }

  return result;
}

// Protected non-Bengali tokens: fenced code, inline code, display/inline math, URLs
const PROTECTED_TOKEN_REGEX =
  /(```[\s\S]*?```|`[^`\n]+`|\$\$[\s\S]+?\$\$|\$[^$\n]+?\$|https?:\/\/\S+|www\.\S+)/g;

// Bengali script characters (U+0980–U+09FF), Dari (।, ॥), and joiners attached to Bengali
const BENGALI_SEGMENT_REGEX = /([\u0980-\u09FF\u0964\u0965\u200C\u200D]+)/g;

function pushMergedRun(runs: BijoyRun[], text: string, isBijoy: boolean) {
  if (!text) return;
  const last = runs[runs.length - 1];
  if (last && last.isBijoy === isBijoy) {
    last.text += text;
  } else {
    runs.push({ text, isBijoy });
  }
}

/**
 * Tokenizes mixed Bengali + English + Math + URL + Code text into runs.
 * - Protected tokens (math `$...$`, `$$...$$`, URLs, code) and ASCII/English stay `isBijoy: false`.
 * - Bengali characters/digits/dari are converted to Bijoy with `isBijoy: true`.
 */
export function splitForBijoyRuns(input: string): BijoyRun[] {
  if (!input) return [];

  const sanitized = toPlainReadableFormula(input);
  const runs: BijoyRun[] = [];
  const protectedParts = sanitized.split(PROTECTED_TOKEN_REGEX);

  for (let idx = 0; idx < protectedParts.length; idx++) {
    const part = protectedParts[idx];
    if (!part) continue;

    // Odd indices are matched protected tokens (code/math/URL) -> never convert
    if (idx % 2 === 1) {
      // Strip raw inline backticks `code` -> code while keeping content untouched
      if (part.startsWith("`") && part.endsWith("`") && !part.startsWith("```") && part.length > 2) {
        pushMergedRun(runs, part.slice(1, -1), false);
      } else {
        pushMergedRun(runs, part, false);
      }
      continue;
    }

    // Even indices: split Bengali segments from non-Bengali text
    const subParts = part.split(BENGALI_SEGMENT_REGEX);
    for (let j = 0; j < subParts.length; j++) {
      const sub = subParts[j];
      if (!sub) continue;

      if (j % 2 === 1) {
        pushMergedRun(runs, convertBengaliToBijoy(sub), true);
      } else {
        pushMergedRun(runs, sub, false);
      }
    }
  }

  return runs;
}

export function convertMixedTextToBijoyString(input: string): string {
  return splitForBijoyRuns(input)
    .map((run) => run.text)
    .join("");
}

export interface BijoyCopyOptions {
  includeAnswers: boolean;
}

/**
 * Builds a clean plain-text representation of the question paper with Bengali
 * converted to Bijoy (SutonnyMJ) while keeping English, math, and C/Python code untouched.
 */
export function buildPlainTextForBijoyCopy(
  questionSet: ViewerQuestionSetMeta,
  questions: ViewerQuestionItem[],
  options: BijoyCopyOptions
): string {
  const lines: string[] = [];

  if (questionSet.institute_name) {
    lines.push(convertMixedTextToBijoyString(questionSet.institute_name));
  }
  lines.push(convertMixedTextToBijoyString(questionSet.title || "HSC প্রশ্নপত্র"));

  const metaLine = [questionSet.paper_subject, questionSet.chapter_topic]
    .filter(Boolean)
    .join(" — ");
  if (metaLine) {
    lines.push(convertMixedTextToBijoyString(metaLine));
  }

  const timeMarks = [
    questionSet.duration_minutes ? `সময়: ${questionSet.duration_minutes} মিনিট` : "",
    questionSet.total_marks ? `পূর্ণমান: ${questionSet.total_marks}` : "",
  ]
    .filter(Boolean)
    .join(" | ");
  if (timeMarks) {
    lines.push(convertMixedTextToBijoyString(timeMarks));
  }

  lines.push("----------------------------------------");

  const paperPattern = getHscPaperPattern(questionSet.paper_subject);
  const higherMathMode = isHigherMathPaper(questionSet.paper_subject);
  const cqList = questions.filter((q) => q.question_type === "CQ");
  const useSections =
    higherMathMode &&
    cqList.length > 0 &&
    cqList.some(
      (q) =>
        q.prompt_data?.section === "ক-বিভাগ" ||
        q.prompt_data?.section === "খ-বিভাগ"
    );

  const orderedEntries: Array<{ q: ViewerQuestionItem; sectionTitle?: string }> =
    [];
  if (useSections) {
    questions
      .filter((q) => q.question_type !== "CQ")
      .forEach((q) => orderedEntries.push({ q }));
    cqList
      .filter((q) => q.prompt_data?.section !== "খ-বিভাগ")
      .forEach((q, i) =>
        orderedEntries.push({
          q,
          sectionTitle:
            i === 0
              ? `ক-বিভাগ — ${paperPattern.higher_math_sections?.ka ?? ""} (${paperPattern.higher_math_sections?.instruction ?? ""})`
              : undefined,
        })
      );
    cqList
      .filter((q) => q.prompt_data?.section === "খ-বিভাগ")
      .forEach((q, i) =>
        orderedEntries.push({
          q,
          sectionTitle:
            i === 0
              ? `খ-বিভাগ — ${paperPattern.higher_math_sections?.kha ?? ""}`
              : undefined,
        })
      );
  } else {
    questions.forEach((q) => orderedEntries.push({ q }));
  }

  orderedEntries.forEach(({ q, sectionTitle }, idx) => {
    lines.push("");
    if (sectionTitle) {
      lines.push(convertMixedTextToBijoyString(`=== ${sectionTitle} ===`));
    }
    lines.push(convertMixedTextToBijoyString(`প্রশ্ন ${idx + 1} (${q.question_type}):`));

    // Deduplicate code blocks between prompt_data.code_blocks, stimulus_meta.code, and stimulus_text
    const uniqueBlocks: Array<{ lang: string; code: string }> = [];
    const seenCodes = new Set<string>();
    const addBlock = (lang: string, code: string) => {
      const clean = sanitizeText(code);
      const norm = normalizeCodeForCompare(clean);
      if (!norm || seenCodes.has(norm)) return;
      seenCodes.add(norm);
      uniqueBlocks.push({ lang, code: clean });
    };
    if (Array.isArray(q.prompt_data?.code_blocks)) {
      for (const block of q.prompt_data.code_blocks) {
        if (block?.code) addBlock(block.lang || "code", block.code);
      }
    }
    if (typeof q.stimulus_meta?.code === "string") {
      addBlock(
        typeof q.stimulus_meta.programming_lang === "string"
          ? q.stimulus_meta.programming_lang
          : "code",
        q.stimulus_meta.code
      );
    }

    const parsedDiag = parseDiagramSafe(q.stimulus_meta?.diagram);
    let dedupedStimulus = q.stimulus_text
      ? stripDuplicateFencedCode(
          sanitizeText(q.stimulus_text),
          uniqueBlocks.map((b) => b.code)
        )
      : "";
    if (
      parsedDiag &&
      (parsedDiag.type === "data_table" || parsedDiag.type === "truth_table")
    ) {
      dedupedStimulus = stripMarkdownTables(dedupedStimulus);
    }

    if (dedupedStimulus) {
      lines.push(convertMixedTextToBijoyString(dedupedStimulus));
    }

    for (const block of uniqueBlocks) {
      lines.push(`[${block.lang.toUpperCase()} CODE]`);
      // Keep code 100% untouched!
      lines.push(block.code);
    }

    if (q.question_type === "MCQ") {
      if (q.prompt_data?.question) {
        lines.push(convertMixedTextToBijoyString(q.prompt_data.question));
      }
      if (Array.isArray(q.prompt_data?.options)) {
        for (const opt of q.prompt_data.options) {
          lines.push(
            convertMixedTextToBijoyString(`(${opt.key}) ${opt.text}`)
          );
        }
      }
    } else if (q.question_type === "CQ") {
      const cqParts =
        Array.isArray(q.prompt_data?.sub_questions) &&
        q.prompt_data.sub_questions.length > 0
          ? q.prompt_data.sub_questions
          : Array.isArray(q.prompt_data?.parts)
            ? q.prompt_data.parts
            : [];
      for (const sub of cqParts) {
        lines.push(
          convertMixedTextToBijoyString(
            `${sub.label}) ${sub.text} [${sub.marks}]`
          )
        );
      }
    } else if (q.question_type === "GRAMMAR") {
      if (q.prompt_data?.instruction) {
        lines.push(convertMixedTextToBijoyString(q.prompt_data.instruction));
      }
      if (Array.isArray(q.prompt_data?.items)) {
        for (const item of q.prompt_data.items) {
          lines.push(
            convertMixedTextToBijoyString(`${item.number}. ${item.text}`)
          );
        }
      }
    }

    if (options.includeAnswers) {
      lines.push(convertMixedTextToBijoyString("উত্তর:"));
      if (q.question_type === "MCQ") {
        if (q.answer_data?.correct_key) {
          lines.push(
            convertMixedTextToBijoyString(
              `সঠিক উত্তর: ${q.answer_data.correct_key}`
            )
          );
        }
        if (q.answer_data?.explanation) {
          lines.push(convertMixedTextToBijoyString(q.answer_data.explanation));
        }
      } else if (
        q.question_type === "CQ" &&
        Array.isArray(q.answer_data?.answers)
      ) {
        for (const ans of q.answer_data.answers) {
          lines.push(
            convertMixedTextToBijoyString(`${ans.label}) ${ans.text}`)
          );
        }
      } else if (
        q.question_type === "GRAMMAR" &&
        Array.isArray(q.answer_data?.solutions)
      ) {
        for (const sol of q.answer_data.solutions) {
          lines.push(
            convertMixedTextToBijoyString(
              `${sol.number}. ${sol.answer}${sol.explanation ? ` (${sol.explanation})` : ""}`
            )
          );
        }
      }
    }
  });

  return lines.join("\n");
}
