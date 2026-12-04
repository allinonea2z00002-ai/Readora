// Catalog data layer — the storefront reads the Supabase database, not the
// hardcoded list in src/data/books.ts.
//
// - Supabase configured: books / categories / plans come from the `books`,
//   `categories` and `plans` tables, so admin edits in the database show up
//   on the site.
// - Supabase NOT configured (demo / offline mode): the hardcoded lists in
//   src/data/books.ts are the fallback. That file is the offline fallback
//   only, never the source of truth when Supabase is configured. When
//   Supabase IS configured and a query fails, these functions return [] (no
//   silent fallback to hardcoded data, which would hide DB state).
//
// Security: the `books.file_path` column is NEVER selected here. The client
// must never receive a raw storage path for a book file — file URLs come
// only from the `book-file-url` Edge Function as short-lived signed URLs
// (see requestBookFileUrl below), after the server-side premium check.

import { BOOKS, CATEGORIES, PLANS } from '../data/books'
import type { Book, BookGenre, Plan } from '../data/books'
import { isSupabaseConfigured, supabase } from './supabase'

export type Category = { bn: string; en: string }

// NOTE: file_path is deliberately absent from this select list.
// Trash (soft delete): deleted_at is selected so the mapped Book
// carries it (Book.deletedAt) — NULL / absent = live, set = trashed.
// `id` (UUID) is selected only to join book_categories (020) — the
// slug stays the route key (Book.id) everywhere.
const BOOK_COLUMNS =
  'id, slug, title, author, lang, format, tier, pages, rating, rating_count, year, featured, trend, cover_c1, cover_c2, cover_pat, cover_orn, desc_bn, desc_en, price_bdt, cover_url, status, audio_url, publisher_id, is_children, series_id, volume_no, deleted_at, categories!books_category_id_fkey(name_bn, name_en)'

// Same list without deleted_at — used only as a pre-migration fallback
// (see isMissingDeletedAtColumn below): before migration 018 is run,
// PostgREST rejects any query mentioning the unknown column, so the
// retry must not select or filter on it either.
const BOOK_COLUMNS_LEGACY = BOOK_COLUMNS.replace(', deleted_at,', ',')

/** True when a Supabase error means the live DB predates migration 018
 *  (no deleted_at column yet) — PostgREST 42703 "column does not exist". */
function isMissingDeletedAtColumn(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false
  const msg = error.message ?? ''
  if (!/deleted_at/i.test(msg)) return false
  return error.code === '42703' || /column|does not exist|schema cache/i.test(msg)
}

interface CategoryEmbedded {
  name_bn: string
  name_en: string
}

interface BookRow {
  id: string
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
  audio_url: string | null
  publisher_id: string | null
  is_children: boolean | null
  series_id: string | null
  volume_no: number | null
  deleted_at: string | null
  categories: CategoryEmbedded | CategoryEmbedded[] | null
}

interface CategoryRow {
  slug: string
  name_bn: string
  name_en: string
}

interface PlanRow {
  slug: string
  name_bn: string | null
  name_en: string | null
  price_bdt: number | null
  features_bn: unknown
  features_en: unknown
}

function embeddedCategory(value: BookRow['categories']): CategoryEmbedded | null {
  if (!value) return null
  return Array.isArray(value) ? (value[0] ?? null) : value
}

function asTier(value: string): 'free' | 'premium' {
  return value === 'premium' ? 'premium' : 'free'
}

function asFormat(value: string): 'PDF' | 'EPUB' {
  return value === 'EPUB' ? 'EPUB' : 'PDF'
}

function asLang(value: string): 'bn' | 'en' {
  return value === 'en' ? 'en' : 'bn'
}

