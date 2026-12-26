import { z } from "zod";

export const MANUAL_PAYMENT_PROVIDERS = [
  "manual_bkash",
  "manual_nagad",
  "manual_rocket",
] as const;

export const ALL_PAYMENT_PROVIDERS = [
  "manual_bkash",
  "manual_nagad",
  "manual_rocket",
  "sslcommerz",
  "aamarpay",
  "shurjopay",
] as const;

export type ManualPaymentProvider = (typeof MANUAL_PAYMENT_PROVIDERS)[number];
export type PaymentProvider = (typeof ALL_PAYMENT_PROVIDERS)[number];

export const PAYMENT_PROVIDER_LABELS_BN: Record<PaymentProvider, string> = {
  manual_bkash: "bKash (বিকাশ)",
  manual_nagad: "Nagad (নগদ)",
  manual_rocket: "Rocket (রকেট)",
  sslcommerz: "SSLCommerz",
  aamarpay: "aamarPay",
  shurjopay: "shurjoPay",
};

export const PAYMENT_STATUSES = ["pending", "approved", "rejected"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_STATUS_LABELS_BN: Record<PaymentStatus, string> = {
  pending: "অপেক্ষমাণ",
  approved: "অনুমোদিত",
  rejected: "প্রত্যাখ্যাত",
};

export const BILLING_TYPES = ["free", "pack", "monthly"] as const;
export type BillingType = (typeof BILLING_TYPES)[number];

export const BILLING_TYPE_LABELS_BN: Record<BillingType, string> = {
  free: "ফ্রি",
  pack: "ক্রেডিট প্যাক",
  monthly: "মাসিক",
};

export interface PricingPlanRecord {
  id: string;
  slug: string;
  name_bn: string;
  billing_type: BillingType;
  price_bdt: number;
  credits: number;
  validity_days: number | null;
  features_json: string[];
  is_popular: boolean;
  is_active: boolean;
  sort_order: number;
  updated_at?: string | null;
}

export interface PaymentRequestRecord {
  id: string;
  user_id: string;
  plan_id: string | null;
  plan_slug: string;
  provider: PaymentProvider;
  sender_number: string;
  trx_id: string;
  expected_amount_bdt: number;
  claimed_amount_bdt: number;
  credits_to_grant: number;
  status: PaymentStatus;
  admin_note: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface CreditLedgerRecord {
  id: string;
  user_id: string;
  delta: number;
  balance_after: number;
  reason: string;
  note: string | null;
  created_by: string | null;
  created_at: string;
}

export interface AppSettingsMap {
  bkash_number: string;
  nagad_number: string;
  rocket_number: string;
  payment_instructions_bn: string;
  standard_credit_cost: number;
  deep_verify_credit_cost: number;
  free_signup_credits: number;
  maintenance_mode: boolean;
}

export const DEFAULT_APP_SETTINGS: AppSettingsMap = {
  bkash_number: "",
  nagad_number: "",
  rocket_number: "",
  payment_instructions_bn:
    "উপরের যেকোনো নম্বরে নির্ধারিত টাকা Send Money করে নিচে আপনার সেন্ডার নম্বর ও TrxID সাবমিট করুন। যাচাই শেষে সাধারণত ১৫–৩০ মিনিটের মধ্যে ক্রেডিট যুক্ত করা হয়।",
  standard_credit_cost: 3,
  deep_verify_credit_cost: 9,
  free_signup_credits: 15,
  maintenance_mode: false,
};

export const CREDIT_REASON_LABELS_BN: Record<string, string> = {
  signup_bonus: "সাইনআপ ফ্রি ক্রেডিট",
  question_generate: "প্রশ্নপত্র তৈরি",
  generation_refund: "ব্যর্থ জেনারেশন ফেরত",
  payment_approved: "পেমেন্ট অনুমোদিত",
  admin_adjustment: "অ্যাডমিন সমন্বয়",
};

/**
 * Normalizes a bKash/Nagad/Rocket TrxID for canonical comparison & duplicate prevention
 * (trims outer spaces, collapses inner whitespace, uppercases).
 */
export function normalizeTrxId(raw: string): string {
  return raw.trim().replace(/\s+/g, "").toUpperCase();
}

export const createPaymentRequestSchema = z.object({
  plan_slug: z
    .string()
    .trim()
    .min(1, "অনুগ্রহ করে একটি প্যাকেজ নির্বাচন করুন।")
    .max(64, "প্যাকেজ নাম সঠিক নয়।"),
  provider: z.enum(MANUAL_PAYMENT_PROVIDERS, {
    error: "সঠিক পেমেন্ট মাধ্যম (bKash / Nagad / Rocket) নির্বাচন করুন।",
  }),
  sender_number: z
    .string()
    .trim()
    .regex(
      /^(?:\+?88)?01[3-9]\d{8}$/,
      "সঠিক বাংলাদেশি মোবাইল নম্বর লিখুন (যেমন: 017XXXXXXXX)।"
    ),
  trx_id: z
    .string()
    .transform((v) => normalizeTrxId(v))
    .pipe(
      z
        .string()
        .min(6, "TrxID কমপক্ষে ৬ অক্ষরের হতে হবে।")
        .max(40, "TrxID সর্বোচ্চ ৪০ অক্ষরের হতে পারবে।")
        .regex(/^[A-Z0-9_-]+$/, "TrxID-তে কেবল ইংরেজি অক্ষর ও সংখ্যা ব্যবহার করুন।")
    ),
  claimed_amount_bdt: z.coerce
    .number()
    .int("টাকার পরিমাণ পূর্ণসংখ্যা হতে হবে।")
    .min(1, "টাকার পরিমাণ ১ টাকার বেশি হতে হবে।")
    .max(500000, "টাকার পরিমাণ সীমার বাইরে।"),
});

export type CreatePaymentRequestInput = z.infer<typeof createPaymentRequestSchema>;

/**
 * Pure server-side pricing resolution helper: NEVER trusts client-supplied price or credits!
 * Always takes `expected_amount_bdt` and `credits_to_grant` directly from the DB plan record.
 */
export function buildAuthoritativePaymentInsert(
  userId: string,
  validatedInput: CreatePaymentRequestInput,
  dbPlan: Pick<PricingPlanRecord, "id" | "slug" | "price_bdt" | "credits" | "is_active" | "billing_type">
) {
  if (!dbPlan.is_active) {
    throw new Error("নির্বাচিত প্যাকেজটি বর্তমানে সক্রিয় নয়।");
  }
  if (dbPlan.billing_type === "free" || dbPlan.price_bdt <= 0 || dbPlan.credits <= 0) {
    throw new Error("ফ্রি প্ল্যানের জন্য পেমেন্ট রিকোয়েস্টের প্রয়োজন নেই।");
  }

  return {
    user_id: userId,
    plan_id: dbPlan.id,
    plan_slug: dbPlan.slug,
    provider: validatedInput.provider,
    sender_number: validatedInput.sender_number,
    trx_id: normalizeTrxId(validatedInput.trx_id),
    expected_amount_bdt: dbPlan.price_bdt,
    claimed_amount_bdt: validatedInput.claimed_amount_bdt,
    credits_to_grant: dbPlan.credits,
    status: "pending" as const,
  };
}

export const adminReviewPaymentSchema = z.object({
  action: z.enum(["approve", "reject"]),
  admin_note: z.string().trim().max(300, "নোট সর্বোচ্চ ৩০০ অক্ষরের হতে পারবে।").optional().default(""),
});

export const adminAdjustCreditsSchema = z.object({
  delta: z.coerce
    .number()
    .int("ক্রেডিট সংখ্যা পূর্ণসংখ্যা হতে হবে।")
    .refine((v) => v !== 0, "ক্রেডিট পরিবর্তন ০ হতে পারবে না।")
    .refine((v) => Math.abs(v) <= 50000, "একবারে সর্বোচ্চ ৫০,০০০ ক্রেডিট সমন্বয় করা যাবে।"),
  reason: z
    .string()
    .trim()
    .min(3, "ক্রেডিট পরিবর্তনের কারণ কমপক্ষে ৩ অক্ষরে লিখুন।")
    .max(250, "কারণ সর্বোচ্চ ২৫০ অক্ষরের হতে পারবে।"),
});

export const adminSuspendUserSchema = z.object({
  is_suspended: z.boolean(),
  reason: z.string().trim().max(250).optional().default(""),
});

export const adminUpdatePlanSchema = z.object({
  id: z.string().uuid("প্যাকেজ ID সঠিক নয়।"),
  name_bn: z.string().trim().min(2, "প্যাকেজের বাংলা নাম লিখুন।").max(80),
  billing_type: z.enum(BILLING_TYPES),
  price_bdt: z.coerce.number().int().min(0).max(500000),
  credits: z.coerce.number().int().min(0).max(100000),
  validity_days: z
    .union([z.null(), z.coerce.number().int().min(1).max(3650)])
    .optional()
    .default(null),
  features_json: z.array(z.string().trim().min(1).max(160)).max(12),
  is_popular: z.boolean(),
  is_active: z.boolean(),
  sort_order: z.coerce.number().int().min(0).max(100).optional(),
});

export const adminUpdateSettingsSchema = z.object({
  bkash_number: z.string().trim().max(30),
  nagad_number: z.string().trim().max(30),
  rocket_number: z.string().trim().max(30),
  payment_instructions_bn: z.string().trim().max(800),
  standard_credit_cost: z.coerce.number().int().min(1).max(100),
  deep_verify_credit_cost: z.coerce.number().int().min(1).max(300),
  free_signup_credits: z.coerce.number().int().min(0).max(500),
  maintenance_mode: z.boolean(),
});

/**
 * Pure access-control evaluators (shared by server guards and automated unit tests).
 */
export function evaluateAdminAccess(
  user: { id: string } | null,
  profile: { role?: string | null; is_suspended?: boolean | null } | null
): { allowed: true } | { allowed: false; status: 401 | 403; reason: string } {
  if (!user) {
    return { allowed: false, status: 401, reason: "অনুগ্রহ করে প্রথমে লগইন করুন।" };
  }
  if (!profile || profile.role !== "admin") {
    return { allowed: false, status: 403, reason: "এই অংশে প্রবেশের অনুমতি নেই।" };
  }
  if (profile.is_suspended) {
    return {
      allowed: false,
      status: 403,
      reason: "আপনার অ্যাকাউন্টটি সাময়িকভাবে স্থগিত (সাসপেন্ড) রয়েছে।",
    };
  }
  return { allowed: true };
}

export function evaluateGenerationAccess(
  profile: { role?: string | null; is_suspended?: boolean | null } | null,
  maintenanceMode: boolean
): { allowed: true } | { allowed: false; status: 403 | 503; reason: string } {
  if (profile?.is_suspended) {
    return {
      allowed: false,
      status: 403,
      reason:
        "আপনার অ্যাকাউন্টটি সাময়িকভাবে স্থগিত করা হয়েছে। সহায়তার জন্য অ্যাডমিনের সাথে যোগাযোগ করুন।",
    };
  }
  if (maintenanceMode && profile?.role !== "admin") {
    return {
      allowed: false,
      status: 503,
      reason:
        "সিস্টেম রক্ষণাবেক্ষণ চলছে। কিছুক্ষণ পর আবার প্রশ্নপত্র তৈরি করার চেষ্টা করুন।",
    };
  }
  return { allowed: true };
}
