"use client";

import { Code2, FlaskConical, Languages, SlidersHorizontal } from "lucide-react";
import {
  BANGLA2_GRAMMAR_OPTIONS,
  ENGLISH1_ITEM_OPTIONS,
  ENGLISH2_GRAMMAR_OPTIONS,
  ICT_CHAPTERS,
  PROGRAMMING_LANG_LABELS_BN,
  type ProgrammingLang,
  type SubjectGroup,
} from "@/lib/types/question";

export interface SubjectOptionsState {
  bangla1: {
    parallel_stimulus: boolean;
    source_only_mode: boolean;
    multi_statement_mcq: boolean;
    shared_stem_mcq: boolean;
  };
  bangla2: {
    grammar_items: string[];
  };
  english1: {
    passage: string;
    items: string[];
  };
  english2: {
    grammar_items: string[];
  };
  ict: {
    number_system_twos_complement: boolean;
    logic_gate_truth_table: boolean;
    html_debugging: boolean;
    sql_table_query: boolean;
    code_tracing_debugging: boolean;
  };
  science: {
    unit_conversion_trap: boolean;
    reverse_logic_question: boolean;
    reaction_condition_balancing: boolean;
    punnett_square_table: boolean;
    diagram_placeholder: boolean;
  };
}

interface SubjectOptionsSectionProps {
  subjectGroup: SubjectGroup;
  paperSubject: string;
  ictChapter: number;
  programmingLang: ProgrammingLang;
  options: SubjectOptionsState;
  onChangeIctChapter: (chapter: number) => void;
  onChangeProgrammingLang: (lang: ProgrammingLang) => void;
  onChangeOptions: (next: SubjectOptionsState) => void;
}

function ToggleCard({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 transition hover:border-emerald-300 hover:bg-emerald-50/40">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
      />
      <span className="space-y-0.5">
        <span className="block text-sm font-medium text-slate-800">{label}</span>
        {description && (
          <span className="block text-xs text-slate-500">{description}</span>
        )}
      </span>
    </label>
  );
}

