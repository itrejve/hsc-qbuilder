"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Code2, Info, Scissors } from "lucide-react";
import { DiagramRenderer } from "@/components/diagrams/diagram-renderer";
import { RichQuestionText } from "@/components/rich-question-text";
import type {
  ViewerQuestionItem,
  ViewerQuestionSetMeta,
} from "@/app/dashboard/sets/[id]/question-set-viewer";
import type { GeneratedCodeBlock } from "@/lib/ai/prompts";
import {
  normalizeCodeForCompare,
  sanitizeText,
  stripDuplicateFencedCode,
  stripMarkdownTables,
} from "@/lib/ai/script-guard";
import {
  BOARD_LAYOUT_CONFIG,
  formatCqBoardBanner,
} from "@/lib/config/board-layout";
import { isHigherMathPaper } from "@/lib/config/hsc-pattern";
import {
  BOOKLET_DENSITIES,
  BOOKLET_PRESETS,
  buildBookletSpreads,
  toBanglaDigits,
  type BookletDensity,
  type BookletPresetConfig,
  type BookletPresetId,
  type BookletPrintSideFilter,
} from "@/lib/export/booklet-imposition";
import {
  buildBookletBlocks,
  buildBookletPagesEstimated,
  getUsablePanelHeightPx,
  packBlocksIntoPages,
  padPagesToMultipleOfFour,
  type BookletBlock,
  type BookletPage,
} from "@/lib/export/booklet-paginator";
import {
  inferDiagramFromText,
  normalizeMeasurementPunctuation,
} from "@/lib/export/text-to-diagram-parser";
import { parseDiagramSafe } from "@/lib/types/diagram";

interface BookletPrintViewProps {
  questionSet: ViewerQuestionSetMeta;
  questions: ViewerQuestionItem[];
  presetId: BookletPresetId;
  showAnswers: boolean;
  printSideFilter: BookletPrintSideFilter;
  density: BookletDensity;
  allowSubpartSplit: boolean;
  subjectCode?: string;
  innerTwoColMcq?: boolean;
  onChangePrintSideFilter: (next: BookletPrintSideFilter) => void;
  onChangeDensity: (next: BookletDensity) => void;
  onChangeAllowSubpartSplit: (next: boolean) => void;
  onChangeSubjectCode: (next: string) => void;
  onChangeInnerTwoColMcq: (next: boolean) => void;
}

function collectUniqueCodeBlocks(q: ViewerQuestionItem): GeneratedCodeBlock[] {
  const blocks: GeneratedCodeBlock[] = [];
  const seen = new Set<string>();
  const push = (lang: string, code: string) => {
    const clean = sanitizeText(code);
    const norm = normalizeCodeForCompare(clean);
    if (!norm || seen.has(norm)) return;
    seen.add(norm);
    const normalizedLang =
      lang === "python" || lang === "html" || lang === "sql" ? lang : "c";
    blocks.push({ lang: normalizedLang, code: clean });
  };

  if (Array.isArray(q.prompt_data?.code_blocks)) {
    for (const blk of q.prompt_data.code_blocks) {
      if (blk?.code) push(blk.lang || "c", blk.code);
    }
  }
  if (typeof q.stimulus_meta?.code === "string") {
    const metaLang =
      typeof q.stimulus_meta?.programming_lang === "string"
        ? q.stimulus_meta.programming_lang
        : "c";
    push(metaLang, q.stimulus_meta.code);
  }
  return blocks;
}

function getCqParts(q: ViewerQuestionItem) {
  if (
    Array.isArray(q.prompt_data?.sub_questions) &&
    q.prompt_data.sub_questions.length > 0
  ) {
    return q.prompt_data.sub_questions;
  }
  if (Array.isArray(q.prompt_data?.parts) && q.prompt_data.parts.length > 0) {
    return q.prompt_data.parts;
  }
  return [];
}

