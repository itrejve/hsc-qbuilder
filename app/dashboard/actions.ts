"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export interface ProfileUpdateState {
  status: "idle" | "success" | "error";
  message: string | null;
}

const instituteNameSchema = z
  .string()
  .trim()
  .max(120, "প্রতিষ্ঠানের নাম সর্বোচ্চ ১২০ অক্ষরের হতে পারবে।");

export async function updateInstituteNameAction(
  _prevState: ProfileUpdateState,
  formData: FormData
): Promise<ProfileUpdateState> {
  const rawName = formData.get("institute_name");
  const parsed = instituteNameSchema.safeParse(
    typeof rawName === "string" ? rawName : ""
  );

  if (!parsed.success) {
    return {
      status: "error",
      message:
        parsed.error.issues[0]?.message ?? "প্রতিষ্ঠানের নাম সঠিক নয়।",
    };
  }

  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return {
        status: "error",
        message: "আপনার সেশন শেষ হয়ে গেছে। অনুগ্রহ করে আবার লগইন করুন।",
      };
    }

    const nextInstituteName = parsed.data.length > 0 ? parsed.data : null;

    // Only update the institute_name column as permitted by RLS/column privileges.
    const { error: updateError } = await supabase
      .from("profiles")
      .update({ institute_name: nextInstituteName })
      .eq("id", user.id);

    if (updateError) {
      return {
        status: "error",
        message: "প্রতিষ্ঠানের নাম সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।",
      };
    }

    revalidatePath("/dashboard");
    return {
      status: "success",
      message: "প্রতিষ্ঠানের নাম সফলভাবে আপডেট হয়েছে।",
    };
  } catch {
    return {
      status: "error",
      message: "সার্ভারের সাথে সংযোগে সমস্যা হয়েছে। একটু পর আবার চেষ্টা করুন।",
    };
  }
}

export async function signOutAction(): Promise<void> {
  try {
    const supabase = await createServerSupabaseClient();
    await supabase.auth.signOut();
  } finally {
    redirect("/login");
  }
}
