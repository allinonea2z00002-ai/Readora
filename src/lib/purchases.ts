// src/lib/purchases.ts — Feature 7: Single-book purchase
//
// Book prices:
//   * The price of a book comes from its record (`books.price_bdt`,
//     migration 006). When a book has no stored price (0 / null), the
//     tier constants below are the fallback — and the seed data
//     (supabase/seed.sql) uses the same numbers, so record and fallback
//     agree for the seeded catalogue.
//   * Ownership is permanent: a completed `item_type = 'book'` purchase
//     never expires (valid_until stays null). The reader gate and the
//     `book-file-url` Edge Function both treat an owned book like a
//     premium unlock for that one book.
//
// Security notes (do not weaken):
// - Ownership is checked through the `purchases` table only (RLS:
//   own-or-admin read). The book file itself is never fetched here —
//   it comes only from the `book-file-url` Edge Function as a 10-minute
//   signed URL (see src/lib/catalog.ts: requestBookFileUrl).
// - No `createSignedUrl`, no `file_path` anywhere in this file.

import { supabase, isSupabaseConfigured } from './supabase'

/**
 * Fallback price for a standard-tier book with no stored price_bdt.
 * CHANGE THESE TWO NUMBERS to change the fallback for every book.
 */
export const STANDARD_BOOK_PRICE_BDT = 49

/** Fallback price for a premium-tier book with no stored price_bdt. */
export const PREMIUM_BOOK_PRICE_BDT = 99

export interface PricedBook {
  priceBdt?: number | null
  tier: 'free' | 'premium'
}

/**
 * What a book costs: its stored price_bdt when set (> 0), otherwise the
 * tier fallback (৳49 standard / ৳99 premium). Free-tier books are never
 * sold — the buy button is hidden for them and sslcommerz-init rejects
 * them — so the standard fallback only matters for priced records.
 */
export function bookPriceBdt(book: PricedBook): number {
  const stored =
    typeof book.priceBdt === 'number' && Number.isFinite(book.priceBdt)
      ? book.priceBdt
      : 0
  if (stored > 0) return Math.round(stored)
  return book.tier === 'premium' ? PREMIUM_BOOK_PRICE_BDT : STANDARD_BOOK_PRICE_BDT
}

/** Slugs of every book this user owns (completed single-book purchases). */
export async function fetchOwnedBookSlugs(userId: string): Promise<string[]> {
  if (!userId || !isSupabaseConfigured()) return []
  const { data, error } = await supabase
    .from('purchases')
    .select('books(slug)')
    .eq('user_id', userId)
    .eq('item_type', 'book')
    .eq('status', 'completed')
  if (error || !data) return []
  const slugs: string[] = []
  for (const row of data as Array<{ books: { slug?: string } | null }>) {
    if (row.books?.slug) slugs.push(row.books.slug)
  }
  return [...new Set(slugs)]
}

/**
 * Does this user own this one book? (A completed `item_type = 'book'`
 * purchase for the book's id.) Premium members do not need this — the
 * reader gate checks premium first — but an owned book unlocks the
 * full text for a non-premium reader exactly the same way.
 */
export async function isBookOwned(userId: string, bookSlug: string): Promise<boolean> {
  if (!userId || !bookSlug || !isSupabaseConfigured()) return false
  const { data: book } = await supabase
    .from('books')
    .select('id')
    .eq('slug', bookSlug)
    // Trash (soft delete): a trashed book is never "owned" any more, so
    // ownership alone can no longer unlock it in the reader gate.
    .is('deleted_at', null)
    .maybeSingle()
  const bookId = (book as { id?: string } | null)?.id
  if (!bookId) return false
  const { data, error } = await supabase
    .from('purchases')
    .select('id')
    .eq('user_id', userId)
    .eq('item_type', 'book')
    .eq('book_id', bookId)
    .eq('status', 'completed')
    .limit(1)
    .maybeSingle()
  if (error) return false
  return Boolean(data)
}
