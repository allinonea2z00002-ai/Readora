// PublisherPage — route /publisher/:id. Publisher hero (logo from the
// `covers` storage bucket, name, description) + a grid of that
// publisher's books.
//
// Data layer: src/lib/publishers.ts (getPublisher, booksByPublisher).
// getPublisher returns { id, name, description, logoUrl?, website? } —
// logoUrl may be a full public URL or a `covers`-bucket storage path.

import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { Book } from '../data/books'
import { getPublisher, booksByPublisher } from '../lib/publishers'
import { supabase } from '../lib/supabase'
import { useApp } from '../contexts/AppContext'
import { bnDigits } from '../lib/format'
import BookCard from '../components/BookCard'
import EmptyState from '../components/EmptyState'

export interface Publisher {
  id: string
  name: string
  description: string
  /** Full public URL, or a path inside the `covers` bucket. */
  logoUrl?: string | null
}

function resolveLogoUrl(logoUrl: string | null | undefined): string | null {
  if (!logoUrl) return null
  if (logoUrl.startsWith('http://') || logoUrl.startsWith('https://')) {
    return logoUrl
  }
  try {
    return supabase.storage.from('covers').getPublicUrl(logoUrl).data.publicUrl
  } catch {
    return null
  }
}

export default function PublisherPage() {
  const { id } = useParams<{ id: string }>()
  const { t, lang, theme } = useApp()
  const [publisher, setPublisher] = useState<Publisher | null>(null)
  const [books, setBooks] = useState<Book[]>([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  useEffect(() => {
    if (!id) {
      setNotFound(true)
      setLoading(false)
      return
    }
    let alive = true
    setLoading(true)
    setNotFound(false)
    void (async () => {
      try {
        const [pub, list] = await Promise.all([
          getPublisher(id),
          booksByPublisher(id),
        ])
        if (!alive) return
        if (!pub) {
          setNotFound(true)
        } else {
          // The publishers table has no website column — the page shows
          // the logo (covers-bucket path or full URL) + description.
          setPublisher({
            id: pub.id,
            name: lang === 'bn' ? pub.name : pub.name_en ?? pub.name,
            description: pub.description ?? '',
            logoUrl: pub.logo_url,
          })
        }
        setBooks(list)
      } catch {
        if (alive) setNotFound(true)
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [id])

  // Per-theme hero: editorial = warm magazine hero with serif name and
  // gold rule; minimal/library = flat white hero, sans name, dense grid.
  const titleCls =
    theme === 'minimal' || theme === 'library'
      ? 'text-3xl font-bold text-ink'
      : 'font-serif text-3xl font-bold text-ink'
  const heroCls =
    theme === 'editorial'
      ? 'rounded-[20px] border border-[#e6d9ba] bg-[#fffaf0] p-5 shadow-[0_6px_18px_rgba(90,70,25,0.10)] sm:p-6'
      : theme === 'minimal' || theme === 'library'
        ? 'rounded-[20px] border border-line bg-white p-5 sm:p-6'
        : 'card p-5 sm:p-6'
  const gridCls =
    theme === 'library'
      ? 'mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5'
      : theme === 'editorial'
        ? 'mt-4 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4'
        : 'mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4'

  if (loading) {
    return <div className="py-16 text-center text-mut">{t('loading')}</div>
  }

  if (notFound || !publisher) {
    return (
      <div>
        <EmptyState title={t('pubNotFound')} />
        <p className="mt-4 text-center">
          <Link to="/library" className="font-semibold text-acc hover:underline">
            {t('back')}
          </Link>
        </p>
      </div>
    )
  }

  const logoUrl = resolveLogoUrl(publisher.logoUrl)
  const count = lang === 'bn' ? bnDigits(books.length) : books.length

  return (
    <div>
      <p className="mb-3">
        <Link to="/library" className="text-sm font-semibold text-acc hover:underline">
          ← {t('back')}
        </Link>
      </p>

      <div className={heroCls}>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
          {logoUrl ? (
            <img
              src={logoUrl}
              alt={publisher.name}
              className="h-20 w-20 flex-none rounded-2xl border border-line bg-white object-contain p-2"
            />
          ) : (
            <div
              aria-hidden="true"
              className="grid h-20 w-20 flex-none place-items-center rounded-2xl bg-acc font-serif text-3xl font-bold text-white"
            >
              {publisher.name.charAt(0)}
            </div>
          )}
          <div className="min-w-0">
            <h1 className={titleCls}>{publisher.name}</h1>
            <p className="mt-1 text-sm font-semibold text-mut">
              {count} {t('pubBooks')}
            </p>
            {publisher.description ? (
              <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-ink2">
                {publisher.description}
              </p>
            ) : null}
          </div>
        </div>
        {theme === 'editorial' && (
          <div className="mt-4 h-px bg-gold/40" aria-hidden="true" />
        )}
      </div>

      {books.length === 0 ? (
        <div className="mt-6">
          <EmptyState title={t('pubNoBooks')} />
        </div>
      ) : (
        <div className={gridCls}>
          {books.map((book) => (
            <BookCard key={book.id} book={book} />
          ))}
        </div>
      )}
    </div>
  )
}
