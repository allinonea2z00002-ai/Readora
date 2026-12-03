// Shelves data layer — user-created book shelves (Feature batch 2).
//
// Local-first, following the pattern in src/lib/highlights.ts: every
// write lands in localStorage immediately (so shelves work offline and
// for signed-out readers), then syncs to Supabase in the background
// when a user is signed in and Supabase is configured. Reads prefer
// Supabase and merge in any local-only rows. Supabase failures never
// break reading.
//
// Book ids in shelves are book slugs (the app's Book.id), matching the
// `shelf_books.book_id text` column in migration 008.
//
// System shelves: "পরে পড়বো" (read later) and "প্রিয় বই" (favourites)
// are auto-created on first use of listShelves() and can never be
// deleted (deleteShelf refuses them).

import { supabase, isSupabaseConfigured } from './supabase'
import { enqueuePendingOp } from './store'

export interface Shelf {
  id: string
  user_id: string | null
  name: string
  is_system: boolean
  created_at: string
}

export interface ShelfBook {
  shelf_id: string
  book_id: string
  added_at: string
}

export const SYSTEM_SHELF_NAMES = ['পরে পড়বো', 'প্রিয় বই'] as const

const SHELVES_KEY = 'readora_shelves_v1'
const SHELF_BOOKS_KEY = 'readora_shelf_books_v1'

function newId(): string {
  try {
    return crypto.randomUUID()
  } catch {
    return `local-${Date.now()}-${Math.floor(Math.random() * 1e9)}`
  }
}

function readLocal<T>(key: string): T[] {
  try {
    const raw = window.localStorage.getItem(key)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as T[]) : []
  } catch {
    return []
  }
}

function writeLocal<T>(key: string, rows: T[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(rows))
  } catch {
    // Storage full or unavailable — Supabase (when configured) still holds it.
  }
}

function canSync(userId: string | null): userId is string {
  return Boolean(userId) && isSupabaseConfigured()
}

function mergeById<T extends { id: string }>(remote: T[], local: T[]): T[] {
  const seen = new Set(remote.map((r) => r.id))
  return [...remote, ...local.filter((r) => !seen.has(r.id))]
}

interface ShelfRow {
  id: string
  user_id: string | null
  name: string
  is_system: boolean | null
  created_at: string
}

