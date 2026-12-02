// BadgeGrid — grid of badges (earned vs locked) for the Dashboard.
// Each earned badge has a share button that renders a QuoteCard-style
// share card onto a <canvas> (theme CSS variables, gold frame, READORA
// branding) with PNG download + Web Share.
//
// Data layer: src/lib/badges.ts (listBadges, userBadges).
// listBadges() returns all badges; userBadges() returns the earned
// badge ids (string[]) for the signed-in user.

import { useCallback, useEffect, useRef, useState } from 'react'
import { listBadges, type Badge as LibBadge } from '../lib/badges'
import { useApp } from '../contexts/AppContext'
import { useAuth } from '../contexts/AuthContext'

export interface Badge {
  id: string
  /** Display name (Bengali). */
  name: string
  description: string
  /** Typographic ornament shown on the badge, e.g. "✦" / "★". */
  icon?: string
}

const CARD_W = 1080
const CARD_H = 1350

function themeVar(name: string, fallback: string): string {
  try {
    const v = getComputedStyle(document.documentElement)
      .getPropertyValue(name)
      .trim()
    return v || fallback
  } catch {
    return fallback
  }
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let cur = ''
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w
    if (ctx.measureText(next).width <= maxWidth || !cur) {
      cur = next
    } else {
      lines.push(cur)
      cur = w
    }
  }
  if (cur) lines.push(cur)
  return lines
}

function drawBadgeCard(
  canvas: HTMLCanvasElement,
  badge: Badge,
): void {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const bg = themeVar('--bg', '#f6efe1')
  const bg2 = themeVar('--bg2', '#efe6d2')
  const ink = themeVar('--ink', '#1d2b22')
  const mut = themeVar('--mut', '#75816f')
  const acc = themeVar('--acc', '#177a4c')
  const gold = themeVar('--gold', '#a87b1f')

  canvas.width = CARD_W
  canvas.height = CARD_H

  const grad = ctx.createLinearGradient(0, 0, 0, CARD_H)
  grad.addColorStop(0, bg)
  grad.addColorStop(1, bg2)
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, CARD_W, CARD_H)

  ctx.strokeStyle = gold
  ctx.lineWidth = 3
  ctx.globalAlpha = 0.55
  ctx.strokeRect(48, 48, CARD_W - 96, CARD_H - 96)
  ctx.globalAlpha = 1

  // Gold medallion with the badge ornament.
  ctx.beginPath()
  ctx.arc(CARD_W / 2, 420, 150, 0, Math.PI * 2)
  ctx.fillStyle = gold
  ctx.fill()
  ctx.beginPath()
  ctx.arc(CARD_W / 2, 420, 128, 0, Math.PI * 2)
  ctx.fillStyle = bg
  ctx.fill()
  ctx.fillStyle = acc
  ctx.font = '700 150px "Noto Serif Bengali", Georgia, serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(badge.icon || '★', CARD_W / 2, 428)

  // Badge name — wraps so long Bengali names always fit.
  ctx.fillStyle = ink
  ctx.font = '700 64px "Noto Serif Bengali", Georgia, serif'
  const lines = wrapLines(ctx, badge.name, CARD_W - 220).slice(0, 3)
  let y = 700
  for (const line of lines) {
    ctx.fillText(line, CARD_W / 2, y)
    y += 92
  }

  ctx.fillStyle = mut
  ctx.font = '500 38px "Hind Siliguri", system-ui, sans-serif'
  const descLines = wrapLines(ctx, badge.description, CARD_W - 260).slice(0, 3)
  y += 30
  for (const line of descLines) {
    ctx.fillText(line, CARD_W / 2, y)
    y += 58
  }

  ctx.fillStyle = acc
  ctx.font = '800 40px "Hind Siliguri", system-ui, sans-serif'
  ctx.fillText('✦  READORA  ✦', CARD_W / 2, CARD_H - 110)
}

