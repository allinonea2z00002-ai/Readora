// Focus timer (Batch 3, Feature 2).
//
// In-reader focus timer with session logging. Rendered as a floating
// clock button in the reader (mounted from TextReader — see
// .integration/batch3-feature2-patch.md for the exact anchor). It is
// deliberately NOT mounted inside the reader settings sheet: closing
// the sheet unmounts its contents, which would kill a running timer.
//
// Behaviour:
// - Presets 10 / 20 / 30 / 60 minutes + a custom minutes input (1–180).
// - Countdown (mm:ss) with a progress ring; Start / Pause / Resume / Stop.
// - On finish: gentle completion state (visual + one toast via the
//   onSessionEnd callback prop — no alarm sound, no audio files) and the
//   session is logged with logFocusSession (full minutes, completed).
// - On Stop: if at least one whole minute elapsed, the partial session is
//   logged as not completed; otherwise nothing is logged.
// - While running, setFocusQuiet(true) silences non-essential in-app
//   toasts (see src/lib/focus.ts). Quiet is cleared on pause, stop,
//   finish and unmount. This is in-app only — it cannot silence
//   OS-level notifications.
// - Works offline and for signed-out readers: logging always keeps the
//   local tally (src/lib/focus.ts); Supabase sync happens only when a
//   user is signed in and Supabase is configured.
//
// All user-facing strings come from t('…'); the keys are listed in
// .integration/batch3-feature2-patch.md (the coordinator adds them to
// src/lib/i18n.ts — this file must not be edited by this batch).

import { useCallback, useEffect, useRef, useState } from 'react'
import { useApp } from '../contexts/AppContext'
import { logFocusSession, setFocusQuiet } from '../lib/focus'
import { getReaderPanel, setReaderPanel, subscribeReaderPanel, toggleReaderPanel } from '../lib/readerPanels'

export interface FocusTimerProps {
  bookId: string | null
  userId: string | null
  /** Called once when a session finishes, so the parent can show one toast. */
  onSessionEnd?: (minutes: number) => void
}

const PRESETS = [10, 20, 30, 60]
const CUSTOM_MIN = 1
const CUSTOM_MAX = 180

type Status = 'idle' | 'running' | 'paused' | 'done'

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, totalSeconds)
  const m = Math.floor(s / 60)
  const sec = s % 60
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

