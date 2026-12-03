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
  const { user, profile, signOut, refreshProfile } = useAuth()
  const { canInstall, dismissed, promptInstall, dismiss } = usePWAInstall()
  const [hidden, setHidden] = useState(false)
  const [isFs, setIsFs] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()

  useEffect(() => {
    let lastY = window.scrollY
    const onScroll = () => {
      const y = window.scrollY
      // Keep the header visible while the mobile menu or the
      // profile dropdown is open.
      setHidden(!menuOpen && !profileOpen && y > 80 && y > lastY)
      lastY = y
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [menuOpen, profileOpen])

  // The mobile menu stays open when the user taps an item and navigates
  // — it closes only via the X button, the backdrop tap, or Escape.
  // (The profile dropdown still closes on selection, as before.)
  useEffect(() => {
    setProfileOpen(false)
  }, [location.pathname])

  useEffect(() => {
    if (!menuOpen && !profileOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false)
        setProfileOpen(false)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [menuOpen, profileOpen])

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

  const handleLogout = async () => {
    setMenuOpen(false)
    setProfileOpen(false)
    await signOut()
    navigate('/')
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
      <div className="mx-auto flex max-w-[1120px] items-center gap-2.5 px-3 py-2 sm:px-3.5">
        <Link to="/" className="flex flex-none items-center gap-2.5">
          <span
            className={`grid h-9 w-9 flex-none place-items-center rounded-[11px] text-xl text-white ${theme === 'minimal' || theme === 'library' ? 'font-bold' : 'font-serif'}`}
            style={logoStyle}
          >
            র
          </span>
          <span className="leading-none">
            <b className={wordmarkCls}>READORA</b>
            <small className="mt-0.5 hidden text-[9.5px] font-semibold tracking-[2.5px] text-mut min-[400px]:block">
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
          {/* Hamburger — mobile only. The language button hides below
              400px (its toggle lives inside this menu) so the header
              row still fits at 360px. */}
          <button
            type="button"
            onClick={() => {
              // Refresh the profile (and its role) when the menu
              // opens, so the Admin item is fresh even for an old
              // session. The menu itself opens immediately.
              if (!menuOpen) void refreshProfile()
              setMenuOpen((v) => !v)
            }}
            className={`grid h-9 w-9 place-items-center rounded-full border border-line bg-glass text-ink2 hover:bg-glass2 lg:hidden ${
              menuOpen ? 'bg-chip' : ''
            }`}
            aria-label={t('menu')}
            aria-expanded={menuOpen}
          >
            {menuOpen ? (
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            )}
          </button>
          <NotificationBell />
          <ThemeSwitcher />
          <button
            type="button"
            onClick={() => setLang(lang === 'bn' ? 'en' : 'bn')}
            className="hidden rounded-full border border-line bg-glass px-3 py-1.5 text-xs font-semibold text-ink2 hover:bg-glass2 min-[400px]:block"
            aria-label="Switch language"
          >
            {lang === 'bn' ? 'EN' : 'বাংলা'}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="hidden h-9 w-9 place-items-center rounded-full border border-line bg-glass text-ink2 hover:bg-glass2 sm:grid"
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
          {user ? (
            <div className="relative flex-none">
              <button
                type="button"
                onClick={() => setProfileOpen((v) => !v)}
                className="grid h-9 w-9 place-items-center rounded-full bg-acc font-serif text-lg text-white"
                aria-label={t('profile')}
                aria-expanded={profileOpen}
                aria-haspopup="menu"
              >
                র
              </button>
              {/* Profile dropdown — compact, right-anchored so it can
                  never overflow the viewport on a phone. */}
              {profileOpen && (
                <div
                  className="menu-glass absolute right-0 top-[calc(100%+8px)] z-[70] w-48 p-1.5"
                  style={{ backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)' }}
                  role="menu"
                >
                  <Link
                    to="/dashboard"
                    role="menuitem"
                    onClick={() => setProfileOpen(false)}
                    className="block rounded-xl border border-transparent px-3 py-2.5 text-sm font-medium text-ink2 hover:bg-chip"
                  >
                    {t('dashboard')}
                  </Link>
                  <div className="mx-2 my-1 border-t border-line" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                    className="menu-logout block w-full rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-red-600 hover:bg-chip"
                  >
                    {t('logOut')}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <Link to="/auth" className="btn-primary !px-4 !py-2 text-sm">
              {t('signIn')}
            </Link>
          )}
        </div>
      </div>
      {/* Mobile menu — all desktop nav items, plus admin (admins only)
          and log out / sign in. Floating water-drop card under the
          header bar. Stays open after tapping an item; closes via the
          X button, the backdrop tap, or Escape. */}
      {menuOpen && (
        <nav className="px-3 pb-3 pt-1 lg:hidden" aria-label={t('menu')}>
          <div className="menu-glass px-1.5 py-1.5">
            {nav.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={`block rounded-xl border border-transparent px-3 py-2.5 text-sm font-medium ${
                  location.pathname === item.to ? 'menu-item-active' : 'text-ink2 hover:bg-chip'
                }`}
              >
                {item.label}
              </Link>
            ))}
            {profile?.role === 'admin' && (
              <Link
                to="/admin"
                className="block rounded-xl border border-transparent px-3 py-2.5 text-sm font-semibold text-ink2 hover:bg-chip"
              >
                {t('adminPanel')}
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                setLang(lang === 'bn' ? 'en' : 'bn')
              }}
              className="block w-full rounded-xl border border-transparent px-3 py-2.5 text-left text-sm font-medium text-ink2 hover:bg-chip min-[400px]:hidden"
            >
              {lang === 'bn' ? 'English' : 'বাংলা'}
            </button>
            <div className="mx-2 my-1.5 border-t border-line" />
            {user ? (
              <button
                type="button"
                onClick={handleLogout}
                className="menu-logout block w-full rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-red-600 hover:bg-chip"
              >
                {t('logOut')}
              </button>
            ) : (
              <Link
                to="/auth"
                className="block rounded-xl border border-transparent px-3 py-2.5 text-sm font-semibold text-ink2 hover:bg-chip"
              >
                {t('signIn')}
              </Link>
            )}
          </div>
        </nav>
      )}
      </header>
      {/* Backdrop — tap outside the menu / profile dropdown to close it.
          The profile dropdown also exists on desktop, so when it is open
          the backdrop covers all sizes (transparent, no dimming). */}
      {(menuOpen || profileOpen) && (
        <button
          type="button"
          aria-label={t('menu')}
          onClick={() => {
            setMenuOpen(false)
            setProfileOpen(false)
          }}
          className={`fixed inset-0 z-[55] cursor-default ${
            profileOpen ? 'bg-transparent' : 'bg-black/30 lg:hidden'
          }`}
        />
      )}
      {/* PWA install banner — mounted from the Header so it appears on every page. */}
      <InstallPrompt visible={canInstall && !dismissed} onInstall={handleInstall} onDismiss={dismiss} />
    </>
  )
}
