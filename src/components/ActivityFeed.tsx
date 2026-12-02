// ActivityFeed — feed of activity events from followed users:
// finished a book, rated 5★, wrote a review, joined a club, earned a badge.
// Shows the actor, the action text, a small book cover where the event
// has a book, and a relative time.
//
// Data layer: src/lib/follows.ts (activityFeed). activityFeed() returns
// raw rows { id, user_id, type, book_id, meta, created_at }; this
// component enriches them — actor names via displayNameFor, book records
// via fetchBooks, badge names via BADGE_DEFS (meta.badge). Privacy is
// enforced server-side by the activity_feed_for RPC (share_activity).

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  activityFeed,
  displayNameFor,
  type ActivityEvent as LibActivityEvent,
} from '../lib/follows'
import { fetchBooks } from '../lib/catalog'
import { BADGE_DEFS } from '../lib/badges'
import type { Book } from '../data/books'
import { useApp } from '../contexts/AppContext'
import { useAuth } from '../contexts/AuthContext'
import { bnDigits } from '../lib/format'
import BookCover from './BookCover'

export type ActivityAction =
  | 'finished'
  | 'rated'
  | 'reviewed'
  | 'joined_club'
  | 'badge'

/**
 * View model for one feed row. The lib's ActivityEvent carries only
 * ids + meta ({ rating, club_name, badge }), so the loader resolves
 * actor names (public_profile_min RPC) and book records (catalog)
 * into this shape before render.
 */
export interface FeedItem {
  id: string
  actorName: string
  action: ActivityAction
  bookId?: string | null
  bookTitle?: string | null
  book?: Book | null
  rating?: number | null
  clubName?: string | null
  badgeName?: string | null
  createdAt: string
}

function relativeTime(iso: string, lang: 'bn' | 'en', t: (key: string) => string): string {
  const then = new Date(iso).getTime()
  if (!Number.isFinite(then)) return ''
  const diffMs = Date.now() - then
  if (diffMs < 60_000) return t('actJustNow')
  const mins = Math.floor(diffMs / 60_000)
  if (mins < 60) {
    const n = lang === 'bn' ? bnDigits(mins) : mins
    return `${n} ${t('actMinAgo')}`
  }
  const hours = Math.floor(mins / 60)
  if (hours < 24) {
    const n = lang === 'bn' ? bnDigits(hours) : hours
    return `${n} ${t('actHourAgo')}`
  }
  const days = Math.floor(hours / 24)
  const n = lang === 'bn' ? bnDigits(days) : days
  return `${n} ${t('actDayAgo')}`
}

function actionKey(action: ActivityAction): string {
  switch (action) {
    case 'finished':
      return 'actFinished'
    case 'rated':
      return 'actRated'
    case 'reviewed':
      return 'actReviewed'
    case 'joined_club':
      return 'actJoinedClub'
    case 'badge':
      return 'actEarnedBadge'
    default:
      return 'actFinished'
  }
}

export default function ActivityFeed() {
  const { t, lang, theme } = useApp()
  const { user } = useAuth()
  const [events, setEvents] = useState<FeedItem[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const rows: LibActivityEvent[] = await activityFeed(user?.id ?? null)
        // Resolve actor names (one RPC per distinct user) and book
        // records (one catalog read) into the view model.
        const ids = [...new Set(rows.map((r) => r.user_id))]
        const names = new Map<string, string>()
        await Promise.all(
          ids.map(async (id) => {
            names.set(id, (await displayNameFor(id)) ?? '')
          }),
        )
        const books = await fetchBooks()
        const byId = new Map(books.map((b) => [b.id, b]))
        const items: FeedItem[] = rows.map((r) => {
          const book = r.book_id ? byId.get(r.book_id) ?? null : null
          const meta = (r.meta ?? {}) as Record<string, unknown>
          const badgeKey = typeof meta.badge === 'string' ? meta.badge : ''
          const badgeDef = badgeKey
            ? BADGE_DEFS.find((d) => d.key === badgeKey)
            : undefined
          const clubName =
            typeof meta.club_name === 'string'
              ? meta.club_name
              : typeof meta.clubName === 'string'
                ? meta.clubName
                : null
          return {
            id: r.id,
            actorName: names.get(r.user_id) || t('reviewAnon'),
            action: r.type,
            bookId: r.book_id,
            bookTitle: book?.title ?? '',
            book,
            rating: typeof meta.rating === 'number' ? meta.rating : null,
            clubName,
            badgeName: badgeDef
              ? lang === 'bn'
                ? badgeDef.nameBn
                : badgeDef.nameEn
              : null,
            createdAt: r.created_at,
          }
        })
        if (alive) setEvents(items)
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [user?.id, lang])

  if (loading) {
    return <div className="py-8 text-center text-sm text-mut">{t('loading')}</div>
  }

  if (events.length === 0) {
    return (
      <div className="card px-6 py-10 text-center">
        <h3 className="font-serif text-lg font-bold text-ink">{t('actEmpty')}</h3>
        <p className="mt-1 text-sm text-mut">{t('actEmptySub')}</p>
      </div>
    )
  }

  return (
    <ul className="space-y-3">
      {events.map((event) => {
        const book = event.book ?? null
        const bookTitle = event.bookTitle ?? book?.title ?? ''
        const ratingText =
          event.action === 'rated' && typeof event.rating === 'number'
            ? ` ★${lang === 'bn' ? bnDigits(event.rating.toFixed(1)) : event.rating.toFixed(1)}`
            : ''
        const detail =
          event.action === 'joined_club'
            ? event.clubName ?? ''
            : event.action === 'badge'
              ? event.badgeName ?? ''
              : bookTitle
        return (
          <li
            key={event.id}
            className={`flex gap-3 rounded-2xl border p-3 ${
              theme === 'editorial'
                ? 'border-[#e6d9ba] bg-[#fffaf0]'
                : 'border-line bg-glass'
            }`}
          >
            <div
              aria-hidden="true"
              className="grid h-10 w-10 flex-none place-items-center rounded-full bg-acc font-bold text-white"
            >
              {event.actorName.charAt(0)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm leading-snug text-ink">
                <span className="font-bold">{event.actorName}</span>{' '}
                <span className="text-ink2">
                  {t(actionKey(event.action))}
                  {ratingText}
                </span>{' '}
                {detail ? (
                  event.bookId ? (
                    <Link
                      to={`/book/${event.bookId}`}
                      className="font-semibold text-acc hover:underline"
                    >
                      {detail}
                    </Link>
                  ) : (
                    <span className="font-semibold">{detail}</span>
                  )
                ) : null}
              </p>
              <p className="mt-0.5 text-xs text-mut">
                {relativeTime(event.createdAt, lang, t)}
              </p>
            </div>
            {book ? (
              <Link
                to={`/book/${book.id}`}
                className="w-10 flex-none"
                aria-label={book.title}
              >
                <BookCover book={book} className="w-full" />
              </Link>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}
