# সর্বশেষ আপডেট (Supabase স্কিমা ফিক্স ও ডায়াগনস্টিক লগিং)

## সমস্যার কারণ
`/api/questions/generate` রুট থেকে ডেটাবেজে প্রশ্নপত্র সংরক্ষণের সময় `question_sets` এবং `questions` টেবিলের আসল Supabase কলাম নামের সাথে কোডের ইনসার্ট/সিলেক্ট কলাম নামের অমিল ছিল।

## কী কী ঠিক করা হয়েছে

### ১. `question_sets` টেবিল কলাম মিলানো
- **আগের অমিল**: `institute_name`, `generation_mode`, `config_json`
- **সংশোধিত কলাম**: `user_id`, `title`, `subject_group`, `paper_subject`, `chapter_topic`, `programming_lang`, `format_type`, `duration_minutes`, `total_marks`, `settings_json`
- `institute_name` এখন `settings_json` এবং `profiles` টেবিল থেকে পড়া হয়।

### ২. `questions` টেবিল কলাম মিলানো
- **আগের অমিল**: `question_set_id`, `order_index`, `programming_lang`
- **সংশোধিত কলাম**: `set_id`, `user_id`, `position`, `question_type`, `difficulty_tier`, `style_tag`, `sub_difficulty_json`, `stimulus_text`, `stimulus_meta`, `prompt_data`, `answer_data`, `source_cache_id`, `verification_status`, `verification_notes`

### ৩. সার্ভার এরর লগিং ও ডেভ-মোড ডায়াগনস্টিক
- Supabase এররের `code`, `message`, `details`, `hint` সার্ভার কনসোলে লগ করা হয়েছে (কোনো API কী বা secret ছাড়া)।
- `process.env.NODE_ENV !== 'production'` হলে API রেসপন্সের এরর মেসেজেও `[code: message]` যুক্ত হয়ে আসে।

### ৪. আপডেট হওয়া ফাইলসমূহ
- `app/api/questions/generate/route.ts`
- `app/api/questions/[id]/regenerate/route.ts`
- `app/api/questions/[id]/route.ts`
- `app/dashboard/sets/[id]/page.tsx`
- `app/dashboard/sets/[id]/question-set-viewer.tsx`

### ৫. যাচাই ফলাফল
- `npm run build`: সফল (কোনো TypeScript বা বিল্ড এরর নেই)
- `npm run lint`: সফল (কোনো এরর বা ওয়ার্নিং নেই)
