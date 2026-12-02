// ShelfPicker — modal listing the user's shelves with a toggle per shelf
// to add / remove the given book. Used from BookDetails (and anywhere a
// book can be shelved).
//
// Data layer: src/lib/shelves.ts (listShelves, createShelf, addToShelf,
// removeFromShelf, booksInShelf).

import { useEffect, useState } from 'react'
import {
  listShelves,
  createShelf,
  addToShelf,
  removeFromShelf,
  booksInShelf,
  shelfBookCounts,
  type Shelf as LibShelf,
} from '../lib/shelves'
import { useApp } from '../contexts/AppContext'
import { useAuth } from '../contexts/AuthContext'
import Modal from './Modal'

interface Shelf {
  id: string
  name: string
  isSystem: boolean
  bookCount: number
}

interface Props {
  bookId: string
  onClose: () => void
}

export default function ShelfPicker({ bookId, onClose }: Props) {
  const { t, toast } = useApp()
  const { user } = useAuth()
  const [shelves, setShelves] = useState<Shelf[]>([])
  const [inShelf, setInShelf] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [creating, setCreating] = useState(false)

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const rows: LibShelf[] = await listShelves(user?.id ?? null)
        const counts = await shelfBookCounts(user?.id ?? null)
        const list: Shelf[] = rows.map((r) => ({
          id: r.id,
          name: r.name,
          isSystem: r.is_system,
          bookCount: counts[r.id] ?? 0,
        }))
        if (!alive) return
        setShelves(list)
        // Membership: check each shelf's books for this book id.
        const member = new Set<string>()
        await Promise.all(
          list.map(async (shelf) => {
            try {
              const raw = (await booksInShelf(user?.id ?? null, shelf.id)) as unknown
              if (Array.isArray(raw)) {
                const has = raw.some((item) =>
                  typeof item === 'string'
                    ? item === bookId
                    : (item as { id?: string }).id === bookId,
                )
                if (has) member.add(shelf.id)
              }
            } catch {
              /* one shelf failing must not block the rest */
            }
          }),
        )
        if (alive) setInShelf(member)
      } finally {
        if (alive) setLoading(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [bookId, user?.id])

  const toggle = async (shelfId: string) => {
    if (busyId) return
    setBusyId(shelfId)
    try {
      const member = inShelf.has(shelfId)
      const ok = member
        ? await removeFromShelf(user?.id ?? null, shelfId, bookId)
        : await addToShelf(user?.id ?? null, shelfId, bookId)
      if (ok !== false) {
        setInShelf((prev) => {
          const next = new Set(prev)
          if (member) next.delete(shelfId)
          else next.add(shelfId)
          return next
        })
        setShelves((prev) =>
          prev.map((s) =>
            s.id === shelfId
              ? { ...s, bookCount: Math.max(0, s.bookCount + (member ? -1 : 1)) }
              : s,
          ),
        )
        toast(t(member ? 'shelfRemoved' : 'shelfAdded'))
      }
    } finally {
      setBusyId(null)
    }
  }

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
      const rows: LibShelf[] = await listShelves(user?.id ?? null)
      const counts = await shelfBookCounts(user?.id ?? null)
      const list: Shelf[] = rows.map((r) => ({
        id: r.id,
        name: r.name,
        isSystem: r.is_system,
        bookCount: counts[r.id] ?? 0,
      }))
      setShelves(list)
      // New shelf starts empty — add the book to it right away.
      const target =
        created && typeof created === 'object' && created.id
          ? created
          : list[list.length - 1]
      if (target) await toggle(target.id)
      toast(t('shelfCreated'))
    } finally {
      setCreating(false)
    }
  }

  return (
    <Modal title={t('shelfPickTitle')} onClose={onClose}>
      {loading ? (
        <p className="py-6 text-center text-sm text-mut">{t('loading')}</p>
      ) : shelves.length === 0 ? (
        <p className="py-4 text-center text-sm text-mut">
          {t('shelfPickEmpty')}
        </p>
      ) : (
        <ul className="space-y-2">
          {shelves.map((shelf) => {
            const member = inShelf.has(shelf.id)
            const busy = busyId === shelf.id
            return (
              <li key={shelf.id}>
                <button
                  type="button"
                  onClick={() => void toggle(shelf.id)}
                  disabled={busy}
                  aria-pressed={member}
                  className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-left transition-colors disabled:opacity-50 ${
                    member
                      ? 'border-acc bg-glass'
                      : 'border-line bg-glass hover:border-acc/50'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`grid h-6 w-6 flex-none place-items-center rounded-md border text-sm font-bold ${
                      member
                        ? 'border-acc bg-acc text-white'
                        : 'border-line bg-white text-transparent'
                    }`}
                  >
                    ✓
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-ink">
                      {shelf.name}
                    </span>
                    <span className="block text-xs text-mut">
                      {shelf.bookCount} {t('shelfBooks')}
                      {shelf.isSystem ? ` · ${t('shelfSystem')}` : ''}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      <div className="mt-4 border-t border-line pt-4">
        <label className="mb-1 block text-xs font-semibold text-mut">
          {t('shelfPickCreateHint')}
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
            className="input min-w-0 flex-1"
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
    </Modal>
  )
}
