import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { ArrowLeft, Sparkles } from "lucide-react";
import { getEffectiveCostConfig } from "@/lib/supabase/settings";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { ProfileRecord } from "@/lib/types/question";
import { QuestionBuilderForm } from "./question-builder-form";

export const metadata: Metadata = {
  title: "নতুন প্রশ্নপত্র তৈরি | HSC প্রশ্ন বিল্ডার",
  description:
    "বাংলা, ইংরেজি, ICT (C ও Python) ও বিজ্ঞান বিষয়ের জন্য ডাইনামিক প্রশ্নপত্র বিল্ডার।",
};

async function NewQuestionBuilderContent() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?next=/dashboard/new");
  }

  const { data: profileData } = await supabase
    .from("profiles")
    .select(
      "id, institute_name, plan, monthly_credits_limit, monthly_credits_used, bonus_credits"
    )
    .eq("id", user.id)
    .maybeSingle<ProfileRecord>();

  const defaultInstituteName =
    profileData?.institute_name ??
    (typeof user.user_metadata?.institute_name === "string"
      ? user.user_metadata.institute_name
      : "");

  const remainingCredits =
    (profileData?.monthly_credits_limit ?? 0) -
    (profileData?.monthly_credits_used ?? 0) +
    (profileData?.bonus_credits ?? 0);

  const { costConfig } = await getEffectiveCostConfig();

  return (
    <QuestionBuilderForm
      defaultInstituteName={defaultInstituteName}
      remainingCredits={remainingCredits}
      costConfig={costConfig}
    />
  );
}

function BuilderSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-64 rounded-2xl border border-slate-200 bg-white" />
      <div className="h-48 rounded-2xl border border-slate-200 bg-white" />
      <div className="h-56 rounded-2xl border border-slate-200 bg-white" />
    </div>
  );
}

export default function NewQuestionSetPage() {
  return (
    <main className="flex-1 bg-slate-50 px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>ড্যাশবোর্ডে ফিরে যান</span>
          </Link>

          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1 text-xs font-semibold text-emerald-800">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>বাংলা • ইংরেজি • ICT (C ও Python) • বিজ্ঞান</span>
          </div>
        </div>

        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            নতুন প্রশ্নপত্র তৈরি করুন
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            বিষয়, অধ্যায়, CQ/MCQ কাঠিন্য মিক্সিং এবং শিক্ষকের গভীর প্রশ্ন ডিজাইন
            কন্ট্রোল সেট করে কনফিগ যাচাই করুন।
          </p>
        </div>

        <Suspense fallback={<BuilderSkeleton />}>
          <NewQuestionBuilderContent />
        </Suspense>
      </div>
    </main>
  );
}
