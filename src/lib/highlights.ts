// Highlights + Notes data layer (Features 1 + 2).
//
// Local-first, following the pattern in src/reader/useReadingProgress.ts:
// every write lands in localStorage immediately (so highlights work
// offline and for signed-out readers), then syncs to Supabase in the
// background when a user is signed in and Supabase is configured. Reads
// prefer Supabase and merge in any local-only rows (created offline and
// not yet synced). Supabase failures never break reading.
//
// Anchor model: a highlight points at one paragraph of the built-in
// sample text — (chapter, para, start, end) offsets into that
// paragraph's plain text. Paragraph indices are stable across font-size
// and pagination changes, so a highlight always re-renders on the same
// passage. See supabase/migrations/004_highlights_notes.sql.
//
// Security: only quoted text the user selected is stored. No book file
// data, no `file_path`, no signed URLs anywhere in this file.

import { supabase, isSupabaseConfigured } from './supabase'
import { enqueuePendingOp } from './store'

export type HighlightColor = 'yellow' | 'green' | 'pink' | 'blue'

export const HIGHLIGHT_COLORS: HighlightColor[] = ['yellow', 'green', 'pink', 'blue']

/** Translucent wash used for the <mark> behind highlighted text. */
export const HIGHLIGHT_BG: Record<HighlightColor, string> = {
  yellow: 'rgba(253, 224, 71, 0.55)',
  green: 'rgba(134, 239, 172, 0.55)',
  pink: 'rgba(249, 168, 212, 0.55)',
  blue: 'rgba(147, 197, 253, 0.55)',
}

/** Solid swatch colour for pickers and list chips. */
export const HIGHLIGHT_SWATCH: Record<HighlightColor, string> = {
  yellow: '#fde047',
  green: '#86efac',
  pink: '#f9a8d4',
  blue: '#93c5fd',
}

export interface Highlight {
  id: string
  user_id: string | null
  book_id: string
  chapter: number
  para: number
  start: number
  end: number
  text: string
  colour: HighlightColor
  created_at: string
}

export interface Note {
  id: string
  user_id: string | null
  book_id: string
  highlight_id: string | null
  text: string
  created_at: string
}

export interface NewHighlight {
  book_id: string
  chapter: number
  para: number
  start: number
  end: number
  text: string
  colour: HighlightColor
}

export interface NewNote {
  book_id: string
  highlight_id: string | null
  text: string
}

const HL_KEY = 'readora_hl_v1'
const NOTES_KEY = 'readora_notes_v1'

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

function isColour(value: unknown): value is HighlightColor {
  return (
    value === 'yellow' || value === 'green' || value === 'pink' || value === 'blue'
  )
}

interface HighlightRow {
  id: string
  user_id: string | null
  book_id: string
  chapter: number
  para: number
  start_offset: number
  end_offset: number
  text: string
  colour: string
  created_at: string
}

interface NoteRow {
  id: string
  user_id: string | null
  book_id: string
  highlight_id: string | null
  text: string
  created_at: string
}

function mapHighlightRow(row: HighlightRow): Highlight {
  return {
    id: row.id,
    user_id: row.user_id ?? null,
    book_id: row.book_id,
    chapter: row.chapter ?? 0,
    para: row.para ?? 0,
    start: row.start_offset ?? 0,
    end: row.end_offset ?? 0,
    text: row.text ?? '',
    colour: isColour(row.colour) ? row.colour : 'yellow',
    created_at: row.created_at ?? new Date().toISOString(),
  }
}

function mapNoteRow(row: NoteRow): Note {
  return {
    id: row.id,
    user_id: row.user_id ?? null,
    book_id: row.book_id,
    highlight_id: row.highlight_id ?? null,
    text: row.text ?? '',
    created_at: row.created_at ?? new Date().toISOString(),
  }
}

function toHighlightRow(h: Highlight): HighlightRow {
  return {
    id: h.id,
    user_id: h.user_id,
    book_id: h.book_id,
    chapter: h.chapter,
    para: h.para,
    start_offset: h.start,
    end_offset: h.end,
    text: h.text,
    colour: h.colour,
    created_at: h.created_at,
  }
}

