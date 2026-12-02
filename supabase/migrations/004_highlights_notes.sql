-- 004_highlights_notes.sql
-- READORA — Highlights + Notes (Features 1 + 2).
-- Depends on 001_init.sql / 002_rls.sql.
--
-- Design notes:
-- - `book_id` is TEXT holding the book SLUG (e.g. 'nodir-dak'), not the
--   books UUID. The client identifies books by slug everywhere (routes,
--   catalog, reading progress); a uuid FK could never be written from the
--   client. The FK targets books(slug) (unique), so deleting a book still
--   cascades its highlights/notes.
-- - Anchors are (chapter, para, start_offset, end_offset) into the plain
--   text of one paragraph of the built-in sample text (src/data/texts.ts).
--   Paragraph indices are stable across font-size / pagination changes,
--   so a highlight always re-renders on the same passage.
-- - The legacy `notes_highlights` table from 001 is left untouched; these
--   two tables are the new home for reader highlights and their notes.
-- - No book file data lives here: only quoted text the user selected.
--   `books.file_path` is never selected by the client (see 003).

create table public.highlights (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  book_id text not null references public.books (slug) on delete cascade,
  chapter int not null default 0,
  para int not null default 0,
  start_offset int not null,
  end_offset int not null,
  text text not null,
  colour text not null default 'yellow'
    check (colour in ('yellow', 'green', 'pink', 'blue')),
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  check (start_offset >= 0),
  check (end_offset > start_offset)
);

create table public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  book_id text not null references public.books (slug) on delete cascade,
  highlight_id uuid references public.highlights (id) on delete cascade,
  text text not null,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index highlights_owner_book_idx on public.highlights (user_id, book_id);
create index highlights_anchor_idx on public.highlights (book_id, chapter, para);
create index notes_owner_book_idx on public.notes (user_id, book_id);
create index notes_highlight_idx on public.notes (highlight_id);

-- Keep updated_at fresh (reuses set_updated_at() from 001_init.sql).
drop trigger if exists highlights_updated_at on public.highlights;
create trigger highlights_updated_at
  before update on public.highlights
  for each row execute function public.set_updated_at();

drop trigger if exists notes_updated_at on public.notes;
create trigger notes_updated_at
  before update on public.notes
  for each row execute function public.set_updated_at();

-- ------------------------------------------------------------ row security
-- Owner-only, same pattern as 002_rls.sql ("own all" on bookmarks /
-- reading_progress / notes_highlights): a user reads and writes only
-- rows whose user_id is their own auth id. Anonymous users get no rows
-- (auth.uid() is null), so the client stores their highlights locally.
alter table public.highlights enable row level security;
alter table public.notes enable row level security;

create policy "own all" on public.highlights for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "own all" on public.notes for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