function mapBookRow(row: BookRow): Book {
  const cat = embeddedCategory(row.categories)
  return {
    id: row.slug,
    uuid: row.id,
    title: row.title ?? '',
    author: row.author ?? '',
    cat: cat?.name_bn ?? '',
    catEn: cat?.name_en ?? '',
    // Multi-genre (020): the primary category is the default genre
    // set — attachGenres() below overwrites it with the full join set
    // when the book has join rows (or the table exists at all).
    genres: cat ? [{ slug: '', bn: cat.name_bn ?? '', en: cat.name_en ?? '' }] : [],
    lang: asLang(row.lang),
    format: asFormat(row.format),
    tier: asTier(row.tier),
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
    // Per-book price (migration 006) and author cover image: surfaced so
    // the buy button (Feature 7) can price the book and the cover
    // rendering can prefer the uploaded image over the gradient.
    // A stored 0 means "no price set" — bookPriceBdt() in
    // src/lib/purchases.ts falls back to the tier constants then.
    priceBdt: row.price_bdt ?? undefined,
    coverUrl: row.cover_url ?? undefined,
    // Batch 2: audio — C13 exposes only a has-audio flag, never the raw
    // storage path. `audioUrl` is a sentinel string ('audio'), used
    // only as a truthy check by the home / details / children's pages;
    // the real file is fetched through requestBookAudioUrl(), which
    // signs it server-side. NOTE: the raw `audio_url` value still
    // transits inside the PostgREST response for this query — fully
    // removing it from the wire needs a server-side view/RPC, which is
    // outside this client fix. No code path ever stores, logs or plays
    // the raw path.
    audioUrl: row.audio_url ? 'audio' : undefined,
    publisherId: row.publisher_id ?? undefined,
    isChildren: row.is_children ?? undefined,
    // Batch 3, feature 4: series membership (migration 011).
    seriesId: row.series_id ?? undefined,
    volumeNo: row.volume_no ?? undefined,
    // Trash (soft delete): a set deleted_at means trashed. The DB
    // returns NULL for live books and the offline fallback has no such
    // field at all, so undefined here counts as live (`!deletedAt`).
    deletedAt: row.deleted_at ?? undefined,
  }
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string')
    : []
}

// ------------------------------------------------------------- multi-genre
// Migration 020 — book_categories join table. The catalog reads the
// full genre set in one extra query per book list (not per book) and
// attaches it to Book.genres. On a database where 020 has not run yet
// the table does not exist: the query fails silently here and every
// book keeps the primary-category default mapBookRow set — the
// storefront never breaks before the user runs 020.
interface BookCategoryRow {
  book_id: string
  categories: { slug: string; name_bn: string; name_en: string } | null
}

async function fetchGenresByBookUuid(uuids: string[]): Promise<Map<string, BookGenre[]>> {
  const out = new Map<string, BookGenre[]>()
  if (uuids.length === 0 || !isSupabaseConfigured()) return out
  const { data, error } = await supabase
    .from('book_categories')
    .select('book_id, categories(slug, name_bn, name_en)')
    .in('book_id', uuids)
  if (error || !data) return out
  for (const row of data as unknown as BookCategoryRow[]) {
    const c = row.categories
    if (!c || !row.book_id) continue
    const list = out.get(row.book_id) ?? []
    list.push({ slug: c.slug ?? '', bn: c.name_bn ?? '', en: c.name_en ?? '' })
    out.set(row.book_id, list)
  }
  return out
}

/** Fill `book.genres` from the join table; books with no join rows
 *  keep the primary-category default from mapBookRow. */
async function attachGenres(books: Book[]): Promise<void> {
  const uuids = books
    .map((b) => b.uuid)
    .filter((u): u is string => typeof u === 'string' && u.length > 0)
  if (uuids.length === 0) return
  const byUuid = await fetchGenresByBookUuid(uuids)
  for (const b of books) {
    if (!b.uuid) continue
    const gs = byUuid.get(b.uuid)
    if (gs && gs.length > 0) b.genres = gs
  }
}

/** All genre names of a book in the given language — the join set when
 *  present, otherwise just the primary category. */
