import { NavLink, useLocation } from 'react-router-dom'
import { useApp } from '../contexts/AppContext'
import { useAuth } from '../contexts/AuthContext'

function NavIcon({ d, filled }: { d: string; filled?: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill={filled ? 'currentColor' : 'none'}
      stroke={filled ? 'none' : 'currentColor'}
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  )
}

const HOME_D = 'M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'
const HOME_D2 = 'M9 22V12h6v10'
const BOOK_D = 'M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a2 2 0 0 0-2-2H6.5A2.5 2.5 0 0 0 4 4.5v15Z'
const BOOK_D2 = 'M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5'
const CROWN_D = 'M3 18h18l-1.5-9L14 13l-2-6-2 6-5.5-4L3 18Z'
const CROWN_D2 = 'M3 21h18'
const BOOKMARK_D = 'M6 3h12v18l-6-4.5L6 21z'
const USER_D = 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2'

function Icon({ kind }: { kind: 'home' | 'books' | 'premium' | 'bookmarks' | 'profile' }) {
  if (kind === 'home') {
    return (
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={HOME_D} />
        <path d={HOME_D2} />
      </svg>
    )
  }
  if (kind === 'books') {
    return (
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={BOOK_D} />
        <path d={BOOK_D2} />
      </svg>
    )
  }
  if (kind === 'premium') {
    return (
      <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
        <path d={CROWN_D} />
        <path d={CROWN_D2} />
      </svg>
    )
  }
  if (kind === 'bookmarks') return <NavIcon d={BOOKMARK_D} />
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={USER_D} />
      <circle cx="12" cy="7" r="4" />
    </svg>
  )
}

interface NavItem {
  to: string
  label: string
  kind: 'home' | 'books' | 'premium' | 'bookmarks' | 'profile'
  gold?: boolean
}

export default function BottomNav() {
  const { t, theme } = useApp()
  const { user } = useAuth()
  const { pathname } = useLocation()

  // The reader is immersive: its own control bar sits at the viewport
  // bottom, so the app nav must not cover it — it used to hide the
  // wrapped page-number row and sit on the control bar's bottom edge.
  // The reader chrome already provides a way back (its close button).
  if (pathname.startsWith('/read/')) return null

  const home: NavItem = { to: '/', label: t('home'), kind: 'home' }
  const books: NavItem = { to: '/library', label: t('booksNav'), kind: 'books' }
  const premium: NavItem = { to: '/premium', label: t('premium'), kind: 'premium', gold: true }
  // Bookmarks tab has its own destination: /shelves holds the user's
  // saved books ("পরে পড়বো", "প্রিয় বই" + custom shelves). It used
  // to point at /dashboard like the profile tab, so two tabs looked
  // active at once on the dashboard.
  const bookmarks: NavItem = { to: '/shelves', label: t('bookmarks'), kind: 'bookmarks' }
  const profile: NavItem = { to: user ? '/dashboard' : '/auth', label: t('profile'), kind: 'profile' }

  // Per-theme item sets (mirrors the demo):
  // Minimal Modern = 4 items (no Premium tab), Minimal Library = 5 items,
  // Ivory / Editorial = 5 items with their own styling.
  const items: NavItem[] =
    theme === 'minimal' ? [home, books, bookmarks, profile] : [home, books, premium, bookmarks, profile]

  const cols = theme === 'minimal' ? 'grid-cols-4' : 'grid-cols-5'
  const navCls =
    theme === 'minimal'
      ? 'app-bottomnav fixed inset-x-0 bottom-0 z-[60] border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden'
      : theme === 'library'
        ? 'app-bottomnav fixed inset-x-0 bottom-0 z-[60] border-t border-line bg-[#f6f9f6] pb-[env(safe-area-inset-bottom)] md:hidden'
        : 'app-bottomnav fixed inset-x-0 bottom-0 z-[60] border-t border-line bg-glass2 pb-[env(safe-area-inset-bottom)] md:hidden'
  const labelCls = theme === 'editorial' ? 'font-serif' : ''

  return (
    <nav className={navCls} style={{ backdropFilter: 'blur(18px)', WebkitBackdropFilter: 'blur(18px)' }} aria-label="Mobile">
      <div className={`grid ${cols}`}>
        {items.map((item) => (
          <NavLink
            key={item.kind}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) =>
              `flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition-all duration-300 ease-out ${labelCls} ${
                isActive
                  ? `liquid-glass liquid-nav ${item.gold ? 'text-gold' : 'text-acc'}`
                  : item.gold
                    ? 'text-gold/70'
                    : 'text-mut'
              }`
            }
          >
            <span className="liquid-content flex flex-col items-center gap-0.5">
              <Icon kind={item.kind} />
              {item.label}
            </span>
          </NavLink>
        ))}
      </div>
    </nav>
  )
}
