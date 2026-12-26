import { Suspense } from "react";
import { io } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import {
  BookOpen,
  Building2,
  Coins,
  CreditCard,
  Crown,
  FileText,
  Languages,
  Plus,
  ShieldCheck,
} from "lucide-react";
import { getUserProfileAdmin } from "@/lib/supabase/credits";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  DIFFICULTY_TIER_LABELS_BN,
  SUBJECT_GROUP_LABELS_BN,
  type DifficultyTier,
  type QuestionSetRecord,
  type SubjectGroup,
} from "@/lib/types/question";
import { LogoutButton } from "./logout-button";
import { ProfileNameForm } from "./profile-name-form";

export const metadata: Metadata = {
  title: "ড্যাশবোর্ড | HSC প্রশ্ন বিল্ডার",
  description: "আপনার প্রশ্নপত্র, ক্রেডিট ও প্রতিষ্ঠানের তথ্য পরিচালনা করুন।",
};

function formatPlanLabelBn(plan?: string | null): string {
  const normalized = (plan ?? "free").toLowerCase();
  if (normalized === "pro") return "প্রো প্ল্যান";
  if (normalized === "coaching" || normalized === "team") {
    return "কোচিং প্ল্যান";
  }
  if (normalized === "free") return "ফ্রি প্ল্যান";
  return plan ?? "ফ্রি প্ল্যান";
}

function formatSubjectGroupBn(value?: string | null): string {
  if (!value) return "সাধারণ";
  if (value in SUBJECT_GROUP_LABELS_BN) {
    return SUBJECT_GROUP_LABELS_BN[value as SubjectGroup];
  }
  return value;
}

function formatDifficultyBn(value?: string | null): string | null {
  if (!value) return null;
  if (value in DIFFICULTY_TIER_LABELS_BN) {
    return DIFFICULTY_TIER_LABELS_BN[value as DifficultyTier];
  }
  return value;
}

