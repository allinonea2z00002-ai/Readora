// Cross-device sync (সব ডিভাইসে সিঙ্ক).
//
// Extends the existing local-first progress sync
// (src/reader/useReadingProgress.ts) into full cross-device resume state:
// the book the user was reading last + position, bookmarked books, theme
// and reader settings travel with the account via the `user_state` table
// (supabase/migrations/009_sync.sql). Per-book progress rows and
// highlights/notes are merged here too, so one login syncs everything.
//
// Local-first, following the pattern in src/lib/highlights.ts: every
// write lands in localStorage immediately (key `readora_user_state_v1`)
// so reading works offline and for signed-out readers, then syncs to
// Supabase in the background when a user is signed in and Supabase is
// configured. Conflict rule: latest write wins by `updated_at` — the
// whole row is one unit, never field-merged.
//
// Every function here is defensive: a missing table, a network error or
// a malformed local copy is skipped silently and never breaks login or
// reading. No book file data, no `file_path`, no signed URLs anywhere.
//
// NOTE: plain async functions only — no React hook. Theme / reader
// settings application lives in the caller (see
// .integration/batch3-feature1-patch.md): this module writes the raw
// localStorage keys, and the AppContext integration applies the theme
// to live state. TextReader reads its settings keys (`rfs` / `rlh` /
// `rmode`) from localStorage on mount, so a write here is enough for it.

import { supabase, isSupabaseConfigured } from './supabase'
import {
  getAllProgress,
  getBookmarks,
  setProgress,
  pushProgressToServer,
  syncBookmarkToServer,
  readPendingOps,
  removePendingOp,
  bumpPendingOpAttempts,
  enqueuePendingOp,
  type PendingOp,
} from './store'
import {
  listAllHighlights,
  listAllNotes,
  pushHighlight,
  pushHighlightDelete,
  pushNote,
  pushNoteUpdate,
  pushNoteDelete,
} from './highlights'
import type { Highlight, Note } from './highlights'
import {
  pushShelf,
  pushShelfRename,
  pushShelfDelete,
  pushShelfBookAdd,
  pushShelfBookRemove,
} from './shelves'
import type { Shelf } from './shelves'
import { pushWishlistUpsert, pushWishlistDelete } from './wishlist'
import { pushFocusSession } from './focus'
import type { FocusSession } from './focus'
import type { ThemeId } from './themes'

export interface ReaderSettings {
  fontSize?: number
  lineSpacing?: number
  mode?: 'page' | 'scroll'
}

export interface UserState {
  user_id: string
  last_book_id: string | null
  last_pct: number
  last_page: number
  last_chapter: number
  bookmarks: string[]
  theme: ThemeId | null
  reader_settings: ReaderSettings
  updated_at: string
}

/** What a login sync did — for the Dashboard sync card. */
export interface SyncResult {
  /** True when the cloud row was newer and was applied to this device. */
  appliedRemote: boolean
  /** Theme from the applied remote row (null = keep the local theme). */
  theme: ThemeId | null
  /** Reader settings from the applied remote row. */
  readerSettings: ReaderSettings
  /** ISO time of the newest state we hold (remote or local), for display. */
  lastSyncedAt: string | null
  /** False when signed out / Supabase not configured (local-only mode). */
  signedIn: boolean
}

const STATE_KEY = 'readora_user_state_v1'
// Same keys as src/lib/store.ts (BOOKMARKS_KEY) and src/lib/themes.ts
// (STORAGE_KEY); duplicated here so this module stays self-contained.
const BOOKMARKS_KEY = 'readora_bookmarks'
const THEME_KEY = 'readora_theme'
// Same keys as src/lib/highlights.ts (HL_KEY / NOTES_KEY); sync writes
// the merged lists back so the local copies get refreshed on login.
const HL_KEY = 'readora_hl_v1'
const NOTES_KEY = 'readora_notes_v1'
// Same keys TextReader reads for its settings (see TextReader.tsx).
const FONT_SIZE_KEY = 'rfs'
const LINE_SPACING_KEY = 'rlh'
const READER_MODE_KEY = 'rmode'

