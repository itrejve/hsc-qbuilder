import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import type { ProfileRecord } from "@/lib/types/question";

export function computeRemainingCredits(profile: ProfileRecord | null): number {
  if (!profile) return 0;
  return (
    (profile.monthly_credits_limit ?? 0) -
    (profile.monthly_credits_used ?? 0) +
    (profile.bonus_credits ?? 0)
  );
}

export async function getUserProfileAdmin(
  userId: string
): Promise<ProfileRecord | null> {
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

  // Fallback before migration columns exist
  const { data: legacy } = await admin
    .from("profiles")
    .select(
      "id, institute_name, plan, monthly_credits_limit, monthly_credits_used, bonus_credits"
    )
    .eq("id", userId)
    .maybeSingle<ProfileRecord>();

  return legacy
    ? { ...legacy, role: "user", is_suspended: false, plan_slug: legacy.plan ?? "free" }
    : null;
}

/**
 * Deducts credits using service_role: consumes monthly allowance first,
 * then deducts any remainder from bonus_credits, and writes a credit_ledger entry.
 */
export async function deductUserCredits(
  profile: ProfileRecord,
  creditsToCharge: number,
  ledgerNote?: string
): Promise<number> {
  if (creditsToCharge <= 0) {
    return computeRemainingCredits(profile);
  }

  const monthlyLimit = profile.monthly_credits_limit ?? 0;
  const monthlyUsed = profile.monthly_credits_used ?? 0;
  const bonusCredits = profile.bonus_credits ?? 0;

  const monthlyAvailable = Math.max(0, monthlyLimit - monthlyUsed);
  const fromMonthly = Math.min(monthlyAvailable, creditsToCharge);
  const fromBonus = Math.max(0, creditsToCharge - fromMonthly);

  const nextMonthlyUsed = monthlyUsed + fromMonthly;
  const nextBonusCredits = Math.max(0, bonusCredits - fromBonus);

  const admin = getSupabaseAdminClient();
  const { error } = await admin
    .from("profiles")
    .update({
      monthly_credits_used: nextMonthlyUsed,
      bonus_credits: nextBonusCredits,
    })
    .eq("id", profile.id);

  if (error) {
    throw new Error("ক্রেডিট আপডেট করতে সমস্যা হয়েছে।");
  }

  const remaining = Math.max(0, monthlyLimit - nextMonthlyUsed + nextBonusCredits);

  // Best-effort credit ledger write (non-blocking if migration not applied yet)
  try {
    await admin.from("credit_ledger").insert({
      user_id: profile.id,
      delta: -creditsToCharge,
      balance_after: remaining,
      reason: "question_generate",
      note: ledgerNote ?? "প্রশ্নপত্র তৈরি",
      created_by: profile.id,
    });
  } catch {
    // Ignore if credit_ledger table does not exist yet
  }

  return remaining;
}
