// AudioPlayer — audio player for a book's audio_url: play / pause,
// seek bar, playback speed (0.75 / 1 / 1.25 / 1.5), current / total
// time. Styled with the theme CSS variables (card / btn / text-mut /
// text-ink), so it matches all 4 themes.

import { useCallback, useEffect, useRef, useState } from 'react'
import { useApp } from '../contexts/AppContext'
import { bnDigits } from '../lib/format'

const SPEEDS = [0.75, 1, 1.25, 1.5] as const

interface Props {
  audioUrl: string
  title: string
}

function formatTime(totalSeconds: number, lang: 'bn' | 'en'): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) totalSeconds = 0
  const m = Math.floor(totalSeconds / 60)
  const s = Math.floor(totalSeconds % 60)
  const text = `${m}:${s.toString().padStart(2, '0')}`
  return lang === 'bn' ? bnDigits(text) : text
}

export default function AudioPlayer({ audioUrl, title }: Props) {
  const { t, lang, theme } = useApp()
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const [playing, setPlaying] = useState(false)
  const [current, setCurrent] = useState(0)
  const [duration, setDuration] = useState(0)
  const [rate, setRate] = useState<number>(1)
  const [ready, setReady] = useState(false)

  // Reset when the book (audio url) changes.
  useEffect(() => {
    setPlaying(false)
    setCurrent(0)
    setDuration(0)
    setReady(false)
  }, [audioUrl])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    audio.playbackRate = rate
  }, [rate])

  const toggle = useCallback(() => {
    const audio = audioRef.current
    if (!audio) return
    if (audio.paused) {
      void audio.play().catch(() => {
        /* play() rejects when interrupted — the paused state stands */
      })
    } else {
      audio.pause()
    }
  }, [])

  const seek = useCallback((value: number) => {
    const audio = audioRef.current
    if (!audio) return
    audio.currentTime = value
    setCurrent(value)
  }, [])

  const panelCls =
    theme === 'editorial'
      ? 'rounded-[20px] border border-[#e6d9ba] bg-[#fffaf0] p-4 shadow-[0_6px_18px_rgba(90,70,25,0.10)]'
      : theme === 'minimal' || theme === 'library'
        ? 'rounded-[20px] border border-line bg-white p-4'
        : 'card p-4'

  if (!audioUrl) {
    return (
      <div className={panelCls}>
        <p className="text-sm text-mut">{t('audioNoAudio')}</p>
      </div>
    )
  }

  const speedLabel = (v: number) =>
    `${lang === 'bn' ? bnDigits(v.toString()) : v}×`

  return (
    <div className={panelCls} aria-label={title}>
      <audio
        ref={audioRef}
        src={audioUrl}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          setDuration(e.currentTarget.duration || 0)
          setReady(true)
        }}
        onError={() => setReady(false)}
      />
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={toggle}
          aria-label={t(playing ? 'audioPause' : 'audioPlay')}
          className="grid h-11 w-11 flex-none place-items-center rounded-full bg-acc text-white transition-opacity hover:opacity-90"
        >
          {playing ? (
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
              <rect x="6" y="4" width="4" height="16" rx="1" />
              <rect x="14" y="4" width="4" height="16" rx="1" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true">
              <path d="M8 5.5v13l11-6.5Z" />
            </svg>
          )}
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-ink">{title}</p>
          <p className="text-xs text-mut">
            {!ready
              ? t('audioLoading')
              : `${formatTime(current, lang)} / ${formatTime(duration, lang)}`}
          </p>
        </div>
        <div
          className="flex flex-none items-center gap-1"
          role="group"
          aria-label={t('audioSpeed')}
        >
          {SPEEDS.map((speed) => (
            <button
              key={speed}
              type="button"
              onClick={() => setRate(speed)}
              aria-pressed={rate === speed}
              className={`rounded-lg px-2 py-1 text-xs font-bold ${
                rate === speed
                  ? 'bg-acc text-white'
                  : 'bg-glass text-mut hover:text-ink'
              }`}
            >
              {speedLabel(speed)}
            </button>
          ))}
        </div>
      </div>
      <input
        type="range"
        min={0}
        max={duration > 0 ? duration : 0}
        step={0.1}
        value={current}
        disabled={!ready || duration <= 0}
        onChange={(e) => seek(Number(e.target.value))}
        className="mt-3 w-full accent-[var(--acc)]"
        aria-label={t('audioSeek')}
      />
    </div>
  )
}
