# সর্বশেষ আপডেট সারসংক্ষেপ — লোডিং হ্যাং ফিক্স, AI টাইমআউট বাজেট ও ফলব্যাক রেজিলিয়েন্স

**তারিখ:** ২৫ ডিসেম্বর ২০২৬  
**প্রজেক্ট:** `hsc-qbuilder` (Next.js 16.5.3 Turbopack + Supabase + Tailwind CSS + KaTeX `mhchem`)

---

## ১. সমস্যা ও আসল কারণ (Root Cause)

`উচ্চতর গণিত ২য় পত্র` (৮টি CQ, `chapter 1 theke chapter 10`) জেনারেট করার সময় পেজটি দীর্ঘক্ষণ **Loading** অবস্থায় আটকে থাকছিল। তদন্তে যা পাওয়া গেছে:

1. **নরম্যালাইজার ও পার্সার সম্পূর্ণ স্বাভাবিক:** `chapter 1 theke chapter 10` + `vhapter 9 the kono co hobe na` + জটিল Higher Math LaTeX (`\begin{pmatrix}`, `\int`, `\frac`, `\bar{A}`) স্ট্রেস টেস্ট মাত্র **৯ms**-এ সম্পন্ন হয়েছে—কোনো অসীম লুপ বা regex backtracking ছিল না।
2. **মূল কারণ — AI মডেল টাইমআউট ও অতিরিক্ত রিট্রাই সময়:**
   - আগের `lib/ai/client.ts`-এ প্রতিটি `fetch`-এর টাইমআউট ছিল `60s` এবং ৩ বার রিট্রাই (`3s → 6s → 12s`) থাকায় একটি ব্যাচেই **~৪.৩ মিনিট** আটকে যেত।
   - `AbortError` (টাইমআউট) হলে ফলব্যাক মডেলে সুইচ না হয়ে সরাসরি এরর থ্রো করত।
   - ফ্রন্টএন্ড `fetch`-এ কোনো `AbortController` না থাকায় নেটওয়ার্ক/সার্ভার আটকে গেলে UI চিরকাল Loading দেখাত।

### `.env.local`-এর মডেল পিং ফলাফল (কোনো secret ছাড়া)
| এনভায়রনমেন্ট কী | কনফিগার করা মডেল | পিং স্ট্যাটাস | সময় |
| :--- | :--- | :--- | :--- |
| `AI_MODEL_CHEAP` | `gemini-3.6-flash` | Timeout (`AbortError`) | `15022ms` |
| `AI_MODEL_FALLBACK` | `gemini-3.8-flash` | HTTP `503` (High demand) | `3347ms` |
| `AI_MODEL_VERIFY` | `gemini-3.8-flash` | HTTP `503` (High demand) | `5256ms` |

> **পরামর্শ:** `.env.local`-এ `AI_MODEL_CHEAP` ও `AI_MODEL_FALLBACK` হিসেবে কম লোডের সচল মডেল (যেমন `gemini-2.5-flash` বা `gemini-2.5-flash-lite`) ব্যবহার করলে ৮টি CQ দ্রুত জেনারেট হবে।

---

## ২. কী কী পরিবর্তন করা হয়েছে

### ক) AI ক্লায়েন্ট টাইমআউট, দ্রুত রিট্রাই ও ফলব্যাক (`lib/ai/client.ts`)
- প্রতিটি একক AI `fetch` কলে `AbortController` টাইমআউট **`35000ms` (35 সেকেন্ড)** এবং সর্বোচ্চ **`45000ms`** সীমা নির্ধারণ করা হয়েছে।
- `503`, `429`, `500`, `502`, `504` অথবা টাইমআউট (`AbortError`) এলে প্রতি মডেলে সর্বোচ্চ **১টি দ্রুত রিট্রাই (`2s` + jitter)** চালিয়েই সরাসরি `AI_MODEL_FALLBACK` (না থাকলে ভিন্ন `AI_MODEL_VERIFY`)-এ সুইচ করবে।
- সামগ্রিক `deadlineMs` (`180s`) এনফোর্স করা হয়েছে—সময় শেষ হলে অনির্দিষ্টকাল না ঝুলে পরিষ্কার বাংলা HTTP `504` এরর রিটার্ন করবে।

### খ) পাইপলাইন ও API রুট বাজেট এবং প্রগ্রেস লগ (`lib/ai/pipeline.ts`, `app/api/questions/generate/route.ts`)
- পুরো API রিকোয়েস্টের জন্য **`180s` (৩ মিনিট)** সামগ্রিক টাইম বাজেট যুক্ত করা হয়েছে। সময় পেরোলে কোনো ফাঁকা `question_sets` রো সেভ হয় না (বা রোলব্যাক হয়) এবং ইউজারের ক্রেডিট কাটা হয় না।
- `MAX_HEAL_PASSES` কমিয়ে **`1`** করা হয়েছে যাতে বড় ৮টি CQ সেটে Refine লুপ অযথা সময় না নেয়।
- সার্ভার কনসোলে secret-মুক্ত টাইমস্ট্যাম্প প্রগ্রেস লগ যোগ করা হয়েছে:
  - `[gen] start`
  - `[gen] batch i/n draft model=...`
  - `[gen] batch i/n done in Xms`
  - `[gen] verify ...` / `[gen] refine ...`
  - `[gen] normalize/validate done`
  - `[gen] db insert done`

### গ) ফ্রন্টএন্ড অসীম লোডিং প্রতিরোধ (`app/dashboard/new/question-builder-form.tsx`)
- সাবমিট `fetch`-এ ক্লায়েন্ট-সাইড `AbortController` (**`190s`**) যুক্ত করা হয়েছে।
- নন-OK বা নন-JSON রেসপন্স (যেমন HTTP 504) এলেও পরিষ্কার বাংলা এরর মেসেজ দেখাবে এবং `finally` ব্লকে `setIsGenerating(false)` নিশ্চিত করা হয়েছে।
- লোডিং চলাকালীন ইউজারের জন্য লাইভ স্ট্যাটাস ব্যানার যুক্ত করা হয়েছে:  
  *"প্রশ্নপত্র তৈরি হচ্ছে (বড় ৮টি CQ সেটে সাধারণত ৩০–৯০ সেকেন্ড লাগতে পারে)..."*

### ঘ) নরম্যালাইজার লুপ ও রেজেক্স হার্ডেনিং (`lib/content/normalize.ts`)
- `normalizeMathAndChem`-এর `while` লুপে `maxLoops` ইটারেশন গার্ড ও ইনডেক্স অগ্রসর নিশ্চিত করা হয়েছে।
- বুলিয়ান ওভারবার রেজেক্স চালানোর আগে দ্রুত substring pre-check (`\bar{`, `\overline{`, `\vec{`, `\hat{`) যুক্ত করা হয়েছে যাতে দীর্ঘ প্যারাগ্রাফে কোনো backtracking না হয়।

---

## ৩. যাচাই ফলাফল

- `npx tsx scripts/verify-all.ts` — **১৮/১৮টি** রিগ্রেশন টেস্ট পাস।
- `npx tsc --noEmit` — কোনো TypeScript এরর নেই।
- `npm run lint` — কোনো ESLint এরর বা ওয়ার্নিং ছাড়াই পাস।
- `npm run build` — Next.js 16.5.3 (Turbopack) প্রোডাকশন বিল্ড কোনো এরর ছাড়াই পাস।
