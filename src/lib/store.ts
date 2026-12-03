import { supabase, isSupabaseConfigured } from './supabase'

export interface ReadingProgress {
  pct: number
  page: number
  chapter: number
  ts?: number
}

export interface Highlight {
  page: number
  text: string
}

const PROGRESS_KEY = 'readora_progress'
const BOOKMARKS_KEY = 'readora_bookmarks'
const HIGHLIGHTS_PREFIX = 'readora_highlights_'

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // storage full or unavailable — ignore silently
  }
}

export function getProgress(bookId: string): ReadingProgress | null {
  const all = readJson<Record<string, ReadingProgress>>(PROGRESS_KEY, {})
  const p = all[bookId]
  if (!p) return null
  return { pct: p.pct ?? 0, page: p.page ?? 0, chapter: p.chapter ?? 0, ts: p.ts }
}

export function getAllProgress(): Record<string, ReadingProgress> {
  return readJson<Record<string, ReadingProgress>>(PROGRESS_KEY, {})
}

export function setProgress(bookId: string, p: { pct: number; page: number; chapter: number }): void {
  const all = readJson<Record<string, ReadingProgress>>(PROGRESS_KEY, {})
  all[bookId] = { ...p, ts: Date.now() }
  writeJson(PROGRESS_KEY, all)
}

export function getBookmarks(): string[] {
  return readJson<string[]>(BOOKMARKS_KEY, [])
}

/**
 * B11 — bookmarks reach the server too. `bookmarks.book_id` is a UUID
 * FK to books(id) while the app identifies books by slug, so the slug
 * is resolved to its UUID first (cached per session). Returns false
 * when the row could not be written (offline / unknown book) — the
 * caller queues it for retry instead of dropping it.
 */
const uuidCache = new Map<string, string | null>()

export async function resolveBookUuid(slug: string): Promise<string | null> {
  if (uuidCache.has(slug)) return uuidCache.get(slug) ?? null
  if (!isSupabaseConfigured()) return null
  try {
    const { data, error } = await supabase
      .from('books')
      .select('id')
      .eq('slug', slug)
      // Trash (soft delete): a trashed book has no usable uuid — its
      // bookmarks / progress must not sync to the server any more.
      .is('deleted_at', null)
      .maybeSingle()
    const id = !error && data ? (data as { id: string }).id : null
    uuidCache.set(slug, id)
    return id
  } catch {
    return null
  }
}

export async function syncBookmarkToServer(
  userId: string,
  bookId: string,
  bookmarked: boolean,
): Promise<boolean> {
  if (!userId || !isSupabaseConfigured()) return false
  const uuid = await resolveBookUuid(bookId)
  if (!uuid) return false
  try {
    if (bookmarked) {
      const { error } = await supabase
        .from('bookmarks')
        .upsert({ user_id: userId, book_id: uuid }, { onConflict: 'user_id,book_id' })
      return !error
    }
    const { error } = await supabase
      .from('bookmarks')
      .delete()
      .eq('user_id', userId)
      .eq('book_id', uuid)
    return !error
  } catch {
    return false
  }
}

/**
 * B12 — pending retry queue. Any cloud write that fails (offline,
 * timeout, RLS error) is stored here instead of being lost; sync.ts
 * flushes the queue on login and on the `online` event. Entries are
 * JSON-serialisable payloads; the queue is deduped by `dedupeKey` so a
 * newer write for the same book/row replaces the older one, and an
 * entry is dropped after MAX_PENDING_ATTEMPTS failed flushes.
 */
export type PendingOpKind =
  | 'progress'
  | 'bookmark'
  | 'user-state'
  | 'highlight'
  | 'highlight-delete'
  | 'note'
  | 'note-update'
  | 'note-delete'
  | 'shelf'
  | 'shelf-rename'
  | 'shelf-delete'
  | 'shelf-book-add'
  | 'shelf-book-remove'
  | 'wishlist-upsert'
  | 'wishlist-delete'
  | 'focus'

export interface PendingOp {
  id: string
  kind: PendingOpKind
  userId: string | null
  payload: unknown
  attempts: number
  createdAt: string
}

const PENDING_KEY = 'readora_pending_ops_v1'
export const MAX_PENDING_ATTEMPTS = 5

export function readPendingOps(): PendingOp[] {
  return readJson<PendingOp[]>(PENDING_KEY, [])
}

function writePendingOps(ops: PendingOp[]): void {
  writeJson(PENDING_KEY, ops)
}

