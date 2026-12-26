"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Loader2,
  Search,
  XCircle,
} from "lucide-react";
import {
  PAYMENT_PROVIDER_LABELS_BN,
  PAYMENT_STATUS_LABELS_BN,
  type PaymentRequestRecord,
  type PaymentStatus,
} from "@/lib/types/billing";

export interface AdminPaymentRow extends PaymentRequestRecord {
  user_email?: string | null;
  institute_name?: string | null;
}

export function AdminPaymentsClient({
  initialPayments,
}: {
  initialPayments: AdminPaymentRow[];
}) {
  const [payments, setPayments] = useState<AdminPaymentRow[]>(initialPayments);
  const [statusFilter, setStatusFilter] = useState<"all" | PaymentStatus>(
    "pending"
  );
  const [searchTrx, setSearchTrx] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    msg: string;
  } | null>(null);

  const filtered = useMemo(() => {
    const q = searchTrx.trim().toLowerCase();
    return payments.filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.trx_id.toLowerCase().includes(q) ||
        p.sender_number.toLowerCase().includes(q) ||
        (p.user_email ?? "").toLowerCase().includes(q) ||
        p.plan_slug.toLowerCase().includes(q)
      );
    });
  }, [payments, statusFilter, searchTrx]);

  async function handleReview(
    row: AdminPaymentRow,
    action: "approve" | "reject"
  ) {
    setFeedback(null);
    const note = (notesById[row.id] ?? "").trim();

    if (action === "approve") {
      const ok = window.confirm(
        `${row.user_email ?? row.user_id.slice(0, 8)}-এর TrxID ${row.trx_id} (৳${row.expected_amount_bdt}) অনুমোদন করে +${row.credits_to_grant} ক্রেডিট যোগ করতে চান?`
      );
      if (!ok) return;
    } else if (note.length < 2) {
      setFeedback({
        type: "err",
        msg: "প্রত্যাখ্যান করার আগে নোট ঘরে কারণ লিখুন।",
      });
      return;
    }

    setBusyId(row.id);
    try {
      const res = await fetch(`/api/admin/payments/${row.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, admin_note: note }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setFeedback({
          type: "err",
          msg: json.error ?? "অ্যাকশন সম্পন্ন করা যায়নি।",
        });
        return;
      }

      setPayments((prev) =>
        prev.map((item) =>
          item.id === row.id
            ? {
                ...item,
                status: action === "approve" ? "approved" : "rejected",
                admin_note: note || item.admin_note,
              }
            : item
        )
      );
      setFeedback({
        type: "ok",
        msg:
          action === "approve"
            ? `পেমেন্ট অনুমোদিত হয়েছে (+${row.credits_to_grant} ক্রেডিট যুক্ত)।`
            : "পেমেন্ট রিকোয়েস্ট প্রত্যাখ্যান করা হয়েছে।",
      });
    } catch {
      setFeedback({ type: "err", msg: "নেটওয়ার্ক ত্রুটি হয়েছে।" });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
          {(["pending", "approved", "rejected", "all"] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={
                statusFilter === st
                  ? "rounded-lg bg-emerald-700 px-3 py-1.5 text-white"
                  : "rounded-lg px-3 py-1.5 text-slate-700 hover:bg-white"
              }
            >
              {st === "all" ? "সব" : PAYMENT_STATUS_LABELS_BN[st]}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchTrx}
            onChange={(e) => setSearchTrx(e.target.value)}
            placeholder="TrxID, নম্বর বা ইমেইল খুঁজুন..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs sm:text-sm text-slate-900 focus:border-emerald-600 focus:outline-none"
          />
        </div>
      </div>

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

      {/* Payments List */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        {filtered.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">
            কোনো পেমেন্ট রিকোয়েস্ট পাওয়া যায়নি।
          </p>
        ) : (
          <div className="space-y-4">
            {filtered.map((row) => (
              <div
                key={row.id}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 text-xs sm:text-sm">
                    <p className="font-bold text-slate-900">
                      {row.user_email ?? row.user_id.slice(0, 8)}{" "}
                      {row.institute_name ? `(${row.institute_name})` : ""}
                    </p>
                    <p className="text-xs text-slate-600">
                      প্যাকেজ: <strong>{row.plan_slug}</strong> • মাধ্যম:{" "}
                      <strong>
                        {PAYMENT_PROVIDER_LABELS_BN[row.provider] ?? row.provider}
                      </strong>{" "}
                      • সেন্ডার: <code className="font-mono">{row.sender_number}</code>
                    </p>
                    <p className="text-xs text-slate-700">
                      TrxID:{" "}
                      <code className="rounded bg-white px-1.5 py-0.5 font-mono font-bold text-slate-900 border border-slate-200">
                        {row.trx_id}
                      </code>{" "}
                      • নির্ধারিত: <strong>৳{row.expected_amount_bdt}</strong> •
                      দাবিকৃত: <strong>৳{row.claimed_amount_bdt}</strong> •
                      ক্রেডিট:{" "}
                      <strong className="text-emerald-700">
                        +{row.credits_to_grant}
                      </strong>
                    </p>
                  </div>

                  <span
                    className={
                      row.status === "approved"
                        ? "inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800"
                        : row.status === "rejected"
                          ? "inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800"
                          : "inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800"
                    }
                  >
                    {row.status === "approved" ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : row.status === "rejected" ? (
                      <XCircle className="h-3.5 w-3.5" />
                    ) : (
                      <Clock className="h-3.5 w-3.5" />
                    )}
                    {PAYMENT_STATUS_LABELS_BN[row.status]}
                  </span>
                </div>

                {row.status === "pending" ? (
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={notesById[row.id] ?? ""}
                      onChange={(e) =>
                        setNotesById((prev) => ({
                          ...prev,
                          [row.id]: e.target.value,
                        }))
                      }
                      placeholder="অ্যাডমিন নোট (প্রত্যাখ্যানের ক্ষেত্রে কারণ আবশ্যক)..."
                      className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyId === row.id}
                        onClick={() => handleReview(row, "approve")}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                      >
                        {busyId === row.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        <span>অনুমোদন করুন</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyId === row.id}
                        onClick={() => handleReview(row, "reject")}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-60"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        <span>প্রত্যাখ্যান করুন</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  row.admin_note && (
                    <p className="text-xs text-slate-600">
                      অ্যাডমিন নোট: {row.admin_note}
                    </p>
                  )
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