const VALID_THEMES: ThemeId[] = ['ivory', 'editorial', 'minimal', 'library']

const PUSH_THROTTLE_MS = 5000

// The user id of the last successful login sync; used by
// recordCurrentBook so the reader does not need to know the auth state.
let currentUserId: string | null = null
let lastPushAt = 0
let pendingPush: UserState | null = null
let pushTimer: ReturnType<typeof setTimeout> | null = null

function canSync(userId: string | null | undefined): userId is string {
  return Boolean(userId) && isSupabaseConfigured()
}

function isTheme(value: unknown): value is ThemeId {
  return typeof value === 'string' && (VALID_THEMES as string[]).includes(value)
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

/** Validate + clamp reader settings coming from the cloud or storage. */
export function sanitizeReaderSettings(value: unknown): ReaderSettings {
  if (!value || typeof value !== 'object') return {}
  const v = value as Record<string, unknown>
  const out: ReaderSettings = {}
  if (typeof v.fontSize === 'number' && Number.isFinite(v.fontSize)) {
    out.fontSize = clamp(Math.round(v.fontSize), 15, 30)
  }
  if (typeof v.lineSpacing === 'number' && Number.isFinite(v.lineSpacing)) {
    out.lineSpacing = clamp(v.lineSpacing, 1.4, 2.2)
  }
  if (v.mode === 'page' || v.mode === 'scroll') out.mode = v.mode
  return out
}

function sanitizeState(value: unknown): UserState | null {
  if (!value || typeof value !== 'object') return null
  const v = value as Record<string, unknown>
  if (typeof v.user_id !== 'string' || !v.user_id) return null
  return {
    user_id: v.user_id,
    last_book_id: typeof v.last_book_id === 'string' ? v.last_book_id : null,
    last_pct:
      typeof v.last_pct === 'number' && Number.isFinite(v.last_pct)
        ? clamp(v.last_pct, 0, 1)
        : 0,
    last_page:
      typeof v.last_page === 'number' && Number.isFinite(v.last_page)
        ? Math.max(0, Math.floor(v.last_page))
        : 0,
    last_chapter:
      typeof v.last_chapter === 'number' && Number.isFinite(v.last_chapter)
        ? Math.max(0, Math.floor(v.last_chapter))
        : 0,
    bookmarks: Array.isArray(v.bookmarks)
      ? (v.bookmarks as unknown[]).filter((b): b is string => typeof b === 'string')
      : [],
    theme: isTheme(v.theme) ? v.theme : null,
    reader_settings: sanitizeReaderSettings(v.reader_settings),
    updated_at:
      typeof v.updated_at === 'string' ? v.updated_at : new Date(0).toISOString(),
  }
}

interface UserStateRow {
  user_id: string
  last_book_id: string | null
  last_pct: number | null
  last_page: number | null
  last_chapter: number | null
  bookmarks: string[] | null
  theme: string | null
  reader_settings: unknown
  updated_at: string | null
}

function mapRow(row: UserStateRow): UserState | null {
  return sanitizeState({
    user_id: row.user_id,
    last_book_id: row.last_book_id,
    last_pct: row.last_pct ?? 0,
    last_page: row.last_page ?? 0,
    last_chapter: row.last_chapter ?? 0,
    bookmarks: row.bookmarks ?? [],
    theme: row.theme,
    reader_settings: row.reader_settings ?? {},
    updated_at: row.updated_at ?? new Date(0).toISOString(),
  })
}

function toRow(state: UserState): Record<string, unknown> {
  return {
    user_id: state.user_id,
    last_book_id: state.last_book_id,
    last_pct: state.last_pct,
    last_page: state.last_page,
    last_chapter: state.last_chapter,
    bookmarks: state.bookmarks,
    theme: state.theme,
    reader_settings: state.reader_settings,
    updated_at: state.updated_at,
  }
}

// ------------------------------------------------------------ local mirror

export function readLocalUserState(): UserState | null {
  try {
    const raw = window.localStorage.getItem(STATE_KEY)
    if (!raw) return null
    return sanitizeState(JSON.parse(raw) as unknown)
  } catch {
    return null
  }
}

function writeLocalUserState(state: UserState): void {
  try {
    window.localStorage.setItem(STATE_KEY, JSON.stringify(state))
  } catch {
    // Storage full or unavailable — the cloud copy (when configured)
    // still holds it.
  }
}

function writeLocalList<T>(key: string, rows: T[]): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(rows))
  } catch {
    /* ignore — remote copy is untouched */
  }
}

