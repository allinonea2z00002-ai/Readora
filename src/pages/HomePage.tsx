import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BOOKS } from '../data/books'
import type { Book } from '../data/books'
import { fetchBooksResult, bookByIdFrom, requestBookAudioUrl, bookGenres, bookMatchesCategory } from '../lib/catalog'
import { isSupabaseConfigured } from '../lib/supabase'
import { useApp } from '../contexts/AppContext'
import { useAuth } from '../contexts/AuthContext'
import { getRecommendations } from '../lib/recommendations'
import { bnDigits, formatMinutes, minutesLeft } from '../lib/format'
import { getAllProgress } from '../lib/store'
import { MINUTES_PER_PAGE } from '../lib/readingStats'
import BookCard from '../components/BookCard'
import BookCover from '../components/BookCover'
import AudioPlayer from '../components/AudioPlayer'
import ChildrenSection from '../components/ChildrenSection'
import SectionHeader from '../components/SectionHeader'
import StatCard from '../components/StatCard'
import EmptyState from '../components/EmptyState'
import { BookIcon, EditorialArt, FlameIcon, MinimalArt, StarIcon, UsersIcon } from '../components/ThemeArt'

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

function dayKeyLocal(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

type Tier = 'all' | 'free' | 'premium'
type Format = 'all' | 'PDF' | 'EPUB'
type LangFilter = 'all' | 'bn' | 'en'
type Sort = 'new' | 'pop' | 'rate'

export default function HomePage() {
  const { t, lang, theme } = useApp()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [cat, setCat] = useState('all')

  // Library-theme home state: the home IS the library (search + 5 filters).
  const [q, setQ] = useState('')
  const [tier, setTier] = useState<Tier>('all')
  const [format, setFormat] = useState<Format>('all')
  const [langFilter, setLangFilter] = useState<LangFilter>('all')
  const [libCategory, setLibCategory] = useState('all')
  const [sort, setSort] = useState<Sort>('new')

  // Catalog comes from Supabase when configured (src/lib/catalog.ts);
  // the hardcoded list is only the offline fallback while unconfigured.
  const [books, setBooks] = useState<Book[]>(() =>
    isSupabaseConfigured() ? [] : [...BOOKS],
  )
  const [loading, setLoading] = useState(isSupabaseConfigured())
  // C7: a failed catalog load shows a distinct error state, not a
  // silently empty store.
  const [catalogError, setCatalogError] = useState<string | null>(null)
  const [loadAttempt, setLoadAttempt] = useState(0)
  // Batch 2 — "তোমার জন্য" recommendations (rule-based similarity
  // scoring, NOT a real AI model) + children's books.
  const [recs, setRecs] = useState<Book[]>([])

  useEffect(() => {
    if (!isSupabaseConfigured()) return
    let alive = true
    void fetchBooksResult().then(({ books: b, error }) => {
      if (!alive) return
      if (error) {
        setCatalogError(error)
        setBooks([])
      } else {
        setCatalogError(null)
        setBooks(b)
      }
      setLoading(false)
    })
    return () => {
      alive = false
    }
  }, [loadAttempt])

  const cats = useMemo(() => {
    const seen = new Set<string>()
    const list: string[] = ['all']
    for (const b of books) {
      // Multi-genre (020): every genre of every book gets a chip, so a
      // book shows up under each of its genres.
      for (const c of bookGenres(b, lang)) {
        if (!seen.has(c)) {
          seen.add(c)
          list.push(c)
        }
      }
    }
    return list
  }, [lang, books])

  const list = useMemo(
    () => books.filter((b) => bookMatchesCategory(b, cat, lang)),
    [cat, lang, books],
  )

  const libList = useMemo(() => {
    const query = q.trim().toLowerCase()
    const filtered = books.filter((b) => {
      if (tier !== 'all' && b.tier !== tier) return false
      if (format !== 'all' && b.format !== format) return false
      if (langFilter !== 'all' && b.lang !== langFilter) return false
      if (!bookMatchesCategory(b, libCategory, lang)) return false
      if (query && !b.title.toLowerCase().includes(query) && !b.author.toLowerCase().includes(query)) return false
      return true
    })
    if (sort === 'new') filtered.sort((a, b) => b.year - a.year || b.trend - a.trend)
    if (sort === 'pop') filtered.sort((a, b) => b.rc - a.rc)
    if (sort === 'rate') filtered.sort((a, b) => b.rating - a.rating)
    return filtered
  }, [q, tier, format, langFilter, libCategory, sort, lang, books])

  useEffect(() => {
    if (books.length === 0) {
      setRecs([])
      return
    }
    let alive = true
    void getRecommendations(user?.id ?? null, books).then((r) => {
      if (alive) setRecs(r.map((x) => x.book))
    })
    return () => {
      alive = false
    }
  }, [books, user?.id])

  const kids = useMemo(
    () => books.filter((b) => b.isChildren === true),
    [books],
  )

  // Audio player (batch 2): the first book that has an audio file gets
  // its player on the home page. The raw audio path is never played —
  // requestBookAudioUrl signs it server-side first. No audio books in
  // the seed data yet, so this stays hidden until one is uploaded.
  const [homeAudio, setHomeAudio] = useState<{ book: Book; url: string } | null>(null)
  useEffect(() => {
    const first = books.find((b) => b.audioUrl)
    if (!first) {
      setHomeAudio(null)
      return
    }
    let alive = true
    void requestBookAudioUrl(first.id).then(({ url }) => {
      if (alive) setHomeAudio(url ? { book: first, url } : null)
    })
    return () => {
      alive = false
    }
  }, [books])

  const featured = books.filter((b) => b.featured)
  const trending = useMemo(() => [...books].sort((a, b) => b.trend - a.trend).slice(0, 8), [books])
  const topRated = useMemo(() => [...books].sort((a, b) => b.rating - a.rating).slice(0, 8), [books])

  const cont = useMemo(() => {
    const all = getAllProgress()
    return Object.entries(all)
      .map(([id, p]) => ({ b: bookByIdFrom(books, id), p }))
      .filter((x): x is { b: NonNullable<ReturnType<typeof bookByIdFrom>>; p: (typeof all)[string] } => Boolean(x.b))
      .sort((a, b) => (b.p.ts ?? 0) - (a.p.ts ?? 0))
      .slice(0, 3)
  }, [books])

  // B7 — weekly stats come from REAL reading data, never hardcoded
  // numbers. Minutes per day = pages read (current pct x page count,
  // MINUTES_PER_PAGE per page) attributed to the day of the book's
  // latest recorded activity — the same honest last-touch attribution
  // src/lib/readingStats.ts documents. No progress yet means all
  // zeroes: the chart shows 0, it never invents 330 minutes. The
  // streak counts consecutive days with any recorded activity.
  const weekData = useMemo(() => {
    const minutes = new Array<number>(7).fill(0)
    const labels: string[] = []
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today)
      d.setDate(d.getDate() - i)
      labels.push(t(DAY_KEYS[d.getDay()]))
    }
    const all = getAllProgress()
    for (const [id, p] of Object.entries(all)) {
      const book = bookByIdFrom(books, id)
      if (!book || !(book.pages > 0) || !p.ts) continue
      const d = new Date(p.ts)
      d.setHours(0, 0, 0, 0)
      const diff = Math.round((today.getTime() - d.getTime()) / 86400000)
      if (diff >= 0 && diff < 7) {
        minutes[6 - diff] += Math.round(
          (Number(p.pct) || 0) * book.pages * MINUTES_PER_PAGE,
        )
      }
    }
    return {
      minutes,
      labels,
      total: minutes.reduce((a, b) => a + b, 0),
      max: Math.max(1, ...minutes),
    }
  }, [books, t])

  const streakDays = useMemo(() => {
    const days = new Set(
      Object.values(getAllProgress())
        .filter((p) => p.ts)
        .map((p) => dayKeyLocal(new Date(p.ts as number))),
    )
    let n = 0
    const d = new Date()
    if (!days.has(dayKeyLocal(d))) d.setDate(d.getDate() - 1)
    while (days.has(dayKeyLocal(d))) {
      n += 1
      d.setDate(d.getDate() - 1)
    }
    return n
  }, [])

  const finished = Object.values(getAllProgress()).filter((p) => p.pct >= 0.98).length
  const days = weekData.labels

  const selectCls =
    'w-full rounded-xl border border-line bg-input px-3 py-2 text-sm text-ink outline-none focus:border-acc'

  const hero = () => {
    if (theme === 'editorial') {
      return (
        <section className="hero-ed">
          <div>
            <div className="ed-kicker">✦ {t('edKicker')}</div>
            <h1 dangerouslySetInnerHTML={{ __html: t('heroTitleEd') }} />
            <p>{t('heroSubEd')}</p>
            <div className="flex flex-wrap gap-3">
              <button type="button" className="btn-primary" onClick={() => navigate('/library')}>
                {t('startReadEd')} →
              </button>
              <button type="button" className="btn-ghost" onClick={() => navigate('/premium')}>
                {t('viewPrem')}
              </button>
            </div>
            <div className="hero-stats">
              <div>
                <b>{t('statBooks')}</b>
                <span>{t('books')}</span>
              </div>
              <div>
                <b>{t('statCats')}</b>
                <span>{t('sections')}</span>
              </div>
              <div>
                <b>{t('statRateStar')}</b>
                <span>{t('avgRating')}</span>
              </div>
            </div>
          </div>
          <div className="hed-art">
            <EditorialArt />
          </div>
        </section>
      )
    }
    if (theme === 'minimal') {
      return (
        <>
          <section className="hero-min">
            <div>
              <span className="min-badge">✦ {t('heroBadgeMin')}</span>
              <h1 dangerouslySetInnerHTML={{ __html: t('heroTitleMin') }} />
              <p>{t('heroSubMin')}</p>
              <div className="flex flex-wrap gap-3">
                <button type="button" className="btn-primary" onClick={() => navigate('/library')}>
                  {t('findBooks')} →
                </button>
                <button type="button" className="btn-ghost" onClick={() => navigate('/premium')}>
                  {t('viewPrem')}
                </button>
              </div>
            </div>
            <div className="hmin-art">
              <MinimalArt />
            </div>
          </section>
          <div className="min-stats">
            <div className="min-stat">
              <span className="ic">
                <BookIcon />
              </span>
              <div>
                <b>{t('statBooks')}</b>
                <span>{t('books')}</span>
              </div>
            </div>
            <div className="min-stat">
              <span className="ic">
                <UsersIcon />
              </span>
              <div>
                <b>{t('statCats')}</b>
                <span>{t('sections')}</span>
              </div>
            </div>
            <div className="min-stat">
              <span className="ic">
                <StarIcon />
              </span>
              <div>
                <b>{t('statRate')}</b>
                <span>{t('ratingShort')}</span>
              </div>
            </div>
          </div>
          <SectionHeader title={t('streakTitle')} />
          <div className="streak">
            <span className="flame">
              <FlameIcon />
            </span>
            <div className="min-w-0 flex-1">
              <h3>{t('streakTitle')}</h3>
              <div className="days text-acc">
                {lang === 'bn' ? bnDigits(streakDays) : streakDays} {t('day')}
              </div>
              <p className="m-0 text-xs text-mut">{t('streakKeep')}</p>
            </div>
            <div className="sbars" aria-hidden="true">
              {weekData.minutes.map((v, i) => (
                <i key={i} style={{ height: Math.max(7, Math.round((v / weekData.max) * 36)) }} />
              ))}
            </div>
            <button type="button" className="btn-primary !px-4 !py-2 text-sm" onClick={() => navigate('/library')}>
              {t('readToday')} →
            </button>
          </div>
        </>
      )
    }
    if (theme === 'library') {
      return (
        <section className="lib-panel">
          <h1>{t('libTitle')}</h1>
          <p className="lib-page-sub">{t('libWelcomeSub')}</p>
          <div className="relative">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-mut" aria-hidden="true">
              ⌕
            </span>
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('searchPh')}
              className="input !pl-10"
              aria-label={t('searchPh')}
            />
          </div>
          <div className="fgrid-lib5 mt-3">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-mut">{t('fAccess')}</span>
              <select value={tier} onChange={(e) => setTier(e.target.value as Tier)} className={selectCls}>
                <option value="all">{t('optAll')}</option>
                <option value="free">{t('optFree')}</option>
                <option value="premium">{t('optPrem')}</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-mut">{t('fFormat')}</span>
              <select value={format} onChange={(e) => setFormat(e.target.value as Format)} className={selectCls}>
                <option value="all">{t('optAll')}</option>
                <option value="PDF">PDF</option>
                <option value="EPUB">EPUB</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-mut">{t('fLang')}</span>
              <select value={langFilter} onChange={(e) => setLangFilter(e.target.value as LangFilter)} className={selectCls}>
                <option value="all">{t('optAll')}</option>
                <option value="bn">{t('bnLang')}</option>
                <option value="en">{t('enLang')}</option>
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-mut">{t('fCat')}</span>
              <select value={libCategory} onChange={(e) => setLibCategory(e.target.value)} className={selectCls}>
                {cats.map((c) => (
                  <option key={c} value={c}>
                    {c === 'all' ? t('optAll') : c}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-mut">{t('fSort')}</span>
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={selectCls}>
                <option value="new">{t('sortNew')}</option>
                <option value="pop">{t('sortPop')}</option>
                <option value="rate">{t('sortRate')}</option>
              </select>
            </label>
          </div>
        </section>
      )
    }
    return (
      <section className="card px-6 py-8 md:px-10 md:py-10">
        <h1
          className="font-serif text-3xl font-bold leading-snug text-ink md:text-[42px]"
          dangerouslySetInnerHTML={{ __html: t('heroTitle') }}
        />
        <p className="mt-3 max-w-xl text-[15px] text-ink2">{t('heroSub')}</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" className="btn-primary" onClick={() => navigate('/library')}>
            {t('startReading')}
          </button>
          <button type="button" className="btn-ghost" onClick={() => navigate('/premium')}>
            {t('premium')} ✦
          </button>
        </div>
        <div className="mt-7 flex gap-8 border-t border-line pt-5">
          <div>
            <b className="font-serif text-xl">{lang === 'bn' ? bnDigits(books.length) : books.length}</b>
            <span className="block text-xs text-mut">{t('books')}</span>
          </div>
          <div>
            <b className="font-serif text-xl">{lang === 'bn' ? '১৪' : '14'}</b>
            <span className="block text-xs text-mut">{t('authors')}</span>
          </div>
          <div>
            <b className="font-serif text-xl">
              {lang === 'bn' ? bnDigits(books.filter((b) => b.tier === 'free').length) : books.filter((b) => b.tier === 'free').length}
            </b>
            <span className="block text-xs text-mut">{t('freeBooks')}</span>
          </div>
        </div>
      </section>
    )
  }

  // Catalog still loading from Supabase — the page previously rendered
  // synchronously from the hardcoded list, so this state is new.
  if (loading) {
    return <div className="py-16 text-center text-mut">{t('loading')}</div>
  }

  // C7: the catalog failed to load — say so and offer a retry instead
  // of showing an empty store as if there were no books.
  if (catalogError && books.length === 0) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm font-medium text-red-600">
          বইয়ের তালিকা লোড হয়নি — ইন্টারনেট দেখে আবার চেষ্টা করুন।
        </p>
        <button
          type="button"
          className="btn btn-primary mt-4"
          onClick={() => {
            setLoading(true)
            setLoadAttempt((a) => a + 1)
          }}
        >
          আবার চেষ্টা করুন
        </button>
      </div>
    )
  }

  const rowTitle = theme === 'editorial' ? t('popular') : theme === 'minimal' ? t('bestBooks') : t('featured')
  const rowList = theme === 'editorial' ? trending : theme === 'minimal' ? topRated : featured

  // Per-theme continue-reading row: editorial = warm magazine panel,
  // minimal = flat white row, library = dense compact row, ivory = glass card.
  const contCls =
    theme === 'editorial'
      ? 'flex items-center gap-4 rounded-[14px] border border-[#e6d9ba] bg-[#fffaf0] p-3 shadow-[0_6px_18px_rgba(90,70,25,0.10)] transition-transform hover:-translate-y-0.5'
      : theme === 'minimal'
        ? 'flex items-center gap-4 rounded-2xl border border-line bg-white p-3 transition-transform hover:-translate-y-0.5'
        : theme === 'library'
          ? 'flex items-center gap-3 rounded-xl border border-line bg-white p-2.5 transition-transform hover:-translate-y-0.5'
          : 'card flex items-center gap-4 p-3 transition-transform hover:-translate-y-0.5'
  const contTitleCls =
    theme === 'minimal' || theme === 'library'
      ? 'truncate text-base font-bold'
      : 'truncate font-serif text-base font-bold'
  const gridCls =
    theme === 'library'
      ? 'mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5'
      : theme === 'editorial'
        ? 'mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4'
        : 'mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4'

  // Minimal Library theme: the home IS the library.
  if (theme === 'library') {
    return (
      <div>
        {hero()}

        <p className="res-count">
          {lang === 'bn' ? bnDigits(libList.length) : libList.length} {t('results')}
        </p>

        {libList.length === 0 ? (
          <EmptyState title={t('noResults')} sub={t('noResultsSub')} />
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            {libList.map((b) => (
              <BookCard key={b.id} book={b} />
            ))}
          </div>
        )}

        {cont.length > 0 && (
          <>
            <SectionHeader title={t('continueReading')} />
            <div className="space-y-2">
              {cont.map(({ b, p }) => (
                <Link key={b.id} to={`/read/${b.id}`} className={contCls}>
                  <BookCover book={b} className="w-12 flex-none !p-1.5" />
                  <div className="min-w-0 flex-1">
                    <h3 className={contTitleCls}>{b.title}</h3>
                    <p className="truncate text-sm text-mut">
                      {t('resume')} · {minutesLeft(Math.round(b.pages * (1 - p.pct) * MINUTES_PER_PAGE), lang)}
                    </p>
                    <div className="mt-2 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-line">
                      <div className="h-full rounded-full bg-acc" style={{ width: `${Math.round(p.pct * 100)}%` }} />
                    </div>
                  </div>
                  <span className="flex-none text-base font-bold text-acc">
                    {lang === 'bn' ? bnDigits(Math.round(p.pct * 100)) : Math.round(p.pct * 100)}%
                  </span>
                </Link>
              ))}
            </div>
          </>
        )}

        <SectionHeader
          title={t('trending')}
          action={
            <Link to="/library" className="text-acc hover:underline">
              {t('viewAll')} →
            </Link>
          }
        />
        <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
          {trending.map((b) => (
            <div key={b.id} className="w-[150px] flex-none sm:w-[170px]">
              <BookCard book={b} />
            </div>
          ))}
        </div>

        {recs.length > 0 && (
          <>
            <SectionHeader title={t('recTitle')} />
            <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
              {recs.map((b) => (
                <div key={b.id} className="w-[150px] flex-none sm:w-[170px]">
                  <BookCard book={b} />
                </div>
              ))}
            </div>
          </>
        )}

        {kids.length > 0 && (
          <div className="mt-6">
            <ChildrenSection books={kids} />
          </div>
        )}
      </div>
    )
  }

  return (
    <div>
      {hero()}

      {cont.length > 0 && (
        <>
          <SectionHeader title={t('continueReading')} />
          <div className="space-y-2.5">
            {cont.map(({ b, p }) => (
              <Link key={b.id} to={`/read/${b.id}`} className={contCls}>
                <BookCover book={b} className="w-14 flex-none !p-2" />
                <div className="min-w-0 flex-1">
                  <h3 className={contTitleCls}>{b.title}</h3>
                  <p className="truncate text-sm text-mut">
                    {t('resume')} · {minutesLeft(Math.round(b.pages * (1 - p.pct) * MINUTES_PER_PAGE), lang)}
                  </p>
                  <div className="mt-2 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-line">
                    <div className="h-full rounded-full bg-acc" style={{ width: `${Math.round(p.pct * 100)}%` }} />
                  </div>
                </div>
                <span className={`flex-none font-bold text-acc ${theme === 'minimal' ? 'text-lg' : 'font-serif text-lg'}`}>
                  {lang === 'bn' ? bnDigits(Math.round(p.pct * 100)) : Math.round(p.pct * 100)}%
                </span>
              </Link>
            ))}
          </div>
        </>
      )}

      {recs.length > 0 && (
        <>
          <SectionHeader title={t('recTitle')} />
          <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
            {recs.map((b) => (
              <div key={b.id} className="w-[160px] flex-none sm:w-[180px]">
                <BookCard book={b} />
              </div>
            ))}
          </div>
        </>
      )}

      <SectionHeader title={t('categories')} />
      <div className="flex flex-wrap gap-2">
        {cats.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCat(c)}
            className={`chip ${cat === c ? 'chip-on' : ''}`}
            aria-pressed={cat === c}
          >
            {c === 'all' ? t('all') : c}
          </button>
        ))}
      </div>
      <div className={gridCls}>
        {list.map((b) => (
          <BookCard key={b.id} book={b} />
        ))}
      </div>

      <SectionHeader
        title={rowTitle}
        action={
          <Link to="/library" className="text-acc hover:underline">
            {t('viewAll')} →
          </Link>
        }
      />
      <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
        {rowList.map((b) => (
          <div key={b.id} className="w-[160px] flex-none sm:w-[180px]">
            <BookCard book={b} />
          </div>
        ))}
      </div>

      <SectionHeader
        title={t('trending')}
        action={
          <Link to="/library" className="text-acc hover:underline">
            {t('viewAll')} →
          </Link>
        }
      />
      <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
        {trending.map((b) => (
          <div key={b.id} className="w-[160px] flex-none sm:w-[180px]">
            <BookCard book={b} />
          </div>
        ))}
      </div>

      {kids.length > 0 && (
        <div className="mt-6">
          <ChildrenSection books={kids} />
        </div>
      )}

      {homeAudio && (
        <div className="mt-6">
          <SectionHeader title={homeAudio.book.title} />
          <AudioPlayer audioUrl={homeAudio.url} title={homeAudio.book.title} />
        </div>
      )}

      {theme === 'ivory' && (
        <>
          <SectionHeader title={t('yourStats')} />
          <div className="grid grid-cols-3 gap-3">
            <StatCard label={t('thisWeek')} value={formatMinutes(weekData.total, lang)} />
            <StatCard
              label={t('streak')}
              value={`${lang === 'bn' ? bnDigits(streakDays) : streakDays} ${t('day')}`}
            />
            <StatCard label={t('finished')} value={lang === 'bn' ? bnDigits(finished) : String(finished)} />
          </div>
          <div className="card mt-3 p-4">
            <div className="mb-2 flex items-center justify-between text-xs text-mut">
              <span>{t('weekly')}</span>
              <span>{days.join(' · ')}</span>
            </div>
            <div className="flex items-end gap-2" aria-hidden="true">
              {weekData.minutes.map((v, i) => (
                <div key={i} className="flex flex-1 flex-col items-center gap-1">
                  <b className="text-xs text-ink2">{lang === 'bn' ? bnDigits(v) : v}</b>
                  <div
                    className="w-full max-w-8 rounded-t bg-acc"
                    style={{ height: Math.max(5, Math.round((v / weekData.max) * 64)) }}
                  />
                  <span className="text-[11px] text-mut">{days[i]}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}