function toNoteRow(n: Note): NoteRow {
  return {
    id: n.id,
    user_id: n.user_id,
    book_id: n.book_id,
    highlight_id: n.highlight_id,
    text: n.text,
    created_at: n.created_at,
  }
}

/** Merge Supabase rows with local-only rows (offline-created, not yet synced). */
function mergeById<T extends { id: string; created_at: string }>(
  remote: T[],
  local: T[],
): T[] {
  const seen = new Set(remote.map((r) => r.id))
  const merged = [...remote, ...local.filter((r) => !seen.has(r.id))]
  merged.sort((a, b) => (a.created_at < b.created_at ? -1 : 1))
  return merged
}

function canSync(userId: string | null): userId is string {
  return Boolean(userId) && isSupabaseConfigured()
}

// ------------------------------------------------------------ highlights

export async function listHighlights(
  bookId: string,
  userId: string | null,
): Promise<Highlight[]> {
  const local = readLocal<Highlight>(HL_KEY).filter((h) => h.book_id === bookId)
  if (!canSync(userId)) return local
  try {
    const { data, error } = await supabase
      .from('highlights')
      .select('id, user_id, book_id, chapter, para, start_offset, end_offset, text, colour, created_at')
      .eq('book_id', bookId)
      .order('created_at', { ascending: true })
    if (error || !data) return local
    return mergeById(
      (data as unknown as HighlightRow[]).map(mapHighlightRow),
      local,
    )
  } catch {
    return local
  }
}

export async function listAllHighlights(userId: string | null): Promise<Highlight[]> {
  const local = readLocal<Highlight>(HL_KEY)
  if (!canSync(userId)) return local
  try {
    const { data, error } = await supabase
      .from('highlights')
      .select('id, user_id, book_id, chapter, para, start_offset, end_offset, text, colour, created_at')
      .order('created_at', { ascending: false })
    if (error || !data) return local
    return mergeById(
      (data as unknown as HighlightRow[]).map(mapHighlightRow),
      local,
    )
  } catch {
    return local
  }
}

function queueHighlight(h: Highlight, userId: string | null): void {
  enqueuePendingOp('highlight', userId, { highlight: h }, `highlight:${h.id}`)
}

function queueHighlightDelete(id: string, userId: string | null): void {
  enqueuePendingOp('highlight-delete', userId, { id }, `highlight-delete:${id}`)
}

function queueNote(n: Note, userId: string | null): void {
  enqueuePendingOp('note', userId, { note: n }, `note:${n.id}`)
}

function queueNoteUpdate(id: string, text: string, userId: string | null): void {
  enqueuePendingOp('note-update', userId, { id, text }, `note-update:${id}`)
}

function queueNoteDelete(id: string, userId: string | null): void {
  enqueuePendingOp('note-delete', userId, { id }, `note-delete:${id}`)
}

/**
 * B12 — low-level cloud pushes. Each returns false (never throws) when
 * the row could not be written, so callers can queue it for retry and
 * the pending-queue flush in sync.ts can reuse them without
 * re-queueing. Local storage is untouched here — callers write it
 * first.
 */
export async function pushHighlight(h: Highlight): Promise<boolean> {
  if (!isSupabaseConfigured()) return false
  try {
    const { error } = await supabase
      .from('highlights')
      .upsert(toHighlightRow(h), { onConflict: 'id' })
    return !error
  } catch {
    return false
  }
}

export async function pushHighlightDelete(id: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false
  try {
    const { error } = await supabase.from('highlights').delete().eq('id', id)
    return !error
  } catch {
    return false
  }
}

export async function pushNote(n: Note): Promise<boolean> {
  if (!isSupabaseConfigured()) return false
  try {
    const { error } = await supabase.from('notes').upsert(toNoteRow(n), { onConflict: 'id' })
    return !error
  } catch {
    return false
  }
}

export async function pushNoteUpdate(id: string, text: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false
  try {
    const { error } = await supabase.from('notes').update({ text }).eq('id', id)
    return !error
  } catch {
    return false
  }
}

export async function pushNoteDelete(id: string): Promise<boolean> {
  if (!isSupabaseConfigured()) return false
  try {
    const { error } = await supabase.from('notes').delete().eq('id', id)
    return !error
  } catch {
    return false
  }
}

