// WishlistButton — heart toggle for the wishlist, plus an optional
// target-price input: when the book's price drops to the target, the
// user gets notified (see src/lib/notifications.ts).
//
// Data layer: src/lib/wishlist.ts (isWishlisted, toggleWishlist,
// getTargetPrice, setTargetPrice). toggleWishlist returns the new
// wishlisted state (true = now on the wishlist).

import { useEffect, useState } from 'react'
import {
  isWishlisted,
  toggleWishlist,
  getTargetPrice,
  setTargetPrice,
} from '../lib/wishlist'
import { useApp } from '../contexts/AppContext'
import { useAuth } from '../contexts/AuthContext'
import { bnDigits } from '../lib/format'

interface Props {
  bookId: string
  /** Current selling price, shown next to the target-price input. */
  priceBdt?: number
  className?: string
  /** Icon-only heart (for book cards) — hides the label and the
   *  target-price section. */
  compact?: boolean
}

export default function WishlistButton({ bookId, priceBdt, className, compact = false }: Props) {
  const { t, lang, toast } = useApp()
  const { user } = useAuth()
  const [on, setOn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [showPrice, setShowPrice] = useState(false)
  const [price, setPrice] = useState('')
  const [savingPrice, setSavingPrice] = useState(false)

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const wished = await isWishlisted(user?.id ?? null, bookId)
        if (alive) setOn(wished === true)
      } catch {
        /* offline / signed out — starts un-wishlisted */
      }
      try {
        const target = await getTargetPrice(user?.id ?? null, bookId)
        if (alive && typeof target === 'number' && target > 0) {
          setPrice(String(target))
        }
      } catch {
        /* no target price stored */
      }
    })()
    return () => {
      alive = false
    }
  }, [bookId, user?.id])

  const handleToggle = async () => {
    if (busy) return
    setBusy(true)
    try {
      const next = await toggleWishlist(user?.id ?? null, bookId)
      const wished = typeof next === 'boolean' ? next : !on
      setOn(wished)
      if (!wished) setShowPrice(false)
      toast(t(wished ? 'wishAdded' : 'wishRemoved'))
    } finally {
      setBusy(false)
    }
  }

  const handleSavePrice = async () => {
    const value = price.trim() === '' ? null : Number(price)
    if (value !== null && (!Number.isFinite(value) || value <= 0)) return
    setSavingPrice(true)
    try {
      const ok = await setTargetPrice(user?.id ?? null, bookId, value)
      if (ok !== false) {
        toast(t(value === null ? 'wishTargetCleared' : 'wishTargetSaved'))
        if (value === null) setPrice('')
      }
    } finally {
      setSavingPrice(false)
    }
  }

  return (
    <div className={className}>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          void handleToggle()
        }}
        disabled={busy}
        aria-pressed={on}
        aria-label={t(on ? 'wishRemove' : 'wishAdd')}
        className={
          compact
            ? `grid h-8 w-8 place-items-center rounded-full shadow-card disabled:opacity-50 ${
                on ? 'bg-acc text-white' : 'bg-white/90 text-ink'
              }`
            : `btn-ghost inline-flex items-center gap-2 disabled:opacity-50 ${
                on ? '!border-acc !text-acc' : ''
              }`
        }
      >
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill={on ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
        </svg>
        {!compact && t(on ? 'wishRemove' : 'wishAdd')}
      </button>

      {on && !compact && (
        <div className="mt-2">
          <button
            type="button"
            onClick={() => setShowPrice((v) => !v)}
            className="text-xs font-semibold text-acc hover:underline"
            aria-expanded={showPrice}
          >
            {t('wishTargetPrice')}
            {price !== '' ? ` — ৳${lang === 'bn' ? bnDigits(price) : price}` : ''}
          </button>
          {showPrice && (
            <div className="mt-2 flex gap-2">
              <input
                type="number"
                inputMode="numeric"
                min={1}
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder={t('wishTargetPh')}
                className="input min-w-0 flex-1"
                aria-label={t('wishTargetPrice')}
              />
              <button
                type="button"
                onClick={() => void handleSavePrice()}
                disabled={savingPrice}
                className="btn-primary flex-none !px-3 !py-2 text-sm disabled:opacity-50"
              >
                {t('shelfSave')}
              </button>
              {price !== '' && (
                <button
                  type="button"
                  onClick={() => {
                    setPrice('')
                    void setTargetPrice(user?.id ?? null, bookId, null).then(() =>
                      toast(t('wishTargetCleared')),
                    )
                  }}
                  className="btn-ghost flex-none !px-3 !py-2 text-sm"
                >
                  {t('wishTargetClear')}
                </button>
              )}
            </div>
          )}
          {typeof priceBdt === 'number' && priceBdt > 0 && (
            <p className="mt-1 text-xs text-mut">
              {t('wishCurrentPrice')}: ৳
              {lang === 'bn' ? bnDigits(priceBdt) : priceBdt}
            </p>
          )}
        </div>
      )}
    </div>
  )
}