export default function FocusTimer({ bookId, userId, onSessionEnd }: FocusTimerProps) {
  const { t } = useApp()
  // Shared with ReaderAmbient (src/lib/readerPanels.ts): only one reader
  // panel is open at a time — opening ambient sounds closes this panel.
  // The component itself stays mounted while closed, so a running timer
  // keeps counting down.
  const [open, setOpen] = useState(() => getReaderPanel() === 'focus')
  useEffect(() => subscribeReaderPanel((p) => setOpen(p === 'focus')), [])
  const [totalMinutes, setTotalMinutes] = useState(20)
  const [customMinutes, setCustomMinutes] = useState('')
  const [remainingSec, setRemainingSec] = useState(20 * 60)
  const [status, setStatus] = useState<Status>('idle')
  const endAtRef = useRef<number | null>(null)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const onSessionEndRef = useRef(onSessionEnd)
  onSessionEndRef.current = onSessionEnd

  const clearTimer = useCallback(() => {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current)
      intervalRef.current = null
    }
    endAtRef.current = null
  }, [])

  const finish = useCallback(() => {
    clearTimer()
    setFocusQuiet(false)
    setRemainingSec(0)
    setStatus('done')
    void logFocusSession(userId, {
      bookId,
      minutes: totalMinutes,
      completed: true,
    })
    onSessionEndRef.current?.(totalMinutes)
  }, [clearTimer, userId, bookId, totalMinutes])

  // Countdown tick — driven off a wall-clock end time so the display
  // stays accurate even if the tab is throttled.
  useEffect(() => {
    if (status !== 'running' || endAtRef.current === null) return
    const tick = () => {
      const end = endAtRef.current
      if (end === null) return
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000))
      setRemainingSec(left)
      if (left <= 0) finish()
    }
    tick()
    intervalRef.current = setInterval(tick, 250)
    return () => clearTimer()
  }, [status, finish, clearTimer])

  // Quiet mode never leaks: pausing, stopping, finishing or unmounting
  // always clears it.
  useEffect(() => {
    return () => {
      clearTimer()
      setFocusQuiet(false)
    }
  }, [clearTimer])

  const pickPreset = (m: number) => {
    if (status === 'running') return
    setTotalMinutes(m)
    setRemainingSec(m * 60)
    setCustomMinutes('')
    setStatus('idle')
  }

  const applyCustom = (raw: string) => {
    setCustomMinutes(raw)
    const n = Math.floor(Number(raw))
    if (!Number.isFinite(n) || n < CUSTOM_MIN || n > CUSTOM_MAX) return
    if (status === 'running') return
    setTotalMinutes(n)
    setRemainingSec(n * 60)
    setStatus('idle')
  }

  const start = () => {
    const total = totalMinutes * 60
    endAtRef.current = Date.now() + total * 1000
    setRemainingSec(total)
    setStatus('running')
    setFocusQuiet(true)
  }

  const pause = () => {
    clearTimer()
    setStatus('paused')
    setFocusQuiet(false)
  }

  const resume = () => {
    endAtRef.current = Date.now() + remainingSec * 1000
    setStatus('running')
    setFocusQuiet(true)
  }

  const stop = () => {
    clearTimer()
    setFocusQuiet(false)
    // Log a partial session only if at least one whole minute elapsed.
    const elapsedMin = Math.floor((totalMinutes * 60 - remainingSec) / 60)
    if (status !== 'idle' && elapsedMin >= 1) {
      void logFocusSession(userId, {
        bookId,
        minutes: elapsedMin,
        completed: false,
      })
    }
    setRemainingSec(totalMinutes * 60)
    setStatus('idle')
  }

  const dismissDone = () => {
    setRemainingSec(totalMinutes * 60)
    setStatus('idle')
  }

  const totalSec = totalMinutes * 60
  const progress = totalSec > 0 ? remainingSec / totalSec : 0
  const radius = 52
  const circumference = 2 * Math.PI * radius

  return (
    <>
      {/* Floating entry button — always visible in the reader. It sits
          above the PDF reader's single bottom control bar (bottom-48:
          the bar is ~115 px tall plus safe-area, so 192 px clears it
          with room to spare), so it never covers the zoom / page controls. */}
      <button
        type="button"
        onClick={() => toggleReaderPanel('focus')}
        aria-label={t('focusTimer')}
        aria-expanded={open}
        className="fixed bottom-48 right-4 z-40 grid h-12 w-12 place-items-center rounded-full border border-line bg-glass text-ink shadow-card backdrop-blur"
      >
        <svg
          viewBox="0 0 24 24"
          width="22"
          height="22"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="13" r="8" />
          <path d="M12 9v4l2.5 2.5" />
          <path d="M9 2h6" />
        </svg>
        {status === 'running' && (
          <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full bg-acc px-1 text-[10px] font-bold text-white">
            {Math.ceil(remainingSec / 60)}
          </span>
        )}
      </button>

      {open && (
        <div
          className="card fixed bottom-64 right-4 z-40 w-72 p-4"
          role="dialog"
          aria-label={t('focusTimer')}
        >
          <div className="mb-3 flex items-start justify-between gap-2">
            <div>
              <h3 className="font-bold text-ink">{t('focusTimer')}</h3>
              <p className="text-xs text-mut">{t('focusTimerSub')}</p>
            </div>
            <button
              type="button"
              onClick={() => setReaderPanel(null)}
              aria-label={t('close')}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-ink hover:bg-chip"
            >
              <svg
                viewBox="0 0 24 24"
                width="14"
                height="14"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>

          {/* Countdown ring */}
          <div className="mb-3 flex items-center justify-center">
            <div className="relative h-32 w-32">
              <svg viewBox="0 0 120 120" width="128" height="128" aria-hidden="true">
                <circle
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke="var(--line)"
                  strokeWidth="8"
                />
                <circle
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="8"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={circumference * (1 - progress)}
                  transform="rotate(-90 60 60)"
                  className="text-acc transition-[stroke-dashoffset] duration-300"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono text-2xl font-bold tabular-nums text-ink">
                  {formatClock(remainingSec)}
                </span>
                <span className="text-xs text-mut">
                  {totalMinutes} {t('focusMin')}
                </span>
              </div>
            </div>
          </div>

          {status === 'done' ? (
            <div className="text-center">
              <p className="mb-3 font-semibold text-ink">{t('focusDone')}</p>
              <button
                type="button"
                onClick={dismissDone}
                className="btn-primary w-full !py-2 !text-sm"
              >
                {t('focusAgain')}
              </button>
            </div>
          ) : (
            <>
              {/* Presets + custom length (only while idle/paused). */}
              <div
                className="mb-2 grid grid-cols-4 gap-2"
                role="group"
                aria-label={t('focusTimer')}
              >
                {PRESETS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={status === 'running'}
                    onClick={() => pickPreset(m)}
                    aria-pressed={totalMinutes === m && customMinutes === ''}
                    className={`rounded-xl border px-2 py-2 text-sm font-semibold ${
                      totalMinutes === m && customMinutes === ''
                        ? 'border-acc bg-acc text-white'
                        : 'border-line bg-input text-ink'
                    } disabled:opacity-40`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <label className="mb-3 block text-xs text-mut">
                {t('focusCustom')}
                <input
                  type="number"
                  min={CUSTOM_MIN}
                  max={CUSTOM_MAX}
                  value={customMinutes}
                  disabled={status === 'running'}
                  onChange={(e) => applyCustom(e.target.value)}
                  placeholder={String(totalMinutes)}
                  className="input mt-1"
                  aria-label={t('focusCustom')}
                />
              </label>

              <div className="flex gap-2">
                {status === 'running' ? (
                  <button
                    type="button"
                    onClick={pause}
                    className="btn-ghost flex-1 !py-2 !text-sm"
                  >
                    {t('focusPause')}
                  </button>
                ) : status === 'paused' ? (
                  <button
                    type="button"
                    onClick={resume}
                    className="btn-primary flex-1 !py-2 !text-sm"
                  >
                    {t('focusResume')}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={start}
                    className="btn-primary flex-1 !py-2 !text-sm"
                  >
                    {t('focusStart')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={stop}
                  disabled={status === 'idle'}
                  className="btn-ghost flex-1 !py-2 !text-sm disabled:opacity-40"
                >
                  {t('focusStop')}
                </button>
              </div>
            </>
          )}

          {status === 'running' && (
            <p className="mt-3 text-center text-xs text-mut">{t('focusQuietNote')}</p>
          )}
        </div>
      )}
    </>
  )
}
