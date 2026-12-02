import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useApp } from '../contexts/AppContext'
import { useAuth } from '../contexts/AuthContext'
import { usePWAInstall } from '../hooks/usePWAInstall'
import InstallPrompt from './InstallPrompt'
import NotificationBell from './NotificationBell'
import ThemeSwitcher from './ThemeSwitcher'

export default function Header() {
  const { t, lang, setLang, theme, toast } = useApp()
  const { user } = useAuth()
  const { canInstall, dismissed, promptInstall, dismiss } = usePWAInstall()
  const [hidden, setHidden] = useState(false)
  const [isFs, setIsFs] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    let lastY = window.scrollY
    const onScroll = () => {
      const y = window.scrollY
      setHidden(y > 80 && y > lastY)
      lastY = y
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    const onChange = () => setIsFs(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen()
    } else {
      void document.documentElement.requestFullscreen().catch(() => undefined)
    }
  }

  const handleInstall = async () => {
    const accepted = await promptInstall()
    if (accepted) toast(t('installedToast'))
  }

  const nav = [
    { to: '/', label: t('home') },
    { to: '/library', label: t('library') },
    { to: '/shelves', label: t('shelvesTitle') },
    { to: '/clubs', label: t('clubs') },
    { to: '/premium', label: t('premium') },
    { to: '/dashboard', label: t('dashboard') },
  ]

  // Per-theme header character: editorial = serif + gold rule (CSS) + warm
  // logo tile; minimal = flat white, sans wordmark, no logo shadow;
  // library = flat light-green tile; ivory = default glass.
  const logoStyle =
    theme === 'minimal'
      ? { background: 'var(--acc)' }
      : theme === 'editorial'
        ? { background: 'linear-gradient(140deg, #14532d, #a87b1f)', boxShadow: '0 6px 16px rgba(90,70,25,.35)' }
        : theme === 'library'
          ? { background: 'linear-gradient(140deg, var(--acc), var(--acc2))' }
          : { background: 'linear-gradient(140deg, var(--acc), var(--acc2))', boxShadow: '0 6px 16px rgba(0,0,0,.3)' }
  const wordmarkCls = theme === 'minimal' || theme === 'library' ? 'text-xl font-bold tracking-wide' : 'font-serif text-xl tracking-wide'

  return (
    <>
      <header
        className={`app-header fixed inset-x-0 top-0 z-[60] border-b border-line ${hidden ? 'hide' : ''}`}
        style={{ background: 'var(--hdr)', backdropFilter: 'blur(18px)', WebkitBackdropFilter: 'blur(18px)' }}
      >
      <div className="mx-auto flex max-w-[1120px] items-center gap-2.5 px-3.5 py-2">
        <Link to="/" className="flex flex-none items-center gap-2.5">
          <span
            className={`grid h-9 w-9 flex-none place-items-center rounded-[11px] text-xl text-white ${theme === 'minimal' || theme === 'library' ? 'font-bold' : 'font-serif'}`}
            style={logoStyle}
          >
            র
          </span>
          <span className="leading-none">
            <b className={wordmarkCls}>READORA</b>
            <small className="mt-0.5 block text-[9.5px] font-semibold tracking-[2.5px] text-mut">
              রিডোরা · DIGITAL LIBRARY
            </small>
          </span>
        </Link>

        <nav className="ml-2 hidden items-center gap-1 lg:flex" aria-label="Primary">
          {nav.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`rounded-full px-3 py-1.5 text-sm font-medium transition-colors ${
                theme === 'minimal' || theme === 'library' ? '' : 'font-serif'
              } ${location.pathname === item.to ? 'bg-chip text-ink' : 'text-ink2 hover:bg-chip'}`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-1.5">
          <NotificationBell />
          <ThemeSwitcher />
          <button
            type="button"
            onClick={() => setLang(lang === 'bn' ? 'en' : 'bn')}
            className="rounded-full border border-line bg-glass px-3 py-1.5 text-xs font-semibold text-ink2 hover:bg-glass2"
            aria-label="Switch language"
          >
            {lang === 'bn' ? 'EN' : 'বাংলা'}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="grid h-9 w-9 place-items-center rounded-full border border-line bg-glass text-ink2 hover:bg-glass2"
            aria-label={isFs ? t('exitFs') : 'Fullscreen'}
            title={isFs ? t('exitFs') : 'Fullscreen'}
          >
            {isFs ? (
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
              </svg>
            )}
          </button>
          {canInstall && (
            <button
              type="button"
              onClick={handleInstall}
              className="grid h-9 w-9 place-items-center rounded-full border border-line bg-glass text-ink2 hover:bg-glass2"
              aria-label={t('installApp')}
              title={t('installApp')}
            >
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
            </button>
          )}
          {user && <NotificationBell />}
          {user ? (
            <button
              type="button"
              onClick={() => navigate('/dashboard')}
              className="grid h-9 w-9 place-items-center rounded-full bg-acc font-serif text-lg text-white"
              aria-label={t('profile')}
            >
              র
            </button>
          ) : (
            <Link to="/auth" className="btn-primary !px-4 !py-2 text-sm">
              {t('signIn')}
            </Link>
          )}
        </div>
      </div>
      </header>
      {/* PWA install banner — mounted from the Header so it appears on every page. */}
      <InstallPrompt visible={canInstall && !dismissed} onInstall={handleInstall} onDismiss={dismiss} />
    </>
  )
}