function isNewer(a: string, b: string): boolean {
  const ta = new Date(a).getTime()
  const tb = new Date(b).getTime()
  if (Number.isFinite(ta) && Number.isFinite(tb)) return ta > tb
  return a > b
}

// ------------------------------------------------------------ cloud access

/** Pull the cloud resume row. Null when signed out, unconfigured, or the
 *  row/table is missing — never throws. */
export async function pullUserState(userId: string): Promise<UserState | null> {
  if (!canSync(userId)) return null
  try {
    const { data, error } = await supabase
      .from('user_state')
      .select(
        'user_id, last_book_id, last_pct, last_page, last_chapter, bookmarks, theme, reader_settings, updated_at',
      )
      .eq('user_id', userId)
      .maybeSingle()
    if (error || !data) return null
    return mapRow(data as unknown as UserStateRow)
  } catch {
    return null
  }
}

/** Push a resume row to the cloud (upsert). Updates the local mirror
 *  first, so local is always the source of truth. B12: on failure the
 *  row is queued for retry instead of being lost. Returns false when
 *  the cloud write failed; never throws. */
export async function pushUserState(userId: string, state: UserState): Promise<boolean> {
  const stamped: UserState = { ...state, user_id: userId, updated_at: new Date().toISOString() }
  writeLocalUserState(stamped)
  if (!canSync(userId)) return false
  try {
    const { error } = await supabase.from('user_state').upsert(toRow(stamped), { onConflict: 'user_id' })
    if (error) {
      enqueuePendingOp('user-state', userId, { state: stamped }, `user-state:${userId}`)
      return false
    }
    return true
  } catch {
    enqueuePendingOp('user-state', userId, { state: stamped }, `user-state:${userId}`)
    return false
  }
}

// ------------------------------------------------------------ pending queue
// B12 — flush the localStorage pending list (see src/lib/store.ts).
// Runs on login (syncAllOnLogin below) and on the `online` event.
// Entries are removed only after a successful write; failed ones stay
// queued and are dropped after MAX_PENDING_ATTEMPTS flushes.

let flushInFlight = false
let onlineListenerRegistered = false

function registerOnlineFlush(): void {
  if (onlineListenerRegistered || typeof window === 'undefined') return
  onlineListenerRegistered = true
  window.addEventListener('online', () => {
    if (currentUserId) void flushPendingOps(currentUserId)
  })
}

