// Reviews + ratings data layer (Feature 3).
//
// - Supabase configured: reviews come from the `reviews` table (see
//   supabase/migrations/005_reviews_clubs.sql). One review per user per
//   book is enforced by the UNIQUE (user_id, book_id) constraint in the
//   database and by upserting on that conflict in submitReview; RLS
//   restricts writes to the review's owner.
// - Supabase NOT configured (demo / offline mode): the sample pool in
//   src/data/reviews.ts is the read-only fallback (clearly commented
//   there as offline fallback only). Writes in demo mode return an
//   error — the UI shows the sign-in/demo note instead of a form.
//
// The app identifies books by slug (Book.id is the slug); the `reviews`
// table references books by uuid, so the slug is resolved to the uuid
// with one cheap lookup before any write or read.

import { getReviews } from '../data/reviews'
import { isSupabaseConfigured, supabase } from './supabase'

export interface Review {
  id: string
  userId: string
  userName: string
  rating: number
  text: string
  /** True when the reviewer marked this review as containing spoilers. */
  isSpoiler: boolean
  createdAt: string
  updatedAt: string
  /** True when this review was written by the signed-in user. */
  mine: boolean
}

export interface ReviewStats {
  average: number
  count: number
}

interface ReviewRow {
  id: string
  user_id: string
  book_id: string
  rating: number
  review_text: string
  is_spoiler: boolean | null
  created_at: string
  updated_at: string
  profiles: { display_name: string | null } | { display_name: string | null }[] | null
}

function reviewerName(row: ReviewRow): string {
  const p = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles
  return p?.display_name?.trim() || ''
}

/**
 * Display names via the public_profile_min() RPC (migration 008,
 * SECURITY DEFINER). The embedded profiles(display_name) join above
 * returns null for other users because profiles select is
 * own-or-admin (002_rls.sql) — that is why every reviewer showed
 * "অজানা" (audit B8). The RPC returns just (id, display_name) without
 * opening profiles to public read. One RPC call per unknown user, in
 * parallel; any failure (RPC missing, signed out) resolves to an empty
 * map and callers fall back to the joined name, then the anonymous
 * label — never a crash, never a blocked list.
 */
export async function fetchDisplayNames(userIds: string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>()
  const ids = [...new Set(userIds.filter(Boolean))]
  if (ids.length === 0 || !isSupabaseConfigured()) return names
  const results = await Promise.all(
    ids.map(async (id) => {
      try {
        const { data, error } = await supabase.rpc('public_profile_min', {
          p_user_id: id,
        })
        if (error || !data) return null
        const row = (Array.isArray(data) ? data[0] : data) as {
          display_name?: string | null
        } | null
        const name = row?.display_name?.trim()
        return name ? ({ id, name } as const) : null
      } catch {
        return null
      }
    }),
  )
  for (const r of results) {
    if (r) names.set(r.id, r.name)
  }
  return names
}

/** Fill in reviewer names the profiles join could not see (audit B8). */
async function resolveReviewerNames(rows: ReviewRow[]): Promise<Map<string, string>> {
  const unknown = rows
    .filter((row) => !reviewerName(row))
    .map((row) => row.user_id)
  return fetchDisplayNames(unknown)
}

/** Resolve a book slug (the app's Book.id) to the books table uuid. */
export async function resolveBookUuid(slug: string): Promise<string | null> {
  if (!slug || !isSupabaseConfigured()) return null
  const { data, error } = await supabase
    .from('books')
    .select('id')
    .eq('slug', slug)
    // Trash (soft delete): a trashed book resolves to no uuid, so its
    // reviews / characters / summaries / quizzes / club book (all of
    // which reuse this resolver) stay hidden and un-submittable.
    .is('deleted_at', null)
    .maybeSingle()
  if (error || !data) return null
  return (data as { id: string }).id
}

function mapRow(
  row: ReviewRow,
  myUserId: string | null,
  anonName: string,
  rpcNames?: Map<string, string>,
): Review {
  return {
    id: row.id,
    userId: row.user_id,
    userName: reviewerName(row) || rpcNames?.get(row.user_id) || anonName,
    rating: row.rating,
    text: row.review_text ?? '',
    isSpoiler: row.is_spoiler === true,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    mine: myUserId !== null && row.user_id === myUserId,
  }
}

const REVIEW_COLUMNS =
  'id, user_id, book_id, rating, review_text, is_spoiler, created_at, updated_at, profiles(display_name)'

async function currentUserId(): Promise<string | null> {
  if (!isSupabaseConfigured()) return null
  const { data } = await supabase.auth.getUser()
  return data.user?.id ?? null
}

/**
 * Reviews for a book, newest first. Falls back to the offline sample pool
 * when Supabase is not configured; returns [] on a DB error (no silent
 * fallback, which would hide DB state).
 */
