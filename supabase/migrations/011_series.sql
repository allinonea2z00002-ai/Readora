-- 011_series.sql
-- READORA — Series tracking (Feature batch 3, feature 4).
-- Depends on 001_init.sql / 002_rls.sql / 008_features2.sql.
--
-- What this adds:
--   * `series` — a book series (same author / same fictional world, in
--     volume order). Public read; only admins may write (same pattern
--     as `badges` / `publishers` in 004 / 008).
--   * `books` gains `series_id` (uuid FK to series, set null on delete)
--     and `volume_no` (int). A book belongs to at most one series.
--   * `series_follows` — (user_id, series_id) follows. Owner-only RLS
--     (a user reads/writes only their own follows). The public follow
--     count is exposed through the SECURITY DEFINER
--     `series_follow_count()` below, so the count stays readable
--     without opening the follow rows themselves.
--   * `notifications.link` — the `notifications` table from 008 has no
--     link column, so a series notification could not point at the
--     series page. This migration adds it (idempotent); the table
--     itself is NOT recreated here.
--   * `notify_series_new_volume()` — SECURITY DEFINER, following the
--     `notify_price_drop()` pattern in 008: the `notifications` table
--     has no client insert policy, so this function is the only writer
--     of series notifications. It inserts one `series_new_volume` row
--     per follower of the series, with link `/series/<slug>`.
--
-- Seed: the 14 books in src/data/books.ts / supabase/seed.sql share NO
-- author (every author appears exactly once) and no shared fictional
-- world, so no real series can be formed from them without inventing
-- fake volumes. Exactly ONE demo series is seeded below, clearly
-- marked as sample data, with NO books attached.

-- ------------------------------------------------------------------ series
create table if not exists public.series (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title_bn text not null,
  title_en text,
  desc_bn text,
  desc_en text,
  author text,
  cover_c1 text,
  cover_c2 text,
  created_at timestamptz default now()
);

alter table public.series enable row level security;

-- Anyone can read series (same "public read" pattern as badges /
-- publishers). No public write: only admins may change series.
drop policy if exists "public read" on public.series;
create policy "public read" on public.series for select using (true);

drop policy if exists "admin write" on public.series;
create policy "admin write" on public.series for all
  using (public.is_admin())
  with check (public.is_admin());

-- ------------------------------------------------- books: series membership
alter table public.books
  add column if not exists series_id uuid references public.series (id) on delete set null,
  add column if not exists volume_no int;

create index if not exists books_series_idx
  on public.books (series_id, volume_no);

-- ---------------------------------------------------------- series_follows
create table if not exists public.series_follows (
  user_id uuid not null references auth.users on delete cascade,
  series_id uuid not null references public.series (id) on delete cascade,
  created_at timestamptz default now(),
  primary key (user_id, series_id)
);

create index if not exists series_follows_series_idx
  on public.series_follows (series_id, created_at desc);

alter table public.series_follows enable row level security;

-- Owner-only: a user reads, follows and unfollows only as themself.
-- (The public follower count comes from series_follow_count() below,
-- not from reading these rows.)
drop policy if exists "own all" on public.series_follows;
create policy "own all" on public.series_follows for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ------------------------------------------- series_follow_count (RPC)
-- Public follower count for one series. SECURITY DEFINER so the count
-- is readable without opening the owner-only series_follows rows.
create or replace function public.series_follow_count(p_series_id uuid)
returns integer
language sql
security definer
stable
as $$
  select count(*)::integer
  from public.series_follows
  where series_id = p_series_id;
$$;

grant execute on function public.series_follow_count(uuid) to anon, authenticated;

-- ---------------------------------- notifications.link (column from 008)
-- 008 created `notifications` without a link column. Series
-- notifications link to `/series/<slug>`; add the column idempotently
-- instead of recreating the table.
alter table public.notifications
  add column if not exists link text;

-- ------------------------------------------- notify_series_new_volume (RPC)
-- Insert one `series_new_volume` notification for every follower of
-- p_series_id. SECURITY DEFINER so the caller can write other users'
-- notification rows; the notifications table has no client insert
-- policy, so this function is the only writer. p_book_id is the new
-- book's SLUG (notifications.book_id holds slugs, see 008); it may be
-- null when the caller only knows the title. Returns the number of
-- followers notified.
create or replace function public.notify_series_new_volume(
  p_series_id uuid,
  p_book_title text,
  p_book_id text default null
)
returns integer
language plpgsql
security definer
as $$
declare
  v_slug text;
  v_title_bn text;
  v_title_en text;
  v_count integer := 0;
begin
  if p_series_id is null or p_book_title is null or btrim(p_book_title) = '' then
    return 0;
  end if;

  select slug, title_bn, title_en
    into v_slug, v_title_bn, v_title_en
    from public.series
    where id = p_series_id;
  if v_slug is null then
    return 0;
  end if;

  insert into public.notifications
    (user_id, type, title_bn, title_en, body_bn, body_en, book_id, link)
  select
    sf.user_id,
    'series_new_volume',
    'নতুন খণ্ড এসেছে!',
    'New volume out!',
    'তোমার ফলো করা সিরিজ "' || coalesce(v_title_bn, v_title_en, '') || '"-এ নতুন বই এসেছে: ' || p_book_title || '।',
    'A new book is out in the series you follow, "' || coalesce(v_title_en, v_title_bn, '') || '": ' || p_book_title || '.',
    p_book_id,
    '/series/' || v_slug
  from public.series_follows sf
  where sf.series_id = p_series_id;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

grant execute on function public.notify_series_new_volume(uuid, text, text) to authenticated;

-- -------------------------------------------------------------------- seed
-- Demo series ONLY: the 14 seeded books have 14 distinct authors and no
-- shared world, so grouping any of them into a series would invent a
-- relationship that does not exist. This row is honest sample data —
-- it demonstrates the series page and the follow button, and carries no
-- books. An admin replaces it with real series (see the patch spec).
insert into public.series (slug, title_bn, title_en, desc_bn, desc_en, author, cover_c1, cover_c2) values
  ('demo-series',
   'ডেমো সিরিজ (নমুনা তথ্য)',
   'Demo Series (sample data)',
   'এটি নমুনা তথ্য — সিরিজ পাতা ও ফলো বোতাম দেখানোর জন্য বানানো। এই সিরিজের কোনো আসল বই নেই; অ্যাডমিন আসল সিরিজ যোগ করলে এটি মুছে ফেলা যাবে।',
   'This is sample data, made only to show the series page and the follow button. It has no real books; an admin can delete it once real series are added.',
   null,
   '#0e5f4a',
   '#123f6e')
on conflict (slug) do nothing;

-- No `update books set series_id ...` statements: there is no genuine
-- series among the seeded books to link, and fake volumes are not
-- invented (see the header note).
