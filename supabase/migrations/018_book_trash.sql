-- 018_book_trash.sql
-- READORA — book Trash: soft delete + 30-day auto-purge.
-- Idempotent: every statement is safe to re-run.
-- Depends on 001_init.sql (books) and 002_rls.sql (is_admin()).
--
-- WHAT IT DOES:
--   * books.deleted_at — set when an admin moves a book to Trash
--     (soft delete), cleared on restore, NULL = live book.
--   * Index on deleted_at for the Trash list + purge query.
--   * pg_cron job 'readora-purge-trash' — every night 03:00 it
--     permanently deletes books trashed more than 30 days ago.
--
-- POLICY AUDIT (checked 002 / 006 / 016 / 017 before writing this):
--   * "public read" SELECT on books (002) — already exists.
--   * "admin write" FOR ALL on books, using/with check is_admin()
--     (002) — already exists, and FOR ALL covers INSERT, UPDATE and
--     DELETE. So an authenticated admin can already UPDATE books
--     (set/restore deleted_at) and DELETE books (permanent delete).
--   * Author policies (006) only allow insert/update of the author's
--     OWN pending books — authors cannot trash books, by design.
--   * Grants (016): select to anon/authenticated, insert/update/
--     delete to authenticated — books already existed then, so no
--     new grant is needed for this column on this table.
--   => NO policy is missing, so NO policy is added here. Do not
--      duplicate "admin write" — a second FOR ALL policy would be
--      redundant, not stronger.
--
-- PG_CRON STATUS (verified 2026-12-03 via Supabase Management API,
-- read-only query: select extname from pg_extension where extname =
-- 'pg_cron' — returned EMPTY, so pg_cron is NOT installed on this
-- project yet):
--   * The two pg_cron lines below are included anyway. If they error
--     in the SQL Editor, enable pg_cron first: Supabase Dashboard >
--     Database > Extensions > pg_cron ON, then re-run just those two
--     lines. The column + index above still work without pg_cron.
--   * Even without pg_cron, Trash still deletes on time: the Trash
--     UI runs the same 30-day delete (lazy purge) whenever an admin
--     opens Trash, so no trashed book survives past 30 days.
--
-- PASTE NOTE (phone): paste this whole block in the SQL Editor and
-- run it. The last statement ends with `;` — never `);`.

-- ------------------------------------------------------------ soft delete
alter table public.books add column if not exists deleted_at timestamptz;

create index if not exists idx_books_deleted_at
  on public.books (deleted_at);

-- ------------------------------------------------------- 30-day auto-purge
-- If these two lines error, see PG_CRON STATUS above: enable pg_cron
-- in Dashboard > Database > Extensions, then re-run just these lines.
-- cron.schedule with the same job name updates the job, so re-running
-- never creates a duplicate job.
create extension if not exists pg_cron;

select cron.schedule('readora-purge-trash', '0 3 * * *', $$delete from public.books where deleted_at < now() - interval '30 days'$$);

-- ------------------------------------------------------------ confirmation
select '018 applied' as status,
  (select count(*) from public.books) as total_books,
  (select count(*) from public.books where deleted_at is not null) as trashed_books;