export function bookGenres(book: Book, lang: 'bn' | 'en'): string[] {
  const gs = book.genres && book.genres.length > 0 ? book.genres : null
  if (gs) return gs.map((g) => (lang === 'bn' ? g.bn : g.en)).filter(Boolean)
  const primary = lang === 'bn' ? book.cat : book.catEn
  return primary ? [primary] : []
}

/** Category filter: a book matches when ANY of its genres matches. */
export function bookMatchesCategory(book: Book, categoryName: string, lang: 'bn' | 'en'): boolean {
  if (categoryName === 'all') return true
  return bookGenres(book, lang).includes(categoryName)
}

const PLAN_ORDER = [
  'monthly',
  'yearly',
  'lifetime',
  'family-monthly',
  'family-yearly',
  'family-lifetime',
] as const
type PlanId = (typeof PLAN_ORDER)[number]

function mapPlanRow(row: PlanRow): Plan | null {
  if (!(PLAN_ORDER as readonly string[]).includes(row.slug)) return null
  const id = row.slug as PlanId
  const price = row.price_bdt ?? 0
  return {
    id,
    nameBn: row.name_bn ?? id,
    nameEn: row.name_en ?? id,
    price,
    priceLabel: `৳${price.toLocaleString('en-US')}`,
    perBn: id.endsWith('monthly') ? '/মাস' : id.endsWith('yearly') ? '/বছর' : 'একবারই',
    perEn: id.endsWith('monthly') ? '/month' : id.endsWith('yearly') ? '/year' : 'one-time',
    featsBn: asStringArray(row.features_bn),
    featsEn: asStringArray(row.features_en),
    best: id === 'yearly',
  }
}

export async function fetchBooksResult(): Promise<{
  books: Book[]
  /** Non-null when the Supabase query failed — callers must show a
   *  distinct "load failed" state (C7) instead of an empty shelf. */
  error: string | null
}> {
  if (!isSupabaseConfigured()) return { books: [...BOOKS], error: null }
  // Trash filter first; if the live DB predates migration 018 (no
  // deleted_at column yet), PostgREST errors — retry without the filter
  // so the storefront keeps working until the user runs 018 (nothing
  // can be trashed yet anyway, so the unfiltered list is correct).
  let query = supabase
    .from('books')
    .select(BOOK_COLUMNS)
    // Feature 5 follow-up: author uploads start 'pending' and must stay
    // hidden from the storefront until an admin approves them (the books
    // table has a public-read policy, so the filter has to live here).
    .eq('status', 'approved')
    // Trash (soft delete): trashed books never appear in the storefront.
    .is('deleted_at', null)
    .order('trend', { ascending: false })
  const first = await query
  // unknown: the filtered and legacy selects infer different row types.
  let data: unknown = first.data
  let error = first.error
  if (error && isMissingDeletedAtColumn(error)) {
    const legacy = await supabase
      .from('books')
      .select(BOOK_COLUMNS_LEGACY)
      .eq('status', 'approved')
      .order('trend', { ascending: false })
    data = legacy.data
    error = legacy.error
  }
  if (error) {
    console.error('catalog: failed to load books from Supabase', error.message)
    return { books: [], error: error.message }
  }
  // Defense in depth: the SQL filter above already excludes trashed
  // rows — a missing deleted_at (offline fallback) counts as live.
  const books = ((data ?? []) as unknown as BookRow[])
    .map(mapBookRow)
    .filter((b) => !b.deletedAt)
  await attachGenres(books)
  return { books, error: null }
}

export async function fetchBooks(): Promise<Book[]> {
  return (await fetchBooksResult()).books
}

