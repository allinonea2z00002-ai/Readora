-- READORA — row level security (002_rls.sql)
-- Depends on 001_init.sql. Admin = a row in public.profiles with role 'admin'.
--
-- NOTE: the admin check lives in a SECURITY DEFINER function. A policy on
-- public.profiles that queried public.profiles directly would recurse into
-- its own policy; the definer function bypasses RLS, so it is safe to call
-- from every policy below.

create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1 from public.profiles where id = auth.uid() and role = 'admin'
  );
$$;

alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.books enable row level security;
alter table public.bookmarks enable row level security;
alter table public.reading_progress enable row level security;
alter table public.notes_highlights enable row level security;
alter table public.plans enable row level security;
alter table public.purchases enable row level security;

-- ------------------------------------------------------------- public read
-- Books, categories and plans are readable by everyone (incl. anonymous).
create policy "public read" on public.books for select using (true);
create policy "public read" on public.categories for select using (true);
create policy "public read" on public.plans for select using (true);

-- ------------------------------------------------------------ admin write
-- Only admins may insert / update / delete books, categories and plans.
create policy "admin write" on public.books for all
  using (public.is_admin())
  with check (public.is_admin());

create policy "admin write" on public.categories for all
  using (public.is_admin())
  with check (public.is_admin());

create policy "admin write" on public.plans for all
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------------- profiles
-- A user sees their own profile; admins see all profiles.
create policy "own or admin read" on public.profiles for select
  using (id = auth.uid() or public.is_admin());

-- A user may update only their own profile. (Rows are created by the
-- security-definer handle_new_user() trigger, which bypasses RLS.)
create policy "own update" on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid());

-- ------------------------------------------------- user-owned reading data
-- Bookmarks, reading progress and notes/highlights belong to their owner.
create policy "own all" on public.bookmarks for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "own all" on public.reading_progress for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "own all" on public.notes_highlights for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- --------------------------------------------------------------- purchases
-- A user sees their own purchases; admins see all.
create policy "own or admin read" on public.purchases for select
  using (user_id = auth.uid() or public.is_admin());

-- The sslcommerz-init edge function inserts a pending purchase row for the
-- signed-in user, so users may insert their own purchases. Status changes
-- are done by the webhook with the service-role key (bypasses RLS).
create policy "own insert" on public.purchases for insert
  with check (user_id = auth.uid());

-- ----------------------------------------------------------- storage files
-- Book covers are public.
create policy "covers public read" on storage.objects for select
  using (bucket_id = 'covers');

-- Book files: NO direct client read. The broad "book-files authenticated
-- read" policy that used to live here let any signed-in user mint a signed
-- URL for any book file from the browser console, bypassing the premium
-- gate, so it is removed below. With no select policy on this bucket,
-- direct client reads of `book-files` are denied. The bucket is only ever
-- accessed with the service-role key from the `book-file-url` Edge
-- Function, which looks the file path up server-side and checks the
-- premium purchase before issuing a short-lived (60 s) signed URL. The
-- service-role key bypasses RLS, so the Edge Function is unaffected.
-- (The drop also removes the policy from databases where 002_rls.sql was
-- already applied; on a fresh database it is a no-op.)
drop policy if exists "book-files authenticated read" on storage.objects;
