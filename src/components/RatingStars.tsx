import { useState } from 'react'
import { stars } from '../lib/format'

interface Props {
  rating: number
  size?: number
  /** When set, the stars become buttons that call onRate(1..5). */
  editable?: boolean
  onRate?: (rating: number) => void
}

export default function RatingStars({ rating, size = 14, editable = false, onRate }: Props) {
  const [hover, setHover] = useState(0)
  const shown = editable && hover > 0 ? hover : Math.max(0, Math.min(5, Math.round(rating)))

  if (!editable) {
    return (
      <span
        className="inline-flex items-center text-gold"
        style={{ fontSize: size, lineHeight: 1, letterSpacing: 1 }}
        role="img"
        aria-label={`${rating} / 5`}
      >
        {stars(rating)}
      </span>
    )
  }

  return (
    <span
      className="inline-flex items-center text-gold"
      style={{ fontSize: size, lineHeight: 1, letterSpacing: 1 }}
      role="radiogroup"
      aria-label={`${rating} / 5`}
      onMouseLeave={() => setHover(0)}
    >
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={Math.round(rating) === n}
          aria-label={`${n} / 5`}
          onClick={() => onRate?.(n)}
          onMouseEnter={() => setHover(n)}
          onFocus={() => setHover(n)}
          onBlur={() => setHover(0)}
          className="min-h-0 bg-transparent p-0.5 text-gold transition-transform hover:scale-110"
          style={{ fontSize: size, lineHeight: 1 }}
        >
          {n <= shown ? '★' : '☆'}
        </button>
      ))}
    </span>
  )
}
