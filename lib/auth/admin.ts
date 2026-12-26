import { NextResponse } from "next/server";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { evaluateAdminAccess } from "@/lib/types/billing";
import type { ProfileRecord } from "@/lib/types/question";

export interface AdminAuthContext {
  user: User;
  profile: ProfileRecord;
}

async function loadProfileForAuth(userId: string): Promise<ProfileRecord | null> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("profiles")
    .select(
      "id, institute_name, plan, plan_slug, role, is_suspended, monthly_credits_limit, monthly_credits_used, bonus_credits"
    )
    .eq("id", userId)
    .maybeSingle<ProfileRecord>();

  if (!error && data) {
    return data;
  }

  // Fallback if migration columns (role/is_suspended/plan_slug) are not applied yet
  const { data: legacy } = await admin
    .from("profiles")
    .select(
      "id, institute_name, plan, monthly_credits_limit, monthly_credits_used, bonus_credits"
    )
    .eq("id", userId)
    .maybeSingle<ProfileRecord>();

  return legacy ? { ...legacy, role: "user", is_suspended: false, plan_slug: legacy.plan ?? "free" } : null;
}

/**
 * Server Component guard for `/admin/**` pages.
 * Always verifies `supabase.auth.getUser()` and DB `role === 'admin' && !is_suspended`
 * (never relies solely on middleware/proxy).
 */
export async function requireAdmin(): Promise<AdminAuthContext> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login?next=/admin");
  }

  const profile = await loadProfileForAuth(user.id);
  const check = evaluateAdminAccess(user, profile);

  if (!check.allowed || !profile) {
    redirect("/dashboard");
  }

  return { user, profile };
}

/**
 * Route Handler guard for `/api/admin/**` endpoints.
 * Returns `{ ok: true, user, profile }` or `{ ok: false, response: NextResponse (401/403) }`.
 */
export async function requireAdminApi(): Promise<
  | ({ ok: true } & AdminAuthContext)
  | { ok: false; response: NextResponse }
> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "অনুগ্রহ করে প্রথমে লগইন করুন।" },
        { status: 401 }
      ),
    };
  }

  const profile = await loadProfileForAuth(user.id);
  const check = evaluateAdminAccess(user, profile);

  if (!check.allowed || !profile) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: check.allowed ? "অনুমতি নেই।" : check.reason },
        { status: check.allowed ? 403 : check.status }
      ),
    };
  }

  return { ok: true, user, profile };
}
