import Link from "next/link";
import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { BanglaBijoyConverter } from "@/components/bangla-bijoy-converter";

export const metadata: Metadata = {
  title: "বাংলা → Bijoy (SutonnyMJ) কনভার্টার | HSC প্রশ্ন বিল্ডার",
  description:
    "যেকোনো Unicode বাংলা লেখা বা Word (.docx) ফাইল ইংরেজি অক্ষত রেখে Bijoy SutonnyMJ-তে কনভার্ট করুন।",
};

export default function ConverterPage() {
  return (
    <main className="flex-1 bg-slate-50 px-4 py-8 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-5xl space-y-6">
        <div>
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition hover:text-slate-900"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>ড্যাশবোর্ডে ফিরে যান</span>
          </Link>
        </div>

        <BanglaBijoyConverter />
      </div>
    </main>
  );
}