export async function fetchBookBySlug(slug: string): Promise<Book | null> {
  if (!slug) return null
  if (!isSupabaseConfigured()) return BOOKS.find((b) => b.id === slug) ?? null
  // Same Trash filter as fetchBooks; same pre-018 retry (see above).
  const filtered = await supabase
    .from('books')
    .select(BOOK_COLUMNS)
    .eq('slug', slug)
    // Same storefront filter as fetchBooks: pending/rejected author
    // uploads must not open, even by direct slug.
    .eq('status', 'approved')
    // Trash (soft delete): a trashed book must not open, even by a
    // direct link / bookmark.
    .is('deleted_at', null)
    .maybeSingle()
  // unknown: the filtered and legacy selects infer different row types.
  let data: unknown = filtered.data
  let error = filtered.error
  if (error && isMissingDeletedAtColumn(error)) {
    const legacy = await supabase
      .from('books')
      .select(BOOK_COLUMNS_LEGACY)
      .eq('slug', slug)
      .eq('status', 'approved')
      .maybeSingle()
    data = legacy.data
    error = legacy.error
  }
  if (error || !data) {
    if (error) console.error('catalog: failed to load book', slug, error.message)
    return null
  }
  const book = mapBookRow(data as unknown as BookRow)
  // Defense in depth: a missing deleted_at (offline fallback) is live.
  if (book.deletedAt) return null
  await attachGenres([book])
  return book
}

export async function fetchCategoriesResult(): Promise<{
  categories: Category[]
  error: string | null
}> {
  if (!isSupabaseConfigured()) return { categories: [...CATEGORIES], error: null }
  const { data, error } = await supabase
    .from('categories')
    .select('slug, name_bn, name_en')
    .order('name_bn')
  if (error) {
    console.error('catalog: failed to load categories from Supabase', error.message)
    return { categories: [], error: error.message }
  }
  return {
    categories: ((data ?? []) as unknown as CategoryRow[]).map((r) => ({
      bn: r.name_bn ?? '',
      en: r.name_en ?? '',
    })),
    error: null,
  }
}

export async function fetchCategories(): Promise<Category[]> {
  return (await fetchCategoriesResult()).categories
}

export async function fetchPlansResult(): Promise<{
  plans: Plan[]
  error: string | null
}> {
  if (!isSupabaseConfigured()) return { plans: [...PLANS], error: null }
  const { data, error } = await supabase
    .from('plans')
    .select('slug, name_bn, name_en, price_bdt, features_bn, features_en')
    .order('price_bdt')
  if (error) {
    console.error('catalog: failed to load plans from Supabase', error.message)
    return { plans: [], error: error.message }
  }
  const plans = ((data ?? []) as unknown as PlanRow[])
    .map(mapPlanRow)
    .filter((p): p is Plan => p !== null)
  return {
    plans: plans.sort((a, b) => PLAN_ORDER.indexOf(a.id) - PLAN_ORDER.indexOf(b.id)),
    error: null,
  }
}

export async function fetchPlans(): Promise<Plan[]> {
  return (await fetchPlansResult()).plans
}

/** Same lookup as `bookById` in src/data/books.ts, but over a loaded list. */
export function bookByIdFrom(books: Book[], id: string): Book | undefined {
  return books.find((b) => b.id === id)
}

/** Same ranking as `relatedBooks` in src/data/books.ts, but over a loaded list. */
export function relatedBooksFrom(books: Book[], book: Book, n = 4): Book[] {
  const others = books.filter((b) => b.id !== book.id)
  const sameCat = others
    .filter((b) => b.cat === book.cat)
    .sort((a, b) => b.trend - a.trend)
  const rest = others
    .filter((b) => b.cat !== book.cat)
    .sort((a, b) => b.trend - a.trend)
  return [...sameCat, ...rest].slice(0, n)
}

/**
 * Ask the server for a short-lived signed URL for a book file. The
 * `book-file-url` Edge Function looks the file path up server-side, checks
 * the premium purchase when the book is premium, and returns only the
 * signed URL — never a raw storage path. Returns null when the caller is
 * not entitled to the file (or Supabase is not configured).
 */
export async function fetchChildrenBooks(): Promise<Book[]> {
  const all = await fetchBooks()
  return all.filter((b) => b.isChildren === true)
}