export function enqueuePendingOp(
  kind: PendingOpKind,
  userId: string | null,
  payload: unknown,
  dedupeKey?: string,
): void {
  const ops = readPendingOps()
  const key = dedupeKey ?? `${kind}:${JSON.stringify(payload)}`
  const now = new Date().toISOString()
  const idx = ops.findIndex(
    (o) =>
      o.kind === kind &&
      o.userId === userId &&
      (o as unknown as { dedupeKey?: string }).dedupeKey === key,
  )
  const op: PendingOp = {
    id: `pending-${Date.now()}-${Math.floor(Math.random() * 1e9)}`,
    kind,
    userId,
    payload,
    attempts: 0,
    createdAt: now,
  }
  ;(op as unknown as Record<string, unknown>).dedupeKey = key
  if (idx >= 0) ops[idx] = { ...op, id: ops[idx].id, createdAt: ops[idx].createdAt }
  else ops.push(op)
  writePendingOps(ops)
}

export function removePendingOp(id: string): void {
  writePendingOps(readPendingOps().filter((o) => o.id !== id))
}

/** Bump the attempt counter; drops the op after too many failures.
 *  Returns the new attempt count. */
export function bumpPendingOpAttempts(id: string): number {
  const ops = readPendingOps()
  const op = ops.find((o) => o.id === id)
  if (!op) return 0
  op.attempts += 1
  if (op.attempts >= MAX_PENDING_ATTEMPTS) {
    writePendingOps(ops.filter((o) => o.id !== id))
  } else {
    writePendingOps(ops)
  }
  return op.attempts
}

/**
 * Push one per-book progress row to `reading_progress` (slug resolved
 * to the books UUID first — the table's book_id is a UUID FK, a slug
 * upsert would fail). Used by the reader hook and by the login sync /
 * pending-queue flush. Returns false on any failure; never throws.
 */
export async function pushProgressToServer(
  userId: string,
  bookId: string,
  p: { pct: number; page: number; chapter: number },
): Promise<boolean> {
  if (!userId || !isSupabaseConfigured()) return false
  const uuid = await resolveBookUuid(bookId)
  if (!uuid) return false
  try {
    const { error } = await supabase.from('reading_progress').upsert(
      {
        user_id: userId,
        book_id: uuid,
        pct: Math.max(0, Math.min(1, p.pct)),
        page: Math.max(0, Math.floor(p.page)),
        chapter: Math.max(0, Math.floor(p.chapter)),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,book_id' },
    )
    return !error
  } catch {
    return false
  }
}

export function toggleBookmark(bookId: string): boolean {
  const list = getBookmarks()
  const idx = list.indexOf(bookId)
  let now: boolean
  if (idx >= 0) {
    list.splice(idx, 1)
    writeJson(BOOKMARKS_KEY, list)
    now = false
  } else {
    list.push(bookId)
    writeJson(BOOKMARKS_KEY, list)
    now = true
  }
  // B11: mirror the toggle to the server in the background. Local is
  // already saved, so a failure here only queues a retry — the toggle
  // itself never blocks on the network.
  void (async () => {
    try {
      if (!isSupabaseConfigured()) return
      const { data } = await supabase.auth.getUser()
      const userId = data?.user?.id ?? null
      if (!userId) return
      const ok = await syncBookmarkToServer(userId, bookId, now)
      if (!ok) {
        enqueuePendingOp('bookmark', userId, { bookId, bookmarked: now }, `bookmark:${bookId}`)
      }
    } catch {
      /* local toggle already applied; retry happens on next login */
    }
  })()
  return now
}

export function isBookmarked(bookId: string): boolean {
  return getBookmarks().includes(bookId)
}

export function getHighlights(bookId: string): Highlight[] {
  return readJson<Highlight[]>(HIGHLIGHTS_PREFIX + bookId, [])
}

export function addHighlight(bookId: string, h: Highlight): void {
  const list = getHighlights(bookId)
  list.push(h)
  writeJson(HIGHLIGHTS_PREFIX + bookId, list)
}

// ---- position bookmarks (chapter + page inside one book) ----
export interface PositionBookmark {
  chapter: number
  page: number
}

const POS_BOOKMARKS_KEY = 'readora_posbookmarks'

export function getPositionBookmarks(bookId: string): PositionBookmark[] {
  const all = readJson<Record<string, PositionBookmark[]>>(POS_BOOKMARKS_KEY, {})
  return all[bookId] ?? []
}

export function isPositionBookmarked(bookId: string, chapter: number, page: number): boolean {
  return getPositionBookmarks(bookId).some((b) => b.chapter === chapter && b.page === page)
}

export function togglePositionBookmark(bookId: string, chapter: number, page: number): boolean {
  const all = readJson<Record<string, PositionBookmark[]>>(POS_BOOKMARKS_KEY, {})
  const list = all[bookId] ?? []
  const idx = list.findIndex((b) => b.chapter === chapter && b.page === page)
  if (idx >= 0) {
    list.splice(idx, 1)
    all[bookId] = list
    writeJson(POS_BOOKMARKS_KEY, all)
    return false
  }
  list.push({ chapter, page })
  all[bookId] = list
  writeJson(POS_BOOKMARKS_KEY, all)
  return true
}
