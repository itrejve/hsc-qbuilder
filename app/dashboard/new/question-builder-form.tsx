"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Coins,
  Copy,
  FileJson,
  Info,
  Loader2,
  ShieldCheck,
  Sparkles,
  Zap,
} from "lucide-react";
import {
  buildClientGenerationChunks,
  type GenerationChunk,
} from "@/lib/config/batch-plan";
import {
  estimateGenerationCredits,
  type CostConfig,
} from "@/lib/config/cost";
import {
  expandChapterDistributionToSlots,
  getHscPaperPattern,
  parseChapterDistributionPlan,
} from "@/lib/config/hsc-pattern";
import {
  createQuestionBuilderSchema,
  FORMAT_TYPE_LABELS_BN,
  getDefaultAllowTables,
  getDefaultDiagramMode,
  PAPER_SUBJECTS_BY_GROUP,
  parseUserIntentOverrides,
  SUBJECT_GROUPS,
  SUBJECT_GROUP_LABELS_BN,
  type DiagramMode,
  type FormatType,
  type GenerationMode,
  type ProgrammingLang,
  type QuestionBuilderPayload,
  type SubjectGroup,
} from "@/lib/types/question";
import {
  SubjectOptionsSection,
  type SubjectOptionsState,
} from "./subject-options-section";
import {
  buildDefaultCqSlots,
  computePresetCounts,
  MixersSection,
  type ChapterDistributionRow,
  type CqMixerState,
  type McqMixerState,
} from "./mixers-section";
import {
  DesignControlsSection,
  type DesignControlsState,
} from "./design-controls-section";

interface QuestionBuilderFormProps {
  defaultInstituteName: string;
  remainingCredits: number;
  costConfig: CostConfig;
}

