import { getCostConfig, type CostConfig } from "@/lib/config/cost";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  DEFAULT_APP_SETTINGS,
  type AppSettingsMap,
  type PricingPlanRecord,
} from "@/lib/types/billing";

export const FALLBACK_PRICING_PLANS: PricingPlanRecord[] = [
  {
    id: "fallback-free",
    slug: "free",
    name_bn: "ফ্রি প্ল্যান",
    billing_type: "free",
    price_bdt: 0,
    credits: 15,
    validity_days: null,
    features_json: [
      "শুরুতেই ১৫ ফ্রি ক্রেডিট",
      "সব HSC বিষয় (বাংলা, ইংরেজি, ICT, বিজ্ঞান)",
      "বোর্ড বুকলেট (A4/A3) ও MCQ ফ্ল্যাট A4 প্রিন্ট",
      "Bijoy (SutonnyMJ) কনভার্টার সম্পূর্ণ ফ্রি",
    ],
    is_popular: false,
    is_active: true,
    sort_order: 1,
  },
  {
    id: "fallback-starter",
    slug: "starter_pack",
    name_bn: "স্টার্টার প্যাক",
    billing_type: "pack",
    price_bdt: 199,
    credits: 60,
    validity_days: 90,
    features_json: [
      "৬০ ক্রেডিট (মেয়াদ ৯০ দিন)",
      "স্ট্যান্ডার্ড ও ডিপ ভেরিফাই উভয় মোড",
      "Word (.docx) Unicode ও Bijoy এক্সপোর্ট",
      "ব্যর্থ/503 জেনারেশনে অটো ক্রেডিট সুরক্ষা",
    ],
    is_popular: false,
    is_active: true,
    sort_order: 2,
  },
  {
    id: "fallback-coaching",
    slug: "coaching_pro",
    name_bn: "কোচিং প্রো",
    billing_type: "monthly",
    price_bdt: 499,
    credits: 180,
    validity_days: 30,
    features_json: [
      "১৮০ ক্রেডিট (৩০ দিন মেয়াদ)",
      "সাপ্তাহিক ও মডেল টেস্টের জন্য সেরা",
      "ভেক্টর ডায়াগ্রাম, জৈব বিক্রিয়া ও লজিক গেট",
      "প্রায়োরিটি bKash/Nagad অনুমোদন",
    ],
    is_popular: true,
    is_active: true,
    sort_order: 3,
  },
  {
    id: "fallback-institute",
    slug: "institute",
    name_bn: "ইনস্টিটিউট",
    billing_type: "monthly",
    price_bdt: 1299,
    credits: 550,
    validity_days: 30,
    features_json: [
      "৫৫০ ক্রেডিট (৩০ দিন মেয়াদ)",
      "বড় কোচিং সেন্টার ও কলেজের জন্য",
      "প্রতিষ্ঠানের নামসহ বোর্ড-স্টাইল বুকলেট",
      "সর্বোচ্চ ক্রেডিট ভ্যালু (সর্বনিম্ন প্রতি-প্রশ্ন খরচ)",
    ],
    is_popular: false,
    is_active: true,
    sort_order: 4,
  },
];

function parseSettingNumber(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return Math.round(value);
  }
  if (typeof value === "string") {
    const parsed = Number.parseInt(value.trim(), 10);
    if (Number.isFinite(parsed) && parsed >= 0) return parsed;
  }
  return fallback;
}

function parseSettingString(value: unknown, fallback: string): string {
  return typeof value === "string" ? value : fallback;
}

function parseSettingBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    if (value.toLowerCase() === "true") return true;
    if (value.toLowerCase() === "false") return false;
  }
  return fallback;
}

export async function getAppSettings(): Promise<AppSettingsMap> {
  try {
    const admin = getSupabaseAdminClient();
    const { data, error } = await admin
      .from("app_settings")
      .select("key, value_json");

    if (error || !Array.isArray(data) || data.length === 0) {
      return { ...DEFAULT_APP_SETTINGS };
    }

    const map = new Map<string, unknown>();
    for (const row of data as Array<{ key: string; value_json: unknown }>) {
      map.set(row.key, row.value_json);
    }

    return {
      bkash_number: parseSettingString(
        map.get("bkash_number"),
        DEFAULT_APP_SETTINGS.bkash_number
      ),
      nagad_number: parseSettingString(
        map.get("nagad_number"),
        DEFAULT_APP_SETTINGS.nagad_number
      ),
      rocket_number: parseSettingString(
        map.get("rocket_number"),
        DEFAULT_APP_SETTINGS.rocket_number
      ),
      payment_instructions_bn: parseSettingString(
        map.get("payment_instructions_bn"),
        DEFAULT_APP_SETTINGS.payment_instructions_bn
      ),
      standard_credit_cost: parseSettingNumber(
        map.get("standard_credit_cost"),
        DEFAULT_APP_SETTINGS.standard_credit_cost
      ),
      deep_verify_credit_cost: parseSettingNumber(
        map.get("deep_verify_credit_cost"),
        DEFAULT_APP_SETTINGS.deep_verify_credit_cost
      ),
      free_signup_credits: parseSettingNumber(
        map.get("free_signup_credits"),
        DEFAULT_APP_SETTINGS.free_signup_credits
      ),
      maintenance_mode: parseSettingBoolean(
        map.get("maintenance_mode"),
        DEFAULT_APP_SETTINGS.maintenance_mode
      ),
    };
  } catch {
    return { ...DEFAULT_APP_SETTINGS };
  }
}

/**
 * Merges static env cost limits with live `app_settings` credit costs
 * (`standard_credit_cost`, `deep_verify_credit_cost`) so Admin Panel updates
 * immediately reflect in `/dashboard/new` and `/api/questions/generate`.
 */
export async function getEffectiveCostConfig(): Promise<{
  costConfig: CostConfig;
  settings: AppSettingsMap;
}> {
  const base = getCostConfig();
  const settings = await getAppSettings();
  return {
    settings,
    costConfig: {
      ...base,
      STANDARD_CREDIT_COST: settings.standard_credit_cost,
      DEEP_VERIFY_CREDIT_COST: settings.deep_verify_credit_cost,
      FREE_MONTHLY_CREDITS: settings.free_signup_credits,
    },
  };
}

export async function getActivePricingPlans(): Promise<PricingPlanRecord[]> {
  try {
    const admin = getSupabaseAdminClient();
    const { data, error } = await admin
      .from("pricing_plans")
      .select("*")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });

    if (error || !Array.isArray(data) || data.length === 0) {
      return FALLBACK_PRICING_PLANS;
    }

    return data.map((row) => ({
      ...(row as PricingPlanRecord),
      features_json: Array.isArray(row.features_json)
        ? (row.features_json as string[])
        : [],
    }));
  } catch {
    return FALLBACK_PRICING_PLANS;
  }
}
