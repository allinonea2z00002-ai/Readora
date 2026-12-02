// ExportNotesPage — notes PDF export (Feature: notes PDF export).
//
// Routes (see .integration/batch3-feature3-patch.md):
//   /notes/export           — all highlights + notes, grouped by book
//   /notes/export/:bookId   — one book only
//
// Export is browser print-to-PDF — no new dependency, no server, no
// network. The page renders a clean print-friendly document and the
// "প্রিন্ট / PDF সেভ করো" button calls window.print(); the user picks
// "Save as PDF" in the print dialog. Works fully offline and signed-out:
// data comes from src/lib/highlights.ts, which reads localStorage first
// and merges Supabase rows only when a user is signed in.
//
// Print rules live in the <style> block below (scoped to this page):
// app chrome (.app-header, .app-bottomnav, .aurora, footer) and the
// on-screen toolbar are hidden, colours are forced to black-on-white,
// and a highlight + its note never splits across pages.

import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useApp } from '../contexts/AppContext'
import { useAuth } from '../contexts/AuthContext'
import { fetchBooks } from '../lib/catalog'
import type { Book } from '../data/books'
import {
  HIGHLIGHT_BG,
  listAllHighlights,
  listAllNotes,
} from '../lib/highlights'
import type { Highlight, Note } from '../lib/highlights'
import BookCover from '../components/BookCover'
import EmptyState from '../components/EmptyState'
import SectionHeader from '../components/SectionHeader'

type Entry =
  | { kind: 'highlight'; highlight: Highlight; note?: Note }
  | { kind: 'note'; note: Note }

interface BookGroup {
  bookId: string
  book?: Book
  entries: Entry[]
}