export function QuestionBuilderForm({
  defaultInstituteName,
  remainingCredits,
  costConfig,
}: QuestionBuilderFormProps) {
  const router = useRouter();
  const maxMcq = Math.max(1, costConfig.MAX_MCQ_PER_REQUEST);
  const maxCq = Math.max(1, costConfig.MAX_CQ_PER_REQUEST);

  // Basic Info
  const [title, setTitle] = useState("HSC মডেল টেস্ট প্রশ্নপত্র");
  const [instituteName, setInstituteName] = useState(defaultInstituteName);
  const [durationMinutes, setDurationMinutes] = useState(40);
  const [totalMarks, setTotalMarks] = useState(30);

  // Subject & Format
  const [subjectGroup, setSubjectGroup] = useState<SubjectGroup>("science");
  const [paperSubject, setPaperSubject] = useState<string>(
    PAPER_SUBJECTS_BY_GROUP.science[0]
  );
  const [ictChapter, setIctChapter] = useState<number>(0);
  const [programmingLang, setProgrammingLang] =
    useState<ProgrammingLang>("none");
  const [chapterTopic, setChapterTopic] = useState("");
  const [formatType, setFormatType] = useState<FormatType>("MIXED");
  const [chapterDist, setChapterDist] = useState<ChapterDistributionRow[]>([]);

  // Subject-specific options
  const [subjectOptions, setSubjectOptions] = useState<SubjectOptionsState>({
    bangla1: {
      parallel_stimulus: true,
      source_only_mode: false,
      multi_statement_mcq: true,
      shared_stem_mcq: false,
    },
    bangla2: {
      grammar_items: ["সমাস", "বাক্য রূপান্তর", "অপপ্রয়োগ/শুদ্ধি"],
    },
    english1: {
      passage: "",
      items: [
        "Passage MCQ (Reading আইটেম, ৫ নম্বর)",
        "Flow-chart",
        "Summary",
      ],
    },
    english2: {
      grammar_items: ["Right form of verbs", "Modifiers", "Connectors"],
    },
    ict: {
      number_system_twos_complement: true,
      logic_gate_truth_table: true,
      html_debugging: true,
      sql_table_query: true,
      code_tracing_debugging: true,
    },
    science: {
      unit_conversion_trap: true,
      reverse_logic_question: false,
      reaction_condition_balancing: false,
      punnett_square_table: false,
      diagram_placeholder: true,
    },
  });

  // MCQ & CQ Mixers
  const defaultMcqTotal = Math.min(10, maxMcq);
  const defaultMcqEasy = Math.round(defaultMcqTotal * 0.3);
  const defaultMcqMedium = Math.round(defaultMcqTotal * 0.4);
  const defaultMcqHard = Math.max(
    0,
    defaultMcqTotal - defaultMcqEasy - defaultMcqMedium
  );

  const [mcq, setMcq] = useState<McqMixerState>({
    total: defaultMcqTotal,
    easy: defaultMcqEasy,
    medium: defaultMcqMedium,
    hard_unconventional: defaultMcqHard,
    order_mode: "easy_to_hard",
  });

  const defaultCqTotal = Math.min(2, maxCq);
  const [cq, setCq] = useState<CqMixerState>({
    total: defaultCqTotal,
    cq_structure: "4_parts",
    per_subpart_difficulty: false,
    slots: buildDefaultCqSlots(defaultCqTotal),
  });

  // Deep Teacher Design Controls
  const [designControls, setDesignControls] = useState<DesignControlsState>({
    cognitive_depth: "indirect_application",
    novelty_mode: "board_standard",
    clue_stealth: "partial",
    distractor_strength: "close_values_common_traps",
    must_include: ["কমপক্ষে ২টি ধারণার সমন্বয়"],
    forbidden: ["উদ্দীপকে মূল সূত্র/অধ্যায়ের নাম লেখা নিষেধ"],
    source_text: "",
    custom_instruction: "",
  });

  // Cost & Generation mode
  const [generationMode, setGenerationMode] =
    useState<GenerationMode>("standard");
  const [diagramMode, setDiagramMode] = useState<DiagramMode>(
    getDefaultDiagramMode("MIXED")
  );
  const [boardMcqPattern, setBoardMcqPattern] = useState<boolean>(
    defaultMcqTotal >= 10
  );
  const [allowTables, setAllowTables] = useState<boolean>(
    getDefaultAllowTables(PAPER_SUBJECTS_BY_GROUP.science[0])
  );

  // Validation, generation, chunked progress & collapsible JSON preview state
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [apiError, setApiError] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [batchProgress, setBatchProgress] = useState<{
    currentChunk: number;
    totalChunks: number;
    labelBn: string;
    savedCount: number;
    setId: string | null;
  } | null>(null);
  const [failedResumeState, setFailedResumeState] = useState<{
    chunks: GenerationChunk[];
    nextChunkIndex: number;
    setId: string | null;
    summaries: string[];
    savedCount: number;
  } | null>(null);
  const [showJsonPreview, setShowJsonPreview] = useState(false);
  const [previewPayload, setPreviewPayload] =
    useState<QuestionBuilderPayload | null>(null);
  const [copied, setCopied] = useState(false);

  const currentPattern = getHscPaperPattern(paperSubject);
  const parsedNotePlan = parseChapterDistributionPlan(
    designControls.custom_instruction,
    designControls.source_text,
    currentPattern.chapters?.length ?? 12
  );
  const liveIntentOverrides = parseUserIntentOverrides(
    designControls.custom_instruction,
    designControls.source_text,
    formatType
  );
  const effectivePreviewAllowTables =
    liveIntentOverrides.allow_tables ?? allowTables;
  const activeMcqCount =
    currentPattern.has_omr_mcq &&
    (formatType === "MCQ" || formatType === "MIXED")
      ? mcq.total
      : 0;
  const activeCqCount =
    currentPattern.has_cq && (formatType === "CQ" || formatType === "MIXED")
      ? cq.total
      : 0;

  const estimatedCredits = estimateGenerationCredits(costConfig, {
    generationMode,
    mcqCount: activeMcqCount,
    cqCount: activeCqCount,
  });

  const standardModeCredits = estimateGenerationCredits(costConfig, {
    generationMode: "standard",
    mcqCount: activeMcqCount,
    cqCount: activeCqCount,
  });

  const deepVerifyModeCredits = estimateGenerationCredits(costConfig, {
    generationMode: "deep_verify",
    mcqCount: activeMcqCount,
    cqCount: activeCqCount,
  });

  function syncPaperPattern(nextPaper: string) {
    const nextPattern = getHscPaperPattern(nextPaper);
    setPaperSubject(nextPaper);
    setChapterDist([]);
    setAllowTables(getDefaultAllowTables(nextPaper));

    if (!nextPattern.allowed_formats.includes(formatType)) {
      setFormatType(nextPattern.default_format);
      setDiagramMode(getDefaultDiagramMode(nextPattern.default_format));
    }

    const nextStructure = nextPattern.default_cq_structure;
    setCq((prev) => {
      const clampedTotal = nextPattern.has_cq
        ? Math.min(prev.total, Math.min(maxCq, Math.max(nextPattern.board_cq_count, 3)))
        : prev.total;
      return {
        ...prev,
        total: Math.max(1, clampedTotal),
        cq_structure: nextStructure,
        slots: buildDefaultCqSlots(Math.max(1, clampedTotal), prev.slots, {
          isHigherMath: nextPattern.is_higher_math,
          cqStructure: nextStructure,
        }),
      };
    });

    if (nextPattern.has_omr_mcq) {
      const cap = Math.min(maxMcq, Math.max(nextPattern.board_mcq_count, 10));
      setMcq((prev) => {
        if (prev.total <= cap) return prev;
        return {
          ...prev,
          total: cap,
          ...computePresetCounts(cap, [30, 40, 30]),
        };
      });
    }

    setPreviewPayload(null);
  }

  function handleSelectSubjectGroup(nextGroup: SubjectGroup) {
    setSubjectGroup(nextGroup);
    const defaultPaper = PAPER_SUBJECTS_BY_GROUP[nextGroup][0];
    syncPaperPattern(defaultPaper);
    if (nextGroup === "ict") {
      setIctChapter(0);
      setProgrammingLang("both");
    } else {
      setProgrammingLang("none");
    }
  }

  function handleApplyBoardPreset() {
    const p = currentPattern;
    if (p.board_mcq_count <= 0 || p.board_cq_count <= 0) return;

    const targetMcq = Math.min(maxMcq, p.board_mcq_count);
    const targetCq = Math.min(maxCq, p.board_cq_count);

    setFormatType("MIXED");
    setDiagramMode("cq_only");
    setBoardMcqPattern(targetMcq >= 10);
    setDurationMinutes(p.board_duration_minutes);
    setTotalMarks(p.board_total_marks);
    setMcq((prev) => ({
      ...prev,
      total: targetMcq,
      ...computePresetCounts(targetMcq, [30, 40, 30]),
    }));
    setCq((prev) => ({
      ...prev,
      total: targetCq,
      cq_structure: p.default_cq_structure,
      slots: buildDefaultCqSlots(targetCq, [], {
        isHigherMath: p.is_higher_math,
        cqStructure: p.default_cq_structure,
      }),
    }));
  }

  function buildScopedSubjectOptions(): QuestionBuilderPayload["subject_options"] {
    if (subjectGroup === "bangla" && paperSubject === "বাংলা ১ম পত্র") {
      return { bangla1: subjectOptions.bangla1 };
    }
    if (subjectGroup === "bangla" && paperSubject === "বাংলা ২য় পত্র") {
      return { bangla2: subjectOptions.bangla2 };
    }
    if (subjectGroup === "english" && paperSubject === "ইংরেজি ১ম পত্র") {
      return { english1: subjectOptions.english1 };
    }
    if (subjectGroup === "english" && paperSubject === "ইংরেজি ২য় পত্র") {
      return { english2: subjectOptions.english2 };
    }
    if (subjectGroup === "ict") {
      return { ict: subjectOptions.ict };
    }
    return { science: subjectOptions.science };
  }

  function buildValidatedPayload(): QuestionBuilderPayload | null {
    const includeMcq =
      currentPattern.has_omr_mcq &&
      (formatType === "MCQ" || formatType === "MIXED");
    const includeCq =
      currentPattern.has_cq && (formatType === "CQ" || formatType === "MIXED");

    const rawPayload = {
      title,
      institute_name: instituteName,
      duration_minutes: durationMinutes,
      total_marks: totalMarks,
      subject_group: subjectGroup,
      paper_subject: paperSubject,
      ict_chapter: subjectGroup === "ict" ? ictChapter : null,
      programming_lang:
        subjectGroup === "ict" && (ictChapter === 5 || ictChapter === 0)
          ? programmingLang
          : "none",
      chapter_topic: chapterTopic,
      format_type: formatType,
      subject_options: buildScopedSubjectOptions(),
      mcq_config: includeMcq ? mcq : undefined,
      cq_config: includeCq
        ? {
            total: cq.total,
            cq_structure: cq.cq_structure,
            per_subpart_difficulty: cq.per_subpart_difficulty,
            slots: cq.slots.map((slot) =>
              cq.per_subpart_difficulty
                ? slot
                : {
                    slot_number: slot.slot_number,
                    difficulty_tier: slot.difficulty_tier,
                    style_tag: slot.style_tag,
                    ...(currentPattern.is_higher_math && slot.section
                      ? { section: slot.section }
                      : {}),
                  }
            ),
          }
        : undefined,
      design_controls: designControls,
      generation_mode: generationMode,
      diagram_mode: diagramMode,
      board_mcq_pattern: includeMcq ? boardMcqPattern : false,
      allow_tables: allowTables,
      chapter_plan: (() => {
        if (!includeCq) return undefined;
        const manualSum = chapterDist.reduce((acc, r) => acc + r.count, 0);
        if (manualSum === cq.total && manualSum > 0) {
          const ordered = [...chapterDist].sort(
            (a, b) => a.chapterNumber - b.chapterNumber
          );
          return expandChapterDistributionToSlots(
            ordered,
            currentPattern.chapters ?? []
          );
        }
        const parsedSum = parsedNotePlan.reduce((acc, r) => acc + r.count, 0);
        if (parsedSum === cq.total && parsedSum > 0) {
          return expandChapterDistributionToSlots(
            parsedNotePlan,
            currentPattern.chapters ?? []
          );
        }
        return undefined;
      })(),
    };

    const schema = createQuestionBuilderSchema({ maxMcq, maxCq });
    const parsed = schema.safeParse(rawPayload);

    if (!parsed.success) {
      const messages = Array.from(
        new Set(parsed.error.issues.map((issue) => issue.message))
      );
      setValidationErrors(messages);
      return null;
    }

    setValidationErrors([]);
    return parsed.data;
  }

  async function runChunkedGeneration(params: {
    chunks: GenerationChunk[];
    startIndex: number;
    initialSetId: string | null;
    initialSummaries: string[];
    initialSavedCount: number;
  }) {
    setApiError(null);
    setFailedResumeState(null);
    setIsGenerating(true);

    let activeSetId = params.initialSetId;
    const accumulatedSummaries = [...params.initialSummaries];
    let savedCount = params.initialSavedCount;
    let didRedirect = false;

    try {
      for (let idx = params.startIndex; idx < params.chunks.length; idx++) {
        const chunk = params.chunks[idx];
        setBatchProgress({
          currentChunk: idx + 1,
          totalChunks: chunk.totalChunks,
          labelBn: chunk.labelBn,
          savedCount,
          setId: activeSetId,
        });

        const controller = new AbortController();
        // Per-chunk client timeout (58s — safely matches Vercel 60s maxDuration)
        const timeoutId = setTimeout(() => controller.abort(), 58000);

        try {
          const response = await fetch("/api/questions/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...chunk.payload,
              ...(activeSetId ? { append_to_set_id: activeSetId } : {}),
              ...(accumulatedSummaries.length > 0
                ? { previous_summaries: accumulatedSummaries.slice(-20) }
                : {}),
              chunk_meta: chunk.chunkMeta,
            }),
            signal: controller.signal,
          });

          const rawText = await response.text().catch(() => "");
          type ChunkApiResponse = {
            setId?: string;
            questionsCount?: number;
            totalSetQuestionsCount?: number;
            generatedSummaries?: string[];
            error?: string;
          };
          let data: ChunkApiResponse | null = null;
          if (rawText) {
            try {
              data = JSON.parse(rawText) as ChunkApiResponse;
            } catch {
              data = null;
            }
          }

          if (!response.ok || !data?.setId) {
            const errMsg =
              data?.error ??
              (response.status === 504
                ? `ব্যাচ ${idx + 1}/${chunk.totalChunks}-এ সার্ভারের সময় শেষ হয়ে গেছে (504)। আগের তৈরি প্রশ্নগুলো নিরাপদে সংরক্ষিত আছে—নিচ থেকে বাকি প্রশ্নগুলো আবার চেষ্টা করতে পারেন।`
                : `ব্যাচ ${idx + 1}/${chunk.totalChunks} তৈরি করতে সমস্যা হয়েছে (HTTP ${response.status})।`);
            setApiError(errMsg);
            setFailedResumeState({
              chunks: params.chunks,
              nextChunkIndex: idx,
              setId: activeSetId,
              summaries: accumulatedSummaries,
              savedCount,
            });
            return;
          }

          activeSetId = data.setId;
          savedCount =
            typeof data.totalSetQuestionsCount === "number"
              ? data.totalSetQuestionsCount
              : savedCount + (data.questionsCount ?? 0);
          if (Array.isArray(data.generatedSummaries)) {
            accumulatedSummaries.push(...data.generatedSummaries);
          }
        } catch (err) {
          const errMsg =
            err instanceof Error && err.name === "AbortError"
              ? `ব্যাচ ${idx + 1}/${chunk.totalChunks} তৈরি করতে নির্ধারিত সময়ের বেশি লেগেছে। আগের তৈরি প্রশ্নগুলো নিরাপদে আছে—বাকিগুলো আবার চেষ্টা করুন।`
              : `ব্যাচ ${idx + 1}/${chunk.totalChunks}-এ নেটওয়ার্ক সংযোগ বিচ্ছিন্ন হয়েছে।`;
          setApiError(errMsg);
          setFailedResumeState({
            chunks: params.chunks,
            nextChunkIndex: idx,
            setId: activeSetId,
            summaries: accumulatedSummaries,
            savedCount,
          });
          return;
        } finally {
          clearTimeout(timeoutId);
        }
      }

      if (activeSetId) {
        didRedirect = true;
        router.push(`/dashboard/sets/${activeSetId}`);
        router.refresh();
      }
    } finally {
      if (!didRedirect) {
        setIsGenerating(false);
        setBatchProgress(null);
      }
    }
  }

  async function handleGenerateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setApiError(null);
    setCopied(false);

    const payload = buildValidatedPayload();
    if (!payload) return;

    setPreviewPayload(payload);
    const chunks = buildClientGenerationChunks(payload);
    await runChunkedGeneration({
      chunks,
      startIndex: 0,
      initialSetId: null,
      initialSummaries: [],
      initialSavedCount: 0,
    });
  }

  async function handleRetryRemainingChunks() {
    if (!failedResumeState || isGenerating) return;
    await runChunkedGeneration({
      chunks: failedResumeState.chunks,
      startIndex: failedResumeState.nextChunkIndex,
      initialSetId: failedResumeState.setId,
      initialSummaries: failedResumeState.summaries,
      initialSavedCount: failedResumeState.savedCount,
    });
  }

  function handleToggleJsonPreview() {
    if (!showJsonPreview) {
      const payload = buildValidatedPayload();
      if (payload) {
        setPreviewPayload(payload);
        setShowJsonPreview(true);
      }
      return;
    }
    setShowJsonPreview(false);
  }

  async function handleCopyJson() {
    if (!previewPayload) return;
    try {
      await navigator.clipboard.writeText(
        JSON.stringify(previewPayload, null, 2)
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission errors silently.
    }
  }

  return (
    <form onSubmit={handleGenerateSubmit} className="space-y-6 pb-28" noValidate>
      {/* Section 1: Basic Info & Subject Selection */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <BookOpen className="h-5 w-5 text-emerald-700" aria-hidden="true" />
          <div>
            <h2 className="text-base font-bold text-slate-900">
              মূল তথ্য ও বিষয় নির্বাচন
            </h2>
            <p className="text-xs text-slate-500">
              প্রশ্নপত্রের শিরোনাম, প্রতিষ্ঠান, সময়, পূর্ণমান এবং বিষয় নির্ধারণ করুন।
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="q-title"
              className="block text-sm font-medium text-slate-700"
            >
              প্রশ্নপত্রের শিরোনাম
            </label>
            <input
              id="q-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="যেমন: HSC ২০২৬ নির্বাচনী পরীক্ষা — অধ্যায়ভিত্তিক মূল্যায়ন"
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          <div>
            <label
              htmlFor="q-institute"
              className="block text-sm font-medium text-slate-700"
            >
              প্রতিষ্ঠানের নাম
            </label>
            <input
              id="q-institute"
              type="text"
              value={instituteName}
              onChange={(e) => setInstituteName(e.target.value)}
              placeholder="আপনার কলেজ বা কোচিং সেন্টারের নাম"
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          <div>
            <label
              htmlFor="q-duration"
              className="block text-sm font-medium text-slate-700"
            >
              সময় (মিনিট)
            </label>
            <input
              id="q-duration"
              type="number"
              min={5}
              max={300}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(Number(e.target.value) || 0)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          <div>
            <label
              htmlFor="q-marks"
              className="block text-sm font-medium text-slate-700"
            >
              পূর্ণমান
            </label>
            <input
              id="q-marks"
              type="number"
              min={1}
              max={200}
              value={totalMarks}
              onChange={(e) => setTotalMarks(Number(e.target.value) || 0)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>
        </div>

        {/* Subject Group Tabs */}
        <div className="space-y-2">
          <span className="block text-sm font-medium text-slate-700">
            বিষয় গ্রুপ নির্বাচন করুন
          </span>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {SUBJECT_GROUPS.map((group) => {
              const active = subjectGroup === group;
              return (
                <button
                  key={group}
                  type="button"
                  onClick={() => handleSelectSubjectGroup(group)}
                  className={
                    active
                      ? "rounded-xl border border-emerald-700 bg-emerald-700 px-3 py-2.5 text-sm font-semibold text-white shadow-xs transition"
                      : "rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium text-slate-700 transition hover:border-emerald-400 hover:bg-emerald-50"
                  }
                >
                  {SUBJECT_GROUP_LABELS_BN[group]}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="paper-subject"
              className="block text-sm font-medium text-slate-700"
            >
              পত্র / বিষয়
            </label>
            <select
              id="paper-subject"
              value={paperSubject}
              onChange={(e) => syncPaperPattern(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            >
              {PAPER_SUBJECTS_BY_GROUP[subjectGroup].map((paper) => (
                <option key={paper} value={paper}>
                  {paper}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="chapter-topic"
              className="block text-sm font-medium text-slate-700"
            >
              অধ্যায় / টপিক
            </label>
            <input
              id="chapter-topic"
              type="text"
              required
              value={chapterTopic}
              onChange={(e) => setChapterTopic(e.target.value)}
              placeholder="যেমন: নিউটনীয় বলবিদ্যা / লুপ ও ফাংশন"
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            />
          </div>

          <div>
            <label
              htmlFor="format-type"
              className="block text-sm font-medium text-slate-700"
            >
              প্রশ্নের ফরম্যাট
            </label>
            <select
              id="format-type"
              value={formatType}
              onChange={(e) => {
                const nextFmt = e.target.value as FormatType;
                setFormatType(nextFmt);
                setDiagramMode(getDefaultDiagramMode(nextFmt));
              }}
              className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
            >
              {currentPattern.allowed_formats.map((fmt) => (
                <option key={fmt} value={fmt}>
                  {currentPattern.format_label_override?.[fmt] ??
                    FORMAT_TYPE_LABELS_BN[fmt]}
                </option>
              ))}
            </select>
          </div>
        </div>

        {currentPattern.no_mcq_cq_note && (
          <div className="flex items-start gap-2.5 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs sm:text-sm text-sky-900">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-700" aria-hidden="true" />
            <span>{currentPattern.no_mcq_cq_note}</span>
          </div>
        )}
      </section>

      {/* Section 2: Subject-specific dynamic options */}
      <SubjectOptionsSection
        subjectGroup={subjectGroup}
        paperSubject={paperSubject}
        ictChapter={ictChapter}
        programmingLang={programmingLang}
        options={subjectOptions}
        onChangeIctChapter={setIctChapter}
        onChangeProgrammingLang={setProgrammingLang}
        onChangeOptions={setSubjectOptions}
      />

      {/* Section 3: CQ & MCQ Mixers */}
      <MixersSection
        pattern={currentPattern}
        formatType={formatType}
        maxMcq={maxMcq}
        maxCq={maxCq}
        mcq={mcq}
        cq={cq}
        diagramMode={diagramMode}
        boardMcqPattern={boardMcqPattern}
        allowTables={allowTables}
        chapterDist={chapterDist}
        parsedNotePlan={parsedNotePlan}
        onChangeMcq={(nextMcq) => {
          setMcq(nextMcq);
          if (nextMcq.total !== mcq.total) {
            setBoardMcqPattern(nextMcq.total >= 10);
          }
        }}
        onChangeCq={setCq}
        onChangeDiagramMode={setDiagramMode}
        onChangeBoardMcqPattern={setBoardMcqPattern}
        onChangeAllowTables={setAllowTables}
        onChangeChapterDist={setChapterDist}
        onApplyBoardPreset={handleApplyBoardPreset}
      />

      {/* Section 4: Deep Teacher Design Controls */}
      <DesignControlsSection
        value={designControls}
        onChange={setDesignControls}
      />

      {/* Section 5: Generation Mode & Cost Panel */}
      <section className="rounded-2xl border border-emerald-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">
            জেনারেশন মোড ও আনুমানিক ক্রেডিট খরচ
          </h2>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            <Coins className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
            <span>আপনার অবশিষ্ট ক্রেডিট: {remainingCredits}</span>
          </span>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setGenerationMode("standard")}
            className={
              generationMode === "standard"
                ? "flex items-start gap-3 rounded-xl border-2 border-emerald-700 bg-emerald-50/70 p-4 text-left transition"
                : "flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4 text-left transition hover:border-emerald-300"
            }
          >
            <Zap
              className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-900">
                  স্ট্যান্ডার্ড মোড (standard)
                </span>
                <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-[11px] font-semibold text-white">
                  {standardModeCredits} ক্রেডিট
                </span>
              </div>
              <p className="text-xs text-slate-600">
                দ্রুত ও কম খরচে মানসম্মত বোর্ড-প্যাটার্ন প্রশ্নপত্র তৈরি করে।
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setGenerationMode("deep_verify")}
            className={
              generationMode === "deep_verify"
                ? "flex items-start gap-3 rounded-xl border-2 border-emerald-700 bg-emerald-50/70 p-4 text-left transition"
                : "flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4 text-left transition hover:border-emerald-300"
            }
          >
            <ShieldCheck
              className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700"
              aria-hidden="true"
            />
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-slate-900">
                  ডিপ ভেরিফাই মোড (deep_verify)
                </span>
                <span className="rounded-full bg-amber-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                  {deepVerifyModeCredits} ক্রেডিট
                </span>
              </div>
              <p className="text-xs text-slate-600">
                গাণিতিক হিসাব, কোড আউটপুট ও অগতানুগতিক প্রশ্নের অতিরিক্ত যাচাই ও
                নির্ভুলতার জন্য।
              </p>
            </div>
          </button>
        </div>

        {costConfig.ENABLE_SHARED_CACHE && (
          <p className="text-xs text-slate-500">
            নোট: শেয়ার্ড ক্যাশ থেকে মানসম্মত মিল থাকা প্রশ্ন পাওয়া গেলে প্রকৃত
            ক্রেডিট খরচ আরও কম লাগতে পারে।
          </p>
        )}
      </section>

      {/* Validation Errors */}
      {validationErrors.length > 0 && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800 space-y-2"
        >
          <div className="flex items-center gap-2 font-bold">
            <AlertCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
            <span>কনফিগারেশনে নিচের সমস্যাগুলো ঠিক করুন:</span>
          </div>
          <ul className="list-disc space-y-1 pl-6 text-xs sm:text-sm">
            {validationErrors.map((err) => (
              <li key={err}>{err}</li>
            ))}
          </ul>
        </div>
      )}

      {/* API Error with Partial-Save Recovery & Retry */}
      {apiError && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-800 space-y-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle
              className="mt-0.5 h-5 w-5 shrink-0"
              aria-hidden="true"
            />
            <span>{apiError}</span>
          </div>

          {failedResumeState && (
            <div className="flex flex-wrap items-center gap-2.5 pl-7">
              <button
                type="button"
                onClick={handleRetryRemainingChunks}
                disabled={isGenerating}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  বাকি প্রশ্নগুলো আবার চেষ্টা করুন (ব্যাচ{" "}
                  {failedResumeState.nextChunkIndex + 1}/
                  {failedResumeState.chunks.length})
                </span>
              </button>

              {failedResumeState.setId && (
                <Link
                  href={`/dashboard/sets/${failedResumeState.setId}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-slate-800 transition hover:bg-slate-50"
                >
                  <span>
                    তৈরি হওয়া প্রশ্নপত্র দেখুন ({failedResumeState.savedCount}টি)
                  </span>
                </Link>
              )}
            </div>
          )}
        </div>
      )}

      {/* Live Chunked Generation Status Banner */}
      {isGenerating && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs sm:text-sm font-medium text-emerald-900 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <Loader2
                className="h-4 w-4 shrink-0 animate-spin text-emerald-700"
                aria-hidden="true"
              />
              <span>
                {batchProgress?.labelBn ??
                  "প্রশ্নপত্র তৈরি হচ্ছে, অনুগ্রহ করে অপেক্ষা করুন..."}
              </span>
            </div>
            {batchProgress && batchProgress.totalChunks > 1 && (
              <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 border border-emerald-200">
                ব্যাচ {batchProgress.currentChunk}/{batchProgress.totalChunks}
              </span>
            )}
          </div>

          {batchProgress && batchProgress.totalChunks > 1 && (
            <div className="h-2 w-full overflow-hidden rounded-full bg-emerald-100">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                style={{
                  width: `${Math.max(
                    8,
                    Math.round(
                      ((batchProgress.currentChunk - 0.5) /
                        batchProgress.totalChunks) *
                        100
                    )
                  )}%`,
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* Live Plan Preview Box above Generate bar */}
      {(parsedNotePlan.length > 0 ||
        chapterDist.length > 0 ||
        !effectivePreviewAllowTables) && (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50/70 px-5 py-3.5 text-xs sm:text-sm text-emerald-950 space-y-1.5">
          <p className="font-bold">প্ল্যান প্রিভিউ (জেনারেটের আগে যাচাই):</p>
          <div className="flex flex-wrap items-center gap-2">
            {(() => {
              const activePlan =
                chapterDist.length > 0 ? chapterDist : parsedNotePlan;
              const ka = activePlan.filter((e) => e.section === "ক-বিভাগ");
              const kha = activePlan.filter((e) => e.section === "খ-বিভাগ");
              const unsectioned = activePlan.filter((e) => !e.section);
              const fmt = (arr: typeof activePlan) =>
                arr.map((e) => `${e.chapterNumber}(${e.count})`).join(", ");
              return (
                <>
                  {ka.length > 0 && (
                    <span className="rounded-full border border-emerald-300 bg-white px-2.5 py-0.5 text-xs font-semibold">
                      ক-বিভাগ ({ka.reduce((a, b) => a + b.count, 0)}টি):{" "}
                      {fmt(ka)}
                    </span>
                  )}
                  {kha.length > 0 && (
                    <span className="rounded-full border border-indigo-300 bg-white px-2.5 py-0.5 text-xs font-semibold text-indigo-950">
                      খ-বিভাগ ({kha.reduce((a, b) => a + b.count, 0)}টি):{" "}
                      {fmt(kha)}
                    </span>
                  )}
                  {unsectioned.length > 0 && (
                    <span className="rounded-full border border-emerald-300 bg-white px-2.5 py-0.5 text-xs font-semibold">
                      অধ্যায় বণ্টন: {fmt(unsectioned)}
                    </span>
                  )}
                </>
              );
            })()}
            <span className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-xs font-semibold text-slate-800">
              ডেটা টেবিল: {effectivePreviewAllowTables ? "চালু" : "বন্ধ"}
            </span>
          </div>
        </section>
      )}

      {/* Collapsible JSON Config Preview */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <button
          type="button"
          onClick={handleToggleJsonPreview}
          className="flex w-full items-center justify-between text-left text-xs font-semibold text-slate-600 hover:text-slate-900"
        >
          <span className="inline-flex items-center gap-1.5">
            <FileJson className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>কনফিগ JSON প্রিভিউ (ঐচ্ছিক)</span>
          </span>
          {showJsonPreview ? (
            <ChevronUp className="h-4 w-4" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4" aria-hidden="true" />
          )}
        </button>

        {showJsonPreview && previewPayload && (
          <div className="mt-3 space-y-2">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleCopyJson}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                    <span>কপি হয়েছে</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>JSON কপি</span>
                  </>
                )}
              </button>
            </div>
            <pre className="max-h-72 overflow-auto rounded-xl bg-slate-950 p-4 text-xs leading-relaxed text-emerald-300">
              {JSON.stringify(previewPayload, null, 2)}
            </pre>
          </div>
        )}
      </section>

      {/* Sticky Bottom Action Bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm">
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
              <Coins className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <span>আনুমানিক খরচ: {estimatedCredits} ক্রেডিট</span>
            </span>
            <span className="hidden text-slate-300 sm:inline">|</span>
            <span className="text-xs text-slate-500">
              মোড:{" "}
              <strong className="text-slate-700">
                {generationMode === "deep_verify"
                  ? "ডিপ ভেরিফাই"
                  : "স্ট্যান্ডার্ড"}
              </strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {remainingCredits < estimatedCredits && (
              <Link
                href="/dashboard/billing"
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400 bg-amber-50 px-3.5 py-2 text-xs sm:text-sm font-semibold text-amber-900 transition hover:bg-amber-100"
              >
                <Coins className="h-4 w-4 text-amber-700" aria-hidden="true" />
                <span>ক্রেডিট কিনুন ({remainingCredits} বাকি)</span>
              </Link>
            )}
            <button
              type="submit"
              disabled={isGenerating}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>প্রশ্ন তৈরি ও যাচাই করা হচ্ছে...</span>
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span>প্রশ্নপত্র তৈরি করুন</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
