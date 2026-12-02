-- 015_auto_characters.sql
-- READORA — Auto character system support (migration 015).
--
-- What this does (all idempotent, safe to re-run):
--   * index on characters (book_id, sort_order) for the per-book list.
--   * RLS on characters + the same two policies as 012: public read,
--     admin/author write (public.is_admin() / public.is_author()).
--   * role default becomes 'সহায়ক' (Bengali, matching the app).
--
-- NOTE on the live table: it was created on the phone in minimal form
-- with role default 'supporting' and no Bengali CHECK constraint.
-- This migration deliberately does NOT add a CHECK constraint, so it
-- cannot break that live table or any rows already saved with the
-- 'supporting' default. New rows saved by the app always carry an
-- explicit 'প্রধান' / 'সহায়ক' role anyway.
-- Depends on 001_init.sql / 002_rls.sql (is_admin) / 006_authors.sql
-- (is_author) and on the characters table from 012_characters.sql.

create index if not exists characters_book_idx
  on public.characters (book_id, sort_order);

alter table public.characters enable row level security;

drop policy if exists "public read" on public.characters;
create policy "public read" on public.characters for select using (true);

drop policy if exists "admin author write" on public.characters;
create policy "admin author write" on public.characters for all
  using (public.is_admin() or public.is_author())
  with check (public.is_admin() or public.is_author());

alter table public.characters alter column role set default 'সহায়ক';
