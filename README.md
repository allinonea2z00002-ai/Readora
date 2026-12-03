# READORA — রিডোরা

**প্রতিটি পাতায়, নতুন এক জগৎ।**

READORA একটি প্রিমিয়াম ডিজিটাল বই পড়ার প্ল্যাটফর্ম — বাংলা ও English বই, PDF ও EPUB রিডার, প্রিমিয়াম মেম্বারশিপ, ড্যাশবোর্ড আর অ্যাডমিন প্যানেল — সব এক জায়গায়।

---

## ১) READORA কী

READORA তৈরি হয়েছে এই প্রযুক্তি দিয়ে:

- **React 18 + TypeScript** — ওয়েবসাইটের মূল কোড
- **Vite** — দ্রুত development ও build করার টুল
- **Tailwind CSS** — ডিজাইন/স্টাইল করার টুল
- **Supabase** — ডেটাবেস, লগইন (Authentication), ফাইল রাখার জায়গা (Storage) আর সার্ভারের কাজ (Edge Functions) — সব Supabase-এ
- **react-router-dom** — পাতা বদলানো (হোম, লাইব্রেরি, বইয়ের পাতা, ড্যাশবোর্ড)
- **SSLCommerz** — বাংলাদেশে পেমেন্ট নেওয়ার মাধ্যম (বিকাশ, নগদ, কার্ড)

### ডেমো বনাম প্রোডাকশন

- **ডেমো** ছিল শুধু দেখানোর জন্য — কোনো আসল ডেটাবেস, লগইন বা পেমেন্ট ছিল না। বইগুলো ছিল কোডের ভেতরে লেখা নমুনা ডেটা।
- **এই প্রোডাকশন ভার্সন** আসল অ্যাপ: Supabase-এ আসল ডেটাবেস, Google দিয়ে লগইন, SSLCommerz দিয়ে আসল পেমেন্ট, আর Storage-এ আসল বইয়ের ফাইল (PDF/EPUB)।
- তবে একটা সুবিধা রাখা হয়েছে: **Supabase সেট না করলেও সাইটটি গেস্ট/ডেমো মোডে চলে** — তখন নমুনা বইগুলো দেখা যায়, কিন্তু লগইন, প্রিমিয়াম কেনা বা বই সংরক্ষণ (bookmark/reading progress) কাজ করবে না।

---

## ২) যা যা লাগবে

শুরু করার আগে এগুলো তৈরি রাখুন:

| জিনিস | কেন লাগবে | কোথায় পাবেন |
|---|---|---|
| **Node.js 18 বা তার বেশি** | প্রজেক্ট চালানো ও build করার জন্য | [nodejs.org](https://nodejs.org) থেকে LTS ভার্সন নামান |
| **GitHub অ্যাকাউন্ট** | কোড রাখা ও Vercel-এ deploy করার জন্য | [github.com](https://github.com) |
| **Supabase অ্যাকাউন্ট** | ডেটাবেস, লগইন, ফাইল Storage, Edge Functions | [supabase.com](https://supabase.com) — ফ্রি tier দিয়েই শুরু করা যায় |
| **Vercel অ্যাকাউন্ট** | ওয়েবসাইটটি ইন্টারনেটে চালু (host) করার জন্য | [vercel.com](https://vercel.com) — GitHub দিয়ে লগইন করা যায় |
| **SSLCommerz sandbox অ্যাকাউন্ট** | পেমেন্ট টেস্ট করার জন্য | [sslcommerz.com](https://sslcommerz.com) থেকে sandbox অ্যাকাউন্ট খুলুন (৯ নম্বর অংশ দেখুন) |

আপনার কম্পিউটারে **Git**-ও ইনস্টল থাকতে হবে (`git --version` লিখে দেখে নিন)।

---

## ৩) লোকালে চালানো

নিজের কম্পিউটারে সাইটটি চালাতে:

```bash
# ১. প্রজেক্টটি নামান (clone)
git clone https://github.com/<আপনার-ইউজারনেম>/readora.git
cd readora

# ২. দরকারি প্যাকেজগুলো ইনস্টল করুন
npm install

# ৩. env ফাইল বানান
cp .env.example .env
```

তারপর `.env` ফাইলটি খুলে আসল মানগুলো বসান (কোন ভ্যারিয়েবলে কী বসাতে হবে, তা `.env.example`-এর বাংলা মন্তব্যে লেখা আছে; তালিকা ৫ নম্বর অংশেও আছে)।

```bash
# ৪. development সার্ভার চালু করুন
npm run dev
```

ব্রাউজারে খুলুন: **http://localhost:5173**

> `.env` ফাইলটি কখনো GitHub-এ push করবেন না — `.gitignore`-এ এটি বাদ দেওয়া আছে। শুধু `.env.example` push হয়, যেখানে কোনো আসল secret নেই।

---

## ৪) Supabase সেটআপ ধাপে ধাপে

### ধাপ ১ — প্রজেক্ট তৈরি করুন

1. [supabase.com](https://supabase.com) → **New project** চাপুন।
2. প্রজেক্টের নাম দিন (যেমন: `readora`), একটি শক্তিশালী **Database Password** দিন (এটি কোথাও নিরাপদে লিখে রাখুন)।
3. Region হিসেবে কাছেরটি বেছে নিন (যেমন: **Singapore / Southeast Asia**)।
4. **Create new project** চাপুন — তৈরি হতে ১–২ মিনিট লাগবে।

### ধাপ ২ — ডেটাবেস টেবিল তৈরি করুন (migrations)

1. Supabase Dashboard → বাম মেনুতে **SQL Editor** খুলুন।
2. প্রথমে `supabase/migrations/001_init.sql` ফাইলের পুরো কোড কপি করে SQL Editor-এ বসিয়ে **Run** চাপুন। (এতে profiles, books, purchases, bookmarks, reading_progress ইত্যাদি টেবিল তৈরি হয়।)
3. তারপর একইভাবে `supabase/migrations/002_rls.sql` ফাইলের কোড চালান। (এতে Row Level Security চালু হয় — কে কোন ডেটা দেখতে/বদলাতে পারবে, তার নিয়ম।)
4. তারপর `supabase/migrations/003_file_path_lockdown.sql` ফাইলের কোড চালান। (এতে বইয়ের ফাইলের path (`file_path`) সাধারণ ব্যবহারকারীর কাছ থেকে লুকানো হয় — প্রিমিয়াম বইয়ের ফাইল শুধু সার্ভার দিতে পারে।)
5. তারপর ক্রমানুসারে নতুন ফিচারের migration-গুলো চালান:
   - `004_highlights_notes.sql` — হাইলাইট ও নোটের টেবিল।
   - `005_reviews_clubs.sql` — রিভিউ, ক্লাব, ক্লাব সদস্য ও আলোচনার টেবিল।
   - `006_authors.sql` — লেখক (authors), পেআউট অনুরোধ, বইয়ে `author_id` / `status` / `price_bdt` / `cover_url` কলাম।
   - `007_referrals_purchases.sql` — রেফারেল টেবিল, `profiles.referral_code`, কেনাকাটায় `item_type` (plan/book/reward) ও `book_id`।
   - `008_features2.sql` — শেলফ, ব্যাজ, পরিবার প্ল্যান, উইশলিস্ট, নোটিফিকেশন, প্রকাশনী, ফলো + অ্যাক্টিভিটি ফিড, শিশুদের বই।
   - `009_sync.sql` — সব ডিভাইসে সিঙ্ক (`user_state` টেবিল)।
   - `010_focus.sql` — ফোকাস টাইমারের সেশন (`focus_sessions`)।
   - `011_series.sql` — সিরিজ ট্র্যাকিং (`series`, বইয়ে `series_id`)।
   - `012_characters.sql` — বইয়ের চরিত্রের পরিচিতি (`characters`)।
   - `013_spoiler_reviews.sql` — রিভিউয়ে স্পয়লার চিহ্ন (`reviews.is_spoiler`)।
   - `014_features4.sql` — সারাংশ (`summaries`), কুইজ (`quizzes` + `quiz_attempts`), দুই ভাষায় পাঠ (`parallel_texts`)।

> RLS না চালালে যে কেউ ডেটাবেসের ডেটা বদলে ফেলতে পারবে — তাই `002_rls.sql` চালানো বাধ্যতামূলক।

### ধাপ ৩ — ডেমো ডেটা ঢোকান (seed)

1. SQL Editor-এ `supabase/seed.sql` ফাইলের পুরো কোড চালান।
2. এতে ১৪টি নমুনা বই, প্রিমিয়াম প্ল্যান আর নমুনা ডেটা ডেটাবেসে ঢুকবে। (ডেমো ডেটা সম্পর্কে ১৪ নম্বর অংশ দেখুন।)
3. তারপর `supabase/seed_features2.sql` চালান — পরিবার প্ল্যান (মাসিক ৳২৯৯ / বার্ষিক ৳২,৯৯৯ / লাইফটাইম ৳৯,৯৯৯), ২টি নমুনা প্রকাশনী (আলো প্রকাশনী, নদী বুকস), শিশুদের ক্যাটাগরি ও নমুনা শিশুদের বই "ছোটদের গল্পের ঝুলি" (অডিও ফাইল এখনো আপলোড হয়নি, `audio_url` খালি) ঢুকবে।

### ধাপ ৪ — Storage buckets যাচাই করুন

1. Dashboard → **Storage** খুলুন।
2. এই দুটি bucket থাকতে হবে — না থাকলে **New bucket** দিয়ে বানান:
   - **`book-files`** — **Private** bucket। বইয়ের PDF/EPUB ফাইল এখানে থাকবে। Private মানে কেউ সরাসরি ফাইল ডাউনলোড করতে পারবে না — ফাইল দেয় শুধু সার্ভার (`book-file-url` Edge Function), প্রিমিয়াম যাচাই করে; ফ্রি বইয়ের ফাইলও একই পথে আসে।
   - **`covers`** — **Public** bucket। বইয়ের কভার ছবি এখানে থাকবে। Public মানে ছবির লিংক যে কেউ খুলতে পারবে।
3. `book-files` bucket-এর policy যাচাই করুন: সরাসরি পড়ার (read) policy থাকবে না — ফাইল পড়তে পারে শুধু সার্ভার (Edge Functions, service-role key দিয়ে); আপলোড করতে পারে শুধু অ্যাডমিন।

### ধাপ ৫ — Google দিয়ে লগইন চালু করুন

1. Dashboard → **Authentication** → **Providers** খুলুন।
2. **Google** provider-টি **Enabled** করুন।
3. Google Cloud Console থেকে **Client ID** ও **Client Secret** নিয়ে এখানে বসাতে হবে:
   - [console.cloud.google.com](https://console.cloud.google.com) → নতুন প্রজেক্ট → **APIs & Services → Credentials** → **Create Credentials → OAuth client ID** (Web application)।
   - Authorized redirect URI হিসেবে বসান: `https://<আপনার-প্রজেক্ট-ref>.supabase.co/auth/v1/callback`
   - পাওয়া Client ID ও Secret Supabase-এ বসিয়ে **Save** চাপুন।
4. **Authentication → URL Configuration**-এ **Site URL** হিসেবে আপনার সাইটের ঠিকানা বসান (লোকালে `http://localhost:5173`, Vercel-এ আপনার ডোমেইন)। Redirect URLs-এ একই ঠিকানাগুলো যোগ করুন।

> Google লগইন না চালালেও ইমেইল + পাসওয়ার্ড দিয়ে লগইন/সাইনআপ কাজ করবে।

### ধাপ ৬ — Edge Functions deploy করুন

Edge Functions হলো সার্ভারের ছোট ছোট কাজ — পেমেন্ট যাচাই আর প্রিমিয়াম চালু করা এখানেই হয়। এই প্রজেক্টে চারটি ফাংশন আছে:

- **`verify-premium`** — ব্যবহারকারীর প্রিমিয়াম মেম্বারশিপ এখনো চালু আছে কি না যাচাই করে।
- **`sslcommerz-init`** — পেমেন্ট শুরু করে SSLCommerz-এর পেমেন্ট পাতার লিংক দেয় (প্ল্যান ও একক বই — দুটোই)।
- **`sslcommerz-webhook`** — পেমেন্ট শেষ হলে SSLCommerz-এর খবর পেয়ে প্রিমিয়াম চালু করে, একক বইয়ের মালিকানা দেয়, আর রেফারেল পুরস্কার (৭ দিন ফ্রি প্রিমিয়াম) দেয়।
- **`book-file-url`** — বইয়ের ফাইলের ৬০ সেকেন্ডের সাইন করা লিংক দেয় — প্রিমিয়াম যাচাই করে, অথবা বইটি আলাদা করে কেনা হয়েছে কি না দেখে। ফাইলের path কখনো ক্লায়েন্টকে দেয় না।

Deploy করতে Supabase CLI লাগবে:

```bash
# ১. Supabase CLI ইনস্টল করুন (একবারই)
npm install -g supabase

# ২. লগইন করুন (ব্রাউজারে Supabase অ্যাকাউন্টে লগইন করতে বলবে)
supabase login

# ৩. প্রজেক্টের সাথে যুক্ত করুন (প্রজেক্ট ref হলো URL-এর প্রথম অংশ)
supabase link --project-ref <আপনার-প্রজেক্ট-ref>

# ৪. চারটি ফাংশন deploy করুন
supabase functions deploy verify-premium
supabase functions deploy sslcommerz-init
supabase functions deploy sslcommerz-webhook
supabase functions deploy book-file-url
```

> **লগইনের জন্য যা লাগবে:** `supabase login` ব্রাউজারে Supabase অ্যাকাউন্টে লগইন করতে বলবে। ব্রাউজার লগইন না হলে (বা টার্মিনালে লগইন করতে চাইলে) Supabase Access Token ব্যবহার করুন: [supabase.com/dashboard/account/tokens](https://supabase.com/dashboard/account/tokens) → **Generate new token** → টোকেনটি কপি করে টার্মিনালে `SUPABASE_ACCESS_TOKEN=<টোকেন> supabase link --project-ref <আপনার-প্রজেক্ট-ref>` চালান (টোকেনটি কাউকে পাঠাবেন না, GitHub-এ বসাবেন না)। **CLI ছাড়া Dashboard দিয়ে deploy করতে চাইলে:** Dashboard → **Edge Functions** → ফাংশনের নামে নতুন ফাংশন বানিয়ে `supabase/functions/<নাম>/index.ts` ফাইলের পুরো কোড পেস্ট করুন, তারপর ধাপ ৭-এর secrets গুলো Dashboard → **Edge Functions → Secrets**-এ বসান।

### ধাপ ৭ — Edge Functions-এর secrets বসান

ফাংশনগুলো যাতে Supabase ও SSLCommerz-এর সাথে কথা বলতে পারে, তার জন্য secrets বসাতে হবে:

```bash
supabase secrets set SUPABASE_URL=https://<আপনার-প্রজেক্ট-ref>.supabase.co
supabase secrets set SUPABASE_ANON_KEY=<আপনার-anon-public-key>
supabase secrets set SUPABASE_SERVICE_ROLE_KEY=<আপনার-service-role-key>
supabase secrets set SSLCOMMERZ_STORE_ID=<আপনার-store-id>
supabase secrets set SSLCOMMERZ_STORE_PASS=<আপনার-store-password>
supabase secrets set SSLCOMMERZ_DEMO=true
# live-এ গেলে শুধু তখন: supabase secrets set SSLCOMMERZ_BASE_URL=https://securepay.sslcommerz.com
```

> `SUPABASE_SERVICE_ROLE_KEY` শুধু সার্ভার-সাইডে ব্যবহার হয় — এটি কখনো ফ্রন্টএন্ড কোডে বা `VITE_` ভ্যারিয়েবলে দেবেন না। `SUPABASE_ANON_KEY` ছাড়া `verify-premium` ও `book-file-url` চলবে না — `book-file-url/index.ts` এই key দিয়েই লগইন করা ব্যবহারকারীকে চেনে (আগে README-এর এই তালিকায় এটি বাদ গিয়েছিল)।

কোন ফাংশনের কোন secret লাগে:

| ফাংশন | লাগবে |
|---|---|
| `verify-premium` | `SUPABASE_URL`, `SUPABASE_ANON_KEY` |
| `book-file-url` | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` |
| `sslcommerz-init` | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASS`, `SSLCOMMERZ_DEMO` (+ live-এ `SSLCOMMERZ_BASE_URL`; `VITE_SITE_URL` না বসালে request-এর origin ব্যবহৃত হয়) |
| `sslcommerz-webhook` | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASS`, `SSLCOMMERZ_DEMO` (+ live-এ `SSLCOMMERZ_BASE_URL`) |

> ⚠️ `sslcommerz-webhook`-এর JWT যাচাই **বন্ধ** রাখতে হবে — SSLCommerz সার্ভার থেকে সরাসরি ডাকে, কোনো JWT পাঠায় না; JWT চালু থাকলে প্রতিটি callback 401 হয়ে যাবে। CLI দিয়ে deploy করলে ফাংশনটির `config.toml`-এ `verify_jwt = false` বসান, আর Dashboard দিয়ে deploy করলে ফাংশনের সেটিংসে JWT verification বন্ধ করুন। অন্য তিনটি ফাংশনে JWT চালুই থাকবে (লগইন করা ব্যবহারকারীই ডাকে)।

সব deploy হয়েছে কি না দেখতে: Dashboard → **Edge Functions** — চারটি ফাংশনই তালিকায় দেখা যাবে। যাচাই করতে ব্রাউজারে খুলুন `https://<আপনার-প্রজেক্ট-ref>.supabase.co/functions/v1/verify-premium` — লগইন ছাড়া `401` আসা মানেই ফাংশন চালু আছে (404 আসলে deploy হয়নি)।

---

## ৫) Env ভ্যারিয়েবল তালিকা

`.env.example` ফাইলটি দেখুন — প্রতিটি ভ্যারিয়েবলের উপরে বাংলায় লেখা আছে সেটি কী ও কোথা থেকে পাবেন। সংক্ষেপে:

| ভ্যারিয়েবল | কী | কোথা থেকে পাবেন |
|---|---|---|
| `VITE_SUPABASE_URL` | Supabase প্রজেক্টের URL | Supabase Dashboard → Project Settings → API → Project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon (public) key | Supabase Dashboard → Project Settings → API → anon public key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service_role key — **শুধু সার্ভার-সাইড, ফ্রন্টএন্ডে কখনো নয়** | Supabase Dashboard → Project Settings → API → service_role key |
| `SUPABASE_PROJECT_ID` | Supabase প্রজেক্টের ref/id | প্রজেক্ট URL-এর প্রথম অংশ |
| `VITE_SITE_URL` | সাইটের আসল ঠিকানা | লোকালে `http://localhost:5173`, Vercel-এ আপনার ডোমেইন |
| `SSLCOMMERZ_STORE_ID` | SSLCommerz স্টোর আইডি | SSLCommerz sandbox/live অ্যাকাউন্ট |
| `SSLCOMMERZ_STORE_PASS` | SSLCommerz স্টোর পাসওয়ার্ড — **secret, শুধু Edge Functions-এ** | SSLCommerz sandbox/live অ্যাকাউন্ট |
| `SSLCOMMERZ_SANDBOX` | sandbox মোড চালু আছে কি না (`true`/`false`) — পুরোনো নাম; `SSLCOMMERZ_DEMO` না থাকলে এটিই ব্যবহৃত হয় | টেস্টের সময় `true`, live-এ `false` |
| `SSLCOMMERZ_DEMO` | ডেমো/sandbox মোডের সার্ভার-সাইড সুইচ (`true` = sandbox, আসল টাকা কাটে না; `false` = live, আসল টাকা কাটে) — Edge Functions এই মান দিয়েই গেটওয়ে বেছে নেয় | টেস্টের সময় `true`, live-এ `false` |
| `SSLCOMMERZ_BASE_URL` | live SSLCommerz গেটওয়ের ঠিকানা — শুধু live মোডে লাগে (যেমন: `https://securepay.sslcommerz.com`); sandbox-এ লাগে না, না বসালে live পেমেন্ট শুরু হবে না | live-এ গেলে বসাবেন |
| `VITE_SSLCOMMERZ_DEMO` | ডেমো পেমেন্ট মোডের ক্লায়েন্ট-সাইড সুইচ (`true` হলে sandbox গেটওয়ে, আসল টাকা কাটে না; `false` হলে live গেটওয়ে) — এটি নিজে পেমেন্ট বন্ধ করে না, শুধু sandbox/live বেছে নেয়; আসল গেটওয়ে সার্ভার-সাইডে `SSLCOMMERZ_DEMO` দিয়ে ঠিক হয়, তাই দুটো মিলিয়ে বসান | আসল পেমেন্ট চালুর আগে `false` করবেন (সার্ভারের `SSLCOMMERZ_DEMO`-ও `false` করবেন) |
| `VITE_SSLCOMMERZ_BASE_URL` | live গেটওয়ের ঠিকানা (ক্লায়েন্ট-সাইড আয়না) — শুধু live মোডে লাগে; সার্ভারের `SSLCOMMERZ_BASE_URL`-এর সাথে মিলিয়ে বসান | live-এ গেলে বসাবেন |

**মনে রাখবেন:** `VITE_` দিয়ে শুরু হওয়া ভ্যারিয়েবলগুলো ব্রাউজারে দেখা যায়। তাই secret (যেমন: `SUPABASE_SERVICE_ROLE_KEY`, `SSLCOMMERZ_STORE_PASS`) কখনো `VITE_` দিয়ে শুরু করবেন না।

---

## ৬) GitHub-এ push করা

```bash
# ১. GitHub-এ নতুন repository বানান (যেমন: readora) — README ছাড়া খালি repo বানালেই ভালো
# ২. প্রজেক্ট ফোল্ডারে git চালু করুন (যদি আগে থেকে না থাকে)
git init
git add .
git commit -m "Initial commit: READORA production"

# ৩. GitHub repo-টি remote হিসেবে যুক্ত করুন
git remote add origin https://github.com/<আপনার-ইউজারনেম>/readora.git

# ৪. main branch-এ push করুন
git branch -M main
git push -u origin main
```

এরপর থেকে প্রতিবার পরিবর্তনের পর:

```bash
git add .
git commit -m "পরিবর্তনের সংক্ষিপ্ত বর্ণনা"
git push
```

> push করার আগে দেখে নিন `.env` ফাইলটি push হচ্ছে না (`git status`-এ `.env` দেখা গেলে থামুন — `.gitignore` যাচাই করুন)।

---

## ৭) Vercel-এ deploy

### সহজ উপায় — Vercel Git integration (সুপারিশ করা হয়)

1. [vercel.com](https://vercel.com) → **Add New → Project** → GitHub repo **readora** Import করুন।
2. Framework হিসেবে **Vite** নিজে থেকেই ধরা পড়বে।
3. **Environment Variables** অংশে `.env.example`-এর ভ্যারিয়েবলগুলোর আসল মান বসান — কমপক্ষে `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_SITE_URL` (আপনার Vercel ঠিকানা), আর `VITE_SSLCOMMERZ_DEMO` (live-এ গেলে `false` + `VITE_SSLCOMMERZ_BASE_URL`-ও বসাবেন)। মনে রাখবেন: পেমেন্টের আসল গেটওয়ে সার্ভার-সাইডে `SSLCOMMERZ_DEMO` secret দিয়ে ঠিক হয় — ক্লায়েন্টের `VITE_SSLCOMMERZ_DEMO` আর সার্ভারের মান মিলিয়ে বসান, না মিললে সার্ভারের মানই জিতবে।
4. **Deploy** চাপুন। কয়েক মিনিটের মধ্যে সাইট চালু হবে — ঠিকানা হবে `https://readora.vercel.app`-এর মতো।
5. এরপর থেকে GitHub-এর `main` branch-এ push করলেই Vercel নিজে থেকে নতুন করে deploy করে দেবে।

### বিকল্প উপায় — GitHub Actions দিয়ে deploy

`.github/workflows/deploy.yml` ফাইলটি `main` branch-এ push হলে GitHub Actions দিয়ে Vercel-এ deploy করে। এর জন্য GitHub repo-তে এই তিনটি secret বসাতে হবে (repo → **Settings → Secrets and variables → Actions → New repository secret**):

- `VERCEL_TOKEN` — Vercel Dashboard → Account Settings → Tokens থেকে বানান।
- `VERCEL_ORG_ID` — Vercel প্রজেক্টের `.vercel/project.json` ফাইলে পাবেন (একবার Vercel CLI দিয়ে লিংক করলে তৈরি হয়)।
- `VERCEL_PROJECT_ID` — একই ফাইলে পাবেন।

> দুটি উপায় একসাথে চালু করবেন না — Git integration চালু থাকলে deploy workflow-টি বন্ধ রাখুন, নইলে একই push-এ দুবার deploy হবে।

---

## ৮) ডোমেইন যুক্ত করা

নিজের ডোমেইন (যেমন: `readora.com.bd`) যুক্ত করতে:

1. Vercel Dashboard → আপনার প্রজেক্ট → **Settings → Domains** → ডোমেইনটি লিখে **Add** চাপুন।
2. Vercel যে DNS রেকর্ড দেখাবে, সেটি আপনার ডোমেইন যেখান থেকে কেনা (registrar/DNS provider) সেখানে বসান:
   - সাধারণত একটি **A রেকর্ড** (`@` → `76.76.21.21`) অথবা **CNAME রেকর্ড** (`www` → `cname.vercel-dns.com`) বসাতে হয় — Vercel ঠিক কোনটি লাগবে, তা দেখিয়ে দেবে।
3. DNS ছড়াতে (propagate হতে) কয়েক মিনিট থেকে কয়েক ঘণ্টা লাগতে পারে। Vercel Domains পাতায় **Valid Configuration** দেখালে বুঝবেন কাজ হয়েছে।
4. ডোমেইন বদলালে এগুলোও আপডেট করুন:
   - Vercel-এর env var `VITE_SITE_URL` → নতুন ডোমেইন (তারপর Redeploy করুন)।
   - Supabase Dashboard → Authentication → URL Configuration → **Site URL** → নতুন ডোমেইন।
   - `public/sitemap.xml` ও `public/robots.txt`-এর `readora.vercel.app` ঠিকানা → নতুন ডোমেইন।

---

## ৯) SSLCommerz sandbox keys

### Sandbox অ্যাকাউন্ট খোলা

1. [sslcommerz.com](https://sslcommerz.com)-এ গিয়ে **sandbox অ্যাকাউন্ট** খুলুন (ব্যবসার তথ্য দিয়ে আবেদন করতে হয়; অনুমোদন পেতে কিছু সময় লাগতে পারে)।
2. লগইন করে Dashboard থেকে **Store ID** ও **Store Password** পাবেন — এগুলোই `SSLCOMMERZ_STORE_ID` ও `SSLCOMMERZ_STORE_PASS`।
3. Sandbox-এ পেমেন্ট টেস্ট করার জন্য SSLCommerz টেস্ট কার্ড/বিকাশ নম্বর দেয় — আসল টাকা কাটে না।

### Sandbox থেকে live-এ যাওয়া

Live (আসল) পেমেন্ট চালু করতে হলে:

1. SSLCommerz-এর সাথে **live মার্চেন্ট চুক্তি** সম্পূর্ণ করতে হবে (ব্যবসার কাগজপত্র, ব্যাংক অ্যাকাউন্ট যাচাই)।
2. Live অ্যাকাউন্ট থেকে নতুন **Store ID** ও **Store Password** পাবেন — sandbox-এর key live-এ চলবে না।
3. তখন বদলাতে হবে:
   - Edge Functions-এর secrets: `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASS`, `SSLCOMMERZ_DEMO=false` (আগের `SSLCOMMERZ_SANDBOX=false`-ও চলবে, তবে `SSLCOMMERZ_DEMO` সেট থাকলে সেটিই ধরা হয়) আর `SSLCOMMERZ_BASE_URL=https://securepay.sslcommerz.com` (আবার deploy করতে হবে না, শুধু secrets আপডেট করলেই হবে)। `SSLCOMMERZ_BASE_URL` না বসালে live পেমেন্ট শুরু হবে না — live ঠিকানা কোডে লেখা থাকে না।
   - Vercel env var: `VITE_SSLCOMMERZ_DEMO=false` আর `VITE_SSLCOMMERZ_BASE_URL=https://securepay.sslcommerz.com` (তারপর Redeploy)।
4. Live-এ যাওয়ার আগে sandbox-এ পুরো পেমেন্ট প্রবাহ একবার শেষ থেকে শুরু পর্যন্ত টেস্ট করুন: পেমেন্ট শুরু → সফল পেমেন্ট → webhook → প্রিমিয়াম চালু → ড্যাশবোর্ডে দেখা যাচ্ছে কি না।

---

## ১০) প্রথম অ্যাডমিন বানানো

অ্যাডমিন প্যানেল ব্যবহার করতে প্রথমে একজন ব্যবহারকারীকে অ্যাডমিন বানাতে হবে:

1. প্রথমে সাইটে গিয়ে Google বা ইমেইল দিয়ে **সাইনআপ/লগইন** করুন (যে অ্যাকাউন্টটি অ্যাডমিন হবে)।
2. Supabase Dashboard → **Authentication → Users** খুলে সেই ব্যবহারকারীর **UUID** (id) কপি করুন।
3. **SQL Editor**-এ এই SQL চালান (UUID-টি আপনার কপি করা মান দিয়ে বদলান):

```sql
update public.profiles set role = 'admin' where id = '<auth user uuid>';
```

4. এরপর সেই অ্যাকাউন্ট দিয়ে লগইন করলে অ্যাডমিন প্যানেল খুলবে — সেখান থেকে বই যোগ করা, প্রিমিয়াম প্ল্যান বদলানো আর ব্যবহারকারী দেখা যাবে।

> শুধু বিশ্বস্ত মানুষকে অ্যাডমিন বানাবেন। অ্যাডমিন বই আপলোড করতে পারে, প্ল্যান বদলাতে পারে ও ব্যবহারকারীর ডেটা দেখতে পারে।

---

## ১১) প্রজেক্ট স্ট্রাকচার

```
readora/
├── public/                     # সরাসরি পরিবেশন করা ফাইল (robots.txt, sitemap.xml)
├── src/
│   ├── main.tsx                # অ্যাপের প্রবেশপথ (entry point)
│   ├── App.tsx                 # রাউটার ও মূল লেআউট
│   ├── index.css               # Tailwind + গ্লোবাল স্টাইল, থিম
│   ├── vite-env.d.ts           # Vite-এর TypeScript ঘোষণা
│   ├── components/             # পুনঃব্যবহারযোগ্য কম্পোনেন্ট (ThemeArt: থিমের আর্ট)
│   ├── contexts/               # React context (Auth, Theme ইত্যাদি)
│   ├── data/                   # ডেমো/নমুনা ডেটা (Supabase না থাকলে গেস্ট মোডে ব্যবহৃত হয়)
│   ├── lib/                    # Supabase ক্লায়েন্ট ও সহায়ক ফাংশন (catalog: ডেটাবেস থেকে বই/প্ল্যান আনা)
│   ├── pages/                  # পাতা (হোম, লাইব্রেরি, বইয়ের বিবরণ, প্রিমিয়াম, ড্যাশবোর্ড, অ্যাডমিন)
│   ├── reader/                 # PDF/EPUB রিডার
│   └── types/                  # TypeScript টাইপ
├── supabase/
│   ├── migrations/
│   │   ├── 001_init.sql        # টেবিল তৈরি
│   │   ├── 002_rls.sql         # Row Level Security নিয়ম
│   │   ├── 003_file_path_lockdown.sql # বইয়ের ফাইলের path লুকানো
│   │   ├── 004_highlights_notes.sql  # হাইলাইট ও নোট
│   │   ├── 005_reviews_clubs.sql     # রিভিউ, ক্লাব
│   │   ├── 006_authors.sql           # লেখক ও পেআউট
│   │   ├── 007_referrals_purchases.sql # রেফারেল, একক বই কেনা
│   │   ├── 008_features2.sql   # শেলফ, ব্যাজ, পরিবার, উইশলিস্ট, প্রকাশনী, ফলো
│   │   ├── 009_sync.sql        # সব ডিভাইসে সিঙ্ক
│   │   ├── 010_focus.sql       # ফোকাস টাইমার
│   │   ├── 011_series.sql      # সিরিজ ট্র্যাকিং
│   │   ├── 012_characters.sql  # চরিত্রের পরিচিতি
│   │   ├── 013_spoiler_reviews.sql # রিভিউয়ে স্পয়লার চিহ্ন
│   │   └── 014_features4.sql   # সারাংশ, কুইজ, দুই ভাষায় পাঠ
│   ├── seed.sql                # ডেমো ডেটা (১৪টি নমুনা বই)
│   └── functions/
│       ├── verify-premium/     # প্রিমিয়াম যাচাই (Edge Function)
│       ├── book-file-url/      # বইয়ের ফাইল দেওয়া — প্রিমিয়াম যাচাই করে (Edge Function)
│       ├── sslcommerz-init/    # পেমেন্ট শুরু (Edge Function)
│       └── sslcommerz-webhook/ # পেমেন্টের খবর গ্রহণ (Edge Function)
├── .github/workflows/
│   ├── ci.yml                  # প্রতিটি push/PR-এ build যাচাই
│   └── deploy.yml              # main-এ push হলে Vercel-এ deploy
├── .env.example                # Env ভ্যারিয়েবলের নমুনা (কোনো secret নেই)
├── vercel.json                 # SPA routing (react-router-এর জন্য)
├── vite.config.ts              # Vite সেটিংস (dev port 5173)
├── tailwind.config.js          # Tailwind সেটিংস
├── tsconfig.json               # TypeScript সেটিংস (strict)
└── package.json                # প্যাকেজ ও স্ক্রিপ্ট
```

---

## ১২) স্ক্রিপ্ট তালিকা

`package.json`-এর scripts:

| কমান্ড | কী করে |
|---|---|
| `npm run dev` | লোকালে development সার্ভার চালু করে — http://localhost:5173 |
| `npm run build` | TypeScript যাচাই (`tsc --noEmit`) করে production build বানায় |
| `npm run preview` | build করা সাইটটি লোকালে চালিয়ে দেখায় |
| `npm run typecheck` | শুধু TypeScript টাইপ যাচাই করে (`tsc --noEmit`), build বানায় না |

---

## ১৩) সমস্যা সমাধান

### Supabase সেট না করলে সাইট চলে না?

সাইট চলবে — **গেস্ট/ডেমো মোডে** চলবে। নমুনা বই দেখা যাবে, কিন্তু লগইন, প্রিমিয়াম কেনা, bookmark ও পড়ার অগ্রগতি (reading progress) সংরক্ষণ হবে না। পুরো সুবিধা পেতে ৪ নম্বর অংশের Supabase সেটআপ সম্পূর্ণ করুন।

### বাংলা ফন্ট দেখাচ্ছে না / ভাঙা দেখাচ্ছে?

- সাইটটি Google Fonts থেকে **Hind Siliguri** ও **Noto Serif Bengali** ফন্ট লোড করে — এজন্য ইন্টারনেট লাগবে। অফলাইনে থাকলে ব্রাউজারের ডিফল্ট ফন্ট দেখাবে।
- `index.html`-এ ফন্টের লিংক আছে কি না দেখুন। ফন্ট বদলাতে চাইলে `index.html`-এর Google Fonts লিংক আর `src/index.css`-এর font-family একসাথে বদলান।

### PDF খুলছে না / PDF worker সমস্যা

- PDF রিডার `pdfjs-dist` ব্যবহার করে। PDF worker ফাইলটি `public/` থেকে লোড হয় — build-এর পর `dist/` ফোল্ডারে worker ফাইলটি আছে কি না দেখুন।
- বড় PDF (যেমন: ১০০০+ পাতা) প্রথমবার লোড হতে সময় নিতে পারে — এটি স্বাভাবিক।
- লোকালে PDF না খুললে ব্রাউজার কনসোল (F12 → Console) দেখুন — সেখানে আসল error লেখা থাকবে।

### বইয়ের ফাইল আপলোড করব কীভাবে?

1. Supabase Dashboard → **Storage → book-files** bucket খুলুন → **Upload** দিয়ে বইয়ের **PDF/EPUB** ফাইল আপলোড করুন।
2. কভার ছবি থাকলে **covers** bucket-এ আপলোড করুন।
3. তারপর **SQL Editor** বা **Table Editor**-এ `books` টেবিলের সেই বইয়ের সারিটি খুলে `file_path` কলামে আপলোড করা ফাইলের path বসান (যেমন: `nodir-dak.pdf`)। কভারের জন্য `cover_url` কলামে covers bucket-এর ফাইলের public URL বসান।
4. ফাইল আপলোড করার অনুমতি শুধু অ্যাডমিনের — সাধারণ ব্যবহারকারী আপলোড করতে পারবে না (RLS policy দেখুন)।

### Build হচ্ছে না?

- `npm run typecheck` চালিয়ে প্রথম error-টি দেখুন — বেশিরভাগ ক্ষেত্রে TypeScript টাইপের ভুল থাকে।
- `node_modules` নষ্ট হলে মুছে আবার ইনস্টল করুন: `rm -rf node_modules package-lock.json && npm install`।
- Node.js ভার্সন দেখুন: `node --version` — ১৮-এর কম হলে আপডেট করুন।

### Vercel-এ deploy হচ্ছে কিন্তু সাইট সাদা/খালি?

- Vercel Dashboard → প্রজেক্ট → **Settings → Environment Variables**-এ `VITE_SUPABASE_URL` ও `VITE_SUPABASE_ANON_KEY` বসানো আছে কি না দেখুন। না থাকলে বসিয়ে **Redeploy** করুন।
- `vercel.json`-এ SPA rewrite আছে — সরাসরি `/library` বা `/book/...` লিংকে গেলে 404 আসা উচিত নয়। 404 এলে `vercel.json` ফাইলটি repo-তে আছে কি না দেখুন।

### পেমেন্টের পর প্রিমিয়াম চালু হচ্ছে না?

1. Supabase Dashboard → **Edge Functions → sslcommerz-webhook → Logs** দেখুন — webhook ডাক পেয়েছে কি না।
2. SSLCommerz Dashboard-এ **IPN/Webhook URL** হিসেবে `https://<আপনার-প্রজেক্ট-ref>.supabase.co/functions/v1/sslcommerz-webhook` বসানো আছে কি না দেখুন।
3. `SSLCOMMERZ_DEMO` (আগের `SSLCOMMERZ_SANDBOX`) মান ঠিক আছে কি না দেখুন — sandbox key দিয়ে live URL-এ বা উল্টোটা করলে পেমেন্ট যাচাই ব্যর্থ হবে। `sslcommerz-init` আর `sslcommerz-webhook` দুটোতেই একই মান থাকতে হবে।
4. ডেমো মোডে (`VITE_SSLCOMMERZ_DEMO=true` আর সার্ভারে `SSLCOMMERZ_DEMO=true`) পেমেন্ট sandbox গেটওয়ে দিয়ে যায় — টেস্ট কার্ডে আসল টাকা কাটে না। আসল পেমেন্ট চাইলে দুটো জায়গাতেই `false` করুন, সাথে live `SSLCOMMERZ_BASE_URL` আর live Store ID/Password বসান — শুধু ক্লায়েন্টের flag বদলালে হবে না, সার্ভারের মানই গেটওয়ে ঠিক করে।

---

## ১৪) ডেমো ডেটা নোট

- ডেটাবেসে **১৪টি আসল স্যাম্পল বই** আছে — এগুলো এই প্রজেক্টের জন্য লেখা মৌলিক গল্প/কবিতা, কোনো কপিরাইট করা বই এখানে নেই।
- **"নদীর ডাক"** সম্পূর্ণ বই হিসেবে আছে — **৪টি অধ্যায়** পুরো পড়া যায়। এছাড়া একটি **English নমুনা গল্প** আছে।
- বাকি বইগুলোর নমুনা অংশ (প্রথম অধ্যায়/অংশ) পড়া যায়; সম্পূর্ণ বই পড়তে প্রিমিয়াম মেম্বারশিপ লাগে (ডেমো ডেটায় এভাবেই সাজানো)।
- নিজের বই যোগ করতে চাইলে অ্যাডমিন প্যানেল থেকে যোগ করুন (১৩ নম্বর অংশের "বইয়ের ফাইল আপলোড" দেখুন) — অন্যের কপিরাইট করা বই আপলোড করবেন না।

---

## ১৫) নতুন ফিচার (হাইলাইট, রিভিউ, ক্লাব, লেখক, রেফারেল, একক বই, PWA)

- **হাইলাইট + নোট** — রিডারে লেখা সিলেক্ট করে হাইলাইট (৪ রঙ) বা নোট লেখা যায়; সব হাইলাইট/নোট `/notes` ("আমার নোট") পেজে বই অনুযায়ী সাজানো থাকে, ট্যাপ করলে বইয়ের সেই জায়গায় ফিরে যাওয়া যায়। টেবিল: `highlights`, `notes` (migration 004; শুধু নিজের ডেটা দেখা যায়)। অফলাইনে localStorage-এ সেভ হয়। EPUB/PDF ফাইলে হাইলাইট এখনো হয় না — শুধু টেক্সট রিডারে।
- **উক্তি শেয়ার** — হাইলাইট করা লাইন থেকে থিমের রঙে ১০৮০×১৩৫০ শেয়ার কার্ড (PNG ডাউনলোড + Web Share) বানানো যায়।
- **রিভিউ + রেটিং** — বইয়ের পেজে ১–৫ তারা + মতামত; একজন একটা বইয়ে একটাই রিভিউ দিতে পারে (নিজেরটা সম্পাদনা/মোছা যায়); গড় রেটিং বইয়ের পেজে দেখায়। টেবিল: `reviews` (migration 005)।
- **বুক ক্লাব** — ক্লাব বানানো, যোগ দেওয়া/ছাড়া, ক্লাবের এখন-পড়া বই, সদস্যদের আলোচনা থ্রেড। পেজ: `/clubs`, `/club/:id`। টেবিল: `clubs`, `club_members`, `club_discussions` (migration 005)।
- **লেখকদের জন্য** — `/author/apply`-তে আবেদন (ছদ্মনাম, পরিচয়, নমুনা লেখা) → অ্যাডমিন অনুমোদন দিলে `/author/dashboard` থেকে বই আপলোড (PDF/EPUB + কভার), দাম বসানো, বিক্রি ও আয় দেখা। কমিশন **৭০% লেখক / ৩০% প্ল্যাটফর্ম** — বদলাতে চাইলে `src/lib/authors.ts`-এ `AUTHOR_COMMISSION` সংখ্যাটা বদলালেই হবে। পেআউট **ম্যানুয়াল**: লেখক বিকাশ/ব্যাংকের তথ্য দিয়ে অনুরোধ করে, অ্যাডমিন হাতে পাঠিয়ে "পেইড" করে। টেবিল: `authors`, `payout_requests` (migration 006)। লেখকের বই প্রথমে অ্যাডমিন অনুমোদন দিলে তবে লাইব্রেরিতে দেখা যায় (`books.status`)।
- **রেফারেল** — প্রত্যেকের রেফারেল কোড (`RD-XXXXXXXX`) ও আমন্ত্রণ লিংক (`/auth?ref=কোড`) ড্যাশবোর্ডে দেখায়। বন্ধু সেই লিংকে যোগ দিয়ে প্রথম প্রিমিয়াম কিনলে রেফারার পায় **৭ দিনের ফ্রি প্রিমিয়াম** (webhook-এ `item_type='reward'` কেনাকাটা হিসেবে যোগ হয়)। টেবিল: `referrals` (migration 007)।
- **একক বই কেনা** — মেম্বারশিপ ছাড়া একটা বই আলাদা করে কেনা যায় (বইয়ের পেজে "এই বইটি কিনুন" বোতাম)। দাম: বইয়ের রেকর্ডের `price_bdt`; না থাকলে সাধারণ বই ৳৪৯ / প্রিমিয়াম বই ৳৯৯ (`src/lib/purchases.ts`-এ `STANDARD_BOOK_PRICE_BDT` / `PREMIUM_BOOK_PRICE_BDT`)। কেনা বই লাইব্রেরিতে "আমার কেনা বই" হিসেবে দেখায় আর রিডারে পুরো খোলে — ফাইল তবুও শুধু `book-file-url` সার্ভার ফাংশন দিয়ে আসে।
- **PWA — ফোনে অ্যাপ হিসেবে ইনস্টল** — READORA একটি installable PWA: Chrome (Android) থেকে "Add to Home screen" / "Install app" করলে এটি হোম স্ক্রিন আইকনসহ standalone অ্যাপের মতো চলে। `public/manifest.webmanifest` (নাম, রং, আইকন, `display: standalone`); `public/sw.js` — vanilla service worker (কোনো নতুন dependency নেই): অ্যাপ শেল cache-first (অফলাইনে খোলে), Supabase Storage থেকে ডাউনলোড করা বই cache-first (অফলাইন পড়া), আর Supabase API/Auth সবসময় network-only (কখনো cache হয় না)। Service worker শুধু production build-এ register হয় (`src/main.tsx`, `import.meta.env.PROD` গার্ড)। হেডারে "অ্যাপ ইনস্টল করুন" বোতাম আর নিচে একটি install ব্যানার আছে — ব্রাউজার install prompt না দিলে বা অ্যাপ already installed থাকলে দুটোই লুকিয়ে থাকে; "পরে" চাপলে ব্যানার ৭ দিন লুকিয়ে থাকে। আইকন: `public/icon.svg` (সবুজ "র" মনোগ্রাম) থেকে `icon-192.png` ও `icon-512.png` বানানো আছে (maskable সহ), তাই Android-এ full install prompt / splash screen ঠিকমতো কাজ করবে। **Native wrapper (পরের ধাপ):** এটি এখনো একটি web PWA — Play Store-এ দেওয়ার জন্য পরে Capacitor wrapper লাগবে; সেটি এই feature-এর scope-এর বাইরে।

---

## ১৬) নতুন ফিচার — ব্যাচ ৩ (সব ডিভাইসে সিঙ্ক, ফোকাস টাইমার, নোট PDF এক্সপোর্ট, সিরিজ ট্র্যাকিং)

### সব ডিভাইসে সিঙ্ক (মাইগ্রেশন 009)

লগইন করলে তোমার পড়ার অবস্থা সব ডিভাইসে এক হয়ে যায় — যে বইটা পড়ছিলে, কোন পৃষ্ঠায় থেমেছিলে, বুকমার্ক, থিম আর রিডার সেটিংস (ফন্ট সাইজ, লাইন স্পেসিং, পৃষ্ঠা/স্ক্রল মোড) — সব ক্লাউডে সেভ থাকে।

- **কীভাবে কাজ করে:** লগইনের সময় অ্যাপ `user_state` টেবিল থেকে তোমার শেষ অবস্থা নামিয়ে আনে। ক্লাউডের অবস্থা নতুন হলে সেটা এই ডিভাইসে বসে যায়; এই ডিভাইসেরটা নতুন হলে সেটা ক্লাউডে উঠে যায়। সাথে প্রতি বইয়ের অগ্রগতি (`reading_progress`) আর হাইলাইট/নোটও মিলিয়ে নেওয়া হয়।
- **নিয়ম:** শেষ লেখাটাই জেতে — `updated_at` অনুযায়ী নতুন অবস্থা পুরনো অবস্থাকে পুরোপুরি বদলে দেয়, আলাদা আলাদা ফিল্ড মেলানো হয় না।
- **অফলাইন:** ইন্টারনেট না থাকলেও পড়া চলবে — সবকিছু প্রথমে ফোনে সেভ হয় (`readora_user_state_v1`), নেট ফিরলে সিঙ্ক হয়। লগইন না করলে সিঙ্ক বন্ধ থাকে, শুধু এই ডিভাইসেই পড়ার অবস্থা থাকে।
- **মাইগ্রেশন:** `supabase/migrations/009_sync.sql` চালাও — `user_state` টেবিল বানায়, শুধু নিজের রো-ই পড়া/লেখা যায় (RLS)।
- ড্যাশবোর্ডে "সব ডিভাইসে সিঙ্ক" কার্ডে শেষ সিঙ্কের সময় দেখায় আর "এখনই সিঙ্ক করো" বোতাম আছে।

### ফোকাস টাইমার (মাইগ্রেশন 010)

রিডারে ফোকাস টাইমার — প্রিসেট ১০/২০/৩০/৬০ মিনিট বা নিজের সময় (১–১৮০ মিনিট), mm:ss কাউন্টডাউন রিং, বিরতি/আবার শুরু/শেষ। সেশন শেষ হলে `focus_sessions` টেবিলে লেখা হয় (লগইন থাকলে Supabase-এ, নইলে শুধু ফোনে); ড্যাশবোর্ডে এই সপ্তাহের ফোকাস মিনিট দেখায়। টাইমার চলাকালীন অ্যাপের ভেতরের নোটিফিকেশন (টোস্ট) থেমে থাকে।

> নীরব মোড শুধু অ্যাপের ভেতরের নোটিফিকেশন (টোস্ট) থামায় — ফোনের নোটিফিকেশন বন্ধ করতে পারে না। একটি ওয়েব অ্যাপ OS-লেভেল নোটিফিকেশন নীরব করতে পারে না।

### নোট PDF এক্সপোর্ট

"আমার নোট" পাতা থেকে "প্রিন্ট / PDF সেভ করো" বোতামে ক্লিক করলে `/notes/export` পাতা খুলবে — সব হাইলাইট ও নোট বই অনুযায়ী সাজানো থাকবে। সেখান থেকে আবার "প্রিন্ট / PDF সেভ করো" চাপলে ব্রাউজারের প্রিন্ট ডায়ালগ আসবে; "Save as PDF" বেছে নিলেই PDF ফাইল ডাউনলোড হবে।

- কোনো নতুন লাইব্রেরি বা সার্ভার লাগে না — শুধু ব্রাউজারের প্রিন্ট-টু-PDF।
- সম্পূর্ণ অফলাইনে চলে, লগইন ছাড়াও: নোটগুলো প্রথমে এই ডিভাইসেই থাকে।
- একটা বইয়ের নোট চাইলে `/notes/export/:bookId` লিংক, অথবা সব-বই পাতার বই-ফিল্টার ড্রপডাউন থেকে বই বেছে নাও।

### সিরিজ ট্র্যাকিং (মাইগ্রেশন ০১১)

সিরিজ হলো একই লেখকের বা একই কাল্পনিক জগতের বইয়ের ধারাবাহিক সংগ্রহ, খণ্ড নম্বর অনুযায়ী সাজানো। পাঠক `/series` পাতা থেকে সিরিজ দেখতে ও ফলো করতে পারে; নতুন খণ্ড এলে ফলোয়াররা নোটিফিকেশন পায়।

ডাটাবেস (`supabase/migrations/011_series.sql`):
- `series` — সিরিজের তথ্য (slug, বাংলা/ইংরেজি নাম ও বর্ণনা, লেখক, কভারের রং)। সবাই পড়তে পারে, শুধু অ্যাডমিন বদলাতে পারে।
- `books.series_id` + `books.volume_no` — কোন বই কোন সিরিজের কত নম্বর খণ্ড। একটা বই সর্বোচ্চ একটা সিরিজের হতে পারে।
- `series_follows` — কে কোন সিরিজ ফলো করে (শুধু নিজেরটা দেখা যায়)। ফলোয়ার সংখ্যা `series_follow_count()` ফাংশন দিয়ে পাওয়া যায়।
- `notifications.link` — ০০৮-এর নোটিফিকেশন টেবিলে লিংকের কলাম ছিল না, তাই এখানে যোগ করা হয়েছে। নোটিফিকেশন লেখে শুধু `notify_series_new_volume()` ফাংশন (সার্ভার-সাইড)।

অ্যাডমিন নতুন খণ্ড যোগ করবে যেভাবে:
1. সিরিজটি না থাকলে `series` টেবিলে যোগ করো (slug, title_bn, লেখক)।
2. নতুন বইটি `books` টেবিলে যোগ করো, `series_id` (সিরিজের id) আর `volume_no` (খণ্ড নম্বর) সহ।
3. তারপর ফলোয়ারদের জানাতে `notifySeriesFollowers(seriesId, bookTitle, bookSlug)` কল করো — এটি `src/lib/series.ts`-এ আছে। এই কলটি অ্যাডমিন ফ্লোতেই থাকা উচিত (যেমন বই যোগ/অনুমোদনের জায়গায়, `AdminPage.tsx`-এ), কারণ শুধু অ্যাডমিনই নতুন খণ্ড যোগ করে। ক্লায়েন্ট সরাসরি `notifications` টেবিলে লিখতে পারে না — ফাংশনটিই একমাত্র পথ।

ডেমো ডেটা: বর্তমান ১৪টা বইয়ের লেখক সব আলাদা, তাই আসল কোনো সিরিজ নেই — শুধু একটা "ডেমো সিরিজ (নমুনা তথ্য)" সিড করা আছে, কোনো বই ছাড়া। আসল সিরিজ যোগ হলে এটি মুছে দাও।

---

## ১৭) নতুন ফিচার — ব্যাচ ২ (শেলফ, বইয়ে খোঁজা, সুপারিশ, ব্যাজ, পরিবার, উইশলিস্ট, প্রকাশনী, ফলো, শিশুদের বই)

- **শেলফ (`/shelves`)** — নিজের তাক বানাও, নাম বদলাও, মোছো; বইয়ের পেজ থেকে "তাকে রাখো" বোতামে বই যোগ করো। সিস্টেম তাক (যেমন "পরে পড়বো") আগে থেকেই থাকে। টেবিল: `shelves`, `shelf_books` (migration 008)।
- **বইয়ে খোঁজা** — রিডারের টুলবারের সার্চ বোতামে বইয়ের ভেতরের লেখা খোঁজা যায় (টেক্সট রিডারে `searchBookText`, PDF-এ `searchPdf`, EPUB-এ `searchEpub`); ফলাফলে ট্যাপ করলে সেই জায়গায় চলে যাওয়া যায়। স্ক্যান করা ছবি-মাত্র PDF-এ টেক্সট লেয়ার না থাকলে ফলাফল আসে না।
- **সুপারিশ ("তোমার জন্য")** — হোমে নিয়ম-ভিত্তিক সুপারিশের সারি: শেষ করা / ৪–৫ তারা দেওয়া বইয়ের ক্যাটাগরি ও লেখক মিলিয়ে সাজানো হয় (কোনো AI মডেল নয়)। শেষ করা বই বাদ যায়; পড়ার সংকেত না থাকলে সারি দেখায় না।
- **ব্যাজ** — পড়ার মাইলফলক (প্রথম বই শেষ, ৭ দিনের স্ট্রিক ইত্যাদি) পেরোলে ব্যাজ পাওয়া যায়; ড্যাশবোর্ডে ব্যাজের গ্রিড, পাওয়া ব্যাজ PNG কার্ড হিসেবে শেয়ার করা যায়। টেবিল: `badges`, `user_badges` (migration 008)।
- **পরিবার প্ল্যান** — মাসিক ৳২৯৯ / বার্ষিক ৳২,৯৯৯ / লাইফটাইম ৳৯,৯৯৯ (দাম বদলাতে চাইলে `src/data/books.ts`-এর `PLANS`-এ family প্ল্যানের `priceBdt` বদলান); মালিক + সর্বোচ্চ ৩ জন আমন্ত্রিত সদস্য (মোট ৪ জন) এক প্রিমিয়ামে। মালিক ইমেইলে আমন্ত্রণ পাঠায়, সদস্য গ্রহণ করলে পরিবারে থাকা পর্যন্ত প্রিমিয়াম পায়; পরিবারের সদস্যরাও সার্ভার-সাইড চেকে (`family_premium_for` RPC, `verify-premium` / `book-file-url`) প্রিমিয়াম হিসেবে গণ্য হয়। ড্যাশবোর্ডে পরিবারের অংশ (সদস্য তালিকা, আমন্ত্রণ, ছাড়া)। টেবিল: `family_members` (migration 008) — প্ল্যানগুলো `plans` টেবিলের সারি (slug `family-monthly` / `family-yearly` / `family-lifetime`)।
- **উইশলিস্ট** — বইয়ের পেজের উইশলিস্ট বোতাম থেকে উইশলিস্টে রাখা যায় (ঐচ্ছিক টার্গেট দামসহ); অ্যাডমিন/লেখক দাম কমালে উইশলিস্টে রাখা সবাইকে হেডারের ঘণ্টায় ইন-অ্যাপ নোটিফিকেশন যায়; লাইব্রেরিতে উইশলিস্টের সেকশন আছে। টেবিল: `wishlist`, `notifications` (migration 008)।
- **প্রকাশনী (`/publisher/:id`)** — প্রকাশকের পেজ: লোগো + পরিচয় আর তাদের বইয়ের তালিকা (ওয়েবসাইটের কলাম নেই)। বইয়ে `publisher_id` (migration 008) থাকলে বইয়ের পেজ থেকে প্রকাশকের লিংক দেখায়; অ্যাডমিন প্যানেলে প্রকাশনী বানানো/মোছা যায় (লোগো `covers` bucket-এ ওঠে)। টেবিল: `publishers`।
- **ফলো + অ্যাক্টিভিটি ফিড** — পাঠকদের নামে খুঁজে ফলো করা যায়; ড্যাশবোর্ডে ফলো করা বন্ধুদের কার্যকলাপ (বই শেষ, রিভিউ, ৫ তারা, ক্লাবে যোগদান, ব্যাজ) ফিড আকারে দেখায়। প্রোফাইল সেটিংসে `share_activity` (ডিফল্ট ON) বন্ধ করলে নিজের কার্যকলাপ ফিডে যায় না — সার্ভার-সাইডে `activity_feed_for` RPC এই নিয়ম প্রয়োগ করে। টেবিল: `follows`, `activity_events` (migration 008)।
- **শিশুদের বই + অডিও** — হোমে "শিশুদের বই" সারি (শুধু `is_children` বই; ডেমো ডেটায় "ছোটদের গল্পের ঝুলি" আছে)। অডিও ফাইল আপলোড থাকলে বইয়ের পেজে অডিও সেকশনে প্লেয়ার (চালাও/বিরতি, সিক, গতি ০.৭৫–১.৫×) দেখায়। অডিওর লিংক শুধু `book-file-url` সার্ভার ফাংশন (`kind: 'audio'`) থেকে আসে — কাঁচা path কখনো ক্লায়েন্টে যায় না। কলাম: `books.audio_url`, `books.is_children` (migration 008)।

## ১৮) নতুন ফিচার — ব্যাচ ৪ (সারাংশ, কুইজ, পরিসংখ্যান, দুই ভাষায় পাঠ)

- **সারাংশ** — বইয়ের পেজে স্পয়লার ছাড়া সংক্ষিপ্ত সারাংশ (বাংলা + ইংরেজি); অ্যাডমিন/লেখক সম্পাদনা করতে পারে। টেবিল: `summaries` (migration 014), এক বইয়ে একটাই সারাংশ।
- **কুইজ** — বই ৯৯% পড়া শেষ হলে রিডারে কুইজের অফার আসে (প্রতি বইয়ে ৩টি প্রশ্ন, সব প্রশ্ন বইয়ের নমুনা পাঠ থেকে নেওয়া — গল্প বানানো হয়নি); সঠিক উত্তরে ১ পয়েন্ট করে, ড্যাশবোর্ডে মোট কুইজ পয়েন্ট দেখায়। টেবিল: `quizzes`, `quiz_attempts` (migration 014)।
- **পরিসংখ্যান** — ড্যাশবোর্ডে পড়ার হিসাব: পৃষ্ঠা, আনুমানিক ঘণ্টা (প্রতি পৃষ্ঠায় ২ মিনিট ধরা), শেষ করা বই, স্ট্রিক, সপ্তাহ/মাসের চার্ট, ধরন অনুযায়ী পড়া, ফোকাস মিনিট। কোনো চার্ট লাইব্রেরি নেই — CSS/SVG দিয়ে আঁকা।
- **দুই ভাষায় পাঠ** — টেক্সট রিডারে "দুই ভাষায় পড়ো" বোতামে বাংলা ও ইংরেজি পাশাপাশি দেখা যায় (ডেস্কটপে দুই কলাম, মোবাইলে একটার পর একটা); "শুধু বাংলা" চাপলে আগের রিডারে ফেরা যায়। এখন শুধু "নদীর ডাক"-এর প্রথম অধ্যায়ে (৩৩ জোড়া লাইন) আছে। টেবিল: `parallel_texts` (migration 014)।

## ১৯) নতুন ফিচার — ব্যাচ ৫ (পরিবেশের শব্দ, চরিত্রের পরিচিতি, স্পয়লার ছাড়া রিভিউ)

- **পরিবেশের শব্দ** — রিডারে (সব রিডার — টেক্সট/PDF/EPUB) ভাসমান বোতামে বৃষ্টি, বন, সমুদ্র বা রাতের শব্দ চালানো যায় — শব্দগুলো Web Audio দিয়ে ফোনেই তৈরি হয়, কোনো অডিও ফাইল ডাউনলোড হয় না। ভলিউম আর অটো-বন্ধ টাইমার (১৫/৩০/৬০ মিনিট) আছে। প্যানেলটি রিডারের বাইরে (অ্যাপ-লেভেলে) মাউন্ট করা, তাই সেটিংস শিট বন্ধ করলে, অন্য রিডারে গেলে বা অন্য বই খুললেও শব্দ থামে না — রিডার ছাড়লেই শুধু থামে।
- **চরিত্রের পরিচিতি** — বইয়ের পেজে "চরিত্র" সেকশন (প্রধান/সহায়ক ব্যাজসহ নাম ও পরিচয়); রিডারের টুলবারের চরিত্র বোতামে নিচ থেকে ওঠা শিটে চরিত্রের তালিকা, নামে ট্যাপ করলে বিস্তারিত। চরিত্রের তথ্য শুধু বইয়ের নমুনা পাঠে সত্যিই যাদের নাম আছে, তাদেরই — কিছু বানানো হয়নি; যে বইয়ের চরিত্র নেই, সেখানে সেকশন দেখায় না। টেবিল: `characters` (migration 012)।
- **স্পয়লার ছাড়া রিভিউ** — রিভিউ লেখার সময় "এই মতামতে স্পয়লার আছে" চেকবক্স থাকলে মতামতটি স্পয়লার হিসেবে চিহ্নিত হয়; রিভিউ তালিকায় "স্পয়লার ছাড়া" টগলে স্পয়লার মতামত লুকানো যায়, আর স্পয়লার মতামত "স্পয়লার দেখুন" চাপলে তবেই খোলে। কলাম: `reviews.is_spoiler` (migration 013)।

---

**READORA** — প্রতিটি পাতায়, নতুন এক জগৎ।
