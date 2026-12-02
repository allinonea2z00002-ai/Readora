// AmbientSounds — self-contained ambient sound player (Web Audio only,
// no audio files, no downloads, no new dependencies).
//
// Sounds (all synthesized locally in src/lib/ambientSounds.ts):
//   rain   — looped filtered white noise + gain LFO (patter)
//   forest — soft brown noise + random bird chirps (sine glissandi)
//   sea    — brown noise + slow gain LFO (waves)
//   night  — quiet noise bed + cricket chirps (pulsed sine bursts)
// Only one sound plays at a time; switching stops the old one cleanly.
// Unmounting stops playback and closes the AudioContext.
//
// Props:
//   compact?: boolean — true = small panel for embedding in a reader
//   settings sheet; false (default) = standalone card with title/subtitle.
//
// Strings come from t() (src/lib/i18n.ts: ambient* keys, merged by the
// batch-5 integrator). Mounted ONCE at the App level (see
// src/components/ReaderAmbient.tsx) — never inside a settings sheet,
// so closing a sheet never stops playback.
// No other wiring needed: the component owns its AudioContext and
// state. The chosen sound + volume are persisted in localStorage
// (keys readora_ambient_sound / readora_ambient_volume) and restored
// on load — the saved sound comes back as the selected sound (one tap
// resumes it). It is NOT auto-played on mount: browsers block audio
// before the first user gesture, so true autoplay is impossible.

import { useCallback, useEffect, useRef, useState } from 'react'
import { useApp } from '../contexts/AppContext'
import { startAmbientSound } from '../lib/ambientSounds'
import type { AmbientHandle, AmbientSoundId } from '../lib/ambientSounds'

export interface AmbientSoundsProps {
  /** Small panel for the reader settings sheet (default: standalone card). */
  compact?: boolean
}

const SOUND_LABEL_KEYS: Record<AmbientSoundId, string> = {
  rain: 'ambientRain',
  forest: 'ambientForest',
  sea: 'ambientSea',
  night: 'ambientNight',
}

const TIMER_OPTIONS = [0, 15, 30, 60] as const

function formatClock(totalSeconds: number): string {
  const s = Math.max(0, totalSeconds)
  const m = Math.floor(s / 60)
  const sec = s % 60
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

function RainIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17.5 13a4.5 4.5 0 0 0 .4-8.98 6 6 0 0 0-11.7 1.62A4 4 0 0 0 7 13h10.5Z" />
      <path d="M8 16.5 7 19M12 16.5 11 19M16 16.5 15 19" />
    </svg>
  )
}

function ForestIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 2 17 9h-2.5L19 15h-3.5L19 20H5l3.5-5H5l4.5-6H7l5-7Z" />
      <path d="M12 20v2" />
    </svg>
  )
}

function SeaIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 8c2.5 0 2.5 2 5 2s2.5-2 5-2 2.5 2 5 2 2.5-2 5-2" />
      <path d="M2 13c2.5 0 2.5 2 5 2s2.5-2 5-2 2.5 2 5 2 2.5-2 5-2" />
      <path d="M2 18c2.5 0 2.5 2 5 2s2.5-2 5-2 2.5 2 5 2 2.5-2 5-2" />
    </svg>
  )
}

function NightIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M20 13.5A8.5 8.5 0 0 1 10.5 4 8.5 8.5 0 1 0 20 13.5Z" />
      <path d="M17 3.5l.6 1.5 1.5.6-1.5.6-.6 1.5-.6-1.5-1.5-.6 1.5-.6.6-1.5Z" />
    </svg>
  )
}

const SOUND_ICONS: Record<AmbientSoundId, () => React.ReactElement> = {
  rain: RainIcon,
  forest: ForestIcon,
  sea: SeaIcon,
  night: NightIcon,
}

const SOUND_IDS: AmbientSoundId[] = ['rain', 'forest', 'sea', 'night']

