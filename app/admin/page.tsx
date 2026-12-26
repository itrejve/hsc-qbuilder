import { Suspense } from "react";
import { io } from "next/cache";
import Link from "next/link";
import type { Metadata } from "next";
import {
  AlertTriangle,
  Banknote,
  Clock,
  FileText,
  Sparkles,
  Users,
} from "lucide-react";
import { requireAdmin } from "@/lib/auth/admin";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { SUBJECT_GROUP_LABELS_BN, type SubjectGroup } from "@/lib/types/question";

export const metadata: Metadata = {
  title: "অ্যাডমিন ওভারভিউ | HSC প্রশ্ন বিল্ডার",
};

async function AdminOverviewContent() {
  await io();
  await requireAdmin();

  const admin = getSupabaseAdminClient();
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const todayIso = todayStart.toISOString();

  const [
    usersCountRes,
    setsCountRes,
    todaySetsRes,
    pendingPayRes,
    approvedPayRes,
    failedLogsRes,
    recentSetsRes,
  ] = await Promise.all([
    admin.from("profiles").select("id", { count: "exact", head: true }),
    admin.from("question_sets").select("id", { count: "exact", head: true }),
    admin
      .from("question_sets")
      .select("id", { count: "exact", head: true })
      .gte("created_at", todayIso),
    admin
      .from("payment_requests")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending"),
    admin
      .from("payment_requests")
      .select("expected_amount_bdt")
      .eq("status", "approved"),
    admin
      .from("generation_logs")
      .select("id", { count: "exact", head: true })
      .eq("status", "failed"),
    admin
      .from("question_sets")
      .select("subject_group")
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  const totalUsers = usersCountRes.count ?? 0;
  const totalSets = setsCountRes.count ?? 0;
  const todaySets = todaySetsRes.count ?? 0;
  const pendingPayments = pendingPayRes.count ?? 0;
  const failedGenerations = failedLogsRes.count ?? 0;
  const totalRevenueBdt = (
    (approvedPayRes.data ?? []) as Array<{ expected_amount_bdt?: number }>
  ).reduce((sum, r) => sum + (r.expected_amount_bdt ?? 0), 0);

  const subjectCounts = new Map<string, number>();
  for (const row of (recentSetsRes.data ?? []) as Array<{
    subject_group?: string | null;
  }>) {
    const key = row.subject_group || "other";
    subjectCounts.set(key, (subjectCounts.get(key) ?? 0) + 1);
  }
  const maxSubjectCount = Math.max(1, ...Array.from(subjectCounts.values()));

  const kpis = [
    {
      label: "মোট ইউজার",
      value: String(totalUsers),
      icon: Users,
      tone: "text-slate-900",
    },
    {
      label: "মোট প্রশ্নপত্র",
      value: String(totalSets),
      icon: FileText,
      tone: "text-slate-900",
    },
    {
      label: "আজকের জেনারেশন",
      value: String(todaySets),
      icon: Sparkles,
      tone: "text-emerald-700",
    },
    {
      label: "পেন্ডিং পেমেন্ট",
      value: String(pendingPayments),
      icon: Clock,
      tone: pendingPayments > 0 ? "text-amber-700" : "text-slate-900",
      href: "/admin/payments",
    },
    {
      label: "মোট অনুমোদিত আয়",
      value: `৳${totalRevenueBdt.toLocaleString("en-US")}`,
      icon: Banknote,
      tone: "text-emerald-700",
    },
    {
      label: "সাম্প্রতিক ব্যর্থতা / ৫ৣ০৩".replace("৫ৣ০৩", "৫০৩"),
      value: String(failedGenerations),
      icon: AlertTriangle,
      tone: failedGenerations > 0 ? "text-rose-700" : "text-slate-900",
      href: "/admin/logs",
    },
  ];

  return (
    <div className="space-y-6">
      <header className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">অ্যাডমিন ওভারভিউ</h1>
        <p className="mt-1 text-sm text-slate-600">
          প্ল্যাটফর্মের ইউজার, প্রশ্নপত্র জেনারেশন, পেন্ডিং পেমেন্ট ও আয়ের
          সারাংশ।
        </p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {kpis.map((card) => {
          const Icon = card.icon;
          const inner = (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-emerald-300">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-500">
                <span>{card.label}</span>
                <Icon className="h-4 w-4 text-emerald-700" aria-hidden="true" />
              </div>
              <p className={`mt-2 text-2xl font-extrabold ${card.tone}`}>
                {card.value}
              </p>
            </div>
          );
          return card.href ? (
            <Link key={card.label} href={card.href}>
              {inner}
            </Link>
          ) : (
            <div key={card.label}>{inner}</div>
          );
        })}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <h2 className="text-base font-bold text-slate-900">
          বিষয়ভিত্তিক প্রশ্নপত্র ব্রেকডাউন (সাম্প্রতিক ২০০টি)
        </h2>
        {subjectCounts.size === 0 ? (
          <p className="text-sm text-slate-500">এখনো কোনো প্রশ্নপত্র নেই।</p>
        ) : (
          <div className="space-y-3">
            {Array.from(subjectCounts.entries()).map(([group, count]) => {
              const label =
                group in SUBJECT_GROUP_LABELS_BN
                  ? SUBJECT_GROUP_LABELS_BN[group as SubjectGroup]
                  : group;
              const pct = Math.round((count / maxSubjectCount) * 100);
              return (
                <div key={group} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                    <span>{label}</span>
                    <span>{count}টি</span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-emerald-600"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}

export default function AdminOverviewPage() {
  return (
    <Suspense
      fallback={
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      }
    >
      <AdminOverviewContent />
    </Suspense>
  );
}
