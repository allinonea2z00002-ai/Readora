// NotificationBell — header bell with an unread-count badge and a
// dropdown listing notifications, plus mark-all-read.
//
// Data layer: src/lib/notifications.ts (listNotifications, unreadCount,
// markAllRead). listNotifications() returns AppNotification[]:
//   { id, title, body?, createdAt, read, link? }
// where `link` is an in-app path (e.g. "/book/nodir-dak") when the
// notification opens something.

import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  listNotifications,
  unreadCount,
  markAllRead,
  type AppNotification as LibNotification,
} from '../lib/notifications'
import { useApp } from '../contexts/AppContext'
import { useAuth } from '../contexts/AuthContext'
import { bnDigits } from '../lib/format'

export interface AppNotification {
  id: string
  title: string
  body?: string | null
  createdAt: string
  read: boolean
  /** In-app path to open, e.g. "/book/nodir-dak". */
  link?: string | null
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

export default function NotificationBell() {
  const { t, lang } = useApp()
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<AppNotification[]>([])
  const [unread, setUnread] = useState(0)
  const [loading, setLoading] = useState(false)
  const [marking, setMarking] = useState(false)
  const rootRef = useRef<HTMLDivElement | null>(null)

  // The lib rows carry bn/en titles + book_id; map them to the bell's
  // view model (one title/body in the current language, in-app link).
  const refresh = useCallback(async () => {
    try {
      const [list, count] = await Promise.all([
        listNotifications(user?.id ?? null),
        unreadCount(user?.id ?? null),
      ])
      setItems(
        list.map((n: LibNotification): AppNotification => ({
          id: n.id,
          title:
            (lang === 'bn' ? n.title_bn : n.title_en) ||
            n.title_en ||
            n.title_bn,
          body:
            (lang === 'bn' ? n.body_bn : n.body_en) ||
            n.body_en ||
            n.body_bn ||
            null,
          createdAt: n.created_at,
          read: n.is_read,
          link: n.book_id ? `/book/${n.book_id}` : null,
        })),
      )
      setUnread(count)
    } catch {
      /* signed out / offline — bell stays empty */
    }
  }, [user?.id, lang])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // Close the dropdown on outside click / Escape.
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open ])

  const toggleOpen = async () => {
    const next = !open
    setOpen(next)
    if (next) {
      setLoading(true)
      try {
        await refresh()
      } finally {
        setLoading(false)
      }
    }
  }

  const handleMarkAllRead = async () => {
    setMarking(true)
    try {
      const ok = await markAllRead(user?.id ?? null)
      if (ok !== false) {
        setItems((prev) => prev.map((n) => ({ ...n, read: true })))
        setUnread(0)
      }
    } finally {
      setMarking(false)
    }
  }

  const countLabel = lang === 'bn' ? bnDigits(unread) : unread

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        onClick={() => void toggleOpen()}
        aria-label={t('notifTitle')}
        aria-expanded={open}
        className="liquid-glass liquid-btn relative grid h-10 w-10 place-items-center rounded-full text-ink"
      >
        <span className="liquid-content grid place-items-center">
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        </span>
      </button>
      {unread > 0 && (
        <span className="pointer-events-none absolute -right-1 -top-1 z-10 grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[11px] font-bold text-white">
          {unread > 99 ? '99+' : countLabel}
        </span>
      )}

      {open && (
        <div className="card absolute right-0 z-[80] mt-2 w-[min(92vw,360px)] p-2 shadow-card">
          <div className="flex items-center justify-between px-2 py-1.5">
            <h2 className="text-sm font-bold text-ink">{t('notifTitle')}</h2>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => void handleMarkAllRead()}
                disabled={marking}
                className="text-xs font-semibold text-acc hover:underline disabled:opacity-50"
              >
                {t('notifMarkAllRead')}
              </button>
            )}
          </div>
          {loading ? (
            <p className="px-2 py-6 text-center text-sm text-mut">{t('loading')}</p>
          ) : items.length === 0 ? (
            <div className="px-2 py-6 text-center">
              <p className="text-sm font-semibold text-ink">{t('notifEmpty')}</p>
              <p className="mt-1 text-xs text-mut">{t('notifAllRead')}</p>
            </div>
          ) : (
            <ul className="max-h-96 space-y-1 overflow-y-auto">
              {items.map((item) => {
                const inner = (
                  <>
                    <span className="flex items-start gap-2">
                      <span
                        aria-hidden="true"
                        className={`mt-1.5 h-2 w-2 flex-none rounded-full ${
                          item.read ? 'bg-chip' : 'bg-acc'
                        }`}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold leading-snug text-ink">
                          {item.title}
                        </span>
                        {item.body ? (
                          <span className="mt-0.5 block text-xs leading-relaxed text-mut">
                            {item.body}
                          </span>
                        ) : null}
                        <span className="mt-1 block text-[11px] text-mut">
                          {relativeTime(item.createdAt, lang, t)}
                        </span>
                      </span>
                    </span>
                  </>
                )
                return (
                  <li key={item.id}>
                    {item.link ? (
                      <Link
                        to={item.link}
                        onClick={() => setOpen(false)}
                        className="block rounded-xl px-2 py-2 hover:bg-glass2"
                      >
                        {inner}
                      </Link>
                    ) : (
                      <div className="rounded-xl px-2 py-2">{inner}</div>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
