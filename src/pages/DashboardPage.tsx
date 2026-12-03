import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BOOKS } from '../data/books'
import { fetchBooksResult } from '../lib/catalog'
import { useAuth } from '../contexts/AuthContext'
import { useApp } from '../contexts/AppContext'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import { getAllProgress, getBookmarks } from '../lib/store'
import {
  fetchReferralCode,
  fetchReferralStats,
  inviteLinkFor,
  maybeRecordPendingReferral,
} from '../lib/referrals'
import { fetchTotalPoints } from '../lib/quizzes'
import { readLocalUserState, syncAllOnLogin } from '../lib/sync'
import { getFocusMinutesThisWeek } from '../lib/focus'
import { MINUTES_PER_PAGE } from '../lib/readingStats'
import ReadingStats from '../components/ReadingStats'
import BadgeGrid from '../components/BadgeGrid'
import ActivityFeed from '../components/ActivityFeed'
import FamilySection from '../components/FamilySection'
import FollowSearch from '../components/FollowSearch'
import { checkAllBadges } from '../lib/badges'

function useT() {
  const { t } = useApp()
  return (key: string, fallback: string): string => {
    try {
      const v = t(key)
      return v && v !== key ? v : fallback
    } catch {
      return fallback
    }
  }
}

/* ---------- Demo book shape ---------- */
export interface BookLike {
  slug: string
  title: string
  author: string
  cat: string
  catEn: string
  lang: string
  format: string
  tier: string
  pages: number
  rating: number
  rc: number
  year: number
  c1: string
  c2: string
  orn: string
  descBn: string
  descEn: string
}

function normalizeBook(b: unknown): BookLike | null {
  if (!b || typeof b !== 'object') return null
  const r = b as Record<string, unknown>
  const slug = String(r.slug ?? r.id ?? '')
  if (!slug) return null
  return {
    slug,
    title: String(r.title ?? ''),
    author: String(r.author ?? ''),
    cat: String(r.cat ?? r.category ?? ''),
    catEn: String(r.catEn ?? r.categoryEn ?? ''),
    lang: String(r.lang ?? 'bn'),
    format: String(r.format ?? 'PDF'),
    tier: String(r.tier ?? 'free'),
    pages: Number(r.pages ?? 0) || 0,
    rating: Number(r.rating ?? 0) || 0,
    rc: Number(r.rc ?? r.rating_count ?? 0) || 0,
    year: Number(r.year ?? 0) || 0,
    c1: String(r.c1 ?? r.cover_c1 ?? '#0e5f4a'),
    c2: String(r.c2 ?? r.cover_c2 ?? '#123f6e'),
    orn: String(r.orn ?? r.cover_orn ?? '✦'),
    descBn: String(r.descBn ?? r.desc_bn ?? ''),
    descEn: String(r.descEn ?? r.desc_en ?? ''),
  }
}

/* A5 — the live book list comes from the DB via fetchBooks() (same as
 * the storefront). The hardcoded demo list is only the offline
 * fallback while Supabase is unconfigured, and only until the DB list
 * loads. BOOK_BY_SLUG is derived from that state, so new DB books,
 * progress and stats all reflect the live catalog. */
const DEMO_BOOKS: BookLike[] = (BOOKS as unknown[])
  .map(normalizeBook)
  .filter((b): b is BookLike => b !== null)

/* ---------- Local (device) reading data — via lib/store ---------- */
interface LocalProgress {
  pct: number
  page: number
  updatedAt: string
}

function readLocalProgress(): Record<string, LocalProgress> {
  const all = getAllProgress()
  const out: Record<string, LocalProgress> = {}
  for (const [slug, p] of Object.entries(all)) {
    out[slug] = {
      pct: Number(p.pct ?? 0),
      page: Number(p.page ?? 0),
      updatedAt: p.ts ? new Date(p.ts).toISOString() : new Date().toISOString(),
    }
  }
  return out
}

function readLocalBookmarks(): string[] {
  return getBookmarks()
}

interface ProgressRow {
  slug: string
  pct: number // 0..100
  page: number
  updatedAt: string
}

function pctTo100(pct: number): number {
  if (!Number.isFinite(pct)) return 0
  // Reader may store 0..1 fractions or 0..100 percents.
  return pct > 1 ? Math.min(100, pct) : Math.min(100, pct * 100)
}

const BN_DAYS = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহ', 'শুক্র', 'শনি']

