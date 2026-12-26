"use client";

import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  CreditCard,
  Loader2,
  Send,
  XCircle,
} from "lucide-react";
import {
  CREDIT_REASON_LABELS_BN,
  MANUAL_PAYMENT_PROVIDERS,
  PAYMENT_PROVIDER_LABELS_BN,
  PAYMENT_STATUS_LABELS_BN,
  type AppSettingsMap,
  type CreditLedgerRecord,
  type ManualPaymentProvider,
  type PaymentRequestRecord,
  type PricingPlanRecord,
} from "@/lib/types/billing";

interface BillingClientProps {
  plans: PricingPlanRecord[];
  settings: AppSettingsMap;
  initialRequests: PaymentRequestRecord[];
  ledger: CreditLedgerRecord[];
  defaultPlanSlug?: string;
}

function formatDateTimeBn(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("bn-BD", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function BillingClient({
  plans,
  settings,
  initialRequests,
  ledger,
  defaultPlanSlug,
}: BillingClientProps) {
  const paidPlans = plans.filter(
    (p) => p.billing_type !== "free" && p.price_bdt > 0 && p.credits > 0
  );
  const initialPlan =
    paidPlans.find((p) => p.slug === defaultPlanSlug) ??
    paidPlans.find((p) => p.is_popular) ??
    paidPlans[0];

  const [selectedSlug, setSelectedSlug] = useState<string>(
    initialPlan?.slug ?? ""
  );
  const [provider, setProvider] =
    useState<ManualPaymentProvider>("manual_bkash");
  const [senderNumber, setSenderNumber] = useState("");
  const [trxId, setTrxId] = useState("");
  const [claimedAmount, setClaimedAmount] = useState<string>(
    initialPlan ? String(initialPlan.price_bdt) : ""
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [requests, setRequests] =
    useState<PaymentRequestRecord[]>(initialRequests);

  const activePlan = paidPlans.find((p) => p.slug === selectedSlug) ?? null;

  function handleSelectPlan(slug: string) {
    setSelectedSlug(slug);
    const p = paidPlans.find((item) => item.slug === slug);
    if (p) {
      setClaimedAmount(String(p.price_bdt));
    }
  }

  async function handleCopyNumber(key: string, value: string) {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!activePlan) {
      setErrorMsg("অনুগ্রহ করে একটি প্যাকেজ নির্বাচন করুন।");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/billing/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan_slug: activePlan.slug,
          provider,
          sender_number: senderNumber.trim(),
          trx_id: trxId.trim(),
          claimed_amount_bdt: Number(claimedAmount || activePlan.price_bdt),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        request?: PaymentRequestRecord;
        error?: string;
      };

      if (!res.ok || !json.request) {
        setErrorMsg(json.error ?? "পেমেন্ট রিকোয়েস্ট পাঠানো যায়নি।");
        return;
      }

      setRequests((prev) => [json.request!, ...prev]);
      setSenderNumber("");
      setTrxId("");
      setSuccessMsg(
        "আপনার পেমেন্ট রিকোয়েস্ট সফলভাবে জমা হয়েছে! অ্যাডমিন যাচাই করে অনুমোদন করলেই ক্রেডিট যুক্ত হয়ে যাবে।"
      );
    } catch {
      setErrorMsg("নেটওয়ার্ক সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।");
    } finally {
      setIsSubmitting(false);
    }
  }

  const paymentNumbers = [
    {
      key: "manual_bkash",
      label: "bKash (বিকাশ)",
      number: settings.bkash_number,
    },
    {
      key: "manual_nagad",
      label: "Nagad (নগদ)",
      number: settings.nagad_number,
    },
    {
      key: "manual_rocket",
      label: "Rocket (রকেট)",
      number: settings.rocket_number,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Top-up / Purchase Form */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-6">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-4">
          <CreditCard className="h-5 w-5 text-emerald-700" aria-hidden="true" />
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              ক্রেডিট / প্যাকেজ কিনুন
            </h2>
            <p className="text-xs text-slate-500">
              প্যাকেজ নির্বাচন করে Send Money করুন এবং নিচে TrxID সাবমিট করুন।
            </p>
          </div>
        </div>

        {/* Payment Numbers Box */}
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3">
          <p className="text-xs font-bold text-emerald-950">
            পেমেন্ট নম্বরসমূহ (Send Money):
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {paymentNumbers.map((item) => (
              <div
                key={item.key}
                className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white px-3.5 py-2.5"
              >
                <div>
                  <p className="text-[11px] font-semibold text-slate-500">
                    {item.label}
                  </p>
                  <p className="font-mono text-sm font-bold text-slate-900">
                    {item.number || "সেট করা হয়নি"}
                  </p>
                </div>
                {item.number && (
                  <button
                    type="button"
                    onClick={() => handleCopyNumber(item.key, item.number)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    {copiedKey === item.key ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-700" />
                        <span>কপি</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>কপি</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            ))}
          </div>
          {settings.payment_instructions_bn && (
            <p className="text-xs leading-relaxed text-emerald-900">
              {settings.payment_instructions_bn}
            </p>
          )}
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs sm:text-sm text-red-800"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs sm:text-sm text-emerald-900"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Package Selection Cards */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">
              ১. প্যাকেজ নির্বাচন করুন
            </label>
            <div className="grid gap-3 sm:grid-cols-3">
              {paidPlans.map((plan) => {
                const selected = plan.slug === selectedSlug;
                return (
                  <button
                    key={plan.id}
                    type="button"
                    onClick={() => handleSelectPlan(plan.slug)}
                    className={
                      selected
                        ? "rounded-xl border-2 border-emerald-700 bg-emerald-50/70 p-3.5 text-left transition"
                        : "rounded-xl border border-slate-200 bg-white p-3.5 text-left transition hover:bg-slate-50"
                    }
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-slate-900">
                        {plan.name_bn}
                      </span>
                      <span className="text-sm font-extrabold text-emerald-800">
                        ৳{plan.price_bdt}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-semibold text-slate-600">
                      {plan.credits} ক্রেডিট
                      {plan.validity_days ? ` • ${plan.validity_days} দিন` : ""}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label
                htmlFor="billing-provider"
                className="block text-xs font-semibold text-slate-700"
              >
                ২. পেমেন্ট মাধ্যম
              </label>
              <select
                id="billing-provider"
                value={provider}
                onChange={(e) =>
                  setProvider(e.target.value as ManualPaymentProvider)
                }
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
              >
                {MANUAL_PAYMENT_PROVIDERS.map((p) => (
                  <option key={p} value={p}>
                    {PAYMENT_PROVIDER_LABELS_BN[p]}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="billing-sender"
                className="block text-xs font-semibold text-slate-700"
              >
                ৩. সেন্ডার মোবাইল নম্বর
              </label>
              <input
                id="billing-sender"
                type="tel"
                required
                value={senderNumber}
                onChange={(e) => setSenderNumber(e.target.value)}
                placeholder="017XXXXXXXX"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="billing-trx"
                className="block text-xs font-semibold text-slate-700"
              >
                ৪. TrxID (ট্রানজেকশন আইডি)
              </label>
              <input
                id="billing-trx"
                type="text"
                required
                value={trxId}
                onChange={(e) => setTrxId(e.target.value)}
                placeholder="যেমন: BKH82A9X12"
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm uppercase text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="billing-amount"
                className="block text-xs font-semibold text-slate-700"
              >
                ৫. পাঠানো টাকা (৳)
              </label>
              <input
                id="billing-amount"
                type="number"
                required
                min={1}
                value={claimedAmount}
                onChange={(e) => setClaimedAmount(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <p className="text-xs text-slate-500">
              {activePlan
                ? `নির্বাচিত: ${activePlan.name_bn} — নির্ধারিত মূল্য ৳${activePlan.price_bdt} (${activePlan.credits} ক্রেডিট)`
                : "একটি প্যাকেজ নির্বাচন করুন"}
            </p>
            <button
              type="submit"
              disabled={isSubmitting || !activePlan}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>সাবমিট হচ্ছে...</span>
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  <span>পেমেন্ট রিকোয়েস্ট জমা দিন</span>
                </>
              )}
            </button>
          </div>
        </form>
      </section>

      {/* User's Payment Requests Status Table */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <h2 className="text-lg font-bold text-slate-900">
          আপনার পেমেন্ট রিকোয়েস্টসমূহ
        </h2>

        {requests.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
            এখনো কোনো পেমেন্ট রিকোয়েস্ট জমা দেওয়া হয়নি।
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2 pr-3">তারিখ</th>
                  <th className="py-2 pr-3">প্যাকেজ</th>
                  <th className="py-2 pr-3">মাধ্যম ও TrxID</th>
                  <th className="py-2 pr-3">টাকা / ক্রেডিট</th>
                  <th className="py-2 pr-3">স্ট্যাটাস</th>
                  <th className="py-2">অ্যাডমিন নোট</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requests.map((req) => (
                  <tr key={req.id}>
                    <td className="py-3 pr-3 whitespace-nowrap text-xs text-slate-500">
                      {formatDateTimeBn(req.created_at)}
                    </td>
                    <td className="py-3 pr-3 font-semibold text-slate-900">
                      {req.plan_slug}
                    </td>
                    <td className="py-3 pr-3">
                      <div className="font-medium text-slate-800">
                        {PAYMENT_PROVIDER_LABELS_BN[req.provider] ?? req.provider}
                      </div>
                      <div className="font-mono text-xs text-slate-500">
                        {req.trx_id} ({req.sender_number})
                      </div>
                    </td>
                    <td className="py-3 pr-3 whitespace-nowrap">
                      <span className="font-semibold text-slate-900">
                        ৳{req.expected_amount_bdt}
                      </span>{" "}
                      <span className="text-xs text-emerald-700">
                        ({req.credits_to_grant} ক্রেডিট)
                      </span>
                    </td>
                    <td className="py-3 pr-3 whitespace-nowrap">
                      {req.status === "approved" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {PAYMENT_STATUS_LABELS_BN.approved}
                        </span>
                      ) : req.status === "rejected" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">
                          <XCircle className="h-3.5 w-3.5" />
                          {PAYMENT_STATUS_LABELS_BN.rejected}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                          <Clock className="h-3.5 w-3.5" />
                          {PAYMENT_STATUS_LABELS_BN.pending}
                        </span>
                      )}
                    </td>
                    <td className="py-3 text-xs text-slate-600">
                      {req.admin_note || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Credit Ledger History */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <Coins className="h-5 w-5 text-emerald-700" aria-hidden="true" />
          <h2 className="text-lg font-bold text-slate-900">
            ক্রেডিট লেজার ইতিহাস
          </h2>
        </div>

        {ledger.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm text-slate-500">
            এখনো কোনো ক্রেডিট লেনদেন রেকর্ড হয়নি।
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2 pr-3">তারিখ</th>
                  <th className="py-2 pr-3">কারণ</th>
                  <th className="py-2 pr-3">বিবরণ</th>
                  <th className="py-2 pr-3 text-right">পরিবর্তন</th>
                  <th className="py-2 text-right">ব্যালেন্স</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ledger.map((row) => (
                  <tr key={row.id}>
                    <td className="py-2.5 pr-3 whitespace-nowrap text-xs text-slate-500">
                      {formatDateTimeBn(row.created_at)}
                    </td>
                    <td className="py-2.5 pr-3 font-semibold text-slate-800">
                      {CREDIT_REASON_LABELS_BN[row.reason] ?? row.reason}
                    </td>
                    <td className="py-2.5 pr-3 text-xs text-slate-600">
                      {row.note || "—"}
                    </td>
                    <td
                      className={
                        row.delta >= 0
                          ? "py-2.5 pr-3 text-right font-bold text-emerald-700"
                          : "py-2.5 pr-3 text-right font-bold text-rose-700"
                      }
                    >
                      {row.delta >= 0 ? `+${row.delta}` : row.delta}
                    </td>
                    <td className="py-2.5 text-right font-semibold text-slate-900">
                      {row.balance_after}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
