// ShelvesPage — the user's own shelves (system: "পরে পড়বো", "প্রিয় বই"
// + custom shelves). Create / rename / delete custom shelves and view /
// remove the books inside the selected shelf.
//
// Data layer: src/lib/shelves.ts (listShelves, createShelf, renameShelf,
// addToShelf, removeFromShelf, booksInShelf, deleteShelf).

import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Book } from '../data/books'
import { fetchBooks } from '../lib/catalog'
import {
  listShelves,
  createShelf,
  renameShelf,
  deleteShelf,
  booksInShelf,
  removeFromShelf,
  shelfBookCounts,
  type Shelf as LibShelf,
} from '../lib/shelves'
import { useApp } from '../contexts/AppContext'
import { useAuth } from '../contexts/AuthContext'
import { bnDigits } from '../lib/format'
import BookCover from '../components/BookCover'
import EmptyState from '../components/EmptyState'

/** Shape returned by listShelves() in src/lib/shelves.ts. */
export interface Shelf {
  id: string
  name: string
  /** True for the built-in shelves ("পরে পড়বো", "প্রিয় বই") — they can
   *  never be renamed or deleted. */
  isSystem: boolean
  bookCount: number
}

function normaliseBooks(raw: unknown, allBooks: Book[]): Book[] {
  if (!Array.isArray(raw)) return []
  if (raw.length === 0) return []
  if (typeof raw[0] === 'string') {
    const ids = new Set(raw as string[])
    return allBooks.filter((b) => ids.has(b.id))
  }
  return raw as Book[]
}

