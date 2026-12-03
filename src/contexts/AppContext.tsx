import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { Lang } from '../lib/i18n'
import { translate } from '../lib/i18n'
import { isFocusQuiet } from '../lib/focus'
import type { ThemeId } from '../lib/themes'
import { applyTheme, getSavedTheme } from '../lib/themes'

interface AppContextValue {
  lang: Lang
  setLang: (lang: Lang) => void
  theme: ThemeId
  setTheme: (theme: ThemeId) => void
  t: (key: string) => string
  toast: (msg: string) => void
}

const AppContext = createContext<AppContextValue | null>(null)

const LANG_KEY = 'readora_lang'

/** Accent colour per theme (C29) — mirrors the --acc values in
 *  src/index.css and the pre-paint script in index.html. The
 *  theme-color meta drives the browser chrome / PWA status bar. */
const THEME_COLORS: Record<ThemeId, string> = {
  ivory: '#177a4c',
  editorial: '#14532d',
  minimal: '#16a34a',
  library: '#12994a',
}

function syncThemeColor(theme: ThemeId): void {
  try {
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', THEME_COLORS[theme])
  } catch {
    // ignore — the pre-paint script in index.html already set a default
  }
}

function getSavedLang(): Lang {
  try {
    const saved = localStorage.getItem(LANG_KEY)
    if (saved === 'bn' || saved === 'en') return saved
  } catch {
    // storage unavailable — fall through
  }
  return 'bn'
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(getSavedLang)
  const [theme, setThemeState] = useState<ThemeId>(getSavedTheme)
  const [toastMsg, setToastMsg] = useState<string | null>(null)
  const toastTimer = useRef<number | null>(null)

  useEffect(() => {
    applyTheme(theme)
    syncThemeColor(theme)
  }, [theme])

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  useEffect(() => {
    return () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
    }
  }, [])

  const setLang = useCallback((next: Lang) => {
    setLangState(next)
    try {
      localStorage.setItem(LANG_KEY, next)
    } catch {
      // ignore storage errors
    }
  }, [])

  const setTheme = useCallback((next: ThemeId) => {
    setThemeState(next)
    applyTheme(next)
  }, [])

  const t = useCallback((key: string) => translate(lang, key), [lang])

  const toast = useCallback((msg: string) => {
    // Focus quiet mode: while a focus session is running, skip
    // non-essential in-app toasts. This is in-app only — a web app
    // cannot silence OS-level notifications.
    if (isFocusQuiet()) return
    setToastMsg(msg)
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(null), 3000)
  }, [])

  const value = useMemo<AppContextValue>(
    () => ({ lang, setLang, theme, setTheme, t, toast }),
    [lang, setLang, theme, setTheme, t, toast],
  )

  return (
    <AppContext.Provider value={value}>
      {children}
      {toastMsg !== null && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-[100] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-full bg-ink px-5 py-2.5 text-center text-sm font-medium text-white shadow-card md:bottom-8"
        >
          {toastMsg}
        </div>
      )}
    </AppContext.Provider>
  )
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside AppProvider')
  return ctx
}
