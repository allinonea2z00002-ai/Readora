// ChildrenSection — Home-page section "শিশুদের বই": children's books
// with an audio badge on books that have an audio_url.
//
// Props: the (already children's) book list. Books carry the optional
// `is_children` / `audio_url` fields, which are NOT on the base Book
// type — this component accepts Book & those optional fields, and only
// hides a book when is_children is explicitly false (so a pre-filtered
// list without the flag still renders).

import { Link } from 'react-router-dom'
import type { Book } from '../data/books'
import { useApp } from '../contexts/AppContext'
import BookCard from './BookCard'
import SectionHeader from './SectionHeader'
import EmptyState from './EmptyState'

export type ChildrenBook = Book & {
  isChildren?: boolean
  audioUrl?: string | null
}

interface Props {
  books: ChildrenBook[]
}

export default function ChildrenSection({ books }: Props) {
  const { t, theme } = useApp()
  const kids = books.filter((b) => b.isChildren !== false)

  // Per-theme density: minimal/library show a denser 5-column row like
  // the library grid; editorial/ivory keep the standard 4-column row.
  const gridCls =
    theme === 'library' || theme === 'minimal'
      ? 'grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5'
      : theme === 'editorial'
        ? 'grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4'
        : 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4'

  return (
    <section aria-label={t('childTitle')}>
      <SectionHeader
        title={t('childTitle')}
        action={<Link to="/library">{t('viewAll')}</Link>}
      />
      <p className="-mt-1 mb-3 text-sm text-mut">{t('childSub')}</p>
      {kids.length === 0 ? (
        <EmptyState title={t('childEmpty')} />
      ) : (
        <div className={gridCls}>
          {kids.map((book) => (
            <div key={book.id} className="relative">
              <BookCard book={book} />
              {book.audioUrl ? (
                <span className="pointer-events-none absolute right-2 top-2 flex items-center gap-1 rounded-full bg-ink/85 px-2 py-0.5 text-[11px] font-bold text-white">
                  <svg
                    viewBox="0 0 24 24"
                    width="12"
                    height="12"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M11 5 6 9H2v6h4l5 4V5Z" />
                    <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" />
                  </svg>
                  {t('childAudio')}
                </span>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