function formatDateBn(isoDate?: string | null): string {
  if (!isoDate) return "";
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("bn-BD", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
}

async function DashboardContent() {
  await io();
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [profileData, { data: questionSetsData, error: setsError }] =
    await Promise.all([
      getUserProfileAdmin(user.id),
      supabase
        .from("question_sets")
        .select("*")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

  const isAdmin = profileData?.role === "admin" && !profileData?.is_suspended;

  const monthlyLimit = profileData?.monthly_credits_limit ?? 0;
  const monthlyUsed = profileData?.monthly_credits_used ?? 0;
  const bonusCredits = profileData?.bonus_credits ?? 0;
  const remainingCredits = monthlyLimit - monthlyUsed + bonusCredits;

  const instituteName =
    profileData?.institute_name ??
    (typeof user.user_metadata?.institute_name === "string"
      ? user.user_metadata.institute_name
      : null);

  const questionSets: QuestionSetRecord[] = Array.isArray(questionSetsData)
    ? (questionSetsData as QuestionSetRecord[])
    : [];

  return (
    <div className="mx-auto w-full max-w-5xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      <header className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
            <span>HSC প্রশ্ন বিল্ডার ড্যাশবোর্ড</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            {instituteName ? instituteName : "স্বাগতম, শিক্ষক"}
          </h1>
          <p className="text-sm text-slate-500">{user.email}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isAdmin && (
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
            >
              <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <span>অ্যাডমিন প্যানেল</span>
            </Link>
          )}
          <Link
            href="/pricing"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <span>প্রাইসিং</span>
          </Link>
          <Link
            href="/dashboard/billing"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <CreditCard className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>বিলিং ও ক্রেডিট</span>
          </Link>
          <Link
            href="/dashboard/converter"
            className="inline-flex items-center gap-2 rounded-xl border border-emerald-700 bg-white px-4 py-2 text-sm font-semibold text-emerald-800 transition hover:bg-emerald-50"
          >
            <Languages className="h-4 w-4" aria-hidden="true" />
            <span>Bijoy কনভার্টার</span>
          </Link>
          <Link
            href="/dashboard/new"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-800"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>+ নতুন প্রশ্নপত্র তৈরি</span>
          </Link>
          <LogoutButton />
        </div>
      </header>

      <section
        aria-label="অ্যাকাউন্টের সারসংক্ষেপ"
        className="grid gap-4 sm:grid-cols-3"
      >
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Building2 className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>প্রতিষ্ঠান</span>
          </div>
          <p className="mt-2 truncate text-lg font-bold text-slate-900">
            {instituteName || "যোগ করা হয়নি"}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            প্রশ্নপত্রের শিরোনামে ব্যবহৃত হবে
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Crown className="h-4 w-4 text-amber-600" aria-hidden="true" />
            <span>বর্তমান প্ল্যান</span>
          </div>
          <p className="mt-2 text-lg font-bold text-slate-900">
            {formatPlanLabelBn(profileData?.plan)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            মাসিক সীমা: {monthlyLimit} ক্রেডিট
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Coins className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>অবশিষ্ট ক্রেডিট</span>
          </div>
          <p className="mt-2 text-2xl font-bold text-emerald-700">
            {remainingCredits}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            ব্যবহৃত: {monthlyUsed} • বোনাস: {bonusCredits}
          </p>
        </div>
      </section>

      <section
        aria-label="প্রতিষ্ঠানের তথ্য"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <ProfileNameForm initialInstituteName={instituteName} />
      </section>

      <section
        aria-label="সংরক্ষিত প্রশ্নপত্র"
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-emerald-700" aria-hidden="true" />
            <h2 className="text-lg font-bold text-slate-900">
              সংরক্ষিত প্রশ্নপত্র
            </h2>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">
            মোট {questionSets.length}টি
          </span>
        </div>

        {setsError ? (
          <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            প্রশ্নপত্রের তালিকা লোড করতে সমস্যা হয়েছে। অনুগ্রহ করে পেজটি রিলোড করুন।
          </div>
        ) : questionSets.length === 0 ? (
          <div className="mt-6 flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 px-6 py-12 text-center">
            <FileText
              className="h-10 w-10 text-slate-400"
              aria-hidden="true"
            />
            <h3 className="mt-3 text-base font-semibold text-slate-900">
              এখনো কোনো প্রশ্নপত্র সংরক্ষিত নেই
            </h3>
            <p className="mt-1 max-w-md text-sm text-slate-600">
              বাংলা, ইংরেজি, ICT (C ও Python) বা বিজ্ঞান বিষয়ে আপনার প্রথম
              প্রশ্নপত্র তৈরি করতে নিচের বাটনে ক্লিক করুন।
            </p>
            <Link
              href="/dashboard/new"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-800"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>+ নতুন প্রশ্নপত্র তৈরি</span>
            </Link>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-slate-100">
            {questionSets.map((set) => {
              const record = set as QuestionSetRecord & {
                paper_subject?: string | null;
                chapter_topic?: string | null;
              };
              const title =
                record.title ||
                record.paper_subject ||
                record.subject ||
                record.chapter_topic ||
                record.chapter ||
                "শিরোনামহীন প্রশ্নপত্র";
              const chapterText = record.chapter_topic || record.chapter;
              const difficultyLabel = formatDifficultyBn(record.difficulty_tier);
              const dateLabel = formatDateBn(record.created_at);

              return (
                <li key={record.id}>
                  <Link
                    href={`/dashboard/sets/${record.id}`}
                    className="flex flex-col gap-2 rounded-xl px-2 py-4 transition hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <p className="font-semibold text-slate-900 hover:text-emerald-800">
                        {title}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-medium text-emerald-800">
                          {formatSubjectGroupBn(record.subject_group)}
                        </span>
                        {record.paper_subject && (
                          <span>{record.paper_subject}</span>
                        )}
                        {chapterText && <span>অধ্যায়: {chapterText}</span>}
                        {difficultyLabel && (
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                            {difficultyLabel}
                          </span>
                        )}
                      </div>
                    </div>
                    {dateLabel && (
                      <span className="text-xs text-slate-400">{dateLabel}</span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8 animate-pulse">
      <div className="h-28 rounded-2xl bg-white border border-slate-200" />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="h-28 rounded-2xl bg-white border border-slate-200" />
        <div className="h-28 rounded-2xl bg-white border border-slate-200" />
        <div className="h-28 rounded-2xl bg-white border border-slate-200" />
      </div>
      <div className="h-48 rounded-2xl bg-white border border-slate-200" />
    </div>
  );
}

export default function DashboardPage() {
  return (
    <main className="flex-1 bg-slate-50">
      <Suspense fallback={<DashboardSkeleton />}>
        <DashboardContent />
      </Suspense>
    </main>
  );
}
