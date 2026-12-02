// Rule-based recommendations — computed on-device, no external API
// (Feature batch 2).
//
// Scoring (all from the user's own reading data):
//   * +3 for each finished or 4–5★-rated book in the same category
//   * +3 for each finished or 4–5★-rated book by the same author
//   * +1 per finished book in the same category (popularity of that
//     category for this reader)
// Finished books are excluded; the top 8 by score (ties broken by the
// catalogue trend) are returned.
//
// This is a scoring rule, NOT a machine-learning model: the UI must
// label the section "সুপারিশ" and never claim a real AI model.
// ("সুপারিশ" = recommendation/suggestion.)

import { supabase, isSupabaseConfigured } from './supabase'
import { getAllProgress } from './store'
import { fetchBooks } from './catalog'
import type { Book } from '../data/books'

/** UI label for this section — "সুপারিশ". Never label it AI. */
export const RECOMMENDATIONS_LABEL_BN = 'সুপারিশ'
export const RECOMMENDATIONS_LABEL_EN = 'Recommended for you'

export type RecommendationReason = 'same-category' | 'same-author' | 'popular-category'

export interface Recommendation {
  book: Book
  score: number
  reasons: RecommendationReason[]
}

const FINISHED_PCT = 0.98

/** Slugs of books the user finished (local progress + remote rows). */
async function finishedSlugs(userId: string | null): Promise<Set<string>> {
  const slugs = new Set<string>()
  for (const [slug, p] of Object.entries(getAllProgress())) {
    if ((Number(p.pct ?? 0) || 0) >= FINISHED_PCT) slugs.add(slug)
  }
  if (!userId || !isSupabaseConfigured()) return slugs
  try {
    // reading_progress.book_id is a uuid FK to books(id); the embedded
    // join resolves it to a slug. (If a row's book_id is itself a slug —
    // older local-first writes — the join is null and the slug is used
    // directly when it matches a known book.)
    const { data, error } = await supabase
      .from('reading_progress')
      .select('book_id, pct, books(slug)')
      .eq('user_id', userId)
      .gte('pct', FINISHED_PCT)
    if (error || !data) return slugs
    for (const row of data as unknown as Array<{
      book_id: string
      books: { slug?: string } | { slug?: string }[] | null
    }>) {
      const embedded = Array.isArray(row.books) ? row.books[0] : row.books
      if (embedded?.slug) slugs.add(embedded.slug)
      else if (typeof row.book_id === 'string') slugs.add(row.book_id)
    }
  } catch {
    /* local finished set already collected */
  }
  return slugs
}

/** Slugs of books the user rated 4–5★. Supabase-only (no local store). */
async function highRatedSlugs(userId: string | null): Promise<Set<string>> {
  const slugs = new Set<string>()
  if (!userId || !isSupabaseConfigured()) return slugs
  try {
    const { data, error } = await supabase
      .from('reviews')
      .select('book_id, books(slug)')
      .eq('user_id', userId)
      .gte('rating', 4)
    if (error || !data) return slugs
    for (const row of data as unknown as Array<{
      book_id: string
      books: { slug?: string } | { slug?: string }[] | null
    }>) {
      const embedded = Array.isArray(row.books) ? row.books[0] : row.books
      if (embedded?.slug) slugs.add(embedded.slug)
    }
  } catch {
    /* no ratings available */
  }
  return slugs
}

/**
 * Top recommendations for a user. `books` may be passed in (a page
 * that already loaded the catalogue); otherwise the catalogue is
 * fetched. Returns at most `limit` books (default 8), never a book
 * the user already finished, and [] when there is no signal yet
 * (no finished / highly-rated book to learn from).
 */
export async function getRecommendations(
  userId: string | null,
  books?: Book[],
  limit = 8,
): Promise<Recommendation[]> {
  const catalogue = books ?? (await fetchBooks())
  if (catalogue.length === 0) return []
  const bySlug = new Map(catalogue.map((b) => [b.id, b]))

  const finished = await finishedSlugs(userId)
  const highRated = await highRatedSlugs(userId)
  const signals = new Set([...finished, ...highRated])
  if (signals.size === 0) return []

  const finishedBooks = [...finished]
    .map((slug) => bySlug.get(slug))
    .filter((b): b is Book => Boolean(b))
  const finishedByCategory = new Map<string, number>()
  for (const b of finishedBooks) {
    finishedByCategory.set(b.cat, (finishedByCategory.get(b.cat) ?? 0) + 1)
  }
  const signalBooks = [...signals]
    .map((slug) => bySlug.get(slug))
    .filter((b): b is Book => Boolean(b))

  const scored: Recommendation[] = []
  for (const book of catalogue) {
    if (finished.has(book.id)) continue
    let score = 0
    const reasons = new Set<RecommendationReason>()
    for (const s of signalBooks) {
      if (s.id === book.id) continue
      if (s.cat === book.cat) {
        score += 3
        reasons.add('same-category')
      }
      if (s.author === book.author) {
        score += 3
        reasons.add('same-author')
      }
    }
    const catCount = finishedByCategory.get(book.cat) ?? 0
    if (catCount > 0) {
      score += catCount
      reasons.add('popular-category')
    }
    if (score > 0) scored.push({ book, score, reasons: [...reasons] })
  }

  scored.sort((a, b) => b.score - a.score || b.book.trend - a.book.trend)
  return scored.slice(0, Math.max(0, limit))
}
