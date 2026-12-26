import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import {
  AdminUsersClient,
  type AdminUserRow,
} from "@/components/admin-users-client";
import { requireAdmin } from "@/lib/auth/admin";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { computeRemainingCredits } from "@/lib/supabase/credits";
import type { ProfileRecord } from "@/lib/types/question";

export const metadata: Metadata = {
  title: "ইউজার ম্যানেজমেন্ট | অ্যাডমিন প্যানেল",
};

async function AdminUsersContent() {
  await io();
  const { user: currentAdmin } = await requireAdmin();

  const admin = getSupabaseAdminClient();
  const [usersRes, profilesRes, setsRes] = await Promise.all([
    admin.auth.admin.listUsers({ page: 1, perPage: 200 }),
    admin
      .from("profiles")
      .select(
        "id, institute_name, plan, plan_slug, role, is_suspended, monthly_credits_limit, monthly_credits_used, bonus_credits"
      ),
    admin.from("question_sets").select("user_id"),
  ]);

  const setCountMap = new Map<string, number>();
  for (const s of (setsRes.data ?? []) as Array<{ user_id?: string }>) {
    if (s.user_id) {
      setCountMap.set(s.user_id, (setCountMap.get(s.user_id) ?? 0) + 1);
    }
  }

  const profileMap = new Map<string, ProfileRecord>();
  for (const p of (profilesRes.data ?? []) as ProfileRecord[]) {
    profileMap.set(p.id, p);
  }

  const rows: AdminUserRow[] = (usersRes.data?.users ?? []).map((u) => {
    const prof = profileMap.get(u.id) ?? null;
    return {
      id: u.id,
      email: u.email ?? u.id.slice(0, 8),
      institute_name: prof?.institute_name ?? null,
      role: prof?.role ?? "user",
      plan_slug: prof?.plan_slug ?? prof?.plan ?? "free",
      is_suspended: Boolean(prof?.is_suspended),
      remaining_credits: computeRemainingCredits(prof),
      question_sets_count: setCountMap.get(u.id) ?? 0,
    };
  });

  return (
    <div className="space-y-6">
      <header className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">
          ইউজার ম্যানেজমেন্ট
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          মোট {rows.length} জন ইউজার — ক্রেডিট সমন্বয় ও অ্যাকাউন্ট স্ট্যাটাস
          পরিচালনা করুন।
        </p>
      </header>

      <AdminUsersClient
        initialUsers={rows}
        currentAdminId={currentAdmin.id}
      />
    </div>
  );
}

export default function AdminUsersPage() {
  return (
    <Suspense
      fallback={
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      }
    >
      <AdminUsersContent />
    </Suspense>
  );
}
