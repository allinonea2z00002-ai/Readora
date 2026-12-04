// Series tracking — series pages, follow a series, notify on a new
// volume.
//
// Data comes from Supabase (migration 011_series.sql: `series`,
// `series_follows`, `books.series_id` / `books.volume_no`). When
// Supabase is not configured the list is empty — no series are invented
// client-side. The offline fallback list in src/data/books.ts carries
// no series information, so there is nothing honest to fall back to.
//
// Security: `books.file_path` is NEVER selected here (same rule as
// src/lib/catalog.ts). Notifications are written only through the
// SECURITY DEFINER `notify_series_new_volume` RPC — the
// `notifications` table (008) has no client insert policy.

import type { Book } from '../data/books'
import { getAllProgress } from './store'
import { isSupabaseConfigured, supabase } from './supabase'

export interface Series {
  id: string
  slug: string
  titleBn: string
  titleEn: string | null
  descBn: string | null
  descEn: string | null
  author: string | null
  coverC1: string | null
  coverC2: string | null
}

/** A book that belongs to a series, with its volume number. */
export interface SeriesBook extends Book {
  volumeNo: number | null
  seriesId: string | null
}

export type SeriesReadState = 'read' | 'reading' | 'unread'

const SERIES_COLUMNS =
  'id, slug, title_bn, title_en, desc_bn, desc_en, author, cover_c1, cover_c2'

// Same columns as catalog.ts BOOK_COLUMNS (file_path deliberately
// absent), plus the series membership columns this feature needs.
const SERIES_BOOK_COLUMNS =
  'slug, title, author, lang, format, tier, pages, rating, rating_count, year, featured, trend, cover_c1, cover_c2, cover_pat, cover_orn, desc_bn, desc_en, price_bdt, cover_url, status, series_id, volume_no, categories!books_category_id_fkey(name_bn, name_en)'

const FOLLOWS_KEY = 'readora_series_follows_v1'

interface SeriesRow {
  id: string
  slug: string
  title_bn: string | null
  title_en: string | null
  desc_bn: string | null
  desc_en: string | null
  author: string | null
  cover_c1: string | null
  cover_c2: string | null
}

interface SeriesBookRow {
  slug: string
  title: string
  author: string
  lang: string
  format: string
  tier: string
  pages: number | null
  rating: number | null
  rating_count: number | null
  year: number | null
  featured: boolean | null
  trend: number | null
  cover_c1: string | null
  cover_c2: string | null
  cover_pat: number | null
  cover_orn: string | null
  desc_bn: string | null
  desc_en: string | null
  price_bdt: number | null
  cover_url: string | null
  status: string | null
  series_id: string | null
  volume_no: number | null
  categories: { name_bn: string; name_en: string } | { name_bn: string; name_en: string }[] | null
}

function mapSeriesRow(row: SeriesRow): Series {
  return {
    id: row.id,
    slug: row.slug,
    titleBn: row.title_bn ?? '',
    titleEn: row.title_en,
    descBn: row.desc_bn,
    descEn: row.desc_en,
    author: row.author,
    coverC1: row.cover_c1,
    coverC2: row.cover_c2,
  }
}

function mapSeriesBookRow(row: SeriesBookRow): SeriesBook {
  const cat = Array.isArray(row.categories)
    ? (row.categories[0] ?? null)
    : row.categories
  return {
    id: row.slug,
    title: row.title ?? '',
    author: row.author ?? '',
    cat: cat?.name_bn ?? '',
    catEn: cat?.name_en ?? '',
    lang: row.lang === 'en' ? 'en' : 'bn',
    format: row.format === 'EPUB' ? 'EPUB' : 'PDF',
    tier: row.tier === 'premium' ? 'premium' : 'free',
    pages: row.pages ?? 0,
    rating: Number(row.rating ?? 0) || 0,
    rc: row.rating_count ?? 0,
    year: row.year ?? 0,
    featured: row.featured ?? false,
    trend: row.trend ?? 0,
    c1: row.cover_c1 ?? '#0e5f4a',
    c2: row.cover_c2 ?? '#123f6e',
    pat: row.cover_pat ?? 0,
    orn: row.cover_orn ?? '✦',
    descBn: row.desc_bn ?? '',
    descEn: row.desc_en ?? '',
    priceBdt: row.price_bdt ?? undefined,
    coverUrl: row.cover_url ?? undefined,
    volumeNo: row.volume_no,
    seriesId: row.series_id,
  }
}

