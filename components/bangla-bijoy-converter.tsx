"use client";

import {
  useEffect,
  useMemo,
  useState,
  type ClipboardEvent,
  type ChangeEvent,
} from "react";
import {
  AlertTriangle,
  Check,
  Copy,
  FileDown,
  FileText,
  FileUp,
  Info,
  Languages,
  Loader2,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  buildConvertedTextDocx,
  convertDocxBufferToBijoy,
  MAX_DOCX_UPLOAD_BYTES,
  type DocxConversionReport,
  type EnglishFontChoice,
} from "@/lib/export/docx-file-converter";
import {
  computeMixedSegmentStats,
  getPreviewRunPresentation,
  runsToPlainBijoyText,
  runsToWordRichHtml,
  segmentMixedTextForBijoy,
  splitRunsIntoBlocks,
  type ConverterPreviewMode,
  type MixedBijoyRun,
} from "@/lib/export/mixed-bijoy-segmenter";
import {
  convertRichSpansToBijoyRuns,
  htmlHasExplicitAnsiOrBijoyFont,
  parseRichClipboardHtml,
  stripWebPasteArtifacts,
  type RichPasteSpan,
} from "@/lib/export/rich-font-parser";

const SAMPLE_MIXED_TEXT = [
  "আমি HSC পরীক্ষা ২০২৬-এর জন্য HTML5, Python এবং 25 mL Na₂CO₃ দ্রবণ নিয়ে কাজ করছি। ইমেইল: test@example.com, সাইট: https://hsc.example.com।",
  "যদি |x - 5| < 3 হয়, তবে $2\\cos^2\\theta + 3\\sin\\theta = 3$।",
  "Word-এর ফন্ট এবং C++-এর কোড — সর্বোচ্চ, সমন্বিত, প্রারম্ভিক, কব্জা ও স্টপকক।",
].join("\n");

type SourceMode = "auto" | "unicode" | "already_bijoy";

/**
 * Client-side detection of locally installed `SutonnyMJ` font via canvas width comparison.
 * Safe in SSR (returns `false`) and never loads or redistributes proprietary font files.
 */
function isLocalSutonnyAvailable(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return false;
    const sample = "msL¨v c×wZ ‡Kv‡W";
    const size = "24px";

    ctx.font = `${size} monospace`;
    const monoWidth = ctx.measureText(sample).width;
    ctx.font = `${size} "SutonnyMJ", monospace`;
    const sutonnyMonoWidth = ctx.measureText(sample).width;

    ctx.font = `${size} serif`;
    const serifWidth = ctx.measureText(sample).width;
    ctx.font = `${size} "SutonnyMJ", serif`;
    const sutonnySerifWidth = ctx.measureText(sample).width;

    return (
      Math.abs(sutonnyMonoWidth - monoWidth) > 0.5 ||
      Math.abs(sutonnySerifWidth - serifWidth) > 0.5
    );
  } catch {
    return false;
  }
}

