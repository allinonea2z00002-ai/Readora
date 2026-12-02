// Series pages — two views in one file:
//   /series        list: all series cards
//   /series/:slug  detail: series header, volumes in order with
//                  read/unread/reading badges, follow button + count.
// Routes are wired in App.tsx (see .integration/batch3-feature4-patch.md).
import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useApp } from '../contexts/AppContext'
import { useAuth } from '../contexts/AuthContext'
import { bnDigits } from '../lib/format'
import { isSupabaseConfigured } from '../lib/supabase'
import {
  fetchSeriesBooks,
  fetchSeriesBySlug,
  fetchSeriesFollowCount,
  fetchSeriesList,
  followSeries,
  getSeriesReadState,
  isFollowingSeries,
  seriesDesc,
  seriesTitle,
  unfollowSeries,
} from '../lib/series'
import type { Series, SeriesBook, SeriesReadState } from '../lib/series'
import BookCover from '../components/BookCover'
import EmptyState from '../components/EmptyState'

function readStateChip(state: SeriesReadState, t: (key: string) => string): string {
  if (state === 'read') return t('seriesRead')
  if (state === 'reading') return t('seriesReading')
  return t('seriesUnread')
}

export default function SeriesPage() {
  const { slug } = useParams<{ slug?: string }>()
  if (slug) return <SeriesDetail slug={slug} />
  return <SeriesList />
}

