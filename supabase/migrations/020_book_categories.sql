-- 020_book_categories.sql
-- READORA — multi-genre: book_categories join table.
--
-- A book keeps books.category_id as its PRIMARY genre; this table holds
-- the full genre set (one row per genre). Idempotent: safe to re-run.
--
-- Until this runs, the app keeps working: uploads save the first genre
-- in books.category_id, the storefront shows that one genre, and the
-- join-table writes/reads fail silently (best-effort in code).

create table if not exists public.book_categories (
  book_id uuid not null references public.books (id) on delete cascade,
  category_id uuid not null references public.categories (id) on delete cascade,
  created_at timestamptz default now(),
  primary key (book_id, category_id)
);

alter table public.book_categories enable row level security;

drop policy if exists "public read" on public.book_categories;
create policy "public read" on public.book_categories for select using (true);

drop policy if exists "admin write" on public.book_categories;
create policy "admin write" on public.book_categories for all
  using (public.is_admin())
  with check (public.is_admin());

-- Backfill: every book's primary genre becomes its first join row, so
-- existing single-genre books (incl. the 14 demo books) keep their genre.
insert into public.book_categories (book_id, category_id)
select id, category_id from public.books where category_id is not null
on conflict (book_id, category_id) do nothing;

-- Table privileges (021 addition): RLS policies alone do not grant
-- access — without these, anon/authenticated get 42501 "permission
-- denied for table book_categories" and the storefront genres query
-- fails. Idempotent: GRANT is safe to re-run.
grant select on public.book_categories to anon, authenticated;
grant insert, update, delete on public.book_categories to authenticated;
