// Badges data layer — reading achievements (Feature batch 2).
//
// The six badge rules (keys match the seeded `badges` rows in migration
// 008): first-book, five-books, streak-7, pages-100-day, first-review,
// first-club. Badge definitions come from the `badges` table when
// Supabase is configured, otherwise from the local BADGE_DEFS below
// (same text as the migration seed).
//
// Reading stats are computed local-first from src/lib/store.ts
// (getAllProgress — keys are book slugs, pct is 0..1, finished means
// pct >= 0.98, the same threshold HomePage uses) merged with the
// Supabase `reading_progress` rows (pct stored 0..1 by
// useReadingProgress). Streak uses the same day-key algorithm as
// DashboardPage. "Pages in a day" is a delta against a per-day
// localStorage snapshot: a book started today counts its current page,
// a book started earlier counts only pages gained since the snapshot
// was taken — so it is an estimate, never a server-verified count.
//
// Awarding is idempotent: user_badges has a UNIQUE (user_id, badge_id)
// key, and the local store dedupes by badge key. Earning a badge also
// writes an activity event (type 'badge') via src/lib/follows.ts.

import { supabase, isSupabaseConfigured } from './supabase'
import { getAllProgress } from './store'
import { logActivity } from './follows'

export type BadgeRule =
  | 'first-book'
  | 'five-books'
  | 'streak-7'
  | 'pages-100-day'
  | 'first-review'
  | 'first-club'

export const BADGE_RULES: BadgeRule[] = [
  'first-book',
  'five-books',
  'streak-7',
  'pages-100-day',
  'first-review',
  'first-club',
]

export interface Badge {
  key: BadgeRule
  nameBn: string
  nameEn: string
  descBn: string
  descEn: string
  icon: string
  earnedAt: string | null
}

/** Offline copy of the migration-008 seed (same keys, names, text). */
export const BADGE_DEFS: Omit<Badge, 'earnedAt'>[] = [
  { key: 'first-book', nameBn: 'প্রথম বই', nameEn: 'First Book', descBn: 'প্রথম বই শেষ করলেন', descEn: 'Finished your first book', icon: '✦' },
  { key: 'five-books', nameBn: 'পাঁচ বই', nameEn: 'Five Books', descBn: '৫টি বই শেষ করলেন', descEn: 'Finished 5 books', icon: '★' },
  { key: 'streak-7', nameBn: '৭ দিনের স্ট্রিক', nameEn: '7-Day Streak', descBn: 'টানা ৭ দিন পড়লেন', descEn: 'Read 7 days in a row', icon: '◆' },
  { key: 'pages-100-day', nameBn: 'একদিনে ১০০ পাতা', nameEn: '100 Pages in a Day', descBn: 'একদিনে ১০০ পাতা পড়লেন', descEn: 'Read 100 pages in one day', icon: '●' },
  { key: 'first-review', nameBn: 'প্রথম রিভিউ', nameEn: 'First Review', descBn: 'প্রথম রিভিউ লিখলেন', descEn: 'Wrote your first review', icon: '✎' },
  { key: 'first-club', nameBn: 'প্রথম ক্লাব', nameEn: 'First Club', descBn: 'প্রথম বুক ক্লাবে যোগ দিলেন', descEn: 'Joined your first book club', icon: '♥' },
]

const LOCAL_BADGES_KEY = 'readora_user_badges_v1'
const PAGES_SNAPSHOT_KEY = 'readora_pages_snapshot_v1'

const FINISHED_PCT = 0.98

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
    /* ignore */
  }
}

function canSync(userId: string | null): userId is string {
  return Boolean(userId) && isSupabaseConfigured()
}

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

interface ProgressLike {
  pct: number
  page: number
  ts: number
}

/**
 * B14 — local progress (keyed by slug) merged with remote progress
 * (keyed by books UUID) into ONE row per book, newest wins. The old
 * code concatenated both lists and took max(local, remote) counts, so
 * a book finished on both sides counted twice — 3 finished books
 * earned the "5 books" badge. Remote rows whose book id does not
 * resolve to a slug are skipped (deleted book).
 */