function triggerUint8Download(bytes: Uint8Array, filename: string) {
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  const blob = new Blob([safeCopy.buffer], {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function BanglaBijoyConverter() {
  const [activeTab, setActiveTab] = useState<"text" | "docx">("text");

  // Options
  const [sourceMode, setSourceMode] = useState<SourceMode>("auto");
  const [englishFont, setEnglishFont] =
    useState<EnglishFontChoice>("Times New Roman");
  const [fontSizePt, setFontSizePt] = useState<number>(12);
  const [convertEnglishDigits, setConvertEnglishDigits] = useState(false);
  const [highlightEnglish, setHighlightEnglish] = useState(true);
  const [lockDoubleBrackets, setLockDoubleBrackets] = useState(true);
  const [convertMathLatex, setConvertMathLatex] = useState(true);

  // Text Mode state
  const [inputText, setInputText] = useState("");
  const [richSpans, setRichSpans] = useState<RichPasteSpan[] | null>(null);
  const [unsupportedPasteFonts, setUnsupportedPasteFonts] = useState<string[]>([]);
  const [removedUiChromeNotice, setRemovedUiChromeNotice] = useState(false);
  const [removedSensitiveNotice, setRemovedSensitiveNotice] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [isBuildingDocx, setIsBuildingDocx] = useState(false);
  const [sutonnyDetected, setSutonnyDetected] = useState(false);
  const [previewMode, setPreviewMode] = useState<ConverterPreviewMode>("unicode");
  const [userPickedPreviewMode, setUserPickedPreviewMode] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const detect = () => {
      if (cancelled) return;
      const detected = isLocalSutonnyAvailable();
      setSutonnyDetected(detected);
      setPreviewMode((prev) =>
        userPickedPreviewMode ? prev : detected ? "sutonny" : "unicode"
      );
    };
    if (typeof document !== "undefined" && document.fonts?.ready) {
      document.fonts.ready.then(detect).catch(detect);
    } else {
      Promise.resolve().then(detect);
    }
    return () => {
      cancelled = true;
    };
  }, [userPickedPreviewMode]);

  // DOCX File Mode state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isConvertingFile, setIsConvertingFile] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [fileReport, setFileReport] = useState<DocxConversionReport | null>(null);
  const [convertedFileBytes, setConvertedFileBytes] =
    useState<Uint8Array | null>(null);

  const segmentOptions = useMemo(
    () => ({
      convertEnglishDigitsToBangla: convertEnglishDigits,
      lockDoubleBrackets,
      convertMathLatex,
      sourceMode,
    }),
    [convertEnglishDigits, lockDoubleBrackets, convertMathLatex, sourceMode]
  );

  const convertedRuns: MixedBijoyRun[] = useMemo(() => {
    if (!inputText) return [];
    if (sourceMode === "auto" && richSpans && richSpans.length > 0) {
      return convertRichSpansToBijoyRuns(richSpans, segmentOptions);
    }
    return segmentMixedTextForBijoy(inputText, segmentOptions);
  }, [inputText, richSpans, sourceMode, segmentOptions]);

  const stats = useMemo(
    () => computeMixedSegmentStats(convertedRuns),
    [convertedRuns]
  );

  const previewBlocks = useMemo(
    () => splitRunsIntoBlocks(convertedRuns),
    [convertedRuns]
  );

  const detectedTableCount = useMemo(
    () => previewBlocks.filter((b) => b.type === "table").length,
    [previewBlocks]
  );

  function showToast(msg: string) {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((prev) => (prev === msg ? null : prev)), 3000);
  }

  function handlePaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const html = e.clipboardData.getData("text/html");
    const plain = e.clipboardData.getData("text/plain");

    // Only parse text/html when it explicitly carries SutonnyMJ/Bijoy or legacy ANSI font metadata;
    // otherwise scan ONLY text/plain so stale HTML metadata never triggers false warnings.
    if (sourceMode === "auto" && html && htmlHasExplicitAnsiOrBijoyFont(html)) {
      const parsed = parseRichClipboardHtml(html);
      if (parsed.detectedBijoySpans > 0 || parsed.unsupportedFonts.length > 0) {
        e.preventDefault();
        setInputText(parsed.plainText);
        setRichSpans(parsed.spans);
        setUnsupportedPasteFonts(parsed.unsupportedFonts);
        setRemovedUiChromeNotice(parsed.removedUiChrome);
        setRemovedSensitiveNotice(parsed.removedSensitiveData);
        return;
      }
    }

    // Plain-text paste path: strip UI chrome and any hidden webpage script/session artifacts safely
    if (plain) {
      const cleaned = stripWebPasteArtifacts(plain);
      if (cleaned.stripped) {
        e.preventDefault();
        setInputText(cleaned.text);
        setRichSpans(null);
        setUnsupportedPasteFonts([]);
        setRemovedUiChromeNotice(cleaned.removedUiChrome);
        setRemovedSensitiveNotice(cleaned.removedSensitiveData);
        return;
      }
    }

    setRichSpans(null);
    setUnsupportedPasteFonts([]);
    setRemovedUiChromeNotice(false);
    setRemovedSensitiveNotice(false);
  }

  function handleTextChange(val: string) {
    const cleaned = stripWebPasteArtifacts(val);
    setInputText(cleaned.stripped ? cleaned.text : val);
    setRichSpans(null);
    setUnsupportedPasteFonts([]);
    setRemovedUiChromeNotice(cleaned.removedUiChrome);
    setRemovedSensitiveNotice(cleaned.removedSensitiveData);
  }

  function handleLoadSample() {
    setInputText(SAMPLE_MIXED_TEXT);
    setRichSpans(null);
    setUnsupportedPasteFonts([]);
    setRemovedUiChromeNotice(false);
    setRemovedSensitiveNotice(false);
  }

  async function handleCopyRichForWord() {
    if (convertedRuns.length === 0) return;
    const html = runsToWordRichHtml(convertedRuns, { englishFont, fontSizePt });
    const plain = runsToPlainBijoyText(convertedRuns);

    try {
      if (
        typeof navigator !== "undefined" &&
        navigator.clipboard &&
        typeof ClipboardItem !== "undefined"
      ) {
        const item = new ClipboardItem({
          "text/html": new Blob([html], { type: "text/html" }),
          "text/plain": new Blob([plain], { type: "text/plain" }),
        });
        await navigator.clipboard.write([item]);
        showToast("ফন্টসহ কপি হয়েছে! এখন Word-এ সরাসরি Ctrl + V দিন।");
        return;
      }
    } catch {
      // Fallback below
    }

    // Fallback: temporary off-screen rich selection + execCommand('copy')
    try {
      const div = document.createElement("div");
      div.style.position = "fixed";
      div.style.left = "-9999px";
      div.contentEditable = "true";
      // Safe: runsToWordRichHtml strictly HTML-escapes all run text
      div.innerHTML = html;
      document.body.appendChild(div);
      const range = document.createRange();
      range.selectNodeContents(div);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
      document.execCommand("copy");
      sel?.removeAllRanges();
      div.remove();
      showToast("ফন্টসহ কপি হয়েছে (ফলব্যাক)! এখন Word-এ Ctrl + V দিন।");
    } catch {
      showToast("ক্লিপবোর্ডে কপি করা যায়নি। নিচের Word (.docx) ডাউনলোড ব্যবহার করুন।");
    }
  }

  async function handleCopyPlainBijoy() {
    if (convertedRuns.length === 0) return;
    const plain = runsToPlainBijoyText(convertedRuns);
    try {
      await navigator.clipboard.writeText(plain);
      showToast("প্লেইন Bijoy টেক্সট কপি হয়েছে।");
    } catch {
      showToast("প্লেইন টেক্সট কপি করা যায়নি।");
    }
  }

  async function handleDownloadTextDocx() {
    if (convertedRuns.length === 0) return;
    setIsBuildingDocx(true);
    try {
      const bytes = await buildConvertedTextDocx(convertedRuns, {
        englishFont,
        fontSizePt,
      });
      triggerUint8Download(bytes, "bangla-to-bijoy-sutonnymj.docx");
      showToast("Word (.docx) — Bijoy ফাইল ডাউনলোড শুরু হয়েছে।");
    } catch {
      showToast("Word (.docx) ফাইল তৈরি করতে সমস্যা হয়েছে।");
    } finally {
      setIsBuildingDocx(false);
    }
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    setFileError(null);
    setFileReport(null);
    setConvertedFileBytes(null);
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (!file.name.toLowerCase().endsWith(".docx")) {
      setFileError("অনুগ্রহ করে শুধুমাত্র বৈধ `.docx` Word ফাইল নির্বাচন করুন।");
      setSelectedFile(null);
      return;
    }
    if (file.size > MAX_DOCX_UPLOAD_BYTES) {
      setFileError("ফাইলের সাইজ ১০ MB-এর বেশি হতে পারবে না।");
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
  }

  async function handleConvertDocxFile() {
    if (!selectedFile) return;
    setFileError(null);
    setIsConvertingFile(true);
    try {
      const buf = await selectedFile.arrayBuffer();
      const { uint8Array, report } = await convertDocxBufferToBijoy(buf, {
        ...segmentOptions,
        englishFont,
        fontSizePt,
      });
      setConvertedFileBytes(uint8Array);
      setFileReport(report);
      const outName = selectedFile.name.replace(/\.docx$/i, "") + "-bijoy.docx";
      triggerUint8Download(uint8Array, outName);
      showToast("কনভার্টেড Bijoy `.docx` ডাউনলোড শুরু হয়েছে!");
    } catch (err) {
      setFileError(
        err instanceof Error
          ? err.message
          : "ফাইল কনভার্ট করতে সমস্যা হয়েছে। বৈধ `.docx` ফাইল দিয়ে চেষ্টা করুন।"
      );
    } finally {
      setIsConvertingFile(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-2">
        <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
          <Languages className="h-3.5 w-3.5" aria-hidden="true" />
          <span>ক্লায়েন্ট-সাইড টুল • কোনো AI ক্রেডিট খরচ নেই</span>
        </div>
        <h1 className="text-2xl font-bold text-slate-900">
          বাংলা → Bijoy (SutonnyMJ) স্মার্ট কনভার্টার
        </h1>
        <p className="text-sm text-slate-600">
          যেকোনো Unicode বাংলা লেখা বা পুরো Word (`.docx`) ফাইলকে ইংরেজি শব্দ,
          সংখ্যা, URL, কোড ও গণিত সূত্র অক্ষত রেখে Bijoy Bayanno (`SutonnyMJ`)-তে
          রূপান্তর করুন।
        </p>
      </header>

      {/* Mode Tabs */}
      <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-xs">
        <button
          type="button"
          onClick={() => setActiveTab("text")}
          className={
            activeTab === "text"
              ? "inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white"
              : "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50"
          }
        >
          <FileText className="h-4 w-4" aria-hidden="true" />
          <span>টেক্সট পেস্ট করে কনভার্ট</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("docx")}
          className={
            activeTab === "docx"
              ? "inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white"
              : "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50"
          }
        >
          <FileUp className="h-4 w-4" aria-hidden="true" />
          <span>Word (.docx) ফাইল কনভার্ট</span>
        </button>
      </div>

      {/* Shared Options Bar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label
              htmlFor="conv-source-mode"
              className="block text-xs font-semibold text-slate-700"
            >
              সোর্স মোড
            </label>
            <select
              id="conv-source-mode"
              value={sourceMode}
              onChange={(e) => setSourceMode(e.target.value as SourceMode)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
            >
              <option value="auto">অটো-শনাক্ত (Unicode + ফন্ট মেটাডেটা)</option>
              <option value="unicode">Unicode বাংলা (সব আধুনিক ফন্ট)</option>
              <option value="already_bijoy">
                ইতিমধ্যেই Bijoy (SutonnyMJ — শুধু ইংরেজি আলাদা ও ফরম্যাট ঠিক)
              </option>
            </select>
          </div>

          <div>
            <label
              htmlFor="conv-en-font"
              className="block text-xs font-semibold text-slate-700"
            >
              ইংরেজি ফন্ট
            </label>
            <select
              id="conv-en-font"
              value={englishFont}
              onChange={(e) =>
                setEnglishFont(e.target.value as EnglishFontChoice)
              }
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
            >
              <option value="Times New Roman">Times New Roman (ডিফল্ট)</option>
              <option value="Calibri">Calibri</option>
              <option value="Arial">Arial</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="conv-font-size"
              className="block text-xs font-semibold text-slate-700"
            >
              আউটপুট ফন্ট সাইজ
            </label>
            <select
              id="conv-font-size"
              value={fontSizePt}
              onChange={(e) => setFontSizePt(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
            >
              <option value={10}>10pt</option>
              <option value={11}>11pt</option>
              <option value={12}>12pt (ডিফল্ট)</option>
              <option value={14}>14pt</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap gap-3 pt-1 text-xs">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-800">
            <input
              type="checkbox"
              checked={convertEnglishDigits}
              onChange={(e) => setConvertEnglishDigits(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
            />
            <span>ইংরেজি সংখ্যাকে বাংলা অঙ্কে বদলাও (0-9 → ০-৯)</span>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-800">
            <input
              type="checkbox"
              checked={highlightEnglish}
              onChange={(e) => setHighlightEnglish(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
            />
            <span>ইংরেজি অংশ হাইলাইট করে দেখাও</span>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-800">
            <input
              type="checkbox"
              checked={lockDoubleBrackets}
              onChange={(e) => setLockDoubleBrackets(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
            />
            <span>[[...]] এর লেখা লক রাখো</span>
          </label>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-800">
            <input
              type="checkbox"
              checked={convertMathLatex}
              onChange={(e) => setConvertMathLatex(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
            />
            <span>গণিত/LaTeX কনভার্ট করো</span>
          </label>
        </div>
      </section>

      {toastMsg && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs sm:text-sm font-semibold text-emerald-900"
        >
          <Check className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* TAB 1: Text Paste Mode */}
      {activeTab === "text" && (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2">
            {/* Input Panel */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900">
                  ইনপুট লেখা (বাংলা + ইংরেজি)
                </h2>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleLoadSample}
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>নমুনা টেস্ট</span>
                  </button>
                  {inputText && (
                    <button
                      type="button"
                      onClick={() => handleTextChange("")}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>মুছুন</span>
                    </button>
                  )}
                </div>
              </div>

              <textarea
                rows={10}
                value={inputText}
                onChange={(e) => handleTextChange(e.target.value)}
                onPaste={handlePaste}
                placeholder="এখানে বাংলা বা মিশ্র বাংলা+ইংরেজি লেখা পেস্ট করুন (Word থেকে সরাসরি পেস্ট করলে ফন্ট অটো-শনাক্ত হবে)..."
                className="w-full rounded-xl border border-slate-300 bg-white p-3.5 text-sm leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
              />
            </section>

            {/* Output Preview Panel */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-bold text-slate-900">
                    Bijoy (SutonnyMJ) আউটপুট প্রিভিউ
                  </h2>
                  {sutonnyDetected && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                      <Check className="h-3 w-3" aria-hidden="true" />
                      <span>SutonnyMJ ফন্ট শনাক্ত হয়েছে</span>
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                  <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-emerald-800">
                    বাংলা কনভার্ট: {stats.bijoyRuns}
                  </span>
                  <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-sky-800">
                    ইংরেজি অক্ষত: {stats.latinRuns + stats.mathRuns + stats.codeRuns}
                  </span>
                  {stats.alreadyBijoyRuns > 0 && (
                    <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-amber-800">
                      ইতিমধ্যেই Bijoy: {stats.alreadyBijoyRuns}
                    </span>
                  )}
                  {detectedTableCount > 0 && (
                    <span className="rounded-full bg-violet-50 px-2.5 py-0.5 text-violet-800">
                      টেবিল: {detectedTableCount}
                    </span>
                  )}
                </div>
              </div>

              {/* 3-Mode Preview Toggle */}
              <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-slate-50 p-1 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setPreviewMode("sutonny");
                    setUserPickedPreviewMode(true);
                  }}
                  className={
                    previewMode === "sutonny"
                      ? "rounded-lg bg-emerald-700 px-2.5 py-1 text-white shadow-xs"
                      : "rounded-lg px-2.5 py-1 text-slate-700 hover:bg-white"
                  }
                >
                  SutonnyMJ প্রিভিউ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewMode("unicode");
                    setUserPickedPreviewMode(true);
                  }}
                  className={
                    previewMode === "unicode"
                      ? "rounded-lg bg-emerald-700 px-2.5 py-1 text-white shadow-xs"
                      : "rounded-lg px-2.5 py-1 text-slate-700 hover:bg-white"
                  }
                >
                  পঠনযোগ্য প্রিভিউ (Unicode)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPreviewMode("raw");
                    setUserPickedPreviewMode(true);
                  }}
                  className={
                    previewMode === "raw"
                      ? "rounded-lg bg-slate-800 px-2.5 py-1 text-white shadow-xs"
                      : "rounded-lg px-2.5 py-1 text-slate-700 hover:bg-white"
                  }
                >
                  কাঁচা Bijoy কোড
                </button>
              </div>

              {removedSensitiveNotice && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950"
                >
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                    aria-hidden="true"
                  />
                  <span>
                    পেস্ট করা লেখায় ওয়েবপেজের লুকানো কোড/সেশন ডেটা পাওয়া গেছে;
                    নিরাপত্তার জন্য তা বাদ দেওয়া হয়েছে (কোনো ডেটা সংরক্ষণ করা
                    হয়নি)।
                  </span>
                </div>
              )}

              {removedUiChromeNotice && !removedSensitiveNotice && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-950"
                >
                  <Info
                    className="mt-0.5 h-4 w-4 shrink-0 text-sky-700"
                    aria-hidden="true"
                  />
                  <span>
                    কপি করা বাড়তি ওয়েব/UI লেখা (যেমন Think বা স্ক্রিন-রিডার
                    লাইন) স্বয়ংক্রিয়ভাবে বাদ দেওয়া হয়েছে।
                  </span>
                </div>
              )}

              {unsupportedPasteFonts.length > 0 && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0 text-amber-700"
                    aria-hidden="true"
                  />
                  <span>
                    অসমর্থিত পুরোনো ANSI ফন্ট শনাক্ত হয়েছে (
                    <strong>{unsupportedPasteFonts.join(", ")}</strong>) — এই
                    ফন্টটির যাচাইকৃত ম্যাপিং টেবিল এখনো যুক্ত না থাকায় ওই অংশ
                    অপরিবর্তিত রাখা হয়েছে।
                  </span>
                </div>
              )}

              <div className="min-h-[240px] max-h-[320px] overflow-auto rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm leading-relaxed text-slate-900 break-words space-y-1.5">
                {previewBlocks.length === 0 ? (
                  <p className="text-slate-400">
                    বাম পাশে লেখা পেস্ট করলে এখানে Bijoy (SutonnyMJ) আউটপুট
                    দেখাবে...
                  </p>
                ) : (
                  previewBlocks.map((block, bIdx) => {
                    const renderRun = (run: MixedBijoyRun, idx: number) => {
                      if (run.kind === "newline") return <br key={idx} />;
                      const pres = getPreviewRunPresentation(run, previewMode, {
                        englishFont,
                        fontSizePt,
                      });
                      const content = run.sub ? (
                        <sub>{pres.displayText}</sub>
                      ) : run.sup ? (
                        <sup>{pres.displayText}</sup>
                      ) : (
                        pres.displayText
                      );

                      const bijoyPreviewClass =
                        run.kind === "bijoy" && previewMode === "sutonny"
                          ? "sutonny-preview-run"
                          : "";

                      const highlightClass =
                        highlightEnglish &&
                        run.kind === "latin" &&
                        /[A-Za-z0-9]/.test(run.text)
                          ? "rounded bg-sky-50 ring-1 ring-inset ring-sky-200/80 text-sky-950"
                          : highlightEnglish && run.kind === "math"
                            ? "rounded bg-indigo-50 ring-1 ring-inset ring-indigo-200/80 text-indigo-950"
                            : highlightEnglish && run.kind === "code"
                              ? "rounded bg-slate-200/90 text-slate-900 whitespace-pre-wrap"
                              : run.kind === "code"
                                ? "whitespace-pre-wrap"
                                : "";

                      return (
                        <span
                          key={idx}
                          className={[bijoyPreviewClass, highlightClass]
                            .filter(Boolean)
                            .join(" ")}
                          style={{
                            fontFamily: pres.fontFamily,
                            fontSize: `${pres.fontSizePx}px`,
                            letterSpacing: pres.letterSpacing,
                            fontKerning: pres.fontKerning,
                            lineHeight: pres.lineHeight,
                            fontWeight: run.bold ? 700 : undefined,
                            fontStyle: run.italic ? "italic" : undefined,
                          }}
                          title={
                            run.kind === "bijoy"
                              ? "SutonnyMJ (Bijoy)"
                              : run.kind === "math"
                                ? "Cambria Math"
                                : run.kind === "code"
                                  ? "Consolas (Code)"
                                  : englishFont
                          }
                        >
                          {content}
                        </span>
                      );
                    };

                    if (block.type === "paragraph") {
                      return (
                        <div key={bIdx} className="min-h-[1.25rem]">
                          {block.runs.map(renderRun)}
                        </div>
                      );
                    }

                    return (
                      <div key={bIdx} className="overflow-x-auto my-2">
                        <table className="w-full border-collapse border border-slate-400 bg-white text-xs">
                          <tbody>
                            {block.rows.map((row, rIdx) => {
                              const isHeader = rIdx === 0;
                              return (
                                <tr
                                  key={rIdx}
                                  className={isHeader ? "bg-slate-100 font-semibold" : ""}
                                >
                                  {row.map((cellRuns, cIdx) => {
                                    const CellTag = isHeader ? "th" : "td";
                                    return (
                                      <CellTag
                                        key={cIdx}
                                        className="border border-slate-400 px-2 py-1 text-left align-top"
                                      >
                                        {cellRuns.length > 0
                                          ? cellRuns.map(renderRun)
                                          : "\u00A0"}
                                      </CellTag>
                                    );
                                  })}
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    );
                  })
                )}
              </div>

              <p className="text-[11px] text-slate-500">
                {previewMode === "unicode" && !sutonnyDetected
                  ? "এই ডিভাইসে SutonnyMJ ফন্ট পাওয়া যায়নি—তাই পড়ার সুবিধায় Unicode প্রিভিউ দেখানো হচ্ছে। কপি বা .docx ডাউনলোডে ঠিকই Bijoy (SutonnyMJ) কোড যাবে।"
                  : previewMode === "sutonny"
                    ? "লাইভ SutonnyMJ প্রিভিউ চালু আছে—এখান থেকে সরাসরি সিলেক্ট করে Ctrl+C করলে বা নিচের 'ফন্টসহ কপি' / '.docx ডাউনলোড' ব্যবহার করলে Word-এ আসল SutonnyMJ + ইংরেজি ফন্ট যাবে।"
                    : "এখানে কাঁচা SutonnyMJ কোড দেখায়—Word-এ 'ফন্টসহ কপি' পেস্ট করলে বা .docx খুললেই আসল বাংলা ফন্ট দেখা যাবে।"}
              </p>

              {/* 3 Output Action Buttons */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={convertedRuns.length === 0}
                  onClick={handleCopyRichForWord}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Word-এ পেস্টের জন্য কপি (ফন্টসহ)</span>
                </button>

                <button
                  type="button"
                  disabled={convertedRuns.length === 0 || isBuildingDocx}
                  onClick={handleDownloadTextDocx}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-700 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-50 disabled:opacity-50"
                >
                  {isBuildingDocx ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <FileDown className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>Word (.docx) ডাউনলোড — Bijoy (SutonnyMJ)</span>
                </button>

                <button
                  type="button"
                  disabled={convertedRuns.length === 0}
                  onClick={handleCopyPlainBijoy}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>প্লেইন Bijoy টেক্সট কপি</span>
                </button>
              </div>

              <p className="text-[11px] text-slate-500">
                প্লেইন কপি করলে ফন্টের তথ্য থাকে না; মিশ্র ইংরেজি অক্ষত রাখতে
                উপরের &lsquo;ফন্টসহ কপি&rsquo; বা &lsquo;.docx ডাউনলোড&rsquo;
                ব্যবহার করুন।
              </p>
            </section>
          </div>

          {/* MS Word Paste Tip Box */}
          <div className="flex items-start gap-2.5 rounded-2xl border border-sky-200 bg-sky-50/80 p-4 text-xs sm:text-sm text-sky-950">
            <Info
              className="mt-0.5 h-4 w-4 shrink-0 text-sky-700"
              aria-hidden="true"
            />
            <p>
              <strong>টিপ:</strong> Word-এ &lsquo;ফন্টসহ কপি&rsquo; পেস্ট করার
              পর পুরো লেখা সিলেক্ট করে <code>SutonnyMJ</code> দেবেন না—তাহলে
              ইংরেজি অংশও বাংলা হয়ে যাবে। সরাসরি <strong>Ctrl + V</strong> দিন।
            </p>
          </div>
        </div>
      )}

      {/* TAB 2: Word (.docx) File Converter */}
      {activeTab === "docx" && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900">
              Word (.docx) ফাইল আপলোড করে Bijoy (SutonnyMJ) কনভার্ট করুন
            </h2>
            <p className="text-xs sm:text-sm text-slate-600">
              প্যারাগ্রাফ, হেডিং, টেবিল, বোল্ড/ইটালিক, সাইজ ও ইংরেজি অংশ অক্ষত
              রেখে কেবল Unicode বাংলা অংশগুলো <code>SutonnyMJ</code>-তে রূপান্তর
              হবে (সর্বোচ্চ ১০ MB, সম্পূর্ণ আপনার ব্রাউজারেই প্রসেস হয়)।
            </p>
          </div>

          <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-8 text-center space-y-3">
            <FileUp className="h-8 w-8 text-emerald-700" aria-hidden="true" />
            <label className="cursor-pointer rounded-xl bg-slate-900 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-slate-800">
              <span>.docx ফাইল নির্বাচন করুন</span>
              <input
                type="file"
                accept=".docx"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
            {selectedFile ? (
              <p className="text-xs font-semibold text-emerald-800">
                নির্বাচিত ফাইল: {selectedFile.name} (
                {(selectedFile.size / 1024).toFixed(1)} KB)
              </p>
            ) : (
              <p className="text-xs text-slate-500">
                শুধুমাত্র `.docx` ফরম্যাট (সর্বোচ্চ ১০ MB)
              </p>
            )}
          </div>

          {fileError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs sm:text-sm text-red-800"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{fileError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={!selectedFile || isConvertingFile}
              onClick={handleConvertDocxFile}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-50"
            >
              {isConvertingFile ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>কনভার্ট হচ্ছে...</span>
                </>
              ) : (
                <>
                  <FileDown className="h-4 w-4" aria-hidden="true" />
                  <span>Bijoy (.docx) কনভার্ট ও ডাউনলোড</span>
                </>
              )}
            </button>

            {convertedFileBytes && selectedFile && (
              <button
                type="button"
                onClick={() =>
                  triggerUint8Download(
                    convertedFileBytes,
                    selectedFile.name.replace(/\.docx$/i, "") + "-bijoy.docx"
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <FileDown className="h-4 w-4" aria-hidden="true" />
                <span>পুনরায় ডাউনলোড</span>
              </button>
            )}
          </div>

          {fileReport && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2 text-xs sm:text-sm text-emerald-950">
              <p className="font-bold">কনভার্সন রিপোর্ট:</p>
              <div className="flex flex-wrap gap-2 text-xs font-semibold">
                <span className="rounded-full bg-white px-3 py-1 border border-emerald-200">
                  বাংলা রান কনভার্ট: {fileReport.convertedBengaliRuns}
                </span>
                <span className="rounded-full bg-white px-3 py-1 border border-sky-200 text-sky-900">
                  ইংরেজি রান অক্ষত: {fileReport.preservedEnglishRuns}
                </span>
                <span className="rounded-full bg-white px-3 py-1 border border-amber-200 text-amber-900">
                  ইতিমধ্যেই Bijoy (ডাবল-কনভার্ট এড়ানো হয়েছে):{" "}
                  {fileReport.alreadyBijoyRuns}
                </span>
                {fileReport.unsupportedAnsiRuns > 0 && (
                  <span className="rounded-full bg-amber-100 px-3 py-1 text-amber-950">
                    অসমর্থিত ANSI রান (অপরিবর্তিত):{" "}
                    {fileReport.unsupportedAnsiRuns} (
                    {fileReport.unsupportedFonts.join(", ")})
                  </span>
                )}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
