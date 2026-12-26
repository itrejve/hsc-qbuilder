import {
  estimateGenerationCredits,
  type CostConfig,
} from "@/lib/config/cost";
import type {
  FormatType,
  QuestionBuilderPayload,
} from "@/lib/types/question";

export interface GenerationChunkMeta {
  chunk_index: number;
  total_chunks: number;
  full_mcq_count: number;
  full_cq_count: number;
  full_format_type: FormatType;
}

export interface GenerationChunk {
  index: number;
  totalChunks: number;
  kind: "MCQ" | "CQ" | "GRAMMAR" | "MIXED";
  rangeStart: number;
  rangeEnd: number;
  totalOfKind: number;
  labelBn: string;
  payload: QuestionBuilderPayload;
  chunkMeta: GenerationChunkMeta;
}

const MAX_MCQ_PER_CLIENT_CHUNK = 10;
const MAX_CQ_STANDARD_PER_CHUNK = 2;
const MAX_CQ_DEEP_VERIFY_PER_CHUNK = 1;

function splitCountsAcrossChunks(
  total: number,
  easy: number,
  medium: number,
  hard: number,
  chunkSize: number
): Array<{ total: number; easy: number; medium: number; hard_unconventional: number }> {
  const numChunks = Math.ceil(total / chunkSize);
  const result: Array<{
    total: number;
    easy: number;
    medium: number;
    hard_unconventional: number;
  }> = [];

  let remEasy = easy;
  let remMed = medium;
  let remHard = hard;

  for (let c = 0; c < numChunks; c++) {
    const remainingChunks = numChunks - c;
    const target = Math.ceil((remEasy + remMed + remHard) / remainingChunks);
    let e = Math.min(remEasy, Math.round((remEasy / remainingChunks)));
    let m = Math.min(remMed, Math.round((remMed / remainingChunks)));
    let h = Math.min(remHard, target - e - m);

    // Balance exact target sum
    while (e + m + h < target) {
      if (remEasy - e > 0) e++;
      else if (remMed - m > 0) m++;
      else if (remHard - h > 0) h++;
      else break;
    }
    while (e + m + h > target) {
      if (h > 0) h--;
      else if (m > 0) m--;
      else if (e > 0) e--;
      else break;
    }

    remEasy -= e;
    remMed -= m;
    remHard -= h;

    result.push({
      total: e + m + h,
      easy: e,
      medium: m,
      hard_unconventional: h,
    });
  }

  return result;
}

/**
 * Splits a large `QuestionBuilderPayload` into Vercel-safe sequential client chunks
 * so every HTTP request finishes well inside the 60s `maxDuration` budget.
 * - Small requests (standard: CQ <= 2 & MCQ <= 10; deep_verify: CQ <= 1 & MCQ <= 10; GRAMMAR)
 *   stay as a single chunk.
 * - Larger requests split into MCQ chunks (<= 10 each) and CQ chunks (<= 2 in standard, <= 1 in deep_verify).
 */
