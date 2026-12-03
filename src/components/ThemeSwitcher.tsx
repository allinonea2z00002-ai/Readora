import { useEffect, useRef, useState } from 'react'
import { useApp } from '../contexts/AppContext'
import { THEMES } from '../lib/themes'

const SWATCH: Record<string, string> = {
  ivory: '#f6efe1',
  editorial: '#14532d',
  minimal: '#ffffff',
  library: '#12994a',
}

export default function ThemeSwitcher() {
  const { t, lang, theme, setTheme } = useApp()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onClick)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onClick)
      document.removeEventListener('keydown', onKey)
    }
  }, [open ])

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="liquid-glass flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-ink2 max-[399px]:px-2"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={t('theme')}
      >
        <span className="liquid-content flex items-center gap-1.5">
        <span
          className="h-3.5 w-3.5 rounded-full border border-line2"
          style={{ background: SWATCH[theme] ?? '#f6efe1' }}
          aria-hidden="true"
        />
        <span className="hidden sm:inline">{t('theme')}</span>
        </span>
      </button>
      {open && (
        <div
          role="listbox"
          className="absolute right-0 top-11 w-56 overflow-hidden rounded-2xl border border-line bg-glass2 shadow-card"
        >
          {THEMES.map((th) => (
            <button
              key={th.id}
              type="button"
              role="option"
              aria-selected={theme === th.id}
              onClick={() => {
                setTheme(th.id)
                setOpen(false)
              }}
              className={`flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm transition-colors hover:bg-chip ${
                theme === th.id ? 'font-semibold text-ink' : 'text-ink2'
              }`}
            >
              <span
                className="h-4 w-4 flex-none rounded-full border border-line2"
                style={{ background: SWATCH[th.id] }}
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{lang === 'bn' ? th.nameBn : th.nameEn}</span>
                <span className="block truncate text-xs text-mut">{lang === 'bn' ? th.descBn : th.descEn}</span>
              </span>
              {theme === th.id && <span aria-hidden="true">✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
