-- READORA — seed data, feature batch 2 (supabase/seed_features2.sql)
-- Run AFTER supabase/seed.sql and AFTER migration 008_features2.sql
-- (it needs the family plan slugs, publishers table and the books
-- audio_url / publisher_id / is_children columns).
-- Idempotent: safe to re-run. Plan slugs MUST stay family-monthly /
-- family-yearly / family-lifetime — the `family_premium_for()` RPC in
-- 008 matches family plans by the 'family-' slug prefix, and the
-- verify-premium Edge Function reads the slug back from that RPC.

-- ------------------------------------------------------------ family plans
insert into public.plans (slug, name_bn, name_en, price_bdt, duration_days, features_bn, features_en) values
  ('family-monthly', 'ফ্যামিলি মাসিক', 'Family Monthly', 299, 30,
    '["৪ জন পর্যন্ত সদস্য (তুমি + ৩ জন)", "সব প্রিমিয়াম বই আনলক", "বিজ্ঞাপনমুক্ত", "অফলাইন পড়া"]'::jsonb,
    '["Up to 5 members", "Unlock all premium books", "Ad-free", "Offline reading"]'::jsonb),
  ('family-yearly', 'ফ্যামিলি বাৎসরিক', 'Family Yearly', 2999, 365,
    '["৪ জন পর্যন্ত সদস্য (তুমি + ৩ জন)", "সব প্রিমিয়াম বই আনলক", "বিজ্ঞাপনমুক্ত", "অফলাইন পড়া", "আগে আগে নতুন বই"]'::jsonb,
    '["Up to 5 members", "Unlock all premium books", "Ad-free", "Offline reading", "Early access to new books"]'::jsonb),
  ('family-lifetime', 'ফ্যামিলি লাইফটাইম', 'Family Lifetime', 9999, null,
    '["৪ জন পর্যন্ত সদস্য (তুমি + ৩ জন)", "সব প্রিমিয়াম সুবিধা", "একবার পেমেন্ট, চিরদিন", "ভবিষ্যতের সব বই ফ্রি"]'::jsonb,
    '["Up to 5 members", "All premium benefits", "Pay once, yours forever", "All future books included"]'::jsonb)
on conflict (slug) do update set
  name_bn = excluded.name_bn,
  name_en = excluded.name_en,
  price_bdt = excluded.price_bdt,
  duration_days = excluded.duration_days,
  features_bn = excluded.features_bn,
  features_en = excluded.features_en;

-- --------------------------------------------------------------- publishers
insert into public.publishers (name, name_en, description) values
  ('আলো প্রকাশনী', 'Alo Prokashoni',
   'শিশু ও কিশোর সাহিত্য এবং সমকালীন বাংলা উপন্যাসের প্রকাশনী।'),
  ('নদী বুকস', 'Nodi Books',
   'স্বাধীন লেখকদের গল্প, কবিতা ও অনুবাদ প্রকাশ করে।')
on conflict do nothing;

-- ------------------------------------------------------- children category
insert into public.categories (name_bn, name_en, slug) values
  ('শিশু', 'Children', 'children')
on conflict (slug) do update set
  name_bn = excluded.name_bn,
  name_en = excluded.name_en;

-- --------------------------------------------------- sample children's book
-- audio_url is intentionally left empty (NULL): no audio file has been
-- uploaded for this book yet. Set it to a storage URL when the audiobook
-- file exists (see books.audio_url, migration 008).
insert into public.books
  (slug, title, author, category_id, lang, format, tier, price_bdt, pages, rating, rating_count, year, featured, trend, cover_c1, cover_c2, cover_pat, cover_orn, desc_bn, desc_en, status, publisher_id, is_children, audio_url)
values
  ('chotoder-golpo', 'ছোটদের গল্পের ঝুলি', 'মাহমুদা বেগম',
    (select id from public.categories where slug = 'children'),
    'bn', 'PDF', 'free', 49, 64, 4.8, 312, 2026, true, 70, '#f59e0b', '#0e5f4a', 2, 'ছো',
    $$বনের বন্ধুরা, এক দুষ্টু বেড়াল আর চাঁদের দেশে হারিয়ে যাওয়া এক ছোট্ট মেয়ে — ছোটদের জন্য আটটি মজার গল্প। বড় অক্ষরে, সহজ ভাষায়, ছবির মতো করে লেখা।$$,
    $$Eight fun stories for children — forest friends, a naughty cat and a little girl lost in the land of the moon. Written in big letters and simple language.$$,
    'approved',
    (select id from public.publishers where name = 'আলো প্রকাশনী' limit 1),
    true,
    null)
on conflict (slug) do update set
  title = excluded.title,
  author = excluded.author,
  category_id = excluded.category_id,
  lang = excluded.lang,
  format = excluded.format,
  tier = excluded.tier,
  price_bdt = excluded.price_bdt,
  pages = excluded.pages,
  rating = excluded.rating,
  rating_count = excluded.rating_count,
  year = excluded.year,
  featured = excluded.featured,
  trend = excluded.trend,
  cover_c1 = excluded.cover_c1,
  cover_c2 = excluded.cover_c2,
  cover_pat = excluded.cover_pat,
  cover_orn = excluded.cover_orn,
  desc_bn = excluded.desc_bn,
  desc_en = excluded.desc_en,
  status = excluded.status,
  publisher_id = excluded.publisher_id,
  is_children = excluded.is_children;