function BadgeShareCard({
  badge,
  onClose,
}: {
  badge: Badge
  onClose: () => void
}) {
  const { t, toast } = useApp()
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [busy, setBusy] = useState(false)
  const [canShareFile, setCanShareFile] = useState(false)

  const render = useCallback(() => {
    const canvas = canvasRef.current
    if (canvas) drawBadgeCard(canvas, badge)
  }, [badge])

  useEffect(() => {
    render()
    let alive = true
    try {
      void document.fonts?.ready.then(() => {
        if (alive) render()
      })
    } catch {
      /* fonts API unavailable — first render stands */
    }
    return () => {
      alive = false
    }
  }, [render])

  useEffect(() => {
    try {
      const probe = new File([new Blob(['x'], { type: 'image/png' })], 'badge.png', {
        type: 'image/png',
      })
      setCanShareFile(
        typeof navigator.share === 'function' &&
          typeof navigator.canShare === 'function' &&
          navigator.canShare({ files: [probe] }),
      )
    } catch {
      setCanShareFile(false)
    }
  }, [])

  const fileName = useCallback(() => {
    const slug = badge.name
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40)
    return `readora-badge${slug ? `-${slug}` : ''}.png`
  }, [badge.name])

  const download = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.toBlob((blob) => {
      if (!blob) return
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = fileName()
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 5000)
      toast(t('qcDownloaded'))
    }, 'image/png')
  }, [fileName, t, toast])

  const share = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    setBusy(true)
    canvas.toBlob((blob) => {
      setBusy(false)
      if (!blob) {
        download()
        return
      }
      const file = new File([blob], fileName(), { type: 'image/png' })
      if (
        typeof navigator.share === 'function' &&
          typeof navigator.canShare === 'function' &&
          navigator.canShare({ files: [file] })
      ) {
        void navigator
          .share({ files: [file], title: 'READORA', text: badge.name })
          .catch(() => {
            /* user cancelled the share sheet — not an error */
          })
      } else {
        download()
      }
    }, 'image/png')
  }, [download, fileName, badge.name])

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 px-3 pb-4 pt-10 md:items-center"
      role="dialog"
      aria-label={t('badgeShareTitle')}
      onClick={onClose}
    >
      <div className="card w-full max-w-md p-4" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-base font-bold text-ink">{t('badgeShareTitle')}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('qcClose')}
            className="grid h-9 w-9 place-items-center rounded-xl text-ink hover:bg-chip"
          >
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <canvas
          ref={canvasRef}
          width={CARD_W}
          height={CARD_H}
          className="mx-auto block w-full max-w-[320px] rounded-xl border border-line shadow-card"
        />
        <p className="mt-3 text-center text-sm font-bold text-ink">{badge.name}</p>
        <div className="mt-4 flex gap-2">
          <button type="button" onClick={download} className="btn-ghost flex-1">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3v12m0 0l-4-4m4 4l4-4M4 21h16" />
            </svg>
            {t('qcDownload')}
          </button>
          <button
            type="button"
            onClick={share}
            disabled={busy}
            className="btn-primary flex-1 disabled:opacity-50"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="18" cy="5" r="3" />
              <circle cx="6" cy="12" r="3" />
              <circle cx="18" cy="19" r="3" />
              <path d="M8.6 10.6l6.8-4.2M8.6 13.4l6.8 4.2" />
            </svg>
            {t('share')}
          </button>
        </div>
        {!canShareFile && (
          <p className="mt-2 text-center text-xs text-mut">{t('qcShareFallback')}</p>
        )}
      </div>
    </div>
  )
}

export default function BadgeGrid() {
  const { t, lang, theme } = useApp()
  const { user } = useAuth()
  const [badges, setBadges] = useState<Badge[]>([])
  const [earnedIds, setEarnedIds] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [sharing, setSharing] = useState<Badge | null>(null)

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        // listBadges() returns ALL badges with earnedAt (null = locked),
        // so one call gives both the grid and the earned set.
        const all: LibBadge[] = await listBadges(user?.id ?? null)
        if (!alive) return
        setBadges(
          all.map((b) => ({
            id: b.key,
            name: lang === 'bn' ? b.nameBn : b.nameEn,
            description: lang === 'bn' ? b.descBn : b.descEn,
            icon: b.icon,
          })),
        )
        setEarnedIds(
          new Set(all.filter((b) => b.earnedAt != null).map((b) => b.key)),
        )
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [user?.id, lang])

  // Per-theme density: minimal/library get the denser grid; editorial
  // gets warm bordered tiles.
  const gridCls =
    theme === 'library' || theme === 'minimal'
      ? 'grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4'
      : 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4'

  if (loading) {
    return <div className="py-8 text-center text-sm text-mut">{t('loading')}</div>
  }

  if (badges.length === 0) {
    return (
      <div className="card px-6 py-10 text-center">
        <h3 className="font-serif text-lg font-bold text-ink">{t('badgeEmpty')}</h3>
        <p className="mt-1 text-sm text-mut">{t('badgeEmptySub')}</p>
      </div>
    )
  }

  return (
    <div>
      <div className={gridCls}>
        {badges.map((badge) => {
          const earned = earnedIds.has(badge.id)
          return (
            <div
              key={badge.id}
              className={`flex flex-col items-center rounded-2xl border p-4 text-center ${
                earned
                  ? theme === 'editorial'
                    ? 'border-[#e6d9ba] bg-[#fffaf0] shadow-[0_6px_18px_rgba(90,70,25,0.10)]'
                    : 'border-line bg-glass'
                  : 'border-line bg-glass opacity-60'
              }`}
            >
              <div
                aria-hidden="true"
                className={`grid h-16 w-16 place-items-center rounded-full text-2xl ${
                  earned ? 'bg-gold text-white' : 'bg-chip text-mut'
                }`}
              >
                {earned ? (badge.icon || '★') : (
                  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="4" y="11" width="16" height="10" rx="2" />
                    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                  </svg>
                )}
              </div>
              <h3 className="mt-3 text-sm font-bold leading-snug text-ink">
                {badge.name}
              </h3>
              <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-mut">
                {badge.description}
              </p>
              <span
                className={`mt-2 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  earned ? 'bg-acc/10 text-acc' : 'bg-chip text-mut'
                }`}
              >
                {t(earned ? 'badgeEarned' : 'badgeLocked')}
              </span>
              {earned && (
                <button
                  type="button"
                  onClick={() => setSharing(badge)}
                  className="btn-ghost mt-3 !px-3 !py-1.5 text-xs"
                >
                  {t('badgeShare')}
                </button>
              )}
            </div>
          )
        })}
      </div>
      {sharing && (
        <BadgeShareCard badge={sharing} onClose={() => setSharing(null)} />
      )}
    </div>
  )
}
