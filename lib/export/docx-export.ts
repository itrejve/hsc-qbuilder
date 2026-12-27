"use client";

import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Math as DocxMath,
  MathFraction,
  MathRun,
  Packer,
  PageOrientation,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  WidthType,
  convertInchesToTwip,
} from "docx";
import type {
  ViewerQuestionItem,
  ViewerQuestionSetMeta,
} from "@/app/dashboard/sets/[id]/question-set-viewer";
import {
  BOOKLET_DENSITIES,
  BOOKLET_PRESETS,
  buildBookletSpreads,
  toBanglaDigits,
  type BookletDensity,
  type BookletPresetConfig,
  type BookletPresetId,
  type BookletPrintSideFilter,
  type McqSetCode,
} from "@/lib/export/booklet-imposition";
import {
  buildBookletPagesEstimated,
  type BookletBlock,
  type BookletPage,
} from "@/lib/export/booklet-paginator";
import {
  formatChemAndSubscripts,
  normalizeCodeForCompare,
  sanitizeText,
  stripDuplicateFencedCode,
  stripMarkdownTables,
  toPlainReadableFormula,
} from "@/lib/content/normalize";
import { BOARD_LAYOUT_CONFIG } from "@/lib/config/board-layout";
import {
  getHscPaperPattern,
  isHigherMathPaper,
} from "@/lib/config/hsc-pattern";
import {
  parseDiagramSafe,
  type QuestionDiagram,
} from "@/lib/types/diagram";
import { DIFFICULTY_TIER_LABELS_BN } from "@/lib/types/question";
import {
  domSvgIdToPng,
  renderApparatusDiagramToPng,
  renderOrganicReactionStepToPng,
  smilesToPng,
} from "./diagram-to-png";
import {
  expandMultiIsomerProducts,
  inferDiagramFromText,
  normalizeMeasurementPunctuation,
  sanitizeDiagramForAntiLeak,
} from "./text-to-diagram-parser";
import {
  paginateMcqBoard2Page,
  parsePolynomialQuestion,
  shouldUse2x2OptionGrid,
  type McqBoardBlock,
} from "./mcq-board-layout";
import { deduplicateStimulusAndQuestion } from "@/lib/rendering/rich-token-pipeline";
import { splitForBijoyRuns } from "./unicode-to-bijoy";

export type DocxFontMode = "unicode" | "bijoy";
export type ExportCopyMode = "student" | "teacher";
export type ExportColumnLayout = 1 | 2;

export interface DocxExportOptions {
  fontMode: DocxFontMode;
  copyMode: ExportCopyMode;
  columns: ExportColumnLayout;
  showDifficultyBadges?: boolean;
  bookletPreset?: BookletPresetId;
  bookletDensity?: BookletDensity;
  allowSubpartSplit?: boolean;
  mcqFlatA4?: boolean;
  subjectCode?: string;
  setCode?: McqSetCode;
  printSideFilter?: BookletPrintSideFilter;
  /** Optional "[পর পৃষ্ঠা দ্রষ্টব্য]" footer notice — strictly disabled (false) by default. */
  showNextPageNote?: boolean;
}

const UNICODE_FONT_OBJ = {
  name: "Hind Siliguri",
  ascii: "Hind Siliguri",
  hAnsi: "Hind Siliguri",
  cs: "Hind Siliguri",
  eastAsia: "Hind Siliguri",
};

const BIJOY_FONT_OBJ = {
  name: "SutonnyMJ",
  ascii: "SutonnyMJ",
  hAnsi: "SutonnyMJ",
  cs: "SutonnyMJ",
  eastAsia: "SutonnyMJ",
};

const ENGLISH_MATH_FONT_OBJ = {
  name: "Times New Roman",
  ascii: "Times New Roman",
  hAnsi: "Times New Roman",
  cs: "Cambria Math",
};

const CAMBRIA_MATH_FONT_OBJ = {
  name: "Cambria Math",
  ascii: "Cambria Math",
  hAnsi: "Cambria Math",
  cs: "Cambria Math",
  eastAsia: "Cambria Math",
};

// Unicode math, Greek, set, geometry, relation, and arrow glyphs that MUST use Cambria Math (never SutonnyMJ)
const MATH_GLYPH_SPLIT_REGEX =
  /([∈∉⊂⊆⊃⊇∪∩∅∀∃∴∵ℝℕℤℚℂα-ωΑ-Ω∞≤≥≠≈≡∝±∓×÷·→←↔⇒⇐⇔⇌°∂∇∑∏∫√∠△⊥∥]+)/g;

const CODE_FONT = "Consolas";

/**
 * Detects English 1st/2nd Paper or pure-English papers so Bijoy (SutonnyMJ) conversion
 * is completely bypassed — preserving apostrophes, quotes, and punctuation in clean Unicode.
 */
function isEnglishPaper(
  questionSet: ViewerQuestionSetMeta,
  questions: ViewerQuestionItem[]
): boolean {
  const subj = `${questionSet.paper_subject ?? ""} ${questionSet.title ?? ""}`;
  if (/ইংরেজি|\benglish\b/i.test(subj)) {
    return true;
  }
  const sampleText = questions
    .slice(0, 6)
    .map(
      (q) =>
        `${q.stimulus_text ?? ""} ${q.prompt_data?.question ?? ""} ${q.prompt_data?.instruction ?? ""}`
    )
    .join(" ");
  return (
    sampleText.trim().length > 20 &&
    !/[\u0980-\u09FF]/.test(sampleText) &&
    /[A-Za-z]{4,}/.test(sampleText)
  );
}

