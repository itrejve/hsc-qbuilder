import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import {
  AdminPaymentsClient,
  type AdminPaymentRow,
} from "@/components/admin-payments-client";
import { requireAdmin } from "@/lib/auth/admin";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import type { PaymentRequestRecord } from "@/lib/types/billing";

export const metadata: Metadata = {
  title: "পেমেন্ট অনুমোদন | অ্যাডমিন প্যানেল",
};

async function AdminPaymentsContent() {
  await io();
  await requireAdmin();

  const admin = getSupabaseAdminClient();
  const [reqRes, usersRes, profilesRes] = await Promise.all([
    admin
      .from("payment_requests")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(100),
    admin.auth.admin.listUsers({ page: 1, perPage: 200 }),
    admin.from("profiles").select("id, institute_name"),
  ]);

  const emailMap = new Map<string, string>();
  for (const u of usersRes.data?.users ?? []) {
    if (u.email) emailMap.set(u.id, u.email);
  }
  const instMap = new Map<string, string>();
  for (const p of (profilesRes.data ?? []) as Array<{
    id: string;
    institute_name: string | null;
  }>) {
    if (p.institute_name) instMap.set(p.id, p.institute_name);
  }

  const rows: AdminPaymentRow[] = (
    (reqRes.data ?? []) as PaymentRequestRecord[]
  ).map((r) => ({
    ...r,
    user_email: emailMap.get(r.user_id) ?? null,
    institute_name: instMap.get(r.user_id) ?? null,
  }));

  return (
    <div className="space-y-6">
      <header className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">পেমেন্ট অনুমোদন</h1>
        <p className="mt-1 text-sm text-slate-600">
          bKash / Nagad / Rocket রিকোয়েস্ট যাচাই করে অ্যাটমিকভাবে ক্রেডিট যুক্ত
          করুন অথবা কারণসহ প্রত্যাখ্যান করুন।
        </p>
      </header>

      <AdminPaymentsClient initialPayments={rows} />
    </div>
  );
}

export default function AdminPaymentsPage() {
  return (
    <Suspense
      fallback={
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      }
    >
      <AdminPaymentsContent />
    </Suspense>
  );
}
