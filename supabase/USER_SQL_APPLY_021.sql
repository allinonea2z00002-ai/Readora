-- READORA — apply 021 (missing GRANTs on book_categories) in one paste.
-- Paste this whole block into the Supabase Dashboard > SQL Editor > New query and run it.
-- Migration 020 created the table + RLS policies but never granted table
-- privileges, so anon gets 42501 "permission denied for table
-- book_categories" and the storefront genres query fails. Idempotent:
-- GRANT is safe to re-run.

grant select on public.book_categories to anon, authenticated;
grant insert, update, delete on public.book_categories to authenticated;
