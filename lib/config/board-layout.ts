import { toBanglaDigits } from "@/lib/export/booklet-imposition";

/**
 * Single Source of Truth for HSC Board Question Paper Layout & Monochrome Styling.
 * Imported simultaneously by:
 * - Web Viewer & Print/PDF CSS (`components/mcq-flat-a4-view.tsx`, `components/booklet-print-view.tsx`)
 * - Shared MCQ Paginator (`lib/export/mcq-board-layout.ts`)
 * - Word `.docx` Exporter — both Unicode & Bijoy (`lib/export/docx-export.ts`)
 */
export const BOARD_LAYOUT_CONFIG = {
  mcq: {
    paperSize: "A4 portrait",
    widthMm: 210,
    heightMm: 297,
    docxWidthTwip: 11906,
    docxHeightTwip: 16838,
    marginMm: 10.5,
    docxMarginTwip: 595,
    columnGapMm: 6.5,
    docxGutterHalfTwip: 185,
    columns: 2 as const,
    folded: false as const,
    defaultPagesFor25: 2 as const,
    fontSizePt: 8.8,
    docxBaseSizeHalfPt: 18,
    lineHeight: 1.14,
    docxLineTwip: 214,
    page1CapacityRatio: 0.455,
  },
  cq: {
    paperSize: "A4 landscape",
    widthMm: 297,
    heightMm: 210,
    defaultSheetsFor8: 1 as const,
    defaultSidesFor8: 2 as const,
    defaultPanelsFor8: 4 as const,
    defaultCqPerPanel: 2 as const,
    defaultSpreadsFor8: [
      [4, 1],
      [2, 3],
    ] as ReadonlyArray<readonly [number, number]>,
  },
  flags: {
    showNextPageNote: false as const,
    allowRoughWorkPage: false as const,
  },
  monochrome: {
    bg: "#FFFFFF",
    fg: "#000000",
    border: "#000000",
    subtleDivider: "#94A3B8",
  },
} as const;

export function formatMcqBoardBanner(
  totalQuestions: number,
  pageCount: number
): string {
  const qBn = toBanglaDigits(totalQuestions);
  const pBn = toBanglaDigits(pageCount);
  if (pageCount === 2) {
    return `মোট ${qBn}টি MCQ — ${pBn} পৃষ্ঠা (১টি A4 কাগজ, এপাশ-ওপাশ, কোনো ভাঁজ নেই)`;
  }
  if (pageCount === 1) {
    return `মোট ${qBn}টি MCQ — ১ পৃষ্ঠা (১টি A4 কাগজ, ২ কলাম, কোনো ভাঁজ নেই)`;
  }
  return `মোট ${qBn}টি MCQ — ${pBn} পৃষ্ঠা (ফ্ল্যাট A4 Portrait, ২ কলাম, কোনো ভাঁজ নেই)`;
}

export function formatCqBoardBanner(
  presetLabelBn: string,
  totalPages: number,
  sheetCount: number,
  sideCount: number,
  presetId: "a4_fold" | "a3_fold"
): string {
  const paperName = presetId === "a4_fold" ? "A4" : "A3";
  return `${presetLabelBn} • মোট ${toBanglaDigits(totalPages)} পৃষ্ঠা (${toBanglaDigits(sheetCount)}টি ${paperName} কাগজ, এপাশ-ওপাশ ${toBanglaDigits(sideCount)} পিঠ — ভাঁজ বুকলেট)`;
}