async function mergedProgress(userId: string | null): Promise<ProgressLike[]> {
  const bySlug = new Map<string, ProgressLike>()
  for (const [slug, p] of Object.entries(getAllProgress())) {
    bySlug.set(slug, {
      pct: Number(p.pct ?? 0) || 0,
      page: Number(p.page ?? 0) || 0,
      ts: p.ts ?? 0,
    })
  }
  if (!canSync(userId)) return [...bySlug.values()]
  try {
    const { data, error } = await supabase
      .from('reading_progress')
      .select('book_id, pct, page, updated_at')
      .eq('user_id', userId)
    if (error || !data) return [...bySlug.values()]
    const rows = data as unknown as Array<{
      book_id: string
      pct: number | null
      page: number | null
      updated_at: string | null
    }>
    const ids = [...new Set(rows.map((r) => r.book_id))]
    let slugById = new Map<string, string>()
    if (ids.length > 0) {
      const { data: booksData } = await supabase
        .from('books')
        .select('id, slug')
        // Trash (soft delete): progress on a trashed book must not
        // count toward badges (unmapped ids are skipped below).
        .is('deleted_at', null)
        .in('id', ids)
      slugById = new Map(
        ((booksData ?? []) as Array<{ id: string; slug: string }>).map((b) => [b.id, b.slug]),
      )
    }
    for (const r of rows) {
      const slug = slugById.get(r.book_id)
      if (!slug) continue
      const remote: ProgressLike = {
        pct: Number(r.pct ?? 0) || 0,
        page: Number(r.page ?? 0) || 0,
        ts: r.updated_at ? +new Date(r.updated_at) : 0,
      }
      const mine = bySlug.get(slug)
      if (!mine || remote.ts > mine.ts) bySlug.set(slug, remote)
    }
    return [...bySlug.values()]
  } catch {
    return [...bySlug.values()]
  }
}

export interface ReadingStats {
  finishedCount: number
  streakDays: number
  pagesToday: number
  reviewCount: number
  clubCount: number
}

/**
 * The numbers behind the six rules. Progress is already deduped to one
 * row per book by mergedProgress (B14), so finishedCount / streakDays
 * count each book and each day once.
 */
export async function readingStats(userId: string | null): Promise<ReadingStats> {
  const all = await mergedProgress(userId)
  const localEntries = Object.entries(getAllProgress())

  const finishedCount = all.filter((p) => p.pct >= FINISHED_PCT).length

  const days = new Set(
    all.filter((p) => p.ts > 0).map((p) => dayKey(new Date(p.ts))),
  )
  let streakDays = 0
  const d = new Date()
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1)
  while (days.has(dayKey(d))) {
    streakDays += 1
    d.setDate(d.getDate() - 1)
  }

  const pagesToday = pagesReadToday(localEntries)

  let reviewCount = 0
  let clubCount = 0
  if (canSync(userId)) {
    try {
      const { count } = await supabase
        .from('reviews')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
      reviewCount = count ?? 0
    } catch {
      reviewCount = 0
    }
    try {
      const { count } = await supabase
        .from('club_members')
        .select('club_id', { count: 'exact', head: true })
        .eq('user_id', userId)
      clubCount = count ?? 0
    } catch {
      clubCount = 0
    }
  }

  return { finishedCount, streakDays, pagesToday, reviewCount, clubCount }
}

interface PagesSnapshot {
  date: string
  pages: Record<string, number>
}