function MultiCheckChips({
  items,
  selected,
  onToggle,
}: {
  items: readonly string[];
  selected: string[];
  onToggle: (item: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {items.map((item) => {
        const active = selected.includes(item);
        return (
          <button
            key={item}
            type="button"
            onClick={() => onToggle(item)}
            className={
              active
                ? "rounded-full border border-emerald-600 bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white transition"
                : "rounded-full border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50"
            }
          >
            {item}
          </button>
        );
      })}
    </div>
  );
}

export function SubjectOptionsSection({
  subjectGroup,
  paperSubject,
  ictChapter,
  programmingLang,
  options,
  onChangeIctChapter,
  onChangeProgrammingLang,
  onChangeOptions,
}: SubjectOptionsSectionProps) {
  function toggleListItem(list: string[], item: string): string[] {
    return list.includes(item)
      ? list.filter((entry) => entry !== item)
      : [...list, item];
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
      <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
        {subjectGroup === "ict" ? (
          <Code2 className="h-5 w-5 text-emerald-700" aria-hidden="true" />
        ) : subjectGroup === "science" ? (
          <FlaskConical
            className="h-5 w-5 text-emerald-700"
            aria-hidden="true"
          />
        ) : subjectGroup === "english" ? (
          <Languages className="h-5 w-5 text-emerald-700" aria-hidden="true" />
        ) : (
          <SlidersHorizontal
            className="h-5 w-5 text-emerald-700"
            aria-hidden="true"
          />
        )}
        <div>
          <h2 className="text-base font-bold text-slate-900">
            বিষয়ভিত্তিক বিশেষ অপশন ({paperSubject})
          </h2>
          <p className="text-xs text-slate-500">
            নির্বাচিত বিষয় অনুযায়ী বোর্ড-সম্মত প্রশ্ন কাঠামো নির্ধারণ করুন।
          </p>
        </div>
      </div>

      {/* বাংলা ১ম পত্র */}
      {subjectGroup === "bangla" && paperSubject === "বাংলা ১ম পত্র" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <ToggleCard
            label="সমান্তরাল উদ্দীপক (Parallel Stimulus)"
            description="মূল গল্প/কবিতার ভাবের সাথে সাদৃশ্যপূর্ণ নতুন উদ্দীপক তৈরি হবে"
            checked={options.bangla1.parallel_stimulus}
            onChange={(checked) =>
              onChangeOptions({
                ...options,
                bangla1: { ...options.bangla1, parallel_stimulus: checked },
              })
            }
          />
          <ToggleCard
            label="সোর্স-অনলি মোড"
            description="শুধু প্রদত্ত টেক্সট/পাঠ্যাংশের তথ্যের ওপর ভিত্তি করে প্রশ্ন তৈরি হবে"
            checked={options.bangla1.source_only_mode}
            onChange={(checked) =>
              onChangeOptions({
                ...options,
                bangla1: { ...options.bangla1, source_only_mode: checked },
              })
            }
          />
          <ToggleCard
            label="বহুপদী সমাপ্তিসূচক MCQ (i, ii, iii)"
            description="একাধিক বিবৃতি যাচাইমূলক বোর্ড স্ট্যান্ডার্ড MCQ যুক্ত হবে"
            checked={options.bangla1.multi_statement_mcq}
            onChange={(checked) =>
              onChangeOptions({
                ...options,
                bangla1: { ...options.bangla1, multi_statement_mcq: checked },
              })
            }
          />
          <ToggleCard
            label="অভিন্ন তথ্যভিত্তিক MCQ"
            description="একটি ছোট উদ্দীপক থেকে পরপর ২টি সম্পর্কযুক্ত MCQ যুক্ত হবে"
            checked={options.bangla1.shared_stem_mcq}
            onChange={(checked) =>
              onChangeOptions({
                ...options,
                bangla1: { ...options.bangla1, shared_stem_mcq: checked },
              })
            }
          />
        </div>
      )}

      {/* বাংলা ২য় পত্র */}
      {subjectGroup === "bangla" && paperSubject === "বাংলা ২য় পত্র" && (
        <div className="space-y-3">
          <p className="text-sm font-medium text-slate-700">
            ব্যাকরণ ও নির্মিতি আইটেম নির্বাচন করুন:
          </p>
          <MultiCheckChips
            items={BANGLA2_GRAMMAR_OPTIONS}
            selected={options.bangla2.grammar_items}
            onToggle={(item) =>
              onChangeOptions({
                ...options,
                bangla2: {
                  grammar_items: toggleListItem(
                    options.bangla2.grammar_items,
                    item
                  ),
                },
              })
            }
          />
        </div>
      )}

      {/* ইংরেজি ১ম পত্র */}
      {subjectGroup === "english" && paperSubject === "ইংরেজি ১ম পত্র" && (
        <div className="space-y-4">
          <div>
            <label
              htmlFor="english1-passage"
              className="block text-sm font-medium text-slate-700"
            >
              প্যাসেজ পেস্ট করুন (ঐচ্ছিক — ফাঁকা রাখলে অধ্যায়/টপিক অনুযায়ী তৈরি হবে)
            </label>
            <textarea
              id="english1-passage"
              rows={4}
              value={options.english1.passage}
              onChange={(e) =>
                onChangeOptions({
                  ...options,
                  english1: { ...options.english1, passage: e.target.value },
                })
              }
              placeholder="এখানে ইংরেজি ১ম পত্রের Passage পেস্ট করুন..."
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          <div className="space-y-2.5">
            <p className="text-sm font-medium text-slate-700">
              প্রশ্ন আইটেম নির্বাচন করুন:
            </p>
            <MultiCheckChips
              items={ENGLISH1_ITEM_OPTIONS}
              selected={options.english1.items}
              onToggle={(item) =>
                onChangeOptions({
                  ...options,
                  english1: {
                    ...options.english1,
                    items: toggleListItem(options.english1.items, item),
                  },
                })
              }
            />
          </div>
        </div>
      )}

      {/* ইংরেজি ২য় পত্র */}
      {subjectGroup === "english" && paperSubject === "ইংরেজি ২য় পত্র" && (
        <div className="space-y-3">
          <p className="text-sm font-medium text-slate-700">
            Contextual Passage-based Grammar আইটেম নির্বাচন করুন:
          </p>
          <MultiCheckChips
            items={ENGLISH2_GRAMMAR_OPTIONS}
            selected={options.english2.grammar_items}
            onToggle={(item) =>
              onChangeOptions({
                ...options,
                english2: {
                  grammar_items: toggleListItem(
                    options.english2.grammar_items,
                    item
                  ),
                },
              })
            }
          />
        </div>
      )}

      {/* ICT */}
      {subjectGroup === "ict" && (
        <div className="space-y-5">
          <div>
            <label
              htmlFor="ict-chapter"
              className="block text-sm font-medium text-slate-700"
            >
              ICT অধ্যায় নির্বাচন করুন (অধ্যায় ১–৬ বা রেঞ্জ অটো)
            </label>
            <select
              id="ict-chapter"
              value={ictChapter}
              onChange={(e) => {
                const nextChapter = Number(e.target.value);
                onChangeIctChapter(nextChapter);
                if (
                  (nextChapter === 5 || nextChapter === 0) &&
                  programmingLang === "none"
                ) {
                  onChangeProgrammingLang("both");
                } else if (nextChapter !== 5 && nextChapter !== 0) {
                  onChangeProgrammingLang("none");
                }
              }}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            >
              <option value={0}>সব / রেঞ্জ অনুযায়ী (অটো)</option>
              {ICT_CHAPTERS.map((ch) => (
                <option key={ch.value} value={ch.value}>
                  {ch.label}
                </option>
              ))}
            </select>
          </div>

          {(ictChapter === 5 || ictChapter === 0) && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3">
              <p className="text-sm font-semibold text-emerald-900">
                অধ্যায় ৫ প্রোগ্রামিং ভাষা নির্বাচন করুন (C ও Python সাপোর্ট)
              </p>
              <div className="grid gap-2.5 sm:grid-cols-3">
                {(["c", "python", "both"] as const).map((lang) => {
                  const active = programmingLang === lang;
                  return (
                    <button
                      key={lang}
                      type="button"
                      onClick={() => onChangeProgrammingLang(lang)}
                      className={
                        active
                          ? "rounded-xl border border-emerald-700 bg-emerald-700 px-3 py-2.5 text-xs font-semibold text-white shadow-xs transition"
                          : "rounded-xl border border-emerald-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-700 transition hover:border-emerald-400"
                      }
                    >
                      {PROGRAMMING_LANG_LABELS_BN[lang]}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            {(ictChapter === 0 || ictChapter === 3 || ictChapter === 1 || ictChapter === 2) && (
              <>
                <ToggleCard
                  label="সংখ্যা পদ্ধতি ও 2's Complement"
                  description="বাইনারি/অক্টাল/হেক্সা রূপান্তর ও ২-এর পরিপূরক বিয়োগ"
                  checked={options.ict.number_system_twos_complement}
                  onChange={(checked) =>
                    onChangeOptions({
                      ...options,
                      ict: {
                        ...options.ict,
                        number_system_twos_complement: checked,
                      },
                    })
                  }
                />
                <ToggleCard
                  label="লজিক গেট ও সত্যক সারণি"
                  description="বুলিয়ান সরলীকরণ, সার্বজনীন গেট ও Truth Table বিশ্লেষণ"
                  checked={options.ict.logic_gate_truth_table}
                  onChange={(checked) =>
                    onChangeOptions({
                      ...options,
                      ict: { ...options.ict, logic_gate_truth_table: checked },
                    })
                  }
                />
              </>
            )}

            {(ictChapter === 0 || ictChapter === 4) && (
              <ToggleCard
                label="HTML কোড ডিবাগিং ও টেবিল/লিস্ট"
                description="ত্রুটিপূর্ণ HTML কোড সংশোধন ও আউটপুট থেকে কোড লেখা"
                checked={options.ict.html_debugging}
                onChange={(checked) =>
                  onChangeOptions({
                    ...options,
                    ict: { ...options.ict, html_debugging: checked },
                  })
                }
              />
            )}

            {(ictChapter === 0 || ictChapter === 5) && (
              <ToggleCard
                label="কোড ট্রেসিং ও ডিবাগিং (Dry Run)"
                description="লুপ/কন্ডিশনাল আউটপুট নির্ণয়, বাগ ফিক্স এবং ফ্লোচার্ট/অ্যালগরিদম"
                checked={options.ict.code_tracing_debugging}
                onChange={(checked) =>
                  onChangeOptions({
                    ...options,
                    ict: { ...options.ict, code_tracing_debugging: checked },
                  })
                }
              />
            )}

            {(ictChapter === 0 || ictChapter === 6) && (
              <ToggleCard
                label="SQL টেবিল ও কুয়েরি প্রশ্ন"
                description="রিলেশনাল টেবিল, প্রাইমারি/ফরেন কী ও SELECT/WHERE কুয়েরি"
                checked={options.ict.sql_table_query}
                onChange={(checked) =>
                  onChangeOptions({
                    ...options,
                    ict: { ...options.ict, sql_table_query: checked },
                  })
                }
              />
            )}
          </div>
        </div>
      )}

      {/* বিজ্ঞান */}
      {subjectGroup === "science" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <ToggleCard
            label="একক পরিবর্তনের ফাঁদ (Unit Conversion Trap)"
            description="SI ও CGS বা মিশ্র এককের সূক্ষ্ম রূপান্তর যাচাই করবে"
            checked={options.science.unit_conversion_trap}
            onChange={(checked) =>
              onChangeOptions({
                ...options,
                science: { ...options.science, unit_conversion_trap: checked },
              })
            }
          />
          <ToggleCard
            label="বিপরীতমুখী প্রশ্ন (Reverse Logic)"
            description="চূড়ান্ত ফলাফল দিয়ে প্রাথমিক মান বা শর্ত বের করতে বলবে"
            checked={options.science.reverse_logic_question}
            onChange={(checked) =>
              onChangeOptions({
                ...options,
                science: {
                  ...options.science,
                  reverse_logic_question: checked,
                },
              })
            }
          />
          <ToggleCard
            label="বিক্রিয়ার শর্ত ও সমতা যাচাই"
            description="প্রভাবক, তাপমাত্রা, চাপ ও সমতাকৃত সমীকরণ যাচাই (রসায়ন)"
            checked={options.science.reaction_condition_balancing}
            onChange={(checked) =>
              onChangeOptions({
                ...options,
                science: {
                  ...options.science,
                  reaction_condition_balancing: checked,
                },
              })
            }
          />
          <ToggleCard
            label="পানেট স্কয়ার টেবিল (Punnett Square)"
            description="জিনতত্ত্ব ও বংশগতিবিদ্যার ফিনোটাইপ/জিনোটাইপ অনুপাত (জীববিজ্ঞান)"
            checked={options.science.punnett_square_table}
            onChange={(checked) =>
              onChangeOptions({
                ...options,
                science: { ...options.science, punnett_square_table: checked },
              })
            }
          />
          <ToggleCard
            label="[চিত্র যুক্ত করুন] প্লেসহোল্ডার"
            description="প্রশ্নপত্রে প্রয়োজনীয় চিত্রের জায়গায় পরিষ্কার প্লেসহোল্ডার বসাবে"
            checked={options.science.diagram_placeholder}
            onChange={(checked) =>
              onChangeOptions({
                ...options,
                science: { ...options.science, diagram_placeholder: checked },
              })
            }
          />
        </div>
      )}
    </section>
  );
}
