"use client";

import { useActionState, useState } from "react";
import { Building2, Check, Loader2 } from "lucide-react";
import {
  updateInstituteNameAction,
  type ProfileUpdateState,
} from "./actions";

const initialState: ProfileUpdateState = {
  status: "idle",
  message: null,
};

interface ProfileNameFormProps {
  initialInstituteName: string | null;
}

export function ProfileNameForm({
  initialInstituteName,
}: ProfileNameFormProps) {
  const [value, setValue] = useState(initialInstituteName ?? "");
  const [state, formAction, isPending] = useActionState(
    updateInstituteNameAction,
    initialState
  );

  return (
    <form action={formAction} className="space-y-2.5">
      <label
        htmlFor="institute-name-input"
        className="block text-xs font-semibold text-slate-500"
      >
        প্রতিষ্ঠানের নাম আপডেট করুন
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Building2
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            id="institute-name-input"
            name="institute_name"
            type="text"
            maxLength={120}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="কলেজ বা কোচিং সেন্টারের নাম লিখুন"
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
          />
        </div>
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              <span>সংরক্ষণ হচ্ছে...</span>
            </>
          ) : (
            <>
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>সংরক্ষণ</span>
            </>
          )}
        </button>
      </div>

      {state.message && (
        <p
          role={state.status === "error" ? "alert" : "status"}
          className={
            state.status === "error"
              ? "text-xs font-medium text-red-600"
              : "text-xs font-medium text-emerald-700"
          }
        >
          {state.message}
        </p>
      )}
    </form>
  );
}
