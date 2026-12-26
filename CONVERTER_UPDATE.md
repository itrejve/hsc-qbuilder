# আপডেট সারসংক্ষেপ — বাংলা → Bijoy (SutonnyMJ) স্মার্ট কনভার্টার ও পেস্ট সিকিউরিটি হার্ডেনিং

**তারিখ:** ২৫ ডিসেম্বর ২০২৬  
**প্রজেক্ট:** `hsc-qbuilder` (Next.js 16.5.3 Turbopack + Supabase + Tailwind CSS)  
**নতুন রুট:** `/dashboard/converter`

---

## ১. নতুন ফিচার: `বাংলা → Bijoy (SutonnyMJ)` কনভার্টার (`/dashboard/converter`)

- ড্যাশবোর্ড হেডারে **`Bijoy কনভার্টার`** লিংক যুক্ত করা হয়েছে (`app/dashboard/page.tsx`, `app/dashboard/converter/page.tsx`)।
- সম্পূর্ণ ক্লায়েন্ট-সাইডে চলে—কোনো AI API কল, ক্রেডিট খরচ, নতুন Supabase টেবিল, বা ভারী সার্ভার ডিপেন্ডেন্সি ছাড়াই।
- বিদ্যমান `convertBengaliToBijoy()` ও `toPlainReadableFormula()` রিইউজ করা হয়েছে (কোনো ডুপ্লিকেট কনভার্টার নেই এবং সব অডিটেড যুক্তাক্ষর `‡U÷`, `÷cKK`, `ZË¡`, `cÖviw¤¢K`, `mgwš^Z`, `m‡ev©”P`, `Kâv` অক্ষত আছে)।

### দুটি ট্যাব ও প্রধান কন্ট্রোল (`components/bangla-bijoy-converter.tsx`)
1. **টেক্সট পেস্ট করে কনভার্ট:**
   - সোর্স মোড (`অটো-শনাক্ত`, `Unicode বাংলা`, `ইতিমধ্যেই Bijoy`), ইংরেজি ফন্ট (`Times New Roman` / `Calibri` / `Arial`), ও ফন্ট সাইজ (`10pt`–`14pt`)।
   - টগল: ইংরেজি সংখ্যা → বাংলা অঙ্ক (ডিফল্ট OFF), ইংরেজি অংশ হাইলাইট (ডিফল্ট ON), `[[...]]` লক (ডিফল্ট ON), ও গণিত/LaTeX কনভার্সন (ডিফল্ট ON)।
   - ৩টি আউটপুট অ্যাকশন: **`Word-এ পেস্টের জন্য কপি (ফন্টসহ)`** (`ClipboardItem` `text/html` + `execCommand` ফলব্যাক), **`Word (.docx) ডাউনলোড — Bijoy (SutonnyMJ)`**, এবং **`প্লেইন Bijoy টেক্সট কপি`**।
2. **Word (`.docx`) ফাইল কনভার্ট (`lib/export/docx-file-converter.ts`):**
   - `jszip` দিয়ে সর্বোচ্চ ১০ MB `.docx` ফাইল ব্রাউজারেই প্রসেস করে—প্যারাগ্রাফ, হেডিং, টেবিল, বোল্ড/ইটালিক, সাইজ ও ইংরেজি অংশ অক্ষত রেখে কেবল Unicode বাংলা অংশগুলো ৪-স্লট `SutonnyMJ` + `<w:noProof/>`-এ রূপান্তর করে।
   - আগে থেকে `SutonnyMJ` থাকা রান ডাবল-কনভার্ট হয় না এবং `word/settings.xml`-এ `<w:hideSpellingErrors/>` ও `<w:hideGrammaticalErrors/>` যুক্ত হয়।

---

## ২. মিশ্র বাংলা+ইংরেজি স্মার্ট সেগমেন্টার ও ICT সুরক্ষা (`lib/export/mixed-bijoy-segmenter.ts`)