/** Why a book-file request failed. The reader shows a specific message
 *  per kind instead of the generic "no content" screen — the old code
 *  collapsed every failure (401/404/500/offline) into null, so nobody
 *  could tell why a real book would not open.
 *  - 'auth': 401 — session expired or signed out.
 *  - 'forbidden': 403 — premium needed / not entitled.
 *  - 'not-found': 404 — the book row was not found server-side.
 *  - 'no-file': 404 + code 'no-file' — the book exists but no file was
 *    ever stored (the 14 demo books). The reader keeps the old
 *    "পাঠ এখনো যোগ হয়নি" screen for these.
 *  - 'gone': 410 — the book was moved to Trash.
 *  - 'server': 500 — the function or signing failed.
 *  - 'network': the invoke itself threw (offline / fetch failed).
 *  `error: null` with `url: null` means "no file and no specific
 *  reason" (not configured, or an empty success body) — the generic
 *  fallback. */
export type BookFileErrorKind =
  | 'auth'
  | 'forbidden'
  | 'not-found'
  | 'no-file'
  | 'gone'
  | 'server'
  | 'network'

export interface BookFileUrlResult {
  url: string | null
  error: BookFileErrorKind | null
}

/** Shared invoke for `book-file-url`: returns the signed URL, or the
 *  failure kind. On a non-2xx the function body carries a `code`
 *  ('not-found' vs 'no-file' for the two 404s); the body is read from
 *  the FunctionsHttpError context — invoke never consumes it. */
async function invokeBookFileUrl(body: {
  bookId: string
  kind?: 'audio'
}): Promise<BookFileUrlResult> {
  try {
    const { data, error } = await supabase.functions.invoke('book-file-url', {
      body,
    })
    if (!error && data) {
      const url = (data as { signedUrl?: unknown }).signedUrl
      if (typeof url === 'string' && url.length > 0) return { url, error: null }
      return { url: null, error: null }
    }
    if (error) {
      const ctx = (error as { context?: Response }).context
      const status = typeof ctx?.status === 'number' ? ctx.status : 0
      let code = ''
      try {
        const parsed = (await ctx?.json()) as { code?: unknown } | null
        if (parsed && typeof parsed.code === 'string') code = parsed.code
      } catch {
        // Body already read or not JSON — fall back to the status.
      }
      if (status === 401) return { url: null, error: 'auth' }
      if (status === 403) return { url: null, error: 'forbidden' }
      if (status === 410) return { url: null, error: 'gone' }
      if (status === 404)
        return { url: null, error: code === 'no-file' ? 'no-file' : 'not-found' }
      if (status === 0) return { url: null, error: 'network' }
      return { url: null, error: 'server' }
    }
    return { url: null, error: null }
  } catch {
    return { url: null, error: 'network' }
  }
}

/** A short-lived signed URL for a book's audio file (books.audio_url),
 *  via the same server-side premium check as requestBookFileUrl — the
 *  book-file-url Edge Function signs the audio path only when the
 *  caller is premium (own plan, family plan or an owned book).
 *  Returns { url: null, error } when there is no audio, the user is not
 *  entitled, or Supabase is not configured. */
export async function requestBookAudioUrl(bookId: string): Promise<BookFileUrlResult> {
  if (!bookId || !isSupabaseConfigured()) return { url: null, error: null }
  return invokeBookFileUrl({ bookId, kind: 'audio' })
}

/** Ask the server for a signed URL for a book file. The `book-file-url`
 *  Edge Function looks the file path up server-side, checks the premium
 *  purchase when the book is premium, and returns only the signed URL —
 *  never a raw storage path. Returns { url: null, error } when the
 *  caller is not entitled to the file (or Supabase is not configured);
 *  `error` names the failure so the reader can say why. */
export async function requestBookFileUrl(bookId: string): Promise<BookFileUrlResult> {
  if (!bookId || !isSupabaseConfigured()) return { url: null, error: null }
  return invokeBookFileUrl({ bookId })
}
