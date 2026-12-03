-- 017_policies.sql
-- READORA — missing RLS / storage policies (audit items A2, A3, B16, C11, C18).
-- Idempotent: every policy is dropped before it is (re)created, and both
-- helper functions below are `create or replace`, so this file can be
-- re-run safely. Depends on 001-015 having been applied (tables exist);
-- the two helper functions are recreated here so the file also stands
-- alone on a database where 002/006 were applied but their functions
-- were lost.
--
-- Contents:
--   A2/A3  profiles "admin update" — an admin can change another user's
--          role (AdminPage role button + author approval both failed
--          without it). Plus drop+recreate of the existing profiles
--          "own or admin read" and "own update" policies, so this file
--          is the complete policy set for profiles.
--   B16    storage: admins may upload/replace publisher logos at
--          `publishers/...` inside the `covers` bucket.
--   C11    focus_sessions "own update".
--   C18    storage DELETE policies so failed uploads can be cleaned up
--          (authors.ts calls storage.remove() on book-files + covers).
--   B8     NOT in this file: public_profile_min() already exists —
--          defined in 008_features2.sql:502-511 with
--          `grant execute ... to authenticated`. Nothing to add.

-- ------------------------------------------------------- helper functions
-- Same definition as 002_rls.sql. SECURITY DEFINER so a policy on
-- public.profiles can test the caller's role without recursing into
-- the profiles policy itself.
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

-- Same definition as 006_authors.sql. Needed by the storage policies
-- below; recreated here so this file stands alone.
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

-- ---------------------------------------------------------------- profiles
-- A2/A3: without an admin UPDATE policy, AdminPage "অ্যাডমিন করুন"
-- and the author-approval flow (authors.ts sets profiles.role =
-- 'author') both fail — the caller is an admin, but the row belongs
-- to someone else, so "own update" does not match. The `using` /
-- `with check` test the CALLER's admin status, not the row, so an
-- admin may change any user's role (including demoting another
-- admin — confirm in the UI before doing so, audit item C5).
drop policy if exists "own or admin read" on public.profiles;
create policy "own or admin read" on public.profiles for select
  using (id = auth.uid() or public.is_admin());

drop policy if exists "own update" on public.profiles;
create policy "own update" on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists "admin update" on public.profiles;
create policy "admin update" on public.profiles for update
  using (public.is_admin())
  with check (public.is_admin());

-- ---------------------------------------------------------- focus_sessions
-- C11: 010_focus.sql:43-51 has own select / insert / delete but no
-- UPDATE policy. Add it now so a session row can be corrected
-- (e.g. marking a stopped-early session completed) without a
-- service-role call.
drop policy if exists "own update" on public.focus_sessions;
create policy "own update" on public.focus_sessions for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ------------------------------------------------- storage: publisher logos
-- B16: AdminPage.tsx:507-508 uploads a publisher logo to the `covers`
-- bucket at path `publishers/<timestamp>-<name>` — there is NO
-- `publishers` bucket (001 creates only `book-files` and `covers`),
-- and the existing covers policies in 006 only allow uploads under
-- `author-covers/<own uid>/`. So the admin upload always failed and
-- the error was swallowed (logo_url stayed null). These two policies
-- cover the `publishers/` path inside `covers` for admins only.
-- (Read stays covered by the existing "covers public read" policy
-- in 002 — PublisherPage resolves the path via getPublicUrl.)
drop policy if exists "admins upload publisher logos" on storage.objects;
create policy "admins upload publisher logos" on storage.objects for insert
  with check (
    bucket_id = 'covers'
    and public.is_admin()
    and (storage.foldername(name))[1] = 'publishers'
  );

drop policy if exists "admins update publisher logos" on storage.objects;
create policy "admins update publisher logos" on storage.objects for update
  using (
    bucket_id = 'covers'
    and public.is_admin()
    and (storage.foldername(name))[1] = 'publishers'
  )
  with check (
    bucket_id = 'covers'
    and public.is_admin()
    and (storage.foldername(name))[1] = 'publishers'
  );

-- ------------------------------------------------------- storage: deletes
-- C18: NO delete policy on storage.objects exists anywhere in
-- 001-015, so storage.remove() always failed. authors.ts:273,311-312
-- calls .remove() on `book-files` and `covers` to clean up after a
-- failed upload — those orphaned files stayed behind. The three
-- policies below mirror the existing insert/update scopes exactly:
-- authors (or admins) delete only inside their own folder, admins
-- delete publisher logos. No `avatars` bucket exists and no code
-- uses one, so no policy is added for it.
drop policy if exists "authors delete own book files" on storage.objects;
create policy "authors delete own book files" on storage.objects for delete
  using (
    bucket_id = 'book-files'
    and (public.is_author() or public.is_admin())
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "authors delete own covers" on storage.objects;
create policy "authors delete own covers" on storage.objects for delete
  using (
    bucket_id = 'covers'
    and (public.is_author() or public.is_admin())
    and (storage.foldername(name))[1] = 'author-covers'
    and (storage.foldername(name))[2] = auth.uid()::text
  );

drop policy if exists "admins delete publisher logos" on storage.objects;
create policy "admins delete publisher logos" on storage.objects for delete
  using (
    bucket_id = 'covers'
    and public.is_admin()
    and (storage.foldername(name))[1] = 'publishers'
  );
