import Link from "next/link";
import katex from "katex";
import { Activity, ArrowRight, BookOpen, Calculator, Sparkles } from "lucide-react";

const SAMPLE_FORMULA = String.raw`x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}`;

export default function HomePage() {
  const renderedFormula = katex.renderToString(SAMPLE_FORMULA, {
    displayMode: true,
    throwOnError: false,
  });

  return (
    <main className="flex-1 flex items-center justify-center px-4 py-14 sm:px-6 lg:px-8">
      <div className="w-full max-w-3xl space-y-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm sm:p-10">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-1.5 text-sm font-medium text-emerald-800">
            <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>বাংলা • ইংরেজি • ICT (C ও Python) • বিজ্ঞান</span>
          </div>

          <h1 className="mt-5 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
            HSC প্রশ্ন বিল্ডার
          </h1>

          <p className="mt-3 text-base leading-relaxed text-slate-600 sm:text-lg">
            HSC শিক্ষক ও কোচিং সেন্টারের জন্য দ্রুত, মানসম্মত ও বোর্ড-প্যাটার্ন
            অনুযায়ী সৃজনশীল (CQ) ও বহুনির্বাচনী (MCQ) প্রশ্নপত্র তৈরির আধুনিক
            প্ল্যাটফর্ম।
          </p>

          <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-700">
              <Calculator className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <span>নমুনা গাণিতিক সূত্র (KaTeX)</span>
            </div>
            <div
              className="mt-3 overflow-x-auto text-center text-slate-900"
              dangerouslySetInnerHTML={{ __html: renderedFormula }}
            />
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800"
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              <span>ড্যাশবোর্ডে যান</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>

            <Link
              href="/pricing"
              className="inline-flex items-center gap-2 rounded-xl border border-emerald-700 bg-white px-5 py-2.5 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-50"
            >
              <span>প্রাইসিং</span>
            </Link>

            <Link
              href="/api/health"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              <Activity className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              <span>সিস্টেম হেলথ (/api/health)</span>
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
