# HSC প্রশ্ন বিল্ডার — সিকিউরিটি অডিট ও প্রোডাকশন ডিপ্লয়মেন্ট রিপোর্ট

তারিখ: ২০২৬-১২-২৫  
স্ট্যাক: Next.js 16.5.3 (Turbopack, `output: "standalone"`) + Supabase + Tailwind CSS + Docker + Caddy + Cloudflare

---

## (ক) সিকিউরিটি অডিট ফলাফল ও ফিক্স (High / Medium / Low)

### High ইস্যু: ০টি (ক্লিন)
- `NEXT_PUBLIC_*` ভেরিয়েবলে কোনো প্রাইভেট কী (`SUPABASE_SERVICE_ROLE_KEY`, `AI_API_KEY`, `AI_FALLBACK_API_KEY`) ব্যবহার হয়নি।
- সব `dangerouslySetInnerHTML` কল অডিট করা হয়েছে: ৮টি KaTeX (`throwOnError: false`, ডিফল্ট `trust: false`) এবং ১টি `openchemlib` SMILES SVG—কোনো কাঁচা ইউজার HTML ইনজেকশন নেই।
- `app/api/questions/[id]/route.ts`, `app/api/questions/[id]/regenerate/route.ts`, ও `app/dashboard/sets/[id]/page.tsx`-এ সার্ভার-সাইড `supabase.auth.getUser()` ও `user_id` ownership যাচাই নিশ্চিত আছে (IDOR-নিরাপদ)।
- `app/admin/**` ও `app/api/admin/**`-এর প্রতিটি পেজ ও রুটে `requireAdmin()` / `requireAdminApi()` (`role === 'admin' && !is_suspended`) এনফোর্সড, এবং নিজের অ্যাডমিন অ্যাকাউন্ট নিজে সাসপেন্ড করা ব্লক করা আছে।
- `POST /api/billing/requests` কখনো ক্লায়েন্টের পাঠানো দাম বা ক্রেডিট বিশ্বাস করে না—সবসময় `pricing_plans` থেকে আসল `expected_amount_bdt` ও `credits_to_grant` বের করে।

### Medium ইস্যু (৪টি পাওয়া গেছে → ৪টিই ফিক্স করা হয়েছে)
1. **`/api/health` অভ্যন্তরীণ env নাম প্রকাশ করছিল** → [app/api/health/route.ts](app/api/health/route.ts)-কে হালকা `{ "status": "ok" }` (`Cache-Control: no-store`) রেসপন্সে রূপান্তর করা হয়েছে (কোনো DB বা env মেটাডেটা নেই)।
2. **`/api/questions/[id]/regenerate`-এ `is_suspended` ও `maintenance_mode` চেক ছিল না** → [app/api/questions/[id]/regenerate/route.ts](app/api/questions/[id]/regenerate/route.ts)-এ `getEffectiveCostConfig()` ও `evaluateGenerationAccess()` যুক্ত করে সাসপেন্ডেড ইউজার (`403`) ও রক্ষণাবেক্ষণ মোড (`503`) ব্লক করা হয়েছে।
3. **`/api/questions/generate`-এ পার-ইউজার রেট-লিমিটার ছিল না** → [app/api/questions/generate/route.ts](app/api/questions/generate/route.ts)-এ স্লাইডিং-উইন্ডো রেট-লিমিটার (৫ মিনিটে সর্বোচ্চ ৮ রিকোয়েস্ট, `429`) যুক্ত করা হয়েছে।
4. **`next.config.ts`-এ HTTP সিকিউরিটি হেডার ও `poweredByHeader: false` ছিল না** → [next.config.ts](next.config.ts)-এ `poweredByHeader: false` এবং `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=()` যুক্ত করা হয়েছে।

### Low ইস্যু (২টি পাওয়া গেছে → ফিক্স ও নোট)
1. **`.gitignore`-এ `!.env.example` ও `!.env.production.example` এক্সেপশন ছিল না** → [.gitignore](.gitignore)-এ যুক্ত করা হয়েছে।
2. **লোকাল ফোল্ডারটি এখনো Git রিপোজিটরি নয়** → VPS-এ পুশ করার আগে `git init` করে `git status` দেখে নিশ্চিত হবেন `.env.local` বা কোনো টেস্ট `.docx`/`.pdf` স্টেজ হচ্ছে না।

---

## (খ) Supabase SQL Editor-এ ম্যানুয়ালি চালানোর নির্দেশনা
- প্রোডাকশনে যাওয়ার আগে Supabase SQL Editor-এ একবার রান করতে হবে:
  - [supabase/migrations/20261225_admin_and_pricing.sql](supabase/migrations/20261225_admin_and_pricing.sql)
