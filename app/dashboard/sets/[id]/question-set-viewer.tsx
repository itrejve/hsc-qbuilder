"use client";

import { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Code2,
  Columns2,
  Copy,
  FileDown,
  FileText,
  GraduationCap,
  Loader2,
  Printer,
  RefreshCw,
  Tag,
  UserCheck,
} from "lucide-react";
import { BookletPrintView } from "@/components/booklet-print-view";
import { DiagramRenderer } from "@/components/diagrams/diagram-renderer";
import { McqFlatA4View } from "@/components/mcq-flat-a4-view";
import { RichQuestionText } from "@/components/rich-question-text";
import {
  detectQuestionSetKind,
  getDefaultLayoutForKind,
  type BookletDensity,
  type BookletPresetId,
  type BookletPrintSideFilter,
  type McqSetCode,
  type ViewerLayoutMode,
} from "@/lib/export/booklet-imposition";
import type {
  GeneratedAnswerData,
  GeneratedCodeBlock,
  GeneratedPromptData,
  QuestionKind,
} from "@/lib/ai/prompts";
import { parseDiagramSafe } from "@/lib/types/diagram";
import {
  normalizeCodeForCompare,
  sanitizeText,
  stripDuplicateFencedCode,
  stripMarkdownTables,
} from "@/lib/ai/script-guard";
import {
  getHscPaperPattern,
  isHigherMathPaper,
} from "@/lib/config/hsc-pattern";
import {
  exportQuestionSetToDocx,
  type DocxFontMode,
  type ExportColumnLayout,
  type ExportCopyMode,
} from "@/lib/export/docx-export";
import { buildPlainTextForBijoyCopy } from "@/lib/export/unicode-to-bijoy";
import {
  DIFFICULTY_TIER_LABELS_BN,
  STYLE_TAG_LABELS_BN,
  type ChapterPlanSlotConfig,
  type DifficultyTier,
  type StyleTag,
} from "@/lib/types/question";

export interface ViewerQuestionItem {
  id: string;
  position: number;
  question_type: QuestionKind;
  difficulty_tier: DifficultyTier;
  style_tag: StyleTag;
  stimulus_text: string | null;
  stimulus_meta: Record<string, unknown> | null;
  prompt_data: GeneratedPromptData;
  answer_data: GeneratedAnswerData;
  verification_status: string | null;
  verification_notes: string | null;
}

export interface ViewerQuestionSetMeta {
  id: string;
  title: string | null;
  institute_name: string | null;
  paper_subject: string | null;
  chapter_topic: string | null;
  duration_minutes: number | null;
  total_marks: number | null;
  allow_tables?: boolean | null;
  chapter_plan?: ChapterPlanSlotConfig[] | null;
}

