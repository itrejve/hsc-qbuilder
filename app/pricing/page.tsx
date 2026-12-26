import { Suspense } from "react";
import { io } from "next/cache";
import Link from "next/link";
import type { Metadata } from "next";
import {
  ArrowRight,
  BookOpen,
  Check,
  Coins,
  HelpCircle,
  Languages,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  getActivePricingPlans,
  getAppSettings,
} from "@/lib/supabase/settings";
import { BILLING_TYPE_LABELS_BN } from "@/lib/types/billing";

export const metadata: Metadata = {
  title: "প্রাইসিং ও প্যাকেজ | HSC প্রশ্ন বিল্ডার",
  description:
    "HSC শিক্ষক ও কোচিং সেন্টারের জন্য সাশ্রয়ী ক্রেডিট প্যাক ও মাসিক সাবস্ক্রিপশন। Bijoy (SutonnyMJ) কনভার্টার সম্পূর্ণ ফ্রি।",
};

async function PricingContent() {
  await io();
  const [plans, settings] = await Promise.all([
    getActivePricingPlans(),
    getAppSettings(),
  ]);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-12 px-4 py-10 sm:px-6 lg:px-8">
      {/* Top Nav */}
      <nav className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-xs">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-base font-bold text-slate-900"
        >
          <BookOpen className="h-5 w-5 text-emerald-700" aria-hidden="true" />
          <span>HSC প্রশ্ন বিল্ডার</span>
        </Link>
        <div className="flex flex-wrap items-center gap-2.5 text-sm font-semibold">
          <Link
            href="/dashboard/converter"
            className="rounded-xl px-3 py-1.5 text-slate-700 hover:bg-slate-100"
          >
            Bijoy কনভার্টার
          </Link>
          <Link
            href="/dashboard"
            className="rounded-xl bg-emerald-700 px-4 py-1.5 text-white hover:bg-emerald-800"
          >
            ড্যাশবোর্ড
          </Link>
        </div>
      </nav>

      {/* Hero */}
      <header className="text-center max-w-3xl mx-auto space-y-3">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-1 text-xs font-semibold text-emerald-800">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          <span>স্বচ্ছ ক্রেডিট-ভিত্তিক প্রাইসিং • কোনো লুকানো চার্জ নেই</span>
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">
          শিক্ষক ও কোচিং সেন্টারের জন্য সহজ প্যাকেজ
        </h1>
        <p className="text-sm sm:text-base text-slate-600">
          স্ট্যান্ডার্ড মোডে প্রতি ইউনিট{" "}
          <strong className="text-slate-900">
            {settings.standard_credit_cost} ক্রেডিট
          </strong>{" "}
          এবং ডিপ ভেরিফাই মোডে{" "}
          <strong className="text-slate-900">
            {settings.deep_verify_credit_cost} ক্রেডিট
          </strong>
          । বড় প্রশ্নপত্র (যেমন ২৫ MCQ বা ৮ CQ) ব্যাচ অনুযায়ী ন্যায্য হারে হিসাব
          হয়।
        </p>
      </header>

      {/* Free Bijoy Converter Highlight */}
      <section className="flex flex-col gap-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-emerald-700 p-2.5 text-white">
            <Languages className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base font-bold text-emerald-950">
              বাংলা → Bijoy (SutonnyMJ) স্মার্ট কনভার্টার — সম্পূর্ণ ফ্রি (০
              ক্রেডিট)
            </h2>
            <p className="mt-0.5 text-xs sm:text-sm text-emerald-900/80">
              ইংরেজি, কোড, গণিত ও টেবিল অক্ষত রেখে যেকোনো বাংলা লেখা বা `.docx`
              ফাইল Bijoy-তে কনভার্ট করতে কোনো ক্রেডিট কাটে না।
            </p>
          </div>
        </div>
        <Link
          href="/dashboard/converter"
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-800"
        >
          <span>কনভার্টার খুলুন</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </section>

      {/* Pricing Cards */}
      <section
        aria-label="প্যাকেজ তালিকা"
        className="grid gap-6 md:grid-cols-2 lg:grid-cols-4"
      >
        {plans.map((plan) => {
          const isFree = plan.billing_type === "free" || plan.price_bdt === 0;
          const ctaHref = isFree
            ? "/signup"
            : `/dashboard/billing?plan=${encodeURIComponent(plan.slug)}`;

          return (
            <article
              key={plan.id}
              className={
                plan.is_popular
                  ? "relative flex flex-col justify-between rounded-2xl border-2 border-emerald-600 bg-white p-6 shadow-md"
                  : "flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
              }
            >
              {plan.is_popular && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-emerald-700 px-3 py-0.5 text-xs font-bold text-white">
                  সবচেয়ে জনপ্রিয়
                </span>
              )}

              <div className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-bold text-slate-900">
                    {plan.name_bn}
                  </h3>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                    {BILLING_TYPE_LABELS_BN[plan.billing_type]}
                  </span>
                </div>

                <div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-3xl font-extrabold text-slate-900">
                      ৳{plan.price_bdt}
                    </span>
                    {plan.validity_days ? (
                      <span className="text-xs text-slate-500">
                        / {plan.validity_days} দিন
                      </span>
                    ) : (
                      <span className="text-xs text-slate-500">/ শুরুতে</span>
                    )}
                  </div>
                  <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700">
                    <Coins className="h-4 w-4" aria-hidden="true" />
                    <span>{plan.credits} ক্রেডিট</span>
                  </p>
                </div>

                <ul className="space-y-2 border-t border-slate-100 pt-4 text-xs sm:text-sm text-slate-700">
                  {plan.features_json.map((feat, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <Check
                        className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600"
                        aria-hidden="true"
                      />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Link
                href={ctaHref}
                className={
                  plan.is_popular
                    ? "mt-6 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800"
                    : "mt-6 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-900 transition hover:bg-slate-100"
                }
              >
                <span>{isFree ? "ফ্রি শুরু করুন" : "এই প্যাকেজ নিন"}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </article>
          );
        })}
      </section>

      {/* FAQ Section */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm space-y-5">
        <div className="flex items-center gap-2">
          <HelpCircle className="h-5 w-5 text-emerald-700" aria-hidden="true" />
          <h2 className="text-xl font-bold text-slate-900">
            সাধারণ জিজ্ঞাসা (FAQ)
          </h2>
        </div>

        <div className="grid gap-5 md:grid-cols-3 text-sm">
          <div className="space-y-1.5 rounded-xl border border-slate-100 bg-slate-50 p-4">
            <h3 className="font-bold text-slate-900">
              ক্রেডিট কীভাবে কাটে?
            </h3>
            <p className="text-xs leading-relaxed text-slate-600">
              ছোট ক্লাস টেস্ট (≤১০ MCQ বা ≤৩ CQ) তৈরি করতে স্ট্যান্ডার্ড মোডে{" "}
              {settings.standard_credit_cost} ক্রেডিট এবং ডিপ ভেরিফাই মোডে{" "}
              {settings.deep_verify_credit_cost} ক্রেডিট লাগে। বড় মডেল টেস্ট
              ব্যাচ অনুযায়ী হিসাব হয় এবং আগে থেকেই আনুমানিক খরচ দেখানো হয়।
            </p>
          </div>

          <div className="space-y-1.5 rounded-xl border border-slate-100 bg-slate-50 p-4">
            <h3 className="flex items-center gap-1.5 font-bold text-slate-900">
              <ShieldCheck
                className="h-4 w-4 text-emerald-700"
                aria-hidden="true"
              />
              <span>৫০৩ বা ব্যর্থ হলে ক্রেডিট কী হয়?</span>
            </h3>
            <p className="text-xs leading-relaxed text-slate-600">
              প্রশ্নপত্র সম্পূর্ণভাবে তৈরি ও ডেটাবেজে সেভ হওয়ার পরেই কেবল
              ক্রেডিট কাটা হয়। কোনো কারণে AI ৫০৩/টাইমআউট বা ত্রুটি হলে আপনার ১
              ক্রেডিটও কাটা যায় না।
            </p>
          </div>

          <div className="space-y-1.5 rounded-xl border border-slate-100 bg-slate-50 p-4">
            <h3 className="font-bold text-slate-900">
              bKash / Nagad অনুমোদনে কত সময় লাগে?
            </h3>
            <p className="text-xs leading-relaxed text-slate-600">
              ড্যাশবোর্ডের বিলিং পেজ থেকে Send Money করে TrxID সাবমিট করলে
              অ্যাডমিন যাচাই করে সাধারণত ১৫–৩০ মিনিটের মধ্যে আপনার অ্যাকাউন্টে
              ক্রেডিট যুক্ত করে দেন।
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}

function PricingSkeleton() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-10 animate-pulse">
      <div className="h-14 rounded-2xl bg-white border border-slate-200" />
      <div className="h-28 rounded-2xl bg-white border border-slate-200" />
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        <div className="h-80 rounded-2xl bg-white border border-slate-200" />
        <div className="h-80 rounded-2xl bg-white border border-slate-200" />
        <div className="h-80 rounded-2xl bg-white border border-slate-200" />
        <div className="h-80 rounded-2xl bg-white border border-slate-200" />
      </div>
    </div>
  );
}

export default function PricingPage() {
  return (
    <main className="flex-1 bg-slate-50">
      <Suspense fallback={<PricingSkeleton />}>
        <PricingContent />
      </Suspense>
    </main>
  );
}
