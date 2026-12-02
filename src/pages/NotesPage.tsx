// NotesPage — "আমার নোট" / "My Notes" (Feature 1).
//
// Lists every highlight + note, grouped by book. Each item jumps back to
// its passage in the reader (/read/:id?chapter=&para=&hl= — see the
// integration patch spec for the ReaderPage wiring) and can open the
// Feature-2 QuoteCard share sheet.
//
// Data comes from src/lib/highlights.ts (Supabase when signed in, local
// fallback otherwise). Book titles resolve through the catalog layer.

import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../contexts/AppContext'
import { useAuth } from '../contexts/AuthContext'
import { fetchBooks } from '../lib/catalog'
import type { Book } from '../data/books'
import {
  HIGHLIGHT_BG,
  deleteHighlight,
  deleteNote,
  listAllHighlights,
  listAllNotes,
} from '../lib/highlights'
import type { Highlight, Note } from '../lib/highlights'
import QuoteCard from '../components/QuoteCard'

type Entry =
  | { kind: 'highlight'; highlight: Highlight; note?: Note }
  | { kind: 'note'; note: Note }

interface BookGroup {
  bookId: string
  book?: Book
  entries: Entry[]
}

export default function NotesPage() {
  const { t, toast, lang } = useApp()
  const { user } = useAuth()
  const bn = lang === 'bn'

  const [books, setBooks] = useState<Book[]>([])
  const [highlights, setHighlights] = useState<Highlight[]>([])
  const [notes, setNotes] = useState<Note[]>([])
  const [loaded, setLoaded] = useState(false)
  const [shareTarget, setShareTarget] = useState<{
    quote: string
    title: string
    author: string
  } | null>(null)

  const reload = useCallback(() => {
    const uid = user?.id ?? null
    void Promise.all([listAllHighlights(uid), listAllNotes(uid)]).then(([h, n]) => {
      setHighlights(h)
      setNotes(n)
      setLoaded(true)
    })
  }, [user?.id])

  useEffect(() => {
    reload()
  }, [reload])

  useEffect(() => {
    let cancelled = false
    void fetchBooks().then((list) => {
      if (!cancelled) setBooks(list)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const bookById = useMemo(() => {
    const map = new Map<string, Book>()
    for (const b of books) map.set(b.id, b)
    return map
  }, [books])

  const groups = useMemo<BookGroup[]>(() => {
    const noteByHighlight = new Map<string, Note>()
    const standalone: Note[] = []
    for (const n of notes) {
      if (n.highlight_id) noteByHighlight.set(n.highlight_id, n)
      else standalone.push(n)
    }
    const byBook = new Map<string, Entry[]>()
    const push = (bookId: string, e: Entry) => {
      const list = byBook.get(bookId) ?? []
      list.push(e)
      byBook.set(bookId, list)
    }
    for (const h of highlights) {
      push(h.book_id, { kind: 'highlight', highlight: h, note: noteByHighlight.get(h.id) })
    }
    for (const n of standalone) {
      push(n.book_id, { kind: 'note', note: n })
    }
    const out: BookGroup[] = []
    for (const [bookId, entries] of byBook) {
      entries.sort((a, b) => {
        const at = a.kind === 'highlight' ? a.highlight.created_at : a.note.created_at
        const bt = b.kind === 'highlight' ? b.highlight.created_at : b.note.created_at
        return at < bt ? 1 : -1
      })
      out.push({ bookId, book: bookById.get(bookId), entries })
    }
    out.sort((a, b) => (a.book?.title ?? a.bookId).localeCompare(b.book?.title ?? b.bookId))
    return out
  }, [highlights, notes, bookById])

  const handleDeleteHighlight = useCallback(
    (h: Highlight) => {
      void deleteHighlight(h.id, user?.id ?? null).then(() => {
        setHighlights((prev) => prev.filter((x) => x.id !== h.id))
        setNotes((prev) => prev.filter((n) => n.highlight_id !== h.id))
        toast(t('hlDeleted'))
      })
    },
    [user?.id, t, toast],
  )

  const handleDeleteNote = useCallback(
    (n: Note) => {
      void deleteNote(n.id, user?.id ?? null).then(() => {
        setNotes((prev) => prev.filter((x) => x.id !== n.id))
        toast(t('noteDeleted'))
      })
    },
    [user?.id, t, toast],
  )

  const openShare = useCallback(
    (quote: string, bookId: string) => {
      const book = bookById.get(bookId)
      setShareTarget({
        quote,
        title: book?.title ?? bookId,
        author: book?.author ?? '',
      })
    },
    [bookById],
  )

  const total = highlights.length + notes.filter((n) => !n.highlight_id).length

  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="section-title mb-1">{t('notesTitle')}</h1>
      <p className="mb-4 text-sm text-mut">
        {loaded
          ? `${total} ${t('notesCount')}`
          : t('loading')}
      </p>

      {loaded && total > 0 && (
        <div className="mb-4">
          <Link to="/notes/export" className="btn-primary">
            {t('exportPrint')}
          </Link>
        </div>
      )}

      {!user && (
        <p className="card mb-4 px-4 py-3 text-sm text-mut">{t('notesLocalOnly')}</p>
      )}

      {!loaded ? (
        <div className="flex justify-center py-16">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-acc" />
        </div>
      ) : groups.length === 0 ? (
        <div className="card px-6 py-12 text-center">
          <svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mx-auto mb-3 text-mut">
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
          </svg>
          <p className="font-bold text-ink">{t('notesEmpty')}</p>
          <p className="mt-1 text-sm text-mut">{t('notesEmptySub')}</p>
          <Link to="/library" className="btn-primary mt-5 inline-flex">
            {t('browseLib')}
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map((g) => (
            <section key={g.bookId}>
              <h2 className="mb-2 flex items-baseline gap-2 px-1">
                <span className="font-serif text-lg font-bold text-ink">
                  {g.book?.title ?? g.bookId}
                </span>
                {g.book?.author && (
                  <span className="truncate text-sm text-mut">{g.book.author}</span>
                )}
              </h2>
              <div className="space-y-3">
                {g.entries.map((e) => {
                  if (e.kind === 'highlight') {
                    const h = e.highlight
                    return (
                      <article key={h.id} className="card p-4">
                        <blockquote
                          className="border-l-4 pl-3 font-serif text-[15px] leading-relaxed text-ink"
                          style={{ borderColor: HIGHLIGHT_BG[h.colour] }}
                        >
                          <span style={{ background: HIGHLIGHT_BG[h.colour] }}>{h.text}</span>
                        </blockquote>
                        {e.note && (
                          <p className="mt-3 rounded-xl bg-chip px-3 py-2 text-sm text-ink2">
                            {e.note.text}
                          </p>
                        )}
                        <p className="mt-2 text-xs text-mut">
                          {new Date(h.created_at).toLocaleDateString(bn ? 'bn-BD' : 'en-GB', {
                            year: 'numeric',
                            month: 'short',
                            day: 'numeric',
                          })}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Link
                            to={`/read/${g.bookId}?chapter=${h.chapter}&para=${h.para}&hl=${h.id}`}
                            className="btn-ghost !px-3 !py-1.5 !text-xs"
                          >
                            {t('goToSpot')}
                          </Link>
                          <button
                            type="button"
                            onClick={() => openShare(h.text, g.bookId)}
                            className="btn-ghost !px-3 !py-1.5 !text-xs"
                          >
                            {t('qcShareQuote')}
                          </button>
                          {e.note && (
                            <button
                              type="button"
                              onClick={() => handleDeleteNote(e.note as Note)}
                              className="btn-ghost !px-3 !py-1.5 !text-xs"
                            >
                              {t('noteDelete')}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteHighlight(h)}
                            className="btn-ghost !px-3 !py-1.5 !text-xs"
                          >
                            {t('hlDelete')}
                          </button>
                        </div>
                      </article>
                    )
                  }
                  return (
                    <article key={e.note.id} className="card p-4">
                      <p className="rounded-xl bg-chip px-3 py-2 text-sm text-ink2">
                        {e.note.text}
                      </p>
                      <p className="mt-2 text-xs text-mut">
                        {new Date(e.note.created_at).toLocaleDateString(bn ? 'bn-BD' : 'en-GB', {
                          year: 'numeric',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => openShare(e.note.text, g.bookId)}
                          className="btn-ghost !px-3 !py-1.5 !text-xs"
                        >
                          {t('qcShareQuote')}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteNote(e.note)}
                          className="btn-ghost !px-3 !py-1.5 !text-xs"
                        >
                          {t('noteDelete')}
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {shareTarget && (
        <QuoteCard
          quote={shareTarget.quote}
          title={shareTarget.title}
          author={shareTarget.author}
          onClose={() => setShareTarget(null)}
        />
      )}
    </div>
  )
}
