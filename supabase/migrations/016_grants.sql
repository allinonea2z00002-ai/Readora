-- 016_grants.sql
-- READORA — table privileges (audit item A7).
--
-- WHY THIS FILE EXISTS: none of the migrations 001-015 ever granted
-- table privileges to the anon / authenticated roles. On a fresh
-- database the app therefore got `permission denied for table ...`
-- (Postgres 42501) on EVERY table read — profiles always came back
-- null, stats stayed 0, books fell back to the offline demo list —
-- even though RLS policies were all in place. The grants below were
-- applied live on 2026-12-03 and fixed the 42501 errors; this file
-- mirrors them EXACTLY so a database reset / new project gets the
-- same privileges from code instead of a manual fix.
--
-- Live fix mirrored here (applied 2026-12-03):
--   grant usage on schema public to anon, authenticated;
--   grant select on all tables in schema public to anon, authenticated;
--   grant insert, update, delete on all tables in schema public to authenticated;
--
-- NOTES:
-- * `grant ... on all tables` covers only tables that exist when it
--   runs. A table created by a LATER migration needs its own grant
--   (or a re-run of these statements) — keep this in mind when adding
--   018+.
-- * RLS is still the real access control: these grants only let a
--   role reach the table at all; the per-table policies in 002/005-
--   015/017 decide which rows a caller may see or change. Anon can
--   SELECT a table but still only sees rows its policies allow
--   (e.g. books/categories/plans are public-read; profiles is
--   own-or-admin).
-- * NO sequence grant is included: every table in 001-015 uses
--   `uuid primary key default gen_random_uuid()` — there is not a
--   single serial / identity column in the schema, so no sequence
--   privilege is needed. (If a serial column is ever added, add
--   `grant usage, select on all sequences in schema public to anon,
--   authenticated;` here.)

grant usage on schema public to anon, authenticated;
grant select on all tables in schema public to anon, authenticated;
grant insert, update, delete on all tables in schema public to authenticated;
