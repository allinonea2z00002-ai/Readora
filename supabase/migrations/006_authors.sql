-- 006_authors.sql
-- READORA — Feature 5: Authors (লেখকদের জন্য)
-- Depends on 001_init.sql / 002_rls.sql / 003_file_path_lockdown.sql.
--
-- What this adds:
--   * `authors` table — a user applies to become an author; an admin
--     approves (which also sets profiles.role = 'author') or rejects.
--   * `payout_requests` table — MANUAL payouts only. An author requests a
--     payout with bKash/bank details; an admin marks it paid. No automatic
--     money transfer is built anywhere.
--   * `books` gains author_id / status / price_bdt / cover_url so author
--     uploads can be stored. New author books are inserted with
--     status = 'pending' and stay hidden from the storefront until an admin
--     approves them (the storefront filter is a coordinator step — see
--     .integration/feature-5-patch.md — catalog.ts must add
--     .eq('status', 'approved')).
--   * Storage upload policies so approved authors (and admins) can write
--     their own files into the `book-files` bucket and covers into the
--     `covers` bucket. There is STILL no select policy on `book-files`:
--     direct client reads stay denied and files are served only through
--     the `book-file-url` Edge Function, exactly as before (002/003).
--   * `profiles.role` gains the 'author' value.
--
-- What this does NOT do (honest gaps, see the feature report):
--   * `purchases` has no book linkage (only plan_id), so per-book sales
--     cannot be computed yet. A later worker must add purchases.book_id
--     (and a per-book purchase flow) before author earnings become real.
--   * The `book-file-url` Edge Function does not yet let an author fetch
--     their own uploaded file for preview; that is an edge-function
--     follow-up, not a client change.

-- ------------------------------------------------------- profiles.role
-- The original check constraint (001) only allowed 'user' / 'admin'.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check check (role in ('user', 'admin', 'author'));

-- ------------------------------------------------------------- is_author
-- Same pattern as public.is_admin() in 002_rls.sql: a SECURITY DEFINER
-- function so policies can test the role without recursing into the
-- profiles policy.
create or replace function public.is_author()
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and role = 'author'
  );
$$;

-- ---------------------------------------------------------------- authors
create table public.authors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  pen_name text not null,
  bio text,
  sample_work text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz default now()
);

alter table public.authors enable row level security;

-- A user reads their own application; admins read all.
create policy "own or admin read" on public.authors for select
  using (user_id = auth.uid() or public.is_admin());

-- A user may apply once (user_id is unique; re-applying upserts).
create policy "own insert" on public.authors for insert
  with check (user_id = auth.uid());

-- A user may edit their own application only while it is pending or
-- rejected, and only back to 'pending' — they can never approve
-- themselves. Admins may update any application (approve / reject).
create policy "own edit while pending" on public.authors for update
  using (user_id = auth.uid() and status in ('pending', 'rejected'))
  with check (user_id = auth.uid() and status = 'pending');

create policy "admin update" on public.authors for update
  using (public.is_admin())
  with check (public.is_admin());

-- -------------------------------------------------------- payout_requests
-- Manual payouts only. No automatic transfer exists in this app.
create table public.payout_requests (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.authors (id) on delete cascade,
  amount int not null check (amount > 0),
  method text not null check (method in ('bkash', 'bank')),
  account_details text not null,
  status text not null default 'requested' check (status in ('requested', 'paid')),
  created_at timestamptz default now()
);

alter table public.payout_requests enable row level security;

-- An author reads their own payout requests; admins read all.
create policy "own or admin read" on public.payout_requests for select
  using (
    author_id in (select id from public.authors where user_id = auth.uid())
    or public.is_admin()
  );

-- An author may request a payout for their own author row only.
create policy "own insert" on public.payout_requests for insert
  with check (
    author_id in (select id from public.authors where user_id = auth.uid())
  );

-- Only admins may change a payout (mark it paid). Authors cannot mark
-- their own request paid.
create policy "admin update" on public.payout_requests for update
  using (public.is_admin())
  with check (public.is_admin());

-- ------------------------------------------------------- books: new cols
-- author_id: which author uploaded the book (null for seeded/admin books).
-- status: author uploads start 'pending'; seeded books default
--   'approved' so existing data is unaffected.
-- price_bdt: per-book price (0 = free). tier stays the free/premium flag.
-- cover_url: public URL of the cover image in the `covers` bucket.
alter table public.books
  add column if not exists author_id uuid references public.profiles (id) on delete set null,
  add column if not exists status text not null default 'approved'
    check (status in ('pending', 'approved', 'rejected')),
  add column if not exists price_bdt int not null default 0,
  add column if not exists cover_url text;

-- ------------------------------------------------- books: author policies
-- The existing "admin write" policy (002) already covers admins. These two
-- policies let an approved author insert their own book (always as
-- 'pending', so it needs admin review) and edit it while it is pending.
create policy "author insert own pending book" on public.books for insert
  with check (
    public.is_author()
    and author_id = auth.uid()
    and status = 'pending'
  );

create policy "author update own pending book" on public.books for update
  using (
    public.is_author()
    and author_id = auth.uid()
    and status = 'pending'
  )
  with check (
    public.is_author()
    and author_id = auth.uid()
    and status = 'pending'
  );

-- --------------------------------------------------------- storage uploads
-- Book files: NO select policy is added here (and 002/003 removed the old
-- one). Direct client reads of `book-files` stay denied; only the
-- service-role key in the `book-file-url` Edge Function can read them.
-- Authors (and admins) may upload/replace ONLY inside their own folder:
-- the first path segment must be their own auth.uid().
-- Client upload path convention: <user_id>/<slug>-<timestamp>.pdf|epub
create policy "authors upload own book files" on storage.objects for insert
  with check (
    bucket_id = 'book-files'
    and (public.is_author() or public.is_admin())
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "authors update own book files" on storage.objects for update
  using (
    bucket_id = 'book-files'
    and (public.is_author() or public.is_admin())
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'book-files'
    and (public.is_author() or public.is_admin())
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- Covers: the bucket is public-read (002). Authors (and admins) may upload
-- covers under author-covers/<own user id>/...
create policy "authors upload covers" on storage.objects for insert
  with check (
    bucket_id = 'covers'
    and (public.is_author() or public.is_admin())
    and (storage.foldername(name))[1] = 'author-covers'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

create policy "authors update own covers" on storage.objects for update
  using (
    bucket_id = 'covers'
    and (public.is_author() or public.is_admin())
    and (storage.foldername(name))[1] = 'author-covers'
    and (storage.foldername(name))[2] = auth.uid()::text
  )
  with check (
    bucket_id = 'covers'
    and (public.is_author() or public.is_admin())
    and (storage.foldername(name))[1] = 'author-covers'
    and (storage.foldername(name))[2] = auth.uid()::text
  );
