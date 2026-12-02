// Reading statistics — pure computation over data the app already has.
//
// Data sources (no new tables, no SQL):
// - Reading progress: the local-first store (src/lib/store.ts
//   `readora_progress`: pct 0..1 + page + ts) merged with the Supabase
//   `reading_progress` table (pct may be 0..1 or 0..100, `updated_at`).
//   The caller passes the merged list — see DashboardPage's `progress`
//   memo — or uses `readLocalProgressEntries()` below for local-only data.
//   Local progress is the source of truth, so every stat works offline
//   and when Supabase is unconfigured.
// - Book data: page counts + categories come from the catalog
//   (src/data/books.ts offline list, or Supabase `books` via
//   src/lib/catalog.ts). Only the fields this module needs are required.
// - Focus minutes: OPTIONAL. The focus feature (src/lib/focus.ts,
//   `focus_sessions` table) hands its sessions to `computeReadingStats`
//   as a parameter. This module never imports it, so stats keep working
//   when focus data is absent — `focus` is simply null then.
//
// Honest limits (no progress-history table exists, so these are
// last-touch attributions, not exact daily logs):
// - "Pages read" per book = current pct x the book's page count. A book
//   read across several weeks attributes all of its pages to the day of
//   its latest recorded activity (`updatedAt`).
// - The streak counts consecutive days that hold at least one recorded
//   activity. Because only the latest touch per book is stored, a day on
//   which a book was read but later re-touched counts once, on the later
//   day — the streak is a lower bound, never an over-count.

import { getAllProgress } from './store'

/**
 * Estimated reading speed. Average adult reading is roughly 200-250 words
 * per minute and a typical book page holds ~300-400 words, so 2 minutes
 * per page is a fair, clearly-marked estimate. Change this one constant
 * to re-tune every page-based time estimate in the app (Reading Stats,
 * the Dashboard "minutes read" tile, Home continue-reading).
 */
export const MINUTES_PER_PAGE = 2

/** A book counts as finished at 99%+ (same threshold as DashboardPage). */
export const FINISHED_PCT = 99

/** One merged progress row: local store + Supabase `reading_progress`. */
export interface ProgressEntry {
  slug: string
  /** 0..100 (fractions 0..1 are normalised on the way in). */
  pct: number
  page: number
  /** ISO timestamp of the latest recorded activity for this book. */
  updatedAt: string
}

/** The only book fields stats need: page count + category. */
export interface BookRef {
  id: string
  pages: number
  /** Bengali category name (e.g. "উপন্যাস"). */
  cat: string
  /** English category name (e.g. "Novel"). */
  catEn: string
}

/** Structural shape of a focus session (see src/lib/focus.ts). */
export interface FocusSessionLike {
  minutes: number
  completed: boolean
  started_at: string
}

export interface DayPages {
  date: Date
  pages: number
}

export interface WeekBucket {
  /** First day of the 7-day bucket. */
  start: Date
  /** Last day of the 7-day bucket. */
  end: Date
  pages: number
}

export interface GenreStat {
  /** Bengali category name — the grouping key. */
  key: string
  labelBn: string
  labelEn: string
  /** Books started but not finished. */
  started: number
  /** Books finished (pct >= FINISHED_PCT). */
  finished: number
  total: number
}

export interface FocusSummary {
  /** Completed focus minutes, all time. */
  totalMinutes: number
  /** Completed focus minutes since Monday 00:00 (local time). */
  thisWeekMinutes: number
}

export interface ReadingStats {
  totalPagesRead: number
  estimatedMinutes: number
  estimatedHours: number
  booksFinished: number
  booksStarted: number
  booksInProgress: number
  streakDays: number
  genreBreakdown: GenreStat[]
  /** Last 7 days, oldest first. Pages attributed by last-touch day. */
  last7Days: DayPages[]
  thisWeekPages: number
  /** Days 8-14 ago, same last-touch attribution as last7Days. */
  lastWeekPages: number
  /** Percent change this week vs last week; null when last week is 0. */
  weekDeltaPct: number | null
  /** Last 28 days grouped into 4 week buckets, oldest first. */
  last4Weeks: WeekBucket[]
  /** Null when no focus data was supplied (feature absent / not loaded). */
  focus: FocusSummary | null
}

/** Accept both the 0..1 fractions the reader stores and 0..100 percents. */
export function normalizePct(pct: number): number {
  if (!Number.isFinite(pct)) return 0
  return pct > 1 ? Math.min(100, pct) : Math.min(100, pct * 100)
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

function startOfDay(d: Date): Date {
  const c = new Date(d)
  c.setHours(0, 0, 0, 0)
  return c
}

/** Start of the current week (Monday 00:00 local time). */
function startOfWeek(now: Date): Date {
  const d = startOfDay(now)
  const diff = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - diff)
  return d
}

/** Pages read for one book at its current progress (0 when unknown). */
export function pagesReadFor(entry: ProgressEntry, books: BookRef[]): number {
  const book = books.find((b) => b.id === entry.slug)
  if (!book || !(book.pages > 0)) return 0
  return (normalizePct(entry.pct) / 100) * book.pages
}

/** Read the local store and convert it to merged-shape progress entries. */
export function readLocalProgressEntries(): ProgressEntry[] {
  let all: Record<string, { pct?: number; page?: number; ts?: number }> = {}
  try {
    all = getAllProgress() as Record<string, { pct?: number; page?: number; ts?: number }>
  } catch {
    return []
  }
  const nowIso = new Date().toISOString()
  return Object.entries(all).map(([slug, p]) => ({
    slug,
    pct: normalizePct(Number(p.pct ?? 0)),
    page: Number(p.page ?? 0) || 0,
    updatedAt: p.ts ? new Date(p.ts).toISOString() : nowIso,
  }))
}