/** Pages read today, from a per-day snapshot of each book's page. */
function pagesReadToday(
  localEntries: Array<[string, { page?: number; ts?: number }]>,
): number {
  const today = dayKey(new Date())
  let snapshot: PagesSnapshot = { date: today, pages: {} }
  try {
    const raw = window.localStorage.getItem(PAGES_SNAPSHOT_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as PagesSnapshot
      if (parsed && typeof parsed.pages === 'object') snapshot = parsed
    }
  } catch {
    snapshot = { date: today, pages: {} }
  }

  const current: Record<string, number> = {}
  for (const [slug, p] of localEntries) {
    current[slug] = Number(p.page ?? 0) || 0
  }

  let total = 0
  for (const [slug, page] of Object.entries(current)) {
    if (snapshot.date !== today) {
      // New day: a book first opened today counts its current page;
      // older books count 0 until the snapshot is rebuilt below.
      const ts = localEntries.find(([s]) => s === slug)?.[1]?.ts ?? 0
      if (ts > 0 && dayKey(new Date(ts)) === today) total += page
    } else {
      total += Math.max(0, page - (snapshot.pages[slug] ?? 0))
    }
  }

  // Rebuild the snapshot at today's positions (never move it backwards).
  const nextPages: Record<string, number> = {}
  for (const [slug, page] of Object.entries(current)) {
    nextPages[slug] = Math.max(page, snapshot.date === today ? (snapshot.pages[slug] ?? 0) : 0)
  }
  try {
    window.localStorage.setItem(
      PAGES_SNAPSHOT_KEY,
      JSON.stringify({ date: today, pages: nextPages } satisfies PagesSnapshot),
    )
  } catch {
    /* ignore */
  }
  return total
}

function statForRule(rule: BadgeRule, stats: ReadingStats): number {
  switch (rule) {
    case 'first-book':
    case 'five-books':
      return stats.finishedCount
    case 'streak-7':
      return stats.streakDays
    case 'pages-100-day':
      return stats.pagesToday
    case 'first-review':
      return stats.reviewCount
    case 'first-club':
      return stats.clubCount
  }
}

function thresholdForRule(rule: BadgeRule): number {
  switch (rule) {
    case 'first-book':
      return 1
    case 'five-books':
      return 5
    case 'streak-7':
      return 7
    case 'pages-100-day':
      return 100
    case 'first-review':
      return 1
    case 'first-club':
      return 1
  }
}

/** All badge definitions, with earnedAt filled in for earned ones. */
export async function listBadges(userId: string | null): Promise<Badge[]> {
  const earned = await userBadges(userId)
  const earnedAt = new Map(earned.map((b) => [b.key, b.earnedAt]))
  if (!isSupabaseConfigured()) {
    return BADGE_DEFS.map((d) => ({ ...d, earnedAt: earnedAt.get(d.key) ?? null }))
  }
  try {
    const { data, error } = await supabase
      .from('badges')
      .select('key, name_bn, name_en, desc_bn, desc_en, icon')
      .order('key')
    if (error || !data) throw new Error('badges query failed')
    return (data as unknown as Array<Record<string, unknown>>)
      .filter((r): r is Record<string, string> => typeof r.key === 'string')
      .map((r) => ({
        key: r.key as BadgeRule,
        nameBn: (r.name_bn as string) ?? '',
        nameEn: (r.name_en as string) ?? '',
        descBn: (r.desc_bn as string) ?? '',
        descEn: (r.desc_en as string) ?? '',
        icon: (r.icon as string) ?? '✦',
        earnedAt: earnedAt.get(r.key as BadgeRule) ?? null,
      }))
  } catch {
    return BADGE_DEFS.map((d) => ({ ...d, earnedAt: earnedAt.get(d.key) ?? null }))
  }
}

/** Badges this user has earned. */
export async function userBadges(userId: string | null): Promise<Badge[]> {
  if (!userId) return []
  const localKeys = readLocal<{ key: string; earned_at: string }>(LOCAL_BADGES_KEY)
  const byKey = new Map(
    BADGE_DEFS.map((d) => [d.key, d] as [BadgeRule, (typeof BADGE_DEFS)[number]]),
  )
  const fromLocal: Badge[] = localKeys
    .filter((r) => byKey.has(r.key as BadgeRule))
    .map((r) => ({ ...byKey.get(r.key as BadgeRule)!, earnedAt: r.earned_at }))
  if (!canSync(userId)) return fromLocal
  try {
    const { data, error } = await supabase
      .from('user_badges')
      .select('earned_at, badges(key, name_bn, name_en, desc_bn, desc_en, icon)')
      .eq('user_id', userId)
      .order('earned_at', { ascending: false })
    if (error || !data) return fromLocal
    const remote: Badge[] = []
    for (const row of data as unknown as Array<{
      earned_at: string
      badges: Record<string, string> | Record<string, string>[] | null
    }>) {
      const b = Array.isArray(row.badges) ? row.badges[0] : row.badges
      if (!b || typeof b.key !== 'string') continue
      remote.push({
        key: b.key as BadgeRule,
        nameBn: b.name_bn ?? '',
        nameEn: b.name_en ?? '',
        descBn: b.desc_bn ?? '',
        descEn: b.desc_en ?? '',
        icon: b.icon ?? '✦',
        earnedAt: row.earned_at,
      })
    }
    const seen = new Set(remote.map((b) => b.key))
    return [...remote, ...fromLocal.filter((b) => !seen.has(b.key))]
  } catch {
    return fromLocal
  }
}

