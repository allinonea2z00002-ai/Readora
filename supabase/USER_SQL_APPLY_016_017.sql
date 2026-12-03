-- READORA — apply 016 (grants) + 017 (policies) in one paste.
-- Paste this whole block into the Supabase Dashboard > SQL Editor and run it.
-- Idempotent: safe to re-run. Nothing here writes or deletes app data.
-- Order matters: helper functions first, then grants, then policies.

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

grant usage on schema public to anon, authenticated;
grant select on all tables in schema public to anon, authenticated;
grant insert, update, delete on all tables in schema public to authenticated;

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

drop policy if exists "own update" on public.focus_sessions;
create policy "own update" on public.focus_sessions for update
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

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

select
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'profiles') as profiles_policies,
  (select count(*) from pg_policies where schemaname = 'public' and tablename = 'focus_sessions') as focus_policies,
  (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects') as storage_policies;

select '016 + 017 applied' as status;
