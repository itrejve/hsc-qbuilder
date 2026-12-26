import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { ArrowLeft, FileWarning, Plus } from "lucide-react";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  QuestionSetViewer,
  type ViewerQuestionItem,
  type ViewerQuestionSetMeta,
} from "./question-set-viewer";

export const metadata: Metadata = {
  title: "প্রশ্নপত্র ভিউয়ার | HSC প্রশ্ন বিল্ডার",
  description: "তৈরি হওয়া HSC প্রশ্নপত্র ও উত্তরপত্র দেখুন।",
};

async function QuestionSetContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect(`/login?next=/dashboard/sets/${id}`);
  }

  const [{ data: setRow }, { data: profileRow }] = await Promise.all([
    supabase
      .from("question_sets")
      .select(
        "id, user_id, title, paper_subject, chapter_topic, duration_minutes, total_marks, settings_json"
      )
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle<{
        id: string;
        user_id: string;
        title: string | null;
        paper_subject: string | null;
        chapter_topic: string | null;
        duration_minutes: number | null;
        total_marks: number | null;
        settings_json: {
          institute_name?: string | null;
          allow_tables?: boolean | null;
          chapter_plan?: ViewerQuestionSetMeta["chapter_plan"];
        } | null;
      }>(),
    supabase
      .from("profiles")
      .select("institute_name")
      .eq("id", user.id)
      .maybeSingle<{ institute_name: string | null }>(),
  ]);

  if (!setRow) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center shadow-sm">
        <FileWarning
          className="mx-auto h-10 w-10 text-amber-600"
          aria-hidden="true"
        />
        <h1 className="mt-3 text-xl font-bold text-slate-900">
          প্রশ্নপত্রটি পাওয়া যায়নি
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          এই প্রশ্নপত্রটি মুছে ফেলা হয়েছে অথবা এটি দেখার অনুমতি আপনার নেই।
        </p>
        <Link
          href="/dashboard"
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>ড্যাশবোর্ডে ফিরে যান</span>
        </Link>
      </div>
    );
  }

  const { data: questionsData } = await supabase
    .from("questions")
    .select(
      "id, position, question_type, difficulty_tier, style_tag, stimulus_text, stimulus_meta, prompt_data, answer_data, verification_status, verification_notes"
    )
    .eq("set_id", setRow.id)
    .order("position", { ascending: true });

  const questions: ViewerQuestionItem[] = Array.isArray(questionsData)
    ? (questionsData as ViewerQuestionItem[])
    : [];

  const meta: ViewerQuestionSetMeta = {
    id: setRow.id,
    title: setRow.title,
    institute_name:
      setRow.settings_json?.institute_name || profileRow?.institute_name || null,
    paper_subject: setRow.paper_subject,
    chapter_topic: setRow.chapter_topic,
    duration_minutes: setRow.duration_minutes,
    total_marks: setRow.total_marks,
    allow_tables:
      typeof setRow.settings_json?.allow_tables === "boolean"
        ? setRow.settings_json.allow_tables
        : null,
    chapter_plan: Array.isArray(setRow.settings_json?.chapter_plan)
      ? setRow.settings_json.chapter_plan
      : null,
  };

  const buildTag =
    (
      process.env.VERCEL_GIT_COMMIT_SHA ??
      process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ??
      ""
    )
      .trim()
      .slice(0, 7) || "local";

  return (
    <QuestionSetViewer
      questionSet={meta}
      initialQuestions={questions}
      buildTag={buildTag}
    />
  );
}

function ViewerSkeleton() {
  return (
    <div className="space-y-6 animate-pulse">
      <div className="h-40 rounded-2xl border border-slate-200 bg-white" />
      <div className="h-56 rounded-2xl border border-slate-200 bg-white" />
      <div className="h-56 rounded-2xl border border-slate-200 bg-white" />
    </div>
  );
}

export default function QuestionSetPage({
  params,
}: PageProps<"/dashboard/sets/[id]">) {
  return (
    <main className="flex-1 bg-slate-50 px-4 py-8 sm:px-6 lg:px-8 print:bg-white print:p-0">
      <div className="mx-auto w-full max-w-4xl space-y-6 print:max-w-none print:space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>ড্যাশবোর্ডে ফিরে যান</span>
          </Link>

          <Link
            href="/dashboard/new"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>নতুন প্রশ্নপত্র তৈরি</span>
          </Link>
        </div>

        <Suspense fallback={<ViewerSkeleton />}>
          <QuestionSetContent params={params} />
        </Suspense>
      </div>
    </main>
  );
}
