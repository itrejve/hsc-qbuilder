"use client";

import {
  AlertTriangle,
  ArrowUpDown,
  Award,
  CheckCircle2,
  Layers,
  ListChecks,
  Shuffle,
} from "lucide-react";
import type {
  ChapterDistributionEntry,
  CqStructureType,
  HigherMathSection,
  HscPaperPattern,
} from "@/lib/config/hsc-pattern";
import {
  DIAGRAM_MODES,
  DIAGRAM_MODE_LABELS_BN,
  DIFFICULTY_TIERS,
  DIFFICULTY_TIER_LABELS_BN,
  STYLE_TAGS,
  STYLE_TAG_LABELS_BN,
  type CqSlotConfig,
  type CqSubpartDifficulties,
  type DiagramMode,
  type DifficultyTier,
  type FormatType,
  type McqOrderMode,
  type StyleTag,
} from "@/lib/types/question";

export interface McqMixerState {
  total: number;
  easy: number;
  medium: number;
  hard_unconventional: number;
  order_mode: McqOrderMode;
}

export interface CqMixerState {
  total: number;
  cq_structure: CqStructureType;
  per_subpart_difficulty: boolean;
  slots: CqSlotConfig[];
}

export interface ChapterDistributionRow {
  chapterNumber: number;
  count: number;
  difficulty_tier: DifficultyTier;
  style_tag: StyleTag;
  section?: HigherMathSection;
}

interface MixersSectionProps {
  pattern: HscPaperPattern;
  formatType: FormatType;
  maxMcq: number;
  maxCq: number;
  mcq: McqMixerState;
  cq: CqMixerState;
  diagramMode: DiagramMode;
  boardMcqPattern: boolean;
  allowTables: boolean;
  chapterDist: ChapterDistributionRow[];
  parsedNotePlan: ChapterDistributionEntry[];
  onChangeMcq: (next: McqMixerState) => void;
  onChangeCq: (next: CqMixerState) => void;
  onChangeDiagramMode: (next: DiagramMode) => void;
  onChangeBoardMcqPattern: (next: boolean) => void;
  onChangeAllowTables: (next: boolean) => void;
  onChangeChapterDist: (next: ChapterDistributionRow[]) => void;
  onApplyBoardPreset: () => void;
}

const DEFAULT_SUBPARTS_4: CqSubpartDifficulties = {
  ko: "easy",
  kho: "medium",
  go: "medium",
  gho: "hard_unconventional",
};

const DEFAULT_SUBPARTS_3: CqSubpartDifficulties = {
  ko: "easy",
  kho: "medium",
  go: "hard_unconventional",
};

export function computePresetCounts(
  total: number,
  ratios: readonly [number, number, number]
): { easy: number; medium: number; hard_unconventional: number } {
  const safeTotal = Math.max(1, total);
  const easy = Math.round((safeTotal * ratios[0]) / 100);
  const medium = Math.round((safeTotal * ratios[1]) / 100);
  const hard = safeTotal - easy - medium;
  if (hard >= 0) {
    return { easy, medium, hard_unconventional: hard };
  }
  return {
    easy,
    medium: Math.max(0, medium + hard),
    hard_unconventional: 0,
  };
}

