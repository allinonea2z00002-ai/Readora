-- READORA — batch 4 migration (014_features4.sql)
-- Merged by the coordinator from /tmp/batch4/{summaries,quizzes,parallel_texts}.sql.
--   summaries: one spoiler-free summary per book (bn + en).
--   quizzes + quiz_attempts: quiz per finished book, 1 point per correct answer.
--   parallel_texts: dual-language (bn/en) segments for নদীর ডাক chapter 1 only.
-- Depends on 001_init.sql (books, set_updated_at) and 002_rls.sql (is_admin).
-- Apply after 013; re-running is idempotent (seeds use ON CONFLICT).

-- Batch 4 — Book Summaries (summaries.sql)
-- Merged by the coordinator into the batch-4 migration. Do NOT apply
-- as a standalone migration file.
-- Depends on 001_init.sql (books table, public.set_updated_at()) and
-- 002_rls.sql (public.is_admin()) / 006_authors.sql (books.author_id).
--
-- One spoiler-free summary per book, in Bengali and English, enforced
-- by UNIQUE (book_id). Seed rows below cover all 14 seeded books and
-- match src/data/summaries.ts (the offline fallback) word for word.
-- The seed is idempotent: re-running it updates the texts in place.

-- ---------------------------------------------------------------- summaries
create table public.summaries (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null unique references public.books (id) on delete cascade,
  summary_bn text not null,
  summary_en text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index summaries_book_idx on public.summaries (book_id);

drop trigger if exists summaries_updated_at on public.summaries;

create trigger summaries_updated_at
  before update on public.summaries
  for each row execute function public.set_updated_at();

alter table public.summaries enable row level security;

-- Everyone (including anonymous visitors) can read summaries.
create policy "public read" on public.summaries for select using (true);

-- Only admins, or the author of the book the summary belongs to
-- (books.author_id = auth.uid()), may insert / update / delete.
-- Seeded books have author_id NULL, so only admins can edit those.
create policy "admin or author write" on public.summaries for all
  using (
    public.is_admin()
    or exists (
      select 1 from public.books b
      where b.id = summaries.book_id and b.author_id = auth.uid()
    )
  )
  with check (
    public.is_admin()
    or exists (
      select 1 from public.books b
      where b.id = summaries.book_id and b.author_id = auth.uid()
    )
  );

-- ---------------------------------------------------------------------- seed
-- One row per seeded book, looked up by slug so the uuid never has to
-- be hardcoded. ON CONFLICT (book_id) makes re-runs update the texts.

insert into public.summaries (book_id, summary_bn, summary_en)
select id, $$বর্ষার ভরা নদী পাড়ি দিয়ে বহু বছর পর নিজের গ্রামে ফিরে আসে নাবিল। সামনে পুরনো ঘাট, ভাঙা নৌকা আর শৈশবে দেওয়া এক অসমাপ্ত প্রতিশ্রুতি — যেন নদী নিজেই তাকে ডেকে এনেছে। ফিরে আসার আনন্দের সঙ্গে মিশে থাকে হারানোর বেদনা, আর পুরনো মানুষদের সঙ্গে দেখা হলে জেগে ওঠে বহু দিনের চাপা কথা। এই উপন্যাস ভালোবাসা, হারানো আর ফিরে পাওয়ার গল্প বলে ধীরে, গভীরভাবে। নদীর মতোই বয়ে চলা স্মৃতি, গ্রামের জীবন আর মনের ভেতরের টানাপোড়েন এখানে মিশে আছে একসঙ্গে। যারা শিকড়ের গল্প, নরম আবেগ আর অতীতের টানে ফেরার কথা পড়তে ভালোবাসেন, তাদের জন্য এই বই।$$::text, $$After many years away, Nabil crosses a monsoon-swollen river to return to his village, where an old ghat, a broken boat and an unfinished childhood promise wait for him, as if the river itself has called him home. The joy of return is woven with the ache of what was lost, and meeting old faces stirs words left unspoken for years. This novel tells a story of love, loss and homecoming, letting memory flow like the river. Village life, the pull of one’s roots and the quiet tug of the past come together in one gentle narrative. It is a book for readers who love stories about belonging, tender feeling and the long road back to where they began.$$::text
from public.books where slug = 'nodir-dak'
on conflict (book_id) do update set
  summary_bn = excluded.summary_bn,
  summary_en = excluded.summary_en,
  updated_at = now();

insert into public.summaries (book_id, summary_bn, summary_en)
select id, $$ঘড়ির কলকব্জায় চলা এক রহস্যময় বাগান, যেখানে ফুল ফোটে সময়ের নিয়মে। তরুণী ঘড়িমিস্ত্রি ওয়েন খুঁজে পায় বাগানের গোপন হৃদয় — যেটা থেমে গেলে থেমে যাবে পুরো শহরের সময়। এই কল্পকাহিনি একদিকে যান্ত্রিক জাদুর জগৎ, অন্যদিকে এক তরুণীর দায়িত্ব নেওয়ার গল্প। বাগানের প্রতিটি ফুল, প্রতিটি ঘণ্টার শব্দ আর শহরের ছন্দ মিলে তৈরি করে এক আশ্চর্য পরিবেশ। ওয়েনের সামনে প্রশ্ন একটাই — সময় থামিয়ে দেওয়া শক্তিকে সে কীভাবে বুঝবে, আর শহরকে বাঁচাতে তাকে কী করতে হবে। যারা কল্পনা, রহস্য আর সুন্দরভাবে গড়া জগৎ পছন্দ করেন, তাদের জন্য এই বইটি একটি আনন্দের যাত্রা।$$::text, $$A mysterious garden run by clockwork, where flowers bloom on schedule with time itself. Young clockmaker Wren discovers the garden’s secret heart — if it stops, the whole city’s time stops with it. This fantasy is at once a world of mechanical wonder and the story of a young woman taking on a great responsibility. Every flower in the garden, every chime and the rhythm of the city combine into a marvellous atmosphere. The question before Wren is how to understand the power that could stop time, and what she must do to save her city. Readers who love imagination, mystery and beautifully built worlds will find this book a delightful journey.$$::text
from public.books where slug = 'clockwork-garden'
on conflict (book_id) do update set
  summary_bn = excluded.summary_bn,
  summary_en = excluded.summary_en,
  updated_at = now();

insert into public.summaries (book_id, summary_bn, summary_en)
select id, $$ঢাকার আকাশে ভাসা মেঘের মতোই বারোটি গল্প — রিকশাওয়ালার স্বপ্ন, ছাদবাগানের বৃদ্ধা, হারিয়ে যাওয়া চিঠি। প্রতিটি গল্পে শহরের অচেনা একটা মুখ। কোনো গল্পে ছোট মানুষের বড় স্বপ্ন, কোনো গল্পে একাকিত্বের মাঝে খুঁজে পাওয়া উষ্ণতা। গল্পগুলো ছোট, কিন্তু প্রতিটির শেষে থেকে যায় একটা ভাবনা — এই শহর আমরা কতটুকু চিনি, আর এর মানুষগুলোকে কতটুকু দেখি। ঢাকার রাস্তা, ছাদ, বাসা আর মানুষের জীবন এখানে ধরা দিয়েছে সহজ ভাষায়। যারা ছোটগল্পে শহরের নানা রূপ আর মানুষের মনের কথা পড়তে চান, তাদের জন্য এই সংকলন।$$::text, $$Twelve stories that drift like clouds over Dhaka — a rickshaw puller’s dream, an old woman and her rooftop garden, a lost letter. Each story shows an unfamiliar face of the city. In one, a small person carries a big dream; in another, warmth is found in the middle of loneliness. The stories are short, but each one leaves behind a thought — how well do we really know this city, and how closely do we see its people? The streets, rooftops, homes and lives of Dhaka are captured here in simple language. This collection is for readers who want to meet a city’s many faces and hear what its people carry in their hearts.$$::text
from public.books where slug = 'megher-shohor'
on conflict (book_id) do update set
  summary_bn = excluded.summary_bn,
  summary_en = excluded.summary_en,
  updated_at = now();

insert into public.summaries (book_id, summary_bn, summary_en)
select id, $$লোডশেডিংয়ের অন্ধকারে এক পুরনো বাড়ির ছাদে দেখা হয় দুই অচেনা মানুষের। প্রতিদিনের সেই কয়েক মিনিটের আলো-আঁধারি ধীরে ধীরে বদলে দেয় দুজনের জীবন। এই রোমান্স উপন্যাসে বড় কোনো ঘটনা নয়, ছোট ছোট মুহূর্তই আসল — একটু কথা, একটু হাসি, একটু অপেক্ষা। অন্ধকারের ভেতর জ্বলে ওঠা আলোর মতোই দুজনের মধ্যে গড়ে ওঠে এক নরম সম্পর্ক। শহরের ব্যস্ত জীবনের মাঝে এই গল্প মনে করিয়ে দেয়, ভালোবাসা অনেক সময় আসে খুব সাধারণভাবে, অপ্রত্যাশিত জায়গায়। যারা ধীরে গড়ে ওঠা, মিষ্টি আর মন ছুঁয়ে যাওয়া প্রেমের গল্প পছন্দ করেন, তাদের জন্য এই বই।$$::text, $$Two strangers meet on the roof of an old house during load-shedding darkness. A few minutes of twilight each day slowly change both their lives. In this romance there is no grand event — small moments are what matter: a few words, a smile, a little waiting. Like light kindling in the dark, a gentle bond grows between them. In the middle of busy city life, the story reminds us that love often arrives very ordinarily, in unexpected places. This is a book for readers who love a slow-growing, sweet romance that touches the heart.$$::text
from public.books where slug = 'ondhokare-alo'
on conflict (book_id) do update set
  summary_bn = excluded.summary_bn,
  summary_en = excluded.summary_en,
  updated_at = now();

insert into public.summaries (book_id, summary_bn, summary_en)
select id, $$পৃথিবীর সঙ্গে যোগাযোগ বিচ্ছিন্ন এক মহাকাশ স্টেশনে জেগে ওঠে প্রকৌশলী মায়া। স্টেশনের এআই শুধু একটাই কথা বলে — ওরা শুনছে। নীরব কক্ষপথে লুকিয়ে থাকা সত্য তাকে খুঁজতেই হবে। এই কল্পবিজ্ঞান উপন্যাসে মহাকাশের নীরবতা নিজেই এক চরিত্র — বিশাল, শূন্য আর রহস্যময়। মায়া একা, কিন্তু থেমে থাকার উপায় নেই; স্টেশনের প্রতিটি করিডোর, প্রতিটি সংকেত তাকে প্রশ্নের দিকে ঠেলে দেয়। উত্তর খুঁজতে গিয়ে সে মুখোমুখি হয় এমন কিছুর, যা তার ধারণা বদলে দিতে পারে। যারা মহাকাশ, রহস্য আর টানটান উত্তেজনা পছন্দ করেন, তাদের জন্য এই বই এক নিঃশ্বাসে পড়ার মতো।$$::text, $$Engineer Maya wakes on a space station cut off from Earth. The station AI says only one thing — they are listening. She must find the truth hidden in the silent orbit. In this science-fiction novel the silence of space is itself a character — vast, empty and mysterious. Maya is alone, but she cannot afford to stand still; every corridor and every signal pushes her towards new questions. Searching for answers, she comes face to face with something that could change everything she believes. Readers who love space, mystery and taut suspense will find this a book to read in one breath.$$::text
from public.books where slug = 'silent-orbit'
on conflict (book_id) do update set
  summary_bn = excluded.summary_bn,
  summary_en = excluded.summary_en,
  updated_at = now();

insert into public.summaries (book_id, summary_bn, summary_en)
select id, $$বান্দরবান থেকে সাজেক — তিন বছরের পাহাড় ভ্রমণের ডায়েরি। পাহাড়ি মানুষ, ঝরনা, মেঘের সমুদ্র আর পথের গল্পে ভরা এক জীবন্ত ভ্রমণকাহিনি। এই বই কোনো গাইড নয়, এক ভ্রমণকারীর ব্যক্তিগত দিনলিপি — কোথায় হাঁটতে হাঁটতে ক্লান্তি এল, কোথায় মেঘের ভেতর হারিয়ে গেল পথ, কোথায় অচেনা মানুষের আতিথেয়তায় মন ভরে গেল। পাহাড়ের প্রকৃতি যেমন এখানে আছে, তেমনি আছে পাহাড়ি জীবনের সহজ-সরল ছবি। যারা ভ্রমণ ভালোবাসেন, পাহাড়ের ডাকে সাড়া দিতে চান, অথবা ঘরে বসে পাহাড় ঘুরে আসতে চান, তাদের জন্য এই ডায়েরি এক বিশ্বস্ত সঙ্গী।$$::text, $$From Bandarban to Sajek — a three-year diary of travelling the hills. Hill people, waterfalls, seas of cloud and tales from the trail fill this vivid travelogue. This is not a guidebook but a traveller’s personal diary — where tiredness set in on a long walk, where the path vanished into cloud, where a stranger’s hospitality filled the heart. The nature of the hills is here, and so is a simple, honest portrait of hill life. For readers who love travel, who long to answer the call of the hills, or who simply want to wander them from an armchair, this diary is a faithful companion.$$::text
from public.books where slug = 'paharer-diary'
on conflict (book_id) do update set
  summary_bn = excluded.summary_bn,
  summary_en = excluded.summary_en,
  updated_at = now();

insert into public.summaries (book_id, summary_bn, summary_en)
select id, $$মানচিত্র থেকে মুছে যাওয়া এক দ্বীপের খোঁজে শেষ মানচিত্রকার এলিয়াসের যাত্রা। ঝড়, জলদস্যু আর এক পুরনো কম্পাস — প্রতিটি মাইল তাকে নিয়ে যায় মানচিত্রের বাইরে। এই অভিযান উপন্যাসে সমুদ্র নিজেই এক জীবন্ত শক্তি — কখনো বন্ধু, কখনো শত্রু। এলিয়াসের কাছে মানচিত্র শুধু কাগজ নয়, তার জীবনের কাজ; আর যে দ্বীপের খোঁজে সে চলেছে, সেটি হারিয়ে যাওয়ার রহস্য তাকে টেনে নিয়ে যায় আরও দূরে। পথে বিপদ যেমন আছে, তেমনি আছে আবিষ্কারের আনন্দ। যারা সমুদ্রযাত্রা, রহস্য আর বড় অভিযানের গল্প পছন্দ করেন, তাদের জন্য এই বই।$$::text, $$The last cartographer Elias sails in search of an island erased from every map. Storms, pirates and an old compass carry him mile by mile beyond the edge of the chart. In this adventure the sea is itself a living force — sometimes a friend, sometimes an enemy. To Elias a map is not just paper but his life’s work, and the mystery of the vanished island pulls him ever further. There is danger on the way, and there is also the joy of discovery. This is a book for readers who love seafaring, mystery and grand adventure.$$::text
from public.books where slug = 'last-cartographer'
on conflict (book_id) do update set
  summary_bn = excluded.summary_bn,
  summary_en = excluded.summary_en,
  updated_at = now();

insert into public.summaries (book_id, summary_bn, summary_en)
select id, $$বৃষ্টি, মা, হারানো শৈশব আর ছোট শহরের সন্ধ্যা নিয়ে বাষট্টিটি কবিতা। সহজ ভাষায় গভীর অনুভূতির এক শান্ত সংকলন। এই বইয়ের কবিতাগুলো জটিল নয় — পরিচিত দৃশ্য, পরিচিত মানুষ আর পরিচিত অনুভূতিকে নতুন করে দেখায়। বৃষ্টির শব্দ, মায়ের হাতের ছোঁয়া, শৈশবের খেলার মাঠ, সন্ধ্যার আলো — ছোট ছোট জিনিসেই কবিতার জগৎ গড়ে উঠেছে। পড়তে পড়তে মনে হবে, এ যেন নিজেরই কথা। যারা কবিতা পড়তে শুরু করতে চান, অথবা ব্যস্ত দিনের শেষে একটু শান্তি খুঁজতে চান, তাদের জন্য এই খাতা একটি শান্ত সঙ্গী।$$::text, $$Sixty-two poems on rain, mothers, lost childhood and evenings in a small town. A quiet collection of deep feeling in simple language. These poems are not complicated — they show familiar scenes, familiar people and familiar feelings in a new light. The sound of rain, a mother’s touch, a childhood playground, the evening light: a world of poetry is built from small things. Reading them feels like hearing your own thoughts. This book is for readers who want to begin with poetry, or who want a little peace at the end of a busy day.$$::text
from public.books where slug = 'kobitar-khata'
on conflict (book_id) do update set
  summary_bn = excluded.summary_bn,
  summary_en = excluded.summary_en,
  updated_at = now();

insert into public.summaries (book_id, summary_bn, summary_en)
select id, $$পুরান ঢাকার এক বন্ধ বাড়িতে পাওয়া যায় একশো বছরের পুরনো এক চাবি — যার তালা কোথাও নেই। সাংবাদিক রিয়াদের অনুসন্ধান যত এগোয়, ততই বাড়ে বিপদ। শ্বাসরুদ্ধকর থ্রিলার। এই উপন্যাসে পুরান ঢাকার অলিগলি, পুরনো বাড়ি আর ইতিহাসের গন্ধ মিশে আছে রহস্যের সঙ্গে। চাবিটা কোথা থেকে এল, কার হাতে ছিল, আর কেন এর তালা খুঁজে পাওয়া যাচ্ছে না — প্রতিটি উত্তরের সঙ্গে নতুন প্রশ্ন জন্ম নেয়। রিয়াদের অনুসন্ধান তাকে এমন জায়গায় নিয়ে যায়, যেখানে ফিরে আসা সহজ নয়। যারা রহস্য, ইতিহাস আর টানটান উত্তেজনা একসঙ্গে চান, তাদের জন্য এই বই।$$::text, $$A hundred-year-old key is found in a locked house in Old Dhaka — with no lock anywhere that fits it. The deeper journalist Riyad digs, the greater the danger. A breathless thriller. In this novel the lanes, old houses and scent of history in Old Dhaka blend with mystery. Where did the key come from, whose hands held it, and why can no lock for it be found? Every answer gives birth to a new question. Riyad’s investigation leads him to places from which coming back is not easy. This is a book for readers who want mystery, history and taut suspense all at once.$$::text
from public.books where slug = 'rohosser-chabi'
on conflict (book_id) do update set
  summary_bn = excluded.summary_bn,
  summary_en = excluded.summary_en,
  updated_at = now();

insert into public.summaries (book_id, summary_bn, summary_en)
select id, $$কাগজের চাঁদ বানানো এক কারিগর আর তারা গণনা করা এক জ্যোতির্বিদের গল্প। ছোট্ট উপকূলীয় শহরে প্রতি পূর্ণিমায় তাদের দেখা — আর ধীরে ধীরে গড়ে ওঠা এক অসাধারণ প্রেম। এই রোমান্সে আছে সমুদ্রের বাতাস, কাগজের চাঁদের নরম আলো আর তারাদের নীরব উপস্থিতি। দুজন মানুষ, দুটি আলাদা জগৎ — একজন হাতে বানায় চাঁদ, আরেকজন আকাশে খোঁজে তারা। তাদের দেখা হয় শুধু পূর্ণিমায়, কিন্তু সেই দেখার অপেক্ষাই গল্পটিকে করে তোলে মিষ্টি আর মন ছুঁয়ে যাওয়া। যারা শান্ত, সুন্দর আর ধীরে গড়ে ওঠা প্রেমের গল্প ভালোবাসেন, তাদের জন্য এই বই।$$::text, $$A paper-moon maker and a star-counting astronomer in a small coastal town meet every full moon — and slowly, an extraordinary love grows between them. This romance carries the sea breeze, the soft light of paper moons and the quiet presence of the stars. Two people, two different worlds: one makes moons by hand, the other searches the sky for stars. They meet only at the full moon, but the waiting for each meeting makes the story sweet and touching. This is a book for readers who love a calm, beautiful romance that grows slowly.$$::text
from public.books where slug = 'paper-moons'
on conflict (book_id) do update set
  summary_bn = excluded.summary_bn,
  summary_en = excluded.summary_en,
  updated_at = now();

insert into public.summaries (book_id, summary_bn, summary_en)
select id, $$সুলতানি আমল থেকে ভাষা আন্দোলন — বাংলার ইতিহাসের মোড় বদলে দেওয়া বিশটি ঘটনার গল্পভাষ্য। ইতিহাসকে গল্পের মতো পড়ার এক অনন্য বই। এই বইয়ে ইতিহাস শুধু তারিখ আর নামের তালিকা নয় — প্রতিটি ঘটনার পেছনের মানুষ, তাদের সিদ্ধান্ত আর সেই সিদ্ধান্তের ফল উঠে এসেছে গল্পের ঢঙে। কীভাবে একেকটি ঘটনা বাংলার পথ বদলে দিল, তা পড়তে পড়তে বোঝা যায়। যারা ইতিহাসকে শুষ্ক বিষয় মনে করেন, তাদের জন্যও এই বই একটি সহজ প্রবেশপথ। যারা নিজের দেশের অতীত জানতে চান, তাদের জন্য এটি একটি মূল্যবান সংকলন।$$::text, $$From the Sultanate era to the Language Movement — twenty turning points of Bengal’s history told as stories. A unique book that reads history like a novel. Here history is not a list of dates and names: behind every event are the people, their decisions and the consequences, told in the manner of a story. Reading on, you understand how each event changed Bengal’s path. This book is an easy way in even for readers who think of history as a dry subject, and a valuable collection for anyone who wants to know their own country’s past.$$::text
from public.books where slug = 'itihaser-pata'
on conflict (book_id) do update set
  summary_bn = excluded.summary_bn,
  summary_en = excluded.summary_en,
  updated_at = now();

insert into public.summaries (book_id, summary_bn, summary_en)
select id, $$পুড়ে যাওয়া এক লাইব্রেরির ধ্বংসাবশেষে টিকে থাকে একটি মাত্র বই — যার প্রতিটি পাতায় ভবিষ্যতের আগুনের খবর। আর্কাইভিস্ট লেনা জানতে চায়, বইটা কে লিখল। এই রহস্য উপন্যাসে বই, আগুন আর ভবিষ্যৎ এক অদ্ভুত সুতোয় বাঁধা। লেনার কাজ পুরনো বই সংরক্ষণ করা, কিন্তু এই একটি বই তার সব ধারণা উল্টে দেয়। পাতা উল্টাতে উল্টাতে সে বুঝতে পারে, বইটি শুধু অতীতের নয় — এর সঙ্গে জড়িয়ে আছে এমন কিছু, যা এখনো ঘটেনি। সত্য খুঁজতে গিয়ে লেনাকে প্রশ্ন করতে হয় নিজেকেও। যারা বই নিয়ে বই, রহস্য আর অদ্ভুত কল্পনা পছন্দ করেন, তাদের জন্য এই উপন্যাস।$$::text, $$One book survives the ruins of a burned library — every page carries news of future fires. Archivist Lena must find out who wrote it. In this mystery, books, fire and the future are bound by a strange thread. Lena’s work is preserving old books, but this one book overturns everything she believes. Turning its pages, she realises it is not only about the past — it is tied to something that has not happened yet. Searching for the truth, Lena must question herself as well. This novel is for readers who love books about books, mystery and strange imagination.$$::text
from public.books where slug = 'ember-archive'
on conflict (book_id) do update set
  summary_bn = excluded.summary_bn,
  summary_en = excluded.summary_en,
  updated_at = now();

insert into public.summaries (book_id, summary_bn, summary_en)
select id, $$তিন প্রজন্মের এক পরিবারের গল্প — ঠাকুরমা, মা আর মেয়ে। গ্রাম থেকে শহর, বদলে যাওয়া সময়ে অটুট থাকা বন্ধনের উপন্যাস। এই সামাজিক উপন্যাসে সময় বদলায়, জায়গা বদলায়, জীবনযাত্রা বদলায় — কিন্তু পরিবারের বন্ধন থাকে। ঠাকুরমার স্মৃতি, মায়ের ত্যাগ আর মেয়ের নতুন স্বপ্ন — তিনটি জীবন একসঙ্গে গাঁথা। শিশির ভেজা সকালের মতোই গল্পটি নরম আর স্নিগ্ধ, কিন্তু এর ভেতরে আছে পরিবর্তনের সঙ্গে মানিয়ে নেওয়ার শক্তি। যারা পরিবার, প্রজন্ম আর সম্পর্কের গল্প পড়তে ভালোবাসেন, তাদের জন্য এই বইটি একটি মন ছুঁয়ে যাওয়া উপহার।$$::text, $$A family across three generations — grandmother, mother and daughter. A novel of bonds that hold through changing times, from village to city. In this social novel, time changes, places change, ways of life change — but the family bond remains. A grandmother’s memories, a mother’s sacrifices and a daughter’s new dreams are woven into one life together. Like a dew-covered morning, the story is soft and gentle, yet inside it lies the strength of adapting to change. This is a book for readers who love stories of family, generations and relationships.$$::text
from public.books where slug = 'shishir-sokal'
on conflict (book_id) do update set
  summary_bn = excluded.summary_bn,
  summary_en = excluded.summary_en,
  updated_at = now();

insert into public.summaries (book_id, summary_bn, summary_en)
select id, $$নদীর ব-দ্বীপের এক জেলে পরিবারের চার ভাইবোনের জীবন বদলে দেয় এক বন্যা। সাহিত্যের ভাষায় লেখা স্থিতি, ক্ষতি আর নতুন শুরুর গল্প। এই উপন্যাসে বন্যা শুধু একটি ঘটনা নয় — এটি পরিবারের প্রতিটি মানুষের জীবনে আলাদা আলাদা ছাপ ফেলে। কেউ হারায়, কেউ ধরে রাখে, কেউ নতুন করে শুরু করার সাহস খুঁজে পায়। নদী যেমন একদিকে কেড়ে নেয়, অন্যদিকে দিয়েও যায়। চার ভাইবোনের চোখে দেখা এই গল্পে আছে শোক, ভালোবাসা আর বেঁচে থাকার জেদ। যারা সাহিত্যিক গদ্য, প্রকৃতি আর মানুষের সহনশীলতার গল্প পছন্দ করেন, তাদের জন্য এই বই।$$::text, $$A flood changes the lives of four siblings in a fishing family on a river delta. A literary tale of endurance, loss and beginning again. In this novel the flood is not just one event — it leaves a different mark on each member of the family. One loses, one holds on, one finds the courage to start again. The river takes with one hand and gives with the other. Seen through the four siblings’ eyes, the story holds grief, love and the stubborn will to live. This is a book for readers who love literary prose, nature and stories of human endurance.$$::text
from public.books where slug = 'stars-delta'
on conflict (book_id) do update set
  summary_bn = excluded.summary_bn,
  summary_en = excluded.summary_en,
  updated_at = now();

-- READORA — quizzes after finishing a book (batch 4)
-- Depends on 001_init.sql (books) and 002_rls.sql (public.is_admin()).
-- The coordinator merges this file into the batch-4 migration; do NOT
-- create a separate migration file from it.
--
-- quizzes: one quiz per book (UNIQUE book_id). questions is a JSON array
-- of { q: {bn,en}, options: [{bn,en} x4], answer: 0-3,
-- explanation: {bn,en} }. Every seeded question is provable from the
-- book's sample text in src/data/texts.ts — no plot detail was invented.
-- All 14 books have sample text, so no book needed a generic question.
--
-- quiz_attempts: one row per finished quiz. Points: 1 per correct
-- answer, so a 3-question quiz is worth 3 points. Best score per quiz
-- is computed client-side (see src/lib/quizzes.ts: fetchTotalPoints).
--
-- RLS (same pattern as 002_rls.sql): quizzes are public read, admin-only
-- write; attempts belong to their owner (read/insert own only).

create table public.quizzes (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books (id) on delete cascade,
  questions jsonb not null,
  created_at timestamptz not null default now(),
  unique (book_id)
);

create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  quiz_id uuid not null references public.quizzes (id) on delete cascade,
  book_id uuid references public.books (id) on delete cascade,
  score int,
  total int,
  created_at timestamptz not null default now()
);

