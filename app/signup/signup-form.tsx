"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { z } from "zod";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CheckCircle2,
  Loader2,
  Lock,
  Mail,
} from "lucide-react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { formatAuthErrorBn } from "@/lib/supabase/auth-errors";

const signupSchema = z.object({
  email: z.string().trim().email("অনুগ্রহ করে একটি সঠিক ইমেইল ঠিকানা লিখুন।"),
  password: z
    .string()
    .min(6, "পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।")
    .max(72, "পাসওয়ার্ড সর্বোচ্চ ৭২ অক্ষরের হতে পারবে।"),
  instituteName: z
    .string()
    .trim()
    .max(120, "প্রতিষ্ঠানের নাম সর্বোচ্চ ১২০ অক্ষরের হতে পারবে।")
    .optional(),
});

export function SignupForm() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [instituteName, setInstituteName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [confirmationMessage, setConfirmationMessage] = useState<string | null>(
    null
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setConfirmationMessage(null);

    const parsed = signupSchema.safeParse({
      email,
      password,
      instituteName,
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "তথ্যগুলো সঠিকভাবে পূরণ করুন।");
      return;
    }

    setIsSubmitting(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const trimmedInstitute = parsed.data.instituteName?.trim() || "";

      const { data, error: signUpError } = await supabase.auth.signUp({
        email: parsed.data.email,
        password: parsed.data.password,
        options: {
          data: {
            institute_name: trimmedInstitute || null,
          },
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (signUpError) {
        setError(formatAuthErrorBn(signUpError.message));
        return;
      }

      if (
        data.user &&
        Array.isArray(data.user.identities) &&
        data.user.identities.length === 0
      ) {
        setError(
          "এই ইমেইল দিয়ে আগেই একটি অ্যাকাউন্ট খোলা আছে। অনুগ্রহ করে লগইন করুন।"
        );
        return;
      }

      // If email confirmation is disabled in Supabase, a session is returned immediately.
      if (data.session) {
        router.push("/dashboard");
        router.refresh();
        return;
      }

      // Otherwise email confirmation is required.
      setConfirmationMessage(
        "অ্যাকাউন্ট তৈরি হয়েছে! আপনার ইমেইলে একটি কনফার্মেশন লিংক পাঠানো হয়েছে। ইনবক্স বা স্প্যাম ফোল্ডার চেক করে লিংকটিতে ক্লিক করে অ্যাকাউন্ট সক্রিয় করুন।"
      );
      setPassword("");
    } catch (err) {
      const message = err instanceof Error ? err.message : null;
      setError(formatAuthErrorBn(message));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {confirmationMessage && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3.5 text-sm text-emerald-800"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <p className="font-semibold">ইমেইল কনফার্মেশন প্রয়োজন</p>
            <p className="leading-relaxed">{confirmationMessage}</p>
          </div>
        </div>
      )}

      <div>
        <label
          htmlFor="signup-email"
          className="block text-sm font-medium text-slate-700"
        >
          ইমেইল ঠিকানা
        </label>
        <div className="relative mt-1.5">
          <Mail
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="signup-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="teacher@college.edu.bd"
            className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="signup-password"
          className="block text-sm font-medium text-slate-700"
        >
          পাসওয়ার্ড
        </label>
        <div className="relative mt-1.5">
          <Lock
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="signup-password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="কমপক্ষে ৬ অক্ষরের পাসওয়ার্ড"
            className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="signup-institute"
          className="block text-sm font-medium text-slate-700"
        >
          প্রতিষ্ঠানের নাম{" "}
          <span className="font-normal text-slate-400">(ঐচ্ছিক)</span>
        </label>
        <div className="relative mt-1.5">
          <Building2
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="signup-institute"
            name="institute_name"
            type="text"
            autoComplete="organization"
            value={instituteName}
            onChange={(e) => setInstituteName(e.target.value)}
            placeholder="যেমন: ঢাকা কলেজ / অগ্রণী কোচিং সেন্টার"
            className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          />
        </div>
      </div>

      <button
        type="submit"
        disabled={isSubmitting}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isSubmitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>অ্যাকাউন্ট তৈরি হচ্ছে...</span>
          </>
        ) : (
          <>
            <span>অ্যাকাউন্ট খুলুন</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </>
        )}
      </button>

      <p className="text-center text-sm text-slate-600">
        আগে থেকেই অ্যাকাউন্ট আছে?{" "}
        <Link
          href="/login"
          className="font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
        >
          লগইন করুন
        </Link>
      </p>
    </form>
  );
}
