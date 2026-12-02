-- 003_file_path_lockdown.sql
-- Belt-and-braces hardening for premium book files (follows 002_rls.sql).
--
-- The `books.file_path` column holds the Storage path of the real PDF/EPUB.
-- Book files themselves are already unreadable directly (002 removed the
-- broad "book-files authenticated read" policy; only the service-role key,
-- used by the `book-file-url` Edge Function, can read the bucket).
-- This migration closes the last indirect leak: without it, any logged-in
-- user could SELECT file_path from the public `books` table via PostgREST
-- (the path alone is useless for downloading, but there is no reason to
-- expose it at all).
--
-- Safe: every client query selects explicit columns and never asks for
-- file_path (catalog BOOK_COLUMNS, DashboardPage id/slug, AdminPage
-- id/slug/title/author/tier). Only the service-role client in
-- `book-file-url` reads file_path, and the service role bypasses
-- column-level revokes.
revoke select (file_path) on public.books from anon, authenticated;

-- Defence in depth: make sure no storage read policy on book-files can
-- come back via an old 002 application (002 already drops it; this is
-- idempotent and harmless on a fresh DB).
drop policy if exists "book-files authenticated read" on storage.objects;
