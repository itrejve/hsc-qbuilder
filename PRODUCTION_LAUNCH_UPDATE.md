# HSC প্রশ্ন বিল্ডার — প্রোডাকশন লঞ্চ আপডেট (Admin Panel, Pricing, Billing, Security & Docker/VPS)

তারিখ: ২০২৬-১২-২৫  
প্রজেক্ট: `hsc-qbuilder` (Next.js 16.5.3 Turbopack + Supabase + Tailwind CSS + Docker + Caddy + Cloudflare)

---

## ১. অ্যাডমিন প্যানেল, ডাইনামিক প্রাইসিং ও ম্যানুয়াল বিলিং
- **Supabase SQL মাইগ্রেশন (Idempotent):**
  - `supabase/migrations/20261225_admin_and_pricing.sql`
  - বিদ্যমান `public.profiles` অপরিবর্তিত রেখে `role`, `is_suspended`, `plan_slug` যোগ করা হয়েছে।
  - নতুন টেবিল: `pricing_plans` (ডিফল্ট ৪টি প্যাকেজ সিড), `payment_requests` (`UPPER(TRIM(trx_id))` partial unique index সহ), `credit_ledger`, `app_settings`, `admin_audit_logs`, `generation_logs`।
  - অ্যাটমিক `FOR UPDATE` RPC (`service_role`-এ সীমাবদ্ধ): `approve_payment_request` ও `adjust_user_credits`।
  - `protect_profile_sensitive_columns` ট্রিগার + কঠোর RLS পলিসি (সাধারণ ইউজার নিজের `role`, `is_suspended`, `plan`, বা ক্রেডিট বদলাতে পারবে না)।
- **পাবলিক ও ইউজার পেজ:**
  - `/pricing` (`app/pricing/page.tsx`) — লাইভ `pricing_plans`, `Bijoy কনভার্টার ফ্রি (০ ক্রেডিট)` হাইলাইট ও FAQ।
  - `/dashboard/billing` (`app/dashboard/billing/page.tsx`, `components/billing-client.tsx`) — বর্তমান প্ল্যান, অবশিষ্ট ক্রেডিট, bKash/Nagad/Rocket টপ-আপ ফর্ম, রিকোয়েস্ট স্ট্যাটাস ও `credit_ledger` ইতিহাস।
  - `POST/GET /api/billing/requests` (`app/api/billing/requests/route.ts`) — Zod ভ্যালিডেটেড, রেট-লিমিটেড ও সার্ভার-সাইড প্রাইসিং (ক্লায়েন্টের দাম/ক্রেডিট অগ্রাহ্য করে DB থেকে আসল মান নেয়)।
- **অ্যাডমিন প্যানেল (`lib/auth/admin.ts` — `requireAdmin()` ও `requireAdminApi()` দিয়ে সুরক্ষিত):**
  - `/admin` — ওভারভিউ KPI ও বিষয়ভিত্তিক ব্রেকডাউন।
  - `/admin/payments` + `POST /api/admin/payments/[id]` — Pending/Approved/Rejected ফিল্টার, TrxID সার্চ, অ্যাটমিক অনুমোদন/প্রত্যাখ্যান।
  - `/admin/users` + `POST /api/admin/users/[id]/credits` + `POST /api/admin/users/[id]/suspend` — `+/-` ক্রেডিট সমন্বয় (কারণসহ) ও সাসপেন্ড/চালু (নিজেকে সাসপেন্ড ব্লকড)।
  - `/admin/pricing` + `PATCH /api/admin/pricing` + `PATCH /api/admin/settings` — প্যাকেজ, bKash/Nagad/Rocket নম্বর, ক্রেডিট খরচ ও `maintenance_mode` এডিট।
  - `/admin/logs` — সাম্প্রতিক `generation_logs` ও `admin_audit_logs` (কোনো secret ছাড়া)।

---

