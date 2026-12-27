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
  BOARD_LAYOUT_CONFIG,
  formatMcqBoardBanner,
} from "@/lib/config/board-layout";
import {
  toBanglaDigits,
  type McqSetCode,
} from "@/lib/export/booklet-imposition";
import {
  paginateMcqBoard2Page,
  parsePolynomialQuestion,
  shouldUse2x2OptionGrid,
  type McqBoardBlock,
} from "@/lib/export/mcq-board-layout";
import { deduplicateStimulusAndQuestion } from "@/lib/rendering/rich-token-pipeline";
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

const ENG_OPT_MAP: Record<string, string> = {
  ক: "a",
  খ: "b",
  গ: "c",
  ঘ: "d",
};

function SingleMcqItem({
  q,
  displayNumber,
  showAnswers,
  includeStimulus,
  isEnglish,
}: {
  q: ViewerQuestionItem;
  displayNumber: number;
  showAnswers: boolean;
  includeStimulus: boolean;
  isEnglish: boolean;
}) {
  const rawDiag = includeStimulus ? q.stimulus_meta?.diagram : undefined;
  const parsedDiag = parseDiagramSafe(rawDiag);
  const deduped = includeStimulus
    ? deduplicateStimulusAndQuestion(q.stimulus_text, q.prompt_data?.question)
    : { stimulus: "", question: q.prompt_data?.question ?? "" };
  let stimText =
    includeStimulus && deduped.stimulus ? sanitizeText(deduped.stimulus) : "";
  if (parsedDiag) {
    stimText = stimText.replace(/\[চিত্র যুক্ত করুন[^\]]*\]/g, "").trim();
    if (parsedDiag.type === "data_table" || parsedDiag.type === "truth_table") {
      stimText = stripMarkdownTables(stimText);
    }
  }

  const poly = parsePolynomialQuestion(q.prompt_data?.question);
  const opts = Array.isArray(q.prompt_data?.options)
    ? q.prompt_data.options
    : [];
  const use2x2 = shouldUse2x2OptionGrid(opts);
  const numLabel = isEnglish
    ? `${displayNumber}.`
    : `${toBanglaDigits(displayNumber)}।`;

  return (
    <div className="space-y-1">
      {stimText && (
        <div className="rounded border border-slate-400 bg-white px-2 py-1 text-[0.94em]">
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

      {poly ? (
        <div className="space-y-0.5">
          <div className="flex items-start gap-1">
            <span className="font-bold">{numLabel}</span>
            <RichQuestionText
              text={poly.intro}
              className="flex-1 text-slate-950"
            />
          </div>
          <div className="space-y-0.5 pl-4">
            {poly.statements.map((st) => (
              <div key={st.numeral} className="flex items-start gap-1.5">
                <span className="font-serif italic text-slate-950">
                  {st.numeral}.
                </span>
                <RichQuestionText
                  text={st.text}
                  className="flex-1 text-slate-950"
                />
              </div>
            ))}
          </div>
          {poly.closing && (
            <p className="text-slate-950">{poly.closing}</p>
          )}
        </div>
      ) : (
        <div className="flex items-start gap-1">
          <span className="font-bold">{numLabel}</span>
          {q.prompt_data?.question && (
            <RichQuestionText
              text={q.prompt_data.question}
              className="flex-1 text-slate-950"
            />
          )}
        </div>
      )}

      {opts.length > 0 && (
        <div
          className={
            use2x2
              ? "grid grid-cols-2 gap-x-2 gap-y-0.5 pl-3"
              : "space-y-0.5 pl-3"
          }
        >
          {opts.map((opt) => {
            const isCorrect =
              showAnswers && q.answer_data?.correct_key === opt.key;
            const keyText = isEnglish
              ? (ENG_OPT_MAP[opt.key] ?? opt.key)
              : opt.key;
            return (
              <div
                key={opt.key}
                className={
                  isCorrect
                    ? "flex items-start gap-1 font-bold text-emerald-900"
                    : "flex items-start gap-1 text-slate-950"
                }
              >
                <span className="font-semibold">({keyText})</span>
                <RichQuestionText text={opt.text} className="flex-1" />
              </div>
            );
          })}
        </div>
      )}

      {showAnswers && q.answer_data?.correct_key && (
        <p className="pl-3 text-[0.86em] font-semibold text-emerald-900">
          {isEnglish ? "Ans:" : "উত্তর:"} (
          {isEnglish
            ? (ENG_OPT_MAP[q.answer_data.correct_key] ??
              q.answer_data.correct_key)
            : q.answer_data.correct_key}
          )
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

function McqColumnBlock({
  blk,
  showAnswers,
  isEnglish,
}: {
  blk: McqBoardBlock;
  showAnswers: boolean;
  isEnglish: boolean;
}) {
  if (blk.kind === "shared_group") {
    const parsedDiag = parseDiagramSafe(blk.rawDiagram);
    let stim = blk.stimulusText ? sanitizeText(blk.stimulusText) : "";
    if (parsedDiag) {
      stim = stim.replace(/\[চিত্র যুক্ত করুন[^\]]*\]/g, "").trim();
      if (parsedDiag.type === "data_table" || parsedDiag.type === "truth_table") {
        stim = stripMarkdownTables(stim);
      }
    }

    return (
      <div className="space-y-1.5">
        <p className="text-[0.94em] font-bold text-slate-950">
          {blk.groupLabel}
        </p>
        {stim && (
          <div className="rounded border border-slate-500 bg-white px-2 py-1 text-[0.94em] text-slate-950">
            <RichQuestionText text={stim} />
          </div>
        )}
        {Boolean(parsedDiag) && (
          <div className="max-w-full overflow-hidden">
            <DiagramRenderer
              rawDiagram={blk.rawDiagram}
              diagramKey={`mcq-flat-shared-${blk.id}`}
            />
          </div>
        )}
        {blk.items.map(({ question: q, displayNumber }) => (
          <SingleMcqItem
            key={q.id}
            q={q}
            displayNumber={displayNumber}
            showAnswers={showAnswers}
            includeStimulus={false}
            isEnglish={isEnglish}
          />
        ))}
      </div>
    );
  }

  return (
    <SingleMcqItem
      q={blk.question}
      displayNumber={blk.displayNumber}
      showAnswers={showAnswers}
      includeStimulus={true}
      isEnglish={isEnglish}
    />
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
  const isEnglish = useMemo(
    () =>
      /ইংরেজি|\benglish\b/i.test(
        `${questionSet.paper_subject ?? ""} ${questionSet.title ?? ""}`
      ),
    [questionSet.paper_subject, questionSet.title]
  );

  const { pages } = useMemo(
    () =>
      paginateMcqBoard2Page(questions, {
        includeAnswers: showAnswers,
        isEnglish,
      }),
    [questions, showAnswers, isEnglish]
  );

  const mcqMarks =
    questions.length > 0 ? questions.length : (questionSet.total_marks ?? 0);
  const mins = questionSet.duration_minutes || mcqMarks;

  const rawCode = subjectCode.trim().replace(/\s+/g, "");
  const codeChars = rawCode
    ? (isEnglish ? rawCode : toBanglaDigits(rawCode)).slice(0, 3).split("")
    : [];
  while (codeChars.length > 0 && codeChars.length < 3) {
    codeChars.unshift(isEnglish ? "0" : "০");
  }

  const yearMatch = (questionSet.title ?? "").match(/20\d{2}|২০\d{2}/);
  const yearStr = yearMatch
    ? isEnglish
      ? yearMatch[0]
      : toBanglaDigits(yearMatch[0])
    : "";

  return (
    <div className="space-y-4 print:space-y-0">
      {/* Strict A4 Portrait print stylesheet — NEVER landscape or booklet fold */}
      <style>{`
        @media print {
          @page {
            size: ${BOARD_LAYOUT_CONFIG.mcq.paperSize};
            margin: ${BOARD_LAYOUT_CONFIG.mcq.marginMm}mm;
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
            <span>{formatMcqBoardBanner(questions.length, pages.length)}</span>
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
        {pages.map((page) => (
          <div key={page.pageNumber} className="space-y-1.5 print:space-y-0">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600 print:hidden">
              <span>
                পৃষ্ঠা {toBanglaDigits(page.pageNumber)} /{" "}
                {toBanglaDigits(pages.length)} (A4 Portrait — ২ কলাম)
              </span>
              <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] text-slate-800">
                প্রশ্ন{" "}
                {page.firstQuestionNumber !== null
                  ? `${toBanglaDigits(page.firstQuestionNumber)}–${toBanglaDigits(page.lastQuestionNumber ?? page.firstQuestionNumber)}`
                  : "—"}{" "}
                • বাম {page.leftFillPercent}% | ডান {page.rightFillPercent}%
              </span>
            </div>

            <div className="overflow-x-auto pb-2 print:overflow-visible print:pb-0">
              <section
                className="mcq-flat-a4-page mx-auto flex flex-col border border-slate-300 bg-white text-black shadow-md"
                style={{
                  width: `${BOARD_LAYOUT_CONFIG.mcq.widthMm}mm`,
                  minHeight: `${BOARD_LAYOUT_CONFIG.mcq.heightMm}mm`,
                  padding: `${BOARD_LAYOUT_CONFIG.mcq.marginMm}mm`,
                  fontSize: `${
                    Math.max(page.leftFillPercent, page.rightFillPercent) >= 92
                      ? BOARD_LAYOUT_CONFIG.mcq.fontSizePt - 0.35
                      : BOARD_LAYOUT_CONFIG.mcq.fontSizePt
                  }pt`,
                  lineHeight:
                    Math.max(page.leftFillPercent, page.rightFillPercent) >= 92
                      ? 1.28
                      : 1.36,
                }}
              >
                {/* Page 1 Full-Width Compact HSC Board MCQ Header (Page 2 has NO header) */}
                {page.pageNumber === 1 && (
                  <header className="mb-1.5 border-b border-black pb-1">
                    {(questionSet.institute_name || yearStr) && (
                      <div className="mb-1 flex items-center justify-between text-[0.92em] font-bold text-black">
                        <span>{questionSet.institute_name || ""}</span>
                        <span>{yearStr}</span>
                      </div>
                    )}

                    <div className="grid grid-cols-4 items-start gap-2">
                      <div />
                      <div className="col-span-2 text-center space-y-0.5">
                        <h1 className="text-[1.25em] font-bold text-black">
                          {isEnglish
                            ? "Multiple Choice Questions"
                            : "বহুনির্বাচনি অভীক্ষা"}
                        </h1>
                        {questionSet.paper_subject && (
                          <p className="text-[1.08em] font-bold text-black">
                            {questionSet.paper_subject}
                          </p>
                        )}
                        {questionSet.chapter_topic && (
                          <p className="text-[0.88em] text-black">
                            [{questionSet.chapter_topic}]
                          </p>
                        )}
                        <p className="text-[0.95em] font-bold text-black">
                          {isEnglish
                            ? `Time — ${mins} minutes`
                            : `সময়—${toBanglaDigits(mins)} মিনিট`}
                        </p>
                        <p className="text-[0.95em] font-bold text-black">
                          {isEnglish
                            ? `Full Marks — ${mcqMarks}${showAnswers ? " (Teacher Copy)" : ""}`
                            : `পূর্ণমান—${toBanglaDigits(mcqMarks)}${showAnswers ? " (শিক্ষক কপি)" : ""}`}
                        </p>
                      </div>

                      <div className="flex flex-col items-end gap-1 text-[0.88em] font-bold text-black">
                        {codeChars.length === 3 && (
                          <div className="flex items-center gap-1">
                            <span>
                              {isEnglish ? "Sub. Code :" : "বিষয় কোড :"}
                            </span>
                            <div className="flex">
                              {codeChars.map((d, i) => (
                                <span
                                  key={i}
                                  className="inline-flex h-5 w-5 items-center justify-center border border-black text-center leading-none"
                                >
                                  {d}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}
                        {setCode && (
                          <div className="flex items-center gap-1">
                            <span>{isEnglish ? "Set :" : "সেট :"}</span>
                            <span className="inline-flex h-5 w-6 items-center justify-center border border-black text-center leading-none">
                              {setCode}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <p className="mt-1.5 text-center text-[0.86em] text-black">
                      {isEnglish
                        ? "[Note: Fill in the circle of the correct/most appropriate answer on the supplied OMR sheet with a black ballpoint pen. Each question carries 1 mark.]"
                        : "[দ্রষ্টব্য: সরবরাহকৃত বহুনির্বাচনি অভীক্ষার উত্তরপত্রে প্রশ্নের ক্রমিক নম্বরের বিপরীতে প্রদত্ত বর্ণসম্বলিত বৃত্তসমূহ হতে সঠিক/সর্বোৎকৃষ্ট উত্তরের বৃত্তটি বল পয়েন্ট কলম দ্বারা সম্পূর্ণ ভরাট কর। প্রতিটি প্রশ্নের মান ১।]"}
                    </p>
                    <p className="mt-0.5 text-center text-[0.92em] font-bold text-black">
                      {isEnglish
                        ? "Do not put any mark or sign on the question paper."
                        : "প্রশ্নপত্রে কোনো প্রকার দাগ/চিহ্ন দেয়া যাবে না।"}
                    </p>
                  </header>
                )}

                {/* Balanced 2-Column Body with Subtle Vertical Hairline Divider */}
                <div className="grid flex-1 grid-cols-2 gap-0">
                  <div className="space-y-1.5 border-r border-slate-300 pr-2.5">
                    {page.leftColumn.map((blk) => (
                      <McqColumnBlock
                        key={blk.id}
                        blk={blk}
                        showAnswers={showAnswers}
                        isEnglish={isEnglish}
                      />
                    ))}
                  </div>
                  <div className="space-y-1.5 pl-2.5">
                    {page.rightColumn.map((blk) => (
                      <McqColumnBlock
                        key={blk.id}
                        blk={blk}
                        showAnswers={showAnswers}
                        isEnglish={isEnglish}
                      />
                    ))}
                  </div>
                </div>
              </section>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
