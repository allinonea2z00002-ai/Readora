// Wishlist data layer — wanted books with an optional target price
// (Feature batch 2).
//
// Local-first, following the pattern in src/lib/highlights.ts: writes
// land in localStorage immediately, then sync to Supabase when a user
// is signed in and Supabase is configured. Reads prefer Supabase and
// merge in local-only rows. A target_price of null means "any price" —
// the price-drop notifier (notify_price_drop, migration 008) treats
// null as "notify on any drop".

import { supabase, isSupabaseConfigured } from './supabase'
import { enqueuePendingOp } from './store'

export interface WishlistItem {
  user_id: string | null
  book_id: string
  target_price: number | null
  created_at: string
}

const WISHLIST_KEY = 'readora_wishlist_v1'

function readLocal(): WishlistItem[] {
  try {
    const raw = window.localStorage.getItem(WISHLIST_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as WishlistItem[]) : []
  } catch {
    return []
  }
}

function writeLocal(rows: WishlistItem[]): void {
  try {
    window.localStorage.setItem(WISHLIST_KEY, JSON.stringify(rows))
  } catch {
    /* ignore */
  }
}

function canSync(userId: string | null): userId is string {
  return Boolean(userId) && isSupabaseConfigured()
}

interface WishlistRow {
  user_id: string | null
  book_id: string
  target_price: number | null
  created_at: string
}

function mapRow(row: WishlistRow): WishlistItem {
  return {
    user_id: row.user_id ?? null,
    book_id: row.book_id,
    target_price:
      typeof row.target_price === 'number' ? row.target_price : null,
    created_at: row.created_at ?? new Date().toISOString(),
  }
}

/**
 * B12 — low-level cloud pushes. Each returns false (never throws) when
 * the row could not be written, so callers can queue it for retry and
 * the pending-queue flush in sync.ts can reuse them without
 * re-queueing. Local storage is untouched here — callers write it
 * first.
 */
export async function pushWishlistUpsert(
  userId: string,
  bookId: string,
  targetPrice: number | null,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false
  try {
    const { error } = await supabase.from('wishlist').upsert(
      { user_id: userId, book_id: bookId, target_price: targetPrice },
      { onConflict: 'user_id,book_id' },
    )
    return !error
  } catch {
    return false
  }
}

export async function pushWishlistDelete(userId: string, bookId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false
  try {
    const { error } = await supabase
      .from('wishlist')
      .delete()
      .eq('user_id', userId)
      .eq('book_id', bookId)
    return !error
  } catch {
    return false
  }
}

/** All wishlist rows for a user, newest first. */
export async function listWishlist(userId: string | null): Promise<WishlistItem[]> {
  if (!userId) return []
  const local = readLocal().filter((w) => w.user_id === userId)
  if (!canSync(userId)) return local
  try {
    const { data, error } = await supabase
      .from('wishlist')
      .select('user_id, book_id, target_price, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
    if (error || !data) return local
    const remote = (data as unknown as WishlistRow[]).map(mapRow)
    const seen = new Set(remote.map((w) => w.book_id))
    return [...remote, ...local.filter((w) => !seen.has(w.book_id))]
  } catch {
    return local
  }
}

/** Is this book on the user's wishlist? */
export async function isWishlisted(
  userId: string | null,
  bookId: string,
): Promise<boolean> {
  if (!userId || !bookId) return false
  const list = await listWishlist(userId)
  return list.some((w) => w.book_id === bookId)
}

/** The target price the user set for a book, or null when none. */
export async function getTargetPrice(
  userId: string | null,
  bookId: string,
): Promise<number | null> {
  if (!userId || !bookId) return null
  const list = await listWishlist(userId)
  return list.find((w) => w.book_id === bookId)?.target_price ?? null
}

/**
 * Toggle a book on the wishlist. Returns true when the book is now on
 * the list, false when it was removed.
 */
export async function toggleWishlist(
  userId: string | null,
  bookId: string,
): Promise<boolean> {
  if (!userId || !bookId) return false
  const onList = await isWishlisted(userId, bookId)
  if (onList) {
    writeLocal(readLocal().filter((w) => !(w.user_id === userId && w.book_id === bookId)))
    if (canSync(userId)) {
      // B12: a failed cloud delete is queued for retry, not lost.
      if (!(await pushWishlistDelete(userId, bookId))) {
        enqueuePendingOp(
          'wishlist-delete',
          userId,
          { bookId },
          `wishlist-delete:${bookId}`,
        )
      }
    }
    return false
  }
  const item: WishlistItem = {
    user_id: userId,
    book_id: bookId,
    target_price: null,
    created_at: new Date().toISOString(),
  }
  writeLocal([...readLocal(), item])
  if (canSync(userId)) {
    // B12: a failed cloud write is queued for retry, not lost.
    if (!(await pushWishlistUpsert(userId, bookId, null))) {
      enqueuePendingOp(
        'wishlist-upsert',
        userId,
        { bookId, targetPrice: null },
        `wishlist-upsert:${bookId}`,
      )
    }
  }
  return true
}

/**
 * Set (or clear, with null) the price at which the user wants a
 * price-drop notification for this book. The book is added to the
 * wishlist when it is not on it yet. target_price null = any drop.
 */
export async function setTargetPrice(
  userId: string | null,
  bookId: string,
  targetPrice: number | null,
): Promise<boolean> {
  if (!userId || !bookId) return false
  const price =
    typeof targetPrice === 'number' && Number.isFinite(targetPrice) && targetPrice > 0
      ? Math.round(targetPrice)
      : null
  const local = readLocal()
  const idx = local.findIndex((w) => w.user_id === userId && w.book_id === bookId)
  if (idx >= 0) {
    local[idx] = { ...local[idx], target_price: price }
    writeLocal(local)
  } else {
    writeLocal([
      ...local,
      {
        user_id: userId,
        book_id: bookId,
        target_price: price,
        created_at: new Date().toISOString(),
      },
    ])
  }
  if (canSync(userId)) {
    // B12: a failed cloud write is queued for retry, not lost.
    if (!(await pushWishlistUpsert(userId, bookId, price))) {
      enqueuePendingOp(
        'wishlist-upsert',
        userId,
        { bookId, targetPrice: price },
        `wishlist-upsert:${bookId}`,
      )
    }
  }
  return true
}
