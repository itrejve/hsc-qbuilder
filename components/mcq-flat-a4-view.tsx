"use client";

import { useMemo } from "react";
import { FileText, Info } from "lucide-react";
import { DiagramRenderer } from "@/components/diagrams/diagram-renderer";
import { RichQuestionText } from "@/components/rich-question-text";
import type {
  ViewerQuestionItem,
  ViewerQuestionSetMeta,
} from "@/app/dashboard/sets/[id]/question-set-viewer";
import {
  sanitizeText,
  stripMarkdownTables,
} from "@/lib/ai/script-guard";
import {
  toBanglaDigits,
  type McqSetCode,
} from "@/lib/export/booklet-imposition";
import { parseDiagramSafe } from "@/lib/types/diagram";

interface McqFlatA4ViewProps {
  questionSet: ViewerQuestionSetMeta;
  questions: ViewerQuestionItem[];
  showAnswers: boolean;
  subjectCode: string;
  setCode: McqSetCode;
  onChangeSubjectCode: (next: string) => void;
  onChangeSetCode: (next: McqSetCode) => void;
}

type FlatMcqBlock =
  | {
      kind: "shared_group";
      id: string;
      groupLabel: string;
      stimulusText: string;
      items: Array<{ question: ViewerQuestionItem; displayNumber: number }>;
    }
  | {
      kind: "single";
      id: string;
      question: ViewerQuestionItem;
      displayNumber: number;
    };

function buildFlatMcqBlocks(questions: ViewerQuestionItem[]): FlatMcqBlock[] {
  const blocks: FlatMcqBlock[] = [];
  let i = 0;
  while (i < questions.length) {
    const q = questions[i];
    const gid =
      typeof q.stimulus_meta?.shared_group_id === "string"
        ? q.stimulus_meta.shared_group_id
        : null;

    if (
      gid &&
      i + 1 < questions.length &&
      questions[i + 1].stimulus_meta?.shared_group_id === gid
    ) {
      const items: Array<{ question: ViewerQuestionItem; displayNumber: number }> = [];
      let j = i;
      while (
        j < questions.length &&
        questions[j].stimulus_meta?.shared_group_id === gid
      ) {
        items.push({ question: questions[j], displayNumber: j + 1 });
        j++;
      }
      const groupLabel =
        typeof q.stimulus_meta?.group_label === "string" &&
        q.stimulus_meta.group_label.trim().length > 0
          ? q.stimulus_meta.group_label.trim()
          : `নিচের উদ্দীপকের আলোকে ${toBanglaDigits(i + 1)} ও ${toBanglaDigits(j)} নং প্রশ্নের উত্তর দাও:`;
      blocks.push({
        kind: "shared_group",
        id: `flat-group-${gid}-${i}`,
        groupLabel,
        stimulusText: q.stimulus_text ?? "",
        items,
      });
      i = j;
      continue;
    }

    blocks.push({
      kind: "single",
      id: `flat-q-${q.id}`,
      question: q,
      displayNumber: i + 1,
    });
    i++;
  }
  return blocks;
}

function estimateMcqBlockWeight(block: FlatMcqBlock, showAnswers: boolean): number {
  const textWeight = (s?: string | null) =>
    !s ? 0 : Math.max(1, Math.ceil(s.length / 42));

  if (block.kind === "shared_group") {
    let w = 2.5 + textWeight(block.stimulusText);
    for (const item of block.items) {
      w += estimateSingleMcqWeight(item.question, showAnswers, false);
    }
    return w;
  }
  return estimateSingleMcqWeight(block.question, showAnswers, true);
}

function estimateSingleMcqWeight(
  q: ViewerQuestionItem,
  showAnswers: boolean,
  includeStim: boolean
): number {
  const textWeight = (s?: string | null) =>
    !s ? 0 : Math.max(1, Math.ceil(s.length / 42));
  let w = 1.4 + textWeight(q.prompt_data?.question);
  if (includeStim && q.stimulus_text) {
    w += 1 + textWeight(q.stimulus_text);
  }
  if (includeStim && parseDiagramSafe(q.stimulus_meta?.diagram)) {
    w += 8;
  }
  const opts = Array.isArray(q.prompt_data?.options) ? q.prompt_data.options : [];
  const allShort = opts.length === 4 && opts.every((o) => o.text.length <= 24);
  w += allShort ? 2.2 : opts.reduce((acc, o) => acc + textWeight(o.text) + 0.4, 0);
  if (showAnswers) {
    w += 1.5 + textWeight(q.answer_data?.explanation);
  }
  return w;
}

