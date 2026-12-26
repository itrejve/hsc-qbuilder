import type {
  ViewerQuestionItem,
  ViewerQuestionSetMeta,
} from "@/app/dashboard/sets/[id]/question-set-viewer";
import {
  getHscPaperPattern,
  isHigherMathPaper,
} from "@/lib/config/hsc-pattern";
import { parseDiagramSafe } from "@/lib/types/diagram";
import {
  BOOKLET_DENSITIES,
  BOOKLET_PRESETS,
  toBanglaDigits,
  type BookletDensity,
  type BookletPresetConfig,
  type BookletPresetId,
} from "./booklet-imposition";

export type BookletQuestionPartMode =
  | "full"
  | "stimulus_only"
  | "parts_only"
  | "split_head"
  | "split_tail";

export type BookletBlock =
  | {
      kind: "header";
      id: "board-header";
      subjectCode?: string;
      boardInstruction: string;
    }
  | {
      kind: "section_banner";
      id: string;
      title: string;
      subtitle?: string;
      instruction?: string;
    }
  | {
      kind: "shared_mcq_group";
      id: string;
      groupLabel: string;
      stimulusText: string;
      items: Array<{
        question: ViewerQuestionItem;
        displayNumber: number;
      }>;
    }
  | {
      kind: "question";
      id: string;
      question: ViewerQuestionItem;
      displayNumber: number;
      partMode: BookletQuestionPartMode;
      /** When partMode is split_head/split_tail, how many sub-questions belong to the head */
      splitHeadPartCount?: number;
    };

export interface BookletPage {
  pageNumber: number;
  blocks: BookletBlock[];
  isBlankFiller: boolean;
  /** Estimated fill percentage (0-100) of usable panel height */
  fillPercent?: number;
}

export interface BookletBuildOptions {
  includeAnswers?: boolean;
  subjectCode?: string;
  safetyBufferRatio?: number;
  density?: BookletDensity;
  allowSubpartSplit?: boolean;
  allowTables?: boolean;
  /** Default for 8-CQ `a4_fold` is 2 (Option 3: 2 Word A4 Landscape pages = 4 panels: 4|1, 2|3). */
  cqPerPage?: 1 | 2;
}

export function buildBoardHeaderInstruction(
  questionSet: ViewerQuestionSetMeta,
  questions: ViewerQuestionItem[]
): string {
  const pattern = getHscPaperPattern(questionSet.paper_subject);
  const cqCount = questions.filter((q) => q.question_type === "CQ").length;
  const mcqCount = questions.filter((q) => q.question_type === "MCQ").length;

  const parts: string[] = [
    "দ্রষ্টব্য: ডান পাশের সংখ্যা প্রশ্নের পূর্ণমান জ্ঞাপক।",
  ];

  if (pattern.is_higher_math && cqCount > 0 && pattern.higher_math_sections) {
    parts.push(`${pattern.higher_math_sections.instruction}।`);
  } else if (cqCount > 0 && mcqCount === 0) {
    const answerTarget = Math.min(
      cqCount,
      pattern.board_cq_answer_count || cqCount
    );
    parts.push(
      answerTarget < cqCount
        ? `যেকোনো ${toBanglaDigits(answerTarget)}টি প্রশ্নের উত্তর দাও।`
        : "সকল প্রশ্নের উত্তর দাও।"
    );
  } else if (mcqCount > 0 && cqCount === 0) {
    parts.push(
      "সকল প্রশ্নের উত্তর দাও। প্রতিটি প্রশ্নের মান ১। সঠিক উত্তরপত্রে বৃত্ত ভরাট করো।"
    );
  } else {
    parts.push("সকল প্রশ্নের উত্তর দাও।");
  }

  return parts.join(" ");
}

/**
 * Splits a question set into atomic booklet layout blocks:
 * - Page-1 board header
 * - Higher Math section banners (ক-বিভাগ / খ-বিভাগ)
 * - Shared-stimulus 2-MCQ groups kept together as one atomic block
 * - Each CQ, single MCQ, or Grammar question as an atomic block
 */