async function awardBadge(userId: string, rule: BadgeRule): Promise<Badge | null> {
  const def = BADGE_DEFS.find((d) => d.key === rule)
  if (!def) return null
  const earnedAt = new Date().toISOString()
  const local = readLocal<{ key: string; earned_at: string }>(LOCAL_BADGES_KEY)
  if (!local.some((r) => r.key === rule)) {
    writeLocal(LOCAL_BADGES_KEY, [...local, { key: rule, earned_at: earnedAt }])
  }
  if (canSync(userId)) {
    try {
      const { data: badgeRow } = await supabase
        .from('badges')
        .select('id')
        .eq('key', rule)
        .maybeSingle()
      const badgeId = (badgeRow as { id?: string } | null)?.id
      if (badgeId) {
        await supabase.from('user_badges').upsert(
          { user_id: userId, badge_id: badgeId, earned_at: earnedAt },
          { onConflict: 'user_id,badge_id' },
        )
      }
    } catch {
      /* local award already recorded */
    }
  }
  const badge: Badge = { ...def, earnedAt }
  // Best-effort activity event — a failed insert must not un-award.
  try {
    await logActivity(userId, 'badge', null, { badge: rule })
  } catch {
    /* ignore */
  }
  return badge
}

/**
 * Check one rule against the user's current stats and award the badge
 * when its threshold is met. Returns the badge when newly earned,
 * null when the rule is not met (or it was already earned).
 */
export async function checkAndAwardBadge(
  userId: string | null,
  rule: BadgeRule,
): Promise<Badge | null> {
  if (!userId) return null
  const already = await userBadges(userId)
  if (already.some((b) => b.key === rule)) return null
  const stats = await readingStats(userId)
  if (statForRule(rule, stats) < thresholdForRule(rule)) return null
  return awardBadge(userId, rule)
}

/** Check all six rules; returns the badges newly earned by this call. */
export async function checkAllBadges(userId: string | null): Promise<Badge[]> {
  if (!userId) return []
  const earned: Badge[] = []
  for (const rule of BADGE_RULES) {
    const badge = await checkAndAwardBadge(userId, rule)
    if (badge) earned.push(badge)
  }
  return earned
}

/** Share text for a badge ("আমি READORA-তে ... ব্যাজ পেলাম!"). */
export function badgeShareText(badge: Badge, lang: 'bn' | 'en'): string {
  const name = lang === 'bn' ? badge.nameBn : badge.nameEn
  return lang === 'bn'
    ? `আমি READORA-তে "${name}" ব্যাজ পেলাম! ${badge.icon}`
    : `I earned the "${name}" badge on READORA! ${badge.icon}`
}

/**
 * Share a badge via the Web Share API when available. Returns true when
 * the native share sheet opened; false when the caller should fall back
 * to copying badgeShareText() (clipboard / share dialog).
 */
export async function shareBadge(
  badge: Badge,
  lang: 'bn' | 'en' = 'bn',
): Promise<boolean> {
  const text = badgeShareText(badge, lang)
  try {
    if (typeof navigator !== 'undefined' && 'share' in navigator) {
      await navigator.share({ title: 'READORA', text })
      return true
    }
  } catch {
    return false
  }
  return false
}