const DIAGRAM_PLACEHOLDER_REGEX = /\[চিত্র যুক্ত করুন[^\]]*\]/;
const INLINE_CODE_REGEX = /(`[^`\n]+`)/g;
const FENCED_CODE_REGEX = /```([a-zA-Z0-9_-]*)\r?\n([\s\S]*?)```/g;

const NO_SPELLCHECK_DOC_STYLES = {
  default: {
    document: {
      run: {
        font: "Times New Roman",
        noProof: true,
      },
    },
  },
};

function pushGlyphSafeRuns(
  runs: TextRun[],
  segment: string,
  size: number,
  opts?: {
    bold?: boolean;
    italics?: boolean;
    color?: string;
    subScript?: boolean;
    superScript?: boolean;
  }
) {
  if (!segment) return;
  const pieces = segment.split(MATH_GLYPH_SPLIT_REGEX);
  for (let i = 0; i < pieces.length; i++) {
    const piece = pieces[i];
    if (!piece) continue;
    const isMathGlyph = i % 2 === 1;
    runs.push(
      new TextRun({
        text: piece,
        font: isMathGlyph ? CAMBRIA_MATH_FONT_OBJ : ENGLISH_MATH_FONT_OBJ,
        size,
        bold: opts?.bold,
        italics: opts?.italics,
        color: opts?.color,
        subScript: opts?.subScript,
        superScript: opts?.superScript,
        noProof: true,
      })
    );
  }
}

const UNICODE_SUBSCRIPT_MAP: Readonly<Record<string, string>> = {
  "₀": "0",
  "₁": "1",
  "₂": "2",
  "₃": "3",
  "₄": "4",
  "₅": "5",
  "₆": "6",
  "₇": "7",
  "₈": "8",
  "₉": "9",
  "₊": "+",
  "₋": "-",
  "₌": "=",
  "₍": "(",
  "₎": ")",
  "ᵢ": "i",
  "ₐ": "a",
  "ₓ": "x",
};

const UNICODE_SUPERSCRIPT_MAP: Readonly<Record<string, string>> = {
  "⁰": "0",
  "¹": "1",
  "²": "2",
  "³": "3",
  "⁴": "4",
  "⁵": "5",
  "⁶": "6",
  "⁷": "7",
  "⁸": "8",
  "⁹": "9",
  "⁺": "+",
  "⁻": "-",
  "⁼": "=",
  "⁽": "(",
  "⁾": ")",
  "ⁿ": "n",
  "ⁱ": "i",
};

/**
 * Splits English/math/formula text containing raw `_` subscripts (`S_N1`, `v_0`, `E°_cell`, `K_sp`),
 * Unicode subscripts/superscripts (`₀-₉`, `⁰-⁹`, `⁺⁻⁼⁽⁾`, `ⁿ`, `ᵢ`, `ₐ`, `ₓ`), `E°cell`,
 * AND raw `^` superscripts (`(1+x)^n`, `x^2`) into native Word `<w:vertAlign w:val="subscript|superscript"/>`
 * TextRuns in Times New Roman / Cambria Math (NEVER SutonnyMJ!), and normalizes ASCII operators outside code.
 */
function makeEnglishFormulaRuns(
  rawText: string,
  opts?: {
    bold?: boolean;
    italics?: boolean;
    size?: number;
    color?: string;
    italicizeRoman?: boolean;
  }
): TextRun[] {
  const size = opts?.size ?? 22;
  const text = rawText
    .replace(/->/g, "→")
    .replace(/=>/g, "⇒")
    .replace(/<=/g, "≤")
    .replace(/>=/g, "≥")
    .replace(/!=/g, "≠")
    .replace(/\bE°cell\b/g, "E°_cell")
    .replace(/\bKsp\b/g, "K_sp")
    .replace(/\bpKa\b/g, "pK_a")
    .replace(/\bKa\b/g, "K_a")
    // Convert ASCII hydrate dot (e.g. `H2C2O4.2H2O` -> `H2C2O4·2H2O`)
    .replace(/([A-Za-z0-9₀-₉])\.(\d+[A-Z])/g, "$1·$2")
    // Convert ASCII negative unit exponents without `^` (e.g. `K-1`, `mol-1`, `L-1`, `s-1`, `dm-3`)
    .replace(/\b(mol|kg|dm|cm|atm|Pa|K|L|s|m)-([1-4])\b/g, "$1^{-$2}")
    // Convert ASCII ion charges without `^` (e.g. `Zn2+`, `Cu2+`, `Mg2+`, `Ni2+`, `Fe3+`, `Ag+`, `SO42-`)
    .replace(
      /\b(Zn|Cu|Mg|Ni|Fe|Ca|Al|Ba|Pb|Hg|Cr|Mn|Ag|Na|K|H|Cl|Br|OH|NO3|SO4)([23]?\+|[23]?-)(?=[\s/,|)]|$)/g,
      "$1^{$2}"
    )
    // Convert ASCII formula digits in hydrates/compounds like H2C2O4·2H2O
    .replace(/([A-Z][a-z]?)([2-9])(?=[A-Z·\s,)/+^-]|$)/g, "$1_{$2}");
  const runs: TextRun[] = [];

  // Match:
  // 1-2:  S_N1 / S_N2
  // 3-4:  X_{sub} (supports nested orbital notation like d_{z^2}, d_{x^2-y^2})
  // 5-6:  X_sub
  // 7:    ^{sup}
  // 8:    ^sup
  // 9:    Unicode subscripts [₀-₉₊₋₌₍₎ᵢₐₓ]+
  // 10:   Unicode superscripts [⁰-⁹⁺⁻⁼⁽⁾ⁿⁱ]+
  // 11:   Standalone Roman numerals (i, ii, iii) when italicizeRoman is enabled
  const scriptRegex =
    /(S)_N([12])\b|([A-Za-z][°]?|\bE°|\bpK)_\{([^}]+)\}|([A-Za-z][°]?|\bE°|\bpK)_([A-Za-z0-9/⁺⁻²³¹⁰+-]+)|\^\{([^}]+)\}|\^([A-Za-z0-9+-]+)|([₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ᵢₐₓ]+)|([⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ]+)|(\b(?:iii|ii|i)\b)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = scriptRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      pushGlyphSafeRuns(runs, text.slice(lastIndex, match.index), size, opts);
    }

    if (match[1] && match[2]) {
      pushGlyphSafeRuns(runs, match[1], size, opts);
      pushGlyphSafeRuns(runs, "N", size, { ...opts, subScript: true });
      pushGlyphSafeRuns(runs, match[2], size, opts);
    } else if (match[3] || match[5]) {
      const base = match[3] ?? match[5] ?? "";
      const rawSub = match[4] ?? match[6] ?? "";
      const sub = rawSub
        .replace(/\^2/g, "²")
        .replace(/\^3/g, "³")
        .replace(/\^1/g, "¹")
        .replace(/\^0/g, "⁰");
      pushGlyphSafeRuns(runs, base, size, opts);
      pushGlyphSafeRuns(runs, sub, size, { ...opts, subScript: true });
    } else if (match[7] || match[8]) {
      const sup = match[7] ?? match[8] ?? "";
      pushGlyphSafeRuns(runs, sup, size, { ...opts, superScript: true });
    } else if (match[9]) {
      const asciiSub = match[9]
        .split("")
        .map((ch) => UNICODE_SUBSCRIPT_MAP[ch] ?? ch)
        .join("");
      pushGlyphSafeRuns(runs, asciiSub, size, { ...opts, subScript: true });
    } else if (match[10]) {
      const asciiSup = match[10]
        .split("")
        .map((ch) => UNICODE_SUPERSCRIPT_MAP[ch] ?? ch)
        .join("");
      pushGlyphSafeRuns(runs, asciiSup, size, { ...opts, superScript: true });
    } else if (match[11]) {
      pushGlyphSafeRuns(runs, match[11], size, {
        ...opts,
        italics: opts?.italicizeRoman ? true : opts?.italics,
      });
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    pushGlyphSafeRuns(runs, text.slice(lastIndex), size, opts);
  }

  return runs;
}

function makeTextRuns(
  rawText: string,
  fontMode: DocxFontMode,
  opts?: {
    bold?: boolean;
    italics?: boolean;
    size?: number;
    color?: string;
    italicizeRoman?: boolean;
  }
): TextRun[] {
  const text = toPlainReadableFormula(rawText)
    .replace(/ব্যুরেট/g, "বুরেট")
    .replace(/->/g, "→");
  const size = opts?.size ?? 22; // 11pt
  const parts = text.split(INLINE_CODE_REGEX);
  const runs: TextRun[] = [];

  for (const part of parts) {
    if (!part) continue;

    // Inline `code` -> strip backticks and render cleanly in Courier New
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      runs.push(
        new TextRun({
          text: part.slice(1, -1),
          font: CODE_FONT,
          size: Math.max(18, size - 2),
          bold: opts?.bold,
          color: opts?.color ?? "0F172A",
          noProof: true,
        })
      );
      continue;
    }

    if (fontMode === "unicode") {
      // Split formula scripts, ASCII unit exponents (K-1, mol-1), ion charges (Zn2+), & math glyphs cleanly even in Unicode mode
      const subTokens = part.split(
        /(S_N[12]\b|(?:[A-Za-z][°]?|pK)_\{[^}]+\}|(?:[A-Za-z][°]?|pK)_[A-Za-z0-9/⁺⁻²³¹⁰+-]+|\b(?:Ksp|pKa|Ka)\b|\b(?:mol|kg|dm|cm|atm|Pa|K|L|s|m)-[1-4]\b|\b(?:Zn|Cu|Mg|Ni|Fe|Ca|Al|Ba|Pb|Hg|Cr|Mn|Ag|Na|K|H|Cl|Br|OH|NO3|SO4)(?:[23]?\+|[23]?-)(?=[\s/,|)]|$)|[A-Z][a-z]?[2-9](?=[A-Z·\s,)/+^-]|$)|\^\{[^}]+\}|\^[A-Za-z0-9+-]+|\b(?:iii|ii|i)\b|[∈∉⊂⊆⊃⊇∪∩∅∀∃∴∵ℝℕℤℚℂα-ωΑ-Ω∞≤≥≠≈≡∝±∓×÷·→←⇒⇐⇔⇌°∂∇∑∏∫√⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻₀₁₂₃₄₅₆₇₈₉]+)/g
      );
      for (let tIdx = 0; tIdx < subTokens.length; tIdx++) {
        const tok = subTokens[tIdx];
        if (!tok) continue;
        if (tIdx % 2 === 1) {
          runs.push(...makeEnglishFormulaRuns(tok, { ...opts, size }));
        } else {
          runs.push(
            new TextRun({
              text: tok,
              font: UNICODE_FONT_OBJ,
              size,
              bold: opts?.bold,
              italics: opts?.italics,
              color: opts?.color,
              noProof: true,
            })
          );
        }
      }
    } else {
      // Bijoy mode: ONLY pure Bijoy-encoded Bengali runs use SutonnyMJ (4-slot) with noProof: true
      // so MS Word NEVER puts red/blue spellcheck squiggly underlines under SutonnyMJ text!
      for (const run of splitForBijoyRuns(part)) {
        if (run.isBijoy) {
          runs.push(
            new TextRun({
              text: run.text,
              font: BIJOY_FONT_OBJ,
              size: size + 2,
              bold: opts?.bold,
              italics: opts?.italics,
              color: opts?.color,
              noProof: true,
            })
          );
        } else {
          runs.push(...makeEnglishFormulaRuns(run.text, { ...opts, size }));
        }
      }
    }
  }

  return runs;
}

/**
 * Builds paragraph children supporting native Word OMML (`<m:oMath><m:f>`) stacked
 * fractions (e.g. `\frac{M}{RT}`, `M/RT`, `RT/M`, `+1/2`, `1/2`, `3/2`, `PV/nT`)
 * alongside Bijoy/Unicode/formula TextRuns.
 */
function makeMathAwareParagraphChildren(
  rawText: string,
  fontMode: DocxFontMode,
  opts?: {
    bold?: boolean;
    italics?: boolean;
    size?: number;
    color?: string;
    italicizeRoman?: boolean;
  }
): Array<TextRun | DocxMath> {
  if (!rawText) return [];
  const children: Array<TextRun | DocxMath> = [];

  // Match explicit LaTeX \frac{a}{b} (with optional surrounding $...$) OR common board stacked fractions
  const fracRegex =
    /\$?\s*\\frac\{([^{}]+)\}\{([^{}]+)\}\s*\$?|(?<![A-Za-z0-9:/])(M|RT|PV|nRT|d|P|V|n|1|3|2|5)\/(RT|M|nT|dx|dt|V|P|2|3|4|6)(?![A-Za-z0-9/])/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fracRegex.exec(rawText)) !== null) {
    if (match.index > lastIndex) {
      children.push(
        ...makeTextRuns(rawText.slice(lastIndex, match.index), fontMode, opts)
      );
    }

    const rawNum = (match[1] ?? match[3] ?? "").trim();
    const rawDen = (match[2] ?? match[4] ?? "").trim();
    const cleanNum = toPlainReadableFormula(rawNum);
    const cleanDen = toPlainReadableFormula(rawDen);

    children.push(
      new DocxMath({
        children: [
          new MathFraction({
            numerator: [new MathRun(cleanNum)],
            denominator: [new MathRun(cleanDen)],
          }),
        ],
      })
    );

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < rawText.length) {
    children.push(...makeTextRuns(rawText.slice(lastIndex), fontMode, opts));
  }

  return children;
}

function makeRichNodes(
  rawText: string,
  fontMode: DocxFontMode,
  opts?: {
    bold?: boolean;
    size?: number;
    color?: string;
    spacingAfter?: number;
  }
): Array<Paragraph | Table> {
  const cleanText = sanitizeText(rawText);
  const nodes: Array<Paragraph | Table> = [];

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  FENCED_CODE_REGEX.lastIndex = 0;

  while ((match = FENCED_CODE_REGEX.exec(cleanText)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(
        ...makeRichParagraphs(
          cleanText.slice(lastIndex, match.index),
          fontMode,
          opts
        )
      );
    }
    nodes.push(
      makeCodeBlockTable(
        (match[1] || "code").trim(),
        match[2].replace(/\r?\n$/, "")
      )
    );
    nodes.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < cleanText.length) {
    nodes.push(
      ...makeRichParagraphs(cleanText.slice(lastIndex), fontMode, opts)
    );
  }

  return nodes;
}

function makeRichParagraphs(
  text: string,
  fontMode: DocxFontMode,
  opts?: {
    bold?: boolean;
    size?: number;
    color?: string;
    spacingAfter?: number;
  }
): Paragraph[] {
  const lines = text.split(/\r?\n/);
  return lines.map((line) => {
    const trimmed = line.trim();
    if (DIAGRAM_PLACEHOLDER_REGEX.test(trimmed)) {
      return new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 100, after: 120 },
        border: {
          top: { style: BorderStyle.DASHED, size: 6, color: "64748B" },
          bottom: { style: BorderStyle.DASHED, size: 6, color: "64748B" },
          left: { style: BorderStyle.DASHED, size: 6, color: "64748B" },
          right: { style: BorderStyle.DASHED, size: 6, color: "64748B" },
        },
        shading: { type: ShadingType.CLEAR, fill: "F8FAFC" },
        children: makeTextRuns(trimmed, fontMode, {
          italics: true,
          size: 20,
          color: "475569",
        }),
      });
    }

    return new Paragraph({
      spacing: { after: opts?.spacingAfter ?? 60 },
      children: makeMathAwareParagraphChildren(line, fontMode, {
        bold: opts?.bold,
        size: opts?.size,
        color: opts?.color,
      }),
    });
  });
}

function makeCodeBlockTable(lang: string, code: string): Table {
  const codeLines = code.replaceAll("\r\n", "\n").split("\n");

  const headerParagraph = new Paragraph({
    spacing: { before: 40, after: 60 },
    children: [
      new TextRun({
        text: `${lang.toUpperCase()} CODE`,
        font: CODE_FONT,
        bold: true,
        size: 18,
        color: "047857",
        noProof: true,
      }),
    ],
  });

  const codeParagraphs = codeLines.map(
    (line) =>
      new Paragraph({
        spacing: { before: 0, after: 20, line: 240 },
        children: [
          new TextRun({
            text: line.length > 0 ? line : " ",
            font: CODE_FONT,
            size: 19,
            color: "0F172A",
            noProof: true,
          }),
        ],
      })
  );

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
              bottom: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
              left: { style: BorderStyle.SINGLE, size: 12, color: "0F766E" },
              right: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
            },
            margins: {
              top: 80,
              bottom: 80,
              left: 140,
              right: 120,
            },
            children: [headerParagraph, ...codeParagraphs],
          }),
        ],
      }),
    ],
  });
}

function makeStimulusBox(text: string, fontMode: DocxFontMode): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: "F8FAFC" },
            borders: {
              top: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
              bottom: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
              left: { style: BorderStyle.SINGLE, size: 8, color: "475569" },
              right: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
            },
            margins: {
              top: 80,
              bottom: 80,
              left: 130,
              right: 130,
            },
            children: makeRichNodes(text, fontMode, {
              size: 21,
              spacingAfter: 40,
            }),
          }),
        ],
      }),
    ],
  });
}

function makeMcqOptionsNodes(
  options: Array<{ key: "ক" | "খ" | "গ" | "ঘ"; text: string }>,
  fontMode: DocxFontMode
): Array<Paragraph | Table> {
  const allShort =
    options.length === 4 && options.every((opt) => opt.text.trim().length <= 36);

  if (allShort) {
    const noBorder = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
    const borders = {
      top: noBorder,
      bottom: noBorder,
      left: noBorder,
      right: noBorder,
    };

    return [
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [options[0], options[1]].map(
              (opt) =>
                new TableCell({
                  width: { size: 50, type: WidthType.PERCENTAGE },
                  borders,
                  margins: { top: 30, bottom: 30, left: 60, right: 60 },
                  children: [
                    new Paragraph({
                      children: makeTextRuns(
                        `(${opt.key}) ${opt.text}`,
                        fontMode,
                        { size: 21 }
                      ),
                    }),
                  ],
                })
            ),
          }),
          new TableRow({
            children: [options[2], options[3]].map(
              (opt) =>
                new TableCell({
                  width: { size: 50, type: WidthType.PERCENTAGE },
                  borders,
                  margins: { top: 30, bottom: 30, left: 60, right: 60 },
                  children: [
                    new Paragraph({
                      children: makeTextRuns(
                        `(${opt.key}) ${opt.text}`,
                        fontMode,
                        { size: 21 }
                      ),
                    }),
                  ],
                })
            ),
          }),
        ],
      }),
    ];
  }

  return options.map(
    (opt) =>
      new Paragraph({
        indent: { left: 240 },
        spacing: { after: 40 },
        children: makeTextRuns(`(${opt.key}) ${opt.text}`, fontMode, {
          size: 21,
        }),
      })
  );
}

function formatDiagramTextFallback(diagram: QuestionDiagram): string {
  switch (diagram.type) {
    case "galvanic_cell":
      return `গ্যালভানিক কোষ: অ্যানোড ${diagram.anode_metal} (${diagram.anode_solution} ${diagram.anode_molarity ?? ""}), ক্যাথোড ${diagram.cathode_metal} (${diagram.cathode_solution} ${diagram.cathode_molarity ?? ""}), লবণ সেতু: ${diagram.salt_bridge ?? "KCl"}`;
    case "electrolysis_cell":
      return `তড়িৎ বিশ্লেষণ কোষ: অ্যানোড ${diagram.anode_label}, ক্যাথোড ${diagram.cathode_label}, তড়িৎ বিশ্লেষ্য: ${diagram.electrolyte}`;
    case "titration_setup":
      return `টাইট্রেশন: বুরেট ${diagram.burette_solution} (${diagram.burette_molarity ?? ""} ${diagram.burette_volume ?? ""}), ফ্লাস্ক ${diagram.flask_solution} (${diagram.flask_molarity ?? ""} ${diagram.flask_volume ?? ""})`;
    case "gas_container":
      return diagram.containers
        .map(
          (c) =>
            `পাত্র ${c.id}: ${c.gas_name} (${[c.pressure, c.volume, c.temperature, c.amount].filter(Boolean).join(", ")})`
        )
        .join(" | ");
    case "logic_circuit":
      return `লজিক সার্কিট: ইনপুট (${diagram.inputs.join(", ")}), আউটপুট ${diagram.output_label ?? "Y"}${diagram.expression ? ` = ${diagram.expression}` : ""}`;
    default:
      return diagram.title ?? "";
  }
}

async function buildDocxDiagramNodes(
  rawDiagram: unknown,
  domSvgId: string,
  fontMode: DocxFontMode,
  columns: ExportColumnLayout,
  context?: {
    stimulusText?: string | null;
    subQuestionsText?: string | null;
    compactBooklet?: boolean;
  }
): Promise<Array<Paragraph | Table>> {
  const parsed = parseDiagramSafe(rawDiagram);
  if (!parsed) return [];
  const diagram = sanitizeDiagramForAntiLeak(
    parsed,
    context?.stimulusText,
    context?.subQuestionsText
  );

  const nodes: Array<Paragraph | Table> = [];
  const compact = Boolean(context?.compactBooklet);
  const maxImgWidth = compact ? 230 : columns === 2 ? 250 : 440;

  if (diagram.title) {
    nodes.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: compact ? 30 : 80, after: compact ? 20 : 40 },
        children: makeTextRuns(diagram.title, fontMode, {
          bold: true,
          size: compact ? 17 : 20,
          color: "334155",
        }),
      })
    );
  }

  // 1. Chemical Reaction (kept in Times New Roman, NEVER converted to Bijoy!)
  if (diagram.type === "chemical_reaction") {
    for (const eq of diagram.equations) {
      const cleanEq = eq.ce.replace(/^\\ce\{|\}$/g, "").trim();
      const conds = [eq.condition_above, eq.condition_below]
        .filter(Boolean)
        .join(" / ");
      const fullLine = `${cleanEq}${conds ? `  [${conds}]` : ""}${eq.delta_h ? `   (${eq.delta_h.replaceAll("$", "")})` : ""}`;

      nodes.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 40, after: 60 },
          shading: { type: ShadingType.CLEAR, fill: "F8FAFC" },
          children: makeTextRuns(fullLine, fontMode, {
            bold: true,
            size: 22,
            color: "0F172A",
          }),
        })
      );
      if (eq.note) {
        nodes.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 60 },
            children: makeTextRuns(eq.note, fontMode, {
              size: 19,
              color: "475569",
            }),
          })
        );
      }
    }
    return nodes;
  }

  // 2. Organic Reaction: render each full step as ONE 2x composite PNG.
  // In compact booklet mode, place 2 compact (<=2 structures each) reactions side-by-side;
  // if ANY step has >=3 structures (e.g. ortho + para multi-isomer products), stack vertically
  // at full panel width with a compact height cap so structures & labels stay crisp and readable!
  if (diagram.type === "organic_reaction") {
    const bnDigits = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];
    const stepStructCounts = diagram.steps.map((s) => {
      const exp = expandMultiIsomerProducts(
        s.products,
        s.reactants,
        s.arrow_top,
        s.arrow_bottom
      );
      return s.reactants.length + exp.length;
    });
    const canSideBySide =
      compact &&
      diagram.steps.length === 2 &&
      stepStructCounts.every((c) => c <= 2);

    const stepPngs: Array<{
      png: NonNullable<Awaited<ReturnType<typeof renderOrganicReactionStepToPng>>>;
      note?: string;
    }> = [];

    for (let sIdx = 0; sIdx < diagram.steps.length; sIdx++) {
      const step = diagram.steps[sIdx];
      const stepLabel =
        diagram.steps.length > 1
          ? `বিক্রিয়া ${String(sIdx + 1).replace(/[0-9]/g, (d) => bnDigits[Number(d)] ?? d)}:`
          : undefined;
      const perStepMaxW = canSideBySide ? 175 : maxImgWidth;

      const compositePng = await renderOrganicReactionStepToPng(
        step,
        stepLabel,
        perStepMaxW,
        context
      );

      if (compositePng) {
        const maxH = compact
          ? diagram.steps.length >= 2 && !canSideBySide
            ? 64
            : 74
          : 150;
        const hRatio = compositePng.height > maxH ? maxH / compositePng.height : 1;
        stepPngs.push({
          png: {
            data: compositePng.data,
            width: Math.max(60, Math.round(compositePng.width * hRatio)),
            height: Math.max(36, Math.round(compositePng.height * hRatio)),
          },
          note: step.note,
        });
      }
    }

    if (canSideBySide && stepPngs.length === 2) {
      const noBorder = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
      nodes.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: {
            top: noBorder,
            bottom: noBorder,
            left: noBorder,
            right: noBorder,
            insideHorizontal: noBorder,
            insideVertical: noBorder,
          },
          rows: [
            new TableRow({
              children: stepPngs.map(
                (entry) =>
                  new TableCell({
                    width: { size: 50, type: WidthType.PERCENTAGE },
                    margins: { top: 10, bottom: 10, left: 20, right: 20 },
                    children: [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        spacing: { before: 10, after: 15 },
                        children: [
                          new ImageRun({
                            type: "png",
                            data: entry.png.data,
                            transformation: {
                              width: entry.png.width,
                              height: entry.png.height,
                            },
                          }),
                        ],
                      }),
                    ],
                  })
              ),
            }),
          ],
        })
      );
      return nodes;
    }

    if (stepPngs.length > 0) {
      for (const entry of stepPngs) {
        nodes.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: compact ? 20 : 60, after: compact ? 20 : 60 },
            children: [
              new ImageRun({
                type: "png",
                data: entry.png.data,
                transformation: {
                  width: entry.png.width,
                  height: entry.png.height,
                },
              }),
            ],
          })
        );
        if (entry.note) {
          nodes.push(
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 30 },
              children: makeTextRuns(entry.note, fontMode, {
                size: compact ? 16 : 19,
                color: "475569",
              }),
            })
          );
        }
      }
      return nodes;
    }

    // Legacy fallback if PNG unavailable
    for (let sIdx = 0; sIdx < diagram.steps.length; sIdx++) {
      const step = diagram.steps[sIdx];
      const stepRuns: Array<TextRun | ImageRun> = [];
      for (let i = 0; i < step.reactants.length; i++) {
        const mol = step.reactants[i];
        if (i > 0) {
          stepRuns.push(...makeEnglishFormulaRuns("  +  ", { bold: true, size: 22 }));
        }
        const png = await smilesToPng(mol.smiles, 120, 85);
        if (png) {
          stepRuns.push(
            new ImageRun({
              type: "png",
              data: png.data,
              transformation: { width: 100, height: 70 },
            })
          );
        } else {
          stepRuns.push(
            ...makeEnglishFormulaRuns(mol.formula || mol.smiles, { bold: true, size: 21 })
          );
        }
      }
      const arrowSym = step.arrow_type === "reversible" ? " ⇌ " : " → ";
      const condText = [step.arrow_top, step.arrow_bottom].filter(Boolean).join(", ");
      stepRuns.push(
        ...makeTextRuns(
          condText ? `  —[${condText}]${arrowSym} ` : `  ${arrowSym}  `,
          fontMode,
          { bold: true, size: 20 }
        )
      );
      for (let i = 0; i < step.products.length; i++) {
        const mol = step.products[i];
        if (i > 0) {
          stepRuns.push(...makeEnglishFormulaRuns("  +  ", { bold: true, size: 22 }));
        }
        stepRuns.push(
          ...makeEnglishFormulaRuns(mol.formula || mol.smiles, { bold: true, size: 21 })
        );
      }
      nodes.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 40, after: 40 },
          children: stepRuns,
        })
      );
    }
    return nodes;
  }

  // 3. Data Table / Truth Table / Match Table -> native Word Table
  if (
    diagram.type === "data_table" ||
    diagram.type === "truth_table" ||
    diagram.type === "match_table"
  ) {
    const border = { style: BorderStyle.SINGLE, size: 4, color: "64748B" };
    const cellBorders = { top: border, bottom: border, left: border, right: border };

    const headerRow = new TableRow({
      children: diagram.headers.map(
        (h) =>
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
            borders: cellBorders,
            margins: { top: 50, bottom: 50, left: 80, right: 80 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: makeTextRuns(formatChemAndSubscripts(h), fontMode, {
                  bold: true,
                  size: 20,
                }),
              }),
            ],
          })
      ),
    });

    const dataRows = diagram.rows.map(
      (row) =>
        new TableRow({
          children: row.map(
            (cell) =>
              new TableCell({
                borders: cellBorders,
                margins: { top: 40, bottom: 40, left: 80, right: 80 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: makeTextRuns(
                      formatChemAndSubscripts(cell),
                      fontMode,
                      { size: 20 }
                    ),
                  }),
                ],
              })
          ),
        })
    );

    nodes.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [headerRow, ...dataRows],
      })
    );
    nodes.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
    return nodes;
  }

  // 3b. Punnett Square -> real bordered Word Table
  if (diagram.type === "punnett_square") {
    const border = { style: BorderStyle.SINGLE, size: 4, color: "334155" };
    const cellBorders = { top: border, bottom: border, left: border, right: border };
    const cornerLabel = [diagram.parent1_label, diagram.parent2_label]
      .filter(Boolean)
      .join(" × ") || "গ্যামেট";

    const headerRow = new TableRow({
      children: [cornerLabel, ...diagram.parent1_gametes].map(
        (h) =>
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: "ECFDF5" },
            borders: cellBorders,
            margins: { top: 45, bottom: 45, left: 70, right: 70 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: makeTextRuns(h, fontMode, { bold: true, size: 20 }),
              }),
            ],
          })
      ),
    });

    const dataRows = diagram.parent2_gametes.map((g, rIdx) => {
      const rowCells = diagram.cells[rIdx] ?? [];
      return new TableRow({
        children: [
          new TableCell({
            shading: { type: ShadingType.CLEAR, fill: "ECFDF5" },
            borders: cellBorders,
            margins: { top: 40, bottom: 40, left: 70, right: 70 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: makeTextRuns(g, fontMode, { bold: true, size: 20 }),
              }),
            ],
          }),
          ...diagram.parent1_gametes.map(
            (_col, cIdx) =>
              new TableCell({
                borders: cellBorders,
                margins: { top: 40, bottom: 40, left: 70, right: 70 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    children: makeTextRuns(rowCells[cIdx] ?? "", fontMode, {
                      size: 20,
                    }),
                  }),
                ],
              })
          ),
        ],
      });
    });

    nodes.push(
      new Table({
        width: { size: 75, type: WidthType.PERCENTAGE },
        alignment: AlignmentType.CENTER,
        rows: [headerRow, ...dataRows],
      })
    );
    nodes.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
    return nodes;
  }

  // 3c. Math Matrix / Determinant -> clean bracketed Word Table (no raw `|` pipes!)
  if (diagram.type === "math_matrix") {
    const bracketBorder = { style: BorderStyle.SINGLE, size: 10, color: "0F172A" };
    const noBorder = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
    const colCount = Math.max(1, ...diagram.rows.map((r) => r.length));

    if (diagram.name) {
      nodes.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 40, after: 30 },
          children: makeTextRuns(`${diagram.name} =`, fontMode, {
            bold: true,
            size: 21,
          }),
        })
      );
    }

    const matrixRows = diagram.rows.map(
      (row) =>
        new TableRow({
          children: Array.from({ length: colCount }, (_, cIdx) => {
            const isLeft = cIdx === 0;
            const isRight = cIdx === colCount - 1;
            return new TableCell({
              borders: {
                top: noBorder,
                bottom: noBorder,
                left: isLeft ? bracketBorder : noBorder,
                right: isRight ? bracketBorder : noBorder,
              },
              margins: { top: 30, bottom: 30, left: 80, right: 80 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: makeTextRuns(row[cIdx] ?? "", fontMode, {
                    size: 20,
                  }),
                }),
              ],
            });
          }),
        })
    );

    nodes.push(
      new Table({
        width: { size: 45, type: WidthType.PERCENTAGE },
        alignment: AlignmentType.CENTER,
        rows: matrixRows,
      })
    );
    nodes.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
    return nodes;
  }

  // 4. SVG Apparatus, Circuits, Graphs, Flowcharts & Schematics -> DOM-independent 2x high-DPI PNG
  const png =
    (await renderApparatusDiagramToPng(diagram, maxImgWidth)) ??
    (await domSvgIdToPng(domSvgId, maxImgWidth));
  if (png) {
    // Dynamic overflow guard: compact cap in Option 3 booklet so 2 CQs + diagrams fit 1 half-page
    const maxImgHeight = compact ? 86 : columns === 2 ? 135 : 210;
    const hRatio = png.height > maxImgHeight ? maxImgHeight / png.height : 1;
    const finalW = Math.max(60, Math.round(png.width * hRatio));
    const finalH = Math.max(40, Math.round(png.height * hRatio));
    nodes.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: compact ? 20 : 40, after: compact ? 25 : 60 },
        children: [
          new ImageRun({
            type: "png",
            data: png.data,
            transformation: { width: finalW, height: finalH },
          }),
        ],
      })
    );
  } else {
    nodes.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 60, after: 80 },
        shading: { type: ShadingType.CLEAR, fill: "F8FAFC" },
        children: makeTextRuns(formatDiagramTextFallback(diagram), fontMode, {
          italics: true,
          size: 20,
          color: "334155",
        }),
      })
    );
  }

  return nodes;
}

function sanitizeFileName(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[<>:"/\\|?*]+/g, "")
    .replace(/\s+/g, "-")
    .slice(0, 60);
  return cleaned || "hsc-question-paper";
}

export async function buildQuestionSetDocx(
  questionSet: ViewerQuestionSetMeta,
  questions: ViewerQuestionItem[],
  options: DocxExportOptions
): Promise<Document> {
  const fontMode: DocxFontMode = isEnglishPaper(questionSet, questions)
    ? "unicode"
    : options.fontMode;
  const { copyMode, columns } = options;
  const isTeacher = copyMode === "teacher";
  const showDifficulty = options.showDifficultyBadges ?? isTeacher;

  const children: Array<Paragraph | Table> = [];

  // Header block
  if (questionSet.institute_name) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 40 },
        children: makeTextRuns(questionSet.institute_name, fontMode, {
          bold: true,
          size: 26,
          color: "065F46",
        }),
      })
    );
  }

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40 },
      children: makeTextRuns(questionSet.title || "HSC প্রশ্নপত্র", fontMode, {
        bold: true,
        size: 30,
      }),
    })
  );

  const subHeader = [questionSet.paper_subject, questionSet.chapter_topic]
    .filter(Boolean)
    .join(" — ");
  if (subHeader) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 60 },
        children: makeTextRuns(subHeader, fontMode, {
          size: 22,
          color: "334155",
        }),
      })
    );
  }

  const metaParts: string[] = [];
  if (questionSet.duration_minutes) {
    metaParts.push(`সময়: ${questionSet.duration_minutes} মিনিট`);
  }
  if (questionSet.total_marks) {
    metaParts.push(`পূর্ণমান: ${questionSet.total_marks}`);
  }
  if (isTeacher) {
    metaParts.push("শিক্ষক কপি (উত্তরপত্রসহ)");
  }

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 180 },
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 8, color: "0F172A" },
      },
      children: makeTextRuns(metaParts.join("   |   "), fontMode, {
        bold: true,
        size: 20,
      }),
    })
  );

  // Group Higher Math CQs under ক-বিভাগ and খ-বিভাগ
  const paperPattern = getHscPaperPattern(questionSet.paper_subject);
  const higherMathMode = isHigherMathPaper(questionSet.paper_subject);
  const cqList = questions.filter((q) => q.question_type === "CQ");
  const useHigherMathSections =
    higherMathMode &&
    cqList.length > 0 &&
    cqList.some(
      (q) =>
        q.prompt_data?.section === "ক-বিভাগ" ||
        q.prompt_data?.section === "খ-বিভাগ"
    );

  const exportEntries: Array<{
    q: ViewerQuestionItem;
    sectionBanner?: { title: string; subtitle?: string; instruction?: string };
  }> = [];

  if (useHigherMathSections) {
    questions
      .filter((q) => q.question_type !== "CQ")
      .forEach((q) => exportEntries.push({ q }));

    cqList
      .filter((q) => q.prompt_data?.section !== "খ-বিভাগ")
      .forEach((q, i) =>
        exportEntries.push({
          q,
          sectionBanner:
            i === 0
              ? {
                  title: "ক-বিভাগ",
                  subtitle: paperPattern.higher_math_sections?.ka,
                  instruction: paperPattern.higher_math_sections?.instruction,
                }
              : undefined,
        })
      );

    cqList
      .filter((q) => q.prompt_data?.section === "খ-বিভাগ")
      .forEach((q, i) =>
        exportEntries.push({
          q,
          sectionBanner:
            i === 0
              ? {
                  title: "খ-বিভাগ",
                  subtitle: paperPattern.higher_math_sections?.kha,
                }
              : undefined,
        })
      );
  } else {
    questions.forEach((q) => exportEntries.push({ q }));
  }

  // Questions (async loop to allow client-side SVG/SMILES -> 2x PNG ImageRun conversion)
  for (let idx = 0; idx < exportEntries.length; idx++) {
    const { q, sectionBanner } = exportEntries[idx];
    if (sectionBanner) {
      children.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 200, after: 40 },
          keepNext: true,
          border: {
            top: { style: BorderStyle.SINGLE, size: 6, color: "334155" },
            bottom: { style: BorderStyle.SINGLE, size: 6, color: "334155" },
          },
          shading: { type: ShadingType.CLEAR, fill: "F1F5F9" },
          children: makeTextRuns(
            `${sectionBanner.title}${sectionBanner.subtitle ? ` — ${sectionBanner.subtitle}` : ""}`,
            fontMode,
            { bold: true, size: 23, color: "0F172A" }
          ),
        })
      );
      if (sectionBanner.instruction) {
        children.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 100 },
            keepNext: true,
            children: makeTextRuns(`(${sectionBanner.instruction})`, fontMode, {
              italics: true,
              size: 19,
              color: "334155",
            }),
          })
        );
      }
    }

    const sharedGroupId =
      typeof q.stimulus_meta?.shared_group_id === "string"
        ? q.stimulus_meta.shared_group_id
        : null;
    const prevSharedGroupId =
      idx > 0 &&
      typeof exportEntries[idx - 1]?.q.stimulus_meta?.shared_group_id === "string"
        ? (exportEntries[idx - 1].q.stimulus_meta!.shared_group_id as string)
        : null;
    const isSharedGroupStart =
      Boolean(sharedGroupId) && sharedGroupId !== prevSharedGroupId;
    const isSharedGroupContinuation =
      Boolean(sharedGroupId) && sharedGroupId === prevSharedGroupId;
    const sharedGroupLabel =
      typeof q.stimulus_meta?.group_label === "string" &&
      q.stimulus_meta.group_label.trim().length > 0
        ? q.stimulus_meta.group_label.trim()
        : `নিচের উদ্দীপকের আলোকে ${idx + 1} ও ${idx + 2} নং প্রশ্নের উত্তর দাও:`;

    if (isSharedGroupStart && q.stimulus_text && q.stimulus_text.trim().length > 0) {
      children.push(
        new Paragraph({
          spacing: { before: 160, after: 40 },
          keepNext: true,
          children: makeTextRuns(sharedGroupLabel, fontMode, {
            bold: true,
            size: 21,
            color: "065F46",
          }),
        })
      );
      children.push(makeStimulusBox(sanitizeText(q.stimulus_text), fontMode));
      children.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
    }

    const difficultyTag = showDifficulty
      ? ` [${DIFFICULTY_TIER_LABELS_BN[q.difficulty_tier] ?? q.difficulty_tier}]`
      : "";

    children.push(
      new Paragraph({
        spacing: { before: 160, after: 60 },
        keepNext: true,
        children: makeTextRuns(
          `প্রশ্ন ${idx + 1} (${q.question_type})${difficultyTag}`,
          fontMode,
          { bold: true, size: 22, color: "0F172A" }
        ),
      })
    );

    const uniqueCodeBlocks: Array<{ lang: string; code: string }> = [];
    const seenCodes = new Set<string>();
    const addCode = (lang: string, code: string) => {
      const clean = sanitizeText(code);
      const norm = normalizeCodeForCompare(clean);
      if (!norm || seenCodes.has(norm)) return;
      seenCodes.add(norm);
      uniqueCodeBlocks.push({ lang, code: clean });
    };

    if (Array.isArray(q.prompt_data?.code_blocks)) {
      for (const block of q.prompt_data.code_blocks) {
        if (block?.code) addCode(block.lang || "code", block.code);
      }
    }
    if (typeof q.stimulus_meta?.code === "string") {
      addCode(
        typeof q.stimulus_meta.programming_lang === "string"
          ? q.stimulus_meta.programming_lang
          : "code",
        q.stimulus_meta.code
      );
    }

    const rawDedupedStimulus = q.stimulus_text
      ? stripDuplicateFencedCode(
          sanitizeText(q.stimulus_text),
          uniqueCodeBlocks.map((b) => b.code)
        )
      : "";

    const parsedStimulusDiagram = parseDiagramSafe(q.stimulus_meta?.diagram);
    const hasStimulusDiagram = Boolean(parsedStimulusDiagram);
    let dedupedStimulus = hasStimulusDiagram
      ? rawDedupedStimulus
          .replace(/\[চিত্র যুক্ত করুন[^\]]*\]/g, "")
          .replace(/\n{3,}/g, "\n\n")
          .trim()
      : rawDedupedStimulus;
    if (
      parsedStimulusDiagram &&
      (parsedStimulusDiagram.type === "data_table" ||
        parsedStimulusDiagram.type === "truth_table")
    ) {
      dedupedStimulus = stripMarkdownTables(dedupedStimulus);
    }

    if (dedupedStimulus.length > 0 && !isSharedGroupStart && !isSharedGroupContinuation) {
      children.push(makeStimulusBox(dedupedStimulus, fontMode));
      children.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
    }

    if (hasStimulusDiagram) {
      const diagramNodes = await buildDocxDiagramNodes(
        q.stimulus_meta?.diagram,
        `diagram-svg-q-${q.id}-stim`,
        fontMode,
        columns
      );
      children.push(...diagramNodes);
    }

    for (const block of uniqueCodeBlocks) {
      children.push(makeCodeBlockTable(block.lang, block.code));
      children.push(new Paragraph({ spacing: { after: 60 }, children: [] }));
    }

    if (q.question_type === "MCQ") {
      if (q.prompt_data?.question) {
        children.push(
          ...makeRichParagraphs(q.prompt_data.question, fontMode, {
            size: 22,
            spacingAfter: 60,
          })
        );
      }
      if (Array.isArray(q.prompt_data?.options)) {
        children.push(...makeMcqOptionsNodes(q.prompt_data.options, fontMode));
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
        children.push(
          new Paragraph({
            indent: { left: 180 },
            spacing: { after: 50 },
            children: makeTextRuns(
              `${sub.label}) ${sub.text}  [${sub.marks}]`,
              fontMode,
              { size: 21 }
            ),
          })
        );
      }
    } else if (q.question_type === "GRAMMAR") {
      if (q.prompt_data?.instruction) {
        children.push(
          ...makeRichParagraphs(q.prompt_data.instruction, fontMode, {
            bold: true,
            size: 21,
          })
        );
      }
      if (Array.isArray(q.prompt_data?.items)) {
        for (const item of q.prompt_data.items) {
          children.push(
            new Paragraph({
              indent: { left: 180 },
              spacing: { after: 40 },
              children: makeTextRuns(`${item.number}. ${item.text}`, fontMode, {
                size: 21,
              }),
            })
          );
        }
      }
    }

    // Teacher copy answers & verification notes
    if (isTeacher) {
      children.push(
        new Paragraph({
          spacing: { before: 80, after: 40 },
          children: makeTextRuns("উত্তর ও ব্যাখ্যা:", fontMode, {
            bold: true,
            size: 20,
            color: "047857",
          }),
        })
      );

      if (q.question_type === "MCQ") {
        if (q.answer_data?.correct_key) {
          children.push(
            new Paragraph({
              indent: { left: 180 },
              spacing: { after: 30 },
              children: makeTextRuns(
                `সঠিক উত্তর: (${q.answer_data.correct_key})`,
                fontMode,
                { bold: true, size: 20, color: "065F46" }
              ),
            })
          );
        }
        if (q.answer_data?.explanation) {
          children.push(
            ...makeRichNodes(q.answer_data.explanation, fontMode, {
              size: 20,
              color: "1E293B",
            })
          );
        }
      } else if (
        q.question_type === "CQ" &&
        Array.isArray(q.answer_data?.answers)
      ) {
        for (const ans of q.answer_data.answers) {
          children.push(
            ...makeRichNodes(`${ans.label}) ${ans.text}`, fontMode, {
              size: 20,
              color: "1E293B",
            })
          );
        }
      } else if (
        q.question_type === "GRAMMAR" &&
        Array.isArray(q.answer_data?.solutions)
      ) {
        for (const sol of q.answer_data.solutions) {
          children.push(
            new Paragraph({
              indent: { left: 180 },
              spacing: { after: 40 },
              children: makeTextRuns(
                `${sol.number}. ${sol.answer}${sol.explanation ? ` (${sol.explanation})` : ""}`,
                fontMode,
                { size: 20, color: "1E293B" }
              ),
            })
          );
        }
      }

      const rawAnswerDiagram = (
        q.answer_data as Record<string, unknown> | undefined
      )?.diagram;
      if (parseDiagramSafe(rawAnswerDiagram)) {
        const ansDiagramNodes = await buildDocxDiagramNodes(
          rawAnswerDiagram,
          `diagram-svg-q-${q.id}-ans`,
          fontMode,
          columns
        );
        children.push(...ansDiagramNodes);
      }

      if (q.verification_notes) {
        children.push(
          new Paragraph({
            spacing: { after: 60 },
            children: makeTextRuns(
              `যাচাই নোট: ${q.verification_notes}`,
              fontMode,
              { italics: true, size: 18, color: "64748B" }
            ),
          })
        );
      }
    }
  }

  const marginTwip = convertInchesToTwip(0.55);

  return new Document({
    styles: NO_SPELLCHECK_DOC_STYLES,
    sections: [
      {
        properties: {
          page: {
            size: {
              width: 11906, // A4 width in twips
              height: 16838, // A4 height in twips
            },
            margin: {
              top: marginTwip,
              bottom: marginTwip,
              left: marginTwip,
              right: marginTwip,
            },
          },
          column:
            columns === 2
              ? {
                  count: 2,
                  space: 420,
                  separate: true,
                }
              : undefined,
        },
        children,
      },
    ],
  });
}

async function buildBookletBlockDocxNodes(
  block: BookletBlock,
  questionSet: ViewerQuestionSetMeta,
  fontMode: DocxFontMode,
  isTeacher: boolean,
  preset: BookletPresetConfig,
  density: BookletDensity = "compact"
): Promise<Array<Paragraph | Table>> {
  const nodes: Array<Paragraph | Table> = [];
  const densityCfg = BOOKLET_DENSITIES[density];
  const baseSize =
    preset.id === "a4_fold"
      ? densityCfg.docxFontSizeHalfPt
      : densityCfg.docxFontSizeHalfPt + 2;
  const lineTwip = densityCfg.docxLineTwip;
  const diagramCols: ExportColumnLayout = 2;

  if (block.kind === "header") {
    const noBorder = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
    const thinBlack = { style: BorderStyle.SINGLE, size: 6, color: "000000" };
    const boxBorders = {
      top: thinBlack,
      bottom: thinBlack,
      left: thinBlack,
      right: thinBlack,
    };
    const noBorders = {
      top: noBorder,
      bottom: noBorder,
      left: noBorder,
      right: noBorder,
      insideHorizontal: noBorder,
      insideVertical: noBorder,
    };

    // 1. Top 3-col borderless board header row: [Institute Box] | [Title] | [Year/Serial]
    const instShort = questionSet.institute_name?.trim() || "";
    const yearMatch = (questionSet.title ?? "").match(/20\d{2}|২০\d{2}/);
    const yearLabel = yearMatch ? toBanglaDigits(yearMatch[0]) : "";
    if (instShort || yearLabel) {
      nodes.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: noBorders,
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 36, type: WidthType.PERCENTAGE },
                  borders: instShort ? boxBorders : noBorders,
                  margins: { top: 20, bottom: 20, left: 45, right: 45 },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.CENTER,
                      spacing: { before: 0, after: 0 },
                      children: makeTextRuns(instShort, fontMode, {
                        bold: true,
                        size: baseSize - 2,
                        color: "000000",
                      }),
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: 42, type: WidthType.PERCENTAGE },
                  borders: noBorders,
                  children: [new Paragraph({ children: [] })],
                }),
                new TableCell({
                  width: { size: 22, type: WidthType.PERCENTAGE },
                  borders: noBorders,
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.RIGHT,
                      spacing: { before: 0, after: 0 },
                      children: makeTextRuns(yearLabel, fontMode, {
                        bold: true,
                        size: baseSize - 1,
                        color: "000000",
                      }),
                    }),
                  ],
                }),
              ],
            }),
          ],
        })
      );
    }

    // 2. Centered Board Title + Subject (সৃজনশীল) + Paper
    nodes.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 25, after: 15 },
        children: makeTextRuns(questionSet.title || "HSC প্রশ্নপত্র", fontMode, {
          bold: true,
          size: baseSize + 3,
          color: "000000",
        }),
      })
    );

    const subjectLine = questionSet.paper_subject
      ? `${questionSet.paper_subject} (সৃজনশীল)`
      : questionSet.chapter_topic || "";
    if (subjectLine) {
      nodes.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 15 },
          children: makeTextRuns(subjectLine, fontMode, {
            bold: true,
            size: baseSize + 1,
            color: "000000",
          }),
        })
      );
    }

    // 3. Right-aligned Subject Code with 3 separate bordered table cells (<w:tcBorders>, ZERO <w:pBdr>!)
    const rawCodeDigits = (block.subjectCode ?? "").trim().replace(/\s+/g, "");
    if (rawCodeDigits.length > 0) {
      const codeChars = toBanglaDigits(rawCodeDigits).slice(0, 3).split("");
      while (codeChars.length < 3) codeChars.unshift("০");
      nodes.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: noBorders,
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 70, type: WidthType.PERCENTAGE },
                  borders: noBorders,
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.RIGHT,
                      spacing: { before: 0, after: 0 },
                      children: makeTextRuns("বিষয় কোড :", fontMode, {
                        bold: true,
                        size: baseSize - 1,
                        color: "000000",
                      }),
                    }),
                  ],
                }),
                ...codeChars.map(
                  (digit) =>
                    new TableCell({
                      width: { size: 10, type: WidthType.PERCENTAGE },
                      borders: boxBorders,
                      margins: { top: 15, bottom: 15, left: 25, right: 25 },
                      children: [
                        new Paragraph({
                          alignment: AlignmentType.CENTER,
                          spacing: { before: 0, after: 0 },
                          children: makeTextRuns(digit, fontMode, {
                            bold: true,
                            size: baseSize - 1,
                            color: "000000",
                          }),
                        }),
                      ],
                    })
                ),
              ],
            }),
          ],
        })
      );
    }

    // 4. Time (left) & Marks (right) in a clean borderless 2-col board row + Board Instruction
    const timeText = questionSet.duration_minutes
      ? `সময়—${toBanglaDigits(questionSet.duration_minutes)} মিনিট`
      : "";
    const marksText = [
      questionSet.total_marks
        ? `পূর্ণমান—${toBanglaDigits(questionSet.total_marks)}`
        : "",
      isTeacher ? "(শিক্ষক কপি)" : "",
    ]
      .filter(Boolean)
      .join(" ");

    if (timeText || marksText) {
      nodes.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: noBorders,
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 50, type: WidthType.PERCENTAGE },
                  borders: noBorders,
                  margins: { top: 15, bottom: 15, left: 0, right: 20 },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.LEFT,
                      spacing: { before: 0, after: 0 },
                      children: makeTextRuns(timeText, fontMode, {
                        bold: true,
                        size: baseSize - 1,
                        color: "000000",
                      }),
                    }),
                  ],
                }),
                new TableCell({
                  width: { size: 50, type: WidthType.PERCENTAGE },
                  borders: noBorders,
                  margins: { top: 15, bottom: 15, left: 20, right: 0 },
                  children: [
                    new Paragraph({
                      alignment: AlignmentType.RIGHT,
                      spacing: { before: 0, after: 0 },
                      children: makeTextRuns(marksText, fontMode, {
                        bold: true,
                        size: baseSize - 1,
                        color: "000000",
                      }),
                    }),
                  ],
                }),
              ],
            }),
          ],
        })
      );
    }
    nodes.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 15, after: 55 },
        children: makeTextRuns(`[${block.boardInstruction}]`, fontMode, {
          italics: true,
          size: baseSize - 2,
          color: "000000",
        }),
      })
    );
    return nodes;
  }

  if (block.kind === "section_banner") {
    nodes.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 90, after: 50 },
        children: makeTextRuns(
          `${block.title}${block.subtitle ? ` — ${block.subtitle}` : ""}`,
          fontMode,
          { bold: true, size: baseSize + 1, color: "0F172A" }
        ),
      })
    );
    return nodes;
  }

  if (block.kind === "shared_mcq_group") {
    nodes.push(
      new Paragraph({
        spacing: { before: 80, after: 30 },
        children: makeTextRuns(block.groupLabel, fontMode, {
          bold: true,
          size: baseSize - 1,
          color: "065F46",
        }),
      })
    );
    if (block.stimulusText.trim()) {
      nodes.push(makeStimulusBox(sanitizeText(block.stimulusText), fontMode));
    }
    for (const item of block.items) {
      const q = item.question;
      if (q.prompt_data?.question) {
        nodes.push(
          new Paragraph({
            spacing: { before: 50, after: 30 },
            children: makeTextRuns(
              `${toBanglaDigits(item.displayNumber)}। ${q.prompt_data.question}`,
              fontMode,
              { bold: true, size: baseSize }
            ),
          })
        );
      }
      if (Array.isArray(q.prompt_data?.options)) {
        nodes.push(...makeMcqOptionsNodes(q.prompt_data.options, fontMode));
      }
      if (isTeacher && q.answer_data?.correct_key) {
        nodes.push(
          new Paragraph({
            spacing: { after: 30 },
            children: makeTextRuns(
              `উত্তর: (${q.answer_data.correct_key})${q.answer_data.explanation ? ` — ${q.answer_data.explanation}` : ""}`,
              fontMode,
              { size: baseSize - 2, color: "065F46" }
            ),
          })
        );
      }
    }
    return nodes;
  }

  // Regular question block (supports full / stimulus_only / parts_only / split_head / split_tail)
  const q = block.question;
  const showStim =
    block.partMode !== "parts_only" && block.partMode !== "split_tail";
  const showParts = block.partMode !== "stimulus_only";

  const uniqueCodeBlocks: Array<{ lang: string; code: string }> = [];
  const seenCodes = new Set<string>();
  const addCode = (lang: string, code: string) => {
    const clean = sanitizeText(code);
    const norm = normalizeCodeForCompare(clean);
    if (!norm || seenCodes.has(norm)) return;
    seenCodes.add(norm);
    uniqueCodeBlocks.push({ lang, code: clean });
  };
  if (showStim) {
    if (Array.isArray(q.prompt_data?.code_blocks)) {
      for (const cb of q.prompt_data.code_blocks) {
        if (cb?.code) addCode(cb.lang || "code", cb.code);
      }
    }
    if (typeof q.stimulus_meta?.code === "string") {
      addCode(
        typeof q.stimulus_meta.programming_lang === "string"
          ? q.stimulus_meta.programming_lang
          : "code",
        q.stimulus_meta.code
      );
    }
  }

  const rawDedupedStim =
    showStim && q.stimulus_text
      ? normalizeMeasurementPunctuation(
          stripDuplicateFencedCode(
            sanitizeText(q.stimulus_text),
            uniqueCodeBlocks.map((b) => b.code)
          )
        )
      : "";
  const rawDiag = showStim ? q.stimulus_meta?.diagram : undefined;
  const parsedDiag = showStim ? parseDiagramSafe(rawDiag) : null;
  // Layer B: Deterministic DOCX-time parser recovers structured diagram from plain-text apparatus lines
  const inferredFromText =
    showStim && !parsedDiag ? inferDiagramFromText(rawDedupedStim) : null;
  const resolvedDiag = parsedDiag ?? inferredFromText?.diagram ?? null;
  const effectiveAllowTables =
    typeof questionSet.allow_tables === "boolean"
      ? questionSet.allow_tables
      : !isHigherMathPaper(questionSet.paper_subject);
  const renderableDiag =
    resolvedDiag && (effectiveAllowTables || resolvedDiag.type !== "data_table")
      ? resolvedDiag
      : null;
  const baseStimulusAfterInfer = inferredFromText
    ? inferredFromText.strippedStimulus
    : rawDedupedStim;
  let dedupedStim = renderableDiag
    ? baseStimulusAfterInfer
        .replace(/\[চিত্র যুক্ত করুন[^\]]*\]/g, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
    : baseStimulusAfterInfer;
  if (
    renderableDiag &&
    (renderableDiag.type === "data_table" || renderableDiag.type === "truth_table")
  ) {
    dedupedStim = stripMarkdownTables(dedupedStim);
  }
  const allSubQuestionsText = (
    Array.isArray(q.prompt_data?.sub_questions)
      ? q.prompt_data.sub_questions
      : Array.isArray(q.prompt_data?.parts)
        ? q.prompt_data.parts
        : []
  )
    .map((p) => p.text)
    .join(" ");
  const diagContext = {
    stimulusText: dedupedStim,
    subQuestionsText: allSubQuestionsText,
    compactBooklet: preset.id === "a4_fold",
  };

  if (q.question_type === "MCQ") {
    if (dedupedStim) {
      nodes.push(makeStimulusBox(dedupedStim, fontMode));
    }
    if (renderableDiag) {
      nodes.push(
        ...(await buildDocxDiagramNodes(
          renderableDiag,
          `diagram-svg-q-${q.id}-stim`,
          fontMode,
          diagramCols,
          diagContext
        ))
      );
    }
    if (q.prompt_data?.question) {
      nodes.push(
        new Paragraph({
          spacing: { before: 60, after: 30 },
          children: makeTextRuns(
            `${toBanglaDigits(block.displayNumber)}। ${q.prompt_data.question}`,
            fontMode,
            { bold: true, size: baseSize }
          ),
        })
      );
    }
    if (Array.isArray(q.prompt_data?.options)) {
      nodes.push(...makeMcqOptionsNodes(q.prompt_data.options, fontMode));
    }
    if (isTeacher && q.answer_data?.correct_key) {
      nodes.push(
        new Paragraph({
          spacing: { after: 40 },
          children: makeTextRuns(
            `উত্তর: (${q.answer_data.correct_key})${q.answer_data.explanation ? ` — ${q.answer_data.explanation}` : ""}`,
            fontMode,
            { size: baseSize - 2, color: "065F46" }
          ),
        })
      );
    }
  } else if (q.question_type === "CQ") {
    const cqTitle =
      block.partMode === "parts_only" || block.partMode === "split_tail"
        ? `${toBanglaDigits(block.displayNumber)}। (চলমান)`
        : `${toBanglaDigits(block.displayNumber)}। ${dedupedStim}`;
    nodes.push(
      new Paragraph({
        spacing: { before: 45, after: 18, line: lineTwip },
        children: makeTextRuns(cqTitle, fontMode, { size: baseSize }),
      })
    );
    if (renderableDiag) {
      nodes.push(
        ...(await buildDocxDiagramNodes(
          renderableDiag,
          `diagram-svg-q-${q.id}-stim`,
          fontMode,
          diagramCols,
          diagContext
        ))
      );
    }
    for (const cb of uniqueCodeBlocks) {
      nodes.push(makeCodeBlockTable(cb.lang, cb.code));
    }
    if (showParts) {
      const allParts =
        Array.isArray(q.prompt_data?.sub_questions) &&
        q.prompt_data.sub_questions.length > 0
          ? q.prompt_data.sub_questions
          : Array.isArray(q.prompt_data?.parts)
            ? q.prompt_data.parts
            : [];
      const splitCount = block.splitHeadPartCount ?? 1;
      const cqParts =
        block.partMode === "split_head"
          ? allParts.slice(0, splitCount)
          : block.partMode === "split_tail"
            ? allParts.slice(splitCount)
            : allParts;
      if (cqParts.length > 0) {
        const noBorder = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
        const noBorders = {
          top: noBorder,
          bottom: noBorder,
          left: noBorder,
          right: noBorder,
          insideHorizontal: noBorder,
          insideVertical: noBorder,
        };
        nodes.push(
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            borders: noBorders,
            rows: cqParts.map(
              (sub) =>
                new TableRow({
                  children: [
                    new TableCell({
                      width: { size: 90, type: WidthType.PERCENTAGE },
                      borders: noBorders,
                      margins: { top: 8, bottom: 10, left: 60, right: 20 },
                      children: [
                        new Paragraph({
                          spacing: { before: 0, after: 0, line: lineTwip },
                          children: makeTextRuns(
                            `(${sub.label}) ${sub.text}`,
                            fontMode,
                            { size: baseSize, color: "000000" }
                          ),
                        }),
                      ],
                    }),
                    new TableCell({
                      width: { size: 10, type: WidthType.PERCENTAGE },
                      borders: noBorders,
                      margins: { top: 8, bottom: 10, left: 10, right: 10 },
                      children: [
                        new Paragraph({
                          alignment: AlignmentType.RIGHT,
                          spacing: { before: 0, after: 0, line: lineTwip },
                          children: makeTextRuns(
                            toBanglaDigits(sub.marks),
                            fontMode,
                            { size: baseSize, color: "000000" }
                          ),
                        }),
                      ],
                    }),
                  ],
                })
            ),
          })
        );
      }
      if (isTeacher && Array.isArray(q.answer_data?.answers)) {
        nodes.push(
          new Paragraph({
            spacing: { before: 40, after: 20 },
            children: makeTextRuns("উত্তর:", fontMode, {
              bold: true,
              size: baseSize - 1,
              color: "065F46",
            }),
          })
        );
        for (const ans of q.answer_data.answers) {
          nodes.push(
            ...makeRichNodes(`${ans.label}) ${ans.text}`, fontMode, {
              size: baseSize - 2,
              color: "1E293B",
              spacingAfter: 25,
            })
          );
        }
      }
    }
  } else {
    // GRAMMAR
    nodes.push(
      new Paragraph({
        spacing: { before: 70, after: 30 },
        children: makeTextRuns(
          `${toBanglaDigits(block.displayNumber)}। ${q.prompt_data?.instruction ?? ""}`,
          fontMode,
          { bold: true, size: baseSize }
        ),
      })
    );
    if (Array.isArray(q.prompt_data?.items)) {
      for (const item of q.prompt_data.items) {
        nodes.push(
          new Paragraph({
            indent: { left: 140 },
            spacing: { after: 30 },
            children: makeTextRuns(
              `${toBanglaDigits(item.number)}. ${item.text}`,
              fontMode,
              { size: baseSize }
            ),
          })
        );
      }
    }
  }

  return nodes;
}

async function buildBookletPanelCellChildren(
  page: BookletPage | undefined,
  totalContentPages: number,
  questionSet: ViewerQuestionSetMeta,
  fontMode: DocxFontMode,
  isTeacher: boolean,
  preset: BookletPresetConfig,
  density: BookletDensity = "compact",
  showNextPageNote: boolean = false
): Promise<Array<Paragraph | Table>> {
  const cellNodes: Array<Paragraph | Table> = [];

  if (!page || page.isBlankFiller) {
    // Clean empty panel (never print "রাফ কাজের জন্য")
    cellNodes.push(
      new Paragraph({
        spacing: { before: 0, after: 0 },
        children: [],
      })
    );
    return cellNodes;
  }

  // Board-style top page number on pages 2, 3, 4 (plain Bengali digit only, no dashes; Page 1 has no top number)
  if (page.pageNumber > 1) {
    cellNodes.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 20 },
        children: makeTextRuns(toBanglaDigits(page.pageNumber), fontMode, {
          bold: true,
          size: preset.docxFontSizeHalfPt,
          color: "000000",
        }),
      })
    );
  }

  const hasCq = page.blocks.some(
    (b) => b.kind === "question" && b.question.question_type === "CQ"
  );
  let insertedMarksHeader = false;

  for (const blk of page.blocks) {
    if (
      hasCq &&
      !insertedMarksHeader &&
      blk.kind !== "header" &&
      blk.kind !== "section_banner"
    ) {
      insertedMarksHeader = true;
      cellNodes.push(
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          spacing: { before: 0, after: 15 },
          children: makeTextRuns("নম্বর", fontMode, {
            bold: true,
            size: preset.docxFontSizeHalfPt - 2,
            color: "000000",
          }),
        })
      );
    }

    cellNodes.push(
      ...(await buildBookletBlockDocxNodes(
        blk,
        questionSet,
        fontMode,
        isTeacher,
        preset,
        density
      ))
    );
  }

  // Optional "[পর পৃষ্ঠা দ্রষ্টব্য]" — strictly OFF by default
  if (showNextPageNote && page.pageNumber < totalContentPages) {
    cellNodes.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { before: 60, after: 0 },
        children: makeTextRuns("[পর পৃষ্ঠা দ্রষ্টব্য]", fontMode, {
          italics: true,
          size: preset.docxFontSizeHalfPt - 2,
          color: "000000",
        }),
      })
    );
  }

  return cellNodes;
}

/**
 * Builds a true Saddle-Stitch Imposed Landscape Booklet `.docx` (both Unicode & Bijoy SutonnyMJ).
 * Each spread ([4|1], [2|3] or [8|1], [2|7], [6|3], [4|5]) is its own Landscape section
 * containing a fixed-width 2-column table with a dashed center fold line.
 */
export async function buildBookletDocx(
  questionSet: ViewerQuestionSetMeta,
  questions: ViewerQuestionItem[],
  options: DocxExportOptions & { bookletPreset: BookletPresetId }
): Promise<Document> {
  const preset = BOOKLET_PRESETS[options.bookletPreset];
  const density = options.bookletDensity ?? "compact";
  const fontMode: DocxFontMode = isEnglishPaper(questionSet, questions)
    ? "unicode"
    : options.fontMode;
  const isTeacher = options.copyMode === "teacher";

  const { contentPages, paddedPages } = buildBookletPagesEstimated(
    questionSet,
    questions,
    options.bookletPreset,
    {
      includeAnswers: isTeacher,
      subjectCode: options.subjectCode,
      density,
      allowSubpartSplit: Boolean(options.allowSubpartSplit),
      safetyBufferRatio: 0.04,
    }
  );

  const imposition = buildBookletSpreads(contentPages.length);
  const spreads =
    options.printSideFilter === "fronts"
      ? imposition.getAllFronts()
      : options.printSideFilter === "backs"
        ? imposition.getAllBacks()
        : imposition.spreads;

  const pageByNum = new Map(paddedPages.map((p) => [p.pageNumber, p]));
  const usableWidthTwip =
    preset.docxLandscapeWidthTwip - preset.docxMarginTwip * 2;
  const halfWidthTwip = Math.floor(usableWidthTwip / 2);
  const noBorder = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };

  const sections = [];
  for (const spread of spreads) {
    const leftChildren = await buildBookletPanelCellChildren(
      pageByNum.get(spread.leftPage),
      contentPages.length,
      questionSet,
      fontMode,
      isTeacher,
      preset,
      density,
      Boolean(options.showNextPageNote)
    );
    const rightChildren = await buildBookletPanelCellChildren(
      pageByNum.get(spread.rightPage),
      contentPages.length,
      questionSet,
      fontMode,
      isTeacher,
      preset,
      density,
      Boolean(options.showNextPageNote)
    );

    const spreadTable = new Table({
      width: { size: usableWidthTwip, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      columnWidths: [halfWidthTwip, usableWidthTwip - halfWidthTwip],
      borders: {
        top: noBorder,
        bottom: noBorder,
        left: noBorder,
        right: noBorder,
        insideHorizontal: noBorder,
        insideVertical: noBorder,
      },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: halfWidthTwip, type: WidthType.DXA },
              borders: {
                top: noBorder,
                bottom: noBorder,
                left: noBorder,
                right: { style: BorderStyle.DASHED, size: 6, color: "94A3B8" },
              },
              margins: {
                top: 30,
                bottom: 30,
                left: 30,
                right: preset.docxGutterTwip,
              },
              children: leftChildren,
            }),
            new TableCell({
              width: {
                size: usableWidthTwip - halfWidthTwip,
                type: WidthType.DXA,
              },
              margins: {
                top: 30,
                bottom: 30,
                left: preset.docxGutterTwip,
                right: 30,
              },
              children: rightChildren,
            }),
          ],
        }),
      ],
    });

    sections.push({
      properties: {
        page: {
          size: {
            width: preset.docxPortraitWidthTwip,
            height: preset.docxPortraitHeightTwip,
            orientation: PageOrientation.LANDSCAPE,
          },
          margin: {
            top: preset.docxMarginTwip,
            bottom: preset.docxMarginTwip,
            left: preset.docxMarginTwip,
            right: preset.docxMarginTwip,
          },
        },
      },
      children: [spreadTable],
    });
  }

  return new Document({ styles: NO_SPELLCHECK_DOC_STYLES, sections });
}

/**
 * Renders a single MCQ item (or an item inside a shared-stem group) as compact,
 * print-ready HSC Board paragraphs/tables (zero <w:pBdr>, zero <w:u>, <w:noProof/> everywhere).
 */
async function buildMcqBoardQuestionNodes(
  q: ViewerQuestionItem,
  displayNumber: number,
  fontMode: DocxFontMode,
  isEnglish: boolean,
  isTeacher: boolean,
  includeStimulus: boolean,
  baseSize: number,
  lineTwip: number
): Promise<Array<Paragraph | Table>> {
  const nodes: Array<Paragraph | Table> = [];
  const noBorder = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
  const noBorders = {
    top: noBorder,
    bottom: noBorder,
    left: noBorder,
    right: noBorder,
    insideHorizontal: noBorder,
    insideVertical: noBorder,
  };

  // Optional individual stimulus & diagram/table/code (when not already rendered by shared group)
  const dedupPair = includeStimulus
    ? deduplicateStimulusAndQuestion(q.stimulus_text, q.prompt_data?.question)
    : { stimulus: "", question: q.prompt_data?.question ?? "" };

  if (includeStimulus) {
    const parsedDiag = parseDiagramSafe(q.stimulus_meta?.diagram);
    let stim = dedupPair.stimulus ? sanitizeText(dedupPair.stimulus) : "";
    if (parsedDiag) {
      stim = stim.replace(/\[চিত্র যুক্ত করুন[^\]]*\]/g, "").trim();
      if (parsedDiag.type === "data_table" || parsedDiag.type === "truth_table") {
        stim = stripMarkdownTables(stim);
      }
    }
    if (stim) {
      nodes.push(makeStimulusBox(stim, fontMode));
    }
    if (parsedDiag) {
      nodes.push(
        ...(await buildDocxDiagramNodes(
          parsedDiag,
          `diagram-svg-q-${q.id}-stim`,
          fontMode,
          2,
          { compactBooklet: true, stimulusText: stim }
        ))
      );
    }
    if (Array.isArray(q.prompt_data?.code_blocks)) {
      for (const cb of q.prompt_data.code_blocks) {
        if (cb?.code) {
          nodes.push(makeCodeBlockTable(cb.lang || "code", sanitizeText(cb.code)));
        }
      }
    }
  }

  const numPrefix = isEnglish ? `${displayNumber}. ` : `${toBanglaDigits(displayNumber)}। `;
  const rawQuestion = q.prompt_data?.question ?? "";
  const poly = parsePolynomialQuestion(rawQuestion);
  const opts = Array.isArray(q.prompt_data?.options) ? q.prompt_data.options : [];
  const hasOptions = opts.length > 0;
  const engKeyMap: Record<string, string> = { ক: "a", খ: "b", গ: "c", ঘ: "d" };

  if (poly) {
    // Polynomial multiple-completion MCQ: intro -> indented italic i., ii., iii. -> closing prompt
    nodes.push(
      new Paragraph({
        spacing: { before: 45, after: 14, line: lineTwip },
        keepNext: true,
        keepLines: true,
        children: makeMathAwareParagraphChildren(
          `${numPrefix}${poly.intro}`,
          fontMode,
          { size: baseSize, color: "000000", italicizeRoman: true }
        ),
      })
    );
    for (const st of poly.statements) {
      nodes.push(
        new Paragraph({
          indent: { left: 220 },
          spacing: { before: 0, after: 10, line: lineTwip },
          keepNext: true,
          keepLines: true,
          children: [
            new TextRun({
              text: `${st.numeral}. `,
              font: ENGLISH_MATH_FONT_OBJ,
              italics: true,
              size: baseSize,
              color: "000000",
              noProof: true,
            }),
            ...makeMathAwareParagraphChildren(st.text, fontMode, {
              size: baseSize,
              color: "000000",
              italicizeRoman: true,
            }),
          ],
        })
      );
    }
    if (poly.closing) {
      nodes.push(
        new Paragraph({
          spacing: { before: 12, after: 16, line: lineTwip },
          keepNext: hasOptions,
          keepLines: true,
          children: makeTextRuns(poly.closing, fontMode, {
            size: baseSize,
            color: "000000",
          }),
        })
      );
    }
  } else if (rawQuestion) {
    nodes.push(
      new Paragraph({
        spacing: { before: 45, after: 16, line: lineTwip },
        keepNext: hasOptions,
        keepLines: true,
        children: makeMathAwareParagraphChildren(
          `${numPrefix}${rawQuestion}`,
          fontMode,
          { size: baseSize, color: "000000", italicizeRoman: true }
        ),
      })
    );
  }

  // Smart Option Grid: 2x2 borderless table when all 4 options are compact, else 1x4 vertical list
  if (hasOptions) {
    const formatOptLabel = (key: string) =>
      isEnglish ? `(${engKeyMap[key] ?? key}) ` : `(${key}) `;

    if (shouldUse2x2OptionGrid(opts)) {
      const makeOptCell = (opt: { key: string; text: string }) =>
        new TableCell({
          width: { size: 50, type: WidthType.PERCENTAGE },
          borders: noBorders,
          margins: { top: 4, bottom: 6, left: 60, right: 20 },
          children: [
            new Paragraph({
              spacing: { before: 0, after: 0, line: lineTwip },
              keepLines: true,
              children: makeMathAwareParagraphChildren(
                `${formatOptLabel(opt.key)}${opt.text}`,
                fontMode,
                { size: baseSize - 1, color: "000000", italicizeRoman: true }
              ),
            }),
          ],
        });

      nodes.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: noBorders,
          rows: [
            new TableRow({
              cantSplit: true,
              children: [makeOptCell(opts[0]), makeOptCell(opts[1])],
            }),
            new TableRow({
              cantSplit: true,
              children: [makeOptCell(opts[2]), makeOptCell(opts[3])],
            }),
          ],
        })
      );
    } else {
      opts.forEach((opt, oIdx) => {
        nodes.push(
          new Paragraph({
            indent: { left: 120 },
            spacing: {
              before: 0,
              after: oIdx === opts.length - 1 ? 26 : 10,
              line: lineTwip,
            },
            keepNext: oIdx < opts.length - 1,
            keepLines: true,
            children: makeMathAwareParagraphChildren(
              `${formatOptLabel(opt.key)}${opt.text}`,
              fontMode,
              { size: baseSize - 1, color: "000000", italicizeRoman: true }
            ),
          })
        );
      });
    }
  }

  // Teacher copy ONLY: answer & explanation (student copy has ZERO answer ticks/highlights)
  if (isTeacher && q.answer_data?.correct_key) {
    const ansKey = isEnglish
      ? (engKeyMap[q.answer_data.correct_key] ?? q.answer_data.correct_key)
      : q.answer_data.correct_key;
    const ansPrefix = isEnglish ? `Ans: (${ansKey})` : `উত্তর: (${ansKey})`;
    nodes.push(
      new Paragraph({
        indent: { left: 120 },
        spacing: { before: 8, after: 28, line: lineTwip },
        keepLines: true,
        children: makeMathAwareParagraphChildren(
          `${ansPrefix}${q.answer_data.explanation ? ` — ${q.answer_data.explanation}` : ""}`,
          fontMode,
          { size: baseSize - 2, color: "065F46" }
        ),
      })
    );
  }

  return nodes;
}

async function buildMcqBoardColumnNodes(
  blocks: McqBoardBlock[],
  fontMode: DocxFontMode,
  isEnglish: boolean,
  isTeacher: boolean,
  baseSize: number,
  lineTwip: number
): Promise<Array<Paragraph | Table>> {
  const nodes: Array<Paragraph | Table> = [];

  for (const blk of blocks) {
    if (blk.kind === "shared_group") {
      nodes.push(
        new Paragraph({
          spacing: { before: 45, after: 14, line: lineTwip },
          keepNext: true,
          keepLines: true,
          children: makeTextRuns(blk.groupLabel, fontMode, {
            bold: true,
            size: baseSize - 1,
            color: "000000",
          }),
        })
      );

      const parsedDiag = parseDiagramSafe(blk.rawDiagram);
      let stim = blk.stimulusText ? sanitizeText(blk.stimulusText) : "";
      if (parsedDiag) {
        stim = stim.replace(/\[চিত্র যুক্ত করুন[^\]]*\]/g, "").trim();
        if (parsedDiag.type === "data_table" || parsedDiag.type === "truth_table") {
          stim = stripMarkdownTables(stim);
        }
      }
      if (stim) {
        nodes.push(makeStimulusBox(stim, fontMode));
      }
      if (parsedDiag) {
        nodes.push(
          ...(await buildDocxDiagramNodes(
            parsedDiag,
            `diagram-svg-${blk.id}`,
            fontMode,
            2,
            { compactBooklet: true, stimulusText: stim }
          ))
        );
      }

      for (const item of blk.items) {
        nodes.push(
          ...(await buildMcqBoardQuestionNodes(
            item.question,
            item.displayNumber,
            fontMode,
            isEnglish,
            isTeacher,
            false,
            baseSize,
            lineTwip
          ))
        );
      }
    } else {
      nodes.push(
        ...(await buildMcqBoardQuestionNodes(
          blk.question,
          blk.displayNumber,
          fontMode,
          isEnglish,
          isTeacher,
          true,
          baseSize,
          lineTwip
        ))
      );
    }
  }

  if (nodes.length === 0) {
    nodes.push(new Paragraph({ children: [] }));
  }

  return nodes;
}

/**
 * Builds an authentic HSC Board 1-Sheet Double-Sided A4 Portrait 2-Column MCQ `.docx`
 * (Unicode or 4-slot Bijoy SutonnyMJ — universal across all 7 HSC subjects):
 * - Page 1 (Front): Full-width Board Header (with <w:tcBorders> Subject Code & Set boxes,
 *   zero <w:pBdr>) + balanced 2-column body (typically Q1–Q11 for 25 MCQs).
 * - Page 2 (Back): NO header + balanced 2-column body (typically Q12–Q25 for 25 MCQs).
 * - Zero Page 3, zero blank pages, zero watermarks, zero answer ticks on student copy,
 *   zero "পর পৃষ্ঠা দ্রষ্টব্য"/"অ. পৃ. দ্র." by default (`showNextPageNote` defaults to false).
 */
export async function buildMcqFlatA4Docx(
  questionSet: ViewerQuestionSetMeta,
  questions: ViewerQuestionItem[],
  options: DocxExportOptions
): Promise<Document> {
  const englishPaper = isEnglishPaper(questionSet, questions);
  const fontMode: DocxFontMode = englishPaper ? "unicode" : options.fontMode;
  const isTeacher = options.copyMode === "teacher";
  const mcqQuestions = questions.filter((q) => q.question_type === "MCQ");
  const activeList = mcqQuestions.length > 0 ? mcqQuestions : questions;
  const mcqMarks =
    activeList.length > 0 ? activeList.length : (questionSet.total_marks ?? 0);

  // Compact board typography from Single Source of Truth BOARD_LAYOUT_CONFIG
  const baseSize = BOARD_LAYOUT_CONFIG.mcq.docxBaseSizeHalfPt; // 9pt (SutonnyMJ gets +2 = 10pt automatically)
  const lineTwip = BOARD_LAYOUT_CONFIG.mcq.docxLineTwip; // ~1.12x line spacing
  const marginTwip = BOARD_LAYOUT_CONFIG.mcq.docxMarginTwip; // ~10.5mm A4 Portrait margins
  const a4WidthTwip = BOARD_LAYOUT_CONFIG.mcq.docxWidthTwip; // 210mm
  const a4HeightTwip = BOARD_LAYOUT_CONFIG.mcq.docxHeightTwip; // 297mm
  const usableWidthTwip = a4WidthTwip - marginTwip * 2;
  const halfColTwip = Math.floor(usableWidthTwip / 2);
  const gutterHalfTwip = BOARD_LAYOUT_CONFIG.mcq.docxGutterHalfTwip; // ~6.5mm total center column gap

  const noBorder = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
  const thinBlack = { style: BorderStyle.SINGLE, size: 6, color: "000000" };
  const hairlineDivider = { style: BorderStyle.SINGLE, size: 4, color: "94A3B8" };
  const boxBorders = {
    top: thinBlack,
    bottom: thinBlack,
    left: thinBlack,
    right: thinBlack,
  };
  const noBorders = {
    top: noBorder,
    bottom: noBorder,
    left: noBorder,
    right: noBorder,
    insideHorizontal: noBorder,
    insideVertical: noBorder,
  };

  // Build Page 1 Full-Width Authentic HSC Board MCQ Header (ZERO <w:pBdr>!)
  const page1HeaderNodes: Array<Paragraph | Table> = [];

  // 1. Optional Top 3-Column Strip (Institute/Board short name | Center code | Year/Serial)
  const instName = questionSet.institute_name?.trim() || "";
  const yearMatch = (questionSet.title ?? "").match(/20\d{2}|২০\d{2}/);
  const yearStr = yearMatch
    ? englishPaper
      ? yearMatch[0]
      : toBanglaDigits(yearMatch[0])
    : "";
  if (instName || yearStr) {
    page1HeaderNodes.push(
      new Table({
        width: { size: usableWidthTwip, type: WidthType.DXA },
        layout: TableLayoutType.FIXED,
        columnWidths: [
          Math.floor(usableWidthTwip * 0.42),
          Math.floor(usableWidthTwip * 0.28),
          usableWidthTwip -
            Math.floor(usableWidthTwip * 0.42) -
            Math.floor(usableWidthTwip * 0.28),
        ],
        borders: noBorders,
        rows: [
          new TableRow({
            children: [
              new TableCell({
                borders: noBorders,
                margins: { top: 0, bottom: 15, left: 0, right: 20 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.LEFT,
                    spacing: { before: 0, after: 0 },
                    children: makeTextRuns(instName, fontMode, {
                      bold: true,
                      size: baseSize - 1,
                      color: "000000",
                    }),
                  }),
                ],
              }),
              new TableCell({
                borders: noBorders,
                margins: { top: 0, bottom: 15, left: 10, right: 10 },
                children: [new Paragraph({ children: [] })],
              }),
              new TableCell({
                borders: noBorders,
                margins: { top: 0, bottom: 15, left: 20, right: 0 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    spacing: { before: 0, after: 0 },
                    children: makeTextRuns(yearStr, fontMode, {
                      bold: true,
                      size: baseSize - 1,
                      color: "000000",
                    }),
                  }),
                ],
              }),
            ],
          }),
        ],
      })
    );
  }

  // 2. Central Board Title + Subject/Paper/Time/Marks alongside Right-Side Subject Code & Set Boxes
  const rawCodeDigits = (options.subjectCode ?? "").trim().replace(/\s+/g, "");
  const codeChars = rawCodeDigits
    ? (englishPaper ? rawCodeDigits : toBanglaDigits(rawCodeDigits))
        .slice(0, 3)
        .split("")
    : [];
  while (codeChars.length > 0 && codeChars.length < 3) {
    codeChars.unshift(englishPaper ? "0" : "০");
  }
  const setLetter = (options.setCode ?? "").trim();

  const rightBoxChildren: Array<Paragraph | Table> = [];
  if (codeChars.length === 3) {
    rightBoxChildren.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: noBorders,
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 49, type: WidthType.PERCENTAGE },
                borders: noBorders,
                margins: { top: 10, bottom: 10, left: 0, right: 20 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    spacing: { before: 0, after: 0 },
                    children: makeTextRuns(
                      englishPaper ? "Sub. Code :" : "বিষয় কোড :",
                      fontMode,
                      { bold: true, size: baseSize - 2, color: "000000" }
                    ),
                  }),
                ],
              }),
              ...codeChars.map(
                (digit) =>
                  new TableCell({
                    width: { size: 17, type: WidthType.PERCENTAGE },
                    borders: boxBorders,
                    margins: { top: 10, bottom: 10, left: 15, right: 15 },
                    children: [
                      new Paragraph({
                        alignment: AlignmentType.CENTER,
                        spacing: { before: 0, after: 0 },
                        children: makeTextRuns(digit, fontMode, {
                          bold: true,
                          size: baseSize - 2,
                          color: "000000",
                        }),
                      }),
                    ],
                  })
              ),
            ],
          }),
        ],
      })
    );
  }

  if (setLetter) {
    rightBoxChildren.push(
      new Paragraph({ spacing: { before: 15, after: 0 }, children: [] }),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: noBorders,
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 76, type: WidthType.PERCENTAGE },
                borders: noBorders,
                margins: { top: 10, bottom: 10, left: 0, right: 20 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.RIGHT,
                    spacing: { before: 0, after: 0 },
                    children: makeTextRuns(
                      englishPaper ? "Set :" : "সেট :",
                      fontMode,
                      { bold: true, size: baseSize - 2, color: "000000" }
                    ),
                  }),
                ],
              }),
              new TableCell({
                width: { size: 24, type: WidthType.PERCENTAGE },
                borders: boxBorders,
                margins: { top: 10, bottom: 10, left: 15, right: 15 },
                children: [
                  new Paragraph({
                    alignment: AlignmentType.CENTER,
                    spacing: { before: 0, after: 0 },
                    children: makeTextRuns(setLetter, fontMode, {
                      bold: true,
                      size: baseSize - 1,
                      color: "000000",
                    }),
                  }),
                ],
              }),
            ],
          }),
        ],
      })
    );
  }

  if (rightBoxChildren.length === 0) {
    rightBoxChildren.push(new Paragraph({ children: [] }));
  }

  const centerTitleChildren: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 12 },
      children: makeTextRuns(
        englishPaper ? "Multiple Choice Questions" : "বহুনির্বাচনি অভীক্ষা",
        fontMode,
        { bold: true, size: baseSize + 4, color: "000000" }
      ),
    }),
  ];

  if (questionSet.paper_subject) {
    centerTitleChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 12 },
        children: makeTextRuns(questionSet.paper_subject, fontMode, {
          bold: true,
          size: baseSize + 2,
          color: "000000",
        }),
      })
    );
  }
  if (questionSet.chapter_topic) {
    centerTitleChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 12 },
        children: makeTextRuns(`[${questionSet.chapter_topic}]`, fontMode, {
          size: baseSize - 2,
          color: "000000",
        }),
      })
    );
  }

  const mins = questionSet.duration_minutes || mcqMarks;
  const timeLine = englishPaper
    ? `Time — ${mins} minutes`
    : `সময়—${toBanglaDigits(mins)} মিনিট`;
  const marksLine = englishPaper
    ? `Full Marks — ${mcqMarks}${isTeacher ? " (Teacher Copy)" : ""}`
    : `পূর্ণমান—${toBanglaDigits(mcqMarks)}${isTeacher ? " (শিক্ষক কপি)" : ""}`;

  centerTitleChildren.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 6, after: 8 },
      children: makeTextRuns(timeLine, fontMode, {
        bold: true,
        size: baseSize - 1,
        color: "000000",
      }),
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 12 },
      children: makeTextRuns(marksLine, fontMode, {
        bold: true,
        size: baseSize - 1,
        color: "000000",
      }),
    })
  );

  const sideColW = Math.floor(usableWidthTwip * 0.25);
  const centerColW = usableWidthTwip - sideColW * 2;
  page1HeaderNodes.push(
    new Table({
      width: { size: usableWidthTwip, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      columnWidths: [sideColW, centerColW, sideColW],
      borders: noBorders,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              borders: noBorders,
              children: [new Paragraph({ children: [] })],
            }),
            new TableCell({
              borders: noBorders,
              children: centerTitleChildren,
            }),
            new TableCell({
              borders: noBorders,
              children: rightBoxChildren,
            }),
          ],
        }),
      ],
    })
  );

  // 3. Official HSC Board MCQ Instruction Block + No-Marking Warning (ZERO <w:pBdr>!)
  const instructionText = englishPaper
    ? "[Note: Fill in the circle of the correct/most appropriate answer on the supplied OMR sheet with a black ballpoint pen. Each question carries 1 mark.]"
    : "[দ্রষ্টব্য: সরবরাহকৃত বহুনির্বাচনি অভীক্ষার উত্তরপত্রে প্রশ্নের ক্রমিক নম্বরের বিপরীতে প্রদত্ত বর্ণসম্বলিত বৃত্তসমূহ হতে সঠিক/সর্বোৎকৃষ্ট উত্তরের বৃত্তটি বল পয়েন্ট কলম দ্বারা সম্পূর্ণ ভরাট কর। প্রতিটি প্রশ্নের মান ১।]";
  const warningText = englishPaper
    ? "Do not put any mark or sign on the question paper."
    : "প্রশ্নপত্রে কোনো প্রকার দাগ/চিহ্ন দেয়া যাবে না।";

  page1HeaderNodes.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 15, after: 15, line: lineTwip },
      children: makeTextRuns(instructionText, fontMode, {
        size: baseSize - 2,
        color: "000000",
      }),
    }),
    new Table({
      width: { size: usableWidthTwip, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      columnWidths: [usableWidthTwip],
      borders: {
        top: noBorder,
        left: noBorder,
        right: noBorder,
        bottom: thinBlack,
        insideHorizontal: noBorder,
        insideVertical: noBorder,
      },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              borders: {
                top: noBorder,
                left: noBorder,
                right: noBorder,
                bottom: thinBlack,
              },
              margins: { top: 0, bottom: 35, left: 0, right: 0 },
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  spacing: { before: 0, after: 0 },
                  children: makeTextRuns(warningText, fontMode, {
                    bold: true,
                    size: baseSize - 1,
                    color: "000000",
                  }),
                }),
              ],
            }),
          ],
        }),
      ],
    }),
    new Paragraph({ spacing: { before: 0, after: 35 }, children: [] })
  );

  // Paginate MCQs into exact 2 A4 Portrait pages (Page 1: Header + Q1..Q11, Page 2: Q12..Q25)
  const { pages } = paginateMcqBoard2Page(activeList, {
    includeAnswers: isTeacher,
    isEnglish: englishPaper,
  });

  const a4PortraitPageProps = {
    size: {
      width: a4WidthTwip,
      height: a4HeightTwip,
      orientation: PageOrientation.PORTRAIT,
    },
    margin: {
      top: marginTwip,
      bottom: marginTwip,
      left: marginTwip,
      right: marginTwip,
    },
  };

  const sections = [];
  for (const page of pages) {
    const leftNodes = await buildMcqBoardColumnNodes(
      page.leftColumn,
      fontMode,
      englishPaper,
      isTeacher,
      baseSize,
      lineTwip
    );
    const rightNodes = await buildMcqBoardColumnNodes(
      page.rightColumn,
      fontMode,
      englishPaper,
      isTeacher,
      baseSize,
      lineTwip
    );

    const twoColBodyTable = new Table({
      width: { size: usableWidthTwip, type: WidthType.DXA },
      layout: TableLayoutType.FIXED,
      columnWidths: [halfColTwip, usableWidthTwip - halfColTwip],
      borders: noBorders,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: halfColTwip, type: WidthType.DXA },
              borders: {
                top: noBorder,
                bottom: noBorder,
                left: noBorder,
                right: hairlineDivider,
              },
              margins: { top: 0, bottom: 0, left: 0, right: gutterHalfTwip },
              children: leftNodes,
            }),
            new TableCell({
              width: {
                size: usableWidthTwip - halfColTwip,
                type: WidthType.DXA,
              },
              borders: noBorders,
              margins: { top: 0, bottom: 0, left: gutterHalfTwip, right: 0 },
              children: rightNodes,
            }),
          ],
        }),
      ],
    });

    const sectionChildren: Array<Paragraph | Table> =
      page.pageNumber === 1
        ? [...page1HeaderNodes, twoColBodyTable]
        : [twoColBodyTable];

    if (options.showNextPageNote && page.pageNumber < pages.length) {
      sectionChildren.push(
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          spacing: { before: 40, after: 0 },
          children: makeTextRuns("[পর পৃষ্ঠা দ্রষ্টব্য]", fontMode, {
            italics: true,
            size: baseSize - 2,
            color: "000000",
          }),
        })
      );
    }

    sections.push({
      properties: {
        page: a4PortraitPageProps,
      },
      children: sectionChildren,
    });
  }

  return new Document({
    styles: NO_SPELLCHECK_DOC_STYLES,
    sections,
  });
}

export async function exportQuestionSetToDocx(
  questionSet: ViewerQuestionSetMeta,
  questions: ViewerQuestionItem[],
  options: DocxExportOptions
): Promise<void> {
  const doc = options.mcqFlatA4
    ? await buildMcqFlatA4Docx(questionSet, questions, options)
    : options.bookletPreset
      ? await buildBookletDocx(questionSet, questions, {
          ...options,
          bookletPreset: options.bookletPreset,
        })
      : await buildQuestionSetDocx(questionSet, questions, options);
  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  const modeSuffix = options.fontMode === "bijoy" ? "bijoy" : "unicode";
  const copySuffix = options.copyMode === "teacher" ? "teacher" : "student";
  const layoutSuffix = options.mcqFlatA4
    ? "mcq-a4-2col"
    : options.bookletPreset
      ? `booklet-${options.bookletPreset}`
      : options.columns === 2
        ? "2col"
        : "1col";
  anchor.href = url;
  anchor.download = `${sanitizeFileName(questionSet.title || "hsc-paper")}-${modeSuffix}-${copySuffix}-${layoutSuffix}.docx`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
