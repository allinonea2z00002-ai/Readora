// Dual-language parallel text (batch 4) — data layer.
//
// - Supabase configured: parallel text comes from the `parallel_texts`
//   table (see /tmp/batch4/parallel_texts.sql, merged by the coordinator).
//   One row per book + chapter; `segments` is a jsonb array of
//   {bn, en} line pairs. Books are addressed by slug in the app
//   (Book.id is the slug); the table references books by uuid, so the
//   slug is resolved with one cheap lookup first — the same pattern as
//   src/lib/reviews.ts (resolveBookUuid).
// - Supabase NOT configured (demo / offline mode): the typed fallback in
//   src/data/parallel.ts is used. When Supabase IS configured and a
//   query fails, these functions return null / false (no silent fallback
//   to local data, which would hide DB state) — the same rule as
//   src/lib/catalog.ts.
//
// `chapter` is 0-based everywhere here, matching TextReader's chapter
// index. Only নদীর ডাক (slug "nodir-dak") has parallel text, chapter 0
// only; every other book/chapter returns null.

import { getLocalParallel, hasLocalParallel } from '../data/parallel'
import type { ParallelSegment } from '../data/parallel'
import { resolveBookUuid } from './reviews'
import { isSupabaseConfigured, supabase } from './supabase'

export type { ParallelSegment }

interface ParallelRow {
  segments: unknown
}

function asSegments(value: unknown): ParallelSegment[] | null {
  if (!Array.isArray(value)) return null
  const out: ParallelSegment[] = []
  for (const item of value) {
    if (
      item !== null &&
      typeof item === 'object' &&
      typeof (item as { bn?: unknown }).bn === 'string' &&
      typeof (item as { en?: unknown }).en === 'string'
    ) {
      out.push({
        bn: (item as { bn: string }).bn,
        en: (item as { en: string }).en,
      })
    }
  }
  return out.length ? out : null
}

/**
 * Parallel segments for one book + chapter, or null when the book has no
 * parallel text for that chapter.
 */
export async function fetchParallel(
  bookSlug: string,
  chapter: number,
): Promise<ParallelSegment[] | null> {
  if (!bookSlug || chapter < 0) return null
  if (!isSupabaseConfigured()) return getLocalParallel(bookSlug, chapter)
  const bookUuid = await resolveBookUuid(bookSlug)
  if (!bookUuid) return null
  const { data, error } = await supabase
    .from('parallel_texts')
    .select('segments')
    .eq('book_id', bookUuid)
    .eq('chapter', chapter)
    .maybeSingle()
  if (error || !data) {
    if (error) {
      console.error('parallel: failed to load parallel text', bookSlug, chapter, error.message)
    }
    return null
  }
  return asSegments((data as unknown as ParallelRow).segments)
}

/**
 * True when any parallel text exists for the book (any chapter).
 * Used to decide whether to offer the dual-language view at all; the
 * per-chapter check is fetchParallel().
 */
export async function hasParallel(bookSlug: string): Promise<boolean> {
  if (!bookSlug) return false
  if (!isSupabaseConfigured()) return hasLocalParallel(bookSlug)
  const bookUuid = await resolveBookUuid(bookSlug)
  if (!bookUuid) return false
  const { data, error } = await supabase
    .from('parallel_texts')
    .select('chapter')
    .eq('book_id', bookUuid)
    .limit(1)
  if (error) {
    console.error('parallel: failed to check parallel text', bookSlug, error.message)
    return false
  }
  return ((data ?? []) as unknown[]).length > 0
}
