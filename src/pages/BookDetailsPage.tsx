import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { BOOKS } from '../data/books'
import type { Book } from '../data/books'
import { fetchBooks, bookByIdFrom, relatedBooksFrom, requestBookAudioUrl, bookGenres } from '../lib/catalog'
import { getPublisher } from '../lib/publishers'
import { logActivity } from '../lib/follows'
import { isSupabaseConfigured } from '../lib/supabase'
import {
  deleteReview,
  fetchMyReview,
  fetchReviews,
  submitReview,
} from '../lib/reviews'
import type { Review } from '../lib/reviews'
import { initiateBookPurchase } from '../lib/sslcommerz'
import { bookPriceBdt, isBookOwned } from '../lib/purchases'
import { useApp } from '../contexts/AppContext'
import { useAuth } from '../contexts/AuthContext'
import { bnDigits } from '../lib/format'
import { getProgress, isBookmarked, toggleBookmark } from '../lib/store'
import { fetchSeriesById } from '../lib/series'
import type { Series } from '../lib/series'
import BookCard from '../components/BookCard'
import BookCover from '../components/BookCover'
import ShelfPicker from '../components/ShelfPicker'
import WishlistButton from '../components/WishlistButton'
import AudioPlayer from '../components/AudioPlayer'
import EmptyState from '../components/EmptyState'
import RatingStars from '../components/RatingStars'
import SectionHeader from '../components/SectionHeader'
import SummarySection from '../components/SummarySection'
import CharactersSection from '../components/CharactersSection'