// ---- Persistence (reconciliation fix) ----
// The chosen sound + volume survive a reload. The sound key holds the
// sound that was PLAYING when the page closed (cleared when the user
// stops it), so a stopped sound never resumes on its own. Autoplay on
// mount is impossible (browsers block audio before a gesture), so the
// saved sound is restored as the selected sound — one tap resumes it.
const SOUND_KEY = 'readora_ambient_sound'
const VOLUME_KEY = 'readora_ambient_volume'

function loadSavedSound(): AmbientSoundId | null {
  try {
    const v = localStorage.getItem(SOUND_KEY)
    return v !== null && (SOUND_IDS as string[]).includes(v) ? (v as AmbientSoundId) : null
  } catch {
    return null
  }
}

function loadSavedVolume(): number {
  try {
    const v = Number(localStorage.getItem(VOLUME_KEY))
    return Number.isFinite(v) ? Math.min(100, Math.max(0, Math.round(v))) : 60
  } catch {
    return 60
  }
}

function saveSound(id: AmbientSoundId | null): void {
  try {
    if (id) localStorage.setItem(SOUND_KEY, id)
    else localStorage.removeItem(SOUND_KEY)
  } catch {
    /* storage unavailable (e.g. private mode) — stay silent */
  }
}

function saveVolume(v: number): void {
  try {
    localStorage.setItem(VOLUME_KEY, String(v))
  } catch {
    /* storage unavailable — stay silent */
  }
}

