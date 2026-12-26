"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  Coins,
  Loader2,
  Search,
  ShieldCheck,
} from "lucide-react";

export interface AdminUserRow {
  id: string;
  email: string;
  institute_name: string | null;
  role: string;
  plan_slug: string;
  is_suspended: boolean;
  remaining_credits: number;
  question_sets_count: number;
}

export function AdminUsersClient({
  initialUsers,
  currentAdminId,
}: {
  initialUsers: AdminUserRow[];
  currentAdminId: string;
}) {
  const [users, setUsers] = useState<AdminUserRow[]>(initialUsers);
  const [query, setQuery] = useState("");
  const [deltaById, setDeltaById] = useState<Record<string, string>>({});
  const [reasonById, setReasonById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    msg: string;
  } | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        (u.institute_name ?? "").toLowerCase().includes(q) ||
        u.plan_slug.toLowerCase().includes(q)
    );
  }, [users, query]);

  async function handleAdjustCredits(user: AdminUserRow) {
    setFeedback(null);
    const delta = Number.parseInt(deltaById[user.id] ?? "", 10);
    const reason = (reasonById[user.id] ?? "").trim();

    if (!Number.isFinite(delta) || delta === 0) {
      setFeedback({ type: "err", msg: "সঠিক (+/-) ক্রেডিট সংখ্যা দিন।" });
      return;
    }
    if (reason.length < 3) {
      setFeedback({
        type: "err",
        msg: "ক্রেডিট সমন্বয়ের কারণ কমপক্ষে ৩ অক্ষরে লিখুন।",
      });
      return;
    }

    setBusyId(user.id);
    try {
      const res = await fetch(`/api/admin/users/${user.id}/credits`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ delta, reason }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        result?: { balance_after?: number };
      };
      if (!res.ok) {
        setFeedback({
          type: "err",
          msg: json.error ?? "ক্রেডিট সমন্বয় করা যায়নি।",
        });
        return;
      }

      const nextBalance =
        json.result?.balance_after ?? Math.max(0, user.remaining_credits + delta);
      setUsers((prev) =>
        prev.map((u) =>
          u.id === user.id ? { ...u, remaining_credits: nextBalance } : u
        )
      );
      setDeltaById((prev) => ({ ...prev, [user.id]: "" }));
      setReasonById((prev) => ({ ...prev, [user.id]: "" }));
      setFeedback({
        type: "ok",
        msg: `${user.email}-এর ক্রেডিট সফলভাবে সমন্বয় হয়েছে (নতুন ব্যালেন্স: ${nextBalance})।`,
      });
    } catch {
      setFeedback({ type: "err", msg: "নেটওয়ার্ক ত্রুটি হয়েছে।" });
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleSuspend(user: AdminUserRow) {
    if (user.id === currentAdminId) {
      setFeedback({
        type: "err",
        msg: "আপনি নিজের অ্যাডমিন অ্যাকাউন্ট সাসপেন্ড করতে পারবেন না।",
      });
      return;
    }

    const nextSuspended = !user.is_suspended;
    const ok = window.confirm(
      nextSuspended
        ? `${user.email}-কে সাসপেন্ড করতে চান?`
        : `${user.email}-এর অ্যাকাউন্ট পুনরায় চালু করতে চান?`
    );
    if (!ok) return;

    setBusyId(user.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/users/${user.id}/suspend`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_suspended: nextSuspended }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setFeedback({
          type: "err",
          msg: json.error ?? "স্ট্যাটাস পরিবর্তন করা যায়নি।",
        });
        return;
      }

      setUsers((prev) =>
        prev.map((u) =>
          u.id === user.id ? { ...u, is_suspended: nextSuspended } : u
        )
      );
      setFeedback({
        type: "ok",
        msg: nextSuspended
          ? `${user.email}-কে সাসপেন্ড করা হয়েছে।`
          : `${user.email}-এর অ্যাকাউন্ট চালু করা হয়েছে।`,
      });
    } catch {
      setFeedback({ type: "err", msg: "নেটওয়ার্ক ত্রুটি হয়েছে।" });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="ইমেইল, প্রতিষ্ঠান বা প্ল্যান খুঁজুন..."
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

      <div className="space-y-3">
        {filtered.map((user) => {
          const isSelf = user.id === currentAdminId;
          return (
            <div
              key={user.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-bold text-slate-900">
                      {user.email}
                    </p>
                    {user.role === "admin" && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                        <ShieldCheck className="h-3 w-3" />
                        Admin
                      </span>
                    )}
                    {user.is_suspended && (
                      <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-800">
                        সাসপেন্ডেড
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600">
                    প্রতিষ্ঠান: {user.institute_name || "—"} • প্ল্যান:{" "}
                    <strong>{user.plan_slug}</strong> • মোট প্রশ্নপত্র:{" "}
                    <strong>{user.question_sets_count}টি</strong>
                  </p>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <p className="text-[11px] text-slate-500">অবশিষ্ট ক্রেডিট</p>
                    <p className="text-lg font-extrabold text-emerald-700">
                      {user.remaining_credits}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isSelf || busyId === user.id}
                    onClick={() => handleToggleSuspend(user)}
                    className={
                      user.is_suspended
                        ? "inline-flex items-center gap-1 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40"
                        : "inline-flex items-center gap-1 rounded-xl border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-40"
                    }
                  >
                    <Ban className="h-3.5 w-3.5" />
                    <span>{user.is_suspended ? "চালু করুন" : "সাসপেন্ড"}</span>
                  </button>
                </div>
              </div>

              {/* +/- Credit Adjustment */}
              <div className="flex flex-col gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:items-center">
                <input
                  type="number"
                  value={deltaById[user.id] ?? ""}
                  onChange={(e) =>
                    setDeltaById((prev) => ({
                      ...prev,
                      [user.id]: e.target.value,
                    }))
                  }
                  placeholder="+/- ক্রেডিট (যেমন 20 বা -5)"
                  className="w-full sm:w-44 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
                <input
                  type="text"
                  value={reasonById[user.id] ?? ""}
                  onChange={(e) =>
                    setReasonById((prev) => ({
                      ...prev,
                      [user.id]: e.target.value,
                    }))
                  }
                  placeholder="কারণ লিখুন (বাধ্যতামূলক — লেজার ও অডিটে থাকবে)..."
                  className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-600 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={busyId === user.id}
                  onClick={() => handleAdjustCredits(user)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
                >
                  {busyId === user.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Coins className="h-3.5 w-3.5 text-emerald-400" />
                  )}
                  <span>সমন্বয় করুন</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
