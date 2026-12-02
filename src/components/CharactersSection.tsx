// CharactersSection — the "চরিত্র" section for the Book Details page.
//
// Fetches the book's characters from Supabase (src/lib/characters.ts)
// and renders one card per character: initial avatar, name, role badge
// and description, in the current language. States:
//   * loading — a single muted line (the page keeps its layout);
//   * loaded with no characters — renders nothing, so the details page
//     never shows an empty section for books without character data;
//   * loaded with characters — the section, under a SectionHeader like
//     the "বই সম্পর্কে" / reviews sections on the same page.
//   * fetch error — fetchCharacters returns [], so the section hides;
//     nothing is shown that would mislead the reader.
//
// Text comes from t() (src/lib/i18n.ts: characters* / role* keys).

import { useEffect, useState } from 'react'
import { useApp } from '../contexts/AppContext'
import SectionHeader from './SectionHeader'
import { fetchCharacters } from '../lib/characters'
import type { Character } from '../lib/characters'

interface Props {
  /** The app's Book.id — the book slug, e.g. "nodir-dak". */
  bookId: string
}

/** First letter of the name, for the initial avatar circle. */
function initialOf(name: string): string {
  const first = name.trim().charAt(0)
  return first || '?'
}

function CharacterCard({
  character,
  lang,
  t,
}: {
  character: Character
  lang: 'bn' | 'en'
  t: (key: string) => string
}) {
  const main = character.role === 'প্রধান'
  const name = lang === 'en' ? character.nameEn : character.name
  const desc = lang === 'en' ? character.descriptionEn : character.description
  const roleLabel = t(main ? 'roleMain' : 'roleSupporting')
  return (
    <article className="rounded-2xl border border-line bg-card p-4 shadow-card">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-acc text-lg font-bold text-white"
        >
          {initialOf(name)}
        </span>
        <div className="min-w-0">
          <h3 className="text-[15px] font-bold text-ink">{name}</h3>
          <span
            className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${
              main ? 'bg-acc text-white' : 'bg-line text-ink2'
            }`}
          >
            {roleLabel}
          </span>
        </div>
      </div>
      {desc ? <p className="mt-3 text-sm leading-relaxed text-ink2">{desc}</p> : null}
    </article>
  )
}

export default function CharactersSection({ bookId }: Props) {
  const { lang, t } = useApp()
  const [characters, setCharacters] = useState<Character[] | null>(null)

  useEffect(() => {
    let alive = true
    setCharacters(null)
    void fetchCharacters(bookId).then((rows) => {
      if (alive) setCharacters(rows)
    })
    return () => {
      alive = false
    }
  }, [bookId])

  if (characters === null) {
    return (
      <p className="text-sm text-mut" role="status">
        {t('charactersLoading')}
      </p>
    )
  }

  // No characters for this book: hide the section entirely.
  if (characters.length === 0) return null

  return (
    <section aria-label={t('charactersTitle')}>
      <SectionHeader title={t('charactersTitle')} />
      <p className="-mt-1 mb-3 text-sm text-mut">{t('charactersSub')}</p>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {characters.map((c) => (
          <CharacterCard key={c.id} character={c} lang={lang} t={t} />
        ))}
      </div>
    </section>
  )
}
