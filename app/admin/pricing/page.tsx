import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { AdminPricingClient } from "@/components/admin-pricing-client";
import { requireAdmin } from "@/lib/auth/admin";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  FALLBACK_PRICING_PLANS,
  getAppSettings,
} from "@/lib/supabase/settings";
import type { PricingPlanRecord } from "@/lib/types/billing";

export const metadata: Metadata = {
  title: "প্রাইসিং ও সেটিংস | অ্যাডমিন প্যানেল",
};

async function AdminPricingContent() {
  await io();
  await requireAdmin();

  const admin = getSupabaseAdminClient();
  const [plansRes, settings] = await Promise.all([
    admin
      .from("pricing_plans")
      .select("*")
      .order("sort_order", { ascending: true }),
    getAppSettings(),
  ]);

  const plans: PricingPlanRecord[] =
    Array.isArray(plansRes.data) && plansRes.data.length > 0
      ? plansRes.data.map((row) => ({
          ...(row as PricingPlanRecord),
          features_json: Array.isArray(row.features_json)
            ? (row.features_json as string[])
            : [],
        }))
      : FALLBACK_PRICING_PLANS;

  return (
    <div className="space-y-6">
      <header className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">
          প্রাইসিং ও সিস্টেম সেটিংস
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          প্যাকেজের দাম, ক্রেডিট, bKash/Nagad/Rocket নম্বর, ক্রেডিট খরচ এবং
          রক্ষণাবেক্ষণ মোড সরাসরি পরিবর্তন করুন।
        </p>
      </header>

      <AdminPricingClient initialPlans={plans} initialSettings={settings} />
    </div>
  );
}

export default function AdminPricingPage() {
  return (
    <Suspense
      fallback={
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      }
    >
      <AdminPricingContent />
    </Suspense>
  );
}
