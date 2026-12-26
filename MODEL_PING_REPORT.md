# AI মডেল হেলথ ও পিং রিপোর্ট

**তারিখ:** ২৫ ডিসেম্বর ২০২৬  
**প্রজেক্ট:** `hsc-qbuilder`  
**টেস্ট পদ্ধতি:** `/models` তালিকা থেকে টেক্সট-জেনারেশন মডেলগুলো নিয়ে ৩০ সেকেন্ড টাইমআউটে `Return JSON: {"ok":true}` রিড-অনলি পিং (কোনো API কী বা secret ছাড়া)।

---

## ১. পিং ফলাফল (`HTTP 200` ও দ্রুততম মডেলগুলো ওপরে)

| Model ID | HTTP Status | Latency (ms) | Result / Error |
| :--- | :--- | ---: | :--- |
| **`gemini-flash-lite-latest`** | **HTTP 200** | **2884** | `OK: {"ok":true}` |
| **`gemini-3.1-flash-lite-preview`** | **HTTP 200** | **3111** | `OK: {"ok":true}` |
| **`gemini-3.5-flash-lite`** | **HTTP 200** | **5394** | `OK: {"ok":true}` |
| **`gemini-3.1-flash-lite`** | **HTTP 200** | **8664** | `OK: {"ok":true}` |
| **`gemini-3-flash-preview`** | **HTTP 200** | **11846** | `OK` (`max_tokens: 32`-এ আংশিক কাটা) |
| `gemma-4-31b-it` | HTTP 503 | 1057 | High demand (অস্থায়ী চাপ) |
| `gemma-4-26b-a4b-it` | HTTP 503 | 1145 | High demand (অস্থায়ী চাপ) |
| `gemini-flash-latest` | HTTP 503 | 3178 | High demand (অস্থায়ী চাপ) |
| `gemini-3.1-pro-preview` | HTTP 429 | 443 | Quota exceeded |
| `gemini-pro-latest` | HTTP 429 | 395 | Quota exceeded |
| `gemini-2.5-flash-lite` | HTTP 404 | 379 | No longer available to new users |
| `gemini-2.5-flash` | HTTP 404 | 412 | No longer available to new users |
| `gemini-2.5-pro` | HTTP 404 | 433 | No longer available to new users |
| `gemini-3.6-flash` | TIMEOUT (30s) | 30019 | Timed out after 30000ms |
| `gemini-3.8-flash` | TIMEOUT (30s) | 30017 | Timed out after 30000ms |
| `gemini-3.5-flash` | TIMEOUT (30s) | 30019 | Timed out after 30000ms |

---

## ২. `.env.local`-এর জন্য সুপারিশকৃত মডেল কনফিগারেশন

```env
AI_MODEL_CHEAP=gemini-3.1-flash-lite-preview
AI_MODEL_FALLBACK=gemini-3.5-flash-lite
AI_MODEL_VERIFY=gemini-3-flash-preview
```

> **নোট:** বিকল্প হিসেবে সবচেয়ে দ্রুত রেসপন্সের জন্য `AI_MODEL_CHEAP=gemini-flash-lite-latest` এবং `AI_MODEL_VERIFY=gemini-3.5-flash-lite` ব্যবহার করা যাবে।