/**
 * Splits flat MCQ blocks naturally across sequential A4 Portrait pages
 * (Page 1 left->right, then Page 2 left->right, etc. — ZERO folding/imposition).
 */
function paginateFlatMcqBlocks(
  blocks: FlatMcqBlock[],
  showAnswers: boolean
): FlatMcqBlock[][] {
  const pages: FlatMcqBlock[][] = [];
  // Page 1 has the full-width board header, so slightly less vertical capacity than Page 2+
  const PAGE1_CAPACITY = 74;
  const PAGE_NEXT_CAPACITY = 86;

  let current: FlatMcqBlock[] = [];
  let currentWeight = 0;

  for (const blk of blocks) {
    const cap = pages.length === 0 ? PAGE1_CAPACITY : PAGE_NEXT_CAPACITY;
    const w = estimateMcqBlockWeight(blk, showAnswers);

    if (current.length > 0 && currentWeight + w > cap) {
      pages.push(current);
      current = [];
      currentWeight = 0;
    }

    current.push(blk);
    currentWeight += w;
  }

  if (current.length > 0) {
    pages.push(current);
  }
  if (pages.length === 0) {
    pages.push([]);
  }
  return pages;
}

function SingleMcqItem({
  q,
  displayNumber,
  showAnswers,
  includeStimulus,
}: {
  q: ViewerQuestionItem;
  displayNumber: number;
  showAnswers: boolean;
  includeStimulus: boolean;
}) {
  const rawDiag = includeStimulus ? q.stimulus_meta?.diagram : undefined;
  const parsedDiag = parseDiagramSafe(rawDiag);
  let stimText = includeStimulus && q.stimulus_text ? sanitizeText(q.stimulus_text) : "";
  if (parsedDiag) {
    stimText = stimText.replace(/\[চিত্র যুক্ত করুন[^\]]*\]/g, "").trim();
    if (parsedDiag.type === "data_table" || parsedDiag.type === "truth_table") {
      stimText = stripMarkdownTables(stimText);
    }
  }

  return (
    <div className="space-y-1">
      {stimText && (
        <div className="rounded border border-slate-300 bg-slate-50/70 px-2 py-1 text-[0.94em]">
          <RichQuestionText text={stimText} />
        </div>
      )}
      {Boolean(rawDiag) && (
        <div className="max-w-full overflow-hidden">
          <DiagramRenderer
            rawDiagram={rawDiag}
            diagramKey={`mcq-flat-${q.id}-stim`}
          />
        </div>
      )}
      <div className="flex items-start gap-1">
        <span className="font-bold">{toBanglaDigits(displayNumber)}।</span>
        {q.prompt_data?.question && (
          <RichQuestionText
            text={q.prompt_data.question}
            className="flex-1 font-medium text-slate-950"
          />
        )}
      </div>
      {Array.isArray(q.prompt_data?.options) && (
        <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 pl-3">
          {q.prompt_data.options.map((opt) => {
            const isCorrect =
              showAnswers && q.answer_data?.correct_key === opt.key;
            return (
              <div
                key={opt.key}
                className={
                  isCorrect
                    ? "flex items-start gap-1 font-bold text-emerald-900"
                    : "flex items-start gap-1 text-slate-900"
                }
              >
                <span className="font-semibold">({opt.key})</span>
                <RichQuestionText text={opt.text} className="flex-1" />
              </div>
            );
          })}
        </div>
      )}
      {showAnswers && q.answer_data?.correct_key && (
        <p className="pl-3 text-[0.86em] font-semibold text-emerald-900">
          উত্তর: ({q.answer_data.correct_key})
          {q.answer_data.explanation ? " — " : ""}
          {q.answer_data.explanation && (
            <RichQuestionText
              text={q.answer_data.explanation}
              className="inline font-normal"
            />
          )}
        </p>
      )}
    </div>
  );
}