async function executePendingOp(op: PendingOp): Promise<boolean> {
  const p = (op.payload ?? {}) as Record<string, unknown>
  const userId = op.userId
  if (!userId) return false
  switch (op.kind) {
    case 'progress': {
      const b = p as { bookId: string; pct: number; page: number; chapter: number }
      return pushProgressToServer(userId, b.bookId, {
        pct: Number(b.pct) || 0,
        page: Number(b.page) || 0,
        chapter: Number(b.chapter) || 0,
      })
    }
    case 'bookmark': {
      const b = p as { bookId: string; bookmarked: boolean }
      return syncBookmarkToServer(userId, b.bookId, b.bookmarked === true)
    }
    case 'user-state': {
      const state = sanitizeState(p.state)
      if (!state) return false
      try {
        const { error } = await supabase
          .from('user_state')
          .upsert(toRow(state), { onConflict: 'user_id' })
        return !error
      } catch {
        return false
      }
    }
    case 'highlight':
      return pushHighlight(p.highlight as Highlight)
    case 'highlight-delete':
      return pushHighlightDelete(String(p.id ?? ''))
    case 'note':
      return pushNote(p.note as Note)
    case 'note-update':
      return pushNoteUpdate(String(p.id ?? ''), String(p.text ?? ''))
    case 'note-delete':
      return pushNoteDelete(String(p.id ?? ''))
    case 'shelf':
      return pushShelf(p.shelf as Shelf)
    case 'shelf-rename':
      return pushShelfRename(userId, String(p.id ?? ''), String(p.name ?? ''))
    case 'shelf-delete':
      return pushShelfDelete(String(p.id ?? ''))
    case 'shelf-book-add':
      return pushShelfBookAdd(String(p.shelfId ?? ''), String(p.bookId ?? ''))
    case 'shelf-book-remove':
      return pushShelfBookRemove(String(p.shelfId ?? ''), String(p.bookId ?? ''))
    case 'wishlist-upsert':
      return pushWishlistUpsert(
        userId,
        String(p.bookId ?? ''),
        typeof p.targetPrice === 'number' ? p.targetPrice : null,
      )
    case 'wishlist-delete':
      return pushWishlistDelete(userId, String(p.bookId ?? ''))
    case 'focus':
      return pushFocusSession(p.session as FocusSession)
    default:
      return false
  }
}

/** Retry every queued write for this user. Returns how many were
 *  flushed and how many are still queued. Never throws. */
export async function flushPendingOps(
  userId: string,
): Promise<{ flushed: number; remaining: number }> {
  if (!canSync(userId) || flushInFlight) {
    return { flushed: 0, remaining: readPendingOps().filter((o) => o.userId === userId).length }
  }
  flushInFlight = true
  let flushed = 0
  try {
    const ops = readPendingOps().filter((o) => o.userId === userId)
    for (const op of ops) {
      let ok = false
      try {
        ok = await executePendingOp(op)
      } catch {
        ok = false
      }
      if (ok) {
        removePendingOp(op.id)
        flushed += 1
      } else {
        // Still failing: keep it queued (dropped after too many tries).
        bumpPendingOpAttempts(op.id)
      }
    }
  } finally {
    flushInFlight = false
  }
  return {
    flushed,
    remaining: readPendingOps().filter((o) => o.userId === userId).length,
  }
}

// ------------------------------------------------------------ applying

/**
 * Apply a remote row to THIS device. Writes to localStorage only:
 * per-book progress (via store.setProgress), the bookmark list, the
 * theme key and the reader-settings keys TextReader reads on mount.
 * The caller applies `theme` to live AppContext state itself (see the
 * patch spec) — this module never touches React state.
 * Returns the theme + reader settings for the caller to apply.
 */
export function applyRemoteState(state: UserState): {
  theme: ThemeId | null
  readerSettings: ReaderSettings
} {
  try {
    if (state.last_book_id) {
      setProgress(state.last_book_id, {
        pct: state.last_pct,
        page: state.last_page,
        chapter: state.last_chapter,
      })
    }
  } catch {
    /* local progress write must never break a sync */
  }
  try {
    window.localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(state.bookmarks))
  } catch {
    /* ignore */
  }
  if (state.theme) {
    try {
      window.localStorage.setItem(THEME_KEY, state.theme)
    } catch {
      /* ignore */
    }
  }
  const rs = state.reader_settings
  try {
    if (rs.fontSize !== undefined) {
      window.localStorage.setItem(FONT_SIZE_KEY, String(rs.fontSize))
    }
    if (rs.lineSpacing !== undefined) {
      window.localStorage.setItem(LINE_SPACING_KEY, String(rs.lineSpacing))
    }
    if (rs.mode !== undefined) {
      window.localStorage.setItem(READER_MODE_KEY, rs.mode)
    }
  } catch {
    /* ignore */
  }
  writeLocalUserState(state)
  return { theme: state.theme, readerSettings: rs }
}