/** Local title for the current language (Bengali preferred, English fallback). */
export function seriesTitle(series: Series, lang: 'bn' | 'en'): string {
  if (lang === 'en') return series.titleEn || series.titleBn
  return series.titleBn || series.titleEn || ''
}

/** Local description for the current language. */
export function seriesDesc(series: Series, lang: 'bn' | 'en'): string | null {
  if (lang === 'en') return series.descEn || series.descBn
  return series.descBn || series.descEn
}

/** All series, ordered by Bengali title. Empty list when Supabase is
 *  not configured or the query fails — never invented client-side. */
export async function fetchSeriesList(): Promise<Series[]> {
  if (!isSupabaseConfigured()) return []
  const { data, error } = await supabase
    .from('series')
    .select(SERIES_COLUMNS)
    .order('title_bn')
  if (error) {
    console.error('series: failed to load series list', error.message)
    return []
  }
  return ((data ?? []) as unknown as SeriesRow[]).map(mapSeriesRow)
}

/** One series by slug, or null when it does not exist. */
export async function fetchSeriesBySlug(slug: string): Promise<Series | null> {
  if (!slug || !isSupabaseConfigured()) return null
  const { data, error } = await supabase
    .from('series')
    .select(SERIES_COLUMNS)
    .eq('slug', slug)
    .maybeSingle()
  if (error || !data) {
    if (error) console.error('series: failed to load series', slug, error.message)
    return null
  }
  return mapSeriesRow(data as unknown as SeriesRow)
}

/** One series by id, or null when it does not exist. Used by the
 *  BookDetailsPage series link (the book row carries `series_id`). */
export async function fetchSeriesById(id: string): Promise<Series | null> {
  if (!id || !isSupabaseConfigured()) return null
  const { data, error } = await supabase
    .from('series')
    .select(SERIES_COLUMNS)
    .eq('id', id)
    .maybeSingle()
  if (error || !data) {
    if (error) console.error('series: failed to load series', id, error.message)
    return null
  }
  return mapSeriesRow(data as unknown as SeriesRow)
}

/** The series' books in volume order (un-numbered volumes last, then
 *  by title). Pending / rejected author uploads stay hidden, same as
 *  the storefront filter in catalog.ts. */
export async function fetchSeriesBooks(seriesId: string): Promise<SeriesBook[]> {
  if (!seriesId || !isSupabaseConfigured()) return []
  const { data, error } = await supabase
    .from('books')
    .select(SERIES_BOOK_COLUMNS)
    .eq('series_id', seriesId)
    .eq('status', 'approved')
    // Trash (soft delete): trashed volumes never appear in the series.
    .is('deleted_at', null)
    .order('volume_no', { ascending: true, nullsFirst: false })
    .order('title')
  if (error) {
    console.error('series: failed to load series books', seriesId, error.message)
    return []
  }
  return ((data ?? []) as unknown as SeriesBookRow[]).map(mapSeriesBookRow)
}

/** A series with its books, in one call. Returns null when the series
 *  does not exist. */
export async function fetchSeriesDetail(
  slug: string,
): Promise<{ series: Series; books: SeriesBook[] } | null> {
  const series = await fetchSeriesBySlug(slug)
  if (!series) return null
  const books = await fetchSeriesBooks(series.id)
  return { series, books }
}

/** Public follower count for a series (SECURITY DEFINER RPC — the
 *  follow rows themselves are owner-only under RLS). */
export async function fetchSeriesFollowCount(seriesId: string): Promise<number> {
  if (!seriesId || !isSupabaseConfigured()) return 0
  const { data, error } = await supabase.rpc('series_follow_count', {
    p_series_id: seriesId,
  })
  if (error || typeof data !== 'number') {
    if (error) console.error('series: failed to load follow count', error.message)
    return 0
  }
  return data
}

// ------------------------------------------------------------ local mirror
// Offline mirror of the user's follows: an array of series ids. The
// server is the source of truth when signed in; the mirror only lets
// the UI show the follow state while offline.

