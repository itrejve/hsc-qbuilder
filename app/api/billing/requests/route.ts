import { connection, NextResponse, type NextRequest } from "next/server";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  buildAuthoritativePaymentInsert,
  createPaymentRequestSchema,
  type PricingPlanRecord,
} from "@/lib/types/billing";

// Lightweight per-user sliding-window rate limiter (max 6 submissions per 10 minutes)
const RATE_WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS_PER_WINDOW = 6;
const userSubmitTimestamps = new Map<string, number[]>();

function isRateLimited(userId: string): boolean {
  const now = Date.now();
  const existing = (userSubmitTimestamps.get(userId) ?? []).filter(
    (ts) => now - ts < RATE_WINDOW_MS
  );
  if (existing.length >= MAX_REQUESTS_PER_WINDOW) {
    userSubmitTimestamps.set(userId, existing);
    return true;
  }
  existing.push(now);
  userSubmitTimestamps.set(userId, existing);
  return false;
}

export async function GET() {
  await connection();

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { error: "অনুগ্রহ করে প্রথমে লগইন করুন।" },
      { status: 401 }
    );
  }

  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("payment_requests")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  if (error) {
    return NextResponse.json(
      { error: "পেমেন্ট রিকোয়েস্ট লোড করা যায়নি।" },
      { status: 500 }
    );
  }

  return NextResponse.json({ requests: data ?? [] });
}

export async function POST(request: NextRequest) {
  await connection();

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json(
      { error: "অনুগ্রহ করে প্রথমে লগইন করুন।" },
      { status: 401 }
    );
  }

  if (isRateLimited(user.id)) {
    return NextResponse.json(
      {
        error:
          "অনেকগুলো পেমেন্ট রিকোয়েস্ট একসাথে পাঠানো হয়েছে। অনুগ্রহ করে কয়েক মিনিট পর আবার চেষ্টা করুন।",
      },
      { status: 429 }
    );
  }

  const rawBody = await request.json().catch(() => null);
  if (!rawBody || typeof rawBody !== "object") {
    return NextResponse.json(
      { error: "রিকোয়েস্ট ডেটা সঠিক নয়।" },
      { status: 400 }
    );
  }

  const parsed = createPaymentRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "পেমেন্ট ফর্মের তথ্য সঠিক নয়।",
      },
      { status: 400 }
    );
  }

  const admin = getSupabaseAdminClient();

  // Check if user is suspended
  const { data: prof } = await admin
    .from("profiles")
    .select("is_suspended")
    .eq("id", user.id)
    .maybeSingle<{ is_suspended?: boolean | null }>();

  if (prof?.is_suspended) {
    return NextResponse.json(
      { error: "আপনার অ্যাকাউন্টটি স্থগিত রয়েছে। পেমেন্ট রিকোয়েস্ট পাঠানো যাচ্ছে না।" },
      { status: 403 }
    );
  }

  // Always load authoritative plan price & credits from DB (never trust client price/credits)
  const { data: dbPlan, error: planError } = await admin
    .from("pricing_plans")
    .select("id, slug, price_bdt, credits, is_active, billing_type")
    .eq("slug", parsed.data.plan_slug)
    .maybeSingle<PricingPlanRecord>();

  if (planError || !dbPlan) {
    return NextResponse.json(
      { error: "নির্বাচিত প্যাকেজটি পাওয়া যায়নি।" },
      { status: 404 }
    );
  }

  let insertPayload;
  try {
    insertPayload = buildAuthoritativePaymentInsert(user.id, parsed.data, dbPlan);
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "এই প্যাকেজে পেমেন্ট করা যাবে না।",
      },
      { status: 400 }
    );
  }

  const { data: created, error: insertError } = await admin
    .from("payment_requests")
    .insert(insertPayload)
    .select("*")
    .single();

  if (insertError) {
    if (insertError.code === "23505") {
      return NextResponse.json(
        {
          error:
            "এই TrxID দিয়ে ইতিমধ্যেই একটি অপেক্ষমাণ বা অনুমোদিত রিকোয়েস্ট রয়েছে। সঠিক TrxID যাচাই করে দিন।",
        },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: "পেমেন্ট রিকোয়েস্ট সংরক্ষণ করা যায়নি। একটু পর আবার চেষ্টা করুন।" },
      { status: 500 }
    );
  }

  return NextResponse.json({ request: created }, { status: 201 });
}
