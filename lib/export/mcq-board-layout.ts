import type { ViewerQuestionItem } from "@/app/dashboard/sets/[id]/question-set-viewer";
import { BOARD_LAYOUT_CONFIG } from "@/lib/config/board-layout";
import { toBanglaDigits } from "@/lib/export/booklet-imposition";
import { parseDiagramSafe } from "@/lib/types/diagram";

export type McqBoardBlock =
  | {
      kind: "shared_group";
      id: string;
      groupLabel: string;
      stimulusText: string;
      rawDiagram?: unknown;
      items: Array<{ question: ViewerQuestionItem; displayNumber: number }>;
    }
  | {
      kind: "single";
      id: string;
      question: ViewerQuestionItem;
      displayNumber: number;
    };

export interface McqBoardPage {
  pageNumber: number;
  leftColumn: McqBoardBlock[];
  rightColumn: McqBoardBlock[];
  leftWeight: number;
  rightWeight: number;
  leftFillPercent: number;
  rightFillPercent: number;
  totalQuestions: number;
  firstQuestionNumber: number | null;
  lastQuestionNumber: number | null;
}

export interface ParsedPolynomialQuestion {
  intro: string;
  statements: Array<{ numeral: "i" | "ii" | "iii"; text: string }>;
  closing: string;
}

/**
 * Detects HSC Board multiple-completion (বহুপদী সমাপ্তিসূচক) MCQ statements
 * (`i.`, `ii.`, `iii.` + `নিচের কোনটি সঠিক?`) whether newline-separated or inline.
 */
export function parsePolynomialQuestion(
  rawQuestion?: string | null
): ParsedPolynomialQuestion | null {
  if (!rawQuestion) return null;
  const text = rawQuestion.trim();
  if (!text) return null;

  // Must contain i., ii., and iii. (or (i), (ii), (iii))
  const match = text.match(
    /^([\s\S]*?)(?:^|\n|\s)(?:\(?i\)?[.)])\s+([\s\S]+?)(?:\n|\s)(?:\(?ii\)?[.)])\s+([\s\S]+?)(?:\n|\s)(?:\(?iii\)?[.)])\s+([\s\S]+)$/
  );
  if (!match) return null;

  const intro = match[1].trim();
  const s1 = match[2].trim();
  const s2 = match[3].trim();
  let s3 = match[4].trim();
  let closing = "";

  // Extract closing prompt like "নিচের কোনটি সঠিক?" or "Which one is correct?"
  const closingMatch = s3.match(
    /([\s\S]*?)(?:\n|\s)+(নিচের\s+কোনটি\s+সঠিক\??|কোনটি\s+সঠিক\??|Which\s+(?:one|of\s+the\s+following)\s+is\s+correct\??)\s*$/i
  );
  if (closingMatch) {
    s3 = closingMatch[1].trim();
    closing = closingMatch[2].trim();
  }

  if (!s1 || !s2 || !s3) return null;

  return {
    intro,
    statements: [
      { numeral: "i", text: s1 },
      { numeral: "ii", text: s2 },
      { numeral: "iii", text: s3 },
    ],
    closing,
  };
}

/**
 * Estimates rendered visual character length by stripping raw LaTeX/mhchem syntax
 * (`$`, `\text{...}`, `\ce{...}`, `\times`, braces) so formula-heavy MCQs are not
 * overestimated in height or forced out of 2x2 option grids.
 */
