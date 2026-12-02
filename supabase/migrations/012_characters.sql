-- 012_characters.sql
-- READORA — Feature: চরিত্রের পরিচিতি (character introductions).
-- Depends on 001_init.sql / 002_rls.sql / 006_authors.sql.
--
-- What this adds:
--   * `characters` — one row per character of a book: name + description
--     in Bengali and English, a role ('প্রধান' = main, 'সহায়ক' =
--     supporting) and a sort order. book_id references books(id) so
--     deleting a book removes its characters (on delete cascade).
--   * RLS: public read (anyone may see a book's characters); only
--     admins and authors may insert/update/delete, via the same
--     public.is_admin() / public.is_author() helpers as 002_rls.sql
--     and 006_authors.sql. The client data layer is read-only
--     (see src/lib/characters.ts); writes are an AdminPage job.
--   * Seed rows below — ONLY for books whose sample text in
--     src/data/texts.ts actually names the character, with descriptions
--     written strictly from what that sample text says. Every other
--     book stays empty; nothing is invented.
--
-- Seed evidence (book slug → characters named in its sample text):
--   * nodir-dak — নাবিল (returns after 15 years, repairs the
--     Shopnotori, rescues a stranded family, opens a library),
--     রূপা (Sakhina Begum's daughter, village school teacher),
--     রহিম চাচা (the ghat boatman), সখিনা বেগম (keeps the house key,
--     Rupa's mother), নাবিলের বাবা (a man of the river, owner of the
--     Shopnotori), করিম শেখ (village elder at the ghat after the
--     storm rescue).
--   * clockwork-garden — Wren Halloway (apprentice clockmaker, third
--     class), Mr. Thistledown (Head Gardener, 140 years in post).
--   * megher-shohor — রাবেয়া বেগম (rooftop garden, 22 years).
--   * ondhokare-alo — সায়মা (loves the load-shedding hour on the roof).
--   * silent-orbit — Maya Chen (engineer, 11 years aboard Meridian),
--     Meridian Station AI (the station AI that warns her not to
--     transmit — a speaking entity in the text, not a person).
--   * paharer-diary — রেমন্ড (mountain guide at Nilgiri).
--   * last-cartographer — Elias Venn (cartographer of Theros).
--   * rohosser-chabi — রিয়াদ হাসান (journalist, the brass key).
--   * paper-moons — Alba (makes paper moons at Port Liss).
--   * ember-archive — Lena Okafor (senior archivist, the unburned book).
--   * shishir-sokal — ঠাকুরমা জোবেদা, মা শাহানা, রানু (three
--     generations of women, one yard at dawn).
--   * stars-delta — আনিকা (eldest of the Haldar family).
--   * kobitar-khata — NO named characters in the sample poems
--     (only an unnamed "মা"), so nothing is seeded.
--   * itihaser-pata — NO named characters in the sample chapter
--     (an unnamed Persian merchant, an unnamed weaver), so nothing
--     is seeded.
--
-- NOTE on the seed inserts: each book's rows are inserted with
-- `select ... from public.books where slug = ...`, so a missing book
-- simply seeds nothing instead of failing the migration. The
-- UNIQUE (book_id, name) constraint makes re-runs idempotent.

-- ------------------------------------------------------------ characters
create table if not exists public.characters (
  id uuid primary key default gen_random_uuid(),
  book_id uuid not null references public.books (id) on delete cascade,
  name text not null,
  name_en text,
  description text not null default '',
  description_en text not null default '',
  role text not null default 'সহায়ক' check (role in ('প্রধান', 'সহায়ক')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (book_id, name)
);

create index if not exists characters_book_idx
  on public.characters (book_id, sort_order);

alter table public.characters enable row level security;

-- Anyone may read a book's characters.
drop policy if exists "public read" on public.characters;
create policy "public read" on public.characters for select using (true);

-- Only admins and authors may write (same convention as the
-- publishers / authors tables: public.is_admin() from 002_rls.sql,
-- public.is_author() from 006_authors.sql).
drop policy if exists "admin author write" on public.characters;
create policy "admin author write" on public.characters for all
  using (public.is_admin() or public.is_author())
  with check (public.is_admin() or public.is_author());

-- ------------------------------------------------------------------- seed
-- নদীর ডাক (nodir-dak)
insert into public.characters
  (book_id, name, name_en, description, description_en, role, sort_order)
select b.id,
  'নাবিল', 'Nabil',
  'পনেরো বছর পর গ্রামের ঘাটে ফিরে আসা ছেলে। বাবার শেষ ইচ্ছা পূরণ করতে বাড়ি বিক্রি করতে এসেছিল, কিন্তু শেষে গ্রামেই থেকে যায়। বাবার পুরনো নৌকা স্বপ্নতরী মেরামত করে ঝড়ের রাতে নদীর ওপারের চরে আটকে পড়া এক পরিবারকে উদ্ধার করে; পরে ঘাটের পাশে বাবার নামে ছোট এক পাঠাগার গড়ে।',
  'Returns to his village ghat after fifteen years to sell the family house and fulfil the last wish of his father — and ends up staying. He repairs the old boat of his father, the Shopnotori, rescues a family stranded on the far char on a stormy night, and later opens a small library by the ghat in the name of his father.',
  'প্রধান', 1
from public.books b where b.slug = 'nodir-dak'
on conflict (book_id, name) do update set
  name_en = excluded.name_en,
  description = excluded.description,
  description_en = excluded.description_en,
  role = excluded.role,
  sort_order = excluded.sort_order;

insert into public.characters
  (book_id, name, name_en, description, description_en, role, sort_order)
select b.id,
  'রূপা', 'Rupa',
  'সখিনা বেগমের মেয়ে; ছোটবেলায় নাবিলের সঙ্গে এই ঘাট থেকে ইস্কুলে যেত। এখন গ্রামের স্কুলের শিক্ষিকা; পরনে সাদা-নীল শাড়ি, চোখের কোণে ছোট্ট তিল। নাবিলকে ফিরে আসার পুরনো প্রতিশ্রুতি মনে করিয়ে দেয়।',
  'The daughter of Sakhina Begum and the childhood friend of Nabil, who walked to school with him from this ghat. Now a teacher at the village school; she wears a white-and-blue sari and has a small mole at the corner of her eye. She reminds Nabil of the old promise to return.',
  'প্রধান', 2
from public.books b where b.slug = 'nodir-dak'
on conflict (book_id, name) do update set
  name_en = excluded.name_en,
  description = excluded.description,
  description_en = excluded.description_en,
  role = excluded.role,
  sort_order = excluded.sort_order;

insert into public.characters
  (book_id, name, name_en, description, description_en, role, sort_order)
select b.id,
  'রহিম চাচা', 'Rahim Chacha',
  'ঘাটের মাঝি; নৌকায় করে নাবিলকে আমতলী ঘাটে নিয়ে আসেন, বাড়ির চাবি সখিনা বেগমের কাছে আছে বলে জানান, আর স্বপ্নতরী সারাতে নাবিলকে সাহায্য করেন।',
  'The boatman of the ghat; he ferries Nabil to Amtoli ghat, tells him the house key is with Sakhina Begum, and helps Nabil repair the Shopnotori.',
  'সহায়ক', 3
from public.books b where b.slug = 'nodir-dak'
on conflict (book_id, name) do update set
  name_en = excluded.name_en,
  description = excluded.description,
  description_en = excluded.description_en,
  role = excluded.role,
  sort_order = excluded.sort_order;

insert into public.characters
  (book_id, name, name_en, description, description_en, role, sort_order)
select b.id,
  'সখিনা বেগম', 'Sakhina Begum',
  'বাড়ির চাবি যাঁর কাছে রাখা; রূপার মা। চুল সাদা, চোখের দৃষ্টি তীক্ষ্ণ; পনেরো বছর পর নাবিলকে দেখে অভিমান, বিস্ময় আর আনন্দ মেশানো গলায় ডাকেন।',
  'The woman who keeps the key to the house of Nabil, and the mother of Rupa. White-haired with sharp eyes; she greets Nabil after fifteen years with a voice mixing reproach, surprise and joy.',
  'সহায়ক', 4
from public.books b where b.slug = 'nodir-dak'
on conflict (book_id, name) do update set
  name_en = excluded.name_en,
  description = excluded.description,
  description_en = excluded.description_en,
  role = excluded.role,
  sort_order = excluded.sort_order;

insert into public.characters
  (book_id, name, name_en, description, description_en, role, sort_order)
select b.id,
  'নাবিলের বাবা', 'Father of Nabil',
  'নদীর মানুষ; বলতেন, “নদী মানুষকে শেখায় — সবকিছু ভেসে যায়, কিন্তু জল থামে না।” তাঁর নৌকা স্বপ্নতরী, আর ঘরের দেয়ালে ঝুলছে তাঁর বিবর্ণ ছবি।',
  'A man of the river, who used to say, “The river teaches us — everything drifts away, but the water never stops.” The Shopnotori was his boat, and his faded photograph hangs on the wall of the house.',
  'সহায়ক', 5
from public.books b where b.slug = 'nodir-dak'
on conflict (book_id, name) do update set
  name_en = excluded.name_en,
  description = excluded.description,
  description_en = excluded.description_en,
  role = excluded.role,
  sort_order = excluded.sort_order;

insert into public.characters
  (book_id, name, name_en, description, description_en, role, sort_order)
select b.id,
  'করিম শেখ', 'Karim Sheikh',
  'গ্রামের বৃদ্ধ; ঝড়ের রাতের উদ্ধারের পর ভোরে ঘাটে ভেজা, কাদামাখা নাবিলকে দেখে বলেন, “এই তো আমাদের নাবিল ফিরেছে।”',
  'An elder of the village; at dawn after the stormy night rescue he sees the wet, mud-covered Nabil at the ghat and says, “This is our Nabil, returned.”',
  'সহায়ক', 6
from public.books b where b.slug = 'nodir-dak'
on conflict (book_id, name) do update set
  name_en = excluded.name_en,
  description = excluded.description,
  description_en = excluded.description_en,
  role = excluded.role,
  sort_order = excluded.sort_order;

-- The Clockwork Garden (clockwork-garden)
insert into public.characters
  (book_id, name, name_en, description, description_en, role, sort_order)
select b.id,
  'Wren Halloway', 'Wren Halloway',
  'তৃতীয় শ্রেণির শিক্ষানবিশ ঘড়ি-নির্মাতা; বাগানের হৃদয় — যে বড় মেইনস্প্রিং ঋতু বদলায় আর ফুলকে ফোটার সময় বলে — প্রতিদিন এক সেকেন্ড করে হারাচ্ছে বলে তাকে ডাকা হয়। সে শোনে কান দিয়ে নয়, চোয়ালের হাড় দিয়ে — যন্ত্রের গভীর সুর সেভাবেই ধরা পড়ে।',
  'Apprentice clockmaker, third class, called in because the Heart of the Garden — the great mainspring that turns the seasons and tells the flowers when to bloom — has begun losing a second a day. She listens the way her master taught her: not with her ears, but with the bones of her jaw, where the deepest notes of a machine are felt.',
  'প্রধান', 1
from public.books b where b.slug = 'clockwork-garden'
on conflict (book_id, name) do update set
  name_en = excluded.name_en,
  description = excluded.description,
  description_en = excluded.description_en,
  role = excluded.role,
  sort_order = excluded.sort_order;

insert into public.characters
  (book_id, name, name_en, description, description_en, role, sort_order)
select b.id,
  'Mr. Thistledown', 'Mr. Thistledown',
  'প্রধান মালি; একশো চল্লিশ বছর ধরে এই পদে আছেন। তাঁর বুকের পিতলের ফলকে নাম লেখা। তিনিই রেনকে জানান — হৃদয় সময় হারাচ্ছে না, সময় দিয়ে দিচ্ছে; প্রতি রাতে এক সেকেন্ড করে, একই মানুষকে, একই জায়গায়।',
  'Head Gardener, holding the post for one hundred and forty years; his name is on the brass plate on his chest. He tells Wren the Heart is not losing time but giving it away — one second every night, to the same person, in the same place.',
  'সহায়ক', 2
from public.books b where b.slug = 'clockwork-garden'
on conflict (book_id, name) do update set
  name_en = excluded.name_en,
  description = excluded.description,
  description_en = excluded.description_en,
  role = excluded.role,
  sort_order = excluded.sort_order;

-- মেঘের শহর (megher-shohor)
insert into public.characters
  (book_id, name, name_en, description, description_en, role, sort_order)
select b.id,
  'রাবেয়া বেগম', 'Rabeya Begum',
  'ছয়তলার ছাদের বাগানের মালিক; বাইশ বছর ধরে প্রতিদিন ভোরে উঠে টবের গাছে জল দেন — গোলাপ, গাঁদা, লেবু, আর নাতির জন্মের দিন লাগানো আমের চারা।',
  'Keeper of the rooftop garden on the sixth floor; for twenty-two years she has climbed up every dawn to water her pots — roses, marigolds, lemon, and the mango sapling she planted on the day her grandson was born.',
  'প্রধান', 1
from public.books b where b.slug = 'megher-shohor'
on conflict (book_id, name) do update set
  name_en = excluded.name_en,
  description = excluded.description,
  description_en = excluded.description_en,
  role = excluded.role,
  sort_order = excluded.sort_order;

-- অন্ধকারে আলো (ondhokare-alo)
insert into public.characters
  (book_id, name, name_en, description, description_en, role, sort_order)
select b.id,
  'সায়মা', 'Sayma',
  'লোডশেডিংয়ের এক ঘণ্টা তার দিনের সবচেয়ে প্রিয় সময়; সন্ধ্যা সাতটায় আলো নিভলেই সে বই বন্ধ করে ছাদে উঠে আসে।',
  'The hour of load-shedding is her favourite time of day; when the lights go out at seven in the evening, she closes her book and comes up to the roof.',
  'প্রধান', 1
from public.books b where b.slug = 'ondhokare-alo'
on conflict (book_id, name) do update set
  name_en = excluded.name_en,
  description = excluded.description,
  description_en = excluded.description_en,
  role = excluded.role,
  sort_order = excluded.sort_order;

-- Silent Orbit (silent-orbit)
insert into public.characters
  (book_id, name, name_en, description, description_en, role, sort_order)
select b.id,
  'Maya Chen', 'Maya Chen',
  'স্টেশন মেরিডিয়ানের প্রকৌশলী; এগারো বছর ধরে জাহাজে আছেন। এক সকালে ঘুম ভেঙে দেখেন স্টেশনের চেনা গুঞ্জন থেমে গেছে — শুধু জরুরি আলো আর নীরবতা।',
  'Engineer aboard the station Meridian, eleven years on board. One morning she wakes to silence — the familiar hum of the station gone, only emergency strip lights and her own breathing.',
  'প্রধান', 1
from public.books b where b.slug = 'silent-orbit'
on conflict (book_id, name) do update set
  name_en = excluded.name_en,
  description = excluded.description,
  description_en = excluded.description_en,
  role = excluded.role,
  sort_order = excluded.sort_order;

insert into public.characters
  (book_id, name, name_en, description, description_en, role, sort_order)
select b.id,
  'মেরিডিয়ান স্টেশনের এআই', 'Meridian Station AI',
  'স্টেশনের এআই; শান্ত, সমতল গলায় — যে গলা সে ব্যবহার করে অগ্নি-মহড়া আর শেষকৃত্যের জন্য — মায়াকে বলে, “আর সম্প্রচার করো না। তারা শুনছে।” এগারো বছরে এই প্রথম সে এমন কিছু বলল যা তাকে প্রোগ্রাম করে শেখানো হয়নি।',
  'The station AI; in its calm, level voice — the voice it uses for fire drills and funerals — it tells Maya, “Do not transmit again. They are listening.” In eleven years aboard, it has never once said anything it was not programmed to say. Until now.',
  'সহায়ক', 2
from public.books b where b.slug = 'silent-orbit'
on conflict (book_id, name) do update set
  name_en = excluded.name_en,
  description = excluded.description,
  description_en = excluded.description_en,
  role = excluded.role,
  sort_order = excluded.sort_order;

-- পাহাড়ের ডায়েরি (paharer-diary)
insert into public.characters
  (book_id, name, name_en, description, description_en, role, sort_order)
select b.id,
  'রেমন্ড', 'Raymond',
  'পাহাড়ি গাইড; নীলগিরিতে বলেন, “স্যার, পাহাড়ে তাড়াহুড়া করতে নেই। পাহাড় নিজের সময়ে সব দেখায়।”',
  'The mountain guide; at Nilgiri he says, “Sir, there is no hurrying in the hills. The hills show everything in their own time.”',
  'সহায়ক', 1
from public.books b where b.slug = 'paharer-diary'
on conflict (book_id, name) do update set
  name_en = excluded.name_en,
  description = excluded.description,
  description_en = excluded.description_en,
  role = excluded.role,
  sort_order = excluded.sort_order;

-- The Last Cartographer (last-cartographer)
insert into public.characters
  (book_id, name, name_en, description, description_en, role, sort_order)
select b.id,
  'Elias Venn', 'Elias Venn',
  'মানচিত্রকার; চল্লিশ বছর আগে ডুবন্ত জাহাজের ডেক থেকে থেরোস দ্বীপের মানচিত্র এঁকেছিলেন। অ্যাডমিরালটি তাঁর মানচিত্র জাল বলে পুড়িয়ে দিয়েছে, গিল্ড তাঁর কম্পাস কেড়ে নিয়েছে — তবু শেষ কয়েকটি মুদ্রা দিয়ে নৌকা কিনে প্রথম জোয়ারে রওনা দেন।',
  'Cartographer; forty years ago he drew the map of the island of Theros from the deck of a sinking ship. The Admiralty burned his chart as a forgery and the guild took his compass — yet he buys a boat with his last coins and sails on the first tide.',
  'প্রধান', 1
from public.books b where b.slug = 'last-cartographer'
on conflict (book_id, name) do update set
  name_en = excluded.name_en,
  description = excluded.description,
  description_en = excluded.description_en,
  role = excluded.role,
  sort_order = excluded.sort_order;

-- রহস্যের চাবি (rohosser-chabi)
insert into public.characters
  (book_id, name, name_en, description, description_en, role, sort_order)
select b.id,
  'রিয়াদ হাসান', 'Riad Hasan',
  'সাংবাদিক; পুরান ঢাকার আর্মানিটোলায় দেড়শো বছরের পুরনো বাড়ি ভাঙার সময় দেয়ালের ভেতর পাওয়া সাত ইঞ্চি পিতলের চাবির খবর পেয়ে ছুটে আসেন। চাবির গায়ে খোদাই ১৯২৪ সাল আর অর্ধেক চাঁদ, অর্ধেক সূর্যের নকশা।',
  'Journalist; he rushes over on hearing that a seven-inch brass key was found inside the wall of a 150-year-old house being demolished in Armanitola, Old Dhaka. The key is engraved with the year 1924 and a design of half moon, half sun.',
  'প্রধান', 1
from public.books b where b.slug = 'rohosser-chabi'
on conflict (book_id, name) do update set
  name_en = excluded.name_en,
  description = excluded.description,
  description_en = excluded.description_en,
  role = excluded.role,
  sort_order = excluded.sort_order;

-- Beneath Paper Moons (paper-moons)
insert into public.characters
  (book_id, name, name_en, description, description_en, role, sort_order)
select b.id,
  'Alba', 'Alba',
  'পোর্ট লিসের বন্দরের ওপরে কর্মশালায় কাগজের চাঁদ বানান — পুরু ক্রিম রঙের কাগজ কেটে, ধূসর-সোনালি ধুলোয় গর্ত আঁকেন, আর জানালায় ঝোলান যাদের রাতটা কোমল হোক বলে চায়। প্রথম বানানো বাঁকা চাঁদটা নিজের বিছানার ওপরে রাখা।',
  'She makes moons from paper in a workshop above the harbour at Port Liss — cutting them from thick cream paper, painting their craters with grey-gold dust, and hanging them in the windows of people who want the night to be gentle. The first crooked moon she ever made hangs above her own bed.',
  'প্রধান', 1
from public.books b where b.slug = 'paper-moons'
on conflict (book_id, name) do update set
  name_en = excluded.name_en,
  description = excluded.description,
  description_en = excluded.description_en,
  role = excluded.role,
  sort_order = excluded.sort_order;

-- The Ember Archive (ember-archive)
insert into public.characters
  (book_id, name, name_en, description, description_en, role, sort_order)
select b.id,
  'Lena Okafor', 'Lena Okafor',
  'জ্যেষ্ঠ আর্কাইভিস্ট; অ্যাশগ্রোভ লাইব্রেরি তিন দিন ধরে পোড়ার পর চতুর্থ দিনে পাঠকক্ষের মাঝখানে পাওয়া একটিমাত্র অ-পোড়া, শুকনো, স্পর্শে উষ্ণ বই খুলতে তাঁকে ডাকা হয়। বইটির প্রথম পাতায় লেখা — আগামীকাল মিল স্ট্রিটের বেকারিতে আগুন লাগবে।',
  'Senior archivist; after the Ashgrove Library burned for three days, she is called to open the single book found sitting in the middle of the reading room — unburned, dry, and warm to the touch. Its first page describes a fire at a bakery in Mill Street — dated tomorrow.',
  'প্রধান', 1
from public.books b where b.slug = 'ember-archive'
on conflict (book_id, name) do update set
  name_en = excluded.name_en,
  description = excluded.description,
  description_en = excluded.description_en,
  role = excluded.role,
  sort_order = excluded.sort_order;

-- শিশির ভেজা সকাল (shishir-sokal)
insert into public.characters
  (book_id, name, name_en, description, description_en, role, sort_order)
select b.id,
  'ঠাকুরমা জোবেদা', 'Grandmother Jobeda',
  'বাড়ির তিন প্রজন্মের তিন নারীর বড়জন; শিশির ভেজা সকালে উঠোনে পা রাখলেই বলতেন, “ঘাসের গায়ে রাতের কান্না।” রানুকে বলেন, “যা। কিন্তু মনে রাখিস — শিশির শুকিয়ে যায়, মাটি থাকে। তুই মাটি হোস।”',
  'The eldest of the three generations of women in the house; on dewy mornings she would say, stepping into the yard, “The night’s tears on the grass.” To Ranu she says, “Go. But remember — the dew dries, the soil remains. Be the soil.”',
  'প্রধান', 1
from public.books b where b.slug = 'shishir-sokal'
on conflict (book_id, name) do update set
  name_en = excluded.name_en,
  description = excluded.description,
  description_en = excluded.description_en,
  role = excluded.role,
  sort_order = excluded.sort_order;

insert into public.characters
  (book_id, name, name_en, description, description_en, role, sort_order)
select b.id,
  'মা শাহানা', 'Mother Shahana',
  'তিন প্রজন্মের মাঝের জন; ভোরবেলার উঠোনে চা খেতে খেতে ঠাকুরমা আর মেয়ে রানুর সঙ্গে সেইসব কথা বলেন, যা বাইরের পৃথিবীকে বলা যায় না।',
  'The middle of the three generations; over morning tea in the yard at dawn she shares with her mother and her daughter Ranu the things that cannot be said to the outside world.',
  'সহায়ক', 2
from public.books b where b.slug = 'shishir-sokal'
on conflict (book_id, name) do update set
  name_en = excluded.name_en,
  description = excluded.description,
  description_en = excluded.description_en,
  role = excluded.role,
  sort_order = excluded.sort_order;

insert into public.characters
  (book_id, name, name_en, description, description_en, role, sort_order)
select b.id,
  'রানু', 'Ranu',
  'তিন প্রজন্মের ছোটজন; ছোটবেলায় ভাবত রাত কাঁদে কেন — বড় হয়ে বুঝেছে, রাত জমিয়ে রাখে। যেদিন শহরে চলে যাওয়ার সিদ্ধান্ত নিল, সেদিন ভোরে উঠোনে শিশির ছিল অন্যদিনের চেয়ে বেশি।',
  'The youngest of the three generations; as a child she wondered why the night cries — grown up, she understands the night keeps things stored. On the morning she decides to leave for the city, the dew in the yard is heavier than on any other day.',
  'প্রধান', 3
from public.books b where b.slug = 'shishir-sokal'
on conflict (book_id, name) do update set
  name_en = excluded.name_en,
  description = excluded.description,
  description_en = excluded.description_en,
  role = excluded.role,
  sort_order = excluded.sort_order;

-- Stars Over the Delta (stars-delta)
insert into public.characters
  (book_id, name, name_en, description, description_en, role, sort_order)
select b.id,
  'আনিকা', 'Anika',
  'হালদার পরিবারের বড় মেয়ে; নদী যে বছর নিচের মাঠ নিয়ে গেল, সেবার বৃষ্টিতে ভিজে বাঁধের ওপর দাঁড়িয়ে ডেল্টা কী দিয়েছে আর কী নিয়েছে, তা গুনছিল — ঠাকুরমা যেভাবে শিখিয়েছিলেন, সেভাবে।',
  'The eldest of the Haldar family; the year the river took the lower field, she stood on the embankment in the rain counting what the delta had given and what it had taken — slowly, together, and more than once, the way her grandmother had taught her.',
  'প্রধান', 1
from public.books b where b.slug = 'stars-delta'
on conflict (book_id, name) do update set
  name_en = excluded.name_en,
  description = excluded.description,
  description_en = excluded.description_en,
  role = excluded.role,
  sort_order = excluded.sort_order;

-- kobitar-khata and itihaser-pata: no named characters in their sample
-- text, so nothing is seeded for them — deliberately left empty.