export function McqFlatA4View({
  questionSet,
  questions,
  showAnswers,
  subjectCode,
  setCode,
  onChangeSubjectCode,
  onChangeSetCode,
}: McqFlatA4ViewProps) {
  const blocks = useMemo(() => buildFlatMcqBlocks(questions), [questions]);
  const pages = useMemo(
    () => paginateFlatMcqBlocks(blocks, showAnswers),
    [blocks, showAnswers]
  );

  const mcqMarks =
    questions.length > 0 ? questions.length : (questionSet.total_marks ?? 0);

  return (
    <div className="space-y-4 print:space-y-0">
      {/* Strict A4 Portrait print stylesheet — NEVER landscape or booklet fold */}
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 10mm;
          }
          .mcq-flat-a4-page {
            width: 100% !important;
            min-height: 274mm !important;
            padding: 0 !important;
            margin: 0 !important;
            border: none !important;
            box-shadow: none !important;
            border-radius: 0 !important;
            break-after: page;
            page-break-after: always;
          }
          .mcq-flat-a4-page:last-of-type {
            break-after: auto;
            page-break-after: auto;
          }
        }
      `}</style>

      {/* MCQ Flat A4 Controls & Duplex Print Instructions (Hidden in print) */}
      <section className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 space-y-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-sky-950">
            <FileText className="h-4 w-4 text-sky-700" aria-hidden="true" />
            <span>
              বোর্ড MCQ — ফ্ল্যাট A4 Portrait, ২-কলাম • মোট{" "}
              {toBanglaDigits(questions.length)}টি MCQ ({toBanglaDigits(pages.length)}{" "}
              পৃষ্ঠা, স্বাভাবিক সিরিয়াল ১ → {toBanglaDigits(pages.length)})
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <label className="inline-flex items-center gap-1.5 font-medium text-slate-800">
              <span>বিষয় কোড:</span>
              <input
                type="text"
                value={subjectCode}
                onChange={(e) => onChangeSubjectCode(e.target.value)}
                placeholder="যেমন: ১৭৭"
                className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-sky-600 focus:outline-none"
              />
            </label>

            <label className="inline-flex items-center gap-1.5 font-medium text-slate-800">
              <span>সেট কোড:</span>
              <select
                value={setCode}
                onChange={(e) => onChangeSetCode(e.target.value as McqSetCode)}
                className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-900 focus:border-sky-600 focus:outline-none"
              >
                <option value="">নেই</option>
                <option value="ক">সেট — ক</option>
                <option value="খ">সেট — খ</option>
                <option value="গ">সেট — গ</option>
                <option value="ঘ">সেট — ঘ</option>
              </select>
            </label>
          </div>
        </div>

        <div className="flex items-start gap-2 rounded-xl border border-sky-200 bg-white/85 px-3 py-2 text-xs text-slate-700 leading-relaxed">
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-sky-700"
            aria-hidden="true"
          />
          <div className="space-y-0.5">
            <p>
              <strong>অটো-ডুপ্লেক্স প্রিন্টার:</strong> Paper Size = A4,
              Orientation = <strong>Portrait</strong>, Scale = 100%, Print on
              both sides = <strong>Flip on long edge</strong>।
            </p>
            <p>
              <strong>সাধারণ প্রিন্টার:</strong> আগে পৃষ্ঠা ১ প্রিন্ট দিয়ে
              কাগজটি লম্বা দিক ধরে উল্টে পৃষ্ঠা ২ প্রিন্ট দিন।
            </p>
          </div>
        </div>
      </section>

      {/* Rendered Sequential Flat A4 Portrait Pages */}
      <div className="space-y-6 print:space-y-0">
        {pages.map((pageBlocks, pageIdx) => {
          const pageNumber = pageIdx + 1;
          const isLastPage = pageNumber === pages.length;

          return (
            <div key={pageNumber} className="space-y-1.5 print:space-y-0">
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600 print:hidden">
                <span>
                  পৃষ্ঠা {toBanglaDigits(pageNumber)} / {toBanglaDigits(pages.length)}{" "}
                  (A4 Portrait — ২ কলাম)
                </span>
                <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] text-slate-800">
                  স্বাভাবিক সিরিয়াল (বাম কলাম → ডান কলাম)
                </span>
              </div>

              <div className="overflow-x-auto pb-2 print:overflow-visible print:pb-0">
                <section
                  className="mcq-flat-a4-page mx-auto flex flex-col justify-between border border-slate-300 bg-white text-slate-950 shadow-md"
                  style={{
                    width: "210mm",
                    minHeight: "297mm",
                    padding: "10mm",
                    fontSize: "9.5pt",
                    lineHeight: 1.6,
                  }}
                >
                  <div className="flex-1">
                    {/* Page 1 Full-Width HSC Board MCQ Header */}
                    {pageNumber === 1 && (
                      <header className="mb-3 border-b-2 border-slate-900 pb-2 text-center">
                        <div className="relative flex items-start justify-center">
                          {setCode && (
                            <div className="absolute left-0 top-0 border border-slate-900 px-2 py-0.5 text-xs font-bold text-slate-950">
                              সেট — {setCode}
                            </div>
                          )}

                          <div className="space-y-0.5 px-16">
                            {questionSet.institute_name && (
                              <p className="text-[1em] font-bold text-slate-900">
                                {questionSet.institute_name}
                              </p>
                            )}
                            <h1 className="text-[1.2em] font-bold text-slate-950">
                              {questionSet.title || "বহুনির্বাচনী অভীক্ষা"}
                            </h1>
                            <p className="text-[0.98em] font-semibold text-slate-800">
                              {[questionSet.paper_subject, questionSet.chapter_topic]
                                .filter(Boolean)
                                .join(" — ")}
                            </p>
                          </div>

                          {subjectCode.trim() && (
                            <div className="absolute right-0 top-0 border border-slate-900 px-2 py-0.5 text-xs font-bold text-slate-950">
                              বিষয় কোড: {subjectCode.trim()}
                            </div>
                          )}
                        </div>

                        <div className="mt-1.5 flex items-center justify-between border-y border-slate-700 py-0.5 text-[0.92em] font-semibold text-slate-900">
                          <span>
                            সময় —{" "}
                            {questionSet.duration_minutes
                              ? `${toBanglaDigits(questionSet.duration_minutes)} মিনিট`
                              : `${toBanglaDigits(mcqMarks)} মিনিট`}
                          </span>
                          <span>
                            {showAnswers ? "শিক্ষক কপি (উত্তরসহ) • " : ""}
                            পূর্ণমান — {toBanglaDigits(mcqMarks)}
                          </span>
                        </div>

                        <p className="mt-1 text-[0.86em] italic text-slate-800">
                          [দ্রষ্টব্য: প্রতিটি প্রশ্নের মান ১। সঠিক/সর্বোৎকৃষ্ট
                          উত্তরের বৃত্তটি বল পয়েন্ট কলম দ্বারা সম্পূর্ণ ভরাট
                          করো।]
                        </p>
                      </header>
                    )}

                    {/* 2 Equal Columns with SOLID center divider line (NOT dashed fold line) */}
                    <div
                      className="columns-2 gap-6"
                      style={{
                        columnRule: "1px solid #cbd5e1",
                      }}
                    >
                      {pageBlocks.map((blk) => (
                        <div
                          key={blk.id}
                          className="mb-2.5 break-inside-avoid"
                          style={{ pageBreakInside: "avoid" }}
                        >
                          {blk.kind === "shared_group" ? (
                            <div className="space-y-1.5">
                              <div className="rounded border border-slate-400 bg-slate-50/70 px-2 py-1.5">
                                <p className="text-[0.9em] font-bold text-slate-900">
                                  {blk.groupLabel}
                                </p>
                                {blk.stimulusText && (
                                  <div className="mt-0.5 text-[0.95em] text-slate-900">
                                    <RichQuestionText text={blk.stimulusText} />
                                  </div>
                                )}
                              </div>
                              {blk.items.map(({ question: q, displayNumber }) => (
                                <SingleMcqItem
                                  key={q.id}
                                  q={q}
                                  displayNumber={displayNumber}
                                  showAnswers={showAnswers}
                                  includeStimulus={false}
                                />
                              ))}
                            </div>
                          ) : (
                            <SingleMcqItem
                              q={blk.question}
                              displayNumber={blk.displayNumber}
                              showAnswers={showAnswers}
                              includeStimulus={true}
                            />
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Page Footer */}
                  <footer className="mt-3 flex items-center justify-between border-t border-slate-200 pt-1.5 text-[0.86em] text-slate-700">
                    <span className="w-32" />
                    <span className="font-semibold">
                      — {toBanglaDigits(pageNumber)} —
                    </span>
                    <span className="w-36 text-right italic text-slate-600">
                      {!isLastPage ? "[অপর পৃষ্ঠা দ্রষ্টব্য]" : ""}
                    </span>
                  </footer>
                </section>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
