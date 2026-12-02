// Book summaries data layer (batch 4 — Book Summaries).
//
// - Supabase configured: the summary comes from the `summaries` table
//   (see /tmp/batch4/summaries.sql, merged by the coordinator into the
//   batch-4 migration). One summary per book, enforced by the UNIQUE
//   (book_id) constraint in the database and by upserting on that
//   conflict in saveSummary. RLS: public read; only admins or the
//   book's author may write.
// - Supabase NOT configured (demo / offline mode): the local seed copy
//   in src/data/summaries.ts is the read-only fallback. Writes in demo
//   mode return an error — the UI hides the edit form then.
//
// The app identifies books by slug (Book.id is the slug); the
// `summaries` table references books by uuid, so the slug is resolved
// to the uuid with one cheap lookup (reusing resolveBookUuid from
// src/lib/reviews.ts) before any read or write.

import { SUMMARIES } from '../data/summaries'
import type { LocalSummary } from '../data/summaries'
import { isSupabaseConfigured, supabase } from './supabase'
import { resolveBookUuid } from './reviews'

export type BookSummary = LocalSummary

interface SummaryRow {
  id: string
  book_id: string
  summary_bn: string
  summary_en: string
  created_at: string
  updated_at: string
}

const SUMMARY_COLUMNS = 'id, book_id, summary_bn, summary_en, created_at, updated_at'

function mapRow(row: SummaryRow): BookSummary {
  return { bn: row.summary_bn ?? '', en: row.summary_en ?? '' }
}

/**
 * Spoiler-free summary for a book, by slug. Falls back to the offline
 * seed copy when Supabase is not configured; returns null when the
 * database has no summary for the book (no silent fallback, which
 * would hide DB state) or on a DB error.
 */
export async function fetchSummary(bookSlug: string): Promise<BookSummary | null> {
  if (!bookSlug) return null
  if (!isSupabaseConfigured()) {
    return SUMMARIES[bookSlug] ?? null
  }
  const bookUuid = await resolveBookUuid(bookSlug)
  if (!bookUuid) return null
  const { data, error } = await supabase
    .from('summaries')
    .select(SUMMARY_COLUMNS)
    .eq('book_id', bookUuid)
    .maybeSingle()
  if (error || !data) {
    if (error) console.error('summaries: failed to load summary', bookSlug, error.message)
    return null
  }
  return mapRow(data as unknown as SummaryRow)
}

export type SaveSummaryError =
  | 'not-configured'
  | 'not-signed-in'
  | 'empty'
  | 'save-failed'

/**
 * Create or replace the summary for a book. The upsert targets the
 * UNIQUE (book_id) constraint, so a second save edits the existing
 * summary instead of creating a duplicate. RLS restricts writes to
 * admins and the book's author — a rejected write surfaces as
 * 'save-failed'. Returns the saved summary, or null + an error code
 * on failure.
 */
export async function saveSummary(
  bookSlug: string,
  bn: string,
  en: string,
): Promise<{ summary: BookSummary | null; error: SaveSummaryError | null }> {
  const cleanBn = bn.trim()
  const cleanEn = en.trim()
  if (!cleanBn || !cleanEn) {
    return { summary: null, error: 'empty' }
  }
  if (!isSupabaseConfigured()) {
    return { summary: null, error: 'not-configured' }
  }
  const bookUuid = await resolveBookUuid(bookSlug)
  if (!bookUuid) {
    return { summary: null, error: 'save-failed' }
  }
  const { data: userData } = await supabase.auth.getUser()
  if (!userData.user) {
    return { summary: null, error: 'not-signed-in' }
  }
  const { data, error } = await supabase
    .from('summaries')
    .upsert(
      {
        book_id: bookUuid,
        summary_bn: cleanBn,
        summary_en: cleanEn,
      },
      { onConflict: 'book_id' },
    )
    .select(SUMMARY_COLUMNS)
    .single()
  if (error || !data) {
    console.error('summaries: failed to save summary', error?.message)
    return { summary: null, error: 'save-failed' }
  }
  return { summary: mapRow(data as unknown as SummaryRow), error: null }
}