- ইনপুটকে `bijoy | latin | math | code | space | newline` রানে ভাগ করে:
  - **অক্ষত থাকে:** URL, ইমেইল, `HSC`/`HTML5`/`Python`/`C++`/`25 mL`, `|x - 5| < 3` গণিত পাইপ, রাসায়নিক সংকেত (`Na₂CO₃` → আসল `sub`), LaTeX গণিত (`$2\cos^2\theta + 3\sin\theta = 3$` → `Cambria Math`), এবং `Word-এর`/`C++-এর` হাইফেনযুক্ত শব্দের ইংরেজি অংশ।
  - **ICT কোড ও ফোল্ডার ট্রি সুরক্ষা:** ফেন্স (```` ``` ````) ছাড়া পেস্ট করা C কোড ব্লক (`#include <stdio.h>` ... `return 0; }`) এবং ফোল্ডার-ট্রি অক্ষর (`├`, `└`, `│`, `─`) স্বয়ংক্রিয়ভাবে `code` (`Consolas`) রানে থাকে; Unicode মাইনাস `−` (`U+2212`), `’`, `–`, `—` `math` (`Cambria Math`) রানে থাকে।
  - **বাংলা অংশ:** সব Unicode বাংলা, বাংলা অঙ্ক (`০–৯` → `0–9`), ও বাংলা দাঁড়ি (`।` → `|`) `SutonnyMJ` রানে কনভার্ট হয়।

---

## ৩. ওয়েবপেজ পেস্ট সিকিউরিটি হার্ডেনিং (`lib/export/rich-font-parser.ts`)

- ওয়েবপেজ (যেমন ChatGPT) থেকে কপি করে পেস্ট করার সময় লুকানো `<script>` (`window.__reactRouterContext`, `streamController.enqueue`, `"accessToken":`, `"statsigPayload":`) এবং screen-reader হিডেন টেক্সট (`To pick up a draggable item...`) যাতে কনভার্টারে ঢুকতে না পারে সেজন্য:
  - `parseRichClipboardHtml()`-এ টেক্সট পড়ার আগেই `script`, `style`, `noscript`, `template`, `head`, `title`, `meta`, `link`, `svg`, `iframe`, `object`, `embed`, `canvas`, `[hidden]`, `[aria-hidden="true"]`, `.sr-only`, `.screen-reader-only` এবং `display: none` / `visibility: hidden` / `opacity: 0` এলিমেন্ট `remove()` করা হয়।
  - `htmlHasExplicitAnsiOrBijoyFont()` দিয়ে `onPaste`-এ **`text/plain`-কে অগ্রাধিকার** দেওয়া হয়েছে (কেবল HTML-এ `SutonnyMJ`/ANSI ফন্টের স্পষ্ট চিহ্ন থাকলেই HTML রান পার্সার চলে)।
  - `stripWebPasteArtifacts()` সেফটি ফিল্টার লুকানো স্ক্রিপ্ট/সেশন ডেটা বাদ দিয়ে (কোনো অংশ লগ বা `localStorage`-এ সেভ না করে) পরিষ্কার বাংলা সতর্কবার্তা দেখায়।

---

## ৪. যাচাই ফলাফল

- `npx tsx scripts/verify-converter.ts` — **৭/৭টি** টেস্ট পাস (মিশ্র বাংলা+ইংরেজি+Na₂CO₃+URL+ইমেইল, `|x - 5| < 3` বনাম বাংলা `।` ও LaTeX, `Word-এর`/`C++-এর`, অডিটেড যুক্তাক্ষর, `<script>`/`accessToken`/`display:none`/`sr-only` স্ট্রিপিং, আনফেন্সড C কোড + `├── pages/` + `−12 ও +19`, এবং সিন্থেটিক মিশ্র `.docx` কনভার্সন)।
- `npx tsc --noEmit` — কোনো TypeScript এরর নেই।
- `npm run lint` — কোনো ESLint এরর বা ওয়ার্নিং ছাড়াই পাস।
- `npm run build` — Next.js 16.5.3 (Turbopack) প্রোডাকশন বিল্ড কোনো এরর ছাড়াই পাস।