export function buildDefaultCqSlots(
  count: number,
  existing: CqSlotConfig[] = [],
  options?: { isHigherMath?: boolean; cqStructure?: CqStructureType }
): CqSlotConfig[] {
  const isHigherMath = options?.isHigherMath ?? false;
  const cqStructure = options?.cqStructure ?? "4_parts";
  const half = Math.ceil(count / 2);
  const slots: CqSlotConfig[] = [];

  for (let i = 0; i < count; i++) {
    const prev = existing[i];
    const defaultSection: HigherMathSection | undefined = isHigherMath
      ? i < half
        ? "ক-বিভাগ"
        : "খ-বিভাগ"
      : undefined;

    if (prev) {
      slots.push({
        ...prev,
        slot_number: i + 1,
        section: isHigherMath ? (prev.section ?? defaultSection) : undefined,
      });
    } else {
      const defaultDifficulty: DifficultyTier =
        i % 3 === 0 ? "easy" : i % 3 === 1 ? "medium" : "hard_unconventional";
      const defaultStyle: StyleTag =
        i % 3 === 2 ? "unconventional" : "standard";
      slots.push({
        slot_number: i + 1,
        difficulty_tier: defaultDifficulty,
        style_tag: defaultStyle,
        section: defaultSection,
        subparts:
          cqStructure === "3_parts"
            ? { ...DEFAULT_SUBPARTS_3 }
            : { ...DEFAULT_SUBPARTS_4 },
      });
    }
  }
  return slots;
}