function collectUniqueCodeBlocks(q: ViewerQuestionItem): GeneratedCodeBlock[] {
  const blocks: GeneratedCodeBlock[] = [];
  const seen = new Set<string>();

  const pushUnique = (lang: string, code: string) => {
    const cleanCode = sanitizeText(code);
    const norm = normalizeCodeForCompare(cleanCode);
    if (!norm || seen.has(norm)) return;
    seen.add(norm);
    const normalizedLang =
      lang === "python" || lang === "html" || lang === "sql" ? lang : "c";
    blocks.push({ lang: normalizedLang, code: cleanCode });
  };

  if (Array.isArray(q.prompt_data?.code_blocks)) {
    for (const block of q.prompt_data.code_blocks) {
      if (block?.code) pushUnique(block.lang || "c", block.code);
    }
  }

  const metaCode =
    typeof q.stimulus_meta?.code === "string" ? q.stimulus_meta.code : null;
  if (metaCode) {
    const metaLang =
      typeof q.stimulus_meta?.programming_lang === "string"
        ? q.stimulus_meta.programming_lang
        : "c";
    pushUnique(metaLang, metaCode);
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

function getVerificationBadge(status?: string | null) {
  if (status === "program_verified") {
    return {
      label: "প্রোগ্রাম যাচাইকৃত",
      className: "border-emerald-200 bg-emerald-50 text-emerald-800",
      verified: true,
    };
  }
  if (status === "ai_verified") {
    return {
      label: "AI যাচাইকৃত",
      className: "border-emerald-200 bg-emerald-50 text-emerald-800",
      verified: true,
    };
  }
  return {
    label: "রিভিউ প্রয়োজন",
    className: "border-amber-200 bg-amber-50 text-amber-800",
    verified: false,
  };
}

export function QuestionSetViewer({
  questionSet,
  initialQuestions,
  buildTag = "local",
}: {
  questionSet: ViewerQuestionSetMeta;
  initialQuestions: ViewerQuestionItem[];
  buildTag?: string;
}) {
  const [questions, setQuestions] =
    useState<ViewerQuestionItem[]>(initialQuestions);

  const setKind = detectQuestionSetKind(questions);
  const isMixedSet = setKind === "MIXED";

  // For MIXED sets, separate MCQ (Flat A4 Portrait) and CQ (Folded Booklet) cleanly
  const [mixedActivePart, setMixedActivePart] = useState<"MCQ" | "CQ">("MCQ");
  const activeKind = isMixedSet ? mixedActivePart : setKind;

  // Format-aware Export & Print controls
  const [layoutMode, setLayoutMode] = useState<ViewerLayoutMode>(() =>
    getDefaultLayoutForKind(
      isMixedSet ? "MCQ" : detectQuestionSetKind(initialQuestions)
    )
  );
  const [printSideFilter, setPrintSideFilter] =
    useState<BookletPrintSideFilter>("all");
  const [bookletDensity, setBookletDensity] =
    useState<BookletDensity>("compact");
  const [allowSubpartSplit, setAllowSubpartSplit] = useState(false);
  const [subjectCode, setSubjectCode] = useState("");
  const [setCode, setSetCode] = useState<McqSetCode>("ক");
  const [innerTwoColMcq, setInnerTwoColMcq] = useState(false);
  const [copyMode, setCopyMode] = useState<ExportCopyMode>("student");
  const [showDifficultyBadges, setShowDifficultyBadges] = useState(false);

  const activeQuestions = isMixedSet
    ? questions.filter((q) => q.question_type === mixedActivePart)
    : questions;

  // Guard: MCQ NEVER uses folded booklet; CQ NEVER uses mcq_flat_a4
  const effectiveLayoutMode: ViewerLayoutMode =
    activeKind === "MCQ" && (layoutMode === "a4_fold" || layoutMode === "a3_fold")
      ? "mcq_flat_a4"
      : activeKind !== "MCQ" && layoutMode === "mcq_flat_a4"
        ? getDefaultLayoutForKind(activeKind)
        : layoutMode;

  const columns: ExportColumnLayout = effectiveLayoutMode === "2col" ? 2 : 1;
  const isMcqFlatA4 = effectiveLayoutMode === "mcq_flat_a4";
  const activeBookletPreset: BookletPresetId | undefined =
    effectiveLayoutMode === "a4_fold" || effectiveLayoutMode === "a3_fold"
      ? effectiveLayoutMode
      : undefined;

  function handleSwitchMixedPart(nextPart: "MCQ" | "CQ") {
    setMixedActivePart(nextPart);
    setLayoutMode(getDefaultLayoutForKind(nextPart));
  }

  // Action states
  const [regeneratingId, setRegeneratingId] = useState<string | null>(null);
  const [exportingMode, setExportingMode] = useState<DocxFontMode | null>(null);
  const [bijoyCopied, setBijoyCopied] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const showAnswers = copyMode === "teacher";
  const paperPattern = getHscPaperPattern(questionSet.paper_subject);
  const higherMathMode = isHigherMathPaper(questionSet.paper_subject);
  const effectiveAllowTables =
    typeof questionSet.allow_tables === "boolean"
      ? questionSet.allow_tables
      : !higherMathMode;
  const cqQuestions = activeQuestions.filter((q) => q.question_type === "CQ");
  const getResolvedCqSection = (q: ViewerQuestionItem, cqIndex: number) => {
    const planSection = questionSet.chapter_plan?.[cqIndex]?.section;
    const promptDivision = (
      q.prompt_data as { division?: string; section?: string } | undefined
    )?.division;
    return planSection ?? q.prompt_data?.section ?? promptDivision;
  };
  const hasHigherMathSections =
    higherMathMode &&
    cqQuestions.length > 0 &&
    cqQuestions.some((q, idx) => {
      const sec = getResolvedCqSection(q, idx);
      return sec === "ক-বিভাগ" || sec === "খ-বিভাগ";
    });

  // Order questions so Higher Math CQs are cleanly grouped under ক-বিভাগ then খ-বিভাগ
  const orderedForDisplay: Array<{
    question: ViewerQuestionItem;
    sectionHeader?: { title: string; subtitle?: string; instruction?: string };
  }> = [];

  if (hasHigherMathSections) {
    const nonCqs = activeQuestions.filter((q) => q.question_type !== "CQ");
    const kaCqs = cqQuestions.filter(
      (q, idx) => getResolvedCqSection(q, idx) !== "খ-বিভাগ"
    );
    const khaCqs = cqQuestions.filter(
      (q, idx) => getResolvedCqSection(q, idx) === "খ-বিভাগ"
    );

    nonCqs.forEach((q) => orderedForDisplay.push({ question: q }));
    kaCqs.forEach((q, i) =>
      orderedForDisplay.push({
        question: q,
        sectionHeader:
          i === 0
            ? {
                title: "ক-বিভাগ",
                subtitle: paperPattern.higher_math_sections?.ka,
                instruction: paperPattern.higher_math_sections?.instruction,
              }
            : undefined,
      })
    );
    khaCqs.forEach((q, i) =>
      orderedForDisplay.push({
        question: q,
        sectionHeader:
          i === 0
            ? {
                title: "খ-বিভাগ",
                subtitle: paperPattern.higher_math_sections?.kha,
              }
            : undefined,
      })
    );
  } else {
    activeQuestions.forEach((q) => orderedForDisplay.push({ question: q }));
  }

  function handleChangeCopyMode(nextMode: ExportCopyMode) {
    setCopyMode(nextMode);
    // Default difficulty badges OFF in student copy, ON in teacher copy
    setShowDifficultyBadges(nextMode === "teacher");
  }

  async function handleExportDocx(fontMode: DocxFontMode) {
    setErrorMessage(null);
    setExportingMode(fontMode);
    try {
      await exportQuestionSetToDocx(questionSet, activeQuestions, {
        fontMode,
        copyMode,
        columns,
        showDifficultyBadges,
        mcqFlatA4: isMcqFlatA4,
        bookletPreset: activeBookletPreset,
        bookletDensity: activeBookletPreset ? bookletDensity : undefined,
        allowSubpartSplit: activeBookletPreset ? allowSubpartSplit : undefined,
        subjectCode: subjectCode.trim() || undefined,
        setCode: isMcqFlatA4 ? setCode : undefined,
        printSideFilter: activeBookletPreset ? printSideFilter : undefined,
      });
    } catch {
      setErrorMessage(
        "Word (.docx) ফাইল তৈরি করতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।"
      );
    } finally {
      setExportingMode(null);
    }
  }

  async function handleCopyBijoyText() {
    setErrorMessage(null);
    try {
      const text = buildPlainTextForBijoyCopy(questionSet, activeQuestions, {
        includeAnswers: showAnswers,
      });
      await navigator.clipboard.writeText(text);
      setBijoyCopied(true);
      setTimeout(() => setBijoyCopied(false), 2500);
    } catch {
      setErrorMessage(
        "ক্লিপবোর্ডে কপি করা যায়নি। অনুগ্রহ করে ব্রাউজারের কপি অনুমতি যাচাই করুন।"
      );
    }
  }

  function handlePrintPdf() {
    setErrorMessage(null);
    window.print();
  }

  async function handleRegenerate(questionId: string) {
    setErrorMessage(null);
    setRegeneratingId(questionId);

    try {
      const response = await fetch(`/api/questions/${questionId}/regenerate`, {
        method: "POST",
      });
      const data = (await response.json().catch(() => null)) as {
        question?: ViewerQuestionItem;
        error?: string;
      } | null;

      if (!response.ok || !data?.question) {
        setErrorMessage(
          data?.error ?? "প্রশ্নটি পুনরায় তৈরি করা যায়নি। আবার চেষ্টা করুন।"
        );
        return;
      }

      setQuestions((prev) =>
        prev.map((q) => (q.id === questionId ? { ...q, ...data.question } : q))
      );
    } catch {
      setErrorMessage("সার্ভারের সাথে সংযোগে সমস্যা হয়েছে। আবার চেষ্টা করুন।");
    } finally {
      setRegeneratingId(null);
    }
  }

  return (
    <div className="space-y-6 print:space-y-4">
      {/* Export & Print Toolbar (Hidden in print) */}
      <section
        aria-label="প্রিন্ট ও এক্সপোর্ট কন্ট্রোল"
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4 print:hidden"
      >
        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
          <span className="font-semibold text-slate-700">প্রশ্নপত্র ভিউয়ার</span>
          <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600">
            build: {buildTag}
          </span>
        </div>
        {/* MIXED Set Part Switcher (MCQ Flat A4 Portrait vs CQ Folded Booklet) */}
        {isMixedSet && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/70 px-3.5 py-2.5">
            <span className="text-xs font-bold text-indigo-950">
              মিশ্র প্রশ্নপত্র — আলাদা অংশ নির্বাচন করে প্রিন্ট/ডাউনলোড করুন:
            </span>
            <div className="inline-flex rounded-lg border border-indigo-300 bg-white p-0.5 text-xs">
              <button
                type="button"
                onClick={() => handleSwitchMixedPart("MCQ")}
                className={
                  mixedActivePart === "MCQ"
                    ? "rounded-md bg-sky-700 px-3 py-1 font-semibold text-white"
                    : "rounded-md px-3 py-1 font-medium text-slate-700 hover:bg-sky-50"
                }
              >
                MCQ অংশ (ফ্ল্যাট A4, ২-কলাম)
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMixedPart("CQ")}
                className={
                  mixedActivePart === "CQ"
                    ? "rounded-md bg-emerald-700 px-3 py-1 font-semibold text-white"
                    : "rounded-md px-3 py-1 font-medium text-slate-700 hover:bg-emerald-50"
                }
              >
                CQ অংশ (বোর্ড বুকলেট)
              </button>
            </div>
          </div>
        )}

        {/* Row 1: Layout, Copy Mode & Badge Toggles */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            {/* Format-aware Layout Switcher */}
            <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-slate-50 p-1 gap-0.5">
              {activeKind === "MCQ" && (
                <button
                  type="button"
                  onClick={() => setLayoutMode("mcq_flat_a4")}
                  className={
                    effectiveLayoutMode === "mcq_flat_a4"
                      ? "inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-3 py-1.5 text-xs font-semibold text-white"
                      : "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-sky-800"
                  }
                >
                  <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>বোর্ড MCQ — ফ্ল্যাট A4, ২-কলাম</span>
                </button>
              )}

              {activeKind === "CQ" && (
                <>
                  <button
                    type="button"
                    onClick={() => setLayoutMode("a4_fold")}
                    className={
                      effectiveLayoutMode === "a4_fold"
                        ? "inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white"
                        : "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-emerald-800"
                    }
                  >
                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>বোর্ড বুকলেট (A4 ভাঁজ → A5)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLayoutMode("a3_fold")}
                    className={
                      effectiveLayoutMode === "a3_fold"
                        ? "inline-flex items-center gap-1.5 rounded-lg bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white"
                        : "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-700 hover:text-emerald-800"
                    }
                  >
                    <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>বোর্ড বুকলেট (A3 ভাঁজ → A4)</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => setLayoutMode("1col")}
                className={
                  effectiveLayoutMode === "1col"
                    ? "inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                    : "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                }
              >
                <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                <span>১-কলাম</span>
              </button>

              {activeKind !== "MCQ" && (
                <button
                  type="button"
                  onClick={() => setLayoutMode("2col")}
                  className={
                    effectiveLayoutMode === "2col"
                      ? "inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
                      : "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                  }
                >
                  <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>২-কলাম (কোচিং প্রিন্ট)</span>
                </button>
              )}
            </div>

            {/* Student / Teacher Copy */}
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
              <button
                type="button"
                onClick={() => handleChangeCopyMode("student")}
                className={
                  copyMode === "student"
                    ? "inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white"
                    : "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                }
              >
                <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
                <span>শিক্ষার্থী কপি (প্রশ্নপত্র)</span>
              </button>
              <button
                type="button"
                onClick={() => handleChangeCopyMode("teacher")}
                className={
                  copyMode === "teacher"
                    ? "inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white"
                    : "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
                }
              >
                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>শিক্ষক কপি (উত্তরপত্র)</span>
              </button>
            </div>
          </div>

          {/* Difficulty badge toggle */}
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={showDifficultyBadges}
              onChange={(e) => setShowDifficultyBadges(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
            />
            <Tag className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            <span>কাঠিন্য ব্যাজ দেখাও</span>
          </label>
        </div>

        {/* Row 2: Export Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handlePrintPdf}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-800"
          >
            <Printer className="h-4 w-4" aria-hidden="true" />
            <span>PDF / প্রিন্ট</span>
          </button>

          <button
            type="button"
            disabled={exportingMode !== null}
            onClick={() => handleExportDocx("unicode")}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition hover:border-emerald-500 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {exportingMode === "unicode" ? (
              <Loader2 className="h-4 w-4 animate-spin text-emerald-700" aria-hidden="true" />
            ) : (
              <FileDown className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            )}
            <span>Word (.docx) — Unicode</span>
          </button>

          <button
            type="button"
            disabled={exportingMode !== null}
            onClick={() => handleExportDocx("bijoy")}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition hover:border-emerald-500 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {exportingMode === "bijoy" ? (
              <Loader2 className="h-4 w-4 animate-spin text-emerald-700" aria-hidden="true" />
            ) : (
              <FileDown className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            )}
            <span>Word (.docx) — Bijoy (SutonnyMJ)</span>
          </button>

          <button
            type="button"
            onClick={handleCopyBijoyText}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-100"
          >
            {bijoyCopied ? (
              <>
                <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />
                <span className="text-emerald-700">কপি হয়েছে!</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4 text-slate-600" aria-hidden="true" />
                <span>Bijoy টেক্সট কপি</span>
              </>
            )}
          </button>
        </div>

        <p className="text-xs text-slate-500">
          Bijoy (SutonnyMJ) ফাইল ঠিকমতো দেখতে কম্পিউটারে SutonnyMJ ফন্ট ইনস্টল
          থাকা প্রয়োজন; প্রিন্টের আগে জটিল যুক্তাক্ষর একবার যাচাই করে নিন।
        </p>
      </section>

      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 print:hidden"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* MCQ Flat A4 Portrait View OR CQ Folded Booklet View OR Standard 1-col / 2-col View */}
      {isMcqFlatA4 ? (
        <McqFlatA4View
          questionSet={questionSet}
          questions={activeQuestions}
          showAnswers={showAnswers}
          subjectCode={subjectCode}
          setCode={setCode}
          onChangeSubjectCode={setSubjectCode}
          onChangeSetCode={setSetCode}
        />
      ) : activeBookletPreset ? (
        <BookletPrintView
          questionSet={questionSet}
          questions={activeQuestions}
          presetId={activeBookletPreset}
          showAnswers={showAnswers}
          printSideFilter={printSideFilter}
          density={bookletDensity}
          allowSubpartSplit={allowSubpartSplit}
          subjectCode={subjectCode}
          innerTwoColMcq={innerTwoColMcq}
          onChangePrintSideFilter={setPrintSideFilter}
          onChangeDensity={setBookletDensity}
          onChangeAllowSubpartSplit={setAllowSubpartSplit}
          onChangeSubjectCode={setSubjectCode}
          onChangeInnerTwoColMcq={setInnerTwoColMcq}
        />
      ) : (
        <>
      {/* Printable Question Paper Header */}
      <header className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm print:rounded-none print:border-0 print:border-b-2 print:border-slate-900 print:p-0 print:pb-3 print:shadow-none">
        <div className="text-center space-y-1">
          {questionSet.institute_name && (
            <p className="text-sm font-semibold text-emerald-800 print:text-black">
              {questionSet.institute_name}
            </p>
          )}
          <h1 className="text-2xl font-bold text-slate-900 print:text-xl print:text-black">
            {questionSet.title || "HSC প্রশ্নপত্র"}
          </h1>
          <p className="text-sm text-slate-600 print:text-black">
            {[questionSet.paper_subject, questionSet.chapter_topic]
              .filter(Boolean)
              .join(" — ")}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-6 pt-1.5 text-xs font-semibold text-slate-700 print:text-black">
            {questionSet.duration_minutes ? (
              <span>সময়: {questionSet.duration_minutes} মিনিট</span>
            ) : null}
            {questionSet.total_marks ? (
              <span>পূর্ণমান: {questionSet.total_marks}</span>
            ) : null}
            {showAnswers && (
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-emerald-800 print:bg-transparent print:text-black">
                শিক্ষক কপি (উত্তরপত্রসহ)
              </span>
            )}
          </div>
        </div>
      </header>

      {/* Questions Container (Supports 1-col & 2-col both on screen preview and in @media print) */}
      <div
        className={
          columns === 2
            ? "space-y-5 md:columns-2 md:gap-5 md:space-y-4 print-two-col print:space-y-3"
            : "space-y-5 print:space-y-3"
        }
      >
        {orderedForDisplay.map(({ question: q, sectionHeader }, index) => {
          const badge = getVerificationBadge(q.verification_status);
          const isBusy = regeneratingId === q.id;
          const difficultyLabel =
            DIFFICULTY_TIER_LABELS_BN[q.difficulty_tier] ?? q.difficulty_tier;
          const styleLabel =
            STYLE_TAG_LABELS_BN[q.style_tag] ?? q.style_tag;
          const codeBlocks = collectUniqueCodeBlocks(q);
          const cqParts = getCqParts(q);
          const rawStimulusDiagram = q.stimulus_meta?.diagram;
          const sharedGroupId =
            typeof q.stimulus_meta?.shared_group_id === "string"
              ? q.stimulus_meta.shared_group_id
              : null;
          const prevSharedGroupId =
            index > 0 &&
            typeof orderedForDisplay[index - 1]?.question.stimulus_meta
              ?.shared_group_id === "string"
              ? (orderedForDisplay[index - 1].question.stimulus_meta!
                  .shared_group_id as string)
              : null;
          const isSharedGroupStart =
            Boolean(sharedGroupId) && sharedGroupId !== prevSharedGroupId;
          const isSharedGroupContinuation =
            Boolean(sharedGroupId) && sharedGroupId === prevSharedGroupId;
          const sharedGroupLabel =
            typeof q.stimulus_meta?.group_label === "string" &&
            q.stimulus_meta.group_label.trim().length > 0
              ? q.stimulus_meta.group_label.trim()
              : `নিচের উদ্দীপকের আলোকে ${index + 1} ও ${index + 2} নং প্রশ্নের উত্তর দাও:`;
          const rawAnswerDiagram = (
            q.answer_data as Record<string, unknown> | undefined
          )?.diagram;
          const stimulusDiagram = parseDiagramSafe(rawStimulusDiagram);
          const rawDedupedStimulus = q.stimulus_text
            ? stripDuplicateFencedCode(
                sanitizeText(q.stimulus_text),
                codeBlocks.map((b) => b.code)
              )
            : "";
          // If a real structured diagram is present, strip redundant placeholder tags
          // and strip duplicate Markdown tables when a structured data_table/truth_table exists.
          let dedupedStimulus = stimulusDiagram
            ? rawDedupedStimulus
                .replace(/\[চিত্র যুক্ত করুন[^\]]*\]/g, "")
                .replace(/\n{3,}/g, "\n\n")
                .trim()
            : rawDedupedStimulus;
          if (
            stimulusDiagram &&
            (stimulusDiagram.type === "data_table" ||
              stimulusDiagram.type === "truth_table")
          ) {
            dedupedStimulus = stripMarkdownTables(dedupedStimulus);
          }

          return (
            <div key={q.id} className="space-y-3">
              {sectionHeader && (
                <div className="break-inside-avoid rounded-xl border border-indigo-200 bg-indigo-50/80 px-4 py-3 text-center print:rounded-none print:border-0 print:border-y print:border-slate-800 print:bg-transparent print:py-2">
                  <h2 className="text-base font-bold text-indigo-950 print:text-sm print:text-black">
                    {sectionHeader.title}
                    {sectionHeader.subtitle ? ` — ${sectionHeader.subtitle}` : ""}
                  </h2>
                  {sectionHeader.instruction && (
                    <p className="mt-0.5 text-xs font-medium text-indigo-800 print:text-black">
                      ({sectionHeader.instruction})
                    </p>
                  )}
                </div>
              )}
              {isSharedGroupStart && dedupedStimulus && (
                <div className="break-inside-avoid rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2 print:rounded print:border-slate-400 print:bg-slate-50 print:p-2.5">
                  <p className="text-xs font-bold text-emerald-950 sm:text-sm print:text-xs print:text-black">
                    {sharedGroupLabel}
                  </p>
                  <div className="text-sm leading-[1.8] text-slate-800 print:text-xs print:text-black">
                    <RichQuestionText text={dedupedStimulus} />
                  </div>
                </div>
              )}
              <article
                className="print-question-card break-inside-avoid rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3.5 print:rounded-none print:border-0 print:border-b print:border-slate-200 print:p-0 print:pb-3 print:shadow-none"
              >
              {/* Card Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5 print:border-0 print:pb-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center rounded-lg bg-slate-900 px-2.5 py-0.5 text-xs font-bold text-white print:bg-transparent print:p-0 print:text-sm print:text-black">
                    প্রশ্ন {index + 1} ({q.question_type})
                  </span>

                  {showDifficultyBadges && (
                    <>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 print:border print:border-slate-300">
                        {difficultyLabel}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600 print:hidden">
                        {styleLabel}
                      </span>
                    </>
                  )}

                  {showAnswers && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold print:hidden ${badge.className}`}
                    >
                      {badge.verified ? (
                        <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                      )}
                      <span>{badge.label}</span>
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleRegenerate(q.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 transition hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-800 disabled:cursor-not-allowed disabled:opacity-60 print:hidden"
                >
                  {isBusy ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      <span>তৈরি হচ্ছে...</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>পুনরায় তৈরি</span>
                    </>
                  )}
                </button>
              </div>

              {/* Stimulus (skip if already shown in shared-group header above) */}
              {dedupedStimulus && !isSharedGroupStart && !isSharedGroupContinuation && (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm leading-[1.8] text-slate-800 print:rounded print:border-slate-300 print:bg-slate-50 print:p-2.5 print:text-xs print:text-black">
                  <RichQuestionText text={dedupedStimulus} />
                </div>
              )}

              {/* Structured Vector Diagram (respects allow_tables; never shows yellow warning in student copy/print) */}
              {Boolean(rawStimulusDiagram) && (
                <DiagramRenderer
                  rawDiagram={rawStimulusDiagram}
                  diagramKey={`q-${q.id}-stim`}
                  allowTables={effectiveAllowTables}
                  showTeacherWarnings={showAnswers}
                  stimulusText={dedupedStimulus}
                />
              )}

              {/* Code Blocks (C / Python / HTML / SQL) — deduplicated */}
              {codeBlocks.length > 0 && (
                <div className="space-y-2.5">
                  {codeBlocks.map((block, bIdx) => (
                    <div
                      key={bIdx}
                      className="break-inside-avoid rounded-xl border border-slate-800 bg-slate-950 print:rounded print:border-slate-400 print:bg-slate-100"
                    >
                      <div className="flex items-center gap-1.5 border-b border-slate-800 bg-slate-900 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-emerald-400 print:border-slate-300 print:bg-slate-200 print:text-black">
                        <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{block.lang}</span>
                      </div>
                      <pre className="overflow-x-auto p-3.5 text-xs leading-relaxed text-slate-100 print:p-2.5 print:text-[11px] print:text-black">
                        <code>{block.code}</code>
                      </pre>
                    </div>
                  ))}
                </div>
              )}

              {/* MCQ Body */}
              {q.question_type === "MCQ" && (
                <div className="space-y-2.5">
                  {q.prompt_data?.question && (
                    <RichQuestionText
                      text={q.prompt_data.question}
                      className="text-sm font-medium text-slate-900 sm:text-base print:text-xs print:text-black"
                    />
                  )}
                  {Array.isArray(q.prompt_data?.options) && (
                    <div className="grid gap-2 sm:grid-cols-2 print:grid-cols-2 print:gap-1.5">
                      {q.prompt_data.options.map((opt) => {
                        const isCorrect =
                          showAnswers &&
                          q.answer_data?.correct_key === opt.key;
                        return (
                          <div
                            key={opt.key}
                            className={
                              isCorrect
                                ? "flex items-start gap-1.5 rounded-xl border border-emerald-400 bg-emerald-50 px-3 py-2 text-sm leading-[1.8] text-emerald-950 print:border-slate-400 print:p-1.5 print:text-xs"
                                : "flex items-start gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm leading-[1.8] text-slate-800 print:border-0 print:p-0.5 print:text-xs print:text-black"
                            }
                          >
                            <span className="py-0.5 font-bold">({opt.key})</span>
                            <RichQuestionText text={opt.text} className="flex-1" />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* CQ Body (supports both 3-part ক/খ/গ and 4-part ক/খ/গ/ঘ) */}
              {q.question_type === "CQ" && cqParts.length > 0 && (
                <div className="space-y-2">
                  {cqParts.map((sub) => (
                    <div
                      key={sub.label}
                      className="flex items-start justify-between gap-3 text-sm leading-[1.8] text-slate-900 print:text-xs print:text-black"
                    >
                      <div className="flex flex-1 items-start gap-1.5">
                        <span className="py-0.5 font-bold">{sub.label})</span>
                        <RichQuestionText text={sub.text} className="flex-1" />
                      </div>
                      <span className="shrink-0 py-0.5 text-xs font-semibold text-slate-500 print:text-black">
                        [{sub.marks}]
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* GRAMMAR Body */}
              {q.question_type === "GRAMMAR" && (
                <div className="space-y-2">
                  {q.prompt_data?.instruction && (
                    <RichQuestionText
                      text={q.prompt_data.instruction}
                      className="text-sm font-semibold text-slate-800 print:text-xs print:text-black"
                    />
                  )}
                  {Array.isArray(q.prompt_data?.items) && (
                    <ol className="space-y-1.5 pl-1 text-sm leading-[1.8] text-slate-800 print:text-xs print:text-black">
                      {q.prompt_data.items.map((item) => (
                        <li key={item.number} className="flex gap-2">
                          <span className="py-0.5 font-semibold">{item.number}.</span>
                          <RichQuestionText text={item.text} className="flex-1" />
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              )}

              {/* Verification Notes (Teacher Copy only) */}
              {showAnswers && q.verification_notes && (
                <p className="text-xs leading-[1.8] text-slate-500 print:text-[11px]">
                  যাচাই নোট: {sanitizeText(q.verification_notes)}
                </p>
              )}

              {/* Answer Key Section (Teacher Copy only) */}
              {showAnswers && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2 text-sm leading-[1.8] text-emerald-950 print:rounded print:border-slate-300 print:bg-slate-50 print:p-2.5 print:text-xs print:text-black">
                  <p className="text-xs font-bold uppercase tracking-wide text-emerald-800 print:text-black">
                    উত্তর ও ব্যাখ্যা
                  </p>

                  {q.question_type === "MCQ" && (
                    <div className="space-y-1">
                      {q.answer_data?.correct_key && (
                        <p className="font-semibold">
                          সঠিক উত্তর: ({q.answer_data.correct_key})
                        </p>
                      )}
                      {q.answer_data?.explanation && (
                        <RichQuestionText text={q.answer_data.explanation} />
                      )}
                    </div>
                  )}

                  {q.question_type === "CQ" &&
                    Array.isArray(q.answer_data?.answers) && (
                      <div className="space-y-2">
                        {q.answer_data.answers.map((ans) => (
                          <div key={ans.label} className="flex gap-2">
                            <span className="py-0.5 font-bold">{ans.label})</span>
                            <RichQuestionText text={ans.text} className="flex-1" />
                          </div>
                        ))}
                      </div>
                    )}

                  {q.question_type === "GRAMMAR" &&
                    Array.isArray(q.answer_data?.solutions) && (
                      <div className="space-y-1.5">
                        {q.answer_data.solutions.map((sol) => (
                          <div key={sol.number} className="flex gap-2">
                            <span className="py-0.5 font-bold">{sol.number}.</span>
                            <div className="flex-1">
                              <RichQuestionText
                                text={sol.answer}
                                className="font-medium"
                              />
                              {sol.explanation && (
                                <RichQuestionText
                                  text={sol.explanation}
                                  className="text-xs text-emerald-800 print:text-black"
                                />
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                  {Boolean(rawAnswerDiagram) && (
                    <DiagramRenderer
                      rawDiagram={rawAnswerDiagram}
                      diagramKey={`q-${q.id}-ans`}
                      allowTables={effectiveAllowTables}
                      showTeacherWarnings={showAnswers}
                    />
                  )}
                </div>
              )}
            </article>
            </div>
          );
        })}
      </div>
        </>
      )}
    </div>
  );
}