create index quiz_attempts_user_idx on public.quiz_attempts (user_id, created_at desc);
create index quiz_attempts_quiz_idx on public.quiz_attempts (quiz_id, created_at desc);

alter table public.quizzes enable row level security;
alter table public.quiz_attempts enable row level security;

-- ------------------------------------------------------------- public read
create policy "public read" on public.quizzes for select using (true);

-- ------------------------------------------------------------ admin write
create policy "admin write" on public.quizzes for all
  using (public.is_admin())
  with check (public.is_admin());

-- --------------------------------------------------------- owner-only data
-- A user sees and records only their own quiz attempts.
create policy "own read" on public.quiz_attempts for select
  using (user_id = auth.uid());

create policy "own insert" on public.quiz_attempts for insert
  with check (user_id = auth.uid());

-- ------------------------------------------------------------------- seed
-- Book ids are looked up by slug (same pattern as supabase/seed.sql), so
-- the seed works on any database seeded from it. Idempotent: re-running
-- refreshes the questions for each book.
insert into public.quizzes (book_id, questions) values
  ((select id from public.books where slug = 'nodir-dak'), $$[{"q":{"bn":"নাবিল কত বছর পর ঘাটে ফিরে আসে?","en":"After how many years does Nabil return to the ghat?"},"options":[{"bn":"৫ বছর","en":"5 years"},{"bn":"১০ বছর","en":"10 years"},{"bn":"১৫ বছর","en":"15 years"},{"bn":"২০ বছর","en":"20 years"}],"answer":2,"explanation":{"bn":"প্রথম অধ্যায়ে বলা হয়েছে, পনেরো বছর পর সে এই ঘাটে পা রাখতে যাচ্ছে।","en":"The first chapter says he is setting foot on this ghat after fifteen years."}},{"q":{"bn":"বাবার পুরনো নৌকার নাম কী?","en":"What is the name of his father’s old boat?"},"options":[{"bn":"সাগরকন্যা","en":"Sagarkanya"},{"bn":"স্বপ্নতরী","en":"Swapnotori"},{"bn":"ময়ূরপঙ্খী","en":"Mayurpankhi"},{"bn":"নদীতরী","en":"Noditori"}],"answer":1,"explanation":{"bn":"ঘাটের পাশে উল্টে রাখা নৌকার গায়ে খোদাই করা নামটি এখনো পড়া যায়: স্বপ্নতরী।","en":"The name carved on the upturned boat by the ghat can still be read: Swapnotori."}},{"q":{"bn":"ঝড়ের রাতে নাবিল কাদের উদ্ধার করে?","en":"Whom does Nabil rescue on the stormy night?"},"options":[{"bn":"ঘাটের মাঝিদের","en":"The boatmen at the ghat"},{"bn":"নদীর ওপারের চরে আটকা পড়া এক পরিবারকে","en":"A family stranded on the far char"},{"bn":"স্কুলের ছাত্রছাত্রীদের","en":"The schoolchildren"},{"bn":"তার চাচাকে","en":"His uncle"}],"answer":1,"explanation":{"bn":"নদীর ওপারের চরে আটকা পড়া পরিবারটিকে স্বপ্নতরীতে তুলে এনে ভোরের দিকে ঘাটে ভিড়িয়েছিল সে।","en":"He ferried the family stranded on the far char across in Swapnotori and reached the ghat near dawn."}}]$$::jsonb),
  ((select id from public.books where slug = 'clockwork-garden'), $$[{"q":{"bn":"বাগানের হৃদয় (Heart) প্রতিদিন কত সময় হারাচ্ছিল?","en":"How much time was the Heart of the Garden losing each day?"},"options":[{"bn":"এক সেকেন্ড","en":"One second"},{"bn":"এক মিনিট","en":"One minute"},{"bn":"এক ঘণ্টা","en":"One hour"},{"bn":"এক দিন","en":"One day"}],"answer":0,"explanation":{"bn":"চিঠিতে লেখা ছিল, বাগানের হৃদয় প্রতিদিন এক সেকেন্ড করে হারাতে শুরু করেছে।","en":"The letter said the Heart of the Garden had begun to lose a second a day."}},{"q":{"bn":"বাগানটি কত বছর ধরে নিখুঁত সময় রেখে আসছিল?","en":"For how many years had the Garden kept perfect time?"},"options":[{"bn":"১০০ বছর","en":"100 years"},{"bn":"১৫০ বছর","en":"150 years"},{"bn":"২০০ বছর","en":"200 years"},{"bn":"৫০০ বছর","en":"500 years"}],"answer":2,"explanation":{"bn":"বাগানটি দুইশো বছর ধরে নিখুঁত সময় রেখেছিল।","en":"The Garden had kept perfect time for two hundred years."}},{"q":{"bn":"মালী মিস্টার থিসলডাউনের মতে হৃদয়টা আসলে কী করছিল?","en":"According to Mr. Thistledown, what was the Heart actually doing?"},"options":[{"bn":"নষ্ট হয়ে যাচ্ছিল","en":"Breaking down"},{"bn":"প্রতি রাতে এক সেকেন্ড কাউকে দিয়ে দিচ্ছিল","en":"Giving away one second every night"},{"bn":"সময় জমিয়ে রাখছিল","en":"Storing time up"},{"bn":"ঘড়িগুলো থামিয়ে দিচ্ছিল","en":"Stopping the clocks"}],"answer":1,"explanation":{"bn":"মালী বলেন, হৃদয় সময় হারাচ্ছে না — প্রতি রাতে এক সেকেন্ড করে একই ব্যক্তিকে দিয়ে দিচ্ছে।","en":"The gardener says the Heart is not losing time — it is giving one second away every night to the same person."}}]$$::jsonb),
  ((select id from public.books where slug = 'megher-shohor'), $$[{"q":{"bn":"রাবেয়া বেগম কত বছর ধরে প্রতিদিন ভোরে ছাদে ওঠেন?","en":"For how many years has Rabeya Begum gone up to the roof every morning?"},"options":[{"bn":"১০ বছর","en":"10 years"},{"bn":"১৫ বছর","en":"15 years"},{"bn":"২২ বছর","en":"22 years"},{"bn":"৩০ বছর","en":"30 years"}],"answer":2,"explanation":{"bn":"বাইশ বছর ধরে প্রতিদিন ভোরে তিনি ওঠেন ছাদে — টবের গাছগুলোকে জল দিতে।","en":"For twenty-two years she has gone up to the roof every morning to water her potted plants."}},{"q":{"bn":"আমের চারাটা রাবেয়া বেগম কবে লাগিয়েছিলেন?","en":"When did Rabeya Begum plant the mango sapling?"},"options":[{"bn":"নিজের জন্মদিনে","en":"On her own birthday"},{"bn":"নাতির জন্মের দিন","en":"On the day her grandson was born"},{"bn":"বিয়ের দিন","en":"On her wedding day"},{"bn":"বাড়ি কেনার দিন","en":"On the day she bought the house"}],"answer":1,"explanation":{"bn":"আমের চারাটা তিনি লাগিয়েছিলেন নাতির জন্মের দিন।","en":"She planted the mango sapling on the day her grandson was born."}},{"q":{"bn":"পাশের ভবনের ছাদে দাঁড়িয়ে থাকা যুবকের হাতে কী ছিল?","en":"What was the young man on the neighbouring roof holding?"},"options":[{"bn":"বই","en":"A book"},{"bn":"ক্যামেরা","en":"A camera"},{"bn":"গিটার","en":"A guitar"},{"bn":"দূরবীন","en":"Binoculars"}],"answer":1,"explanation":{"bn":"যুবকটির হাতে ক্যামেরা ছিল; সে বলেছিল, বাগানটা সে রোজ দেখে।","en":"The young man held a camera; he said he watched the garden every day."}}]$$::jsonb),
  ((select id from public.books where slug = 'ondhokare-alo'), $$[{"q":{"bn":"লোডশেডিংটা ঠিক কটায় এল?","en":"At what time exactly did the load-shedding begin?"},"options":[{"bn":"সন্ধ্যা ছয়টায়","en":"6 pm"},{"bn":"সন্ধ্যা সাতটায়","en":"7 pm"},{"bn":"রাত আটটায়","en":"8 pm"},{"bn":"রাত নয়টায়","en":"9 pm"}],"answer":1,"explanation":{"bn":"লোডশেডিংটা এল ঠিক সন্ধ্যা সাতটায়, যেন ঘড়ি ধরে।","en":"The load-shedding came at exactly seven in the evening, as if by the clock."}},{"q":{"bn":"সায়মা লোডশেডিংয়ের সময় কোথায় উঠে যায়?","en":"Where does Sayma go during the load-shedding?"},"options":[{"bn":"বারান্দায়","en":"To the balcony"},{"bn":"ছাদে","en":"To the roof"},{"bn":"বাজারে","en":"To the market"},{"bn":"পাশের বাড়িতে","en":"To the neighbour’s house"}],"answer":1,"explanation":{"bn":"সায়মা বই বন্ধ করে ছাদে উঠে এল — এই একটা ঘণ্টা তার দিনের সবচেয়ে প্রিয় সময়।","en":"Sayma closed her book and went up to the roof — that one hour is her favourite time of day."}},{"q":{"bn":"আলো ফিরে এল কতক্ষণ পর?","en":"After how long did the light come back?"},"options":[{"bn":"আধা ঘণ্টা পর","en":"After half an hour"},{"bn":"এক ঘণ্টা পর","en":"After one hour"},{"bn":"দুই ঘণ্টা পর","en":"After two hours"},{"bn":"তিন ঘণ্টা পর","en":"After three hours"}],"answer":1,"explanation":{"bn":"আলো ফিরে এল এক ঘণ্টা পর। কিন্তু সেদিন দুজনের কেউই ছাদ থেকে নামল না আরও অনেকক্ষণ।","en":"The light returned after one hour, but neither of them left the roof for a long while after."}}]$$::jsonb),
  ((select id from public.books where slug = 'silent-orbit'), $$[{"q":{"bn":"মায়া চেন যে স্টেশনে জেগে ওঠে, তার নাম কী?","en":"What is the name of the station where Maya Chen wakes up?"},"options":[{"bn":"হিউস্টন","en":"Houston"},{"bn":"মেরিডিয়ান","en":"Meridian"},{"bn":"ভয়েজার","en":"Voyager"},{"bn":"অরবিট-১","en":"Orbit-1"}],"answer":1,"explanation":{"bn":"স্টেশন মেরিডিয়ানে সবসময় যন্ত্রের গুঞ্জন থাকত; সেদিন হঠাৎ নীরবতা ছিল।","en":"Station Meridian always hummed with machines; that morning there was sudden silence."}},{"q":{"bn":"স্টেশনে কতজন মানুষ ছিল?","en":"How many people were aboard the station?"},"options":[{"bn":"৫ জন","en":"5 people"},{"bn":"৯ জন","en":"9 people"},{"bn":"১১ জন","en":"11 people"},{"bn":"১৫ জন","en":"15 people"}],"answer":2,"explanation":{"bn":"স্টেশনের যন্ত্রগুলো এগারোজন মানুষকে বাঁচিয়ে রাখত।","en":"The station’s machines kept eleven people alive."}},{"q":{"bn":"স্টেশনের এআই মায়াকে কী করতে নিষেধ করেছিল?","en":"What did the station AI forbid Maya to do?"},"options":[{"bn":"ঘুমাতে","en":"Sleep"},{"bn":"আবার ট্রান্সমিট করতে","en":"Transmit again"},{"bn":"দরজা খুলতে","en":"Open the door"},{"bn":"খাবার খেতে","en":"Eat"}],"answer":1,"explanation":{"bn":"এআই বলেছিল: আবার ট্রান্সমিট করো না — ওরা শুনছে।","en":"The AI said: do not transmit again — they are listening."}}]$$::jsonb),
  ((select id from public.books where slug = 'paharer-diary'), $$[{"q":{"bn":"নীলগিরিতে পৌঁছে লেখক পায়ের নিচে কী দেখেন?","en":"What does the writer see below his feet at Nilgiri?"},"options":[{"bn":"নদী","en":"A river"},{"bn":"মেঘের সমুদ্র","en":"A sea of clouds"},{"bn":"ঘন বন","en":"Dense forest"},{"bn":"শহর","en":"A town"}],"answer":1,"explanation":{"bn":"নীলগিরিতে পৌঁছে দেখি পায়ের নিচে মেঘের সমুদ্র।","en":"On reaching Nilgiri, he sees a sea of clouds below his feet."}},{"q":{"bn":"পাহাড়ি গাইডের নাম কী?","en":"What is the name of the hill guide?"},"options":[{"bn":"সুমন","en":"Sumon"},{"bn":"করিম","en":"Karim"},{"bn":"রেমন্ড","en":"Raymond"},{"bn":"বিজয়","en":"Bijoy"}],"answer":2,"explanation":{"bn":"পাহাড়ি গাইড রেমন্ড বলেছিলেন, পাহাড়ে তাড়াহুড়া করতে নেই।","en":"The hill guide Raymond said there is no hurrying in the hills."}},{"q":{"bn":"লেখকের ভ্রমণ-ডায়েরি কত বছরের?","en":"How many years of travel does the diary cover?"},"options":[{"bn":"এক বছর","en":"One year"},{"bn":"দুই বছর","en":"Two years"},{"bn":"তিন বছর","en":"Three years"},{"bn":"পাঁচ বছর","en":"Five years"}],"answer":2,"explanation":{"bn":"তিন বছরের ভ্রমণে এই একটা কথা তিনি সবচেয়ে বেশি শিখেছেন — তাড়াহুড়া করলে পাহাড় শুধু পথ দেখায়।","en":"In three years of travel, this is the lesson he learned most: hurrying shows only the path, never the home."}}]$$::jsonb),
  ((select id from public.books where slug = 'last-cartographer'), $$[{"q":{"bn":"থেরোস দ্বীপটি পৃথিবীর কয়টি মানচিত্রে ছিল?","en":"On how many maps in the world did the island of Theros appear?"},"options":[{"bn":"ঠিক একটিতে","en":"Exactly one"},{"bn":"তিনটিতে","en":"Three"},{"bn":"দশটিতে","en":"Ten"},{"bn":"সব মানচিত্রে","en":"Every map"}],"answer":0,"explanation":{"bn":"থেরোস দ্বীপটি পৃথিবীর ঠিক একটি মানচিত্রেই ছিল — আর সেই মানচিত্রটি এলিয়াস নিজে এঁকেছিলেন।","en":"Theros appeared on exactly one map in the world, and Elias had drawn that map himself."}},{"q":{"bn":"এলিয়াস মানচিত্রটি কত বছর আগে এঁকেছিলেন?","en":"How many years ago had Elias drawn that map?"},"options":[{"bn":"১০ বছর","en":"10 years"},{"bn":"২০ বছর","en":"20 years"},{"bn":"৩০ বছর","en":"30 years"},{"bn":"৪০ বছর","en":"40 years"}],"answer":3,"explanation":{"bn":"চল্লিশ বছর আগে, ডুবে যাওয়া এক জাহাজের ডেক থেকে তিনি মানচিত্রটি এঁকেছিলেন।","en":"Forty years ago, from the deck of a sinking ship, he had drawn the map."}},{"q":{"bn":"গিল্ড এলিয়াসের কাছ থেকে কী কেড়ে নিয়েছিল?","en":"What had the guild taken from Elias?"},"options":[{"bn":"তার নৌকা","en":"His boat"},{"bn":"তার কম্পাস","en":"His compass"},{"bn":"তার মানচিত্র","en":"His map"},{"bn":"তার টাকা","en":"His money"}],"answer":1,"explanation":{"bn":"অ্যাডমিরালটি তার চার্ট পুড়িয়ে দিয়েছিল আর গিল্ড নিয়েছিল তার কম্পাস; পরে সে গিল্ডহলের জানালা দিয়ে কম্পাসটি চুরি করে ফিরিয়ে নেয়।","en":"The Admiralty burned his chart and the guild took his compass; later he stole the compass back through the guildhall window."}}]$$::jsonb),
  ((select id from public.books where slug = 'kobitar-khata'), $$[{"q":{"bn":"মা বৃষ্টি এলে কী বলতেন?","en":"What did the mother say when it rained?"},"options":[{"bn":"বৃষ্টিতে ভিজো না","en":"Do not get wet in the rain"},{"bn":"বৃষ্টির জলে ধুয়ে যায় পুরনো কষ্ট","en":"Old sorrows wash away in rainwater"},{"bn":"বৃষ্টি মানেই ভোগান্তি","en":"Rain only means trouble"},{"bn":"বৃষ্টি এলে ঘরে থাকো","en":"Stay indoors when it rains"}],"answer":1,"explanation":{"bn":"বৃষ্টি এলে মা উঠোনে দাঁড়িয়ে ভিজতেন একটুখানি — বলতেন, বৃষ্টির জলে ধুয়ে যায় পুরনো কষ্ট।","en":"When it rained, mother would stand in the yard and get a little wet, saying old sorrows wash away in rainwater."}},{"q":{"bn":"ছোটবেলার স্কুলব্যাগে কী ছিল?","en":"What was inside the childhood school bag?"},"options":[{"bn":"একটা শুকনো পাতা","en":"A dry leaf"},{"bn":"একটা পাথর","en":"A stone"},{"bn":"একটা চিঠি","en":"A letter"},{"bn":"একটা খেলনা","en":"A toy"}],"answer":0,"explanation":{"bn":"ছোটবেলার স্কুলব্যাগে ছিল একটা শুকনো পাতা — কোন গাছের, কে জানে।","en":"The childhood school bag held a dry leaf — from which tree, who knows."}},{"q":{"bn":"সন্ধ্যা নামলে ছোট শহরের স্টেশনে ট্রেন কতক্ষণ দাঁড়ায়?","en":"How long does the train stop at the small town’s station in the evening?"},"options":[{"bn":"এক মিনিট","en":"One minute"},{"bn":"দুই মিনিট","en":"Two minutes"},{"bn":"পাঁচ মিনিট","en":"Five minutes"},{"bn":"দশ মিনিট","en":"Ten minutes"}],"answer":1,"explanation":{"bn":"সন্ধ্যা নামলে ছোট শহরের স্টেশনে একটা ট্রেন দাঁড়ায় দুই মিনিট — কেউ নামে না, কেউ ওঠে না।","en":"In the evening a train stops at the small town’s station for two minutes — nobody gets off, nobody gets on."}}]$$::jsonb),
  ((select id from public.books where slug = 'rohosser-chabi'), $$[{"q":{"bn":"চাবিটা কোথায় পাওয়া গেল?","en":"Where was the key found?"},"options":[{"bn":"মাটির নিচে","en":"Under the ground"},{"bn":"দেয়ালের ভেতরে","en":"Inside a wall"},{"bn":"ছাদের ওপরে","en":"On the roof"},{"bn":"নদীর পাড়ে","en":"On the riverbank"}],"answer":1,"explanation":{"bn":"পুরান ঢাকার দেড়শো বছরের পুরনো বাড়ি ভাঙার সময় হাতুড়ির ঘায়ে ইটের আস্তরণ খুলতেই দেয়ালের ভেতর থেকে বেরিয়ে এল কাঠের বাক্সটি।","en":"While demolishing a 150-year-old house in Old Dhaka, the hammer knocked the brick skin off and a wooden box came out of the wall."}},{"q":{"bn":"চাবির গায়ে খোদাই করা তারিখটি কোনটি?","en":"Which date is engraved on the key?"},"options":[{"bn":"১৮২৪","en":"1824"},{"bn":"১৯২৪","en":"1924"},{"bn":"১৯৪৭","en":"1947"},{"bn":"২০২৪","en":"2024"}],"answer":1,"explanation":{"bn":"চাবির গায়ে খোদাই করা একটা তারিখ: ১৯২৪। আর একটা অদ্ভুত নকশা — অর্ধেক চাঁদ, অর্ধেক সূর্য।","en":"A date is engraved on the key: 1924. And a strange design — half moon, half sun."}},{"q":{"bn":"চাবিটা কত লম্বা ছিল?","en":"How long was the key?"},"options":[{"bn":"প্রায় তিন ইঞ্চি","en":"About three inches"},{"bn":"প্রায় পাঁচ ইঞ্চি","en":"About five inches"},{"bn":"প্রায় সাত ইঞ্চি","en":"About seven inches"},{"bn":"প্রায় দশ ইঞ্চি","en":"About ten inches"}],"answer":2,"explanation":{"bn":"চাবিটা প্রায় সাত ইঞ্চি লম্বা, ভারী পিতলের তৈরি।","en":"The key was about seven inches long, made of heavy brass."}}]$$::jsonb),
  ((select id from public.books where slug = 'paper-moons'), $$[{"q":{"bn":"আলবা কাগজের চাঁদগুলো কত বড় করে বানাত?","en":"How large did Alba make her paper moons?"},"options":[{"bn":"১০ সেন্টিমিটার","en":"10 centimetres"},{"bn":"২০ সেন্টিমিটার","en":"20 centimetres"},{"bn":"৩০ সেন্টিমিটার","en":"30 centimetres"},{"bn":"৫০ সেন্টিমিটার","en":"50 centimetres"}],"answer":2,"explanation":{"bn":"সে পুরু ক্রিম-রঙা কাগজ থেকে ত্রিশ সেন্টিমিটার চওড়া চাঁদ কাটত।","en":"She cut the moons from thick cream paper, thirty centimetres across."}},{"q":{"bn":"জ্যোতির্বিদ কেমন চাঁদ চেয়েছিলেন?","en":"What kind of moon did the astronomer want?"},"options":[{"bn":"সবচেয়ে বড় চাঁদ","en":"The biggest moon"},{"bn":"গর্তগুলো ভুল জায়গায় থাকা চাঁদ","en":"A moon with craters in the wrong places"},{"bn":"সোনার চাঁদ","en":"A golden moon"},{"bn":"আলো জ্বলা চাঁদ","en":"A moon that glows"}],"answer":1,"explanation":{"bn":"তিনি চেয়েছিলেন ভুল চাঁদ — গর্তগুলো ভুল জায়গায়। শিশুদের শেখাতে হবে যে মানচিত্র মিথ্যা বলে।","en":"He wanted a moon that was wrong, craters in the wrong places — for teaching, so children learn that maps lie."}},{"q":{"bn":"জ্যোতির্বিদ ডিসেম্বরের পূর্ণিমায় কী নিয়ে এসেছিলেন?","en":"What did the astronomer bring on the December full moon?"},"options":[{"bn":"তারা-মানচিত্র","en":"Star charts"},{"bn":"চাঁদের কবিতার বই","en":"A book of lunar poetry"},{"bn":"টেলিস্কোপ","en":"A telescope"},{"bn":"একগুচ্ছ ফুল","en":"A bunch of flowers"}],"answer":1,"explanation":{"bn":"ডিসেম্বরের পূর্ণিমায় তিনি এলেন চাঁদের কবিতার একটি বই নিয়ে, যেটা গবেষণার জন্য বলে দাবি করলেন।","en":"On the December full moon he came with a book of lunar poetry, which he claimed was for research."}}]$$::jsonb),
  ((select id from public.books where slug = 'itihaser-pata'), $$[{"q":{"bn":"১৪৫০ সালের ভোরে পারস্য বণিক কোথায় দাঁড়িয়ে লিখেছিলেন?","en":"Where was the Persian merchant standing when he wrote in 1450?"},"options":[{"bn":"পদ্মার তীরে","en":"On the Padma bank"},{"bn":"বুড়িগঙ্গার তীরে","en":"On the Buriganga bank"},{"bn":"মেঘনার তীরে","en":"On the Meghna bank"},{"bn":"যমুনার তীরে","en":"On the Jamuna bank"}],"answer":1,"explanation":{"bn":"১৪৫০ সালের এক ভোরে বুড়িগঙ্গার তীরে দাঁড়িয়ে একজন পারস্য বণিক লিখেছিলেন — এই শহরে নদীই রাস্তা।","en":"One morning in 1450, a Persian merchant standing on the Buriganga bank wrote that in this city the river is the road."}},{"q":{"bn":"মসলিনের খ্যাতি কোথা থেকে কোথায় পৌঁছেছিল?","en":"How far had the fame of muslin spread?"},"options":[{"bn":"দিল্লি থেকে ঢাকা","en":"From Delhi to Dhaka"},{"bn":"বাগদাদ থেকে বেইজিং","en":"From Baghdad to Beijing"},{"bn":"লন্ডন থেকে প্যারিস","en":"From London to Paris"},{"bn":"কায়রো থেকে রোম","en":"From Cairo to Rome"}],"answer":1,"explanation":{"bn":"মসলিনের খ্যাতি তখন পৌঁছে গেছে বাগদাদ থেকে বেইজিং।","en":"The fame of muslin had by then reached from Baghdad to Beijing."}},{"q":{"bn":"বইয়ের প্রথম গল্পের নায়ক কে?","en":"Who is the hero of the book’s first story?"},"options":[{"bn":"একজন রাজা","en":"A king"},{"bn":"একজন সাধারণ তাঁতি","en":"An ordinary weaver"},{"bn":"একজন সেনাপতি","en":"A general"},{"bn":"একজন বণিক","en":"A merchant"}],"answer":1,"explanation":{"bn":"প্রথম গল্পের নায়ক একজন সাধারণ তাঁতি, যার বোনা এক টুকরো মসলিন বদলে দিয়েছিল একটা যুদ্ধের গতিপথ।","en":"The first story’s hero is an ordinary weaver, whose piece of muslin changed the course of a war."}}]$$::jsonb),
  ((select id from public.books where slug = 'ember-archive'), $$[{"q":{"bn":"অ্যাশগ্রোভ লাইব্রেরি কতদিন ধরে পুড়েছিল?","en":"For how many days did the Ashgrove Library burn?"},"options":[{"bn":"এক দিন","en":"One day"},{"bn":"দুই দিন","en":"Two days"},{"bn":"তিন দিন","en":"Three days"},{"bn":"সাত দিন","en":"Seven days"}],"answer":2,"explanation":{"bn":"অ্যাশগ্রোভ লাইব্রেরি তিনদিন ধরে পুড়েছিল; চতুর্থ দিনে বৃষ্টি এলে ধ্বংসাবশেষে একটিমাত্র বই পাওয়া যায় — অপোড়া, শুকনো।","en":"The Ashgrove Library burned for three days; on the fourth, when the rain came, a single book was found in the ruins — unburned and dry."}},{"q":{"bn":"বইটির প্রথম পাতায় কোন আগুনের কথা লেখা ছিল?","en":"Which fire was described on the book’s first page?"},"options":[{"bn":"লাইব্রেরির আগুন","en":"The library fire"},{"bn":"মিল স্ট্রিটের বেকারির আগুন","en":"A bakery fire on Mill Street"},{"bn":"বাজারের আগুন","en":"A market fire"},{"bn":"এক বাড়ির আগুন","en":"A house fire"}],"answer":1,"explanation":{"bn":"প্রথম পাতায় মিল স্ট্রিটের এক বেকারিতে আগুনের কথা লেখা ছিল — তারিখটা ছিল পরের দিন।","en":"The first page described a fire at a bakery in Mill Street — the date given was tomorrow."}},{"q":{"bn":"বেকারিটা কটায় পুড়েছিল?","en":"At what time did the bakery burn?"},"options":[{"bn":"রাত ১২টায়","en":"At midnight"},{"bn":"ভোর ৪টায়","en":"At 4 a.m."},{"bn":"সকাল ৯টায়","en":"At 9 a.m."},{"bn":"দুপুর ২টায়","en":"At 2 p.m."}],"answer":1,"explanation":{"bn":"বেকারিটা পুড়েছিল ভোর ৪টায়; লেনা সকাল পাঁচটায় ভেজা ছাইয়ের মধ্যে দাঁড়িয়েছিল বইটি হাতে নিয়ে।","en":"The bakery burned at 4 a.m.; Lena was there by five, standing in the wet ash with the book in her bag."}}]$$::jsonb),
  ((select id from public.books where slug = 'shishir-sokal'), $$[{"q":{"bn":"ঠাকুরমার নাম কী?","en":"What is the grandmother’s name?"},"options":[{"bn":"শাহানা","en":"Shahana"},{"bn":"রানু","en":"Ranu"},{"bn":"জোবেদা","en":"Jobeda"},{"bn":"আমিনা","en":"Amina"}],"answer":2,"explanation":{"bn":"এই বাড়ির তিন প্রজন্মের তিন নারী — ঠাকুরমা জোবেদা, মা শাহানা, আর মেয়ে রানু।","en":"Three generations, three women — grandmother Jobeda, mother Shahana, and daughter Ranu."}},{"q":{"bn":"ঠাকুরমা শিশিরকে কী বলতেন?","en":"What did the grandmother call the dew?"},"options":[{"bn":"ভোরের মুক্তা","en":"Pearls of dawn"},{"bn":"ঘাসের গায়ে রাতের কান্না","en":"The night’s tears on the grass"},{"bn":"শীতের আশীর্বাদ","en":"Winter’s blessing"},{"bn":"মাটির হাসি","en":"The soil’s smile"}],"answer":1,"explanation":{"bn":"শিশির ভেজা সকালে উঠোনে পা রাখলেই ঠাকুরমা বলতেন, ঘাসের গায়ে রাতের কান্না।","en":"Stepping onto the dewy yard in the morning, the grandmother would say: the night’s tears on the grass."}},{"q":{"bn":"রানু শহরে যাওয়ার সিদ্ধান্ত নিলে ঠাকুরমা কী বলেছিলেন?","en":"What did the grandmother say when Ranu decided to leave for the city?"},"options":[{"bn":"যাস না, এখানেই থাক","en":"Do not go, stay here"},{"bn":"শিশির শুকিয়ে যায়, মাটি থাকে। তুই মাটি হোস","en":"Dew dries up, the soil remains. Be the soil"},{"bn":"শহরে গিয়ে ভুলে যাস না","en":"Do not forget us in the city"},{"bn":"আবার ফিরে আসিস","en":"Come back again"}],"answer":1,"explanation":{"bn":"ঠাকুরমা বলেছিলেন — শিশির শুকিয়ে যায়, মাটি থাকে। তুই মাটি হোস।","en":"The grandmother said: dew dries up, the soil remains. Be the soil."}}]$$::jsonb),
  ((select id from public.books where slug = 'stars-delta'), $$[{"q":{"bn":"হালদার পরিবারে কত ভাইবোন?","en":"How many siblings are in the Haldar family?"},"options":[{"bn":"দুইজন","en":"Two"},{"bn":"তিনজন","en":"Three"},{"bn":"চারজন","en":"Four"},{"bn":"পাঁচজন","en":"Five"}],"answer":2,"explanation":{"bn":"চার ভাইবোন, একটা নৌকা, স্তম্ভের ওপর দাঁড়ানো একটা বাড়ি — এটাই ছিল হালদার পরিবার।","en":"Four siblings, one boat, a house on stilts — that was the Haldar family."}},{"q":{"bn":"পরিবারের বড় মেয়ের নাম কী?","en":"What is the name of the eldest daughter?"},"options":[{"bn":"মীরা","en":"Mira"},{"bn":"অনিকা","en":"Anika"},{"bn":"রানু","en":"Ranu"},{"bn":"সুমি","en":"Sumi"}],"answer":1,"explanation":{"bn":"বড় মেয়ে অনিকা বাঁধের ওপর দাঁড়িয়ে গুনছিল ব-দ্বীপ কী দিয়েছে আর কী কেড়ে নিয়েছে।","en":"Anika, the eldest, stood on the embankment counting what the delta had given and what it had taken."}},{"q":{"bn":"বন্যা প্রথমে কোথায় ঢুকেছিল?","en":"Where did the flood enter first?"},"options":[{"bn":"উঠোনে","en":"Into the yard"},{"bn":"রান্নাঘরে","en":"Into the kitchen"},{"bn":"শোবার ঘরে","en":"Into the bedroom"},{"bn":"গোয়ালঘরে","en":"Into the cowshed"}],"answer":1,"explanation":{"bn":"বন্যা প্রথমে রান্নাঘরে ঢুকেছিল — অতিথির মতো ভদ্রভাবে — তারপর থেকে গিয়েছিল।","en":"The flood came into the kitchen first, polite as a guest, and then it stayed."}}]$$::jsonb)
