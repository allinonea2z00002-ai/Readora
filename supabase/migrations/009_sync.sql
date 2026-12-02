-- 009_sync.sql
-- READORA — Cross-device sync (সব ডিভাইসে সিঙ্ক).
-- Depends on 001_init.sql (set_updated_at()) / 002_rls.sql.
--
-- Design notes:
-- - `user_state` holds ONE row per user: the resume state for the book
--   they were reading last (book + position), their bookmarked book
--   slugs, their theme, and their reader settings (font size, line
--   spacing, page/scroll mode). Per-book progress and highlights/notes
--   already live in `reading_progress` / `highlights` / `notes`; this
--   table is only the "where was I, and how do I like to read" row that
--   lets a second device pick up exactly where the first left off.
-- - Conflict rule: LATEST WRITE WINS by `updated_at`. The client pulls
--   the row on login and applies it only when its `updated_at` is newer
--   than the local mirror (`readora_user_state_v1`); otherwise the local
--   mirror is pushed up. There is no per-field merge — the whole row is
--   one unit, so a newer row always replaces an older one wholesale.
-- - `bookmarks` is a plain text[] of book slugs (the client identifies
--   books by slug everywhere); it mirrors the local `readora_bookmarks`
--   list in src/lib/store.ts.
-- - `reader_settings` is free-form jsonb, e.g.
--   {"fontSize": 18, "lineSpacing": 1.9, "mode": "page"}. The client
--   validates/clamps every field before applying it.
-- - No book file data lives here: only slugs, positions and settings.
--   `books.file_path` is never selected by the client (see 003).

create table public.user_state (
  user_id uuid primary key references auth.users (id) on delete cascade,
  last_book_id text,
  last_pct float default 0,
  last_page int default 0,
  last_chapter int default 0,
  bookmarks text[] not null default '{}',
  theme text,
  reader_settings jsonb not null default '{}',
  updated_at timestamptz default now(),
  check (last_pct >= 0 and last_pct <= 1),
  check (last_page >= 0),
  check (last_chapter >= 0)
);

-- Keep updated_at fresh (reuses set_updated_at() from 001_init.sql).
drop trigger if exists user_state_updated_at on public.user_state;
create trigger user_state_updated_at
  before update on public.user_state
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------ row security
-- Owner-only, same pattern as 002_rls.sql / 004_highlights_notes.sql:
-- a user reads and writes only the row whose user_id is their own auth
-- id. Anonymous users get no rows (auth.uid() is null), so the client
-- keeps their resume state in localStorage only.
alter table public.user_state enable row level security;

create policy "own all" on public.user_state for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
