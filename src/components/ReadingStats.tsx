// Reading statistics section for the Dashboard (Batch 4).
//
// Renders stat tiles (pages / hours / books finished / streak, plus a
// focus tile when focus data is available), a weekly/monthly toggle, a
// 7-day (or 4-week) pages chart as inline SVG bars, and a genre
// breakdown as CSS bar rows. Pure CSS/SVG only — no chart library.
//
// Data: merged reading progress (local store + Supabase `reading_progress`)
// passed in as `progress` — the same shape DashboardPage already builds.
// When no prop is given, the local store is read directly, so the section
// works offline and for signed-out readers. Focus minutes come from the
// focus feature (src/lib/focus.ts, `focus_sessions`); the load is wrapped
// in try/catch and the focus tile simply hides when that data is absent.

import { useEffect, useMemo, useState } from 'react'
import { BOOKS } from '../data/books'
import { useApp } from '../contexts/AppContext'
import StatCard from './StatCard'
import {
  computeReadingStats,
  readLocalProgressEntries,
  type BookRef,
  type FocusSessionLike,
  type ProgressEntry,
} from '../lib/readingStats'
import { listFocusSessions } from '../lib/focus'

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

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

interface ReadingStatsProps {
  /** Merged progress rows (DashboardPage `progress` memo). Local store is
   *  read instead when this prop is omitted. */
  progress?: ProgressEntry[]
  /** Signed-in user id, or null for guests. Focus sessions are
   *  local-first, so guests still get their on-device focus minutes. */
  userId?: string | null
  /** A5 — the live book list (page counts + categories) from the DB,
   *  passed by DashboardPage. Falls back to the offline demo list only
   *  when the caller does not supply one, so stats for new DB books
   *  are no longer silently dropped. */
  books?: BookRef[]
}

