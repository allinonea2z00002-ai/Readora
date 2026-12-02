import type { Book } from '../data/books'
import { PATTERNS } from '../data/books'
import { cn } from '../lib/format'
import { useApp } from '../contexts/AppContext'

interface Props {
  book: Book
  className?: string
}

export default function BookCover({ book, className }: Props) {
  const { theme } = useApp()
  const pattern = PATTERNS[book.pat % PATTERNS.length] ?? ''
  // Per-theme cover character: editorial = spine radius (magazine book
  // spine); minimal = flat, no pattern overlay; library = no ornament,
  // category-first; ivory = default patterned cover.
  const radius =
    theme === 'editorial' ? '6px 15px 15px 6px' : theme === 'minimal' || theme === 'library' ? '12px' : undefined
  const titleCls =
    theme === 'minimal' || theme === 'library'
      ? 'text-base font-bold leading-snug'
      : 'font-serif text-base font-bold leading-snug'
  // Uploaded cover art (authors upload to the public `covers` bucket) wins
  // over the generated gradient cover when present.
  if (book.coverUrl) {
    return (
      <img
        src={book.coverUrl}
        alt={book.title}
        className={cn('rounded-xl object-cover shadow-card', className)}
        style={{ aspectRatio: '3 / 4', ...(radius ? { borderRadius: radius } : {}) }}
      />
    )
  }
  return (
    <div
      className={cn('relative flex flex-col justify-between overflow-hidden rounded-xl p-3 text-white', className)}
      style={{
        background: `linear-gradient(150deg, ${book.c1}, ${book.c2})`,
        aspectRatio: '3 / 4',
        ...(radius ? { borderRadius: radius } : {}),
      }}
      aria-label={book.title}
    >
      {theme !== 'minimal' && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{ backgroundImage: pattern, backgroundSize: 'auto' }}
          aria-hidden="true"
        />
      )}
      <div className="relative flex items-start justify-between">
        {theme !== 'library' && <span className="font-serif text-2xl leading-none opacity-90">{book.orn}</span>}
        <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide">
          {book.format}
        </span>
      </div>
      <div className="relative">
        <div className={titleCls}>{book.title}</div>
        <div className="mt-1 text-xs opacity-85">{book.author}</div>
      </div>
    </div>
  )
}