function BookletBlockView({
  block,
  questionSet,
  showAnswers,
  allowTables,
  keyPrefix,
}: {
  block: BookletBlock;
  questionSet: ViewerQuestionSetMeta;
  showAnswers: boolean;
  allowTables: boolean;
  keyPrefix: string;
}) {
  if (block.kind === "header") {
    const rawCode = (block.subjectCode ?? "").trim().replace(/\s+/g, "");
    const codeChars = rawCode
      ? toBanglaDigits(rawCode).slice(0, 3).split("")
      : [];
    while (codeChars.length > 0 && codeChars.length < 3) {
      codeChars.unshift("০");
    }
    const yearMatch = (questionSet.title ?? "").match(/20\d{2}|২০\d{2}/);
    const yearLabel = yearMatch ? toBanglaDigits(yearMatch[0]) : "";

    return (
      <div className="mb-1.5 pb-1 text-black">
        {(questionSet.institute_name || yearLabel) && (
          <div className="mb-0.5 flex items-center justify-between text-[0.86em] font-bold">
            {questionSet.institute_name ? (
              <span className="border border-black px-1.5 py-0.5 leading-tight">
                {questionSet.institute_name}
              </span>
            ) : (
              <span />
            )}
            <span>{yearLabel}</span>
          </div>
        )}

        <div className="text-center space-y-0.5">
          <h1 className="text-[1.15em] font-bold leading-tight text-black">
            {questionSet.title || "HSC প্রশ্নপত্র"}
          </h1>
          {(questionSet.paper_subject || questionSet.chapter_topic) && (
            <p className="text-[0.98em] font-bold leading-tight text-black">
              {questionSet.paper_subject
                ? `${questionSet.paper_subject} (সৃজনশীল)`
                : questionSet.chapter_topic}
            </p>
          )}
        </div>

        {codeChars.length === 3 && (
          <div className="mt-0.5 flex items-center justify-end gap-1 text-[0.84em] font-bold">
            <span>বিষয় কোড :</span>
            <div className="flex">
              {codeChars.map((d, i) => (
                <span
                  key={i}
                  className="inline-flex h-4 w-4 items-center justify-center border border-black text-center leading-none"
                >
                  {d}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="mt-1 flex items-center justify-between text-[0.86em] font-bold text-black">
          <span>
            সময়—
            {questionSet.duration_minutes
              ? `${toBanglaDigits(questionSet.duration_minutes)} মিনিট`
              : "—"}
          </span>
          <span>
            {showAnswers ? "শিক্ষক কপি • " : ""}
            পূর্ণমান—
            {questionSet.total_marks
              ? toBanglaDigits(questionSet.total_marks)
              : "—"}
          </span>
        </div>

        <p className="mt-0.5 text-center text-[0.8em] italic leading-snug text-black">
          [{block.boardInstruction}]
        </p>
      </div>
    );
  }

  if (block.kind === "section_banner") {
    return (
      <div className="my-2 py-0.5 text-center">
        <p className="text-[0.95em] font-bold text-slate-950">
          {block.title}
          {block.subtitle ? ` — ${block.subtitle}` : ""}
        </p>
        {block.instruction && (
          <p className="text-[0.82em] text-slate-700">({block.instruction})</p>
        )}
      </div>
    );
  }

  if (block.kind === "shared_mcq_group") {
    return (
      <div className="mb-2.5 space-y-1.5">
        <div className="rounded border border-slate-400 bg-slate-50/70 px-2.5 py-1.5">
          <p className="text-[0.88em] font-bold text-slate-900">
            {block.groupLabel}
          </p>
          {block.stimulusText && (
            <div className="mt-0.5 text-[0.95em] text-slate-900">
              <RichQuestionText text={block.stimulusText} />
            </div>
          )}
        </div>
        {block.items.map(({ question: q, displayNumber }) => (
          <div key={q.id} className="space-y-1 pl-0.5">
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
                {q.answer_data.explanation ? ` — ` : ""}
                {q.answer_data.explanation && (
                  <RichQuestionText
                    text={q.answer_data.explanation}
                    className="inline font-normal"
                  />
                )}
              </p>
            )}
          </div>
        ))}
      </div>
    );
  }

  // Regular question block (full / stimulus_only / parts_only / split_head / split_tail)
  const q = block.question;
  const showStim =
    block.partMode !== "parts_only" && block.partMode !== "split_tail";
  const showParts = block.partMode !== "stimulus_only";
  const codeBlocks = showStim ? collectUniqueCodeBlocks(q) : [];
  const allCqParts = showParts ? getCqParts(q) : [];
  const splitCount = block.splitHeadPartCount ?? 1;
  const cqParts =
    block.partMode === "split_head"
      ? allCqParts.slice(0, splitCount)
      : block.partMode === "split_tail"
        ? allCqParts.slice(splitCount)
        : allCqParts;
  const rawStimulusDiagram = showStim ? q.stimulus_meta?.diagram : undefined;
  const parsedStimulusDiagram = parseDiagramSafe(rawStimulusDiagram);

  const rawDedupedStimulus =
    showStim && q.stimulus_text
      ? normalizeMeasurementPunctuation(
          stripDuplicateFencedCode(
            sanitizeText(q.stimulus_text),
            codeBlocks.map((b) => b.code)
          )
        )
      : "";

  // Layer B: deterministic text-to-diagram recovery so Web Viewer matches DOCX 1:1
  const inferredFromText =
    showStim && !parsedStimulusDiagram
      ? inferDiagramFromText(rawDedupedStimulus)
      : null;
  const resolvedDiagram =
    parsedStimulusDiagram ?? inferredFromText?.diagram ?? null;
  const baseStimulus = inferredFromText
    ? inferredFromText.strippedStimulus
    : rawDedupedStimulus;

  let dedupedStimulus = resolvedDiagram
    ? baseStimulus
        .replace(/\[চিত্র যুক্ত করুন[^\]]*\]/g, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim()
    : baseStimulus;
  if (
    resolvedDiagram &&
    (resolvedDiagram.type === "data_table" ||
      resolvedDiagram.type === "truth_table")
  ) {
    dedupedStimulus = stripMarkdownTables(dedupedStimulus);
  }
  const allSubQuestionsText = allCqParts.map((p) => p.text).join(" ");

  return (
    <div className="mb-2.5 space-y-1.5">
      {q.question_type === "MCQ" ? (
        <div className="space-y-1">
          {dedupedStimulus && (
            <div className="rounded border border-slate-300 bg-slate-50/70 px-2 py-1 text-[0.94em]">
              <RichQuestionText text={dedupedStimulus} />
            </div>
          )}
          {Boolean(resolvedDiagram) && (
            <div className="max-w-full overflow-hidden">
              <DiagramRenderer
                rawDiagram={resolvedDiagram}
                diagramKey={`${keyPrefix}-${q.id}-stim`}
                allowTables={allowTables}
                showTeacherWarnings={showAnswers}
                stimulusText={dedupedStimulus}
                subQuestionsText={allSubQuestionsText}
              />
            </div>
          )}
          <div className="flex items-start gap-1">
            <span className="font-bold">
              {toBanglaDigits(block.displayNumber)}।
            </span>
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
      ) : q.question_type === "CQ" ? (
        <div className="space-y-1.5">
          <div className="flex items-start gap-1.5">
            <span className="font-bold text-slate-950">
              {toBanglaDigits(block.displayNumber)}।
              {block.partMode === "parts_only" || block.partMode === "split_tail"
                ? " (চলমান)"
                : ""}
            </span>
            {dedupedStimulus && (
              <div className="flex-1 text-slate-900">
                <RichQuestionText text={dedupedStimulus} />
              </div>
            )}
          </div>

          {Boolean(resolvedDiagram) && (
            <div className="max-w-full overflow-hidden">
              <DiagramRenderer
                rawDiagram={resolvedDiagram}
                diagramKey={`${keyPrefix}-${q.id}-stim`}
                allowTables={allowTables}
                showTeacherWarnings={showAnswers}
                stimulusText={dedupedStimulus}
                subQuestionsText={allSubQuestionsText}
              />
            </div>
          )}

          {codeBlocks.length > 0 && (
            <div className="space-y-1">
              {codeBlocks.map((blk, bIdx) => (
                <div
                  key={bIdx}
                  className="rounded border border-slate-400 bg-slate-50"
                >
                  <div className="flex items-center gap-1 border-b border-slate-300 bg-slate-100 px-2 py-0.5 text-[0.75em] font-bold uppercase text-slate-700">
                    <Code2 className="h-3 w-3" aria-hidden="true" />
                    <span>{blk.lang}</span>
                  </div>
                  <pre className="overflow-x-auto p-1.5 text-[0.82em] leading-snug text-slate-950">
                    <code>{blk.code}</code>
                  </pre>
                </div>
              ))}
            </div>
          )}

          {cqParts.length > 0 && (
            <div className="space-y-0.5 pl-2">
              {cqParts.map((sub) => (
                <div
                  key={sub.label}
                  className="flex items-start justify-between gap-2"
                >
                  <div className="flex flex-1 items-start gap-1">
                    <span className="font-semibold">({sub.label})</span>
                    <RichQuestionText text={sub.text} className="flex-1" />
                  </div>
                  <span className="shrink-0 font-semibold text-black">
                    {toBanglaDigits(sub.marks)}
                  </span>
                </div>
              ))}
            </div>
          )}

          {showAnswers &&
            showParts &&
            Array.isArray(q.answer_data?.answers) &&
            q.answer_data.answers.length > 0 && (
              <div className="mt-1 rounded border border-emerald-300 bg-emerald-50/50 p-1.5 text-[0.88em] space-y-0.5">
                <p className="font-bold text-emerald-900">উত্তর:</p>
                {q.answer_data.answers.map((ans) => (
                  <div key={ans.label} className="flex gap-1">
                    <span className="font-bold">{ans.label})</span>
                    <RichQuestionText text={ans.text} className="flex-1" />
                  </div>
                ))}
              </div>
            )}
        </div>
      ) : (
        /* GRAMMAR */
        <div className="space-y-1">
          <div className="flex items-start gap-1">
            <span className="font-bold">
              {toBanglaDigits(block.displayNumber)}।
            </span>
            {q.prompt_data?.instruction && (
              <RichQuestionText
                text={q.prompt_data.instruction}
                className="flex-1 font-semibold"
              />
            )}
          </div>
          {Array.isArray(q.prompt_data?.items) && (
            <ol className="space-y-0.5 pl-4">
              {q.prompt_data.items.map((it) => (
                <li key={it.number} className="flex gap-1">
                  <span className="font-semibold">
                    {toBanglaDigits(it.number)}.
                  </span>
                  <RichQuestionText text={it.text} className="flex-1" />
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}

function BookletPanel({
  page,
  totalContentPages,
  preset,
  density,
  questionSet,
  showAnswers,
  allowTables,
  innerTwoColMcq,
  isLeftPanel,
}: {
  page: BookletPage | undefined;
  totalContentPages: number;
  preset: BookletPresetConfig;
  density: BookletDensity;
  questionSet: ViewerQuestionSetMeta;
  showAnswers: boolean;
  allowTables: boolean;
  innerTwoColMcq: boolean;
  isLeftPanel: boolean;
}) {
  const densityCfg = BOOKLET_DENSITIES[density];
  const effectiveFontPt =
    preset.id === "a4_fold" ? densityCfg.fontSizePt : densityCfg.fontSizePt + 1;
  void totalContentPages;

  const allMcqOnPage =
    page &&
    !page.isBlankFiller &&
    page.blocks.length > 0 &&
    page.blocks.every(
      (b) =>
        b.kind === "header" ||
        b.kind === "shared_mcq_group" ||
        (b.kind === "question" && b.question.question_type === "MCQ")
    );
  const useTwoColBody =
    preset.supportsInnerTwoColMcq && innerTwoColMcq && Boolean(allMcqOnPage);

  return (
    <div
      className={`relative flex flex-col justify-between bg-white text-slate-950 ${
        isLeftPanel ? "border-r border-dashed border-slate-300" : ""
      }`}
      style={{
        width: `${preset.panelWidthMm}mm`,
        height: `${preset.panelHeightMm}mm`,
        paddingLeft: `${preset.panelPaddingXMm}mm`,
        paddingRight: `${preset.panelPaddingXMm}mm`,
        paddingTop: `${preset.panelPaddingYMm}mm`,
        paddingBottom: `${preset.panelPaddingYMm}mm`,
        fontSize: `${effectiveFontPt}pt`,
        lineHeight: densityCfg.lineHeightRatio + 0.28,
        overflow: "hidden",
      }}
    >
      {/* Subtle top & bottom fold tick marks on the inner spine edge */}
      {isLeftPanel && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-[1px] top-0 h-3 w-[1px] bg-slate-500"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-[1px] bottom-0 h-3 w-[1px] bg-slate-500"
          />
        </>
      )}

      {/* Panel Body */}
      <div className="flex-1 overflow-hidden">
        {!page || page.isBlankFiller ? (
          <div className="h-full" />
        ) : (
          <>
            {/* Authentic HSC Board top page number on pages 2, 3, 4 (plain digit only, no dashes, none on Page 1) */}
            {page.pageNumber > 1 && (
              <div className="mb-0.5 text-center text-[0.95em] font-bold text-black">
                {toBanglaDigits(page.pageNumber)}
              </div>
            )}

            {useTwoColBody ? (
              <div>
                {page.blocks
                  .filter((b) => b.kind === "header")
                  .map((blk) => (
                    <BookletBlockView
                      key={blk.id}
                      block={blk}
                      questionSet={questionSet}
                      showAnswers={showAnswers}
                      allowTables={allowTables}
                      keyPrefix={`p${page.pageNumber}`}
                    />
                  ))}
                <div className="columns-2 gap-4">
                  {page.blocks
                    .filter((b) => b.kind !== "header")
                    .map((blk) => (
                      <div key={blk.id} className="break-inside-avoid">
                        <BookletBlockView
                          block={blk}
                          questionSet={questionSet}
                          showAnswers={showAnswers}
                          allowTables={allowTables}
                          keyPrefix={`p${page.pageNumber}`}
                        />
                      </div>
                    ))}
                </div>
              </div>
            ) : (
              (() => {
                const hasCqOnPage = page.blocks.some(
                  (b) => b.kind === "question" && b.question.question_type === "CQ"
                );
                let insertedMarksColHeader = false;
                return page.blocks.map((blk) => {
                  const showMarksHeaderNow =
                    hasCqOnPage &&
                    !insertedMarksColHeader &&
                    blk.kind !== "header" &&
                    blk.kind !== "section_banner";
                  if (showMarksHeaderNow) insertedMarksColHeader = true;
                  return (
                    <div key={blk.id}>
                      {showMarksHeaderNow && (
                        <div className="mb-0.5 text-right text-[0.82em] font-bold text-black">
                          নম্বর
                        </div>
                      )}
                      <BookletBlockView
                        block={blk}
                        questionSet={questionSet}
                        showAnswers={showAnswers}
                        allowTables={allowTables}
                        keyPrefix={`p${page.pageNumber}`}
                      />
                    </div>
                  );
                });
              })()
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function BookletPrintView({
  questionSet,
  questions,
  presetId,
  showAnswers,
  printSideFilter,
  density,
  allowSubpartSplit,
  subjectCode = "",
  innerTwoColMcq = false,
  onChangePrintSideFilter,
  onChangeDensity,
  onChangeAllowSubpartSplit,
  onChangeSubjectCode,
  onChangeInnerTwoColMcq,
}: BookletPrintViewProps) {
  const preset = BOOKLET_PRESETS[presetId];
  const densityCfg = BOOKLET_DENSITIES[density];
  const effectiveFontPt =
    preset.id === "a4_fold" ? densityCfg.fontSizePt : densityCfg.fontSizePt + 1;
  const allowTables =
    typeof questionSet.allow_tables === "boolean"
      ? questionSet.allow_tables
      : !isHigherMathPaper(questionSet.paper_subject);
  void BOARD_LAYOUT_CONFIG;
  const measureContainerRef = useRef<HTMLDivElement | null>(null);
  const previewWrapRef = useRef<HTMLDivElement | null>(null);
  const [previewScale, setPreviewScale] = useState(1);

  const sheetWidthPx = (preset.sheetWidthMm * 96) / 25.4;
  const sheetHeightPx = (preset.sheetHeightMm * 96) / 25.4;

  // Responsive fit-to-width scaling on laptop/tablet screens (no right-edge clipping or horizontal scrollbar)
  useEffect(() => {
    const el = previewWrapRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;

    const updateScale = () => {
      const avail = el.clientWidth;
      if (avail > 0) {
        setPreviewScale(Math.min(1, (avail - 4) / sheetWidthPx));
      }
    };

    updateScale();
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);
    return () => ro.disconnect();
  }, [sheetWidthPx]);

  const blocks = useMemo(
    () => buildBookletBlocks(questionSet, questions, { subjectCode }),
    [questionSet, questions, subjectCode]
  );

  const estimated = useMemo(
    () =>
      buildBookletPagesEstimated(questionSet, questions, presetId, {
        includeAnswers: showAnswers,
        subjectCode,
        density,
        allowSubpartSplit,
        allowTables,
        safetyBufferRatio: 0.04,
      }),
    [questionSet, questions, presetId, showAnswers, subjectCode, density, allowSubpartSplit, allowTables]
  );

  const [measuredPages, setMeasuredPages] = useState<{
    contentCount: number;
    pages: BookletPage[];
  } | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function measure() {
      // Single Source of Truth: for a4_fold (Option 3: 1 sheet, 2 sides, 4|1 & 2|3) or allowSubpartSplit,
      // ALWAYS use the shared paginator `estimated` so Web Viewer, PDF Print, and .docx match 1:1!
      if (presetId === "a4_fold" || allowSubpartSplit) {
        if (!cancelled) setMeasuredPages(null);
        return;
      }
      if (typeof document !== "undefined" && document.fonts?.ready) {
        await document.fonts.ready;
      }
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      );
      if (cancelled || !measureContainerRef.current) return;

      const nodeMap = new Map<string, number>();
      const children = measureContainerRef.current.querySelectorAll<HTMLElement>(
        "[data-booklet-block-id]"
      );
      children.forEach((el) => {
        const id = el.dataset.bookletBlockId;
        if (id) {
          nodeMap.set(id, el.offsetHeight);
        }
      });

      if (nodeMap.size === 0) return;

      const usableH = getUsablePanelHeightPx(preset);
      const contentPages = packBlocksIntoPages(blocks, nodeMap, usableH, 0.04);
      const padded = padPagesToMultipleOfFour(contentPages);

      if (!cancelled) {
        setMeasuredPages({
          contentCount: contentPages.length,
          pages: padded,
        });
      }
    }

    measure();
    return () => {
      cancelled = true;
    };
  }, [blocks, preset, presetId, showAnswers, innerTwoColMcq, density, allowSubpartSplit, allowTables]);

  const activePages = measuredPages?.pages ?? estimated.paddedPages;
  const contentPagesCount =
    measuredPages?.contentCount ?? estimated.contentPages.length;

  const imposition = useMemo(
    () => buildBookletSpreads(contentPagesCount),
    [contentPagesCount]
  );

  const visibleSpreads = useMemo(() => {
    if (printSideFilter === "fronts") return imposition.getAllFronts();
    if (printSideFilter === "backs") return imposition.getAllBacks();
    return imposition.spreads;
  }, [imposition, printSideFilter]);

  const pageByNumber = useMemo(
    () => new Map(activePages.map((p) => [p.pageNumber, p])),
    [activePages]
  );

  const measureWidthMm = preset.panelWidthMm - preset.panelPaddingXMm * 2;

  return (
    <div className="space-y-4 print:space-y-0">
      {/* Dynamic @page landscape print stylesheet (active only when BookletPrintView is mounted) */}
      <style>{`
        @media print {
          @page {
            size: ${preset.cssPageSize};
            margin: 0;
          }
          .booklet-scale-box {
            width: auto !important;
            height: auto !important;
            overflow: visible !important;
          }
          .booklet-scale-inner {
            transform: none !important;
          }
          .booklet-sheet {
            width: ${preset.sheetWidthMm}mm !important;
            height: ${preset.sheetHeightMm}mm !important;
            break-after: page;
            page-break-after: always;
            overflow: hidden !important;
            box-shadow: none !important;
            border: none !important;
            margin: 0 !important;
            border-radius: 0 !important;
          }
          .booklet-sheet:last-of-type {
            break-after: auto;
            page-break-after: auto;
          }
        }
      `}</style>

      {/* Booklet Controls & Duplex Print Guide (Hidden in print) */}
      <section className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-3 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-emerald-950">
            <Scissors className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>
              {formatCqBoardBanner(
                preset.labelBn,
                imposition.totalPages,
                imposition.sheetCount,
                imposition.spreads.length,
                presetId
              )}
            </span>
          </div>

          {/* Print side filter (All / Fronts / Backs for manual duplex) */}
          <div className="inline-flex rounded-xl border border-emerald-300 bg-white p-0.5 text-xs">
            {(
              [
                { id: "all", label: "সব পৃষ্ঠা" },
                { id: "fronts", label: "শুধু সামনের পিঠ" },
                { id: "backs", label: "শুধু পেছনের পিঠ" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangePrintSideFilter(opt.id)}
                className={
                  printSideFilter === opt.id
                    ? "rounded-lg bg-emerald-700 px-2.5 py-1 font-semibold text-white"
                    : "rounded-lg px-2.5 py-1 font-medium text-slate-700 hover:bg-emerald-50"
                }
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Density, Subpart-Split, Optional Subject Code + A3 inner 2-col MCQ toggle */}
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="inline-flex items-center gap-1.5">
            <span className="font-semibold text-slate-800">ফন্ট ডেনসিটি:</span>
            <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
              {(["normal", "compact", "ultra_compact"] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onChangeDensity(d)}
                  className={
                    density === d
                      ? "rounded-md bg-slate-900 px-2 py-0.5 font-semibold text-white"
                      : "rounded-md px-2 py-0.5 font-medium text-slate-700 hover:bg-slate-100"
                  }
                >
                  {BOOKLET_DENSITIES[d].labelBn}
                </button>
              ))}
            </div>
          </div>

          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-800">
            <input
              type="checkbox"
              checked={allowSubpartSplit}
              onChange={(e) => onChangeAllowSubpartSplit(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
            />
            <span>প্রয়োজনে ক/খ/গ ভাঙো (খালি জায়গা কমাও)</span>
          </label>

          <label className="inline-flex items-center gap-2 font-medium text-slate-800">
            <span>বিষয় কোড (ঐচ্ছিক):</span>
            <input
              type="text"
              value={subjectCode}
              onChange={(e) => onChangeSubjectCode(e.target.value)}
              placeholder="যেমন: ২৭৫"
              className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </label>

          {preset.supportsInnerTwoColMcq && (
            <label className="inline-flex cursor-pointer items-center gap-2 font-medium text-slate-800">
              <input
                type="checkbox"
                checked={innerTwoColMcq}
                onChange={(e) => onChangeInnerTwoColMcq(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
              />
              <span>A4 প্যানেলের ভেতরে MCQ ২-কলামে দেখাও</span>
            </label>
          )}
        </div>

        {/* Helpful note when all content fits in <= 2 pages on a4_fold */}
        {preset.id === "a4_fold" && contentPagesCount <= 2 && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900">
            সব প্রশ্ন ২ পাতায় এঁটে গেছে—চাইলে ফন্ট{" "}
            <strong>স্বাভাবিক (10pt)</strong> করে ৩–৪ পাতায় ছড়িয়ে নিতে পারেন।
          </p>
        )}

        {/* Duplex printing instructions */}
        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-white/80 px-3 py-2 text-xs text-slate-700 leading-relaxed">
          <Info
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
            aria-hidden="true"
          />
          <div className="space-y-0.5">
            <p>
              <strong>অটো-ডুপ্লেক্স প্রিন্টার:</strong> Paper Size ={" "}
              {preset.id === "a3_fold" ? "A3" : "A4"}, Orientation = Landscape,
              Scale = 100%, Print on both sides ={" "}
              <strong>Flip on short edge</strong>।
            </p>
            <p>
              <strong>সাধারণ প্রিন্টার (ম্যানুয়াল এপাশ-ওপাশ):</strong> আগে{" "}
              <em>&ldquo;শুধু সামনের পিঠ&rdquo;</em> প্রিন্ট দিন, তারপর কাগজগুলো
              উল্টে (short edge) <em>&ldquo;শুধু পেছনের পিঠ&rdquo;</em> প্রিন্ট
              দিন।
            </p>
          </div>
        </div>
      </section>

      {/* Off-screen hidden measurer at exact panel content width */}
      <div
        ref={measureContainerRef}
        aria-hidden="true"
        className="pointer-events-none fixed -left-[9999px] top-0 opacity-0 print:hidden"
        style={{
          width: `${measureWidthMm}mm`,
          fontSize: `${effectiveFontPt}pt`,
          lineHeight: densityCfg.lineHeightRatio + 0.28,
        }}
      >
        {blocks.map((blk) => (
          <div key={blk.id} data-booklet-block-id={blk.id}>
            <BookletBlockView
              block={blk}
              questionSet={questionSet}
              showAnswers={showAnswers}
              allowTables={allowTables}
              keyPrefix="measure"
            />
          </div>
        ))}
      </div>

      {/* Rendered Imposed Spreads (responsive fit-to-width on screen, exact mm in print) */}
      <div ref={previewWrapRef} className="space-y-6 print:space-y-0">
        {visibleSpreads.map((spread) => {
          const leftPageObj = pageByNumber.get(spread.leftPage);
          const rightPageObj = pageByNumber.get(spread.rightPage);
          const sideBn =
            spread.side === "front" ? "সামনের পিঠ (Front)" : "পেছনের পিঠ (Back)";

          return (
            <div
              key={`${spread.sheetNumber}-${spread.side}`}
              className="space-y-1.5 print:space-y-0"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-slate-600 print:hidden">
                <span>
                  কাগজ {toBanglaDigits(spread.sheetNumber)} — {sideBn}
                </span>
                <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] text-slate-800">
                  বাম পাতা: {toBanglaDigits(spread.leftPage)} | ডান পাতা:{" "}
                  {toBanglaDigits(spread.rightPage)}
                </span>
              </div>

              <div
                className="booklet-scale-box mx-auto overflow-hidden print:overflow-visible"
                style={{
                  width: `${Math.round(sheetWidthPx * previewScale)}px`,
                  height: `${Math.round(sheetHeightPx * previewScale)}px`,
                }}
              >
                <div
                  className="booklet-scale-inner origin-top-left"
                  style={{
                    transform: `scale(${previewScale})`,
                    width: `${preset.sheetWidthMm}mm`,
                    height: `${preset.sheetHeightMm}mm`,
                  }}
                >
                  <div
                    className="booklet-sheet flex border border-slate-300 bg-white shadow-md"
                    style={{
                      width: `${preset.sheetWidthMm}mm`,
                      height: `${preset.sheetHeightMm}mm`,
                    }}
                  >
                    <BookletPanel
                      page={leftPageObj}
                      totalContentPages={contentPagesCount}
                      preset={preset}
                      density={density}
                      questionSet={questionSet}
                      showAnswers={showAnswers}
                      allowTables={allowTables}
                      innerTwoColMcq={innerTwoColMcq}
                      isLeftPanel={true}
                    />
                    <BookletPanel
                      page={rightPageObj}
                      totalContentPages={contentPagesCount}
                      preset={preset}
                      density={density}
                      questionSet={questionSet}
                      showAnswers={showAnswers}
                      allowTables={allowTables}
                      innerTwoColMcq={innerTwoColMcq}
                      isLeftPanel={false}
                    />
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
