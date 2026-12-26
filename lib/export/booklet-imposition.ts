export type BookletPresetId = "a4_fold" | "a3_fold";
export type BookletPrintSideFilter = "all" | "fronts" | "backs";
export type BookletDensity = "normal" | "compact" | "ultra_compact";
export type ViewerLayoutMode = "1col" | "2col" | "mcq_flat_a4" | "a4_fold" | "a3_fold";

export interface BookletDensityConfig {
  id: BookletDensity;
  labelBn: string;
  fontSizePt: number;
  docxFontSizeHalfPt: number;
  lineHeightRatio: number;
  docxLineTwip: number;
  a4FoldCharsPerLine: number;
  a3FoldCharsPerLine: number;
  questionGapPt: number;
}

export const BOOKLET_DENSITIES: Readonly<Record<BookletDensity, BookletDensityConfig>> = {
  normal: {
    id: "normal",
    labelBn: "স্বাভাবিক (10pt)",
    fontSizePt: 10,
    docxFontSizeHalfPt: 20,
    lineHeightRatio: 1.32,
    docxLineTwip: 288,
    a4FoldCharsPerLine: 50,
    a3FoldCharsPerLine: 72,
    questionGapPt: 6,
  },
  compact: {
    id: "compact",
    labelBn: "কম্প্যাক্ট (9pt)",
    fontSizePt: 9,
    docxFontSizeHalfPt: 18,
    lineHeightRatio: 1.24,
    docxLineTwip: 264,
    a4FoldCharsPerLine: 56,
    a3FoldCharsPerLine: 80,
    questionGapPt: 4.5,
  },
  ultra_compact: {
    id: "ultra_compact",
    labelBn: "বেশি কম্প্যাক্ট (8.5pt)",
    fontSizePt: 8.5,
    docxFontSizeHalfPt: 17,
    lineHeightRatio: 1.18,
    docxLineTwip: 248,
    a4FoldCharsPerLine: 60,
    a3FoldCharsPerLine: 86,
    questionGapPt: 3.5,
  },
};
export type QuestionSetKind = "MCQ" | "CQ" | "GRAMMAR" | "MIXED";
export type McqSetCode = "" | "ক" | "খ" | "গ" | "ঘ";

export function detectQuestionSetKind(
  questions: ReadonlyArray<{ question_type: string }>
): QuestionSetKind {
  const hasMcq = questions.some((q) => q.question_type === "MCQ");
  const hasCq = questions.some((q) => q.question_type === "CQ");
  if (hasMcq && hasCq) return "MIXED";
  if (hasMcq) return "MCQ";
  if (hasCq) return "CQ";
  return "GRAMMAR";
}

export function getDefaultLayoutForKind(kind: QuestionSetKind): ViewerLayoutMode {
  if (kind === "MCQ") return "mcq_flat_a4";
  if (kind === "CQ") return "a4_fold";
  return "1col";
}

export interface BookletPresetConfig {
  id: BookletPresetId;
  labelBn: string;
  shortLabelBn: string;
  cssPageSize: "A4 landscape" | "A3 landscape";
  sheetWidthMm: number;
  sheetHeightMm: number;
  panelWidthMm: number;
  panelHeightMm: number;
  panelPaddingXMm: number;
  panelPaddingYMm: number;
  footerHeightMm: number;
  /** Portrait dimensions passed to docx PageSize with orientation=LANDSCAPE (docx swaps w & h in XML) */
  docxPortraitWidthTwip: number;
  docxPortraitHeightTwip: number;
  /** Resulting landscape width/height in twips (for fixed 2-column table math) */
  docxLandscapeWidthTwip: number;
  docxLandscapeHeightTwip: number;
  docxMarginTwip: number;
  docxGutterTwip: number;
  fontSizePt: number;
  docxFontSizeHalfPt: number;
  supportsInnerTwoColMcq: boolean;
}

export const BOOKLET_PRESETS: Readonly<Record<BookletPresetId, BookletPresetConfig>> = {
  a4_fold: {
    id: "a4_fold",
    labelBn: "বোর্ড বুকলেট (A4 ভাঁজ → A5)",
    shortLabelBn: "A4 ভাঁজ (A5 পাতা)",
    cssPageSize: "A4 landscape",
    sheetWidthMm: 297,
    sheetHeightMm: 210,
    panelWidthMm: 148.5,
    panelHeightMm: 210,
    panelPaddingXMm: 7.5,
    panelPaddingYMm: 7,
    footerHeightMm: 7,
    docxPortraitWidthTwip: 11906,
    docxPortraitHeightTwip: 16838,
    docxLandscapeWidthTwip: 16838,
    docxLandscapeHeightTwip: 11906,
    docxMarginTwip: 360,
    docxGutterTwip: 200,
    fontSizePt: 9,
    docxFontSizeHalfPt: 18,
    supportsInnerTwoColMcq: false,
  },
  a3_fold: {
    id: "a3_fold",
    labelBn: "বোর্ড বুকলেট (A3 ভাঁজ → A4)",
    shortLabelBn: "A3 ভাঁজ (A4 পাতা)",
    cssPageSize: "A3 landscape",
    sheetWidthMm: 420,
    sheetHeightMm: 297,
    panelWidthMm: 210,
    panelHeightMm: 297,
    panelPaddingXMm: 12,
    panelPaddingYMm: 11,
    footerHeightMm: 10,
    docxPortraitWidthTwip: 16838,
    docxPortraitHeightTwip: 23811,
    docxLandscapeWidthTwip: 23811,
    docxLandscapeHeightTwip: 16838,
    docxMarginTwip: 560,
    docxGutterTwip: 300,
    fontSizePt: 10.5,
    docxFontSizeHalfPt: 21,
    supportsInnerTwoColMcq: true,
  },
};

export interface BookletSpread {
  sheetNumber: number;
  side: "front" | "back";
  leftPage: number;
  rightPage: number;
}

export interface BookletImpositionResult {
  contentPages: number;
  totalPages: number;
  sheetCount: number;
  spreads: BookletSpread[];
  getAllFronts: () => BookletSpread[];
  getAllBacks: () => BookletSpread[];
}

/**
 * Pure saddle-stitch booklet imposition math.
 * Pads total pages to a multiple of 4 (`M >= 4`) and produces
 * landscape spreads for double-sided printing (flip on short edge):
 * - Front: [M - 2s | 1 + 2s]
 * - Back:  [2 + 2s | M - 1 - 2s]
 */
export function buildBookletSpreads(
  totalContentPages: number
): BookletImpositionResult {
  const safeContent = Math.max(1, Math.floor(totalContentPages));
  const totalPages = Math.ceil(Math.max(4, safeContent) / 4) * 4;
  const sheetCount = totalPages / 4;
  const spreads: BookletSpread[] = [];

  for (let s = 0; s < sheetCount; s++) {
    spreads.push({
      sheetNumber: s + 1,
      side: "front",
      leftPage: totalPages - 2 * s,
      rightPage: 1 + 2 * s,
    });
    spreads.push({
      sheetNumber: s + 1,
      side: "back",
      leftPage: 2 + 2 * s,
      rightPage: totalPages - 1 - 2 * s,
    });
  }

  return {
    contentPages: safeContent,
    totalPages,
    sheetCount,
    spreads,
    getAllFronts: () => spreads.filter((sp) => sp.side === "front"),
    getAllBacks: () => spreads.filter((sp) => sp.side === "back"),
  };
}

const BANGLA_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"] as const;

export function toBanglaDigits(value: number | string): string {
  return String(value).replace(/[0-9]/g, (d) => BANGLA_DIGITS[Number(d)] ?? d);
}