- এতে ইতিমধ্যেই নিচের সব সুরক্ষা যুক্ত আছে (আলাদা প্যাচ SQL দরকার নেই):
  - `protect_profile_sensitive_columns` ট্রিগার (`authenticated` ইউজার কখনো নিজের `role`, `is_suspended`, `plan`, `plan_slug`, `monthly_credits_*`, `bonus_credits` বদলাতে পারবে না)।
  - `approve_payment_request` ও `adjust_user_credits` অ্যাটমিক `FOR UPDATE` RPC (`REVOKE ALL FROM PUBLIC, anon, authenticated; GRANT EXECUTE TO service_role`)।
  - `UPPER(TRIM(trx_id))` (`WHERE status IN ('pending', 'approved')`) partial unique index।
  - `pricing_plans`, `payment_requests`, `credit_ledger`, `app_settings`, `admin_audit_logs`, `generation_logs`-এ কঠোর RLS পলিসি।
- মাইগ্রেশনের শেষে কমেন্টে দেওয়া `UPDATE public.profiles SET role = 'admin' ...` কমান্ডে `YOUR_EMAIL_HERE` বদলে নিজের ইমেইল দিয়ে প্রথম অ্যাডমিন সেট করবেন।

---

## (গ) প্রি-ফ্লাইট ভেরিফিকেশন ও বিল্ড ফলাফল
| চেক / স্ক্রিপ্ট | ফলাফল | বিস্তারিত |
| --- | --- | --- |
| `scripts/verify-all.ts` | **PASS (21/21)** | স্ক্রিপ্ট গার্ড, LaTeX, ডায়াগ্রাম, SQL/table লিক, 503 ফলব্যাক |
| `scripts/verify-bijoy.ts` | **PASS** | ০ লিকড Unicode, ০ কাঁচা `_`/`\latex`/`^n`, ৪-স্লট `SutonnyMJ` |
| `scripts/verify-booklet.ts` | **PASS** | MCQ ফ্ল্যাট A4 Portrait ২-কলাম (ভাঁজ ছাড়া); CQ `a4_fold` পাতা-১ ৯৪% (Q1–Q4), `0 <w:u>`, `0 <w:pBdr>`, `833 <w:noProof/>` |
| `scripts/verify-converter.ts` | **PASS (13/13)** | `SutonnyMJ` লাইভ প্রিভিউ, পেস্ট সিকিউরিটি, TSV টেবিল, `public/`-এ ০ `.ttf`/`.otf` |
| `scripts/verify-admin-pricing.ts` | **PASS (5/5)** | TrxID নরম্যালাইজেশন, দাম-টেম্পারিং প্রতিরোধ, RBAC/সাসপেন্ড গার্ড, SQL চেক |
| `npx tsc --noEmit` | **PASS** | ০ TypeScript এরর |
| `npm run lint` | **PASS** | ০ ESLint এরর |
| `npm run build` | **PASS** | Next.js 16.5.3 Turbopack (`standalone`), ২৪/২৪ রুট ক্লিন বিল্ড |
| Docker (`docker build`) | **নোট** | CLI (`29.10.1`) ইনস্টল আছে, তবে লোকাল Windows-এ Docker Desktop daemon বন্ধ থাকায় লোকাল `docker build` চালানো যায়নি; VPS-এ `DEPLOYMENT_GUIDE.md` অনুযায়ী রান করবেন |

---

## (ঘ) নতুন তৈরি ও পরিবর্তিত ফাইলসমূহ
- **পরিবর্তিত:**
  - `next.config.ts` (`poweredByHeader: false`, HTTP সিকিউরিটি হেডার, `output: "standalone"`)
  - `app/api/health/route.ts` (হালকা `{ status: "ok" }`)
  - `app/api/questions/generate/route.ts` (পার-ইউজার রেট-লিমিটার)
  - `app/api/questions/[id]/regenerate/route.ts` (`is_suspended` ও `maintenance_mode` গার্ড)
  - `.gitignore` (`!.env.example`, `!.env.production.example`)
- **নতুন তৈরি:**
  - `.dockerignore`
  - `Dockerfile` (মাল্টি-স্টেজ `node:22-alpine`, নন-রুট `nextjs`, `/api/health` HEALTHCHECK, কোনো সার্ভার secret ARG নেই)
  - `docker-compose.yml` (`127.0.0.1:3000:3000`, `env_file: .env.production`, মেমোরি লিমিট `1024m`)
  - `Caddyfile.example` (অটো-HTTPS + Cloudflare `Full (strict)` সামঞ্জস্যপূর্ণ)
  - `.env.production.example` (শুধু খালি প্লেসহোল্ডার কী)
  - `DEPLOYMENT_GUIDE.md` (বাংলায় ধাপে ধাপে VPS + Docker + Cloudflare + Supabase গাইড)
  - `SECURITY_DEPLOYMENT_REPORT.md` (এই রিপোর্ট)