// ------------------------------------------------------------ login sync

/**
 * Full login sync — call once after sign-in (see the patch spec for the
 * exact insertion point). Latest write wins by `updated_at`:
 * - cloud row newer than the local mirror → apply it to this device;
 * - local mirror newer / no cloud row yet → push the local mirror up;
 * - then merge per-book `reading_progress` rows into the local store
 *   (newer remote position wins per book) and refresh the local
 *   highlight/note copies from the cloud (listAllHighlights /
 *   listAllNotes already merge local + remote).
 * Never throws; any failure degrades to local-only reading.
 */
export async function syncAllOnLogin(userId: string): Promise<SyncResult> {
  currentUserId = userId
  const local = readLocalUserState()
  const base: SyncResult = {
    appliedRemote: false,
    theme: null,
    readerSettings: {},
    lastSyncedAt: local?.updated_at ?? null,
    signedIn: canSync(userId),
  }
  if (!canSync(userId)) return base

  // 0. B12: flush any writes that failed while offline (progress,
  //    bookmarks, highlights, notes, shelves, wishlist, focus) before
  //    pulling, so the cloud sees this device's latest work first.
  //    Also registers the `online` retry for future drops.
  registerOnlineFlush()
  try {
    await flushPendingOps(userId)
  } catch {
    /* queued writes stay queued */
  }

  // 1. Resume row: latest write wins.
  let remote: UserState | null = null
  try {
    remote = await pullUserState(userId)
  } catch {
    remote = null
  }
  if (remote && (!local || isNewer(remote.updated_at, local.updated_at))) {
    const applied = applyRemoteState(remote)
    base.appliedRemote = true
    base.theme = applied.theme
    base.readerSettings = applied.readerSettings
    base.lastSyncedAt = remote.updated_at
  } else if (local && (!remote || isNewer(local.updated_at, remote.updated_at))) {
    // No cloud row yet, or the local mirror is newer (read on this
    // device while signed out / offline): upload ours. Previously this
    // only pushed when there was no cloud row at all, so a newer local
    // resume was silently dropped whenever a stale cloud row existed.
    try {
      await pushUserState(userId, local)
    } catch {
      /* local mirror already holds it */
    }
  }

  // 2. Per-book progress: newest wins per book, in BOTH directions.
  //    B9: local progress that is newer than the remote row is now
  //    pushed up (previously only remote-newer rows were applied, so
  //    reading done on this device never reached another device).
  //    `reading_progress.book_id` is a books UUID while local keys are
  //    slugs, so both sides are resolved through the books table.
  try {
    const { data, error } = await supabase
      .from('reading_progress')
      .select('book_id, pct, page, chapter, updated_at')
      .eq('user_id', userId)
    if (!error && data) {
      const rows = data as unknown as {
        book_id: string
        pct: number
        page: number
        chapter: number
        updated_at: string
      }[]
      const localAll = getAllProgress()
      let slugById = new Map<string, string>()
      const remoteIds = [...new Set(rows.map((r) => r.book_id))]
      if (remoteIds.length > 0) {
        const { data: booksData } = await supabase
          .from('books')
          .select('id, slug')
          // Trash (soft delete): progress on a trashed book does not
          // sync back as a live book (unmapped rows are skipped below).
          .is('deleted_at', null)
          .in('id', remoteIds)
        slugById = new Map(
          ((booksData ?? []) as Array<{ id: string; slug: string }>).map((b) => [b.id, b.slug]),
        )
      }
      const remoteBySlug = new Map<string, (typeof rows)[number]>()
      for (const row of rows) {
        const slug = slugById.get(row.book_id)
        if (slug) remoteBySlug.set(slug, row)
      }
      for (const row of rows) {
        const slug = slugById.get(row.book_id)
        if (!slug) continue
        const mine = localAll[slug]
        const remoteTs = new Date(row.updated_at).getTime()
        const localTs = mine?.ts ?? 0
        if (!mine || (Number.isFinite(remoteTs) && remoteTs > localTs)) {
          setProgress(slug, {
            pct: clamp(Number(row.pct) || 0, 0, 1),
            page: Math.max(0, Number(row.page) || 0),
            chapter: Math.max(0, Number(row.chapter) || 0),
          })
        }
      }
      for (const [slug, mine] of Object.entries(localAll)) {
        const remoteRow = remoteBySlug.get(slug)
        const localTs = mine?.ts ?? 0
        const remoteTs = remoteRow ? new Date(remoteRow.updated_at).getTime() : 0
        if (!remoteRow || (Number.isFinite(localTs) && localTs > remoteTs)) {
          await pushProgressToServer(userId, slug, {
            pct: clamp(Number(mine.pct) || 0, 0, 1),
            page: Math.max(0, Number(mine.page) || 0),
            chapter: Math.max(0, Number(mine.chapter) || 0),
          })
        }
      }
    }
  } catch {
    /* local progress is the source of truth */
  }

  // 2b. Bookmarks (B11): local bookmarks that never reached the server
  //     (toggled offline, or before the server mirror existed) are
  //     upserted now. Additive only — server rows are never deleted
  //     from here; un-bookmarking syncs through toggleBookmark.
  try {
    for (const slug of getBookmarks()) {
      await syncBookmarkToServer(userId, slug, true)
    }
  } catch {
    /* local bookmarks are untouched */
  }

  // 3. Highlights + notes: the list calls merge local + remote; write
  //    the merged lists back so the local copies get refreshed.
  try {
    const [hl, notes] = await Promise.all([
      listAllHighlights(userId),
      listAllNotes(userId),
    ])
    writeLocalList<Highlight>(HL_KEY, hl)
    writeLocalList<Note>(NOTES_KEY, notes)
  } catch {
    /* local highlights/notes are untouched */
  }

  return base
}