export default function ShelvesPage() {
  const { t, lang, theme, toast } = useApp()
  const { user } = useAuth()
  const [shelves, setShelves] = useState<Shelf[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [books, setBooks] = useState<Book[]>([])
  const [loading, setLoading] = useState(true)
  const [booksLoading, setBooksLoading] = useState(false)
  const [newName, setNewName] = useState('')
  const [creating, setCreating] = useState(false)
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  const loadShelves = useCallback(async () => {
    const rows: LibShelf[] = await listShelves(user?.id ?? null)
    const counts = await shelfBookCounts(user?.id ?? null)
    const list: Shelf[] = rows.map((r) => ({
      id: r.id,
      name: r.name,
      isSystem: r.is_system,
      bookCount: counts[r.id] ?? 0,
    }))
    setShelves(list)
    return list
  }, [user?.id])

  useEffect(() => {
    if (!user) {
      setLoading(false)
      return
    }
    let alive = true
    setLoading(true)
    void loadShelves()
      .then((list) => {
        if (!alive) return
        if (list.length > 0) setSelectedId(list[0].id)
        setLoading(false)
      })
      .catch(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [user, loadShelves])

  const loadBooks = useCallback(async (shelfId: string) => {
    setBooksLoading(true)
    try {
      const raw = (await booksInShelf(user?.id ?? null, shelfId)) as unknown
      const all = await fetchBooks()
      setBooks(normaliseBooks(raw, all))
    } catch {
      setBooks([])
    } finally {
      setBooksLoading(false)
    }
  }, [user?.id])

  useEffect(() => {
    if (!selectedId) {
      setBooks([])
      return
    }
    void loadBooks(selectedId)
  }, [selectedId, loadBooks])

  const selected = shelves.find((s) => s.id === selectedId) ?? null

  const handleCreate = async () => {
    const name = newName.trim()
    if (!name) {
      toast(t('shelfNameEmpty'))
      return
    }
    setCreating(true)
    try {
      const created = await createShelf(user?.id ?? null, name)
      setNewName('')
      const list = await loadShelves()
      if (created && typeof created === 'object' && created.id) {
        setSelectedId(created.id)
      } else if (list.length > 0) {
        setSelectedId(list[list.length - 1].id)
      }
      toast(t('shelfCreated'))
    } finally {
      setCreating(false)
    }
  }

  const handleRename = async (id: string) => {
    const name = renameValue.trim()
    if (!name) {
      toast(t('shelfNameEmpty'))
      return
    }
    const ok = await renameShelf(user?.id ?? null, id, name)
    if (ok !== false) {
      await loadShelves()
      setRenamingId(null)
      toast(t('shelfRenamed'))
    }
  }

  const handleDelete = async (id: string) => {
    const ok = await deleteShelf(user?.id ?? null, id)
    if (ok !== false) {
      setConfirmDeleteId(null)
      const list = await loadShelves()
      if (selectedId === id) setSelectedId(list.length > 0 ? list[0].id : null)
      toast(t('shelfDeleted'))
    }
  }

  const handleRemoveBook = async (bookId: string) => {
    if (!selectedId) return
    const ok = await removeFromShelf(user?.id ?? null, selectedId, bookId)
    if (ok !== false) {
      setBooks((prev) => prev.filter((b) => b.id !== bookId))
      setShelves((prev) =>
        prev.map((s) =>
          s.id === selectedId
            ? { ...s, bookCount: Math.max(0, s.bookCount - 1) }
            : s,
        ),
      )
      toast(t('shelfRemoved'))
    }
  }

  // Per-theme layout: editorial = warm magazine panel + serif title;
  // minimal/library = flat white panel, sans title, denser book grid.
  const titleCls =
    theme === 'minimal' || theme === 'library'
      ? 'text-3xl font-bold text-ink'
      : 'font-serif text-3xl font-bold text-ink'
  const panelCls =
    theme === 'editorial'
      ? 'rounded-[20px] border border-[#e6d9ba] bg-[#fffaf0] p-4 shadow-[0_6px_18px_rgba(90,70,25,0.10)]'
      : theme === 'minimal' || theme === 'library'
        ? 'rounded-[20px] border border-line bg-white p-4'
        : 'card p-4'
  const gridCls =
    theme === 'library'
      ? 'grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5'
      : theme === 'editorial'
        ? 'grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4'
        : 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4'

  if (!user) {
    return (
      <div>
        <h1 className={titleCls}>{t('shelvesTitle')}</h1>
        <div className="mt-6">
          <EmptyState title={t('shelfSignIn')} sub={t('shelvesSub')} />
          <p className="mt-4 text-center">
            <Link to="/auth" className="font-semibold text-acc hover:underline">
              {t('shelfSignIn')}
            </Link>
          </p>
        </div>
      </div>
    )
  }

  if (loading) {
    return <div className="py-16 text-center text-mut">{t('loading')}</div>
  }

  return (
    <div>
      <h1 className={titleCls}>{t('shelvesTitle')}</h1>
      <p className="mt-1 text-[15px] text-ink2">{t('shelvesSub')}</p>

      {/* Create a custom shelf */}
      <div className={`${panelCls} mt-5`}>
        <label className="mb-1 block text-xs font-semibold text-mut">
          {t('shelfCreate')}
        </label>
        <div className="flex gap-2">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleCreate()
            }}
            placeholder={t('shelfNamePh')}
            className="input flex-1"
            aria-label={t('shelfNamePh')}
            maxLength={60}
          />
          <button
            type="button"
            onClick={() => void handleCreate()}
            disabled={creating}
            className="btn-gold flex-none disabled:opacity-50"
          >
            {t('shelfCreateBtn')}
          </button>
        </div>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[280px_1fr]">
        {/* Shelf list */}
        <div className="space-y-2">
          {shelves.length === 0 ? (
            <EmptyState title={t('shelfPickEmpty')} sub={t('shelvesSub')} />
          ) : (
            shelves.map((shelf) => {
              const active = shelf.id === selectedId
              const count =
                lang === 'bn' ? bnDigits(shelf.bookCount) : shelf.bookCount
              return (
                <div
                  key={shelf.id}
                  className={`rounded-2xl border p-3 ${
                    active
                      ? 'border-acc bg-glass'
                      : 'border-line bg-glass hover:border-acc/50'
                  }`}
                >
                  {renamingId === shelf.id ? (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={renameValue}
                        onChange={(e) => setRenameValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleRename(shelf.id)
                          if (e.key === 'Escape') setRenamingId(null)
                        }}
                        className="input min-w-0 flex-1 !py-1.5 text-sm"
                        aria-label={t('shelfRename')}
                        maxLength={60}
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={() => void handleRename(shelf.id)}
                        className="btn-primary flex-none !px-3 !py-1.5 text-sm"
                      >
                        {t('shelfSave')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingId(null)}
                        className="btn-ghost flex-none !px-3 !py-1.5 text-sm"
                      >
                        {t('shelfCancel')}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setSelectedId(shelf.id)}
                      className="flex w-full items-center justify-between gap-2 text-left"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-bold text-ink">
                          {shelf.name}
                        </span>
                        <span className="block text-xs text-mut">
                          {count} {t('shelfBooks')}
                          {shelf.isSystem ? ` · ${t('shelfSystem')}` : ''}
                        </span>
                      </span>
                      <span className="flex-none text-lg text-acc" aria-hidden="true">
                        {active ? '›' : ''}
                      </span>
                    </button>
                  )}
                  {!shelf.isSystem && renamingId !== shelf.id && (
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(shelf.id)
                          setRenameValue(shelf.name)
                        }}
                        className="text-xs font-semibold text-acc hover:underline"
                      >
                        {t('shelfRename')}
                      </button>
                      {confirmDeleteId === shelf.id ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleDelete(shelf.id)}
                            className="text-xs font-semibold text-red-600 hover:underline"
                          >
                            {t('shelfDeleteConfirm')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-xs font-semibold text-mut hover:underline"
                          >
                            {t('shelfCancel')}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(shelf.id)}
                          className="text-xs font-semibold text-red-600 hover:underline"
                        >
                          {t('shelfDelete')}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>

        {/* Books in the selected shelf */}
        <div>
          {selected && (
            <h2 className="mb-3 text-lg font-bold text-ink">
              {selected.name}{' '}
              <span className="text-sm font-normal text-mut">
                ({lang === 'bn' ? bnDigits(books.length) : books.length}{' '}
                {t('shelfBooks')})
              </span>
            </h2>
          )}
          {booksLoading ? (
            <div className="py-10 text-center text-mut">{t('loading')}</div>
          ) : books.length === 0 ? (
            <EmptyState title={t('shelfEmpty')} sub={t('shelfEmptySub')} />
          ) : (
            <div className={gridCls}>
              {books.map((book) => (
                <div key={book.id} className="relative">
                  <Link to={`/book/${book.id}`} className="block">
                    <BookCover book={book} className="w-full" />
                    <h3 className="mt-2 line-clamp-2 text-[15px] font-bold leading-snug text-ink">
                      {book.title}
                    </h3>
                    <p className="truncate text-[13px] text-mut">{book.author}</p>
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleRemoveBook(book.id)}
                    className="mt-2 w-full rounded-xl border border-line bg-glass px-3 py-1.5 text-xs font-semibold text-red-600 hover:bg-glass2"
                  >
                    ✕ {t('shelfRemoveBook')}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
