-- 013_spoiler_reviews.sql
-- READORA — Batch 5, feature 3: spoiler-free reviews.
--
-- What this adds:
--   * `reviews.is_spoiler` — true when the reviewer marked the review
--     as containing spoilers. Readers can hide spoiler reviews
--     ("স্পয়লার ছাড়া" filter) and reveal one on tap.
--   * No RLS change: the reviews table's policies (005_reviews_clubs.sql)
--     already cover the new column (owner-only write, public read).
--   * Default false, so every existing review stays visible exactly as
--     before; the column is only set from the review form's spoiler
--     checkbox (see src/lib/reviews.ts: submitReview).
--
-- Depends on 005_reviews_clubs.sql (the `reviews` table).

alter table public.reviews
  add column if not exists is_spoiler boolean not null default false;