export default function ExportNotesPage() {
  const { t, lang } = useApp()
  const { user } = useAuth()
  const { bookId } = useParams<{ bookId?: string }>()
  const bn = lang === 'bn'

  const [books, setBooks] = useState<Book[]>([])
  const [highlights, setHighlights] = useState<Highlight[]>([])
  const [notes, setNotes] = useState<Note[]>([])
  const [loaded, setLoaded] = useState(false)
  // Book filter — only used on the all-notes route (/notes/export).
  const [filterBookId, setFilterBookId] = useState<string>('all')

  useEffect(() => {
    const uid = user?.id ?? null
    void Promise.all([listAllHighlights(uid), listAllNotes(uid)]).then(([h, n]) => {
      setHighlights(h)
      setNotes(n)
      setLoaded(true)
    })
  }, [user?.id])

  useEffect(() => {
    let cancelled = false
    void fetchBooks().then((list) => {
      if (!cancelled) setBooks(list)
    })
    return () => {
      cancelled = true
    }
  }, [])

  // A single-book route locks the filter to that book.
  useEffect(() => {
    setFilterBookId(bookId ?? 'all')
  }, [bookId])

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
    const push = (id: string, e: Entry) => {
      const list = byBook.get(id) ?? []
      list.push(e)
      byBook.set(id, list)
    }
    for (const h of highlights) {
      push(h.book_id, { kind: 'highlight', highlight: h, note: noteByHighlight.get(h.id) })
    }
    for (const n of standalone) {
      push(n.book_id, { kind: 'note', note: n })
    }
    const out: BookGroup[] = []
    for (const [id, entries] of byBook) {
      // Oldest first — the export reads like a document, in reading order.
      entries.sort((a, b) => {
        const at = a.kind === 'highlight' ? a.highlight.created_at : a.note.created_at
        const bt = b.kind === 'highlight' ? b.highlight.created_at : b.note.created_at
        return at < bt ? -1 : 1
      })
      out.push({ bookId: id, book: bookById.get(id), entries })
    }
    out.sort((a, b) => (a.book?.title ?? a.bookId).localeCompare(b.book?.title ?? b.bookId))
    return out
  }, [highlights, notes, bookById])

  const visibleGroups = useMemo(() => {
    if (filterBookId === 'all') return groups
    return groups.filter((g) => g.bookId === filterBookId)
  }, [groups, filterBookId])

  const totalEntries = visibleGroups.reduce((sum, g) => sum + g.entries.length, 0)

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString(bn ? 'bn-BD' : 'en-GB', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })

  const handlePrint = () => {
    window.print()
  }

  return (
    <div className="mx-auto max-w-3xl">
      <style>{`
        @media print {
          /* Hide the app chrome — header, bottom nav, aurora backdrop, footer. */
          .app-header, .app-bottomnav, .aurora, footer { display: none !important; }
          /* Hide the on-screen toolbar (print button, filter, back link). */
          .export-toolbar { display: none !important; }
          body { background: #fff !important; color: #000 !important; }
          main { padding: 0 !important; max-width: none !important; }
          .export-doc, .export-doc * { color: #000 !important; }
          .export-entry { break-inside: avoid; page-break-inside: avoid; }
          .export-book { break-before: page; page-break-before: always; }
          .export-book:first-of-type { break-before: auto; page-break-before: auto; }
          .export-mark {
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
        }
      `}</style>

      {/* On-screen toolbar — hidden in print. */}
      <div className="export-toolbar mb-4 flex flex-wrap items-center gap-2">
        <Link to="/notes" className="btn-ghost !px-3 !py-1.5 !text-xs">
          {t('exportBackToNotes')}
        </Link>
        {!bookId && loaded && groups.length > 0 && (
          <label className="ml-auto flex items-center gap-2 text-sm text-mut">
            {t('exportFilterLabel')}
            <select
              value={filterBookId}
              onChange={(e) => setFilterBookId(e.target.value)}
              className="input select !w-auto !py-1.5 text-sm"
              aria-label={t('exportFilterLabel')}
            >
              <option value="all">{t('exportAllBooks')}</option>
              {groups.map((g) => (
                <option key={g.bookId} value={g.bookId}>
                  {g.book?.title ?? g.bookId}
                </option>
              ))}
            </select>
          </label>
        )}
        <button
          type="button"
          onClick={handlePrint}
          disabled={!loaded || totalEntries === 0}
          className="btn-primary ml-auto"
        >
          {t('exportPrint')}
        </button>
      </div>

      {!loaded ? (
        <div className="flex justify-center py-16">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-acc" />
        </div>
      ) : visibleGroups.length === 0 ? (
        <EmptyState title={t('exportEmpty')} sub={t('exportEmptySub')} />
      ) : (
        <div className="export-doc">
          <h1 className="section-title mb-1">{t('exportTitle')}</h1>
          <p className="mb-6 text-sm text-mut">
            {`${totalEntries} ${t('notesCount')} · ${formatDate(new Date().toISOString())}`}
          </p>

          {visibleGroups.map((g) => (
            <section key={g.bookId} className="export-book mb-8">
              <SectionHeader
                title={g.book?.title ?? g.bookId}
                action={`${g.entries.length} ${t('notesCount')}`}
              />
              <div className="mb-3 flex items-center gap-3">
                {g.book && <BookCover book={g.book} className="w-14 flex-none" />}
                {g.book?.author && <p className="text-sm text-mut">{g.book.author}</p>}
              </div>
              <div className="space-y-4">
                {g.entries.map((e) => {
                  if (e.kind === 'highlight') {
                    const h = e.highlight
                    return (
                      <article key={h.id} className="export-entry card p-4">
                        <blockquote className="border-l-4 pl-3 font-serif text-[15px] leading-relaxed text-ink" style={{ borderColor: HIGHLIGHT_BG[h.colour] }}>
                          <span className="export-mark" style={{ background: HIGHLIGHT_BG[h.colour] }}>
                            {h.text}
                          </span>
                        </blockquote>
                        {e.note && (
                          <p className="mt-3 rounded-xl bg-chip px-3 py-2 text-sm text-ink2">
                            <span className="font-semibold">{t('exportNoteLabel')}: </span>
                            {e.note.text}
                          </p>
                        )}
                        <p className="mt-2 text-xs text-mut">{formatDate(h.created_at)}</p>
                      </article>
                    )
                  }
                  return (
                    <article key={e.note.id} className="export-entry card p-4">
                      <p className="rounded-xl bg-chip px-3 py-2 text-sm text-ink2">
                        <span className="font-semibold">{t('exportNoteLabel')}: </span>
                        {e.note.text}
                      </p>
                      <p className="mt-2 text-xs text-mut">{formatDate(e.note.created_at)}</p>
                    </article>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