/** Summarise raw focus sessions; null when none were supplied. */
export function summarizeFocusSessions(
  sessions: FocusSessionLike[] | null | undefined,
  now: Date = new Date(),
): FocusSummary | null {
  if (!sessions) return null
  const weekStart = startOfWeek(now)
  let totalMinutes = 0
  let thisWeekMinutes = 0
  for (const s of sessions) {
    if (!s.completed) continue
    const m = Math.max(0, Math.floor(Number(s.minutes) || 0))
    totalMinutes += m
    const started = new Date(s.started_at)
    if (!Number.isNaN(started.getTime()) && started >= weekStart) thisWeekMinutes += m
  }
  return { totalMinutes, thisWeekMinutes }
}

export function computeReadingStats(
  entries: ProgressEntry[],
  books: BookRef[],
  focusSessions?: FocusSessionLike[] | null,
  now: Date = new Date(),
): ReadingStats {
  const bookById = new Map(books.map((b) => [b.id, b]))
  const today = startOfDay(now)

  // ---- totals -------------------------------------------------------
  let totalPagesRead = 0
  let booksFinished = 0
  let booksStarted = 0
  let booksInProgress = 0
  for (const e of entries) {
    const pct = normalizePct(e.pct)
    if (pct <= 0) continue
    booksStarted += 1
    if (pct >= FINISHED_PCT) booksFinished += 1
    else booksInProgress += 1
    const book = bookById.get(e.slug)
    if (book && book.pages > 0) totalPagesRead += (pct / 100) * book.pages
  }
  totalPagesRead = Math.round(totalPagesRead)
  const estimatedMinutes = Math.round(totalPagesRead * MINUTES_PER_PAGE)
  const estimatedHours = estimatedMinutes / 60

  // ---- streak: consecutive days with any recorded activity ----------
  const activeDays = new Set<string>()
  for (const e of entries) {
    const d = new Date(e.updatedAt)
    if (!Number.isNaN(d.getTime())) activeDays.add(dayKey(d))
  }
  let streakDays = 0
  const cursor = new Date(today)
  if (!activeDays.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1)
  while (activeDays.has(dayKey(cursor))) {
    streakDays += 1
    cursor.setDate(cursor.getDate() - 1)
  }

  // ---- pages per day, attributed to each book's last-touch day ------
  const pagesByDay = new Map<string, number>()
  for (const e of entries) {
    const book = bookById.get(e.slug)
    if (!book || !(book.pages > 0)) continue
    const pct = normalizePct(e.pct)
    if (pct <= 0) continue
    const d = new Date(e.updatedAt)
    if (Number.isNaN(d.getTime())) continue
    const key = dayKey(d)
    pagesByDay.set(key, (pagesByDay.get(key) ?? 0) + (pct / 100) * book.pages)
  }
  const pagesOn = (d: Date): number => Math.round(pagesByDay.get(dayKey(d)) ?? 0)

  const last7Days: DayPages[] = []
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today)
    d.setDate(d.getDate() - i)
    last7Days.push({ date: d, pages: pagesOn(d) })
  }
  const thisWeekPages = last7Days.reduce((s, d) => s + d.pages, 0)

  let lastWeekPages = 0
  for (let i = 13; i >= 7; i--) {
    const d = new Date(today)
    d.setDate(d.getDate() - i)
    lastWeekPages += pagesOn(d)
  }
  const weekDeltaPct =
    lastWeekPages > 0
      ? Math.round(((thisWeekPages - lastWeekPages) / lastWeekPages) * 100)
      : null

  // ---- last 28 days grouped into 4 week buckets, oldest first -------
  const last4Weeks: WeekBucket[] = []
  for (let w = 3; w >= 0; w--) {
    const end = new Date(today)
    end.setDate(end.getDate() - w * 7)
    const start = new Date(end)
    start.setDate(start.getDate() - 6)
    let pages = 0
    for (let i = 0; i < 7; i++) {
      const d = new Date(start)
      d.setDate(d.getDate() + i)
      pages += pagesOn(d)
    }
    last4Weeks.push({ start, end, pages })
  }

  // ---- genre breakdown: started + finished books per category -------
  const byGenre = new Map<string, GenreStat>()
  for (const e of entries) {
    const pct = normalizePct(e.pct)
    if (pct <= 0) continue
    const book = bookById.get(e.slug)
    if (!book) continue
    const key = book.cat || book.catEn || '—'
    const row = byGenre.get(key) ?? {
      key,
      labelBn: book.cat || book.catEn,
      labelEn: book.catEn || book.cat,
      started: 0,
      finished: 0,
      total: 0,
    }
    row.total += 1
    if (pct >= FINISHED_PCT) row.finished += 1
    else row.started += 1
    byGenre.set(key, row)
  }
  const genreBreakdown = [...byGenre.values()].sort(
    (a, b) => b.total - a.total || b.finished - a.finished,
  )

  return {
    totalPagesRead,
    estimatedMinutes,
    estimatedHours,
    booksFinished,
    booksStarted,
    booksInProgress,
    streakDays,
    genreBreakdown,
    last7Days,
    thisWeekPages,
    lastWeekPages,
    weekDeltaPct,
    last4Weeks,
    focus: summarizeFocusSessions(focusSessions, now),
  }
}