function mapShelfRow(row: ShelfRow): Shelf {
  return {
    id: row.id,
    user_id: row.user_id ?? null,
    name: row.name ?? '',
    is_system: row.is_system ?? false,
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
export async function pushShelf(shelf: Shelf): Promise<boolean> {
  if (!isSupabaseConfigured()) return false
  try {
    const { error } = await supabase.from('shelves').upsert(
      {
        id: shelf.id,
        user_id: shelf.user_id,
        name: shelf.name,
        is_system: shelf.is_system,
      },
      { onConflict: 'id' },
    )
    return !error
  } catch {
    return false
  }
}

export async function pushShelfRename(
  userId: string,
  shelfId: string,
  name: string,
): Promise<boolean> {
  if (!isSupabaseConfigured()) return false
  try {
    const { error } = await supabase
      .from('shelves')
      .update({ name })
      .eq('id', shelfId)
      .eq('user_id', userId)
    return !error
  } catch {
    return false
  }
}

export async function pushShelfDelete(shelfId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false
  try {
    const { error } = await supabase.from('shelves').delete().eq('id', shelfId)
    return !error
  } catch {
    return false
  }
}

export async function pushShelfBookAdd(shelfId: string, bookId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false
  try {
    const { error } = await supabase.from('shelf_books').upsert(
      { shelf_id: shelfId, book_id: bookId },
      { onConflict: 'shelf_id,book_id' },
    )
    return !error
  } catch {
    return false
  }
}

export async function pushShelfBookRemove(shelfId: string, bookId: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false
  try {
    const { error } = await supabase
      .from('shelf_books')
      .delete()
      .eq('shelf_id', shelfId)
      .eq('book_id', bookId)
    return !error
  } catch {
    return false
  }
}

async function ensureSystemShelves(userId: string): Promise<void> {
  const existing = readLocal<Shelf>(SHELVES_KEY).filter(
    (s) => s.user_id === userId && s.is_system,
  )
  const have = new Set(existing.map((s) => s.name))
  const missing = SYSTEM_SHELF_NAMES.filter((n) => !have.has(n))
  if (missing.length === 0) return
  const now = new Date().toISOString()
  const created: Shelf[] = missing.map((name) => ({
    id: newId(),
    user_id: userId,
    name,
    is_system: true,
    created_at: now,
  }))
  writeLocal(SHELVES_KEY, [...readLocal<Shelf>(SHELVES_KEY), ...created])
  if (canSync(userId)) {
    for (const s of created) {
      // B12: a failed cloud write is queued for retry, not lost.
      if (!(await pushShelf(s))) {
        enqueuePendingOp('shelf', userId, { shelf: s }, `shelf:${s.id}`)
      }
    }
  }
}

/** All shelves for a user; auto-creates the two system shelves on first use. */
export async function listShelves(userId: string | null): Promise<Shelf[]> {
  if (!userId) return []
  await ensureSystemShelves(userId)
  const local = readLocal<Shelf>(SHELVES_KEY).filter((s) => s.user_id === userId)
  if (!canSync(userId)) return local
  try {
    const { data, error } = await supabase
      .from('shelves')
      .select('id, user_id, name, is_system, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: true })
    if (error || !data) return local
    const merged = mergeById(
      (data as unknown as ShelfRow[]).map(mapShelfRow),
      local,
    )
    // Keep the local cache in step so offline reads see remote shelves too.
    writeLocal(SHELVES_KEY, [
      ...readLocal<Shelf>(SHELVES_KEY).filter((s) => s.user_id !== userId),
      ...merged,
    ])
    return merged
  } catch {
    return local
  }
}

export async function createShelf(
  userId: string | null,
  name: string,
): Promise<Shelf | null> {
  const clean = name.trim()
  if (!userId || clean.length === 0) return null
  const shelf: Shelf = {
    id: newId(),
    user_id: userId,
    name: clean.slice(0, 60),
    is_system: false,
    created_at: new Date().toISOString(),
  }
  writeLocal(SHELVES_KEY, [...readLocal<Shelf>(SHELVES_KEY), shelf])
  if (canSync(userId)) {
    // B12: a failed cloud write is queued for retry, not lost.
    if (!(await pushShelf(shelf))) {
      enqueuePendingOp('shelf', userId, { shelf }, `shelf:${shelf.id}`)
    }
  }
  return shelf
}

/**
 * Rename a shelf. System shelves ("পরে পড়বো" / "প্রিয় বই") keep their
 * names — renaming them would make ensureSystemShelves recreate the
 * originals as duplicates. Returns false for system shelves.
 */
export async function renameShelf(
  userId: string | null,
  shelfId: string,
  name: string,
): Promise<boolean> {
  const clean = name.trim()
  if (!userId || !shelfId || clean.length === 0) return false
  const shelves = readLocal<Shelf>(SHELVES_KEY)
  const target = shelves.find((s) => s.id === shelfId)
  if (target?.is_system) return false
  writeLocal(
    SHELVES_KEY,
    shelves.map((s) => (s.id === shelfId ? { ...s, name: clean.slice(0, 60) } : s)),
  )
  if (canSync(userId)) {
    // B12: a failed cloud write is queued for retry, not lost.
    if (!(await pushShelfRename(userId, shelfId, clean.slice(0, 60)))) {
      enqueuePendingOp(
        'shelf-rename',
        userId,
        { id: shelfId, name: clean.slice(0, 60) },
        `shelf-rename:${shelfId}`,
      )
    }
  }
  return true
}

export async function addToShelf(
  userId: string | null,
  shelfId: string,
  bookId: string,
): Promise<boolean> {
  if (!userId || !shelfId || !bookId) return false
  const row: ShelfBook = {
    shelf_id: shelfId,
    book_id: bookId,
    added_at: new Date().toISOString(),
  }
  const local = readLocal<ShelfBook>(SHELF_BOOKS_KEY)
  if (!local.some((r) => r.shelf_id === shelfId && r.book_id === bookId)) {
    writeLocal(SHELF_BOOKS_KEY, [...local, row])
  }
  if (canSync(userId)) {
    // B12: a failed cloud write is queued for retry, not lost.
    if (!(await pushShelfBookAdd(shelfId, bookId))) {
      enqueuePendingOp(
        'shelf-book-add',
        userId,
        { shelfId, bookId },
        `shelf-book-add:${shelfId}:${bookId}`,
      )
    }
  }
  return true
}

export async function removeFromShelf(
  userId: string | null,
  shelfId: string,
  bookId: string,
): Promise<boolean> {
  if (!userId || !shelfId || !bookId) return false
  writeLocal(
    SHELF_BOOKS_KEY,
    readLocal<ShelfBook>(SHELF_BOOKS_KEY).filter(
      (r) => !(r.shelf_id === shelfId && r.book_id === bookId),
    ),
  )
  if (canSync(userId)) {
    // B12: a failed cloud write is queued for retry, not lost.
    if (!(await pushShelfBookRemove(shelfId, bookId))) {
      enqueuePendingOp(
        'shelf-book-remove',
        userId,
        { shelfId, bookId },
        `shelf-book-remove:${shelfId}:${bookId}`,
      )
    }
  }
  return true
}

/** Book slugs on one shelf, newest first. */
export async function booksInShelf(
  userId: string | null,
  shelfId: string,
): Promise<string[]> {
  if (!shelfId) return []
  const local = readLocal<ShelfBook>(SHELF_BOOKS_KEY)
    .filter((r) => r.shelf_id === shelfId)
    .sort((a, b) => (a.added_at < b.added_at ? 1 : -1))
    .map((r) => r.book_id)
  if (!canSync(userId)) return local
  try {
    const { data, error } = await supabase
      .from('shelf_books')
      .select('shelf_id, book_id, added_at')
      .eq('shelf_id', shelfId)
      .order('added_at', { ascending: false })
    if (error || !data) return local
    const remote = (data as unknown as ShelfBook[]).map((r) => r.book_id)
    return [...new Set([...remote, ...local])]
  } catch {
    return local
  }
}

/**
 * Book counts per shelf id for a user (local + remote, deduped by
 * shelf_id:book_id). Used by the Shelves page so it does not need to
 * load every shelf's books just to show a count.
 */
export async function shelfBookCounts(
  userId: string | null,
): Promise<Record<string, number>> {
  if (!userId) return {}
  const shelves = await listShelves(userId)
  const ids = new Set(shelves.map((s) => s.id))
  const counts: Record<string, number> = {}
  const seen = new Set<string>()
  for (const r of readLocal<ShelfBook>(SHELF_BOOKS_KEY)) {
    if (!ids.has(r.shelf_id)) continue
    const k = `${r.shelf_id}:${r.book_id}`
    if (seen.has(k)) continue
    seen.add(k)
    counts[r.shelf_id] = (counts[r.shelf_id] ?? 0) + 1
  }
  if (!canSync(userId)) return counts
  try {
    const { data, error } = await supabase
      .from('shelf_books')
      .select('shelf_id, book_id')
      .in('shelf_id', [...ids])
    if (error || !data) return counts
    for (const r of data as unknown as ShelfBook[]) {
      const k = `${r.shelf_id}:${r.book_id}`
      if (seen.has(k)) continue
      seen.add(k)
      counts[r.shelf_id] = (counts[r.shelf_id] ?? 0) + 1
    }
  } catch {
    /* local counts stand */
  }
  return counts
}

/**
 * Delete a shelf (and its books, by DB cascade / local filter).
 * System shelves ("পরে পড়বো" / "প্রিয় বই") can never be deleted.
 * Returns false when the shelf is a system shelf or the ids are empty.
 */
export async function deleteShelf(
  userId: string | null,
  shelfId: string,
): Promise<boolean> {
  if (!userId || !shelfId) return false
  const shelves = readLocal<Shelf>(SHELVES_KEY)
  const target = shelves.find((s) => s.id === shelfId)
  if (target?.is_system) return false
  writeLocal(
    SHELVES_KEY,
    shelves.filter((s) => s.id !== shelfId),
  )
  writeLocal(
    SHELF_BOOKS_KEY,
    readLocal<ShelfBook>(SHELF_BOOKS_KEY).filter((r) => r.shelf_id !== shelfId),
  )
  if (canSync(userId)) {
    // B12: a failed cloud delete is queued for retry, not lost.
    if (!(await pushShelfDelete(shelfId))) {
      enqueuePendingOp('shelf-delete', userId, { id: shelfId }, `shelf-delete:${shelfId}`)
    }
  }
  return true
}
