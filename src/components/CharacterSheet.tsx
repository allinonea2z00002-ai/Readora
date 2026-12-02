// CharacterSheet — compact, collapsible character reference for the
// reader. Same data as CharactersSection (src/lib/characters.ts), but
// denser: one row per character (initial + name + role badge); tapping
// a row expands its description, tapping again collapses it.
//
// Rendered as a bottom sheet in the TextReader pattern (fixed overlay,
// backdrop click closes, Escape closes). The parent controls `open` —
// typically a toolbar button in TextReader — and the sheet fetches only
// while open. When closed it renders nothing; with no characters it
// shows the empty note instead of an empty list.
//
// Text comes from t() (src/lib/i18n.ts: characterSheet* / role* keys).

import { useEffect, useState } from 'react'
import { useApp } from '../contexts/AppContext'
import { fetchCharacters } from '../lib/characters'
import type { Character } from '../lib/characters'

interface Props {
  /** The app's Book.id — the book slug, e.g. "nodir-dak". */
  bookId: string
  open: boolean
  onClose: () => void
}

export default function CharacterSheet({ bookId, open, onClose }: Props) {
  const { lang, t } = useApp()
  const [characters, setCharacters] = useState<Character[] | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    let alive = true
    setCharacters(null)
    setExpandedId(null)
    void fetchCharacters(bookId).then((rows) => {
      if (alive) setCharacters(rows)
    })
    return () => {
      alive = false
    }
  }, [bookId, open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={t('characterSheetTitle')}
    >
      <div
        className="max-h-[75dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-line bg-card p-5 shadow-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-ink">
            {t('characterSheetTitle')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="btn-ghost"
            aria-label={t('charactersClose')}
          >
            <svg
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>
        <p className="mt-1 text-xs text-mut">{t('characterSheetHint')}</p>

        {characters === null ? (
          <p className="mt-4 text-sm text-mut" role="status">
            {t('charactersLoading')}
          </p>
        ) : characters.length === 0 ? (
          <p className="mt-4 text-sm text-mut">{t('charactersEmpty')}</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {characters.map((c) => {
              const main = c.role === 'প্রধান'
              const name = lang === 'en' ? c.nameEn : c.name
              const desc = lang === 'en' ? c.descriptionEn : c.description
              const expanded = expandedId === c.id
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : c.id)}
                    aria-expanded={expanded}
                    className="flex w-full items-center gap-3 py-3 text-left"
                  >
                    <span
                      aria-hidden="true"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-acc text-sm font-bold text-white"
                    >
                      {name.trim().charAt(0) || '?'}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-ink">{name}</span>
                      <span
                        className={`mt-0.5 inline-block rounded-full px-2 py-px text-[11px] font-bold ${
                          main ? 'bg-acc text-white' : 'bg-line text-ink2'
                        }`}
                      >
                        {t(main ? 'roleMain' : 'roleSupporting')}
                      </span>
                    </span>
                    <svg
                      viewBox="0 0 24 24"
                      width="16"
                      height="16"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      className={`shrink-0 text-mut transition-transform ${expanded ? 'rotate-180' : ''}`}
                    >
                      <path d="m6 9 6 6 6-6" />
                    </svg>
                  </button>
                  {expanded && desc ? (
                    <p className="pb-3 pl-12 text-sm leading-relaxed text-ink2">{desc}</p>
                  ) : null}
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
