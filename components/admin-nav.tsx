"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  CreditCard,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  Users,
} from "lucide-react";

const ADMIN_LINKS = [
  { href: "/admin", label: "ওভারভিউ", icon: LayoutDashboard },
  { href: "/admin/payments", label: "পেমেন্ট অনুমোদন", icon: CreditCard },
  { href: "/admin/users", label: "ইউজার ম্যানেজমেন্ট", icon: Users },
  { href: "/admin/pricing", label: "প্রাইসিং ও সেটিংস", icon: Settings },
  { href: "/admin/logs", label: "লগ ও অডিট", icon: Activity },
] as const;

export function AdminNav() {
  const pathname = usePathname();

  return (
    <aside className="w-full lg:w-64 shrink-0 space-y-4">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-4">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <div className="rounded-xl bg-slate-900 p-2 text-emerald-400">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900">অ্যাডমিন প্যানেল</p>
            <p className="text-[11px] text-slate-500">HSC প্রশ্ন বিল্ডার</p>
          </div>
        </div>

        <nav className="flex flex-row flex-wrap gap-1.5 lg:flex-col">
          {ADMIN_LINKS.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/admin"
                ? pathname === "/admin"
                : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={
                  active
                    ? "inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-3 py-2 text-xs sm:text-sm font-semibold text-white"
                    : "inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-100"
                }
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 pt-3">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>শিক্ষক ড্যাশবোর্ডে ফিরুন</span>
          </Link>
        </div>
      </div>
    </aside>
  );
}
