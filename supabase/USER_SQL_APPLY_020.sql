-- READORA — apply 020 (multi-genre: book_categories join table) in one paste.
-- Paste this whole block into the Supabase Dashboard > SQL Editor > New query and run it.
-- Idempotent: safe to re-run. Nothing here writes or deletes app data, except
-- the backfill below, which only ADDS one join row per book for its existing
-- primary genre (on conflict do nothing — re-running changes nothing).
-- Until this runs, the app keeps working: uploads save the first genre in
-- books.category_id and the storefront shows that one genre. After it runs,
-- books can carry several genres and all of them show on the book page.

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
