import { connection, NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { adminUpdateSettingsSchema } from "@/lib/types/billing";

export async function PATCH(request: NextRequest) {
  await connection();
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const rawBody = await request.json().catch(() => null);
  const parsed = adminUpdateSettingsSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "সেটিংস ডেটা সঠিক নয়।" },
      { status: 400 }
    );
  }

  const now = new Date().toISOString();
  const rows = Object.entries(parsed.data).map(([key, value]) => ({
    key,
    value_json: value,
    is_public: true,
    updated_at: now,
  }));

  const admin = getSupabaseAdminClient();
  const { error } = await admin
    .from("app_settings")
    .upsert(rows, { onConflict: "key" });

  if (error) {
    return NextResponse.json(
      { error: "সেটিংস সংরক্ষণ করা যায়নি।" },
      { status: 500 }
    );
  }

  await admin.from("admin_audit_logs").insert({
    admin_id: auth.user.id,
    action: "app_settings_updated",
    target_user_id: null,
    metadata_json: {
      standard_credit_cost: parsed.data.standard_credit_cost,
      deep_verify_credit_cost: parsed.data.deep_verify_credit_cost,
      free_signup_credits: parsed.data.free_signup_credits,
      maintenance_mode: parsed.data.maintenance_mode,
    },
  });

  return NextResponse.json({ ok: true, settings: parsed.data });
}
