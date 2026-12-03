-- READORA — apply 019 (admin upload: 'draft' status for books) in one paste.
-- Paste this whole block into the Supabase Dashboard > SQL Editor > New query and run it.
-- Idempotent: safe to re-run. Nothing here writes or deletes app data.
-- Until this runs, "প্রকাশ করুন" upload works, but "ড্রাফট হিসেবে রাখুন" will fail
-- with a check-constraint error (the Admin panel will say 019 has not been applied yet).

-- Drop the old books.status CHECK (whatever its name) and re-add it
-- with 'draft' allowed.
do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.books'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute 'alter table public.books drop constraint ' || quote_ident(r.conname);
  end loop;
end $$;

alter table public.books
  add constraint books_status_check
  check (status in ('pending', 'approved', 'rejected', 'draft'));

select '019 applied' as status;