// --------------------------------------------------------------------- list
function SeriesList() {
  const { t, lang, theme } = useApp()
  const [series, setSeries] = useState<Series[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    setLoading(true)
    void fetchSeriesList().then((list) => {
      if (!alive) return
      setSeries(list)
      setLoading(false)
    })
    return () => {
      alive = false
    }
  }, [])

  const cardCls =
    theme === 'editorial'
      ? 'block overflow-hidden rounded-2xl border border-[#e6d9ba] bg-[#fffaf0] shadow-[0_6px_18px_rgba(90,70,25,0.10)] transition-transform hover:-translate-y-0.5'
      : theme === 'minimal' || theme === 'library'
        ? 'block overflow-hidden rounded-2xl border border-line bg-white transition-transform hover:-translate-y-0.5'
        : 'card block overflow-hidden transition-transform hover:-translate-y-0.5'

  if (loading) {
    return <div className="py-16 text-center text-mut">{t('loading')}</div>
  }

  return (
    <div>
      <h1
        className={
          theme === 'minimal' || theme === 'library'
            ? 'text-2xl font-bold text-ink'
            : 'font-serif text-2xl font-bold text-ink'
        }
      >
        {t('seriesTitle')}
      </h1>
      <p className="mt-1 text-sm text-mut">{t('seriesSub')}</p>

      {series.length === 0 ? (
        <div className="mt-6">
          <EmptyState title={t('noSeries')} sub={t('noSeriesSub')} />
        </div>
      ) : (
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          {series.map((s) => {
            const desc = seriesDesc(s, lang)
            return (
              <Link key={s.id} to={`/series/${s.slug}`} className={cardCls}>
                <div
                  className="flex h-24 flex-col justify-end p-4 text-white"
                  style={{
                    background: `linear-gradient(150deg, ${s.coverC1 ?? '#0e5f4a'}, ${s.coverC2 ?? '#123f6e'})`,
                  }}
                >
                  <h3 className="font-serif text-lg font-bold leading-snug">
                    {seriesTitle(s, lang)}
                  </h3>
                  {s.author && (
                    <p className="mt-0.5 text-[13px] text-white/85">{s.author}</p>
                  )}
                </div>
                {desc && (
                  <p className="line-clamp-2 p-4 pt-3 text-sm leading-relaxed text-ink2">
                    {desc}
                  </p>
                )}
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}

// ------------------------------------------------------------------- detail
function SeriesDetail({ slug }: { slug: string }) {
  const { t, lang, toast, theme } = useApp()
  const { user } = useAuth()
  const [series, setSeries] = useState<Series | null>(null)
  const [books, setBooks] = useState<SeriesBook[]>([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [following, setFollowing] = useState(false)
  const [followCount, setFollowCount] = useState(0)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    setLoading(true)
    setNotFound(false)
    void fetchSeriesBySlug(slug).then(async (s) => {
      if (!alive) return
      if (!s) {
        setNotFound(true)
        setLoading(false)
        return
      }
      setSeries(s)
      const [volumes, count, isFollowing] = await Promise.all([
        fetchSeriesBooks(s.id),
        fetchSeriesFollowCount(s.id),
        isFollowingSeries(user?.id ?? null, s.id),
      ])
      if (!alive) return
      setBooks(volumes)
      setFollowCount(count)
      setFollowing(isFollowing)
      setLoading(false)
    })
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug])

  const onToggleFollow = async () => {
    if (!user || !series || busy) return
    if (!isSupabaseConfigured()) {
      toast(t('seriesDemoNote'))
      return
    }
    setBusy(true)
    if (following) {
      const ok = await unfollowSeries(user.id, series.id)
      if (ok) {
        setFollowing(false)
        setFollowCount((c) => Math.max(0, c - 1))
        toast(t('seriesUnfollowed'))
      } else {
        toast(t('somethingWrong'))
      }
    } else {
      const ok = await followSeries(user.id, series.id)
      if (ok) {
        setFollowing(true)
        setFollowCount((c) => c + 1)
        toast(t('seriesFollowed'))
      } else {
        toast(t('somethingWrong'))
      }
    }
    setBusy(false)
  }

  if (loading) {
    return <div className="py-16 text-center text-mut">{t('loading')}</div>
  }

  if (notFound || !series) {
    return (
      <div className="mt-6">
        <EmptyState title={t('seriesNotFound')} sub={t('seriesNotFoundSub')} />
      </div>
    )
  }

  const readState = getSeriesReadState(books.map((b) => b.id))
  const readCount = books.filter((b) => readState[b.id] === 'read').length
  const countText =
    lang === 'bn' ? bnDigits(followCount) : followCount.toLocaleString('en')
  const readCountText =
    lang === 'bn'
      ? `${bnDigits(readCount)} / ${bnDigits(books.length)}`
      : `${readCount} / ${books.length}`
  const desc = seriesDesc(series, lang)

  const headerCls =
    theme === 'editorial'
      ? 'overflow-hidden rounded-2xl border border-[#e6d9ba] bg-[#fffaf0]'
      : theme === 'minimal' || theme === 'library'
        ? 'overflow-hidden rounded-2xl border border-line bg-white'
        : 'card overflow-hidden'

  return (
    <div>
      <div className={headerCls}>
        <div
          className="p-5 text-white sm:p-6"
          style={{
            background: `linear-gradient(150deg, ${series.coverC1 ?? '#0e5f4a'}, ${series.coverC2 ?? '#123f6e'})`,
          }}
        >
          <h1 className="font-serif text-2xl font-bold leading-snug">
            {seriesTitle(series, lang)}
          </h1>
          {series.author && <p className="mt-1 text-sm text-white/85">{series.author}</p>}
          {desc && (
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-white/90">{desc}</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 p-4">
          {user ? (
            <button
              type="button"
              onClick={() => void onToggleFollow()}
              disabled={busy}
              className={following ? 'btn-ghost' : 'btn-primary'}
            >
              {busy
                ? t('loading')
                : following
                  ? t('seriesUnfollow')
                  : t('seriesFollow')}
            </button>
          ) : (
            <Link to="/auth" className="btn-primary">
              {t('seriesFollowLogin')}
            </Link>
          )}
          <span className="text-sm text-mut">
            {countText} {t('seriesFollowers')}
          </span>
          {books.length > 0 && (
            <span className="text-sm text-mut">
              {readCountText} {t('seriesReadDone')}
            </span>
          )}
        </div>
      </div>

      {!user && isSupabaseConfigured() && (
        <p className="mt-4 text-sm text-mut">
          {t('seriesFollowLoginHint')}{' '}
          <Link to="/auth" className="font-semibold text-acc underline">
            {t('signIn')}
          </Link>
        </p>
      )}
      {!isSupabaseConfigured() && (
        <p className="mt-4 text-sm text-mut">{t('seriesDemoNote')}</p>
      )}

      <h2
        className={
          theme === 'minimal' || theme === 'library'
            ? 'mt-6 text-lg font-bold text-ink'
            : 'mt-6 font-serif text-lg font-bold text-ink'
        }
      >
        {t('seriesVolumes')} ({lang === 'bn' ? bnDigits(books.length) : books.length})
      </h2>

      {books.length === 0 ? (
        <div className="mt-3">
          <EmptyState title={t('noVolumes')} sub={t('noVolumesSub')} />
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-3">
          {books.map((book) => {
            const state = readState[book.id] ?? 'unread'
            const volNo =
              book.volumeNo != null
                ? lang === 'bn'
                  ? bnDigits(book.volumeNo)
                  : String(book.volumeNo)
                : null
            return (
              <Link
                key={book.id}
                to={`/book/${book.id}`}
                className={
                  theme === 'editorial'
                    ? 'flex gap-3 rounded-xl border border-[#e6d9ba] bg-[#fffaf0] p-3 transition-transform hover:-translate-y-0.5'
                    : theme === 'minimal' || theme === 'library'
                      ? 'flex gap-3 rounded-xl border border-line bg-white p-3 transition-transform hover:-translate-y-0.5'
                      : 'card flex gap-3 p-3 transition-transform hover:-translate-y-0.5'
                }
              >
                <BookCover book={book} className="w-16 flex-none" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {volNo !== null && (
                      <span className="rounded-full bg-chip px-2 py-0.5 text-[11px] font-bold text-acc">
                        {t('seriesVolume')} {volNo}
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        state === 'read'
                          ? 'bg-green-100 text-green-800'
                          : state === 'reading'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {readStateChip(state, t)}
                    </span>
                  </div>
                  <h3 className="mt-1.5 line-clamp-1 font-serif text-[15px] font-bold leading-snug text-ink">
                    {book.title}
                  </h3>
                  <p className="mt-0.5 truncate text-[13px] text-mut">{book.author}</p>
                  <p className="mt-1 text-xs text-mut">
                    {book.format} · {lang === 'bn' ? bnDigits(book.pages) : book.pages}{' '}
                    {t('pages')}
                  </p>
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