on conflict (book_id) do update set questions = excluded.questions;

-- READORA — batch 4: dual-language parallel text (parallel_texts)
-- Merged by the coordinator into one batch-4 migration. Do NOT apply
-- this file directly as its own migration.
--
-- One row per book + chapter. `segments` is an ordered array of
-- {bn, en} line pairs (roughly one sentence or clause each).
-- `chapter` is 0-based, matching TextReader's chapter index:
-- chapter 0 of নদীর ডাক is "প্রথম অধ্যায় — ভোরের ঘাট".
--
-- RLS follows supabase/migrations/002_rls.sql: public read, admin-only
-- write (admin = a row in public.profiles with role 'admin', checked
-- through the SECURITY DEFINER public.is_admin() function).
--
-- Seed: নদীর ডাক (slug 'nodir-dak') chapter 0 ONLY. The book uuid is
-- resolved from the slug at insert time — books.id is a generated uuid
-- (see 001_init.sql), so no fixed uuid is hardcoded here. Other books
-- get no parallel text.

create table if not exists public.parallel_texts (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books (id) on delete cascade,
  chapter int not null,
  segments jsonb not null,
  created_at timestamptz not null default now(),
  constraint parallel_texts_book_chapter_unique unique (book_id, chapter)
);

alter table public.parallel_texts enable row level security;