## ২. সিকিউরিটি অডিট ও হার্ডেনিং
- **High ইস্যু:** ০টি।
- **Medium ফিক্স (৪টি):**
  1. `app/api/health/route.ts` — অভ্যন্তরীণ env নাম সরিয়ে কেবল `{ "status": "ok" }` (`Cache-Control: no-store`) রাখা হয়েছে।
  2. `app/api/questions/[id]/regenerate/route.ts` — `is_suspended` (`403`) ও `maintenance_mode` (`503`) গার্ড যুক্ত হয়েছে।
  3. `app/api/questions/generate/route.ts` — পার-ইউজার রেট-লিমিটার (৫ মিনিটে সর্বোচ্চ ৮ রিকোয়েস্ট, `429`), `is_suspended` (`403`), `maintenance_mode` (`503`), লাইভ `app_settings` ক্রেডিট খরচ ও `generation_logs` যুক্ত হয়েছে।
  4. `next.config.ts` — `output: "standalone"`, `poweredByHeader: false` এবং নিরাপদ HTTP হেডার (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy`) যুক্ত হয়েছে।
- **Low ফিক্স:** `.gitignore`-এ `!.env.example` ও `!.env.production.example` যোগ করা হয়েছে।

---

## ৩. প্রোডাকশন Docker, Caddy ও VPS কনফিগারেশন
- `.dockerignore` — `.env*`, `.git`, `node_modules`, `.next`, টেস্ট আউটপুট (`.docx`/`.pdf`/`.png`) ও `scripts/` বাদ।
- `Dockerfile` — মাল্টি-স্টেজ `node:22-alpine`, নন-রুট ইউজার `nextjs`, `/api/health` HEALTHCHECK, কেবল `NEXT_PUBLIC_*` build-time ARG (কোনো সার্ভার secret ARG/ENV নেই)।
- `docker-compose.yml` — `restart: unless-stopped`, `env_file: .env.production`, পোর্ট `127.0.0.1:3000:3000`, মেমোরি লিমিট `1024m`।
- `Caddyfile.example` — অটো-HTTPS রিভার্স প্রক্সি (Cloudflare `Full (strict)` সামঞ্জস্যপূর্ণ)।
- `.env.production.example` — কেবল খালি প্লেসহোল্ডার কী নামসহ।
- `DEPLOYMENT_GUIDE.md` — বাংলায় ধাপে ধাপে VPS ফায়ারওয়াল, Docker, Caddy, Cloudflare ও Supabase Auth সেটআপ গাইড।
- `SECURITY_DEPLOYMENT_REPORT.md` — বিস্তারিত অডিট ও ভেরিফিকেশন রিপোর্ট।

---

## ৪. ভেরিফিকেশন ও বিল্ড ফলাফল
- `npx tsx scripts/verify-all.ts` — **২১/২১ PASS**
- `npx tsx scripts/verify-bijoy.ts` — **PASS** (০ লিকড Unicode, ০ কাঁচা `\latex`/`^n`)
- `npx tsx scripts/verify-booklet.ts` — **PASS** (MCQ ফ্ল্যাট A4 Portrait ২-কলাম; CQ `a4_fold` পাতা-১ ৯৪% Q1–Q4, `0 <w:u>`, `0 <w:pBdr>`, `833 <w:noProof/>`)
- `npx tsx scripts/verify-converter.ts` — **১৩/১৩ PASS** (`SutonnyMJ` লাইভ প্রিভিউ, পেস্ট সিকিউরিটি, TSV টেবিল, `public/`-এ ০ `.ttf`/`.otf`)
- `npx tsx scripts/verify-admin-pricing.ts` — **৫/৫ PASS**
- `npx tsc --noEmit` — **পাস (০ এরর)**
- `npm run lint` — **পাস (০ এরর)**
- `npm run build` — **পাস (২৪/২৪ রুট ক্লিন বিল্ড)**
- **Docker নোট:** লোকাল Windows-এ Docker Desktop daemon বন্ধ থাকায় লোকাল `docker build` চালানো যায়নি; VPS-এ `docker compose --env-file .env.production up -d --build` চালিয়ে বিল্ড ও রান করতে হবে।
