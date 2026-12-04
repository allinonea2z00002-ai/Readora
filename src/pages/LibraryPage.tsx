import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { BOOKS } from '../data/books'
import type { Book } from '../data/books'
import { fetchBooks, bookGenres, bookMatchesCategory } from '../lib/catalog'
import { listWishlist } from '../lib/wishlist'
import { fetchOwnedBookSlugs } from '../lib/purchases'
import { isSupabaseConfigured } from '../lib/supabase'
import { useApp } from '../contexts/AppContext'
import { useAuth } from '../contexts/AuthContext'
import { bnDigits } from '../lib/format'
import BookCard from '../components/BookCard'
import EmptyState from '../components/EmptyState'

type Tier = 'all' | 'free' | 'premium'
type Format = 'all' | 'PDF' | 'EPUB'
type LangFilter = 'all' | 'bn' | 'en'
type Sort = 'new' | 'pop' | 'rate'

export default function LibraryPage() {
  const { t, lang, theme } = useApp()
  const { user } = useAuth()
  const [q, setQ] = useState('')
  const [tier, setTier] = useState<Tier>('all')
  const [format, setFormat] = useState<Format>('all')
  const [langFilter, setLangFilter] = useState<LangFilter>('all')
  const [category, setCategory] = useState('all')
  const [sort, setSort] = useState<Sort>('new')

  // Catalog comes from Supabase when configured (src/lib/catalog.ts);
  // the hardcoded list is only the offline fallback while unconfigured.
  const [books, setBooks] = useState<Book[]>(() =>
    isSupabaseConfigured() ? [] : [...BOOKS],
  )
  const [loading, setLoading] = useState(isSupabaseConfigured())

  useEffect(() => {
    if (!isSupabaseConfigured()) return
    let alive = true
    void fetchBooks().then((b) => {
      if (!alive) return
      setBooks(b)
      setLoading(false)
    })
    return () => {
      alive = false
    }
  }, [])

  // Feature 7 — Owned books: completed single-book purchases for this
  // user. Loaded separately from the catalogue; the section below stays
  // hidden until the check finishes (ownedLoaded) so it never flashes
  // an empty state while loading.
  const [ownedSlugs, setOwnedSlugs] = useState<string[]>([])
  const [ownedLoaded, setOwnedLoaded] = useState(false)

  useEffect(() => {
    if (!user || !isSupabaseConfigured()) {
      setOwnedSlugs([])
      setOwnedLoaded(false)
      return
    }
    let alive = true
    void fetchOwnedBookSlugs(user.id).then((slugs) => {
      if (!alive) return
      setOwnedSlugs(slugs)
      setOwnedLoaded(true)
    })
    return () => {
      alive = false
    }
  }, [user])

  const ownedBooks = useMemo(
    () => books.filter((b) => ownedSlugs.includes(b.id)),
    [books, ownedSlugs],
  )

  // Batch 2 — Wishlist: books the user wants a price-drop alert for.
  const [wishSlugs, setWishSlugs] = useState<string[]>([])
  const [wishLoaded, setWishLoaded] = useState(false)

  useEffect(() => {
    if (!user) {
      setWishSlugs([])
      setWishLoaded(false)
      return
    }
    let alive = true
    void listWishlist(user.id).then((rows) => {
      if (!alive) return
      setWishSlugs(rows.map((r) => r.book_id))
      setWishLoaded(true)
    })
    return () => {
      alive = false
    }
  }, [user])

  const wishBooks = useMemo(
    () => books.filter((b) => wishSlugs.includes(b.id)),
    [books, wishSlugs],
  )

  const categories = useMemo(() => {
    const seen = new Set<string>()
    const list: string[] = ['all']
    for (const b of books) {
      // Multi-genre (020): every genre of every book gets a chip.
      for (const c of bookGenres(b, lang)) {
        if (!seen.has(c)) {
          seen.add(c)
          list.push(c)
        }
      }
    }
    return list
  }, [lang, books])

  const list = useMemo(() => {
    const query = q.trim().toLowerCase()
    const filtered = books.filter((b) => {
      if (tier !== 'all' && b.tier !== tier) return false
      if (format !== 'all' && b.format !== format) return false
      if (langFilter !== 'all' && b.lang !== langFilter) return false
      if (!bookMatchesCategory(b, category, lang)) return false
      if (query && !b.title.toLowerCase().includes(query) && !b.author.toLowerCase().includes(query)) return false
      return true
    })
    if (sort === 'new') filtered.sort((a, b) => b.year - a.year || b.trend - a.trend)
    if (sort === 'pop') filtered.sort((a, b) => b.rc - a.rc)
    if (sort === 'rate') filtered.sort((a, b) => b.rating - a.rating)
    return filtered
  }, [q, tier, format, langFilter, category, sort, lang, books])

  const selectCls =
    'rounded-xl border border-line bg-input px-3 py-2 text-sm text-ink outline-none focus:border-acc'

  // Per-theme library layout: editorial = magazine header + warm filter
  // panel; minimal = flat white panel, sans title; library = catalogue-first
  // panel with the 5-filter row + dense 5-column grid; ivory = default.
  const titleCls =
    theme === 'minimal' || theme === 'library'
      ? 'text-3xl font-bold text-ink'
      : 'font-serif text-3xl font-bold text-ink'
  const panelCls =
    theme === 'editorial'
      ? 'mt-5 rounded-[20px] border border-[#e6d9ba] bg-[#fffaf0] p-4 shadow-[0_6px_18px_rgba(90,70,25,0.10)]'
      : theme === 'minimal'
        ? 'mt-5 rounded-[20px] border border-line bg-white p-4'
        : theme === 'library'
          ? 'lib-panel mt-5'
          : 'card mt-5 p-4'
  const filterGridCls =
    theme === 'library'
      ? 'fgrid-lib5 mt-3'
      : 'mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5'
  const countCls = theme === 'library' ? 'res-count' : 'mb-3 mt-4 text-sm text-mut'
  const gridCls =
    theme === 'library'
      ? 'grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5'
      : theme === 'editorial'
        ? 'grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4'
        : 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4'

  // Catalog still loading from Supabase — the page previously rendered
  // synchronously from the hardcoded list, so this state is new.
  if (loading) {
    return <div className="py-16 text-center text-mut">{t('loading')}</div>
  }

  return (
    <div>
      <h1 className={titleCls}>{t('libTitle')}</h1>
      <p className={theme === 'library' ? 'lib-page-sub' : 'mt-1 text-[15px] text-ink2'}>{t('libWelcomeSub')}</p>

      {/* Owned books — Feature 7: books this user bought individually.
          They open in the reader like premium books (ReaderPage gate). */}
      {user && ownedLoaded && (
        <div className="mt-6">
          <h2 className="text-lg font-bold">{t('ownedBooks')}</h2>
          {ownedBooks.length === 0 ? (
            <p className="mt-2 text-sm text-mut">{t('noOwnedBooks')}</p>
          ) : (
            <div className={`${gridCls} mt-3`}>
              {ownedBooks.map((b) => (
                <BookCard key={b.id} book={b} />
              ))}
            </div>
          )}
          <p className="mt-3 text-sm">
            <Link to="/premium" className="font-semibold text-acc hover:underline">
              {t('upgrade')}
            </Link>
          </p>
        </div>
      )}

      {/* Wishlist — Batch 2: price-drop alerts. */}
      {user && wishLoaded && (
        <div className="mt-6">
          <h2 className="text-lg font-bold">{t('wishTitle')}</h2>
          {wishBooks.length === 0 ? (
            <p className="mt-2 text-sm text-mut">{t('wishEmpty')}</p>
          ) : (
            <div className={`${gridCls} mt-3`}>
              {wishBooks.map((b) => (
                <BookCard key={b.id} book={b} />
              ))}
            </div>
          )}
        </div>
      )}

      <div className={panelCls}>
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
        <div className={filterGridCls}>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-mut">{theme === 'library' ? t('fAccess') : t('fTier')}</span>
            <select value={tier} onChange={(e) => setTier(e.target.value as Tier)} className={`${selectCls} w-full`}>
              <option value="all">{t('optAll')}</option>
              <option value="free">{t('optFree')}</option>
              <option value="premium">{t('optPrem')}</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-mut">{t('fFormat')}</span>
            <select value={format} onChange={(e) => setFormat(e.target.value as Format)} className={`${selectCls} w-full`}>
              <option value="all">{t('optAll')}</option>
              <option value="PDF">PDF</option>
              <option value="EPUB">EPUB</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-mut">{t('fLang')}</span>
            <select value={langFilter} onChange={(e) => setLangFilter(e.target.value as LangFilter)} className={`${selectCls} w-full`}>
              <option value="all">{t('optAll')}</option>
              <option value="bn">{t('bnLang')}</option>
              <option value="en">{t('enLang')}</option>
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-mut">{t('fCat')}</span>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className={`${selectCls} w-full`}>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c === 'all' ? t('optAll') : c}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-mut">{t('fSort')}</span>
            <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} className={`${selectCls} w-full`}>
              <option value="new">{t('sortNew')}</option>
              <option value="pop">{t('sortPop')}</option>
              <option value="rate">{t('sortRate')}</option>
            </select>
          </label>
        </div>
      </div>

      <p className={countCls}>
        {lang === 'bn' ? bnDigits(list.length) : list.length} {t('results')}
      </p>

      {list.length === 0 ? (
        <EmptyState title={t('noResults')} sub={t('noResultsSub')} />
      ) : (
        <div className={gridCls}>
          {list.map((b) => (
            <BookCard key={b.id} book={b} />
          ))}
        </div>
      )}
    </div>
  )
}
