export function formatAuthErrorBn(message?: string | null): string {
  if (!message) {
    return "অথেন্টিকেশনে অজানা সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।";
  }

  const normalized = message.toLowerCase();

  if (
    normalized.includes("invalid login credentials") ||
    normalized.includes("invalid_credentials")
  ) {
    return "ইমেইল বা পাসওয়ার্ড সঠিক নয়। অনুগ্রহ করে আবার যাচাই করুন।";
  }

  if (normalized.includes("email not confirmed")) {
    return "আপনার ইমেইল এখনো কনফার্ম করা হয়নি। অনুগ্রহ করে ইনবক্স চেক করে কনফার্মেশন লিংকে ক্লিক করুন।";
  }

  if (
    normalized.includes("user already registered") ||
    normalized.includes("already been registered")
  ) {
    return "এই ইমেইল দিয়ে আগেই একটি অ্যাকাউন্ট খোলা আছে। অনুগ্রহ করে লগইন করুন।";
  }

  if (normalized.includes("password should be at least")) {
    return "পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।";
  }

  if (
    normalized.includes("invalid email") ||
    normalized.includes("unable to validate email")
  ) {
    return "অনুগ্রহ করে একটি সঠিক ইমেইল ঠিকানা দিন।";
  }

  if (
    normalized.includes("rate limit") ||
    normalized.includes("too many requests") ||
    normalized.includes("for security purposes")
  ) {
    return "অনেকবার চেষ্টা করা হয়েছে। অনুগ্রহ করে কিছুক্ষণ অপেক্ষা করে আবার চেষ্টা করুন।";
  }

  if (normalized.includes("missing next_public_supabase")) {
    return "সার্ভার কনফিগারেশন সম্পূর্ণ নয়। অনুগ্রহ করে .env.local যাচাই করুন।";
  }

  if (normalized.includes("network") || normalized.includes("fetch")) {
    return "নেটওয়ার্ক সংযোগে সমস্যা হয়েছে। ইন্টারনেট যাচাই করে আবার চেষ্টা করুন।";
  }

  return "অথেন্টিকেশনে সমস্যা হয়েছে। অনুগ্রহ করে একটু পর আবার চেষ্টা করুন।";
}
