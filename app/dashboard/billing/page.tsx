import { Suspense } from "react";
import { io } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { ArrowLeft, Coins, Crown } from "lucide-react";
import { BillingClient } from "@/components/billing-client";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  computeRemainingCredits,
  getUserProfileAdmin,
} from "@/lib/supabase/credits";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  getActivePricingPlans,
  getAppSettings,
} from "@/lib/supabase/settings";
import type {
  CreditLedgerRecord,
  PaymentRequestRecord,
} from "@/lib/types/billing";

export const metadata: Metadata = {
  title: "বিলিং ও ক্রেডিট | HSC প্রশ্ন বিল্ডার",
  description:
    "আপনার বর্তমান প্ল্যান, ক্রেডিট ইতিহাস ও bKash/Nagad/Rocket টপ-আপ পরিচালনা করুন।",
};

async function BillingContent({
  searchParamsPromise,
}: {
  searchParamsPromise: Promise<{ plan?: string }>;
}) {
  await io();
  const [supabase, sp] = await Promise.all([
    createServerSupabaseClient(),
    searchParamsPromise,
  ]);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?next=/dashboard/billing");
  }

  const admin = getSupabaseAdminClient();
  const [profile, plans, settings, reqRes, ledgerRes] = await Promise.all([
    getUserProfileAdmin(user.id),
    getActivePricingPlans(),
    getAppSettings(),
    admin
      .from("payment_requests")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(30),
    admin
      .from("credit_ledger")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(40),
  ]);

  const remainingCredits = computeRemainingCredits(profile);
  const activePlanSlug = profile?.plan_slug || profile?.plan || "free";
  const matchedPlan = plans.find((p) => p.slug === activePlanSlug);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition hover:text-slate-900"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>ড্যাশবোর্ডে ফিরে যান</span>
        </Link>

        <Link
          href="/pricing"
          className="text-xs sm:text-sm font-semibold text-emerald-700 hover:underline"
        >
          সব প্যাকেজ তুলনা দেখুন →
        </Link>
      </div>

      {/* Summary Cards */}
      <section className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Crown className="h-4 w-4 text-amber-600" aria-hidden="true" />
            <span>বর্তমান প্ল্যান</span>
          </div>
          <p className="mt-2 text-xl font-bold text-slate-900">
            {matchedPlan?.name_bn ?? activePlanSlug}
          </p>
          <p className="mt-1 text-xs text-slate-500">{user.email}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
            <Coins className="h-4 w-4 text-emerald-700" aria-hidden="true" />
            <span>অবশিষ্ট ক্রেডিট</span>
          </div>
          <p className="mt-2 text-3xl font-extrabold text-emerald-700">
            {remainingCredits}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            মাসিক সীমা: {profile?.monthly_credits_limit ?? 0} • ব্যবহৃত:{" "}
            {profile?.monthly_credits_used ?? 0} • বোনাস:{" "}
            {profile?.bonus_credits ?? 0}
          </p>
        </div>
      </section>

      <BillingClient
        plans={plans}
        settings={settings}
        initialRequests={(reqRes.data ?? []) as PaymentRequestRecord[]}
        ledger={(ledgerRes.data ?? []) as CreditLedgerRecord[]}
        defaultPlanSlug={sp.plan}
      />
    </div>
  );
}

function BillingSkeleton() {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 animate-pulse">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="h-28 rounded-2xl bg-white border border-slate-200" />
        <div className="h-28 rounded-2xl bg-white border border-slate-200" />
      </div>
      <div className="h-96 rounded-2xl bg-white border border-slate-200" />
    </div>
  );
}

export default function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string }>;
}) {
  return (
    <main className="flex-1 bg-slate-50">
      <Suspense fallback={<BillingSkeleton />}>
        <BillingContent searchParamsPromise={searchParams} />
      </Suspense>
    </main>
  );
}
