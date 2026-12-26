# HSC প্রশ্ন বিল্ডার — ক্লায়েন্ট-চালিত ব্যাচ (Chunked) জেনারেশন ও Vercel 60s ফিক্স

তারিখ: ২০২৬-১২-২৬  
কমিট: `94a419c` (`main` → `itrejve/hsc-qbuilder`)

---

## ১. সমস্যার উৎস
- Vercel-এ `/api/questions/generate` রুটের `maxDuration = 60` সেকেন্ড।
- আগে ৮টি CQ + `deep_verify` একক HTTP রিকোয়েস্টে ১৮০ সেকেন্ড বাজেটে চলত, ফলে ৬০ সেকেন্ডে Vercel `504` টাইমআউট দিত (যদিও DB ইনসার্টের আগে ক্রেডিট কাটা হতো না, তাই ক্রেডিট লস হতো না)।

---

## ২. কী কী উন্নতি করা হয়েছে
1. **ক্লায়েন্ট-চালিত ব্যাচ প্ল্যানার (`lib/config/batch-plan.ts`):**
   - `deep_verify` মোডে CQ > ১ হলে প্রতি ব্যাচে **১টি CQ** (৮টি CQ = ৮টি দ্রুত ব্যাচ)।
   - `standard` মোডে CQ > ২ হলে প্রতি ব্যাচে **সর্বোচ্চ ২টি CQ** (৮টি CQ = ৪টি ব্যাচ)।
   - MCQ > ১০ হলে প্রতি ব্যাচে **সর্বোচ্চ ১০টি MCQ** (২৫টি MCQ = ৩টি ব্যাচ: `10 + 10 + 5`)।
   - `chapter_plan` এবং প্রতিটি CQ-এর `difficulty_tier`, `style_tag`, ও `section` ঠিকভাবে ব্যাচে ভাগ হয়।
2. **সার্ভার-সাইড `append_to_set_id`, IDOR গার্ড ও ৪৫ সেকেন্ড বাজেট (`app/api/questions/generate/route.ts`):**
   - প্রথম ব্যাচ নতুন `question_set` তৈরি করে `setId` রিটার্ন করে; পরের ব্যাচগুলো `append_to_set_id` দিয়ে ওই সেটে নতুন প্রশ্ন যোগ করে (`position` সিকোয়েন্সসহ)।
   - **IDOR সুরক্ষা:** `append_to_set_id` ব্যবহারের সময় সার্ভার-সাইডে `supabase.auth.getUser()` ও `existingSet.user_id === user.id` যাচাই করা হয়।
   - **ডুপ্লিকেট রোধ:** আগের ব্যাচগুলোর সংক্ষিপ্ত সারাংশ (`previous_summaries`) পরের ব্যাচের AI প্রম্পটে পাঠানো হয়।
   - **দুই-স্তরের রেট-লিমিটার:** নতুন সেট (৫ মিনিটে সর্বোচ্চ ৮টি) কঠোর রাখা হয়েছে, আর একই সেটে `append` ব্যাচ (৫ মিনিটে সর্বোচ্চ ৩০টি / প্রতি সেটে সর্বোচ্চ ১৫টি) নিজের ব্যাচকে `429` দিয়ে আটকায় না।
   - **৪৫ সেকেন্ড সার্ভার টাইম-বাজেট:** `maxDuration = 60`-এর ভেতরে নিরাপদে শেষ হয়ে `generation_logs`-এ `[ব্যাচ X/Y]`, মডেল ও `ms` লগ করে।
3. **আনুপাতিক ক্রেডিট ও আংশিক-সেভ Retry UI (`app/dashboard/new/question-builder-form.tsx`):**
   - `computeChunkCreditsAuthoritative()` সার্ভার-সাইডে মোট ক্রেডিটকে ব্যাচগুলোর মধ্যে নিখুঁতভাবে ভাগ করে (যেমন ৮টি CQ `deep_verify` = `[4,4,4,3,3,3,3,3]` = ঠিক `27` ক্রেডিট; ৮টি CQ `standard` = `[3,2,2,2]` = ঠিক `9` ক্রেডিট)।
   - প্রতিটি ব্যাচ সফল হয়ে DB-তে সেভ হলেই কেবল ওই ব্যাচের ক্রেডিট কাটা হয়; মাঝপথে কোনো ব্যাচ ব্যর্থ হলে বাকি ব্যাচের ক্রেডিট কাটা হয় না।
   - লাইভ বাংলা প্রগ্রেস বার (*"প্রশ্ন তৈরি হচ্ছে: ৩–৪ / ৮টি CQ (ব্যাচ ২/৪)..."*) এবং কোনো ব্যাচ ব্যর্থ হলে **"বাকি প্রশ্নগুলো আবার চেষ্টা করুন (Retry)"** ও **"তৈরি হওয়া প্রশ্নপত্র দেখুন"** বাটন দেখায়।

---

## ৩. পরিবর্তিত / নতুন ফাইলসমূহ
- **নতুন:** `lib/config/batch-plan.ts`
- **পরিবর্তিত:** `app/api/questions/generate/route.ts`, `app/dashboard/new/question-builder-form.tsx`, `scripts/verify-admin-pricing.ts`

---

## ৪. যাচাই ফলাফল
- `scripts/verify-all.ts` — **২১/২১ PASS**
- `scripts/verify-bijoy.ts` — **PASS**
- `scripts/verify-booklet.ts` — **PASS**
- `scripts/verify-converter.ts` — **১৩/১৩ PASS**
- `scripts/verify-admin-pricing.ts` — **৬/৬ PASS** (৮ CQ `deep_verify` = `27` ও ৮ CQ `standard` = `9` আনুপাতিক ক্রেডিট টেস্টসহ)
- `npx tsc --noEmit`, `npm run lint`, `npm run build` — **সবগুলো পাস (২৪/২৪ রুট ক্লিন বিল্ড)**