export default function AmbientSounds({ compact = false }: AmbientSoundsProps) {
  const { t } = useApp()
  const at = (key: string): string => t(key)

  const [active, setActive] = useState<AmbientSoundId | null>(null)
  // Last chosen sound — restored from storage on load, so the reader
  // reopens with the previous choice selected (one tap resumes it).
  const [selected, setSelected] = useState<AmbientSoundId | null>(() => loadSavedSound())
  const [volume, setVolume] = useState<number>(() => loadSavedVolume())
  const [timerMin, setTimerMin] = useState<number>(0)
  const [remainingSec, setRemainingSec] = useState<number | null>(null)

  const ctxRef = useRef<AudioContext | null>(null)
  const handleRef = useRef<AmbientHandle | null>(null)
  const endAtRef = useRef<number | null>(null)

  const stopPlayback = useCallback(() => {
    handleRef.current?.stop()
    handleRef.current = null
    endAtRef.current = null
    setActive(null)
    setRemainingSec(null)
    // Stopped on purpose — forget the choice so it never resumes
    // on its own after a reload.
    setSelected(null)
    saveSound(null)
  }, [])

  const startPlayback = useCallback(
    async (id: AmbientSoundId) => {
      // Tapping the playing sound again stops it.
      if (id === active) {
        stopPlayback()
        return
      }
      handleRef.current?.stop()
      handleRef.current = null
      try {
        if (ctxRef.current === null) {
          ctxRef.current = new AudioContext()
        }
        const ctx = ctxRef.current
        if (ctx.state === 'suspended') await ctx.resume()
        handleRef.current = startAmbientSound(ctx, id, volume / 100)
        setActive(id)
        setSelected(id)
        saveSound(id)
        if (timerMin > 0) {
          endAtRef.current = Date.now() + timerMin * 60 * 1000
          setRemainingSec(timerMin * 60)
        } else {
          endAtRef.current = null
          setRemainingSec(null)
        }
      } catch {
        // AudioContext creation can fail (e.g. no audio device) — fail
        // silently; the UI simply stays stopped.
        stopPlayback()
      }
    },
    [active, timerMin, volume, stopPlayback],
  )

  // Volume changes apply live to the running sound.
  useEffect(() => {
    handleRef.current?.setVolume(volume / 100)
  }, [volume])

  // Volume survives a reload.
  useEffect(() => {
    saveVolume(volume)
  }, [volume])

  // Auto-stop timer tick — driven off a wall-clock end time so it stays
  // accurate even if the tab is throttled.
  useEffect(() => {
    if (active === null || timerMin === 0 || endAtRef.current === null) return
    const tick = () => {
      const end = endAtRef.current
      if (end === null) return
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000))
      setRemainingSec(left)
      if (left <= 0) stopPlayback()
    }
    tick()
    const id = setInterval(tick, 250)
    return () => clearInterval(id)
  }, [active, timerMin, stopPlayback])

  // Full cleanup on unmount: stop every node/timer and close the context.
  useEffect(() => {
    return () => {
      handleRef.current?.stop()
      handleRef.current = null
      const ctx = ctxRef.current
      ctxRef.current = null
      if (ctx !== null) void ctx.close()
    }
  }, [])

  const changeTimer = (m: number) => {
    setTimerMin(m)
    if (active !== null) {
      if (m > 0) {
        endAtRef.current = Date.now() + m * 60 * 1000
        setRemainingSec(m * 60)
      } else {
        endAtRef.current = null
        setRemainingSec(null)
      }
    }
  }

  const body = (
    <>
      {/* Sound selector */}
      <div
        className={compact ? 'mb-3 grid grid-cols-4 gap-2' : 'mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4'}
        role="group"
        aria-label={at('ambientTitle')}
      >
        {SOUND_IDS.map((id) => {
          const Icon = SOUND_ICONS[id]
          // Highlight = last chosen (restored from storage); the
          // "playing" label only while it is actually sounding.
          const isSelected = selected === id
          const isPlaying = active === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => void startPlayback(id)}
              aria-pressed={isPlaying}
              aria-label={`${at(SOUND_LABEL_KEYS[id])}${isPlaying ? ` — ${at('ambientPlaying')}` : ''}`}
              className={`flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 text-xs font-semibold transition-colors ${
                isSelected
                  ? 'border-acc bg-acc text-white'
                  : 'border-line bg-input text-ink2 hover:bg-chip'
              }`}
            >
              <Icon />
              <span>{at(SOUND_LABEL_KEYS[id])}</span>
            </button>
          )
        })}
      </div>

      {/* Volume */}
      <label className="mb-1 flex justify-between text-sm text-mut">
        <span>{at('ambientVolume')}</span>
        <b className="text-ink">{volume}%</b>
      </label>
      <input
        type="range"
        min={0}
        max={100}
        step={1}
        value={volume}
        onChange={(e) => setVolume(Number(e.target.value))}
        className="mb-3 w-full accent-[var(--acc)]"
        aria-label={at('ambientVolume')}
      />

      {/* Auto-stop timer */}
      <label className="mb-2 block text-sm text-mut">{at('ambientTimer')}</label>
      <div className="mb-2 flex gap-2" role="group" aria-label={at('ambientTimer')}>
        {TIMER_OPTIONS.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => changeTimer(m)}
            aria-pressed={timerMin === m}
            className={`flex-1 rounded-xl border px-2 py-2 text-sm font-semibold ${
              timerMin === m
                ? 'border-acc bg-acc text-white'
                : 'border-line bg-input text-ink hover:bg-chip'
            }`}
          >
            {m === 0 ? at('ambientTimerOff') : `${m} ${at('ambientMin')}`}
          </button>
        ))}
      </div>

      {/* Playing status + stop */}
      {active !== null && (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-xl bg-chip px-3 py-2.5">
          <span className="min-w-0 truncate text-sm font-semibold text-ink">
            {at(SOUND_LABEL_KEYS[active])} · {at('ambientPlaying')}
            {remainingSec !== null && (
              <span className="ml-2 font-mono tabular-nums text-mut">
                {formatClock(remainingSec)} {at('ambientRemaining')}
              </span>
            )}
          </span>
          <button
            type="button"
            onClick={stopPlayback}
            className="shrink-0 rounded-lg border border-line bg-glass px-3 py-1.5 text-xs font-semibold text-ink hover:bg-glass2"
          >
            {at('ambientStop')}
          </button>
        </div>
      )}
    </>
  )

  if (compact) {
    return (
      <div className="mb-5">
        <label className="mb-2 block text-sm text-mut">{at('ambientTitle')}</label>
        {body}
      </div>
    )
  }

  return (
    <div className="card p-4" role="group" aria-label={at('ambientTitle')}>
      <h3 className="mb-1 font-bold text-ink">{at('ambientTitle')}</h3>
      <p className="mb-4 text-xs text-mut">{at('ambientSub')}</p>
      {body}
    </div>
  )
}
