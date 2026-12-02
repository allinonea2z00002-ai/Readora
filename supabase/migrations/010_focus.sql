-- 010_focus.sql
-- READORA — Focus sessions (Batch 3, Feature 2: focus timer).
-- Depends on 001_init.sql / 002_rls.sql.
--
-- Design notes:
-- - One row per completed (or partially completed) focus session, logged
--   from the in-reader focus timer (src/components/FocusTimer.tsx).
-- - `book_id` is TEXT holding the book SLUG (e.g. 'nodir-dak'), not the
--   books UUID — same convention as highlights/notes in
--   004_highlights_notes.sql. The client identifies books by slug
--   everywhere, so no FK to books(slug) is enforced here either; a
--   deleted book simply leaves orphaned session rows that still count
--   toward the user's totals.
-- - `user_id` references auth.users directly (unlike highlights, which
--   reference public.profiles): focus totals are per auth identity and
--   must survive even if a profile row is missing.
-- - `minutes` is the number of focused minutes the session counts for:
--   the full preset/custom length when completed, the elapsed whole
--   minutes when the user stopped early (`completed = false`).
-- - The client is local-first (src/lib/focus.ts): every session is also
--   kept in localStorage `readora_focus_v1`, so focus stats work offline
--   and for signed-out readers. Supabase is the sync copy only.
-- - No book file data lives here. `books.file_path` is never selected
--   by the client (see 003).

create table public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users (id) on delete cascade,
  book_id text,
  minutes int not null check (minutes >= 0),
  completed boolean default true,
  started_at timestamptz default now(),
  created_at timestamptz default now()
);

create index focus_sessions_owner_idx on public.focus_sessions (user_id, started_at);
create index focus_sessions_book_idx on public.focus_sessions (book_id);

-- ------------------------------------------------------------ row security
-- Owner-only: a user reads, inserts and deletes only rows whose
-- user_id is their own auth id. Anonymous users get no rows
-- (auth.uid() is null), so the client keeps their sessions locally.
alter table public.focus_sessions enable row level security;

create policy "own select" on public.focus_sessions for select
  using (user_id = auth.uid());

create policy "own insert" on public.focus_sessions for insert
  with check (user_id = auth.uid());

create policy "own delete" on public.focus_sessions for delete
  using (user_id = auth.uid());
