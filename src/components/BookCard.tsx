import { Link } from 'react-router-dom'
import type { Book } from '../data/books'
import { useApp } from '../contexts/AppContext'
import { bnDigits } from '../lib/format'
import BookCover from './BookCover'
import RatingStars from './RatingStars'
import WishlistButton from './WishlistButton'

export default function BookCard({ book }: { book: Book }) {
  const { t, lang, theme } = useApp()
  const count = lang === 'bn' ? bnDigits(book.rc) : book.rc.toLocaleString('en')
  // Per-theme card character: editorial = warm magazine card with gold
  // accents; minimal/library = flat white card, compact padding;
  // ivory = default glass card.
  const cardCls =
    theme === 'editorial'
      ? 'group block overflow-hidden rounded-2xl border border-[#e6d9ba] bg-[#fffaf0] p-3 shadow-[0_6px_18px_rgba(90,70,25,0.10)] transition-transform hover:-translate-y-0.5'
      : theme === 'minimal'
        ? 'group block overflow-hidden rounded-2xl border border-line bg-white p-2 transition-transform hover:-translate-y-0.5'
        : theme === 'library'
          ? 'group block overflow-hidden rounded-2xl border border-line bg-white p-2 transition-transform hover:-translate-y-0.5'
          : 'card group block overflow-hidden p-3 transition-transform hover:-translate-y-0.5'
  const titleCls =
    theme === 'minimal' || theme === 'library'
      ? 'mt-3 line-clamp-2 text-[15px] font-bold leading-snug text-ink group-hover:text-acc'
      : 'mt-3 line-clamp-2 font-serif text-[15px] font-bold leading-snug text-ink group-hover:text-acc'
  return (
    <div className="relative">
      <Link to={`/book/${book.id}`} className={cardCls}>
        <div className="relative">
          <BookCover book={book} className="w-full" />
          <span
            className={`absolute left-2 top-2 rounded-full px-2 py-0.5 text-[11px] font-bold ${
              book.tier === 'premium' ? 'bg-gold text-white' : 'bg-white/90 text-ink'
            }`}
          >
            {book.tier === 'premium' ? `✦ ${t('premBadge')}` : t('free')}
          </span>
        </div>
        <h3 className={titleCls}>
          {book.title}
        </h3>
        <p className="mt-0.5 truncate text-[13px] text-mut">{book.author}</p>
        <div className="mt-1.5 flex items-center gap-1 text-[13px]">
          <RatingStars rating={book.rating} size={13} />
          <span className="font-semibold text-ink">{book.rating.toFixed(1)}</span>
          <span className="text-mut">({count})</span>
        </div>
        <p className="mt-1 text-xs text-mut">
          {book.format} · {lang === 'bn' ? bnDigits(book.pages) : book.pages} {t('pages')}
        </p>
      </Link>
      {/* Wishlist heart — outside the link so tapping it never
          navigates; compact icon-only form (batch 2). */}
      <div className="absolute right-2 top-2 z-10">
        <WishlistButton bookId={book.id} priceBdt={book.priceBdt} compact />
      </div>
    </div>
  )
}
