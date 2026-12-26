import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft, BookOpen } from "lucide-react";
import { SignupForm } from "./signup-form";

export const metadata: Metadata = {
  title: "নতুন অ্যাকাউন্ট | HSC প্রশ্ন বিল্ডার",
  description: "HSC শিক্ষক ও কোচিং সেন্টারের জন্য নতুন অ্যাকাউন্ট খুলুন।",
};

function SignupFormFallback() {
  return (
    <div className="mt-6 space-y-4 animate-pulse">
      <div className="h-10 rounded-xl bg-slate-100" />
      <div className="h-10 rounded-xl bg-slate-100" />
      <div className="h-10 rounded-xl bg-slate-100" />
      <div className="h-10 rounded-xl bg-emerald-100" />
    </div>
  );
}

export default function SignupPage() {
  return (
    <main className="flex-1 flex items-center justify-center px-4 py-12 sm:px-6">
      <div className="w-full max-w-md space-y-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>হোমপেজে ফিরে যান</span>
        </Link>

        <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm sm:p-8">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>HSC প্রশ্ন বিল্ডার</span>
          </div>

          <h1 className="mt-4 text-2xl font-bold tracking-tight text-slate-900">
            নতুন অ্যাকাউন্ট খুলুন
          </h1>
          <p className="mt-1.5 text-sm text-slate-600">
            ইমেইল ও পাসওয়ার্ড দিয়ে শুরু করুন এবং প্রতি মাসে ফ্রি ক্রেডিট পান।
          </p>

          <Suspense fallback={<SignupFormFallback />}>
            <SignupForm />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
