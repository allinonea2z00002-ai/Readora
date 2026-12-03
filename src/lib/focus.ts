// Focus timer data layer (Batch 3, Feature 2).
//
// Local-first, following the pattern in src/lib/highlights.ts: every
// session lands in localStorage immediately (so focus stats work offline
// and for signed-out readers), then syncs to Supabase in the background
// when a user is signed in and Supabase is configured. Reads prefer
// Supabase and merge in any local-only rows, deduped by id. Supabase
// failures never break reading.
//
// The local row and the Supabase row share the same client-generated id
// (upsert onConflict 'id'), so a session logged once never double-counts
// when the local tally and the remote rows are merged.
//
// Quiet mode: an in-app-only flag. While a focus session is running the
// timer sets it (see FocusTimer), and AppContext's toast() skips
// non-essential toasts while it is on. It does NOT silence the OS — a
// web app cannot silence OS-level notifications. See
// .integration/batch3-feature2-patch.md for the exact toast snippet and
// the honest note that must ship in the README.
//
// Security: only a book slug, a minute count and timestamps are stored.
// No book file data, no `file_path`, no signed URLs anywhere in this file.

import { supabase, isSupabaseConfigured } from './supabase'
import { enqueuePendingOp } from './store'

export interface FocusSession {
  id: string
  user_id: string | null
  book_id: string | null
  minutes: number
  completed: boolean
  started_at: string
  created_at: string
}

export interface NewFocusSession {
  bookId: string | null
  minutes: number
  completed: boolean
  startedAt?: string
}

const FOCUS_KEY = 'readora_focus_v1'

function newId(): string {
  try {
    return crypto.randomUUID()
  } catch {
    return `local-${Date.now()}-${Math.floor(Math.random() * 1e9)}`
  }
}

function readLocal(): FocusSession[] {
  try {
    const raw = window.localStorage.getItem(FOCUS_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as FocusSession[]) : []
  } catch {
    return []
  }
}

function writeLocal(rows: FocusSession[]): void {
  try {
    window.localStorage.setItem(FOCUS_KEY, JSON.stringify(rows))
  } catch {
    // Storage full or unavailable — Supabase (when configured) still holds it.
  }
}

function canSync(userId: string | null): userId is string {
  return Boolean(userId) && isSupabaseConfigured()
}

/** Merge remote rows with local-only rows (offline-created, not yet synced). */
function mergeById(remote: FocusSession[], local: FocusSession[]): FocusSession[] {
  const seen = new Set(remote.map((r) => r.id))
  const merged = [...remote, ...local.filter((r) => !seen.has(r.id))]
  merged.sort((a, b) => (a.started_at < b.started_at ? -1 : 1))
  return merged
}

interface FocusRow {
  id: string
  user_id: string | null
  book_id: string | null
  minutes: number
  completed: boolean
  started_at: string
  created_at: string
}

function mapFocusRow(row: FocusRow): FocusSession {
  return {
    id: row.id,
    user_id: row.user_id ?? null,
    book_id: row.book_id ?? null,
    minutes: row.minutes ?? 0,
    completed: row.completed ?? true,
    started_at: row.started_at ?? new Date().toISOString(),
    created_at: row.created_at ?? row.started_at ?? new Date().toISOString(),
  }
}

function toFocusRow(s: FocusSession): FocusRow {
  return {
    id: s.id,
    user_id: s.user_id,
    book_id: s.book_id,
    minutes: s.minutes,
    completed: s.completed,
    started_at: s.started_at,
    created_at: s.created_at,
  }
}

async function listRemoteSessions(userId: string): Promise<FocusSession[]> {
  try {
    const { data, error } = await supabase
      .from('focus_sessions')
      .select('id, user_id, book_id, minutes, completed, started_at, created_at')
      .eq('user_id', userId)
      .order('started_at', { ascending: true })
    if (error || !data) return []
    return (data as unknown as FocusRow[]).map(mapFocusRow)
  } catch {
    return []
  }
}

/** All sessions for this user (local + remote, deduped by id). */
export async function listFocusSessions(
  userId: string | null,
): Promise<FocusSession[]> {
  const local = readLocal()
  if (!canSync(userId)) return local
  const remote = await listRemoteSessions(userId)
  return mergeById(remote, local)
}

/**
 * B12 — low-level cloud push. Returns false (never throws) when the row
 * could not be written, so callers can queue it for retry and the
 * pending-queue flush in sync.ts can reuse it without re-queueing.
 * Local storage is untouched here — callers write it first.
 */
export async function pushFocusSession(s: FocusSession): Promise<boolean> {
  if (!isSupabaseConfigured()) return false
  try {
    const { error } = await supabase
      .from('focus_sessions')
      .upsert(toFocusRow(s), { onConflict: 'id' })
    return !error
  } catch {
    return false
  }
}

/**
 * Log one focus session. Always writes the local tally first; then, when
 * the user is signed in and Supabase is configured, upserts the same row
 * (same id) to `focus_sessions`. B12: a failed cloud write is queued
 * for retry, not lost.
 */
export async function logFocusSession(
  userId: string | null,
  input: NewFocusSession,
): Promise<FocusSession> {
  const now = new Date().toISOString()
  const s: FocusSession = {
    id: newId(),
    user_id: userId,
    book_id: input.bookId,
    minutes: Math.max(0, Math.floor(input.minutes)),
    completed: input.completed,
    started_at: input.startedAt ?? now,
    created_at: now,
  }
  // Local first — always.
  writeLocal([...readLocal(), s])
  if (canSync(userId)) {
    if (!(await pushFocusSession(s))) {
      enqueuePendingOp('focus', userId, { session: s }, `focus:${s.id}`)
    }
  }
  return s
}

/** Start of the current week (Monday 00:00 local time). */
export function startOfWeek(now: Date = new Date()): Date {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  // getDay(): Sunday = 0 … Saturday = 6. Monday is the week start.
  const day = d.getDay()
  const diff = (day + 6) % 7
  d.setDate(d.getDate() - diff)
  return d
}

/** Minutes of completed focus sessions since Monday 00:00 (local time). */
export async function getFocusMinutesThisWeek(
  userId: string | null,
): Promise<number> {
  const sessions = await listFocusSessions(userId)
  const weekStart = startOfWeek()
  return sessions
    .filter((s) => s.completed && new Date(s.started_at) >= weekStart)
    .reduce((sum, s) => sum + Math.max(0, s.minutes), 0)
}

/** Total minutes of completed focus sessions, all time. */
export async function getFocusTotalMinutes(
  userId: string | null,
): Promise<number> {
  const sessions = await listFocusSessions(userId)
  return sessions
    .filter((s) => s.completed)
    .reduce((sum, s) => sum + Math.max(0, s.minutes), 0)
}

// ------------------------------------------------------------ quiet mode
//
// In-app only: while a focus session is running, AppContext's toast()
// skips non-essential toasts while this flag is on. It cannot silence
// OS-level notifications — a web app has no such power.

let quiet = false
const quietListeners = new Set<() => void>()

export function setFocusQuiet(on: boolean): void {
  if (quiet === on) return
  quiet = on
  quietListeners.forEach((fn) => {
    try {
      fn()
    } catch {
      /* a listener must never break the timer */
    }
  })
}

export function isFocusQuiet(): boolean {
  return quiet
}

/** Subscribe to quiet-mode changes. Returns an unsubscribe function. */
export function subscribeFocusQuiet(fn: () => void): () => void {
  quietListeners.add(fn)
  return () => {
    quietListeners.delete(fn)
  }
}
