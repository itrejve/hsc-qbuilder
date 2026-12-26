import { connection, NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const patchQuestionSchema = z
  .object({
    stimulus_text: z.string().max(10000).nullable().optional(),
    prompt_data: z.record(z.string(), z.unknown()).optional(),
    answer_data: z.record(z.string(), z.unknown()).optional(),
  })
  .refine(
    (data) =>
      data.stimulus_text !== undefined ||
      data.prompt_data !== undefined ||
      data.answer_data !== undefined,
    { message: "আপডেট করার জন্য কমপক্ষে একটি ফিল্ড পাঠাতে হবে।" }
  );

export async function PATCH(
  request: NextRequest,
  context: RouteContext<"/api/questions/[id]">
) {
  await connection();

  try {
    const { id } = await context.params;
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

    const rawBody = await request.json().catch(() => null);
    const parsed = patchQuestionSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error:
            parsed.error.issues[0]?.message ?? "আপডেট ডেটা সঠিক ফরম্যাটে নেই।",
        },
        { status: 400 }
      );
    }

    const admin = getSupabaseAdminClient();
    const { data: questionRow } = await admin
      .from("questions")
      .select("id, set_id")
      .eq("id", id)
      .maybeSingle<{ id: string; set_id: string }>();

    if (!questionRow) {
      return NextResponse.json(
        { error: "প্রশ্নটি পাওয়া যায়নি।" },
        { status: 404 }
      );
    }

    const { data: setRow } = await admin
      .from("question_sets")
      .select("id, user_id")
      .eq("id", questionRow.set_id)
      .maybeSingle<{ id: string; user_id: string }>();

    if (!setRow || setRow.user_id !== user.id) {
      return NextResponse.json(
        { error: "এই প্রশ্নটি সম্পাদনা করার অনুমতি আপনার নেই।" },
        { status: 403 }
      );
    }

    const updateFields: Record<string, unknown> = {};
    if (parsed.data.stimulus_text !== undefined) {
      updateFields.stimulus_text = parsed.data.stimulus_text ?? "";
    }
    if (parsed.data.prompt_data !== undefined) {
      updateFields.prompt_data = parsed.data.prompt_data ?? {};
    }
    if (parsed.data.answer_data !== undefined) {
      updateFields.answer_data = parsed.data.answer_data ?? {};
    }

    const { data: updated, error: updateErr } = await admin
      .from("questions")
      .update(updateFields)
      .eq("id", id)
      .select("*")
      .single();

    if (updateErr || !updated) {
      if (updateErr) {
        console.error("[Supabase Error] question patch update:", {
          code: updateErr.code,
          message: updateErr.message,
          details: updateErr.details,
          hint: updateErr.hint,
        });
      }
      const msg =
        process.env.NODE_ENV !== "production" && updateErr
          ? `সম্পাদনা সংরক্ষণ করা যায়নি। [${updateErr.code}: ${updateErr.message}]`
          : "সম্পাদনা সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।";
      return NextResponse.json({ error: msg }, { status: 500 });
    }

    return NextResponse.json({ question: updated });
  } catch {
    return NextResponse.json(
      { error: "প্রশ্ন আপডেট করতে অপ্রত্যাশিত সমস্যা হয়েছে।" },
      { status: 500 }
    );
  }
}
