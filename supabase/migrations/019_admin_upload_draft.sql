-- 019_admin_upload_draft.sql
-- READORA — 'draft' status for books (admin direct upload).
-- Idempotent: every statement is safe to re-run.
-- Depends on 006_authors.sql (books.status with its CHECK constraint).
--
-- WHAT IT DOES:
--   * books.status may now also be 'draft'. A draft book is invisible
--     on the storefront (catalog.ts filters status = 'approved') and
--     never enters the author approval queue (that filters
--     status = 'pending'). The Admin panel publishes a draft by
--     flipping status to 'approved' (reviewBook).
--
-- WHY ONLY THIS:
--   * Admin upload needs NO new RLS or storage policy (verified
--     2026-12-03 before writing this):
--       - books "admin write" FOR ALL, using/with check is_admin()
--         (002) already covers INSERT / UPDATE / DELETE.
--       - Storage "authors upload own book files" (006) allows
--         insert when (is_author() OR is_admin()) and the first path
--         segment is the caller's own uid — the admin upload uses the
--         same <uid>/<slug>-<stamp> path as author uploads.
--       - Storage "authors upload covers" (006) allows insert when
--         (is_author() OR is_admin()) under author-covers/<own uid>/.
--     The ONLY blocker is the books.status CHECK constraint from 006,
--     which rejects 'draft' — so only that constraint is widened here.
--
-- PHONE PASTE NOTE:
--   * Paste this whole block into the Supabase Dashboard > SQL Editor >
--     New query and run it. Until it runs, "প্রকাশ করুন" upload works
--     (status 'approved' is already allowed) but "ড্রাফট হিসেবে রাখুন"
--     fails with a check-constraint error — the Admin panel then shows
--     a message saying 019 has not been applied yet.

-- Drop the old books.status CHECK (whatever its name) and re-add it
-- with 'draft' allowed. The DO block finds the constraint by its
-- definition so a renamed constraint cannot silently keep blocking
-- 'draft' while the add below succeeds.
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