function readFollowMirror(): string[] {
  try {
    const raw = localStorage.getItem(FOLLOWS_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === 'string')
      : []
  } catch {
    return []
  }
}

function writeFollowMirror(ids: string[]): void {
  try {
    localStorage.setItem(FOLLOWS_KEY, JSON.stringify(ids))
  } catch {
    // storage full or unavailable — ignore silently
  }
}

export function getFollowedSeriesIds(): string[] {
  return readFollowMirror()
}

function mirrorAdd(seriesId: string): void {
  const ids = readFollowMirror()
  if (!ids.includes(seriesId)) {
    ids.push(seriesId)
    writeFollowMirror(ids)
  }
}

function mirrorRemove(seriesId: string): void {
  writeFollowMirror(readFollowMirror().filter((id) => id !== seriesId))
}

// ------------------------------------------------------------------ follow
/** Is this user following this series? Checks Supabase when signed
 *  in; falls back to the local mirror when offline / signed out. */
export async function isFollowingSeries(
  userId: string | null,
  seriesId: string,
): Promise<boolean> {
  if (!seriesId) return false
  if (userId && isSupabaseConfigured()) {
    const { data, error } = await supabase
      .from('series_follows')
      .select('series_id')
      .eq('user_id', userId)
      .eq('series_id', seriesId)
      .maybeSingle()
    if (!error && data) return true
    if (error) console.error('series: failed to check follow', error.message)
  }
  return readFollowMirror().includes(seriesId)
}

/** Follow a series. Returns false when the server write failed (the
 *  mirror is still updated so the UI stays consistent offline). */
export async function followSeries(
  userId: string | null,
  seriesId: string,
): Promise<boolean> {
  if (!seriesId) return false
  mirrorAdd(seriesId)
  if (!userId || !isSupabaseConfigured()) return true
  const { error } = await supabase
    .from('series_follows')
    .insert({ user_id: userId, series_id: seriesId })
  if (error) {
    console.error('series: failed to follow series', error.message)
    return false
  }
  return true
}

/** Unfollow a series. Returns false when the server delete failed. */
export async function unfollowSeries(
  userId: string | null,
  seriesId: string,
): Promise<boolean> {
  if (!seriesId) return false
  mirrorRemove(seriesId)
  if (!userId || !isSupabaseConfigured()) return true
  const { error } = await supabase
    .from('series_follows')
    .delete()
    .eq('user_id', userId)
    .eq('series_id', seriesId)
  if (error) {
    console.error('series: failed to unfollow series', error.message)
    return false
  }
  return true
}

// ------------------------------------------------------------- notify fans
/** Notify every follower of a series that a new volume is out. The
 *  insert happens server-side through the SECURITY DEFINER
 *  `notify_series_new_volume` RPC (clients cannot write other users'
 *  notification rows). `bookSlug` is the new book's slug — it lands in
 *  the notification's `book_id` column; pass null when only the title
 *  is known. Returns the number of followers notified, or 0 when
 *  Supabase is not configured / the call failed. Call this from the
 *  admin flow right after a new volume is added (see the patch spec). */
export async function notifySeriesFollowers(
  seriesId: string,
  bookTitle: string,
  bookSlug?: string | null,
): Promise<number> {
  if (!seriesId || !bookTitle || !isSupabaseConfigured()) return 0
  const { data, error } = await supabase.rpc('notify_series_new_volume', {
    p_series_id: seriesId,
    p_book_title: bookTitle,
    p_book_id: bookSlug ?? null,
  })
  if (error) {
    console.error('series: failed to notify followers', error.message)
    return 0
  }
  return typeof data === 'number' ? data : 0
}

// ------------------------------------------------------------- read state
/** Read state for a set of books, from local reading progress
 *  (src/lib/store.ts): read at >= 95%, reading above 0%, else unread. */
export function getSeriesReadState(
  bookIds: string[],
): Record<string, SeriesReadState> {
  const progress = getAllProgress()
  const out: Record<string, SeriesReadState> = {}
  for (const id of bookIds) {
    const pct = progress[id]?.pct ?? 0
    out[id] = pct >= 0.95 ? 'read' : pct > 0 ? 'reading' : 'unread'
  }
  return out
}