export async function fetchReviews(
  bookSlug: string,
  lang: 'bn' | 'en',
  anonName: string,
): Promise<Review[]> {
  if (!isSupabaseConfigured()) {
    return getReviews(bookSlug, lang).map((r, i) => ({
      id: `sample-${bookSlug}-${i}`,
      userId: '',
      userName: r.n,
      rating: r.s,
      text: r.t,
      isSpoiler: false,
      createdAt: '',
      updatedAt: '',
      mine: false,
    }))
  }
  const bookUuid = await resolveBookUuid(bookSlug)
  if (!bookUuid) return []
  const myId = await currentUserId()
  const { data, error } = await supabase
    .from('reviews')
    .select(REVIEW_COLUMNS)
    .eq('book_id', bookUuid)
    .order('created_at', { ascending: false })
  if (error) {
    console.error('reviews: failed to load reviews', bookSlug, error.message)
    return []
  }
  const rows = (data ?? []) as unknown as ReviewRow[]
  const rpcNames = await resolveReviewerNames(rows)
  return rows.map((row) => mapRow(row, myId, anonName, rpcNames))
}

/** Average rating + review count for a book, from the live review rows. */
export async function fetchReviewStats(bookSlug: string): Promise<ReviewStats> {
  if (!isSupabaseConfigured()) return { average: 0, count: 0 }
  const bookUuid = await resolveBookUuid(bookSlug)
  if (!bookUuid) return { average: 0, count: 0 }
  const { data, error } = await supabase
    .from('reviews')
    .select('rating')
    .eq('book_id', bookUuid)
  if (error) {
    console.error('reviews: failed to load review stats', bookSlug, error.message)
    return { average: 0, count: 0 }
  }
  const ratings = ((data ?? []) as { rating: number }[]).map((r) => r.rating)
  if (ratings.length === 0) return { average: 0, count: 0 }
  const sum = ratings.reduce((a, b) => a + b, 0)
  return { average: sum / ratings.length, count: ratings.length }
}

/** The signed-in user's own review for a book, if they wrote one. */
export async function fetchMyReview(
  bookSlug: string,
  anonName: string,
): Promise<Review | null> {
  if (!isSupabaseConfigured()) return null
  const [bookUuid, myId] = await Promise.all([
    resolveBookUuid(bookSlug),
    currentUserId(),
  ])
  if (!bookUuid || !myId) return null
  const { data, error } = await supabase
    .from('reviews')
    .select(REVIEW_COLUMNS)
    .eq('book_id', bookUuid)
    .eq('user_id', myId)
    .maybeSingle()
  if (error || !data) return null
  const row = data as unknown as ReviewRow
  const rpcNames = await resolveReviewerNames([row])
  return mapRow(row, myId, anonName, rpcNames)
}

/**
 * Create or replace the signed-in user's review for a book. The upsert
 * targets the UNIQUE (user_id, book_id) constraint, so a second submit
 * edits the existing review instead of creating a duplicate.
 * `isSpoiler` marks the review as containing spoilers (migration 013);
 * it defaults to false and is stored on the row so readers can filter
 * spoiler reviews out or reveal one on tap.
 * Returns the saved review, or null + an error message on failure.
 */
export async function submitReview(
  bookSlug: string,
  rating: number,
  text: string,
  anonName: string,
  isSpoiler = false,
): Promise<{ review: Review | null; error: string | null }> {
  const safeRating = Math.max(1, Math.min(5, Math.round(rating)))
  if (!isSupabaseConfigured()) {
    return { review: null, error: 'not-configured' }
  }
  const [bookUuid, myId] = await Promise.all([
    resolveBookUuid(bookSlug),
    currentUserId(),
  ])
  if (!bookUuid || !myId) {
    return { review: null, error: 'not-signed-in' }
  }
  const { data, error } = await supabase
    .from('reviews')
    .upsert(
      {
        user_id: myId,
        book_id: bookUuid,
        rating: safeRating,
        review_text: text.trim(),
        is_spoiler: isSpoiler,
      },
      { onConflict: 'user_id,book_id' },
    )
    .select(REVIEW_COLUMNS)
    .single()
  if (error || !data) {
    console.error('reviews: failed to save review', error?.message)
    return { review: null, error: 'save-failed' }
  }
  const row = data as unknown as ReviewRow
  const rpcNames = await resolveReviewerNames([row])
  return { review: mapRow(row, myId, anonName, rpcNames), error: null }
}

/** Delete the signed-in user's own review (RLS enforces ownership). */
export async function deleteReview(reviewId: string): Promise<boolean> {
  if (!isSupabaseConfigured() || !reviewId) return false
  const { error } = await supabase.from('reviews').delete().eq('id', reviewId)
  if (error) {
    console.error('reviews: failed to delete review', error.message)
    return false
  }
  return true
}