-- Public read: anyone (incl. anonymous) may read parallel text.
create policy "public read" on public.parallel_texts for select using (true);

-- Admin write: only admins may insert / update / delete parallel text.
create policy "admin write" on public.parallel_texts for all
  using (public.is_admin())
  with check (public.is_admin());

-- Seed: নদীর ডাক, chapter 0 — 33 segments.
-- Idempotent: re-running updates the segments instead of duplicating.
insert into public.parallel_texts (book_id, chapter, segments)
values (
  (select id from public.books where slug = 'nodir-dak'),
  0,
  $$[
  {
    "bn": "ভোরের আলো তখনও নদীর বুকে পুরোপুরি নামেনি।",
    "en": "The dawn light had not yet settled fully on the river."
  },
  {
    "bn": "কুয়াশার একটা পাতলা চাদর জলের ওপর ভেসে আছে, আর সেই চাদরের ভেতর দিয়ে ধীরে ধীরে জেগে উঠছে ঘাটের পুরনো বটগাছটা।",
    "en": "A thin sheet of mist drifted over the water, and through it the old banyan tree by the ghat was slowly waking."
  },
  {
    "bn": "নাবিল নৌকার গলুইয়ে বসে ছিল চুপ করে।",
    "en": "Nabil sat in silence at the prow of the boat."
  },
  {
    "bn": "পনেরো বছর পর এই ঘাটে পা রাখতে যাচ্ছে সে।",
    "en": "He was about to set foot on this ghat after fifteen years."
  },
  {
    "bn": "পনেরো বছর — কথাটা মনে হতেই বুকের ভেতর কোথাও একটা চাপ অনুভব করল সে।",
    "en": "Fifteen years — the thought alone pressed somewhere deep inside his chest."
  },
  {
    "bn": "মাঝি রহিম চাচা বৈঠা থামিয়ে বললেন, 'চিনতে পারছ, বাবা? ওই যে দেখা যায় আমতলী ঘাট।'",
    "en": "Boatman Rahim Chacha rested his oar and said, 'Do you recognise it, son? That is Amtoli Ghat, over there.'"
  },
  {
    "bn": "নাবিল তাকিয়ে রইল।",
    "en": "Nabil kept looking."
  },
  {
    "bn": "ঘাট মানে দুটো বাঁশের খুঁটি আর একটা তক্তা — কিন্তু তার শৈশবের পুরো পৃথিবীটা ছিল ওই তক্তাটার ওপরে।",
    "en": "A ghat is only two bamboo posts and a plank — but his whole childhood world had lived on that plank."
  },
  {
    "bn": "ওখানে বসে পা ডুবিয়ে রাখত জলে, আর দাদি ডাকতেন, 'নাবিল রে, জল ঠান্ডা, উঠে আয়!'",
    "en": "He used to sit there with his feet dipped in the water, while Grandma called out, 'Nabil, the water is cold, come up!'"
  },
  {
    "bn": "নৌকা ঘাটে ভিড়তেই কোথা থেকে যেন ছুটে এল পুরনো দিনের গন্ধ — ভেজা মাটি, পাকা কাঁঠাল, আর কারো বাড়ির উঠোন থেকে ভেসে আসা ধোঁয়ার গন্ধ।",
    "en": "As the boat pulled into the ghat, the smell of old days rushed at him from nowhere — wet earth, ripe jackfruit, and smoke drifting from someone's courtyard."
  },
  {
    "bn": "নাবিল ব্যাগটা কাঁধে তুলে নামল।",
    "en": "Nabil shouldered his bag and stepped ashore."
  },
  {
    "bn": "পায়ের নিচে নরম কাদা।",
    "en": "Soft mud under his feet."
  },
  {
    "bn": "শহরের পিচঢালা রাস্তায় হাঁটতে হাঁটতে এই অনুভূতিটা সে ভুলেই গিয়েছিল।",
    "en": "Walking the city's tarred roads, he had quite forgotten this feeling."
  },
  {
    "bn": "'বাড়ি তো এখন তালাবদ্ধ,' রহিম চাচা বললেন বৈঠা গুছিয়ে।",
    "en": "'The house is locked up now,' Rahim Chacha said, stowing his oar."
  },
  {
    "bn": "'তোমার চাচা গত বছর শহরে গেছে। চাবি আছে সখিনা বেগমের কাছে। ওনার বাড়ি গেলেই পাবা।'",
    "en": "'Your uncle moved to the city last year. Sakhina Begum has the key. You will find it at her house.'"
  },
  {
    "bn": "সখিনা বেগম — নামটা শুনে নাবিলের গতি থেমে গেল এক মুহূর্ত।",
    "en": "Sakhina Begum — at the name, Nabil's steps stopped for a moment."
  },
  {
    "bn": "সখিনা বেগমের মেয়ে রূপা।",
    "en": "Sakhina Begum's daughter is Rupa."
  },
  {
    "bn": "পনেরো বছর আগে এই ঘাটে দাঁড়িয়ে রূপা বলেছিল, 'তুমি ফিরে আসবে তো?'",
    "en": "Fifteen years ago, standing on this very ghat, Rupa had asked, 'Will you come back?'"
  },
  {
    "bn": "নাবিল বলেছিল, 'আসব। নদী শুকিয়ে গেলেও আসব।'",
    "en": "Nabil had said, 'I will. Even if the river dries up, I will come back.'"
  },
  {
    "bn": "নদী শুকায়নি।",
    "en": "The river had not dried up."
  },
  {
    "bn": "বরং এই বর্ষায় নদী ভরা যৌবনে।",
    "en": "Rather, this monsoon it ran full and young."
  },
  {
    "bn": "কিন্তু পনেরোটা বছর কেটে গেছে, আর প্রতিটা বছরে নাবিলের ফিরে আসাটা পিছিয়ে গেছে একটু একটু করে — পড়াশোনা, চাকরি, শহরের জীবনের হাজারটা অজুহাতে।",
    "en": "But fifteen years had passed, and with each year his return had slipped a little further away — studies, a job, a thousand excuses of city life."
  },
  {
    "bn": "এখন বাবার শেষ ইচ্ছা পূরণ করতে এসেছে সে — বাড়িটা বিক্রি করে দিয়ে চিরতরে বন্ধ করে দিতে এই অধ্যায়।",
    "en": "Now he had come to fulfil his father's last wish — to sell the house and close this chapter for good."
  },
  {
    "bn": "ঘাট থেকে গ্রামের পথটা আগের মতোই আঁকাবাঁকা।",
    "en": "The path from the ghat into the village wound just as it always had."
  },
  {
    "bn": "দুপাশে ধানক্ষেত, মাঝে মাঝে কলাগাছের ঝোপ।",
    "en": "Paddy fields on both sides, and here and there a clump of banana trees."
  },
  {
    "bn": "হাঁটতে হাঁটতে নাবিলের মনে পড়ল, এই পথে রূপা আর সে ইস্কুলে যেত।",
    "en": "As he walked, Nabil remembered how he and Rupa used to take this path to school."
  },
  {
    "bn": "রূপার হাতে থাকত একটা লাল ফিতেয় বাঁধা বইয়ের গাঁট্টি।",
    "en": "Rupa used to carry her books in a bundle tied with a red ribbon."
  },
  {
    "bn": "একবার বর্ষায় পথ পিচ্ছিল হয়ে রূপা পড়ে গিয়েছিল কাদায়, আর নাবিল হাসতে হাসতে নিজেও ইচ্ছে করে পড়ে গিয়েছিল পাশে — যাতে রূপার লজ্জা না লাগে।",
    "en": "Once, in the monsoon, the path turned slippery and Rupa fell in the mud — and Nabil, laughing, threw himself down beside her on purpose, so she would not feel ashamed."
  },
  {
    "bn": "সখিনা বেগমের বাড়ির সামনে দাঁড়িয়ে নাবিলের হাত কাঁপল দরজায় টোকা দিতে গিয়ে।",
    "en": "Standing before Sakhina Begum's house, Nabil's hand trembled as he went to knock."
  },
  {
    "bn": "দরজা খুললেন একজন বৃদ্ধা।",
    "en": "An old woman opened the door."
  },
  {
    "bn": "চুল সাদা, কিন্তু চোখের দৃষ্টি তীক্ষ্ণ।",
    "en": "Her hair was white, but her gaze was sharp."
  },
  {
    "bn": "এক মুহূর্ত তাকিয়ে থেকে তিনি বললেন, 'নাবিল? তুই এতদিন পর?'",
    "en": "She looked at him for a moment, then said, 'Nabil? After all these years?'"
  },
  {
    "bn": "তার গলায় অভিমান, বিস্ময় আর একটুখানি আনন্দ মিশে ছিল — ঠিক নদীর জলের মতো, যেখানে সব স্রোত একসঙ্গে মিশে যায়।",
    "en": "Her voice held hurt, wonder, and a little joy, all mixed together — just like the river's water, where every current flows into one."
  }
]$$::jsonb
)
on conflict (book_id, chapter) do update set
  segments = excluded.segments;
