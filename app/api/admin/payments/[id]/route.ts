import { connection, NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { adminReviewPaymentSchema } from "@/lib/types/billing";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  await connection();
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const rawBody = await request.json().catch(() => null);
  const parsed = adminReviewPaymentSchema.safeParse(rawBody);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "তথ্য সঠিক নয়।" },
      { status: 400 }
    );
  }

  const admin = getSupabaseAdminClient();
  const { action, admin_note } = parsed.data;

  if (action === "approve") {
    const { data, error } = await admin.rpc("approve_payment_request", {
      p_request_id: id,
      p_admin_id: auth.user.id,
      p_note: admin_note || null,
    });

    if (error) {
      return NextResponse.json(
        { error: error.message || "পেমেন্ট অনুমোদন করা যায়নি।" },
        { status: 400 }
      );
    }

    return NextResponse.json({ ok: true, result: data });
  }

  // Reject path
  if (!admin_note || admin_note.trim().length < 2) {
    return NextResponse.json(
      { error: "প্রত্যাখ্যানের কারণ উল্লেখ করুন।" },
      { status: 400 }
    );
  }

  const { data: updated, error: rejectError } = await admin
    .from("payment_requests")
    .update({
      status: "rejected",
      admin_note: admin_note.trim(),
      reviewed_by: auth.user.id,
      reviewed_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("status", "pending")
    .select("id, user_id, plan_slug, expected_amount_bdt")
    .maybeSingle();

  if (rejectError || !updated) {
    return NextResponse.json(
      { error: "রিকোয়েস্টটি প্রত্যাখ্যান করা যায়নি (হয়তো ইতিমধ্যেই প্রক্রিয়াকৃত)।" },
      { status: 400 }
    );
  }

  await admin.from("admin_audit_logs").insert({
    admin_id: auth.user.id,
    action: "payment_rejected",
    target_user_id: updated.user_id,
    metadata_json: {
      request_id: updated.id,
      plan_slug: updated.plan_slug,
      reason: admin_note.trim(),
    },
  });

  return NextResponse.json({ ok: true });
}