export default function ReadingStats({ progress, userId, books }: ReadingStatsProps) {
  const { lang, theme } = useApp()
  const tx = useT()
  const [view, setView] = useState<'week' | 'month'>('week')
  const [focusSessions, setFocusSessions] = useState<FocusSessionLike[] | null>(null)

  const entries = useMemo<ProgressEntry[]>(
    () => progress ?? readLocalProgressEntries(),
    [progress],
  )

  // Focus minutes: local-first via src/lib/focus.ts. Any failure (module
  // or storage or Supabase) leaves focusSessions null and the focus tile
  // hides — the rest of the stats never depend on it.
  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        if (typeof listFocusSessions !== 'function') return
        const sessions = await listFocusSessions(userId ?? null)
        if (!alive) return
        setFocusSessions(sessions)
      } catch {
        if (alive) setFocusSessions(null)
      }
    })()
    return () => {
      alive = false
    }
  }, [userId])

  const stats = useMemo(
    () => computeReadingStats(entries, books ?? BOOKS, focusSessions),
    [entries, books, focusSessions],
  )

  const locale = lang === 'bn' ? 'bn-BD' : 'en-US'
  const fmt = (n: number): string => n.toLocaleString(locale)
  const fmtHours = (h: number): string =>
    h.toLocaleString(locale, { maximumFractionDigits: 1 })
  const dayLabel = (d: Date): string => tx(DAY_KEYS[d.getDay()], '')
  const shortDate = (d: Date): string =>
    d.toLocaleDateString(locale, { day: 'numeric', month: 'short' })

  const panelCls =
    theme === 'editorial'
      ? 'rounded-2xl border border-[#e6d9ba] bg-[#fffaf0] p-5'
      : theme === 'minimal'
        ? 'rounded-2xl border border-line bg-white p-5'
        : theme === 'library'
          ? 'rounded-xl border border-line bg-white p-4'
          : 'card p-5'
  const sectionTitleCls =
    theme === 'minimal' || theme === 'library' ? 'text-lg font-bold' : 'font-serif text-lg font-bold'

  const bars =
    view === 'week'
      ? stats.last7Days.map((d) => ({ label: dayLabel(d.date), pages: d.pages }))
      : stats.last4Weeks.map((w) => ({ label: shortDate(w.start), pages: w.pages }))
  const maxPages = Math.max(1, ...bars.map((b) => b.pages))

  const deltaText =
    stats.weekDeltaPct === null
      ? null
      : stats.weekDeltaPct === 0
        ? tx('statsSame', 'একই')
        : `${stats.weekDeltaPct > 0 ? '+' : ''}${fmt(stats.weekDeltaPct)}% ${
            stats.weekDeltaPct > 0 ? tx('statsMore', 'বেশি') : tx('statsFewer', 'কম')
          }`

  if (entries.length === 0) {
    return (
      <section aria-label={tx('statsTitle', 'পরিসংখ্যান')} className="mt-8">
        <h2 className={sectionTitleCls}>{tx('statsTitle', 'পরিসংখ্যান')}</h2>
        <div className={`${panelCls} mt-3`}>
          <p className="text-sm font-medium">{tx('statsNoData', 'এখনো পড়ার তথ্য নেই।')}</p>
          <p className="mt-1 text-sm text-mut">
            {tx(
              'statsNoDataSub',
              'একটা বই পড়া শুরু করলেই এখানে তোমার পরিসংখ্যান দেখা যাবে।',
            )}
          </p>
        </div>
      </section>
    )
  }

  const genreMax = Math.max(1, ...stats.genreBreakdown.map((g) => g.total))

  return (
    <section aria-label={tx('statsTitle', 'পরিসংখ্যান')} className="mt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className={sectionTitleCls}>{tx('statsTitle', 'পরিসংখ্যান')}</h2>
        <span className="text-xs text-mut">{tx('statsSub', 'তোমার পড়ার হিসাব এক নজরে।')}</span>
      </div>

      {/* Stat tiles */}
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard
          label={tx('statsPagesRead', 'পৃষ্ঠা পড়া')}
          value={fmt(stats.totalPagesRead)}
        />
        <StatCard
          label={tx('statsHoursRead', 'ঘণ্টা পড়া')}
          value={fmtHours(stats.estimatedHours)}
          sub={tx('statsEstimateNote', 'সময়ের হিসাব আনুমানিক — প্রতি পৃষ্ঠায় ২ মিনিট ধরা হয়েছে।')}
        />
        <StatCard
          label={tx('statsBooksFinished', 'বই শেষ')}
          value={fmt(stats.booksFinished)}
          sub={`${fmt(stats.booksStarted)} ${tx('statsBooksWord', 'টি বই')}`}
        />
        <StatCard
          label={tx('statsStreak', 'টানা পড়া')}
          value={`${fmt(stats.streakDays)} ${tx('statsDays', 'দিন')}`}
        />
      </div>
      {stats.focus !== null && (
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatCard
            label={tx('statsFocusWeek', 'ফোকাস (এই সপ্তাহে)')}
            value={`${fmt(stats.focus.thisWeekMinutes)} ${tx('statsMinutes', 'মিনিট')}`}
          />
          <StatCard
            label={tx('statsFocusTotal', 'মোট ফোকাস')}
            value={`${fmt(stats.focus.totalMinutes)} ${tx('statsMinutes', 'মিনিট')}`}
          />
        </div>
      )}

      {/* Weekly / monthly toggle + pages chart (inline SVG bars) */}
      <div className={`${panelCls} mt-4`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-bold">
            {view === 'week'
              ? tx('statsDailyPages', 'প্রতিদিনের পৃষ্ঠা')
              : tx('statsWeeklyPages', 'সাপ্তাহিক পৃষ্ঠা')}
          </h3>
          <div
            className="inline-flex rounded-full border border-line bg-glass p-1"
            role="group"
            aria-label={tx('statsTitle', 'পরিসংখ্যান')}
          >
            <button
              type="button"
              onClick={() => setView('week')}
              aria-pressed={view === 'week'}
              className={
                view === 'week'
                  ? 'rounded-full bg-acc px-3 py-1 text-sm font-medium text-white'
                  : 'rounded-full px-3 py-1 text-sm text-mut'
              }
            >
              {tx('statsWeek', 'সপ্তাহ')}
            </button>
            <button
              type="button"
              onClick={() => setView('month')}
              aria-pressed={view === 'month'}
              className={
                view === 'month'
                  ? 'rounded-full bg-acc px-3 py-1 text-sm font-medium text-white'
                  : 'rounded-full px-3 py-1 text-sm text-mut'
              }
            >
              {tx('statsMonth', 'মাস')}
            </button>
          </div>
        </div>

        <svg
          viewBox="0 0 360 168"
          className="mt-2 w-full"
          role="img"
          aria-label={
            view === 'week'
              ? tx('statsDailyPages', 'প্রতিদিনের পৃষ্ঠা')
              : tx('statsWeeklyPages', 'সাপ্তাহিক পৃষ্ঠা')
          }
        >
          {bars.map((b, i) => {
            const slot = 360 / bars.length
            const barW = Math.min(34, slot * 0.55)
            const x = slot * i + (slot - barW) / 2
            const chartH = 124
            const top = 22
            const h = b.pages > 0 ? Math.max(3, (b.pages / maxPages) * chartH) : 0
            const y = top + (chartH - h)
            return (
              <g key={i}>
                {b.pages > 0 && (
                  <text
                    x={x + barW / 2}
                    y={y - 6}
                    textAnchor="middle"
                    style={{ fill: 'var(--ink2)', fontSize: 11, fontWeight: 600 }}
                  >
                    {fmt(b.pages)}
                  </text>
                )}
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={h}
                  rx={4}
                  style={{ fill: 'var(--acc)' }}
                />
                <text
                  x={x + barW / 2}
                  y={162}
                  textAnchor="middle"
                  style={{ fill: 'var(--mut)', fontSize: 11 }}
                >
                  {b.label}
                </text>
              </g>
            )
          })}
        </svg>

        <p className="mt-2 text-xs text-mut">
          {tx('statsThisWeek', 'এই সপ্তাহে')}: {fmt(stats.thisWeekPages)}{' '}
          {tx('statsPages', 'পৃষ্ঠা')} · {tx('statsLastWeek', 'গত সপ্তাহে')}:{' '}
          {fmt(stats.lastWeekPages)} {tx('statsPages', 'পৃষ্ঠা')}
          {deltaText !== null && (
            <>
              {' '}
              ({tx('statsVsLastWeek', 'গত সপ্তাহের চেয়ে')} {deltaText})
            </>
          )}
        </p>
      </div>

      {/* Genre breakdown — CSS bar rows */}
      <div className={`${panelCls} mt-4`}>
        <h3 className="font-bold">{tx('statsGenre', 'ধরন অনুযায়ী পড়া')}</h3>
        {stats.genreBreakdown.length === 0 ? (
          <p className="mt-2 text-sm text-mut">
            {tx('statsNoGenre', 'এখনো কোনো ধরনের বই পড়া হয়নি।')}
          </p>
        ) : (
          <div className="mt-3 space-y-3">
            {stats.genreBreakdown.map((g) => (
              <div key={g.key}>
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-medium">
                    {lang === 'bn' ? g.labelBn : g.labelEn}
                  </span>
                  <span className="shrink-0 text-xs text-mut">
                    {fmt(g.total)} {tx('statsBooksWord', 'টি বই')} · {fmt(g.finished)}{' '}
                    {tx('statsFinishedShort', 'শেষ')}
                  </span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-line">
                  <div
                    className="h-full rounded-full bg-acc"
                    style={{ width: `${Math.round((g.total / genreMax) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="mt-3 text-xs text-mut">
          {tx('statsEstimateNote', 'সময়ের হিসাব আনুমানিক — প্রতি পৃষ্ঠায় ২ মিনিট ধরা হয়েছে।')}
        </p>
      </div>
    </section>
  )
}
