// QuoteCard — Feature 2: renders a beautiful share card for a selected /
// highlighted line onto a <canvas> and offers PNG download + Web Share.
//
// The card is styled in the ACTIVE theme's colours: it reads the CSS
// custom properties (--bg, --ink, --mut, --acc, --gold) live from
// documentElement, so it matches whichever theme the reader is using —
// no theme's colours are hardcoded here. Bengali + Latin text both render
// through the canvas font stack ("Noto Serif Bengali", serif).

import { useCallback, useEffect, useRef, useState } from 'react'
import { useApp } from '../contexts/AppContext'

export type QuoteCardProps = {
  quote: string
  title: string
  author: string
  onClose: () => void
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

function drawCard(canvas: HTMLCanvasElement, quote: string, title: string, author: string): void {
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

  // Background: soft vertical blend of the theme's two page colours.
  const grad = ctx.createLinearGradient(0, 0, 0, CARD_H)
  grad.addColorStop(0, bg)
  grad.addColorStop(1, bg2)
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, CARD_W, CARD_H)

  // Gold frame.
  ctx.strokeStyle = gold
  ctx.lineWidth = 3
  ctx.globalAlpha = 0.55
  ctx.strokeRect(48, 48, CARD_W - 96, CARD_H - 96)
  ctx.globalAlpha = 1

  // Accent rule above the quote.
  ctx.fillStyle = gold
  ctx.fillRect(CARD_W / 2 - 60, 150, 120, 5)

  // Big opening quote mark.
  ctx.fillStyle = acc
  ctx.font = '700 200px "Noto Serif Bengali", Georgia, serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText('“', CARD_W / 2, 330)

  // Quote text — size shrinks for long quotes so it always fits.
  const quoteLen = quote.length
  const fontSize = quoteLen <= 120 ? 56 : quoteLen <= 240 ? 48 : 40
  const lineHeight = Math.round(fontSize * 1.65)
  ctx.fillStyle = ink
  ctx.font = `600 ${fontSize}px "Noto Serif Bengali", Georgia, serif`
  const maxW = CARD_W - 220
  const lines = wrapLines(ctx, quote, maxW)
  const maxLines = 12
  const shown = lines.slice(0, maxLines)
  const blockH = shown.length * lineHeight
  let y = 400 + (560 - blockH) / 2
  for (const line of shown) {
    ctx.fillText(line, CARD_W / 2, y)
    y += lineHeight
  }
  if (lines.length > maxLines) {
    ctx.fillStyle = mut
    ctx.font = `500 ${Math.round(fontSize * 0.7)}px "Hind Siliguri", system-ui, sans-serif`
    ctx.fillText('…', CARD_W / 2, y)
  }

  // Divider + book credit.
  const creditY = 1010
  ctx.strokeStyle = gold
  ctx.lineWidth = 2
  ctx.globalAlpha = 0.6
  ctx.beginPath()
  ctx.moveTo(CARD_W / 2 - 90, creditY)
  ctx.lineTo(CARD_W / 2 + 90, creditY)
  ctx.stroke()
  ctx.globalAlpha = 1

  ctx.fillStyle = ink
  ctx.font = '700 44px "Noto Serif Bengali", Georgia, serif'
  ctx.fillText(title, CARD_W / 2, creditY + 72)
  ctx.fillStyle = mut
  ctx.font = '500 36px "Hind Siliguri", system-ui, sans-serif'
  ctx.fillText(author, CARD_W / 2, creditY + 128)

  // Branding.
  ctx.fillStyle = acc
  ctx.font = '800 40px "Hind Siliguri", system-ui, sans-serif'
  ctx.fillText('✦  READORA  ✦', CARD_W / 2, CARD_H - 110)
}

export default function QuoteCard({ quote, title, author, onClose }: QuoteCardProps) {
  const { t, toast } = useApp()
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [canShareFile, setCanShareFile] = useState(false)
  const [busy, setBusy] = useState(false)

  const render = useCallback(() => {
    const canvas = canvasRef.current
    if (canvas) drawCard(canvas, quote, title, author)
  }, [quote, title, author])

  useEffect(() => {
    render()
    // Re-render once webfonts arrive so Bengali glyphs draw in the serif.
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
      const probe = new File([new Blob(['x'], { type: 'image/png' })], 'quote.png', {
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
    const slug = title
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40)
    return `readora-quote${slug ? `-${slug}` : ''}.png`
  }, [title])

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
          .share({ files: [file], title: 'READORA', text: quote })
          .catch(() => {
            /* user cancelled the share sheet — not an error */
          })
      } else {
        download()
      }
    }, 'image/png')
  }, [download, fileName, quote])

  return (
    <div
      className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 px-3 pb-4 pt-10 md:items-center"
      role="dialog"
      aria-label={t('qcShareQuote')}
      onClick={onClose}
    >
      <div
        className="card w-full max-w-md p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-base font-bold text-ink">{t('qcShareQuote')}</h3>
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

        <p className="mt-3 line-clamp-3 text-center text-sm text-mut">
          “{quote}”
        </p>

        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={download}
            className="btn-ghost flex-1"
          >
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