export function MixersSection({
  pattern,
  formatType,
  maxMcq,
  maxCq,
  mcq,
  cq,
  diagramMode,
  boardMcqPattern,
  allowTables,
  chapterDist,
  parsedNotePlan,
  onChangeMcq,
  onChangeCq,
  onChangeDiagramMode,
  onChangeBoardMcqPattern,
  onChangeAllowTables,
  onChangeChapterDist,
  onApplyBoardPreset,
}: MixersSectionProps) {
  const showMcq =
    pattern.has_omr_mcq && (formatType === "MCQ" || formatType === "MIXED");
  const showCq =
    pattern.has_cq && (formatType === "CQ" || formatType === "MIXED");

  if (!showMcq && !showCq) {
    return null;
  }

  const effectiveMaxMcq = Math.min(
    maxMcq,
    Math.max(pattern.board_mcq_count, 10)
  );
  const effectiveMaxCq = Math.min(
    maxCq,
    Math.max(pattern.board_cq_count, 3)
  );

  const mcqSum = mcq.easy + mcq.medium + mcq.hard_unconventional;
  const mcqMatched =
    mcqSum === mcq.total && mcq.total >= 1 && mcq.total <= effectiveMaxMcq;

  const isThreeParts = cq.cq_structure === "3_parts";

  return (
    <div className="space-y-6">
      {/* 1-Click HSC Board Standard Preset Banner */}
      {pattern.board_mcq_count > 0 && pattern.board_cq_count > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 px-5 py-3.5">
          <div className="flex items-start gap-2.5">
            <Award
              className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
            <div className="text-xs sm:text-sm text-emerald-950">
              <p className="font-bold">
                HSC বোর্ড স্ট্যান্ডার্ড মানবণ্টন ({pattern.paper_subject}):{" "}
                {pattern.board_mcq_count} MCQ / {pattern.board_cq_count} CQ (উত্তর{" "}
                {pattern.board_cq_answer_count}টি)
              </p>
              <p className="text-xs text-emerald-800">
                চাইলে ১ ক্লিকে পূর্ণ বোর্ড স্ট্যান্ডার্ড সেট করুন, অথবা ছোট ক্লাস
                টেস্টের জন্য ৫/১০টি MCQ বা ১–২টি CQ নির্বাচন করুন।
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onApplyBoardPreset}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800"
          >
            <Award className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              বোর্ড স্ট্যান্ডার্ড ({pattern.board_mcq_count} MCQ /{" "}
              {pattern.board_cq_count} CQ)
            </span>
          </button>
        </div>
      )}

      {/* MCQ Mixer */}
      {showMcq && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <ListChecks
                className="h-5 w-5 text-emerald-700"
                aria-hidden="true"
              />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  MCQ কাঠিন্য মিক্সার (সর্বোচ্চ {effectiveMaxMcq}টি)
                </h2>
                <p className="text-xs text-slate-500">
                  সহজ, মধ্যম ও কঠিন/অগতানুগতিক প্রশ্নের নিখুঁত অনুপাত নির্ধারণ করুন।
                </p>
              </div>
            </div>

            <div
              className={
                mcqMatched
                  ? "inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800"
                  : "inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3 py-1 text-xs font-semibold text-red-700"
              }
            >
              {mcqMatched ? (
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                যোগফল: {mcqSum} / মোট {mcq.total}
              </span>
            </div>
          </div>

          {/* Quick presets */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-600">
              ১-ক্লিক কুইক প্রিসেট:
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  onChangeMcq({
                    ...mcq,
                    ...computePresetCounts(mcq.total, [30, 40, 30]),
                  })
                }
                className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-800"
              >
                বোর্ড ব্যালান্সড (৩০/৪০/৩০)
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeMcq({
                    ...mcq,
                    ...computePresetCounts(mcq.total, [50, 40, 10]),
                  })
                }
                className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-800"
              >
                বেসিক রিভিশন (৫০/৪০/১০)
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangeMcq({
                    ...mcq,
                    ...computePresetCounts(mcq.total, [10, 30, 60]),
                  })
                }
                className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-800"
              >
                চ্যালেঞ্জ/অ্যাডমিশন (১০/৩০/৬০)
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-4">
            <div>
              <label
                htmlFor="mcq-total"
                className="block text-xs font-semibold text-slate-700"
              >
                মোট MCQ (১–{effectiveMaxMcq})
              </label>
              <input
                id="mcq-total"
                type="number"
                min={1}
                max={effectiveMaxMcq}
                value={mcq.total}
                onChange={(e) => {
                  const nextTotal = Math.max(
                    1,
                    Math.min(effectiveMaxMcq, Number(e.target.value) || 1)
                  );
                  onChangeMcq({
                    ...mcq,
                    total: nextTotal,
                    ...computePresetCounts(nextTotal, [30, 40, 30]),
                  });
                }}
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <div>
              <label
                htmlFor="mcq-easy"
                className="block text-xs font-semibold text-emerald-700"
              >
                সহজ (easy)
              </label>
              <input
                id="mcq-easy"
                type="number"
                min={0}
                max={effectiveMaxMcq}
                value={mcq.easy}
                onChange={(e) =>
                  onChangeMcq({
                    ...mcq,
                    easy: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <div>
              <label
                htmlFor="mcq-medium"
                className="block text-xs font-semibold text-amber-700"
              >
                মধ্যম (medium)
              </label>
              <input
                id="mcq-medium"
                type="number"
                min={0}
                max={effectiveMaxMcq}
                value={mcq.medium}
                onChange={(e) =>
                  onChangeMcq({
                    ...mcq,
                    medium: Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>

            <div>
              <label
                htmlFor="mcq-hard"
                className="block text-xs font-semibold text-rose-700"
              >
                কঠিন / অগতানুগতিক
              </label>
              <input
                id="mcq-hard"
                type="number"
                min={0}
                max={effectiveMaxMcq}
                value={mcq.hard_unconventional}
                onChange={(e) =>
                  onChangeMcq({
                    ...mcq,
                    hard_unconventional: Math.max(
                      0,
                      Number(e.target.value) || 0
                    ),
                  })
                }
                className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </div>
          </div>

          {!mcqMatched && (
            <p className="text-xs font-medium text-red-600">
              সহজ + মধ্যম + কঠিন প্রশ্নের যোগফল ({mcqSum}) অবশ্যই মোট MCQ সংখ্যার (
              {mcq.total}) সমান হতে হবে।
            </p>
          )}

          {/* Order toggle */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs font-semibold text-slate-600">
              প্রশ্নের ক্রম:
            </span>
            <button
              type="button"
              onClick={() =>
                onChangeMcq({ ...mcq, order_mode: "easy_to_hard" })
              }
              className={
                mcq.order_mode === "easy_to_hard"
                  ? "inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                  : "inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              }
            >
              <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
              <span>সহজ → কঠিন ক্রমে</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeMcq({ ...mcq, order_mode: "shuffle" })}
              className={
                mcq.order_mode === "shuffle"
                  ? "inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                  : "inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              }
            >
              <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>এলোমেলো মিক্স (Shuffle)</span>
            </button>
          </div>

          {/* HSC Board MCQ Pattern Toggle */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5">
            <label className="flex cursor-pointer items-start gap-2.5 text-xs sm:text-sm text-slate-800">
              <input
                type="checkbox"
                checked={boardMcqPattern}
                onChange={(e) => onChangeBoardMcqPattern(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
              />
              <span>
                <strong className="font-semibold text-emerald-950">
                  HSC বোর্ড MCQ প্যাটার্ন চালু রাখো
                </strong>{" "}
                <span className="block text-xs text-slate-600">
                  সাধারণ একক MCQ-এর পাশাপাশি বহুপদী সমাপ্তিসূচক (i, ii, iii —
                  ~১৫–২০%) এবং অভিন্ন তথ্যভিত্তিক গ্রুপ (কমপক্ষে ২টি উদ্দীপক →
                  মোট ৪টি প্রশ্ন) স্বয়ংক্রিয়ভাবে যুক্ত হবে।
                </span>
              </span>
            </label>
          </div>
        </section>
      )}

      {/* Explicit Diagram & Data Table Control */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            ডায়াগ্রাম / চিত্র ও ডেটা টেবিল নিয়ন্ত্রণ
          </h3>
          <p className="text-xs text-slate-500">
            ডিফল্টভাবে শুধু MCQ ফরম্যাটে কোনো চিত্র যুক্ত হয় না, এবং CQ/মিশ্র
            ফরম্যাটে কেবল CQ-তে চিত্র থাকে।
          </p>
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          {DIAGRAM_MODES.map((mode) => {
            const active = diagramMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => onChangeDiagramMode(mode)}
                className={
                  active
                    ? "rounded-xl border-2 border-emerald-700 bg-emerald-50 px-3 py-2.5 text-left text-xs font-semibold text-emerald-950 transition"
                    : "rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-left text-xs font-medium text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50/40"
                }
              >
                {DIAGRAM_MODE_LABELS_BN[mode]}
              </button>
            );
          })}
        </div>

        <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs sm:text-sm font-medium text-slate-800">
          <input
            type="checkbox"
            checked={!allowTables}
            onChange={(e) => onChangeAllowTables(!e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
          />
          <span>
            ডেটা টেবিল ছাড়া প্রশ্ন (গণিতে ডিফল্ট চালু — অপ্রয়োজনীয় ডেটা টেবিল
            আসবে না)
          </span>
        </label>
      </section>

      {/* CQ Mixer */}
      {showCq && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Layers
                className="h-5 w-5 text-emerald-700"
                aria-hidden="true"
              />
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  CQ সৃজনশীল স্লট মিক্সার (সর্বোচ্চ {effectiveMaxCq}টি)
                </h2>
                <p className="text-xs text-slate-500">
                  প্রতিটি সৃজনশীল প্রশ্নের জন্য আলাদা কাঠিন্য ও ধরন নির্ধারণ করুন।
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="cq-total"
                className="text-xs font-semibold text-slate-700"
              >
                মোট CQ:
              </label>
              <select
                id="cq-total"
                value={cq.total}
                onChange={(e) => {
                  const nextTotal = Math.max(
                    1,
                    Math.min(effectiveMaxCq, Number(e.target.value) || 1)
                  );
                  onChangeCq({
                    ...cq,
                    total: nextTotal,
                    slots: buildDefaultCqSlots(nextTotal, cq.slots, {
                      isHigherMath: pattern.is_higher_math,
                      cqStructure: cq.cq_structure,
                    }),
                  });
                }}
                className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              >
                {Array.from({ length: effectiveMaxCq }, (_, i) => i + 1).map(
                  (n) => (
                    <option key={n} value={n}>
                      {n}টি CQ
                    </option>
                  )
                )}
              </select>
            </div>
          </div>

          {/* Higher Math special notice + 3-part / 4-part structure selector */}
          {pattern.is_higher_math && pattern.higher_math_sections && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 space-y-3">
              <div className="space-y-1 text-xs sm:text-sm text-indigo-950">
                <p className="font-bold">
                  উচ্চতর গণিত বিভাগীয় নির্দেশনা:{" "}
                  {pattern.higher_math_sections.instruction}
                </p>
                <p className="text-xs text-indigo-800">
                  <strong>ক-বিভাগ:</strong> {pattern.higher_math_sections.ka} •{" "}
                  <strong>খ-বিভাগ:</strong> {pattern.higher_math_sections.kha}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-indigo-900">
                  CQ কাঠামো:
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onChangeCq({ ...cq, cq_structure: "3_parts" })
                  }
                  className={
                    isThreeParts
                      ? "rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white"
                      : "rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-medium text-indigo-900 hover:bg-indigo-100"
                  }
                >
                  ৩-অংশ: ক(২), খ(৪), গ(৪) — গণিত ডিফল্ট
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeCq({ ...cq, cq_structure: "4_parts" })
                  }
                  className={
                    !isThreeParts
                      ? "rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white"
                      : "rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-xs font-medium text-indigo-900 hover:bg-indigo-100"
                  }
                >
                  ৪-অংশ: ক(১), খ(২), গ(৩), ঘ(৪)
                </button>
              </div>
            </div>
          )}

          {/* Optional Chapter-by-Chapter CQ Distribution Builder */}
          {pattern.chapters && pattern.chapters.length > 1 && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    অধ্যায়ভিত্তিক CQ বণ্টন (ঐচ্ছিক)
                  </h3>
                  <p className="text-xs text-slate-500">
                    প্রতিটি অধ্যায় থেকে কয়টি CQ এবং কী কাঠিন্যে চান তা সরাসরি
                    সেট করুন (সব ০ রাখলে স্বয়ংক্রিয়ভাবে সুষম বণ্টন হবে)।
                  </p>
                </div>
                {(() => {
                  const sum = chapterDist.reduce((acc, r) => acc + r.count, 0);
                  if (sum === 0) return null;
                  const matched = sum === cq.total;
                  return (
                    <span
                      className={
                        matched
                          ? "rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800"
                          : "rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800"
                      }
                    >
                      নির্বাচিত: {sum} / মোট {cq.total} CQ
                    </span>
                  );
                })()}
              </div>

              {parsedNotePlan.length > 0 && (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-2 space-y-1.5">
                  <p className="text-xs font-semibold text-emerald-900">
                    নোট/নির্দেশনা থেকে শনাক্তকৃত CQ প্ল্যান (মোট{" "}
                    {parsedNotePlan.reduce((a, b) => a + b.count, 0)}টি CQ):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {parsedNotePlan.map((entry, eIdx) => (
                      <span
                        key={`${entry.chapterNumber}-${entry.section ?? "s"}-${eIdx}`}
                        className="inline-flex items-center rounded-full border border-emerald-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-emerald-900"
                      >
                        {entry.section ? `${entry.section} • ` : ""}
                        অধ্যায় {entry.chapterNumber}: {entry.count}টি
                        {entry.difficulty_tier
                          ? ` (${DIFFICULTY_TIER_LABELS_BN[entry.difficulty_tier]})`
                          : ""}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid gap-2 sm:grid-cols-2">
                {pattern.chapters.map((ch) => {
                  const existing = chapterDist.find(
                    (r) => r.chapterNumber === ch.number
                  ) ?? {
                    chapterNumber: ch.number,
                    count: 0,
                    difficulty_tier: "medium" as DifficultyTier,
                    style_tag: "standard" as StyleTag,
                    section: ch.section,
                  };

                  const updateRow = (patch: Partial<ChapterDistributionRow>) => {
                    const updated = { ...existing, ...patch };
                    const others = chapterDist.filter(
                      (r) => r.chapterNumber !== ch.number
                    );
                    onChangeChapterDist(
                      updated.count > 0 ? [...others, updated] : others
                    );
                  };

                  return (
                    <div
                      key={ch.number}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2"
                    >
                      <span className="text-xs font-medium text-slate-800 flex-1 min-w-[140px]">
                        {ch.name}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          max={cq.total}
                          aria-label={`${ch.name} CQ সংখ্যা`}
                          value={existing.count}
                          onChange={(e) =>
                            updateRow({
                              count: Math.max(
                                0,
                                Math.min(cq.total, Number(e.target.value) || 0)
                              ),
                            })
                          }
                          className="w-14 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center text-xs font-semibold text-slate-900 focus:border-emerald-600 focus:outline-none"
                        />
                        {existing.count > 0 && pattern.is_higher_math && (
                          <select
                            aria-label={`${ch.name} বিভাগ`}
                            value={existing.section ?? ch.section ?? "ক-বিভাগ"}
                            onChange={(e) =>
                              updateRow({
                                section: e.target.value as HigherMathSection,
                              })
                            }
                            className="rounded-lg border border-indigo-300 bg-indigo-50/60 px-2 py-1 text-xs font-semibold text-indigo-900 focus:border-indigo-600 focus:outline-none"
                          >
                            <option value="ক-বিভাগ">ক-বিভাগ</option>
                            <option value="খ-বিভাগ">খ-বিভাগ</option>
                          </select>
                        )}
                        {existing.count > 0 && (
                          <select
                            aria-label={`${ch.name} কাঠিন্য`}
                            value={existing.difficulty_tier}
                            onChange={(e) => {
                              const nextDiff = e.target.value as DifficultyTier;
                              updateRow({
                                difficulty_tier: nextDiff,
                                style_tag:
                                  nextDiff === "hard_unconventional"
                                    ? "unconventional"
                                    : "standard",
                              });
                            }}
                            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 focus:border-emerald-600 focus:outline-none"
                          >
                            {DIFFICULTY_TIERS.map((tier) => (
                              <option key={tier} value={tier}>
                                {DIFFICULTY_TIER_LABELS_BN[tier]}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-800">
            <input
              type="checkbox"
              checked={cq.per_subpart_difficulty}
              onChange={(e) => {
                const enabled = e.target.checked;
                onChangeCq({
                  ...cq,
                  per_subpart_difficulty: enabled,
                  slots: cq.slots.map((slot) => ({
                    ...slot,
                    subparts:
                      slot.subparts ??
                      (isThreeParts
                        ? { ...DEFAULT_SUBPARTS_3 }
                        : { ...DEFAULT_SUBPARTS_4 }),
                  })),
                });
              }}
              className="h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
            />
            <span>
              {isThreeParts
                ? "ভেতরের ক–গ আলাদাভাবে সেট করো"
                : "ভেতরের ক–ঘ আলাদাভাবে সেট করো"}
            </span>
          </label>

          <div className="grid gap-4">
            {cq.slots.map((slot, idx) => (
              <div
                key={slot.slot_number}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center rounded-lg bg-emerald-700 px-2.5 py-1 text-xs font-bold text-white">
                    CQ-{slot.slot_number}
                  </span>

                  {pattern.is_higher_math && (
                    <div className="flex items-center gap-2">
                      <label
                        htmlFor={`cq-${slot.slot_number}-section`}
                        className="text-xs font-semibold text-indigo-900"
                      >
                        বিভাগ:
                      </label>
                      <select
                        id={`cq-${slot.slot_number}-section`}
                        value={slot.section ?? "ক-বিভাগ"}
                        onChange={(e) => {
                          const nextSlots = [...cq.slots];
                          nextSlots[idx] = {
                            ...slot,
                            section: e.target.value as HigherMathSection,
                          };
                          onChangeCq({ ...cq, slots: nextSlots });
                        }}
                        className="rounded-lg border border-indigo-300 bg-white px-2.5 py-1 text-xs font-semibold text-indigo-900 focus:border-indigo-600 focus:outline-none"
                      >
                        <option value="ক-বিভাগ">ক-বিভাগ</option>
                        <option value="খ-বিভাগ">খ-বিভাগ</option>
                      </select>
                    </div>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor={`cq-${slot.slot_number}-diff`}
                      className="block text-xs font-semibold text-slate-700"
                    >
                      কাঠিন্যের স্তর (difficulty_tier)
                    </label>
                    <select
                      id={`cq-${slot.slot_number}-diff`}
                      value={slot.difficulty_tier}
                      onChange={(e) => {
                        const nextSlots = [...cq.slots];
                        nextSlots[idx] = {
                          ...slot,
                          difficulty_tier: e.target.value as DifficultyTier,
                        };
                        onChangeCq({ ...cq, slots: nextSlots });
                      }}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                    >
                      {DIFFICULTY_TIERS.map((tier) => (
                        <option key={tier} value={tier}>
                          {DIFFICULTY_TIER_LABELS_BN[tier]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor={`cq-${slot.slot_number}-style`}
                      className="block text-xs font-semibold text-slate-700"
                    >
                      প্রশ্নের ধরন (style_tag)
                    </label>
                    <select
                      id={`cq-${slot.slot_number}-style`}
                      value={slot.style_tag}
                      onChange={(e) => {
                        const nextSlots = [...cq.slots];
                        nextSlots[idx] = {
                          ...slot,
                          style_tag: e.target.value as StyleTag,
                        };
                        onChangeCq({ ...cq, slots: nextSlots });
                      }}
                      className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                    >
                      {STYLE_TAGS.map((tag) => (
                        <option key={tag} value={tag}>
                          {STYLE_TAG_LABELS_BN[tag]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {cq.per_subpart_difficulty && (
                  <div
                    className={
                      isThreeParts
                        ? "grid gap-3 border-t border-slate-200 pt-3 sm:grid-cols-3"
                        : "grid gap-3 border-t border-slate-200 pt-3 sm:grid-cols-4"
                    }
                  >
                    {(isThreeParts
                      ? ([
                          { key: "ko", label: "ক (২ নম্বর)" },
                          { key: "kho", label: "খ (৪ নম্বর)" },
                          { key: "go", label: "গ (৪ নম্বর)" },
                        ] as const)
                      : ([
                          { key: "ko", label: "ক (১ নম্বর)" },
                          { key: "kho", label: "খ (২ নম্বর)" },
                          { key: "go", label: "গ (৩ নম্বর)" },
                          { key: "gho", label: "ঘ (৪ নম্বর)" },
                        ] as const)
                    ).map(({ key, label }) => {
                      const currentSubparts =
                        slot.subparts ??
                        (isThreeParts ? DEFAULT_SUBPARTS_3 : DEFAULT_SUBPARTS_4);
                      const currentVal = currentSubparts[key] ?? "medium";
                      return (
                        <div key={key}>
                          <label
                            htmlFor={`cq-${slot.slot_number}-${key}`}
                            className="block text-xs font-medium text-slate-600"
                          >
                            {label}
                          </label>
                          <select
                            id={`cq-${slot.slot_number}-${key}`}
                            value={currentVal}
                            onChange={(e) => {
                              const nextSlots = [...cq.slots];
                              nextSlots[idx] = {
                                ...slot,
                                subparts: {
                                  ...currentSubparts,
                                  [key]: e.target.value as DifficultyTier,
                                },
                              };
                              onChangeCq({ ...cq, slots: nextSlots });
                            }}
                            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                          >
                            {DIFFICULTY_TIERS.map((tier) => (
                              <option key={tier} value={tier}>
                                {DIFFICULTY_TIER_LABELS_BN[tier]}
                              </option>
                            ))}
                          </select>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