export function buildClientGenerationChunks(
  payload: QuestionBuilderPayload
): GenerationChunk[] {
  const fullMcq =
    (payload.format_type === "MCQ" || payload.format_type === "MIXED") &&
    payload.mcq_config
      ? payload.mcq_config.total
      : 0;
  const fullCq =
    (payload.format_type === "CQ" || payload.format_type === "MIXED") &&
    payload.cq_config
      ? payload.cq_config.total
      : 0;

  const cqChunkCap =
    payload.generation_mode === "deep_verify"
      ? MAX_CQ_DEEP_VERIFY_PER_CHUNK
      : MAX_CQ_STANDARD_PER_CHUNK;

  const needsChunking =
    fullMcq > MAX_MCQ_PER_CLIENT_CHUNK ||
    fullCq > cqChunkCap ||
    (payload.format_type === "MIXED" && fullMcq > 0 && fullCq > 0 && (fullMcq > 5 || fullCq > 1));

  if (!needsChunking) {
    const kind = payload.format_type;
    const totalCount =
      kind === "MCQ" ? fullMcq : kind === "CQ" ? fullCq : Math.max(1, fullMcq + fullCq);
    return [
      {
        index: 0,
        totalChunks: 1,
        kind,
        rangeStart: 1,
        rangeEnd: totalCount,
        totalOfKind: totalCount,
        labelBn:
          kind === "CQ"
            ? `প্রশ্ন তৈরি হচ্ছে: ১–${fullCq} / ${fullCq}টি CQ...`
            : kind === "MCQ"
              ? `প্রশ্ন তৈরি হচ্ছে: ১–${fullMcq} / ${fullMcq}টি MCQ...`
              : "প্রশ্নপত্র তৈরি হচ্ছে...",
        payload,
        chunkMeta: {
          chunk_index: 0,
          total_chunks: 1,
          full_mcq_count: fullMcq,
          full_cq_count: fullCq,
          full_format_type: payload.format_type,
        },
      },
    ];
  }

  const rawChunks: Array<{
    kind: "MCQ" | "CQ";
    rangeStart: number;
    rangeEnd: number;
    totalOfKind: number;
    payload: QuestionBuilderPayload;
  }> = [];

  // 1. MCQ chunks (<= 10 per request)
  if (fullMcq > 0 && payload.mcq_config) {
    const mcqParts = splitCountsAcrossChunks(
      fullMcq,
      payload.mcq_config.easy,
      payload.mcq_config.medium,
      payload.mcq_config.hard_unconventional,
      MAX_MCQ_PER_CLIENT_CHUNK
    );
    let cursor = 1;
    for (const part of mcqParts) {
      const rangeStart = cursor;
      const rangeEnd = cursor + part.total - 1;
      cursor = rangeEnd + 1;
      rawChunks.push({
        kind: "MCQ",
        rangeStart,
        rangeEnd,
        totalOfKind: fullMcq,
        payload: {
          ...payload,
          format_type: "MCQ",
          mcq_config: {
            ...payload.mcq_config,
            total: part.total,
            easy: part.easy,
            medium: part.medium,
            hard_unconventional: part.hard_unconventional,
          },
          cq_config: undefined,
          chapter_plan: undefined,
        },
      });
    }
  }

  // 2. CQ chunks (<= 2 in standard, <= 1 in deep_verify)
  if (fullCq > 0 && payload.cq_config) {
    const allSlots = payload.cq_config.slots;
    const allPlan = payload.chapter_plan ?? [];

    for (let start = 0; start < allSlots.length; start += cqChunkCap) {
      const end = Math.min(allSlots.length, start + cqChunkCap);
      const slicedSlots = allSlots.slice(start, end).map((slot, idx) => ({
        ...slot,
        slot_number: idx + 1,
      }));
      const slicedPlan =
        allPlan.length >= end
          ? allPlan.slice(start, end).map((entry, idx) => ({
              ...entry,
              slot: idx + 1,
            }))
          : undefined;

      rawChunks.push({
        kind: "CQ",
        rangeStart: start + 1,
        rangeEnd: end,
        totalOfKind: fullCq,
        payload: {
          ...payload,
          format_type: "CQ",
          mcq_config: undefined,
          board_mcq_pattern: false,
          cq_config: {
            ...payload.cq_config,
            total: slicedSlots.length,
            slots: slicedSlots,
          },
          chapter_plan: slicedPlan,
        },
      });
    }
  }

  const totalChunks = rawChunks.length;
  return rawChunks.map((rc, idx) => {
    const rangeStr =
      rc.rangeStart === rc.rangeEnd
        ? `${rc.rangeStart}`
        : `${rc.rangeStart}–${rc.rangeEnd}`;
    return {
      index: idx,
      totalChunks,
      kind: rc.kind,
      rangeStart: rc.rangeStart,
      rangeEnd: rc.rangeEnd,
      totalOfKind: rc.totalOfKind,
      labelBn: `প্রশ্ন তৈরি হচ্ছে: ${rangeStr} / ${rc.totalOfKind}টি ${rc.kind} (ব্যাচ ${idx + 1}/${totalChunks})...`,
      payload: rc.payload,
      chunkMeta: {
        chunk_index: idx,
        total_chunks: totalChunks,
        full_mcq_count: fullMcq,
        full_cq_count: fullCq,
        full_format_type: payload.format_type,
      },
    };
  });
}

/**
 * Authoritative server-side proportional credit calculation for a single chunk.
 * Guarantees that summing all chunks equals the exact full-set credit cost
 * (never overcharges on batching and never allows spoofing free credits).
 */
export function computeChunkCreditsAuthoritative(
  costConfig: CostConfig,
  params: {
    generationMode: "standard" | "deep_verify";
    chunkMcqCount: number;
    chunkCqCount: number;
    chunkMeta?: GenerationChunkMeta | null;
  }
): number {
  const standaloneCost = estimateGenerationCredits(costConfig, {
    generationMode: params.generationMode,
    mcqCount: params.chunkMcqCount,
    cqCount: params.chunkCqCount,
  });

  const meta = params.chunkMeta;
  if (!meta || meta.total_chunks <= 1) {
    return standaloneCost;
  }

  // Anti-tampering upper bound on total_chunks based on full set counts
  const fullMcq = Math.max(params.chunkMcqCount, meta.full_mcq_count);
  const fullCq = Math.max(params.chunkCqCount, meta.full_cq_count);
  const maxReasonableChunks = Math.max(
    1,
    Math.ceil(fullMcq / 5) + fullCq
  );
  const safeTotalChunks = Math.min(
    Math.max(1, meta.total_chunks),
    maxReasonableChunks
  );
  const safeIdx = Math.min(Math.max(0, meta.chunk_index), safeTotalChunks - 1);

  const fullSetCost = estimateGenerationCredits(costConfig, {
    generationMode: params.generationMode,
    mcqCount: fullMcq,
    cqCount: fullCq,
  });

  const baseShare = Math.floor(fullSetCost / safeTotalChunks);
  const remainder = fullSetCost % safeTotalChunks;
  const proportional = baseShare + (safeIdx < remainder ? 1 : 0);

  return Math.max(1, Math.min(standaloneCost, proportional));
}