export default function BookDetailsPage() {
  const { id } = useParams<{ id: string }>()
  const { t, lang, toast, theme } = useApp()
  const { user, isPremium } = useAuth()
  const navigate = useNavigate()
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

  const book = id ? bookByIdFrom(books, id) : undefined
  const [saved, setSaved] = useState(() => (id ? isBookmarked(id) : false))
  const [owned, setOwned] = useState(false)
  const [buying, setBuying] = useState(false)
  // Audit C10 + user decision 2026-12-02: NO payment, not selling yet —
  // never enable payment. While this is false the buy button below
  // stays disabled with a Bengali note; no payment flow is wired.
  // Flip this to true only when the user explicitly says selling
  // starts (and A4 — one-book purchase unlocking all premium — is fixed).
  const PAYMENT_ENABLED = false
  // Batch 2 — shelf picker, publisher link, children's audio.
  const [showShelfPicker, setShowShelfPicker] = useState(false)
  const [publisherName, setPublisherName] = useState<string | null>(null)
  const [audioUrl, setAudioUrl] = useState<string | null>(null)
  const [audioState, setAudioState] = useState<'idle' | 'loading' | 'ready' | 'none'>('idle')
  const [series, setSeries] = useState<Series | null>(null)

  // Series tracking — load the book's series (if any) for the series link.
  useEffect(() => {
    if (!book?.seriesId) {
      setSeries(null)
      return
    }
    let alive = true
    void fetchSeriesById(book.seriesId).then((s) => {
      if (alive) setSeries(s)
    })
    return () => {
      alive = false
    }
  }, [book?.seriesId])

  // Reviews come from Supabase when configured (src/lib/reviews.ts); the
  // sample pool in src/data/reviews.ts is only the offline fallback.
  const [reviews, setReviews] = useState<Review[]>([])
  const [reviewsLoading, setReviewsLoading] = useState(false)
  const [myReview, setMyReview] = useState<Review | null>(null)
  const [formRating, setFormRating] = useState(0)
  const [formText, setFormText] = useState('')
  // Spoiler-free reviews (batch 5, feature 3 — migration 013).
  const [formSpoiler, setFormSpoiler] = useState(false)
  const [hideSpoilers, setHideSpoilers] = useState(false)
  const [revealedSpoilers, setRevealedSpoilers] = useState<Set<string>>(new Set())
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  useEffect(() => {
    if (!book || !id) return
    let alive = true
    setReviewsLoading(true)
    const anonName = t('reviewAnon')
    void fetchReviews(id, lang, anonName).then((r) => {
      if (!alive) return
      setReviews(r)
      setReviewsLoading(false)
    })
    if (user && isSupabaseConfigured()) {
      void fetchMyReview(id, anonName).then((r) => {
        if (!alive) return
        setMyReview(r)
        if (r) {
          setFormRating(r.rating)
          setFormText(r.text)
          setFormSpoiler(r.isSpoiler)
        }
      })
    } else {
      setMyReview(null)
      setFormRating(0)
      setFormText('')
      setFormSpoiler(false)
      setEditing(false)
    }
    return () => {
      alive = false
    }
    // Re-fetching on a language switch refreshes the anonymous fallback
    // names in the offline sample data.
  }, [book?.id, user?.id, lang])

  // Feature 7 — is this one book already bought? (Premium members do
  // not need it; the reader gate checks premium first.)
  useEffect(() => {
    if (!user || !book || !isSupabaseConfigured()) {
      setOwned(false)
      return
    }
    let alive = true
    void isBookOwned(user.id, book.id).then((o) => {
      if (alive) setOwned(o)
    })
    return () => {
      alive = false
    }
  }, [book?.id, user?.id])

  const related = useMemo(
    () => (book ? relatedBooksFrom(books, book) : []),
    [book, books],
  )

  // Batch 2 — publisher name + a signed audio URL (the audio file
  // itself is only reachable through the server-side book-file-url
  // check, never as a raw storage path).
  useEffect(() => {
    if (!book) {
      setPublisherName(null)
      setAudioUrl(null)
      setAudioState('idle')
      return
    }
    let alive = true
    if (book.publisherId) {
      void getPublisher(book.publisherId).then((p) => {
        if (!alive) return
        setPublisherName(p ? (lang === 'bn' ? p.name : p.name_en ?? p.name) : null)
      })
    } else {
      setPublisherName(null)
    }
    if (book.audioUrl) {
      setAudioState('loading')
      void requestBookAudioUrl(book.id).then(({ url }) => {
        if (!alive) return
        if (url) {
          setAudioUrl(url)
          setAudioState('ready')
        } else {
          setAudioUrl(null)
          setAudioState('none')
        }
      })
    } else {
      setAudioUrl(null)
      setAudioState('idle')
    }
    return () => {
      alive = false
    }
  }, [book?.id, lang])

  // Catalog still loading from Supabase — guard so the not-found state
  // below only shows once loading is done.
  if (loading) {
    return <div className="py-16 text-center text-mut">{t('loading')}</div>
  }

  // Trash (soft delete): a trashed book shows the same "not found" UI
  // as a missing book — e.g. opened by a direct link / bookmark. The
  // catalog already filters trashed rows out, so this is the guard for
  // any trashed book that still reaches the page. No new error page.
  if (!book || !id || book.deletedAt) {
    return (
      <div>
        <EmptyState title={t('notFound')} sub={t('bookNotFound')} />
        <div className="mt-4 text-center">
          <Link to="/" className="btn-primary">
            {t('goHome')}
          </Link>
        </div>
      </div>
    )
  }

  // Live average from the review rows when Supabase is configured and at
  // least one real review exists; otherwise the catalog's seeded rating.
  const liveCount = isSupabaseConfigured() ? reviews.length : 0
  const liveAvg =
    liveCount > 0
      ? reviews.reduce((sum, r) => sum + r.rating, 0) / liveCount
      : 0
  const displayRating = liveCount > 0 ? liveAvg : book.rating
  const displayCount = liveCount > 0 ? liveCount : book.rc

  const progress = getProgress(book.id)
  const desc = lang === 'bn' ? book.descBn : book.descEn
  const count = lang === 'bn' ? bnDigits(displayCount) : displayCount.toLocaleString('en')

  // Per-theme details layout: editorial = magazine serif title, warm spec
  // tiles with gold rules; minimal = flat white, sans title, compact spec
  // row; library = dense 2-column spec list, compact reviews;
  // ivory = default glass cards.
  const titleCls =
    theme === 'minimal' || theme === 'library'
      ? 'text-3xl font-bold leading-snug text-ink'
      : 'font-serif text-3xl font-bold leading-snug text-ink'
  const specCardCls =
    theme === 'editorial'
      ? 'rounded-xl border border-[#e6d9ba] border-t-2 border-t-gold bg-[#fffaf0] p-3 text-center'
      : theme === 'minimal'
        ? 'rounded-xl border border-line bg-white p-3 text-center'
        : theme === 'library'
          ? 'rounded-lg border border-line bg-white p-2 text-center'
          : 'card p-3 text-center'
  const specNumCls =
    theme === 'minimal' || theme === 'library' ? 'text-lg font-bold' : 'font-serif text-lg'
  const reviewCls =
    theme === 'editorial'
      ? 'rounded-xl border border-[#e6d9ba] bg-[#fffaf0] p-4'
      : theme === 'minimal'
        ? 'rounded-xl border border-line bg-white p-4'
        : theme === 'library'
          ? 'rounded-lg border border-line bg-white px-3 py-2.5'
          : 'card p-4'
  const specGridCls =
    theme === 'library' ? 'mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4' : 'mt-5 grid grid-cols-4 gap-3'

  const onBuyBook = async () => {
    if (!user || !book || buying) return
    if (!isSupabaseConfigured()) {
      toast(t('demoPay'))
      return
    }
    setBuying(true)
    try {
      const res = await initiateBookPurchase(book.id)
      if (res.url) {
        toast(t('redirecting'))
        window.location.href = res.url
      } else {
        toast(res.error ?? t('paymentFailed'))
      }
    } catch {
      toast(t('paymentFailed'))
    } finally {
      setBuying(false)
    }
  }

  const onToggleBookmark = () => {
    const now = toggleBookmark(book.id)
    setSaved(now)
    toast(now ? t('savedToast') : t('removedToast'))
  }

  // Native share sheet first (WhatsApp, Messenger, …) — the phone's own
  // share sheet. Falls back to copying the link when Web Share is not
  // available. Cancelling the sheet is silent (AbortError).
  const onShare = async () => {
    const url = `${window.location.origin}/book/${book.id}`
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'READORA',
          text: `${book.title} — READORA`,
          url,
        })
        return
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return
        // Any other share failure falls through to copy-link below.
      }
    }
    try {
      await navigator.clipboard.writeText(url)
      toast(t('linkCopied'))
    } catch {
      toast(t('linkCopied'))
    }
  }

  const formatDate = (iso: string): string => {
    if (!iso) return ''
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    return d.toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  }

  const startEdit = () => {
    if (!myReview) return
    setFormRating(myReview.rating)
    setFormText(myReview.text)
    setFormSpoiler(myReview.isSpoiler)
    setEditing(true)
  }

  const onSubmitReview = async () => {
    if (!user || !id || saving) return
    if (formRating < 1) {
      toast(t('reviewNeedRating'))
      return
    }
    setSaving(true)
    const { review, error } = await submitReview(id, formRating, formText, t('reviewAnon'), formSpoiler)
    setSaving(false)
    if (error || !review) {
      toast(t('somethingWrong'))
      return
    }
    setMyReview(review)
    setReviews((prev) => {
      const rest = prev.filter((r) => r.id !== review.id)
      return [review, ...rest]
    })
    setEditing(false)
    toast(t('reviewSaved'))
    // Batch 2 — activity feed: a review, and a 5-star rating, are
    // public activity for followers (the feed RPC enforces
    // share_activity server-side).
    void logActivity(user.id, 'reviewed', id)
    if (formRating === 5) void logActivity(user.id, 'rated', id, { rating: 5 })
  }

  const onDeleteReview = async () => {
    if (!myReview || deletingId) return
    if (!window.confirm(t('reviewDeleteConfirm'))) return
    setDeletingId(myReview.id)
    const ok = await deleteReview(myReview.id)
    setDeletingId(null)
    if (!ok) {
      toast(t('somethingWrong'))
      return
    }
    setReviews((prev) => prev.filter((r) => r.id !== myReview.id))
    setMyReview(null)
    setFormRating(0)
    setFormText('')
    setEditing(false)
    toast(t('reviewDeleted'))
  }

  return (
    <div>
      <button type="button" onClick={() => navigate('/library')} className="mb-4 text-sm font-semibold text-ink2 hover:text-acc">
        ← {t('back')}
      </button>

      <div className="grid gap-6 md:grid-cols-[240px_1fr]">
        <BookCover book={book} className="mx-auto w-full max-w-[240px] shadow-card" />
        <div>
          <h1 className={titleCls}>{book.title}</h1>
          <div className="mt-1 text-[15px] text-ink2">{book.author}</div>
          {series && (
            <p className="mt-1 text-sm text-mut">
              {t('bookSeries')}:{' '}
              <Link to={`/series/${series.slug}`} className="font-semibold text-acc underline">
                {lang === 'bn' ? series.titleBn : series.titleEn || series.titleBn}
                {book.volumeNo != null ? ` — ${t('seriesVolume')} ${book.volumeNo}` : ''}
              </Link>
            </p>
          )}
          {publisherName && book.publisherId && (
            <p className="mt-1 text-sm">
              <span className="text-mut">{t('pubLabel')}: </span>
              <Link
                to={`/publisher/${book.publisherId}`}
                className="font-semibold text-acc hover:underline"
              >
                {publisherName}
              </Link>
            </p>
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            {book.tier === 'premium' ? (
              <span className="rounded-full bg-gold px-3 py-1 text-xs font-bold text-white">✦ {t('premBadge')}</span>
            ) : (
              <span className="rounded-full bg-chip px-3 py-1 text-xs font-bold text-acc">{t('free')}</span>
            )}
            {/* Multi-genre (020): every genre of the book gets a chip;
                a book with no join rows shows just its primary genre. */}
            {bookGenres(book, lang).map((name) => (
              <span
                key={name}
                className="rounded-full border border-line bg-glass px-3 py-1 text-xs font-medium"
              >
                {name}
              </span>
            ))}
            <span className="rounded-full border border-line bg-glass px-3 py-1 text-xs font-medium">
              {book.lang === 'bn' ? t('bnLang') : t('enLang')}
            </span>
            <span className="rounded-full border border-line bg-glass px-3 py-1 text-xs font-medium">{book.format}</span>
            <span className="flex items-center gap-1 rounded-full border border-line bg-glass px-3 py-1 text-xs font-medium">
              <RatingStars rating={displayRating} size={11} /> {displayRating.toFixed(1)} ({count})
            </span>
          </div>

          <div className={specGridCls}>
            <div className={specCardCls}>
              <b className={specNumCls}>{lang === 'bn' ? bnDigits(book.pages) : book.pages}</b>
              <span className="block text-xs text-mut">{t('pages')}</span>
            </div>
            <div className={specCardCls}>
              <b className={specNumCls}>{displayRating.toFixed(1)}</b>
              <span className="block text-xs text-mut">{t('rating')}</span>
            </div>
            <div className={specCardCls}>
              <b className={specNumCls}>{book.lang === 'bn' ? t('bnLang') : t('enLang')}</b>
              <span className="block text-xs text-mut">{t('language')}</span>
            </div>
            <div className={specCardCls}>
              <b className={specNumCls}>{book.format}</b>
              <span className="block text-xs text-mut">{t('format')}</span>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-3">
            <Link to={`/read/${book.id}`} className="btn-primary">
              {progress && progress.pct > 0.02 && progress.pct < 0.98 ? t('resume') : t('readNow')}
            </Link>
            {user && book.tier !== 'free' && !isPremium && !owned && (
              <span className="flex flex-col gap-1">
                <button
                  type="button"
                  onClick={() => void onBuyBook()}
                  disabled={!PAYMENT_ENABLED || buying}
                  className="btn-gold"
                >
                  {buying ? t('redirecting') : `${t('buyBook')} — ৳${bookPriceBdt(book)}`}
                </button>
                <span className="text-xs text-mut">পেমেন্ট এখনো চালু হয়নি — বই কেনা যাবে না।</span>
              </span>
            )}
            {owned && <span className="chip">{t('ownedBook')}</span>}
            <button type="button" onClick={onToggleBookmark} className="btn-ghost">
              <svg viewBox="0 0 24 24" width="18" height="18" fill={saved ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="inline-block align-[-3px]">
                <path d="M6 3h12v18l-6-4.5L6 21z" />
              </svg>{' '}
              {saved ? t('saved') : t('save')}
            </button>
            <button type="button" onClick={onShare} className="btn-ghost">
              ↗ {t('share')}
            </button>
            {user && (
              <>
                <button
                  type="button"
                  onClick={() => setShowShelfPicker(true)}
                  className="btn-ghost"
                >
                  {t('shelfBtn')}
                </button>
                <WishlistButton bookId={book.id} priceBdt={book.priceBdt} />
              </>
            )}
          </div>

          {book.audioUrl && audioState !== 'idle' && (
            <div className="mt-5">
              <h3 className="text-base font-bold text-ink">{t('audioTitle')}</h3>
              {audioState === 'ready' && audioUrl ? (
                <div className="mt-2">
                  <AudioPlayer audioUrl={audioUrl} title={book.title} />
                </div>
              ) : audioState === 'loading' ? (
                <p className="mt-2 text-sm text-mut">{t('audioLoading')}</p>
              ) : (
                <p className="mt-2 text-sm text-mut">{t('audioNoAudio')}</p>
              )}
            </div>
          )}

          <SectionHeader title={t('aboutBook')} />
          <p className="text-[15px] leading-relaxed text-ink2">{desc}</p>

          {/* Characters — batch 5, feature 2 (hides itself when the book
              has no character rows). */}
          <CharactersSection bookId={book.id} />

          {/* Book summary — batch 4 (spoiler-free, bn/en) */}
          <SummarySection bookId={book.id} />

          <SectionHeader title={t('reviews')} />
          {reviewsLoading ? (
            <p className="text-sm text-mut">{t('loading')}</p>
          ) : (
            <>
              {/* Write / edit your review — one review per user per book. */}
              {user && isSupabaseConfigured() && (!myReview || editing) && (
                <div className={`${reviewCls} mb-3`}>
                  <b className="text-sm text-ink">
                    {myReview ? t('editReview') : t('writeReview')}
                  </b>
                  <div className="mt-2">
                    <RatingStars rating={formRating} size={22} editable onRate={setFormRating} />
                  </div>
                  <textarea
                    value={formText}
                    onChange={(e) => setFormText(e.target.value)}
                    rows={4}
                    maxLength={2000}
                    placeholder={t('reviewPlaceholder')}
                    className="input mt-2 resize-y"
                  />
                  <label className="mt-2 flex cursor-pointer items-center gap-2 text-sm text-ink2">
                    <input
                      type="checkbox"
                      checked={formSpoiler}
                      onChange={(e) => setFormSpoiler(e.target.checked)}
                      className="h-4 w-4 accent-[var(--acc)]"
                    />
                    {t('spoilerFlag')}
                  </label>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void onSubmitReview()}
                      disabled={saving}
                      className="btn-primary"
                    >
                      {saving ? t('loading') : myReview ? t('updateReview') : t('submitReview')}
                    </button>
                    {myReview && editing && (
                      <button type="button" onClick={() => setEditing(false)} className="btn-ghost">
                        {t('cancel')}
                      </button>
                    )}
                  </div>
                </div>
              )}
              {user && isSupabaseConfigured() && myReview && !editing && (
                <div className={`${reviewCls} mb-3 border-acc`}>
                  <div className="flex items-center justify-between gap-3">
                    <b className="text-sm text-ink">{t('yourReview')}</b>
                    <RatingStars rating={myReview.rating} size={13} />
                  </div>
                  {myReview.text && (
                    <p className="mt-1.5 text-sm leading-relaxed text-ink2">{myReview.text}</p>
                  )}
                  <div className="mt-2 flex gap-2">
                    <button type="button" onClick={startEdit} className="btn-ghost !px-3 !py-1.5 text-xs">
                      {t('editReview')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void onDeleteReview()}
                      disabled={deletingId !== null}
                      className="btn-ghost !px-3 !py-1.5 text-xs"
                    >
                      {t('deleteReview')}
                    </button>
                  </div>
                </div>
              )}
              {!user && isSupabaseConfigured() && (
                <p className="mb-3 text-sm text-mut">
                  {t('reviewNeedLogin')}{' '}
                  <Link to="/auth" className="font-semibold text-acc underline">
                    {t('signIn')}
                  </Link>
                </p>
              )}
              {!isSupabaseConfigured() && (
                <p className="mb-3 text-sm text-mut">{t('reviewDemoNote')}</p>
              )}

              <div className="mb-3 flex items-center justify-between gap-3">
                <span className="text-sm text-mut">
                  {reviews.length} {t('reviews')}
                </span>
                <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-ink2">
                  <input
                    type="checkbox"
                    checked={hideSpoilers}
                    onChange={(e) => setHideSpoilers(e.target.checked)}
                    className="h-4 w-4 accent-[var(--acc)]"
                  />
                  {t('spoilerFilter')}
                </label>
              </div>
              <div className="space-y-3">
                {reviews.length === 0 ? (
                  <p className="text-sm text-mut">{t('noReviews')}</p>
                ) : (
                  reviews
                    .filter((r) => !r.mine || editing || !myReview)
                    .filter((r) => !hideSpoilers || !r.isSpoiler)
                    .map((r) => (
                      <div key={r.id} className={reviewCls}>
                        <div className="flex items-center justify-between gap-3">
                          <b className="text-sm text-ink">
                            {r.userName}
                            {r.createdAt && (
                              <span className="ml-2 font-normal text-xs text-mut">
                                {formatDate(r.createdAt)}
                              </span>
                            )}
                          </b>
                          <RatingStars rating={r.rating} size={13} />
                        </div>
                        {r.text && r.isSpoiler && !revealedSpoilers.has(r.id) ? (
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedSpoilers((prev) => new Set(prev).add(r.id))
                            }
                            className="mt-1.5 rounded-xl border border-dashed border-line bg-chip px-3 py-2 text-sm font-semibold text-ink2 hover:border-acc"
                          >
                            {t('spoilerShow')}
                          </button>
                        ) : (
                          r.text && (
                            <>
                              <p className="mt-1.5 text-sm leading-relaxed text-ink2">{r.text}</p>
                              {r.isSpoiler && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRevealedSpoilers((prev) => {
                                      const next = new Set(prev)
                                      next.delete(r.id)
                                      return next
                                    })
                                  }
                                  className="mt-1 text-xs font-semibold text-acc hover:underline"
                                >
                                  {t('spoilerHide')}
                                </button>
                              )}
                            </>
                          )
                        )}
                      </div>
                    ))
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {related.length > 0 && (
        <>
          <SectionHeader title={t('related')} />
          <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-2">
            {related.map((b) => (
              <div key={b.id} className="w-[160px] flex-none sm:w-[180px]">
                <BookCard book={b} />
              </div>
            ))}
          </div>
        </>
      )}

      {showShelfPicker && (
        <ShelfPicker bookId={book.id} onClose={() => setShowShelfPicker(false)} />
      )}
    </div>
  )
}