function visualTextLength(raw?: string | null): number {
  if (!raw) return 0;
  const cleaned = raw
    .replace(/\\(?:text|mathrm|ce)\{([^{}]*)\}/g, "$1")
    .replace(/\\(?:times|cdot|to|rightarrow|rightleftharpoons|leq|geq|neq|approx)/g, "×")
    .replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, "$1/$2")
    .replace(/\\[a-zA-Z]+/g, "")
    .replace(/[$^{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length;
}

/**
 * Smart MCQ option grid decision:
 * - Returns `true` (2x2 grid) when all 4 options are compact visually (short numbers, `i ও ii`, single words, short formulas).
 * - Returns `false` (1x4 vertical list) when any option is a full sentence, long chemical equation, or wide expression.
 */
export function shouldUse2x2OptionGrid(
  options: Array<{ key: string; text: string }>
): boolean {
  if (options.length !== 4) return false;
  return options.every((opt) => {
    const t = opt.text.trim();
    if (!t) return true;
    if (t.includes("\n")) return false;
    const visLen = visualTextLength(t);
    if (visLen > 24) return false;
    if (/[→⇌]/.test(t) && visLen > 18) return false;
    return true;
  });
}

/**
 * Rewrites any stale chunk-local question range inside a shared-stem `group_label`
 * (e.g. `"নিচের উদ্দীপকের আলোকে 7 ও 8 নং প্রশ্নের উত্তর দাও:"` on Q16–17 or Q24–25)
 * to the exact global question numbers (`১৬ ও ১৭ নং`, `২৪ ও ২৫ নং`).
 */
export function renumberSharedGroupLabel(
  rawLabel: string | null | undefined,
  firstNum: number,
  lastNum: number,
  isEnglish = false
): string {
  const defaultLabel = isEnglish
    ? `Read the stem below and answer questions ${firstNum} and ${lastNum}:`
    : `নিচের উদ্দীপকের আলোকে ${toBanglaDigits(firstNum)} ও ${toBanglaDigits(lastNum)} নং প্রশ্নের উত্তর দাও :`;

  const trimmed = (rawLabel ?? "").trim();
  if (!trimmed) return defaultLabel;

  const targetRange = isEnglish
    ? `${firstNum} and ${lastNum}`
    : `${toBanglaDigits(firstNum)} ও ${toBanglaDigits(lastNum)}`;

  const replaced = trimmed.replace(
    /(?:\d+|[০-৯]+)\s*(?:ও|এবং|,|-|–|—|and|&)\s*(?:\d+|[০-৯]+)/i,
    targetRange
  );
  return replaced;
}

/**
 * Groups MCQ items into atomic blocks so a shared-stem stimulus and its linked
 * questions are NEVER separated across columns or pages.
 */
export function buildMcqBoardBlocks(
  questions: ViewerQuestionItem[],
  isEnglish = false
): McqBoardBlock[] {
  const blocks: McqBoardBlock[] = [];
  let i = 0;

  while (i < questions.length) {
    const q = questions[i];
    const gid =
      typeof q.stimulus_meta?.shared_group_id === "string" &&
      q.stimulus_meta.shared_group_id.trim().length > 0
        ? q.stimulus_meta.shared_group_id.trim()
        : null;

    if (
      gid &&
      i + 1 < questions.length &&
      typeof questions[i + 1].stimulus_meta?.shared_group_id === "string" &&
      (questions[i + 1].stimulus_meta?.shared_group_id as string).trim() === gid
    ) {
      const items: Array<{ question: ViewerQuestionItem; displayNumber: number }> = [];
      let j = i;
      while (
        j < questions.length &&
        typeof questions[j].stimulus_meta?.shared_group_id === "string" &&
        (questions[j].stimulus_meta?.shared_group_id as string).trim() === gid
      ) {
        items.push({ question: questions[j], displayNumber: j + 1 });
        j++;
      }

      const customLabel =
        typeof q.stimulus_meta?.group_label === "string"
          ? q.stimulus_meta.group_label
          : "";
      const groupLabel = renumberSharedGroupLabel(
        customLabel,
        i + 1,
        j,
        isEnglish
      );

      blocks.push({
        kind: "shared_group",
        id: `mcq-shared-${gid}-${i}`,
        groupLabel,
        stimulusText: q.stimulus_text ?? "",
        rawDiagram: q.stimulus_meta?.diagram,
        items,
      });
      i = j;
      continue;
    }

    blocks.push({
      kind: "single",
      id: `mcq-single-${q.id}`,
      question: q,
      displayNumber: i + 1,
    });
    i++;
  }

  return blocks;
}

function estimateSingleQuestionWeight(
  q: ViewerQuestionItem,
  includeAnswers: boolean,
  includeStimulus: boolean
): number {
  const linesOf = (s?: string | null, charsPerLine = 40) => {
    const len = visualTextLength(s);
    return len === 0 ? 0 : Math.max(1, Math.ceil(len / charsPerLine));
  };

  let w = 0.55; // compact top/bottom spacing

  if (includeStimulus && q.stimulus_text?.trim()) {
    w += 0.7 + linesOf(q.stimulus_text, 38);
  }
  if (includeStimulus && q.stimulus_meta?.diagram) {
    const diag = parseDiagramSafe(q.stimulus_meta.diagram);
    if (diag) {
      if (
        diag.type === "data_table" ||
        diag.type === "truth_table" ||
        diag.type === "match_table"
      ) {
        w += 1.5 + diag.rows.length * 1.05;
      } else {
        w += 5.4;
      }
    }
  }
  if (includeStimulus && Array.isArray(q.prompt_data?.code_blocks)) {
    for (const cb of q.prompt_data.code_blocks) {
      if (cb?.code) {
        w += 1.0 + cb.code.split(/\r?\n/).length * 0.9;
      }
    }
  }

  const poly = parsePolynomialQuestion(q.prompt_data?.question);
  if (poly) {
    w += linesOf(poly.intro, 38) + 0.25;
    for (const st of poly.statements) {
      w += linesOf(st.text, 36);
    }
    if (poly.closing) w += 0.9;
  } else {
    w += Math.max(1, linesOf(q.prompt_data?.question, 38));
  }

  const opts = Array.isArray(q.prompt_data?.options) ? q.prompt_data.options : [];
  if (opts.length > 0) {
    if (shouldUse2x2OptionGrid(opts)) {
      w += 1.9;
    } else {
      w += opts.reduce((acc, o) => acc + Math.max(1, linesOf(o.text, 36)) + 0.12, 0);
    }
  }

  if (includeAnswers && q.answer_data?.correct_key) {
    w += 1.2 + linesOf(q.answer_data.explanation, 38);
  }

  return w;
}

export function estimateMcqBlockWeight(
  block: McqBoardBlock,
  includeAnswers: boolean
): number {
  const linesOf = (s?: string | null, charsPerLine = 38) => {
    const len = visualTextLength(s);
    return len === 0 ? 0 : Math.max(1, Math.ceil(len / charsPerLine));
  };

  if (block.kind === "shared_group") {
    let w = 1.1 + linesOf(block.groupLabel, 38);
    if (block.stimulusText.trim()) {
      w += 0.6 + linesOf(block.stimulusText, 38);
    }
    if (block.rawDiagram) {
      const diag = parseDiagramSafe(block.rawDiagram);
      if (diag) {
        if (
          diag.type === "data_table" ||
          diag.type === "truth_table" ||
          diag.type === "match_table"
        ) {
          w += 1.5 + diag.rows.length * 1.05;
        } else {
          w += 5.4;
        }
      }
    }
    for (const item of block.items) {
      w += estimateSingleQuestionWeight(item.question, includeAnswers, false);
    }
    return w;
  }

  return estimateSingleQuestionWeight(block.question, includeAnswers, true);
}

function countQuestionsInBlocks(blocks: McqBoardBlock[]): number {
  return blocks.reduce(
    (sum, b) => sum + (b.kind === "shared_group" ? b.items.length : 1),
    0
  );
}

function getQuestionRange(
  blocks: McqBoardBlock[]
): [number | null, number | null] {
  let first: number | null = null;
  let last: number | null = null;
  for (const b of blocks) {
    if (b.kind === "shared_group") {
      for (const it of b.items) {
        if (first === null) first = it.displayNumber;
        last = it.displayNumber;
      }
    } else {
      if (first === null) first = b.displayNumber;
      last = b.displayNumber;
    }
  }
  return [first, last];
}

/**
 * Splits a single page's blocks into Left and Right columns so both columns have
 * near-equal visual height without ever breaking a shared-stem group.
 */
function splitPageIntoBalancedColumns(
  blocks: McqBoardBlock[],
  weights: number[]
): {
  leftColumn: McqBoardBlock[];
  rightColumn: McqBoardBlock[];
  leftWeight: number;
  rightWeight: number;
} {
  if (blocks.length === 0) {
    return { leftColumn: [], rightColumn: [], leftWeight: 0, rightWeight: 0 };
  }
  if (blocks.length === 1) {
    return {
      leftColumn: blocks,
      rightColumn: [],
      leftWeight: weights[0],
      rightWeight: 0,
    };
  }

  const total = weights.reduce((a, b) => a + b, 0);
  let bestSplit = 1;
  let bestDiff = Number.POSITIVE_INFINITY;
  let running = 0;

  // Prefer slight left-column heaviness (authentic board exam look) over right-column overflow
  for (let i = 1; i < blocks.length; i++) {
    running += weights[i - 1];
    const right = total - running;
    const diff = Math.abs(running - right) + (right > running ? 0.5 : 0);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestSplit = i;
    }
  }

  const leftColumn = blocks.slice(0, bestSplit);
  const rightColumn = blocks.slice(bestSplit);
  const leftWeight = weights.slice(0, bestSplit).reduce((a, b) => a + b, 0);
  const rightWeight = weights.slice(bestSplit).reduce((a, b) => a + b, 0);

  return { leftColumn, rightColumn, leftWeight, rightWeight };
}

/**
 * Authentic HSC Board 1-Sheet Double-Sided A4 Portrait 2-Column MCQ Paginator:
 * - Page 1: Full-width board header + balanced 2-col body (typically Q1–Q11 for 25 MCQs)
 * - Page 2: No header + balanced 2-col body (typically Q12–Q25 for 25 MCQs)
 * - For <= 25 MCQs (student copy): GUARANTEES at most 2 A4 Portrait pages (0 Page 3, 0 blank pages).
 * - For small sets (5–12 MCQs): fits cleanly on 1 A4 Portrait page.
 */
export function paginateMcqBoard2Page(
  questions: ViewerQuestionItem[],
  options?: { includeAnswers?: boolean; isEnglish?: boolean }
): { pages: McqBoardPage[] } {
  const includeAnswers = Boolean(options?.includeAnswers);
  const isEnglish = Boolean(options?.isEnglish);
  const blocks = buildMcqBoardBlocks(questions, isEnglish);
  const weights = blocks.map((b) => estimateMcqBlockWeight(b, includeAnswers));
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  // Visual height budget per column (in line-units at ~8.8pt compact board typography):
  // Page 1 has compact full-width board header (~22% of A4 height) -> ~43 units per col (~86 total)
  // Page 2+ has NO header -> ~52 units per col (~104 total)
  // Natural ratio: 86 / (86 + 104) = 45.3% on Page 1 (~11-12 MCQs), 54.7% on Page 2 (~13-14 MCQs).
  const PAGE1_COL_CAP = 43;
  const PAGE_NEXT_COL_CAP = 52;
  const PAGE1_TOTAL_CAP = PAGE1_COL_CAP * 2;
  const PAGE_NEXT_TOTAL_CAP = PAGE_NEXT_COL_CAP * 2;

  const pageBlockGroups: Array<{ blocks: McqBoardBlock[]; weights: number[] }> = [];

  if (blocks.length === 0) {
    pageBlockGroups.push({ blocks: [], weights: [] });
  } else if (totalWeight <= PAGE1_TOTAL_CAP * 0.96 && questions.length <= 12) {
    // Small set (e.g. 5–12 MCQs): fits cleanly on 1 A4 Portrait page
    pageBlockGroups.push({ blocks, weights });
  } else if (!includeAnswers && questions.length <= 25) {
    // Authentic HSC Board 25-MCQ 1-Sheet Double-Sided Mode: EXACTLY 2 A4 Portrait pages!
    // Choose the block boundary that best equalizes Page 1 fill-% and Page 2 fill-%
    // (never capping Page 1 early and dumping 18 MCQs onto Page 2!).
    let splitIdx = 1;
    let bestScore = Number.POSITIVE_INFINITY;
    let acc = 0;

    for (let i = 1; i < blocks.length; i++) {
      acc += weights[i - 1];
      const rem = totalWeight - acc;
      const p1Ratio = acc / PAGE1_TOTAL_CAP;
      const p2Ratio = rem / PAGE_NEXT_TOTAL_CAP;
      // Minimize fill-% difference between Page 1 & Page 2 + mild target-ratio guidance
      const targetRatio = BOARD_LAYOUT_CONFIG.mcq.page1CapacityRatio;
      const shareErr = Math.abs(acc / totalWeight - targetRatio);
      const balanceErr = Math.abs(p1Ratio - p2Ratio);
      const score = balanceErr + shareErr * 0.5;
      if (score < bestScore) {
        bestScore = score;
        splitIdx = i;
      }
    }

    pageBlockGroups.push({
      blocks: blocks.slice(0, splitIdx),
      weights: weights.slice(0, splitIdx),
    });
    pageBlockGroups.push({
      blocks: blocks.slice(splitIdx),
      weights: weights.slice(splitIdx),
    });
  } else {
    // Dynamic multi-page mode (30+ MCQs or teacher copy with explanations)
    let curBlocks: McqBoardBlock[] = [];
    let curWeights: number[] = [];
    let curSum = 0;

    for (let i = 0; i < blocks.length; i++) {
      const cap =
        pageBlockGroups.length === 0 ? PAGE1_TOTAL_CAP : PAGE_NEXT_TOTAL_CAP;
      if (curBlocks.length > 0 && curSum + weights[i] > cap) {
        pageBlockGroups.push({ blocks: curBlocks, weights: curWeights });
        curBlocks = [];
        curWeights = [];
        curSum = 0;
      }
      curBlocks.push(blocks[i]);
      curWeights.push(weights[i]);
      curSum += weights[i];
    }
    if (curBlocks.length > 0) {
      pageBlockGroups.push({ blocks: curBlocks, weights: curWeights });
    }
  }

  const pages: McqBoardPage[] = pageBlockGroups.map((grp, idx) => {
    const pageNumber = idx + 1;
    const colCap = pageNumber === 1 ? PAGE1_COL_CAP : PAGE_NEXT_COL_CAP;
    const { leftColumn, rightColumn, leftWeight, rightWeight } =
      splitPageIntoBalancedColumns(grp.blocks, grp.weights);
    const [firstQuestionNumber, lastQuestionNumber] = getQuestionRange(grp.blocks);

    return {
      pageNumber,
      leftColumn,
      rightColumn,
      leftWeight,
      rightWeight,
      leftFillPercent: Math.min(100, Math.round((leftWeight / colCap) * 100)),
      rightFillPercent: Math.min(100, Math.round((rightWeight / colCap) * 100)),
      totalQuestions: countQuestionsInBlocks(grp.blocks),
      firstQuestionNumber,
      lastQuestionNumber,
    };
  });

  return { pages };
}