export async function createHighlight(
  input: NewHighlight,
  userId: string | null,
): Promise<Highlight> {
  const h: Highlight = {
    ...input,
    id: newId(),
    user_id: userId,
    created_at: new Date().toISOString(),
  }
  // Local first — always.
  writeLocal(HL_KEY, [...readLocal<Highlight>(HL_KEY), h])
  if (canSync(userId)) {
    // B12: a failed cloud write is queued for retry, not lost.
    if (!(await pushHighlight(h))) queueHighlight(h, userId)
  }
  return h
}

export async function deleteHighlight(id: string, userId: string | null): Promise<void> {
  writeLocal(
    HL_KEY,
    readLocal<Highlight>(HL_KEY).filter((h) => h.id !== id),
  )
  // A note attached to the highlight is removed with it (DB cascade; local too).
  writeLocal(
    NOTES_KEY,
    readLocal<Note>(NOTES_KEY).filter((n) => n.highlight_id !== id),
  )
  if (canSync(userId)) {
    if (!(await pushHighlightDelete(id))) queueHighlightDelete(id, userId)
  }
}

// ----------------------------------------------------------------- notes

export async function listNotes(
  bookId: string,
  userId: string | null,
): Promise<Note[]> {
  const local = readLocal<Note>(NOTES_KEY).filter((n) => n.book_id === bookId)
  if (!canSync(userId)) return local
  try {
    const { data, error } = await supabase
      .from('notes')
      .select('id, user_id, book_id, highlight_id, text, created_at')
      .eq('book_id', bookId)
      .order('created_at', { ascending: true })
    if (error || !data) return local
    return mergeById((data as unknown as NoteRow[]).map(mapNoteRow), local)
  } catch {
    return local
  }
}

export async function listAllNotes(userId: string | null): Promise<Note[]> {
  const local = readLocal<Note>(NOTES_KEY)
  if (!canSync(userId)) return local
  try {
    const { data, error } = await supabase
      .from('notes')
      .select('id, user_id, book_id, highlight_id, text, created_at')
      .order('created_at', { ascending: false })
    if (error || !data) return local
    return mergeById((data as unknown as NoteRow[]).map(mapNoteRow), local)
  } catch {
    return local
  }
}

export async function listNotesForHighlight(
  highlightId: string,
  userId: string | null,
): Promise<Note[]> {
  const local = readLocal<Note>(NOTES_KEY).filter((n) => n.highlight_id === highlightId)
  if (!canSync(userId)) return local
  try {
    const { data, error } = await supabase
      .from('notes')
      .select('id, user_id, book_id, highlight_id, text, created_at')
      .eq('highlight_id', highlightId)
      .order('created_at', { ascending: true })
    if (error || !data) return local
    return mergeById((data as unknown as NoteRow[]).map(mapNoteRow), local)
  } catch {
    return local
  }
}

export async function createNote(input: NewNote, userId: string | null): Promise<Note> {
  const n: Note = {
    ...input,
    id: newId(),
    user_id: userId,
    created_at: new Date().toISOString(),
  }
  writeLocal(NOTES_KEY, [...readLocal<Note>(NOTES_KEY), n])
  if (canSync(userId)) {
    // B12: a failed cloud write is queued for retry, not lost.
    if (!(await pushNote(n))) queueNote(n, userId)
  }
  return n
}

export async function updateNote(
  id: string,
  text: string,
  userId: string | null,
): Promise<void> {
  writeLocal(
    NOTES_KEY,
    readLocal<Note>(NOTES_KEY).map((n) => (n.id === id ? { ...n, text } : n)),
  )
  if (canSync(userId)) {
    if (!(await pushNoteUpdate(id, text))) queueNoteUpdate(id, text, userId)
  }
}

export async function deleteNote(id: string, userId: string | null): Promise<void> {
  writeLocal(
    NOTES_KEY,
    readLocal<Note>(NOTES_KEY).filter((n) => n.id !== id),
  )
  if (canSync(userId)) {
    if (!(await pushNoteDelete(id))) queueNoteDelete(id, userId)
  }
}
