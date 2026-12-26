import { connection, NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { adminUpdatePlanSchema } from "@/lib/types/billing";

export async function PATCH(request: NextRequest) {
  await connection();
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const rawBody = await request.json().catch(() => null);
  const parsed = adminUpdatePlanSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "প্যাকেজ ডেটা সঠিক নয়।" },
      { status: 400 }
    );
  }

  const { id, ...fields } = parsed.data;
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("pricing_plans")
    .update({
      ...fields,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select("*")
    .single();

  if (error || !data) {
    return NextResponse.json(
      { error: "প্যাকেজ আপডেট করা যায়নি।" },
      { status: 500 }
    );
  }

  await admin.from("admin_audit_logs").insert({
    admin_id: auth.user.id,
    action: "pricing_plan_updated",
    target_user_id: null,
    metadata_json: {
      plan_id: id,
      slug: data.slug,
      price_bdt: fields.price_bdt,
      credits: fields.credits,
      is_active: fields.is_active,
    },
  });

  return NextResponse.json({ ok: true, plan: data });
}
