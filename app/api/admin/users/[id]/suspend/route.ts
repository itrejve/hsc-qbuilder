import { connection, NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { adminSuspendUserSchema } from "@/lib/types/billing";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  await connection();
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  if (id === auth.user.id) {
    return NextResponse.json(
      { error: "আপনি নিজের অ্যাডমিন অ্যাকাউন্ট সাসপেন্ড করতে পারবেন না।" },
      { status: 400 }
    );
  }

  const rawBody = await request.json().catch(() => null);
  const parsed = adminSuspendUserSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "রিকোয়েস্ট সঠিক নয়।" },
      { status: 400 }
    );
  }

  const admin = getSupabaseAdminClient();
  const { error } = await admin
    .from("profiles")
    .update({ is_suspended: parsed.data.is_suspended })
    .eq("id", id);

  if (error) {
    return NextResponse.json(
      { error: "ইউজারের স্ট্যাটাস আপডেট করা যায়নি।" },
      { status: 500 }
    );
  }

  await admin.from("admin_audit_logs").insert({
    admin_id: auth.user.id,
    action: parsed.data.is_suspended ? "user_suspended" : "user_unsuspended",
    target_user_id: id,
    metadata_json: {
      is_suspended: parsed.data.is_suspended,
      reason: parsed.data.reason || null,
    },
  });

  return NextResponse.json({ ok: true, is_suspended: parsed.data.is_suspended });
}
