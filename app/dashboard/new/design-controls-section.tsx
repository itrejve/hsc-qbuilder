"use client";

import { BrainCircuit, ShieldBan, Sparkles } from "lucide-react";
import {
  CLUE_STEALTH_LABELS_BN,
  CLUE_STEALTH_LEVELS,
  COGNITIVE_DEPTHS,
  COGNITIVE_DEPTH_LABELS_BN,
  DISTRACTOR_STRENGTHS,
  DISTRACTOR_STRENGTH_LABELS_BN,
  FORBIDDEN_CHIPS,
  MUST_INCLUDE_CHIPS,
  NOVELTY_MODES,
  NOVELTY_MODE_LABELS_BN,
  type ClueStealth,
  type CognitiveDepth,
  type DistractorStrength,
  type NoveltyMode,
} from "@/lib/types/question";

export interface DesignControlsState {
  cognitive_depth: CognitiveDepth;
  novelty_mode: NoveltyMode;
  clue_stealth: ClueStealth;
  distractor_strength: DistractorStrength;
  must_include: string[];
  forbidden: string[];
  source_text: string;
  custom_instruction: string;
}

interface DesignControlsSectionProps {
  value: DesignControlsState;
  onChange: (next: DesignControlsState) => void;
}

export function DesignControlsSection({
  value,
  onChange,
}: DesignControlsSectionProps) {
  function toggleChip(list: string[], chip: string): string[] {
    return list.includes(chip)
      ? list.filter((item) => item !== chip)
      : [...list, chip];
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-6">
      <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
        <BrainCircuit
          className="h-5 w-5 text-emerald-700"
          aria-hidden="true"
        />
        <div>
          <h2 className="text-base font-bold text-slate-900">
            শিক্ষকের গভীর প্রশ্ন ডিজাইন কন্ট্রোলার
          </h2>
          <p className="text-xs text-slate-500">
            অগতানুগতিক, চিন্তন-উদ্দীপক ও নির্ভুল প্রশ্ন তৈরির জন্য সূক্ষ্ম
            নিয়ন্ত্রণ সেট করুন।
          </p>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="cognitive-depth"
            className="block text-sm font-medium text-slate-700"
          >
            চিন্তন গভীরতা (Cognitive Depth)
          </label>
          <select
            id="cognitive-depth"
            value={value.cognitive_depth}
            onChange={(e) =>
              onChange({
                ...value,
                cognitive_depth: e.target.value as CognitiveDepth,
              })
            }
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          >
            {COGNITIVE_DEPTHS.map((depth) => (
              <option key={depth} value={depth}>
                {COGNITIVE_DEPTH_LABELS_BN[depth]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="novelty-mode"
            className="block text-sm font-medium text-slate-700"
          >
            নতুনত্বের মাত্রা (Novelty Mode)
          </label>
          <select
            id="novelty-mode"
            value={value.novelty_mode}
            onChange={(e) =>
              onChange({
                ...value,
                novelty_mode: e.target.value as NoveltyMode,
              })
            }
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          >
            {NOVELTY_MODES.map((mode) => (
              <option key={mode} value={mode}>
                {NOVELTY_MODE_LABELS_BN[mode]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="clue-stealth"
            className="block text-sm font-medium text-slate-700"
          >
            উদ্দীপকের ক্লু-এর মাত্রা (Clue Stealth)
          </label>
          <select
            id="clue-stealth"
            value={value.clue_stealth}
            onChange={(e) =>
              onChange({
                ...value,
                clue_stealth: e.target.value as ClueStealth,
              })
            }
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          >
            {CLUE_STEALTH_LEVELS.map((level) => (
              <option key={level} value={level}>
                {CLUE_STEALTH_LABELS_BN[level]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="distractor-strength"
            className="block text-sm font-medium text-slate-700"
          >
            ডিস্ট্র্যাক্টর শক্তি (Distractor Strength)
          </label>
          <select
            id="distractor-strength"
            value={value.distractor_strength}
            onChange={(e) =>
              onChange({
                ...value,
                distractor_strength: e.target.value as DistractorStrength,
              })
            }
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          >
            {DISTRACTOR_STRENGTHS.map((strength) => (
              <option key={strength} value={strength}>
                {DISTRACTOR_STRENGTH_LABELS_BN[strength]}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Must-Include Chips */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-1.5 text-sm font-semibold text-emerald-800">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          <span>অবশ্যই যুক্ত থাকবে (Must-Include)</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {MUST_INCLUDE_CHIPS.map((chip) => {
            const active = value.must_include.includes(chip);
            return (
              <button
                key={chip}
                type="button"
                onClick={() =>
                  onChange({
                    ...value,
                    must_include: toggleChip(value.must_include, chip),
                  })
                }
                className={
                  active
                    ? "rounded-full border border-emerald-700 bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white transition"
                    : "rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50"
                }
              >
                {chip}
              </button>
            );
          })}
        </div>
      </div>

      {/* Forbidden Chips */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-1.5 text-sm font-semibold text-rose-800">
          <ShieldBan className="h-4 w-4" aria-hidden="true" />
          <span>সম্পূর্ণ নিষিদ্ধ (Forbidden)</span>
        </div>
        <div className="flex flex-wrap gap-2">
          {FORBIDDEN_CHIPS.map((chip) => {
            const active = value.forbidden.includes(chip);
            return (
              <button
                key={chip}
                type="button"
                onClick={() =>
                  onChange({
                    ...value,
                    forbidden: toggleChip(value.forbidden, chip),
                  })
                }
                className={
                  active
                    ? "rounded-full border border-rose-700 bg-rose-700 px-3.5 py-1.5 text-xs font-semibold text-white transition"
                    : "rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-rose-400 hover:bg-rose-50"
                }
              >
                {chip}
              </button>
            );
          })}
        </div>
      </div>

      {/* Source text & custom instructions */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="teacher-source-text"
            className="block text-sm font-medium text-slate-700"
          >
            শিক্ষকের নিজস্ব নোট / সোর্স টেক্সট{" "}
            <span className="font-normal text-slate-400">(ঐচ্ছিক)</span>
          </label>
          <textarea
            id="teacher-source-text"
            rows={4}
            value={value.source_text}
            onChange={(e) =>
              onChange({ ...value, source_text: e.target.value })
            }
            placeholder="ক্লাস নোট, অনুচ্ছেদ বা নির্দিষ্ট ডেটা এখানে পেস্ট করলে সেটিকে ভিত্তি করে প্রশ্ন তৈরি হবে..."
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          />
          <p className="mt-1.5 text-xs text-slate-500">
            এখানে শুধু পাঠ্যবইয়ের নোট বা রেফারেন্স দিন; কী ধরনের প্রশ্ন চাই তার
            নির্দেশনা নিচের &apos;অতিরিক্ত মুক্ত নির্দেশনা&apos; ঘরে লিখুন।
          </p>
        </div>

        <div>
          <label
            htmlFor="teacher-custom-instruction"
            className="block text-sm font-medium text-slate-700"
          >
            অতিরিক্ত মুক্ত নির্দেশনা (Custom Instruction){" "}
            <span className="font-normal text-slate-400">(ঐচ্ছিক)</span>
          </label>
          <textarea
            id="teacher-custom-instruction"
            rows={4}
            value={value.custom_instruction}
            onChange={(e) =>
              onChange({ ...value, custom_instruction: e.target.value })
            }
            placeholder="যেমন: উদ্দীপকে বাংলাদেশের বাস্তব প্রেক্ষাপট ব্যবহার করো, বা প্রতিটি গ/ঘ প্রশ্নে ধাপে ধাপে গাণিতিক সমাধান নির্দেশনা রাখো..."
            className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          />
        </div>
      </div>
    </section>
  );
}