// ------------------------------------------------------------ live resume

function doPush(state: UserState): void {
  if (!currentUserId) return
  lastPushAt = Date.now()
  pendingPush = null
  if (pushTimer) {
    clearTimeout(pushTimer)
    pushTimer = null
  }
  void pushUserState(currentUserId, state)
}

/**
 * Record the book being read right now. Updates the local mirror
 * immediately (local-first) and pushes the resume row to the cloud,
 * throttled to at most one push per 5 s (same window as
 * useReadingProgress) with the latest position flushed when the window
 * opens. Call it from the reader's onProgress handler (see the patch
 * spec). Safe to call signed out — it just updates the local mirror.
 */
export function recordCurrentBook(
  bookId: string,
  pct: number,
  page: number,
  chapter: number,
): void {
  const prev = readLocalUserState()
  const state: UserState = {
    user_id: prev?.user_id ?? currentUserId ?? '',
    last_book_id: bookId,
    last_pct: clamp(pct, 0, 1),
    last_page: Math.max(0, Math.floor(page)),
    last_chapter: Math.max(0, Math.floor(chapter)),
    bookmarks: prev?.bookmarks ?? [],
    theme: prev?.theme ?? null,
    reader_settings: prev?.reader_settings ?? {},
    updated_at: new Date().toISOString(),
  }
  writeLocalUserState(state)
  if (!currentUserId) return
  const now = Date.now()
  if (now - lastPushAt >= PUSH_THROTTLE_MS) {
    doPush(state)
  } else {
    // Remember the latest position and flush it when the window opens.
    pendingPush = state
    if (!pushTimer) {
      pushTimer = setTimeout(() => {
        pushTimer = null
        if (pendingPush) doPush(pendingPush)
      }, PUSH_THROTTLE_MS - (now - lastPushAt))
    }
  }
}
