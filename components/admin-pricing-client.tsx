"use client";

import { useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, Loader2, Save } from "lucide-react";
import {
  BILLING_TYPES,
  BILLING_TYPE_LABELS_BN,
  type AppSettingsMap,
  type BillingType,
  type PricingPlanRecord,
} from "@/lib/types/billing";

export function AdminPricingClient({
  initialPlans,
  initialSettings,
}: {
  initialPlans: PricingPlanRecord[];
  initialSettings: AppSettingsMap;
}) {
  const [plans, setPlans] = useState<PricingPlanRecord[]>(initialPlans);
  const [settings, setSettings] = useState<AppSettingsMap>(initialSettings);
  const [savingPlanId, setSavingPlanId] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    msg: string;
  } | null>(null);

  function updatePlanField<K extends keyof PricingPlanRecord>(
    id: string,
    key: K,
    value: PricingPlanRecord[K]
  ) {
    setPlans((prev) =>
      prev.map((p) => (p.id === id ? { ...p, [key]: value } : p))
    );
  }

  async function handleSavePlan(plan: PricingPlanRecord) {
    setSavingPlanId(plan.id);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/pricing", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: plan.id,
          name_bn: plan.name_bn,
          billing_type: plan.billing_type,
          price_bdt: Number(plan.price_bdt),
          credits: Number(plan.credits),
          validity_days:
            plan.validity_days === null || Number(plan.validity_days) <= 0
              ? null
              : Number(plan.validity_days),
          features_json: plan.features_json.filter((f) => f.trim().length > 0),
          is_popular: plan.is_popular,
          is_active: plan.is_active,
          sort_order: plan.sort_order,
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setFeedback({
          type: "err",
          msg: json.error ?? "প্যাকেজ সংরক্ষণ করা যায়নি।",
        });
        return;
      }
      setFeedback({
        type: "ok",
        msg: `"${plan.name_bn}" প্যাকেজ সফলভাবে আপডেট হয়েছে।`,
      });
    } catch {
      setFeedback({ type: "err", msg: "নেটওয়ার্ক ত্রুটি হয়েছে।" });
    } finally {
      setSavingPlanId(null);
    }
  }

  async function handleSaveSettings(e: FormEvent) {
    e.preventDefault();
    setSavingSettings(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setFeedback({
          type: "err",
          msg: json.error ?? "সেটিংস সংরক্ষণ করা যায়নি।",
        });
        return;
      }
      setFeedback({
        type: "ok",
        msg: "পেমেন্ট নম্বর ও সিস্টেম সেটিংস সফলভাবে সংরক্ষণ হয়েছে।",
      });
    } catch {
      setFeedback({ type: "err", msg: "নেটওয়ার্ক ত্রুটি হয়েছে।" });
    } finally {
      setSavingSettings(false);
    }
  }

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role="status"
          className={
            feedback.type === "ok"
              ? "flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs sm:text-sm font-semibold text-emerald-900"
              : "flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs sm:text-sm font-semibold text-red-800"
          }
        >
          {feedback.type === "ok" ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
          ) : (
            <AlertCircle className="h-4 w-4 text-red-700" />
          )}
          <span>{feedback.msg}</span>
        </div>
      )}

      {/* App Settings Form */}
      <form
        onSubmit={handleSaveSettings}
        className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-5"
      >
        <h2 className="text-base font-bold text-slate-900">
          পেমেন্ট নম্বর, ক্রেডিট খরচ ও রক্ষণাবেক্ষণ সেটিংস
        </h2>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              bKash নম্বর
            </label>
            <input
              type="text"
              value={settings.bkash_number}
              onChange={(e) =>
                setSettings((s) => ({ ...s, bkash_number: e.target.value }))
              }
              placeholder="01XXXXXXXXX"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Nagad নম্বর
            </label>
            <input
              type="text"
              value={settings.nagad_number}
              onChange={(e) =>
                setSettings((s) => ({ ...s, nagad_number: e.target.value }))
              }
              placeholder="01XXXXXXXXX"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              Rocket নম্বর
            </label>
            <input
              type="text"
              value={settings.rocket_number}
              onChange={(e) =>
                setSettings((s) => ({ ...s, rocket_number: e.target.value }))
              }
              placeholder="01XXXXXXXXX"
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-mono text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700">
            পেমেন্ট নির্দেশনা (বাংলায়)
          </label>
          <textarea
            rows={2}
            value={settings.payment_instructions_bn}
            onChange={(e) =>
              setSettings((s) => ({
                ...s,
                payment_instructions_bn: e.target.value,
              }))
            }
            className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              স্ট্যান্ডার্ড ক্রেডিট খরচ
            </label>
            <input
              type="number"
              min={1}
              value={settings.standard_credit_cost}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  standard_credit_cost: Number(e.target.value),
                }))
              }
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              ডিপ ভেরিফাই ক্রেডিট খরচ
            </label>
            <input
              type="number"
              min={1}
              value={settings.deep_verify_credit_cost}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  deep_verify_credit_cost: Number(e.target.value),
                }))
              }
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">
              ফ্রি সাইনআপ ক্রেডিট
            </label>
            <input
              type="number"
              min={0}
              value={settings.free_signup_credits}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  free_signup_credits: Number(e.target.value),
                }))
              }
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-950">
            <input
              type="checkbox"
              checked={settings.maintenance_mode}
              onChange={(e) =>
                setSettings((s) => ({
                  ...s,
                  maintenance_mode: e.target.checked,
                }))
              }
              className="h-4 w-4 rounded border-amber-400 text-amber-700"
            />
            <span>রক্ষণাবেক্ষণ মোড (চালু থাকলে সাধারণ ইউজার জেনারেশন বন্ধ)</span>
          </label>

          <button
            type="submit"
            disabled={savingSettings}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
          >
            {savingSettings ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            <span>সেটিংস সংরক্ষণ করুন</span>
          </button>
        </div>
      </form>

      {/* Pricing Plans Cards */}
      <section className="space-y-4">
        <h2 className="text-base font-bold text-slate-900">
          প্রাইসিং প্যাকেজ এডিট করুন
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          {plans.map((plan) => (
            <div
              key={plan.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-slate-500">
                  {plan.slug}
                </span>
                <div className="flex items-center gap-3 text-xs font-semibold">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={plan.is_popular}
                      onChange={(e) =>
                        updatePlanField(plan.id, "is_popular", e.target.checked)
                      }
                    />
                    <span>জনপ্রিয়</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={plan.is_active}
                      onChange={(e) =>
                        updatePlanField(plan.id, "is_active", e.target.checked)
                      }
                    />
                    <span>সক্রিয়</span>
                  </label>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    প্যাকেজের নাম (বাংলা)
                  </label>
                  <input
                    type="text"
                    value={plan.name_bn}
                    onChange={(e) =>
                      updatePlanField(plan.id, "name_bn", e.target.value)
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    ধরন
                  </label>
                  <select
                    value={plan.billing_type}
                    onChange={(e) =>
                      updatePlanField(
                        plan.id,
                        "billing_type",
                        e.target.value as BillingType
                      )
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900"
                  >
                    {BILLING_TYPES.map((bt) => (
                      <option key={bt} value={bt}>
                        {BILLING_TYPE_LABELS_BN[bt]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    দাম (৳)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={plan.price_bdt}
                    onChange={(e) =>
                      updatePlanField(
                        plan.id,
                        "price_bdt",
                        Number(e.target.value)
                      )
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    ক্রেডিট
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={plan.credits}
                    onChange={(e) =>
                      updatePlanField(
                        plan.id,
                        "credits",
                        Number(e.target.value)
                      )
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">
                    মেয়াদ (দিন, খালি=সীমাহীন)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={plan.validity_days ?? ""}
                    onChange={(e) =>
                      updatePlanField(
                        plan.id,
                        "validity_days",
                        e.target.value === "" ? null : Number(e.target.value)
                      )
                    }
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600">
                  বৈশিষ্ট্য (প্রতি লাইনে একটি)
                </label>
                <textarea
                  rows={3}
                  value={plan.features_json.join("\n")}
                  onChange={(e) =>
                    updatePlanField(
                      plan.id,
                      "features_json",
                      e.target.value.split("\n")
                    )
                  }
                  className="mt-1 w-full rounded-xl border border-slate-300 p-2.5 text-xs text-slate-900"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingPlanId === plan.id}
                  onClick={() => handleSavePlan(plan)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {savingPlanId === plan.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  <span>প্যাকেজ সংরক্ষণ</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