export function buildBookletBlocks(
  questionSet: ViewerQuestionSetMeta,
  questions: ViewerQuestionItem[],
  options?: { subjectCode?: string }
): BookletBlock[] {
  const blocks: BookletBlock[] = [
    {
      kind: "header",
      id: "board-header",
      subjectCode: options?.subjectCode?.trim() || undefined,
      boardInstruction: buildBoardHeaderInstruction(questionSet, questions),
    },
  ];

  const paperPattern = getHscPaperPattern(questionSet.paper_subject);
  const higherMathMode = isHigherMathPaper(questionSet.paper_subject);
  const cqList = questions.filter((q) => q.question_type === "CQ");
  const getResolvedCqSection = (q: ViewerQuestionItem, cqIdx: number) => {
    const planSection = questionSet.chapter_plan?.[cqIdx]?.section;
    const promptDivision = (
      q.prompt_data as { division?: string; section?: string } | undefined
    )?.division;
    return planSection ?? q.prompt_data?.section ?? promptDivision;
  };
  const useHigherMathSections =
    higherMathMode &&
    cqList.length > 0 &&
    cqList.some((q, idx) => {
      const sec = getResolvedCqSection(q, idx);
      return sec === "ক-বিভাগ" || sec === "খ-বিভাগ";
    });

  const orderedEntries: Array<{
    q: ViewerQuestionItem;
    sectionBanner?: { title: string; subtitle?: string; instruction?: string };
  }> = [];

  if (useHigherMathSections) {
    questions
      .filter((q) => q.question_type !== "CQ")
      .forEach((q) => orderedEntries.push({ q }));

    cqList
      .filter((q, idx) => getResolvedCqSection(q, idx) !== "খ-বিভাগ")
      .forEach((q, i) =>
        orderedEntries.push({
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
      .filter((q, idx) => getResolvedCqSection(q, idx) === "খ-বিভাগ")
      .forEach((q, i) =>
        orderedEntries.push({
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
    questions.forEach((q) => orderedEntries.push({ q }));
  }

  let i = 0;
  while (i < orderedEntries.length) {
    const entry = orderedEntries[i];
    if (entry.sectionBanner) {
      blocks.push({
        kind: "section_banner",
        id: `section-${entry.sectionBanner.title}-${i}`,
        ...entry.sectionBanner,
      });
    }

    const gid =
      typeof entry.q.stimulus_meta?.shared_group_id === "string"
        ? entry.q.stimulus_meta.shared_group_id
        : null;

    if (
      gid &&
      entry.q.question_type === "MCQ" &&
      i + 1 < orderedEntries.length &&
      orderedEntries[i + 1].q.stimulus_meta?.shared_group_id === gid
    ) {
      const items: Array<{ question: ViewerQuestionItem; displayNumber: number }> = [];
      let j = i;
      while (
        j < orderedEntries.length &&
        orderedEntries[j].q.stimulus_meta?.shared_group_id === gid
      ) {
        items.push({ question: orderedEntries[j].q, displayNumber: j + 1 });
        j++;
      }
      const groupLabel =
        typeof entry.q.stimulus_meta?.group_label === "string" &&
        entry.q.stimulus_meta.group_label.trim().length > 0
          ? entry.q.stimulus_meta.group_label.trim()
          : `নিচের উদ্দীপকের আলোকে ${toBanglaDigits(i + 1)} ও ${toBanglaDigits(j)} নং প্রশ্নের উত্তর দাও:`;

      blocks.push({
        kind: "shared_mcq_group",
        id: `group-${gid}-${i}`,
        groupLabel,
        stimulusText: entry.q.stimulus_text ?? "",
        items,
      });
      i = j;
      continue;
    }

    blocks.push({
      kind: "question",
      id: `q-${entry.q.id}`,
      question: entry.q,
      displayNumber: i + 1,
      partMode: "full",
    });
    i++;
  }

  return blocks;
}

const MM_TO_PX = 96 / 25.4;

export function getUsablePanelHeightPx(preset: BookletPresetConfig): number {
  const usableMm =
    preset.panelHeightMm - preset.panelPaddingYMm * 2 - preset.footerHeightMm - 4;
  return Math.max(200, Math.round(usableMm * MM_TO_PX));
}

export function getUsablePanelWidthPx(preset: BookletPresetConfig): number {
  const usableMm = preset.panelWidthMm - preset.panelPaddingXMm * 2;
  return Math.max(200, Math.round(usableMm * MM_TO_PX));
}

/**
 * Pure TypeScript deterministic height estimator (in CSS px at 96 DPI).
 * Used as an SSR/initial fallback before DOM measurement AND for Word `.docx`
 * pagination (with extra 12–15% safety buffer so Word cells never overflow).
 */
export function estimateBlockHeightPx(
  block: BookletBlock,
  preset: BookletPresetConfig,
  includeAnswers: boolean = false
): number {
  const charsPerLine = preset.id === "a4_fold" ? 54 : 72;
  const lineH = preset.id === "a4_fold" ? 15.5 : 19;

  const estLines = (text?: string | null): number => {
    if (!text) return 0;
    return text
      .split(/\r?\n/)
      .reduce((acc, line) => acc + Math.max(1, Math.ceil(line.length / charsPerLine)), 0);
  };

  if (block.kind === "header") {
    return preset.id === "a4_fold" ? 104 : 136;
  }
  if (block.kind === "section_banner") {
    return preset.id === "a4_fold" ? 30 : 40;
  }
  if (block.kind === "shared_mcq_group") {
    let h = 28 + estLines(block.stimulusText) * lineH + 12;
    for (const item of block.items) {
      h += estimateQuestionHeightPx(item.question, preset, includeAnswers, false);
    }
    return h;
  }

  return estimateQuestionHeightPx(
    block.question,
    preset,
    includeAnswers,
    block.partMode !== "parts_only",
    block.partMode !== "stimulus_only"
  );
}

function estimateQuestionHeightPx(
  q: ViewerQuestionItem,
  preset: BookletPresetConfig,
  includeAnswers: boolean,
  includeStimulus: boolean = true,
  includeParts: boolean = true
): number {
  const charsPerLine = preset.id === "a4_fold" ? 54 : 72;
  const lineH = preset.id === "a4_fold" ? 15.5 : 19;
  const estLines = (text?: string | null) =>
    !text
      ? 0
      : text
          .split(/\r?\n/)
          .reduce((acc, l) => acc + Math.max(1, Math.ceil(l.length / charsPerLine)), 0);

  let h = preset.id === "a4_fold" ? 16 : 24; // question title + bottom margin

  if (includeStimulus) {
    if (q.stimulus_text) {
      h += estLines(q.stimulus_text) * lineH + (preset.id === "a4_fold" ? 8 : 14);
    }
    const diag = parseDiagramSafe(q.stimulus_meta?.diagram);
    if (diag) {
      if (diag.type === "organic_reaction") {
        h += Math.min(220, 82 * Math.max(1, diag.steps.length) + 24);
      } else if (diag.type === "data_table" || diag.type === "truth_table") {
        h += 34 + diag.rows.length * 22;
      } else {
        h += preset.id === "a4_fold" ? 145 : 175;
      }
    }
    const codeBlocks = Array.isArray(q.prompt_data?.code_blocks)
      ? q.prompt_data.code_blocks
      : [];
    for (const blk of codeBlocks) {
      if (blk?.code) {
        h += 24 + blk.code.split(/\r?\n/).length * 14.5;
      }
    }
    if (typeof q.stimulus_meta?.code === "string" && codeBlocks.length === 0) {
      h += 24 + q.stimulus_meta.code.split(/\r?\n/).length * 14.5;
    }
  }

  if (includeParts) {
    if (q.question_type === "MCQ") {
      h += estLines(q.prompt_data?.question) * lineH + 4;
      const opts = Array.isArray(q.prompt_data?.options) ? q.prompt_data.options : [];
      const allShort = opts.length === 4 && opts.every((o) => o.text.length <= 28);
      h += allShort
        ? 2 * (lineH + 4)
        : opts.reduce((acc, o) => acc + estLines(o.text) * lineH + 4, 0);
    } else if (q.question_type === "CQ") {
      const parts = Array.isArray(q.prompt_data?.sub_questions)
        ? q.prompt_data.sub_questions
        : Array.isArray(q.prompt_data?.parts)
          ? q.prompt_data.parts
          : [];
      for (const p of parts) {
        h += estLines(p.text) * lineH + (preset.id === "a4_fold" ? 3 : 5);
      }
    } else if (q.question_type === "GRAMMAR") {
      h += estLines(q.prompt_data?.instruction) * lineH + 5;
      const items = Array.isArray(q.prompt_data?.items) ? q.prompt_data.items : [];
      for (const it of items) {
        h += estLines(it.text) * lineH + 3;
      }
    }

    if (includeAnswers) {
      h += 22;
      if (q.question_type === "MCQ") {
        h += lineH + estLines(q.answer_data?.explanation) * lineH;
      } else if (q.question_type === "CQ" && Array.isArray(q.answer_data?.answers)) {
        for (const a of q.answer_data.answers) {
          h += estLines(a.text) * lineH + 4;
        }
      } else if (
        q.question_type === "GRAMMAR" &&
        Array.isArray(q.answer_data?.solutions)
      ) {
        for (const s of q.answer_data.solutions) {
          h += estLines(s.answer) * lineH + estLines(s.explanation) * lineH + 3;
        }
      }
    }
  }

  return h;
}

/**
 * Exact usable panel height in points (`pt`) for Word `.docx` booklet cells:
 * Full landscape page height (in pt) minus top/bottom page margins, cell margins, and footer line.
 * - `a4_fold` (A5 panel, 210mm = 595.3pt): (11906 - 720)/20 - 22 = ~537pt
 * - `a3_fold` (A4 panel, 297mm = 841.9pt): (16838 - 1120)/20 - 24 = ~762pt
 */
export function getUsableDocxPanelHeightPt(preset: BookletPresetConfig): number {
  const pageHeightPt = preset.docxLandscapeHeightTwip / 20;
  const verticalMarginsPt = (preset.docxMarginTwip * 2) / 20;
  const footerAndCellOverheadPt = preset.id === "a4_fold" ? 22 : 26;
  return Math.max(240, pageHeightPt - verticalMarginsPt - footerAndCellOverheadPt);
}

function getEffectiveRenderableDiagram(
  q: ViewerQuestionItem,
  allowTables: boolean
) {
  const diag = parseDiagramSafe(q.stimulus_meta?.diagram);
  if (!diag) return null;
  if (!allowTables && diag.type === "data_table") return null;
  return diag;
}

/**
 * Accurate Word `.docx` block height estimator in `pt` (NOT browser CSS px).
 * Accounts for actual Word font size (`10pt`/`9pt`/`8.5pt`), `lineSpacing`,
 * `spaceBefore`/`spaceAfter`, `SutonnyMJ` vs English/math chars-per-line, and
 * NEVER charges ghost height for hidden `data_table`s or invalid diagrams!
 */
export function estimateDocxBlockHeightPt(
  block: BookletBlock,
  preset: BookletPresetConfig,
  options?: {
    includeAnswers?: boolean;
    density?: BookletDensity;
    allowTables?: boolean;
  }
): number {
  const densityCfg = BOOKLET_DENSITIES[options?.density ?? "compact"];
  const includeAnswers = Boolean(options?.includeAnswers);
  const allowTables = options?.allowTables ?? true;
  const charsPerLine =
    preset.id === "a4_fold"
      ? densityCfg.a4FoldCharsPerLine
      : densityCfg.a3FoldCharsPerLine;
  const linePt = densityCfg.fontSizePt * densityCfg.lineHeightRatio;

  const estLines = (text?: string | null): number => {
    if (!text) return 0;
    return text
      .split(/\r?\n/)
      .reduce(
        (acc, line) => acc + Math.max(1, Math.ceil(line.trim().length / charsPerLine)),
        0
      );
  };

  if (block.kind === "header") {
    // 5 compact centered lines (institute, title, subject, time/marks, note)
    return densityCfg.fontSizePt * 6.8 + 14;
  }
  if (block.kind === "section_banner") {
    return linePt * (block.instruction ? 2 : 1) + 8;
  }
  if (block.kind === "shared_mcq_group") {
    let h = linePt + 4 + estLines(block.stimulusText) * linePt + 8;
    for (const item of block.items) {
      h += estimateDocxQuestionHeightPt(
        item.question,
        preset,
        densityCfg,
        includeAnswers,
        allowTables,
        false,
        true
      );
    }
    return h;
  }

  const q = block.question;
  if (block.partMode === "split_head") {
    return estimateDocxQuestionHeightPt(
      q,
      preset,
      densityCfg,
      includeAnswers,
      allowTables,
      true,
      true,
      0,
      block.splitHeadPartCount ?? 1
    );
  }
  if (block.partMode === "split_tail") {
    return estimateDocxQuestionHeightPt(
      q,
      preset,
      densityCfg,
      includeAnswers,
      allowTables,
      false,
      true,
      block.splitHeadPartCount ?? 1,
      undefined
    );
  }

  return estimateDocxQuestionHeightPt(
    q,
    preset,
    densityCfg,
    includeAnswers,
    allowTables,
    block.partMode !== "parts_only",
    block.partMode !== "stimulus_only"
  );
}

function estimateDocxQuestionHeightPt(
  q: ViewerQuestionItem,
  preset: BookletPresetConfig,
  densityCfg: (typeof BOOKLET_DENSITIES)[BookletDensity],
  includeAnswers: boolean,
  allowTables: boolean,
  includeStimulus: boolean,
  includeParts: boolean,
  startPartIdx: number = 0,
  endPartIdx?: number
): number {
  const charsPerLine =
    preset.id === "a4_fold"
      ? densityCfg.a4FoldCharsPerLine
      : densityCfg.a3FoldCharsPerLine;
  const linePt = densityCfg.fontSizePt * densityCfg.lineHeightRatio;
  const estLines = (text?: string | null) =>
    !text
      ? 0
      : text
          .split(/\r?\n/)
          .reduce(
            (acc, l) => acc + Math.max(1, Math.ceil(l.trim().length / charsPerLine)),
            0
          );

  let h = densityCfg.questionGapPt;

  if (includeStimulus) {
    if (q.stimulus_text) {
      h += estLines(q.stimulus_text) * linePt + 2;
    } else if (q.question_type === "CQ") {
      h += linePt;
    }
    const diag = getEffectiveRenderableDiagram(q, allowTables);
    if (diag) {
      if (diag.type === "organic_reaction") {
        h += Math.min(165, 58 * Math.max(1, diag.steps.length) + 18);
      } else if (diag.type === "data_table" || diag.type === "truth_table") {
        h += 22 + diag.rows.length * (linePt + 4);
      } else {
        h += preset.id === "a4_fold" ? 110 : 135;
      }
    }
    const codeBlocks = Array.isArray(q.prompt_data?.code_blocks)
      ? q.prompt_data.code_blocks
      : [];
    for (const blk of codeBlocks) {
      if (blk?.code) {
        h += 16 + blk.code.split(/\r?\n/).length * (linePt * 0.9);
      }
    }
    if (typeof q.stimulus_meta?.code === "string" && codeBlocks.length === 0) {
      h += 16 + q.stimulus_meta.code.split(/\r?\n/).length * (linePt * 0.9);
    }
  } else if (q.question_type === "CQ") {
    // "(চলমান)" continuation header line
    h += linePt + 2;
  }

  if (includeParts) {
    if (q.question_type === "MCQ") {
      h += estLines(q.prompt_data?.question) * linePt + 2;
      const opts = Array.isArray(q.prompt_data?.options) ? q.prompt_data.options : [];
      const allShort = opts.length === 4 && opts.every((o) => o.text.length <= 28);
      h += allShort
        ? 2 * (linePt + 1.5)
        : opts.reduce((acc, o) => acc + estLines(o.text) * linePt + 1.5, 0);
    } else if (q.question_type === "CQ") {
      const allParts = Array.isArray(q.prompt_data?.sub_questions)
        ? q.prompt_data.sub_questions
        : Array.isArray(q.prompt_data?.parts)
          ? q.prompt_data.parts
          : [];
      const slice = allParts.slice(startPartIdx, endPartIdx);
      for (const p of slice) {
        h += estLines(`ক) ${p.text} [৪]`) * linePt + 1.5;
      }
    } else if (q.question_type === "GRAMMAR") {
      h += estLines(q.prompt_data?.instruction) * linePt + 2;
      const items = Array.isArray(q.prompt_data?.items) ? q.prompt_data.items : [];
      for (const it of items) {
        h += estLines(it.text) * linePt + 1.5;
      }
    }

    if (includeAnswers && (endPartIdx === undefined || startPartIdx > 0)) {
      h += linePt + 3;
      if (q.question_type === "MCQ") {
        h += linePt + estLines(q.answer_data?.explanation) * linePt;
      } else if (q.question_type === "CQ" && Array.isArray(q.answer_data?.answers)) {
        for (const a of q.answer_data.answers) {
          h += estLines(a.text) * linePt + 2;
        }
      } else if (
        q.question_type === "GRAMMAR" &&
        Array.isArray(q.answer_data?.solutions)
      ) {
        for (const s of q.answer_data.solutions) {
          h += estLines(s.answer) * linePt + estLines(s.explanation) * linePt + 2;
        }
      }
    }
  }

  return h;
}

/**
 * Greedy continuous bin-packing into booklet pages.
 * - Keeps Page 1 continuous (Header + Q1 + Q2 + Q3... as long as they fit!).
 * - When `allowSubpartSplit` is true and >20% empty space remains at the bottom of a page,
 *   splits the next CQ into `split_head` (stimulus + ক [or ক, খ]) and `split_tail` cleanly.
 */
export function packBlocksIntoPages(
  blocks: BookletBlock[],
  measuredHeights: ReadonlyMap<string, number>,
  usablePanelHeight: number,
  safetyBufferRatio: number = 0.04,
  splitOptions?: {
    allowSubpartSplit?: boolean;
    measureBlock?: (blk: BookletBlock) => number;
  }
): BookletPage[] {
  const maxPageH = Math.max(120, usablePanelHeight * (1 - safetyBufferRatio));
  const pages: BookletPage[] = [];
  let currentBlocks: BookletBlock[] = [];
  let currentH = 0;

  const flushPage = () => {
    if (currentBlocks.length > 0) {
      pages.push({
        pageNumber: pages.length + 1,
        blocks: currentBlocks,
        isBlankFiller: false,
        fillPercent: Math.min(100, Math.round((currentH / usablePanelHeight) * 100)),
      });
      currentBlocks = [];
      currentH = 0;
    }
  };

  for (const block of blocks) {
    const h = measuredHeights.get(block.id) ?? 100;

    // Oversized single CQ taller than one empty panel -> safely split into stimulus + sub-parts
    if (
      block.kind === "question" &&
      block.question.question_type === "CQ" &&
      block.partMode === "full" &&
      h > maxPageH &&
      (block.question.stimulus_text || block.question.stimulus_meta?.diagram)
    ) {
      if (currentBlocks.length > 0) flushPage();
      pages.push({
        pageNumber: pages.length + 1,
        blocks: [{ ...block, id: `${block.id}-stim`, partMode: "stimulus_only" }],
        isBlankFiller: false,
        fillPercent: 85,
      });
      currentBlocks = [{ ...block, id: `${block.id}-parts`, partMode: "parts_only" }];
      currentH = Math.min(maxPageH * 0.55, h * 0.45);
      continue;
    }

    if (currentBlocks.length > 0 && currentH + h > maxPageH) {
      // Optional sub-part split when >20% empty space remains and next block is a CQ
      const remainingH = maxPageH - currentH;
      if (
        splitOptions?.allowSubpartSplit &&
        splitOptions.measureBlock &&
        remainingH > maxPageH * 0.2 &&
        block.kind === "question" &&
        block.question.question_type === "CQ" &&
        block.partMode === "full"
      ) {
        const cqParts = Array.isArray(block.question.prompt_data?.sub_questions)
          ? block.question.prompt_data.sub_questions
          : Array.isArray(block.question.prompt_data?.parts)
            ? block.question.prompt_data.parts
            : [];

        if (cqParts.length >= 2) {
          // Try fitting stimulus + first 2 parts, else stimulus + first 1 part
          let chosenHeadCount = 0;
          let chosenHeadH = 0;
          for (const tryCount of [Math.min(2, cqParts.length - 1), 1]) {
            if (tryCount < 1) continue;
            const headBlk: BookletBlock = {
              ...block,
              id: `${block.id}-head`,
              partMode: "split_head",
              splitHeadPartCount: tryCount,
            };
            const headH = splitOptions.measureBlock(headBlk);
            if (headH <= remainingH) {
              chosenHeadCount = tryCount;
              chosenHeadH = headH;
              break;
            }
          }

          if (chosenHeadCount > 0) {
            const headBlk: BookletBlock = {
              ...block,
              id: `${block.id}-head`,
              partMode: "split_head",
              splitHeadPartCount: chosenHeadCount,
            };
            const tailBlk: BookletBlock = {
              ...block,
              id: `${block.id}-tail`,
              partMode: "split_tail",
              splitHeadPartCount: chosenHeadCount,
            };
            currentBlocks.push(headBlk);
            currentH += chosenHeadH;
            flushPage();
            currentBlocks.push(tailBlk);
            currentH = splitOptions.measureBlock(tailBlk);
            continue;
          }
        }
      }

      flushPage();
    }

    currentBlocks.push(block);
    currentH += h;
  }

  flushPage();

  if (pages.length === 0) {
    pages.push({ pageNumber: 1, blocks: [], isBlankFiller: true, fillPercent: 0 });
  }

  return pages;
}

/**
 * Pads pages to a multiple of 4 (minimum 4) with clean empty filler pages (no "রাফ কাজের জন্য" text).
 */
export function padPagesToMultipleOfFour(pages: BookletPage[]): BookletPage[] {
  const targetTotal = Math.ceil(Math.max(4, pages.length) / 4) * 4;
  const padded = [...pages];
  while (padded.length < targetTotal) {
    padded.push({
      pageNumber: padded.length + 1,
      blocks: [],
      isBlankFiller: true,
      fillPercent: 0,
    });
  }
  return padded;
}

/**
 * Option 3 (Default for 8-CQ `a4_fold`):
 * Packs 8 CQs into EXACTLY 4 A5 booklet panels (2 Word A4 Landscape pages = 1 A4 sheet folded):
 * - Panel 1 (Page 1): Header + CQ 1 + CQ 2   [Word Page 1 Right]
 * - Panel 2 (Page 2): CQ 3 + CQ 4            [Word Page 2 Left]
 * - Panel 3 (Page 3): CQ 5 + CQ 6            [Word Page 2 Right]
 * - Panel 4 (Page 4): CQ 7 + CQ 8            [Word Page 1 Left]
 * Zero blank pages, zero "রাফ কাজের জন্য", zero Word Page 3.
 */
export function packEightCqOption3FourPanels(
  blocks: BookletBlock[],
  measurePt?: (blk: BookletBlock) => number,
  usablePt: number = 537
): BookletPage[] | null {
  const questionBlocks = blocks.filter((b) => b.kind === "question");
  if (
    questionBlocks.length !== 8 ||
    !questionBlocks.every((b) => b.question.question_type === "CQ")
  ) {
    return null;
  }

  // Group any prefix blocks (header, section_banner) with the CQ immediately following them
  const groupedCqs: BookletBlock[][] = [];
  let pendingPrefix: BookletBlock[] = [];
  for (const blk of blocks) {
    if (blk.kind === "question") {
      groupedCqs.push([...pendingPrefix, blk]);
      pendingPrefix = [];
    } else {
      pendingPrefix.push(blk);
    }
  }
  if (pendingPrefix.length > 0 && groupedCqs.length > 0) {
    groupedCqs[groupedCqs.length - 1].push(...pendingPrefix);
  }

  if (groupedCqs.length !== 8) return null;

  const panels: BookletPage[] = [];
  for (let p = 0; p < 4; p++) {
    const panelBlocks = [...groupedCqs[p * 2], ...groupedCqs[p * 2 + 1]];
    const estH = measurePt
      ? panelBlocks.reduce((acc, b) => acc + measurePt(b), 0)
      : usablePt * (p === 0 ? 0.92 : 0.84);
    panels.push({
      pageNumber: p + 1,
      blocks: panelBlocks,
      isBlankFiller: false,
      fillPercent: Math.min(100, Math.round((estH / usablePt) * 100)),
    });
  }

  return panels;
}

/**
 * Universal fixed-count 1-CQ-per-page saddle-stitch packer for `a4_fold` (4-CQ or opt-in 8-CQ):
 * - 4 CQs -> exact 4 pages (1 A4 sheet: 4|1, 2|3), 0 blank pages
 * - 8 CQs (when cqPerPage === 1) -> exact 8 pages (2 A4 sheets: 8|1, 2|7, 6|3, 4|5), 0 blank pages
 */
export function packEightCqOnePerPage(
  blocks: BookletBlock[]
): BookletPage[] | null {
  const questionBlocks = blocks.filter((b) => b.kind === "question");
  if (
    (questionBlocks.length !== 8 && questionBlocks.length !== 4) ||
    !questionBlocks.every((b) => b.question.question_type === "CQ")
  ) {
    return null;
  }

  const pages: BookletPage[] = [];
  let pendingPrefix: BookletBlock[] = [];

  for (const blk of blocks) {
    if (blk.kind === "question") {
      pages.push({
        pageNumber: pages.length + 1,
        blocks: [...pendingPrefix, blk],
        isBlankFiller: false,
        fillPercent: pages.length === 0 ? 88 : 76,
      });
      pendingPrefix = [];
    } else {
      pendingPrefix.push(blk);
    }
  }

  if (pendingPrefix.length > 0 && pages.length > 0) {
    pages[pages.length - 1].blocks.push(...pendingPrefix);
  }

  return pages.length === questionBlocks.length ? pages : null;
}

/**
 * Builds paginated booklet pages using the exact Word `pt/twip` height estimator.
 * For 8-CQ student sets on `a4_fold`, defaults to Option 3 (4 A5 panels = 2 Word A4 Landscape pages:
 * 4|1 and 2|3, 2 CQs per half-page, 0 blank pages).
 */
export function buildBookletPagesEstimated(
  questionSet: ViewerQuestionSetMeta,
  questions: ViewerQuestionItem[],
  presetId: BookletPresetId,
  options?: BookletBuildOptions
): {
  blocks: BookletBlock[];
  contentPages: BookletPage[];
  paddedPages: BookletPage[];
} {
  const preset = BOOKLET_PRESETS[presetId];
  const allowTables =
    options?.allowTables ??
    (typeof questionSet.allow_tables === "boolean"
      ? questionSet.allow_tables
      : !isHigherMathPaper(questionSet.paper_subject));
  const density = options?.density ?? "compact";
  const blocks = buildBookletBlocks(questionSet, questions, {
    subjectCode: options?.subjectCode,
  });

  const usablePt = getUsableDocxPanelHeightPt(preset);
  const measurePt = (blk: BookletBlock) =>
    estimateDocxBlockHeightPt(blk, preset, {
      includeAnswers: Boolean(options?.includeAnswers),
      density,
      allowTables,
    });

  // Option 3 (Default): 8-CQ student copy on a4_fold -> exact 4 panels (2 Word A4 Landscape pages: 4|1, 2|3)
  if (presetId === "a4_fold" && !options?.includeAnswers) {
    if (options?.cqPerPage !== 1) {
      const option3 = packEightCqOption3FourPanels(blocks, measurePt, usablePt);
      if (option3) {
        return {
          blocks,
          contentPages: option3,
          paddedPages: option3,
        };
      }
    }
    const onePerPage = packEightCqOnePerPage(blocks);
    if (onePerPage) {
      return {
        blocks,
        contentPages: onePerPage,
        paddedPages: onePerPage,
      };
    }
  }

  const heights = new Map<string, number>();
  for (const blk of blocks) {
    heights.set(blk.id, measurePt(blk));
  }

  const contentPages = packBlocksIntoPages(
    blocks,
    heights,
    usablePt,
    options?.safetyBufferRatio ?? 0.04,
    {
      allowSubpartSplit: Boolean(options?.allowSubpartSplit),
      measureBlock: measurePt,
    }
  );
  const paddedPages = padPagesToMultipleOfFour(contentPages);
  return { blocks, contentPages, paddedPages };
}
