import { connection, NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { adminAdjustCreditsSchema } from "@/lib/types/billing";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  await connection();
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;

  const { id } = await context.params;
  const rawBody = await request.json().catch(() => null);
  const parsed = adminAdjustCreditsSchema.safeParse(rawBody);

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "ক্রেডিট তথ্য সঠিক নয়।" },
      { status: 400 }
    );
  }

  const admin = getSupabaseAdminClient();
  const { data, error } = await admin.rpc("adjust_user_credits", {
    p_target_user_id: id,
    p_delta: parsed.data.delta,
    p_reason: parsed.data.reason,
    p_admin_id: auth.user.id,
  });

  if (error) {
    return NextResponse.json(
      { error: error.message || "ক্রেডিট সমন্বয় করা যায়নি।" },
      { status: 400 }
    );
  }

  return NextResponse.json({ ok: true, result: data });
}