function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export default function DashboardPage() {
  const { user, profile, loading, isPremium, refreshProfile, signOut } = useAuth()
  const navigate = useNavigate()
  const { theme, setTheme, lang } = useApp()
  const tx = useT()
  const [remoteProgress, setRemoteProgress] = useState<ProgressRow[]>([])
  const [remoteBookmarks, setRemoteBookmarks] = useState<string[]>([])
  const [membership, setMembership] = useState<{ plan: string | null; validUntil: string | null }>({
    plan: null,
    validUntil: null,
  })
  const [displayName, setDisplayName] = useState('')
  const [savingName, setSavingName] = useState(false)
  const [nameMsg, setNameMsg] = useState<string | null>(null)
  // C6: success and failure must not look the same.
  const [nameMsgKind, setNameMsgKind] = useState<'ok' | 'error' | null>(null)
  // C2: share_activity failure message (shown in red, not silent).
  const [shareMsg, setShareMsg] = useState<string | null>(null)

  // A5 — live catalog state (see DEMO_BOOKS above).
  const [allBooks, setAllBooks] = useState<BookLike[]>(() =>
    isSupabaseConfigured() ? [] : DEMO_BOOKS,
  )
  const [catalogError, setCatalogError] = useState<string | null>(null)
  const [catalogAttempt, setCatalogAttempt] = useState(0)
  const BOOK_BY_SLUG = useMemo(() => new Map(allBooks.map((b) => [b.slug, b])), [allBooks])

  // Feature 6 — Referral: the user's invite code + stats. Null code =
  // demo mode (Supabase not configured) or the code not loaded yet.
  const [refCode, setRefCode] = useState<string | null>(null)
  const [refStats, setRefStats] = useState({ joined: 0, rewarded: 0 })
  const [linkCopied, setLinkCopied] = useState(false)

  // Quiz points (batch 4): best score per quiz, summed.
  const [quizPoints, setQuizPoints] = useState(0)

  // Cross-device sync (batch 3, feature 1).
  const [syncState, setSyncState] = useState<'idle' | 'syncing' | 'done'>('idle')
  const [syncApplied, setSyncApplied] = useState(false)
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(
    () => readLocalUserState()?.updated_at ?? null,
  )

  // Focus minutes this week (batch 3, feature 2).
  const [focusMinutesWeek, setFocusMinutesWeek] = useState(0)

  // Batch 2 — share_activity toggle (profiles.share_activity, default
  // ON; the feed RPC enforces it server-side).
  const [shareActivity, setShareActivity] = useState(true)

  const localProgress = useMemo(() => readLocalProgress(), [])
  const localBookmarks = useMemo(() => readLocalBookmarks(), [])

  useEffect(() => {
    if (profile?.display_name) setDisplayName(profile.display_name)
  }, [profile?.display_name])

  useEffect(() => {
    setShareActivity(profile?.share_activity ?? true)
  }, [profile?.share_activity])

  // A5 + C7: load the live catalog. On failure show a distinct
  // "load failed" state (catalogError) instead of a silently empty
  // library — and never fall back to the demo list when Supabase is
  // configured, which would hide the DB state.
  useEffect(() => {
    if (!isSupabaseConfigured()) return
    let alive = true
    void (async () => {
      const { books, error } = await fetchBooksResult()
      if (!alive) return
      if (error) {
        setCatalogError(error)
        return
      }
      setCatalogError(null)
      setAllBooks(books.map(normalizeBook).filter((b): b is BookLike => b !== null))
    })()
    return () => {
      alive = false
    }
  }, [catalogAttempt])

  // Batch 2 — badges: check the six rules on every Dashboard visit;
  // newly earned badges show up in the BadgeGrid below.
  useEffect(() => {
    if (!user) return
    void checkAllBadges(user.id)
  }, [user?.id])

  // Referral: record a stashed invite code from /auth?ref=CODE (covers
  // the email-confirmation and Google OAuth round trips, which land
  // here), then load this user's code + stats for the section below.
  useEffect(() => {
    if (!user || !isSupabaseConfigured()) return
    let alive = true
    void (async () => {
      await maybeRecordPendingReferral(user.id)
      const [code, stats] = await Promise.all([
        fetchReferralCode(user.id),
        fetchReferralStats(user.id),
      ])
      if (!alive) return
      setRefCode(code)
      setRefStats(stats)
    })()
    return () => {
      alive = false
    }
  }, [user])

  // Quiz points (batch 4): best score per quiz, summed.
  useEffect(() => {
    let alive = true
    void fetchTotalPoints(user?.id ?? null).then((n) => {
      if (alive) setQuizPoints(n)
    })
    return () => {
      alive = false
    }
  }, [user?.id])

  // Cross-device sync: re-run on demand from the card, and show the
  // result. The App-level SyncOnLogin already ran once at sign-in; this
  // is the manual refresh + status display.
  const runSync = useCallback(async () => {
    if (!user) return
    setSyncState('syncing')
    try {
      const result = await syncAllOnLogin(user.id)
      if (result.theme) setTheme(result.theme)
      setSyncApplied(result.appliedRemote)
      setLastSyncedAt(result.lastSyncedAt)
    } catch {
      // Local state is untouched; the card just keeps the old time.
    } finally {
      setSyncState('done')
    }
  }, [user, setTheme])

  useEffect(() => {
    if (!user) return
    // Show the stored time immediately; the App-level sync already ran.
    setLastSyncedAt(readLocalUserState()?.updated_at ?? null)
  }, [user])

  // Focus minutes this week (batch 3, feature 2).
  useEffect(() => {
    let cancelled = false
    void getFocusMinutesThisWeek(user?.id ?? null).then((m) => {
      if (!cancelled) setFocusMinutesWeek(m)
    })
    return () => {
      cancelled = true
    }
  }, [user?.id])

  useEffect(() => {
    if (!user || !isSupabaseConfigured()) return
    let alive = true
    ;(async () => {
      // Progress + bookmarks first — the page never waits on premium.
      try {
        const [progRes, bmRes] = await Promise.all([
          supabase
            .from('reading_progress')
            .select('book_id, pct, page, updated_at')
            .eq('user_id', user.id),
          supabase.from('bookmarks').select('book_id').eq('user_id', user.id),
        ])
        if (!alive) return
        // reading_progress.book_id is a books UUID in Supabase; map it to a
        // slug through the books table when the ids do not match demo slugs.
        const progRows = (progRes.data ?? []) as Array<{
          book_id: string
          pct: number
          page: number
          updated_at: string
        }>
        let slugById = new Map<string, string>()
        if (progRows.length > 0) {
          const { data: booksData } = await supabase
            .from('books')
            .select('id, slug')
            // Trash (soft delete): progress on a trashed book maps to
            // nothing, so the memos below drop it (they filter against
            // the live BOOK_BY_SLUG as well).
            .is('deleted_at', null)
            .in(
              'id',
              progRows.map((r) => r.book_id),
            )
          slugById = new Map(
            ((booksData ?? []) as Array<{ id: string; slug: string }>).map((b) => [b.id, b.slug]),
          )
        }
        if (!alive) return
        // Rows are stored unfiltered here; the progress/bookmark memos
        // below filter them against the live BOOK_BY_SLUG, so rows for
        // books that load a moment later are not dropped.
        setRemoteProgress(
          progRows.map((r) => ({
            slug: slugById.get(r.book_id) ?? r.book_id,
            pct: pctTo100(Number(r.pct ?? 0)),
            page: Number(r.page ?? 0) || 0,
            updatedAt: r.updated_at,
          })),
        )
        const bmRows = (bmRes.data ?? []) as Array<{ book_id: string }>
        let bmSlugById = slugById
        const unknownBm = bmRows.map((r) => r.book_id).filter((id) => !bmSlugById.has(id))
        if (unknownBm.length > 0) {
          const { data: booksData } = await supabase
            .from('books')
            .select('id, slug')
            // Trash (soft delete): bookmarks of trashed books map to
            // nothing (see the progress mapping above).
            .is('deleted_at', null)
            .in('id', unknownBm)
          const extra = new Map(
            ((booksData ?? []) as Array<{ id: string; slug: string }>).map((b) => [b.id, b.slug]),
          )
          bmSlugById = new Map([...slugById, ...extra])
        }
        setRemoteBookmarks(bmRows.map((r) => bmSlugById.get(r.book_id) ?? r.book_id))
      } catch {
        // Offline / Supabase unreachable: local data below still renders.
      }
      // B3: the premium check runs independently, AFTER progress and
      // bookmarks have rendered — verify-premium is undeployed (404),
      // so it must never block the page. A failure here only leaves
      // the membership card on the free plan.
      try {
        const premRes = await supabase.functions.invoke('verify-premium')
        if (!alive) return
        const premData = premRes.data as { plan?: string | null; validUntil?: string | null } | null
        if (premData) {
          setMembership({
            plan: premData.plan ?? null,
            validUntil: premData.validUntil ?? null,
          })
        }
      } catch {
        /* membership stays on the free plan */
      }
    })()
    return () => {
      alive = false
    }
  }, [user])

  // Merge: newest wins per book (B10) — a stale online row must not
  // overwrite newer offline progress. Local fills books with no
  // remote row at all.
  const progress: ProgressRow[] = useMemo(() => {
    const bySlug = new Map<string, ProgressRow>()
    Object.entries(localProgress).forEach(([slug, p]) => {
      if (!BOOK_BY_SLUG.has(slug)) return
      bySlug.set(slug, {
        slug,
        pct: pctTo100(Number(p.pct ?? 0)),
        page: Number(p.page ?? 0) || 0,
        updatedAt: p.updatedAt ?? new Date().toISOString(),
      })
    })
    remoteProgress.forEach((r) => {
      if (!BOOK_BY_SLUG.has(r.slug)) return
      const cur = bySlug.get(r.slug)
      if (!cur || new Date(r.updatedAt).getTime() >= new Date(cur.updatedAt).getTime()) {
        bySlug.set(r.slug, r)
      }
    })
    return [...bySlug.values()].sort((a, b) => +new Date(b.updatedAt) - +new Date(a.updatedAt))
  }, [localProgress, remoteProgress, BOOK_BY_SLUG])

  const bookmarkSlugs = useMemo(() => {
    const set = new Set<string>([...localBookmarks, ...remoteBookmarks])
    return [...set].filter((s) => BOOK_BY_SLUG.has(s))
  }, [localBookmarks, remoteBookmarks, BOOK_BY_SLUG])

  const inProgress = progress.filter((p) => p.pct < 99)
  const finished = progress.filter((p) => p.pct >= 99)
  const history = progress.slice(0, 10)

  const pagesRead = progress.reduce((sum, p) => {
    const book = BOOK_BY_SLUG.get(p.slug)
    return sum + (book ? (p.pct / 100) * book.pages : 0)
  }, 0)
  // Time is an estimate — MINUTES_PER_PAGE minutes per page, the same
  // constant the Reading Stats section and Home use (see
  // src/lib/readingStats.ts). Never hardcode a different rate here.
  const minutesRead = Math.round(pagesRead * MINUTES_PER_PAGE)

  const streak = useMemo(() => {
    const days = new Set(progress.map((p) => dayKey(new Date(p.updatedAt))))
    let n = 0
    const d = new Date()
    if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1)
    while (days.has(dayKey(d))) {
      n += 1
      d.setDate(d.getDate() - 1)
    }
    return n
  }, [progress])

  const week = useMemo(() => {
    const counts = new Array<number>(7).fill(0)
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    progress.forEach((p) => {
      const d = new Date(p.updatedAt)
      d.setHours(0, 0, 0, 0)
      const diff = Math.round((today.getTime() - d.getTime()) / 86400000)
      if (diff >= 0 && diff < 7) counts[6 - diff] += 1
    })
    const labels: string[] = []
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today)
      d.setDate(d.getDate() - i)
      labels.push(BN_DAYS[d.getDay()])
    }
    return { counts, labels, max: Math.max(1, ...counts) }
  }, [progress])

  async function saveDisplayName() {
    if (!user || !isSupabaseConfigured()) return
    const name = displayName.trim()
    if (name.length < 2) {
      setNameMsg(tx('nameTooShort', 'নাম কমপক্ষে ২ অক্ষরের হতে হবে।'))
      setNameMsgKind('error')
      return
    }
    setSavingName(true)
    setNameMsg(null)
    setNameMsgKind(null)
    const { error } = await supabase
      .from('profiles')
      .update({ display_name: name })
      .eq('id', user.id)
    setSavingName(false)
    if (error) {
      // C6: failure shows red, success shows green (see the render below).
      setNameMsg(tx('saveFailed', 'সংরক্ষণ হয়নি — আবার চেষ্টা করুন।'))
      setNameMsgKind('error')
    } else {
      setNameMsg(tx('saved', 'সংরক্ষণ হয়েছে।'))
      setNameMsgKind('ok')
      await refreshProfile()
    }
  }

  async function toggleShareActivity(next: boolean) {
    setShareActivity(next)
    setShareMsg(null)
    if (!user || !isSupabaseConfigured()) return
    const { error } = await supabase
      .from('profiles')
      .update({ share_activity: next })
      .eq('id', user.id)
    if (error) {
      // C2: a failed toggle reverts AND shows an error — never silently.
      setShareActivity(!next)
      setShareMsg(tx('shareFailed', 'শেয়ার সেটিংস সংরক্ষণ হয়নি — আবার চেষ্টা করুন।'))
    } else {
      await refreshProfile()
    }
  }

  async function copyInviteLink() {
    if (!refCode) return
    try {
      await navigator.clipboard.writeText(inviteLinkFor(refCode))
    } catch {
      // Clipboard unavailable — the link is still shown on screen.
    }
    setLinkCopied(true)
    window.setTimeout(() => setLinkCopied(false), 2000)
  }

  async function handleLogout() {
    await signOut()
    navigate('/')
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-16 text-center text-mut">
        {tx('loading', 'লোড হচ্ছে…')}
      </div>
    )
  }

  const librarySlugs = [...new Set([...bookmarkSlugs, ...inProgress.map((p) => p.slug)])]

  // Per-theme dashboard layout (presentation only): editorial = serif
  // headings, warm panels with gold rules; minimal = flat white cards,
  // sans headings; library = dense 4-column library grid, compact rows;
  // ivory = default glass cards.
  const titleCls =
    theme === 'minimal' || theme === 'library'
      ? 'text-2xl font-bold sm:text-3xl'
      : 'font-serif text-2xl font-bold sm:text-3xl'
  const statCls =
    theme === 'editorial'
      ? 'rounded-2xl border border-[#e6d9ba] border-t-2 border-t-gold bg-[#fffaf0] p-4 text-center'
      : theme === 'minimal'
        ? 'rounded-2xl border border-line bg-white p-4 text-center'
        : theme === 'library'
          ? 'rounded-xl border border-line bg-white p-3 text-center'
          : 'card p-4 text-center'
  const panelCls =
    theme === 'editorial'
      ? 'rounded-2xl border border-[#e6d9ba] bg-[#fffaf0] p-5'
      : theme === 'minimal'
        ? 'rounded-2xl border border-line bg-white p-5'
        : theme === 'library'
          ? 'rounded-xl border border-line bg-white p-4'
          : 'card p-5'
  const libGridCls =
    theme === 'library'
      ? 'mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4'
      : theme === 'editorial'
        ? 'mt-3 grid grid-cols-2 gap-4 sm:grid-cols-3'
        : 'mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3'
  const libCardCls =
    theme === 'editorial'
      ? 'overflow-hidden rounded-2xl border border-[#e6d9ba] bg-[#fffaf0]'
      : theme === 'minimal'
        ? 'overflow-hidden rounded-2xl border border-line bg-white'
        : theme === 'library'
          ? 'overflow-hidden rounded-xl border border-line bg-white'
          : 'card overflow-hidden'
  const listWrapCls =
    theme === 'editorial'
      ? 'mt-3 divide-y divide-[#e6d9ba] rounded-xl border border-[#e6d9ba] bg-[#fffaf0]'
      : theme === 'minimal'
        ? 'mt-3 divide-y divide-line rounded-xl border border-line bg-white'
        : theme === 'library'
          ? 'mt-3 divide-y divide-line rounded-lg border border-line bg-white'
          : 'mt-3 divide-y divide-line rounded-xl border border-line bg-glass'
  const chartCls =
    theme === 'editorial'
      ? 'mt-3 flex items-end justify-around gap-2 rounded-2xl border border-[#e6d9ba] bg-[#fffaf0] p-4'
      : theme === 'minimal'
        ? 'mt-3 flex items-end justify-around gap-2 rounded-2xl border border-line bg-white p-4'
        : theme === 'library'
          ? 'mt-3 flex items-end justify-around gap-2 rounded-xl border border-line bg-white p-4'
          : 'card mt-3 flex items-end justify-around gap-2 p-4'

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className={titleCls}>
        {tx('dashboard', 'ড্যাশবোর্ড')}
      </h1>
      <p className="mt-1 text-sm text-mut">
        {user
          ? `${tx('welcomeBack', 'স্বাগতম')}${profile?.display_name ? `, ${profile.display_name}` : ''} — ${tx('dashSub', 'আপনার পড়ার যাত্রা এক নজরে।')}`
          : tx('guestSub', 'লগইন ছাড়াই আপনার ডিভাইসের পড়ার তথ্য দেখছেন।')}
      </p>

      {!user && (
        <div className={`${panelCls} mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between`}>
          <div>
            <h2 className="font-semibold">{tx('signInPrompt', 'লগইন করে আপনার লাইব্রেরি সিঙ্ক করুন')}</h2>
            <p className="text-sm text-mut">
              {tx(
                'signInPromptSub',
                'বুকমার্ক, অগ্রগতি আর নোট সব ডিভাইসে একসাথে থাকবে।',
              )}
            </p>
          </div>
          <Link to="/auth" className="btn btn-primary shrink-0">
            {tx('signIn', 'লগইন করুন')}
          </Link>
        </div>
      )}

      {/* Stats */}
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className={statCls}>
          <div className="text-2xl font-bold text-acc">{finished.length}</div>
          <div className="text-xs text-mut">{tx('booksFinished', 'বই শেষ')}</div>
        </div>
        <div className={statCls}>
          <div className="text-2xl font-bold text-acc">~{minutesRead}</div>
          <div className="text-xs text-mut">{tx('minutesRead', 'মিনিট পড়া')}</div>
        </div>
        <div className={statCls}>
          <div className="text-2xl font-bold text-acc">
            {streak} {tx('days', 'দিন')}
          </div>
          <div className="text-xs text-mut">{tx('streak', 'টানা পড়া')}</div>
        </div>
        <div className={statCls}>
          <div className="text-2xl font-bold text-acc">{quizPoints}</div>
          <div className="text-xs text-mut">{tx('quizTotalPoints', 'কুইজ পয়েন্ট')}</div>
        </div>
        <div className={statCls}>
          <div className="text-2xl font-bold text-acc">{focusMinutesWeek}</div>
          <div className="text-xs text-mut">{tx('focusMinutes', 'ফোকাস মিনিট')}</div>
        </div>
      </div>

      {/* Reading statistics — Batch 4 (A5: live DB books, not the demo list) */}
      <ReadingStats
        progress={progress}
        userId={user?.id ?? null}
        books={allBooks.map((b) => ({ id: b.slug, pages: b.pages, cat: b.cat, catEn: b.catEn }))}
      />

      {/* Quick links — new features: notes, clubs, become an author */}
      <div className="mt-6 flex flex-wrap gap-2">
        <Link to="/notes" className="btn-ghost !px-4 !py-2 text-sm">
          {tx('notesTitle', 'আমার নোট')}
        </Link>
        <Link to="/shelves" className="btn-ghost !px-4 !py-2 text-sm">
          {tx('shelvesTitle', 'আমার শেলফ')}
        </Link>
        <Link to="/clubs" className="btn-ghost !px-4 !py-2 text-sm">
          {tx('clubs', 'বুক ক্লাব')}
        </Link>
        <Link to="/author/apply" className="btn-ghost !px-4 !py-2 text-sm">
          {tx('authorApply', 'লেখক হোন')}
        </Link>
      </div>

      {/* Cross-device sync (batch 3, feature 1) */}
      <section className="mt-8 rounded-2xl border border-line bg-card p-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="min-w-0 text-lg font-bold">{tx('syncTitle', 'সব ডিভাইসে সিঙ্ক')}</h2>
          {user && (
            <button
              type="button"
              onClick={() => void runSync()}
              disabled={syncState === 'syncing'}
              className="shrink-0 rounded-full bg-ink px-4 py-1.5 text-sm font-medium text-white disabled:opacity-50"
            >
              {tx('syncNow', 'এখনই সিঙ্ক করো')}
            </button>
          )}
        </div>
        <p className="mt-1 text-sm text-mut">
          {!user
            ? tx('syncSignedOut', 'সিঙ্ক বন্ধ আছে — লগইন করো')
            : syncState === 'syncing'
              ? tx('syncSyncing', 'সব ডিভাইসে সিঙ্ক হচ্ছে…')
              : syncApplied
                ? tx('syncApplied', 'অন্য ডিভাইসের পড়া এনে দেওয়া হয়েছে')
                : tx('syncDone', 'সব ডিভাইসে সিঙ্ক হয়েছে')}
        </p>
        {user && lastSyncedAt && (
          <p className="mt-1 text-xs text-mut">
            {tx('syncLast', 'শেষ সিঙ্ক')}:{' '}
            {new Date(lastSyncedAt).toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-GB', {
              dateStyle: 'medium',
              timeStyle: 'short',
            })}
          </p>
        )}
        {!user && (
          <p className="mt-1 text-xs text-mut">
            {tx('syncResume', 'যেখানে থেমেছিলে, সেখান থেকে পড়ো')}
          </p>
        )}
      </section>

      <div className="mt-8 grid gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {/* My Library */}
          <h2 className="text-lg font-bold">{tx('myLibrary', 'আমার লাইব্রেরি')}</h2>
          {catalogError ? (
            <div className="mt-3 rounded-xl border border-red-300 bg-red-50 p-4">
              <p className="text-sm font-medium text-red-700">
                {tx('catalogFailed', 'বইয়ের তালিকা লোড হয়নি — ইন্টারনেট দেখে আবার চেষ্টা করুন।')}
              </p>
              <button
                type="button"
                className="btn btn-primary mt-3"
                onClick={() => setCatalogAttempt((a) => a + 1)}
              >
                {tx('retry', 'আবার চেষ্টা করুন')}
              </button>
            </div>
          ) : librarySlugs.length === 0 ? (
            <p className="mt-3 text-sm text-mut">
              {tx('noBooksYet', 'এখনো কোনো বই শুরু করেননি।')}{' '}
              <Link to="/library" className="text-acc hover:underline">
                {tx('browseBooks', 'বই দেখুন →')}
              </Link>
            </p>
          ) : (
            <div className={libGridCls}>
              {librarySlugs.map((slug) => {
                const book = BOOK_BY_SLUG.get(slug)
                if (!book) return null
                const p = progress.find((x) => x.slug === slug)
                return (
                  <Link key={slug} to={`/book/${slug}`} className={libCardCls}>
                    <div
                      className="flex h-28 items-center justify-center text-4xl text-white"
                      style={{ background: `linear-gradient(135deg, ${book.c1}, ${book.c2})` }}
                    >
                      {book.orn}
                    </div>
                    <div className="p-3">
                      <div className="truncate text-sm font-semibold">{book.title}</div>
                      <div className="truncate text-xs text-mut">{book.author}</div>
                      {p ? (
                        <div className="mt-2">
                          <div className="h-1.5 overflow-hidden rounded-full bg-line">
                            <div
                              className="h-full rounded-full bg-acc"
                              style={{ width: `${Math.round(p.pct)}%` }}
                            />
                          </div>
                          <div className="mt-1 text-xs text-mut">{Math.round(p.pct)}%</div>
                        </div>
                      ) : (
                        <div className="mt-2">
                          <span className="chip">{tx('bookmarked', 'বুকমার্ক করা')}</span>
                        </div>
                      )}
                    </div>
                  </Link>
                )
              })}
            </div>
          )}

          {/* Reading history */}
          <h2 className="mt-8 text-lg font-bold">{tx('history', 'পড়ার ইতিহাস')}</h2>
          {history.length === 0 ? (
            <p className="mt-3 text-sm text-mut">{tx('noHist', 'এখনো পড়ার ইতিহাস নেই।')}</p>
          ) : (
            <ul className={listWrapCls}>
              {history.map((p) => {
                const book = BOOK_BY_SLUG.get(p.slug)
                if (!book) return null
                const d = new Date(p.updatedAt)
                return (
                  <li key={p.slug} className="flex items-center justify-between gap-3 px-4 py-3">
                    <Link to={`/book/${p.slug}`} className="min-w-0">
                      <div className="truncate text-sm font-medium">{book.title}</div>
                      <div className="text-xs text-mut">
                        {d.toLocaleDateString('bn-BD', { day: 'numeric', month: 'short' })}
                      </div>
                    </Link>
                    <span className="shrink-0 text-sm font-semibold text-acc">
                      {Math.round(p.pct)}%
                    </span>
                  </li>
                )
              })}
            </ul>
          )}

          {/* Weekly chart */}
          <h2 className="mt-8 text-lg font-bold">{tx('weekly', 'এই সপ্তাহে')}</h2>
          <div className={chartCls}>
            {week.counts.map((c, i) => (
              <div key={i} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                <span className="text-xs font-semibold">{c}</span>
                <div
                  className="w-6 rounded-t-md bg-acc sm:w-8"
                  style={{ height: `${Math.max(6, Math.round((c / week.max) * 72))}px` }}
                />
                <span className="text-xs text-mut">{week.labels[i]}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-mut">
            {tx('weeklyNote', 'প্রতিদিন কয়টি বইয়ে অগ্রগতি হয়েছে।')}
          </p>

          {/* Batch 2 — what friends are reading */}
          <h2 className="mt-8 text-lg font-bold">{tx('dashActivity', 'বন্ধুরা কী পড়ছে')}</h2>
          <div className="mt-3">
            <ActivityFeed />
          </div>
        </div>

        <div>
          {/* Membership */}
          <div className={panelCls}>
            <h2 className="font-bold">{tx('membership', 'মেম্বারশিপ')}</h2>
            {user && isPremium ? (
              <div className="mt-3">
                <span className="chip bg-gold/15 text-gold">★ {tx('premium', 'প্রিমিয়াম')}</span>
                <p className="mt-3 text-sm">
                  {membership.plan && (
                    <>
                      {tx('plan', 'প্ল্যান')}:{' '}
                      <span className="font-semibold">{membership.plan}</span>
                      <br />
                    </>
                  )}
                  {membership.validUntil ? (
                    <>
                      {tx('validUntil', 'মেয়াদ')}:{' '}
                      {new Date(membership.validUntil).toLocaleDateString('bn-BD', {
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      })}
                    </>
                  ) : (
                    tx('lifetime', 'আজীবন — কোনো মেয়াদ নেই')
                  )}
                </p>
              </div>
            ) : (
              <div className="mt-3">
                <p className="text-sm text-mut">
                  {tx('freePlan', 'আপনি ফ্রি প্ল্যানে আছেন। প্রিমিয়ামে সব বই আনলক করুন।')}
                </p>
                <Link to="/premium" className="btn btn-gold mt-4 w-full">
                  {tx('upgrade', 'প্রিমিয়ামে আপগ্রেড করুন')}
                </Link>
              </div>
            )}
          </div>

          {/* Referral — Feature 6 */}
          {user && (
            <div className={`${panelCls} mt-4`}>
              <h2 className="font-bold">{tx('referralTitle', 'বন্ধুদের আমন্ত্রণ জানাও')}</h2>
              <p className="mt-1 text-sm text-mut">
                {tx(
                  'referralSub',
                  'তোমার লিংক দিয়ে বন্ধু যোগ দিলে আর প্রথম প্রিমিয়াম কিনলে তুমি পাবে ৭ দিনের ফ্রি প্রিমিয়াম।',
                )}
              </p>
              {refCode ? (
                <>
                  <div className="mt-3">
                    <div className="text-xs text-mut">
                      {tx('referralCode', 'তোমার রেফারেল কোড')}
                    </div>
                    <div className="mt-1 font-mono text-lg font-bold tracking-wider">
                      {refCode}
                    </div>
                  </div>
                  <div className="mt-3">
                    <div className="text-xs text-mut">
                      {tx('referralLink', 'আমন্ত্রণ লিংক')}
                    </div>
                    <div className="mt-1 break-all text-sm text-acc">
                      {inviteLinkFor(refCode)}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary mt-3 w-full"
                    onClick={() => void copyInviteLink()}
                  >
                    {linkCopied
                      ? tx('linkCopied', 'লিংক কপি হয়েছে')
                      : tx('copyLink', 'লিংক কপি করো')}
                  </button>
                  <div className="mt-4 grid grid-cols-2 gap-3 text-center">
                    <div>
                      <div className="text-xl font-bold text-acc">{refStats.joined}</div>
                      <div className="text-xs text-mut">
                        {tx('referralFriends', 'যোগ দেওয়া বন্ধু')}
                      </div>
                    </div>
                    <div>
                      <div className="text-xl font-bold text-acc">{refStats.rewarded}</div>
                      <div className="text-xs text-mut">
                        {tx('referralRewards', 'পাওয়া পুরস্কার')}
                      </div>
                    </div>
                  </div>
                  <p className="mt-3 text-xs text-mut">
                    {tx(
                      'referralRewardNote',
                      'প্রতি বন্ধুর প্রথম প্রিমিয়াম কেনায় তুমি পাবে ৭ দিনের ফ্রি প্রিমিয়াম।',
                    )}
                  </p>
                </>
              ) : (
                <p className="mt-3 text-sm text-mut">
                  {tx(
                    'referralDemo',
                    'ডেমো মোড — রেফারেল শুধু লগইন করে Supabase চালু থাকলে কাজ করে।',
                  )}
                </p>
              )}
            </div>
          )}

          {/* Profile settings */}
          {user && (
            <div className={`${panelCls} mt-4`}>
              <h2 className="font-bold">{tx('profileSettings', 'প্রোফাইল সেটিংস')}</h2>
              <p className="mt-1 break-all text-xs text-mut">{user.email}</p>
              {profile && (
                <p className="mt-1 text-xs text-mut">
                  {tx('roleLabel', 'ভূমিকা')}:{' '}
                  {profile.role === 'admin' ? tx('roleAdmin', 'অ্যাডমিন') : tx('roleUser', 'ব্যবহারকারী')}
                </p>
              )}
              {profile?.role === 'admin' && (
                <p className="mt-2">
                  <Link to="/admin" className="text-sm text-acc hover:underline">
                    {tx('adminPanel', 'অ্যাডমিন প্যানেল →')}
                  </Link>
                </p>
              )}
              <label htmlFor="dash-name" className="mb-1 mt-4 block text-sm font-medium">
                {tx('displayName', 'নাম')}
              </label>
              <input
                id="dash-name"
                className="input w-full"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={tx('namePh', 'আপনার নাম')}
              />
              <button
                type="button"
                className="btn btn-primary mt-3 w-full"
                onClick={saveDisplayName}
                disabled={savingName || !isSupabaseConfigured()}
              >
                {savingName ? tx('saving', 'সংরক্ষণ হচ্ছে…') : tx('save', 'সংরক্ষণ করুন')}
              </button>
              {!isSupabaseConfigured() && (
                <p className="mt-2 text-xs text-mut">
                  {tx('demoNoSave', 'ডেমো মোড — প্রোফাইল সংরক্ষণ বন্ধ আছে।')}
                </p>
              )}
              {nameMsg && (
                <p
                  className={`mt-2 text-sm ${nameMsgKind === 'error' ? 'text-red-600' : 'text-green-600'}`}
                >
                  {nameMsg}
                </p>
              )}
              <label className="mt-4 flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={shareActivity}
                  onChange={(e) => void toggleShareActivity(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0"
                />
                <span>
                  <span className="block font-medium">
                    {tx('shareActivity', 'আমার অ্যাক্টিভিটি শেয়ার করো')}
                  </span>
                  <span className="block text-xs text-mut">
                    {tx(
                      'shareActivitySub',
                      'বন্ধুরা তোমার পড়ার খবর দেখতে পারবে। বন্ধ করলে তোমার খবর আর কারো ফিডে যাবে না।',
                    )}
                  </span>
                </span>
              </label>
              {shareMsg && <p className="mt-2 text-sm text-red-600">{shareMsg}</p>}
              <button
                type="button"
                className="btn-ghost mt-4 w-full text-red-600"
                onClick={() => void handleLogout()}
              >
                {tx('logOut', 'লগ আউট')}
              </button>
            </div>
          )}

          {/* Batch 2 — family plan */}
          {user && (
            <div className={`${panelCls} mt-4`}>
              <h2 className="font-bold">{tx('famTitle', 'পরিবার প্ল্যান')}</h2>
              <p className="mt-1 text-sm text-mut">
                {tx('famSub', 'তুমি + ৩ জন — পরিবারের সবাই প্রিমিয়াম পাবে।')}
              </p>
              <div className="mt-3">
                <FamilySection />
              </div>
            </div>
          )}

          {/* Batch 2 — badges */}
          <div className={`${panelCls} mt-4`}>
            <h2 className="font-bold">{tx('dashBadges', 'আমার ব্যাজ')}</h2>
            <div className="mt-3">
              <BadgeGrid />
            </div>
          </div>

          {/* Batch 2 — follow friends */}
          {user && (
            <div className={`${panelCls} mt-4`}>
              <h2 className="font-bold">{tx('followTitle', 'বন্ধুদের ফলো করো')}</h2>
              <div className="mt-3">
                <FollowSearch />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
