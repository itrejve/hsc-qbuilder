import { Suspense } from "react";
import { io } from "next/cache";
import type { Metadata } from "next";
import { Activity, CheckCircle2, Shield, XCircle } from "lucide-react";
import { requireAdmin } from "@/lib/auth/admin";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = {
  title: "লগ ও অডিট | অ্যাডমিন প্যানেল",
};

interface GenerationLogRow {
  id: string;
  subject_group: string | null;
  paper_subject: string | null;
  format_type: string | null;
  model_used: string | null;
  status: "success" | "failed";
  http_status: number | null;
  latency_ms: number | null;
  credits_charged: number;
  error_summary: string | null;
  created_at: string;
}

interface AuditLogRow {
  id: string;
  admin_id: string;
  action: string;
  target_user_id: string | null;
  metadata_json: Record<string, unknown>;
  created_at: string;
}

function formatDateTimeBn(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("bn-BD", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

async function AdminLogsContent() {
  await io();
  await requireAdmin();

  const admin = getSupabaseAdminClient();
  const [genRes, auditRes] = await Promise.all([
    admin
      .from("generation_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(40),
    admin
      .from("admin_audit_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(40),
  ]);

  const genLogs = (genRes.data ?? []) as GenerationLogRow[];
  const auditLogs = (auditRes.data ?? []) as AuditLogRow[];

  return (
    <div className="space-y-6">
      <header className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">লগ ও অডিট</h1>
        <p className="mt-1 text-sm text-slate-600">
          সাম্প্রতিক AI জেনারেশন স্ট্যাটাস ও অ্যাডমিন অ্যাকশন অডিট লগ (কোনো
          API কী বা secret সংরক্ষিত হয় না)।
        </p>
      </header>

      {/* Generation Logs */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <Activity className="h-5 w-5 text-emerald-700" aria-hidden="true" />
          <h2 className="text-base font-bold text-slate-900">
            সাম্প্রতিক প্রশ্নপত্র জেনারেশন লগ
          </h2>
        </div>

        {genLogs.length === 0 ? (
          <p className="text-sm text-slate-500">
            এখনো কোনো জেনারেশন লগ রেকর্ড হয়নি।
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3">সময়</th>
                  <th className="py-2 pr-3">বিষয় / ফরম্যাট</th>
                  <th className="py-2 pr-3">মডেল</th>
                  <th className="py-2 pr-3">সময়কাল</th>
                  <th className="py-2 pr-3">স্ট্যাটাস</th>
                  <th className="py-2">বিবরণ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {genLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-3 whitespace-nowrap text-slate-500">
                      {formatDateTimeBn(log.created_at)}
                    </td>
                    <td className="py-2.5 pr-3 font-medium text-slate-900">
                      {log.paper_subject || log.subject_group || "—"}{" "}
                      {log.format_type ? `(${log.format_type})` : ""}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-slate-700">
                      {log.model_used || "—"}
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap text-slate-700">
                      {log.latency_ms != null ? `${log.latency_ms} ms` : "—"}
                    </td>
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      {log.status === "success" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" />
                          সফল ({log.http_status ?? 200})
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-800">
                          <XCircle className="h-3 w-3" />
                          ব্যর্থ ({log.http_status ?? 500})
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 text-slate-600 max-w-xs truncate">
                      {log.error_summary ||
                        (log.credits_charged > 0
                          ? `${log.credits_charged} ক্রেডিট`
                          : "—")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Admin Audit Logs */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2">
          <Shield className="h-5 w-5 text-slate-800" aria-hidden="true" />
          <h2 className="text-base font-bold text-slate-900">
            অ্যাডমিন অডিট লগ
          </h2>
        </div>

        {auditLogs.length === 0 ? (
          <p className="text-sm text-slate-500">এখনো কোনো অডিট লগ নেই।</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3">সময়</th>
                  <th className="py-2 pr-3">অ্যাকশন</th>
                  <th className="py-2 pr-3">টার্গেট ইউজার</th>
                  <th className="py-2">মেটাডেটা</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-3 whitespace-nowrap text-slate-500">
                      {formatDateTimeBn(log.created_at)}
                    </td>
                    <td className="py-2.5 pr-3 font-mono font-semibold text-slate-900">
                      {log.action}
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-slate-600">
                      {log.target_user_id ? log.target_user_id.slice(0, 8) : "—"}
                    </td>
                    <td className="py-2.5 font-mono text-[11px] text-slate-600 break-all">
                      {JSON.stringify(log.metadata_json ?? {})}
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

export default function AdminLogsPage() {
  return (
    <Suspense
      fallback={
        <div className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      }
    >
      <AdminLogsContent />
    </Suspense>
  );
}
