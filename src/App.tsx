import { useEffect, useRef } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { AppProvider, useApp } from './contexts/AppContext'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { syncAllOnLogin } from './lib/sync'
import { isSupabaseConfigured } from './lib/supabase'
import Header from './components/Header'
import BottomNav from './components/BottomNav'
import HomePage from './pages/HomePage'
import LibraryPage from './pages/LibraryPage'
import BookDetailsPage from './pages/BookDetailsPage'
import PremiumPage from './pages/PremiumPage'
import AuthPage from './pages/AuthPage'
import DashboardPage from './pages/DashboardPage'
import AdminPage from './pages/AdminPage'
import NotesPage from './pages/NotesPage'
import ExportNotesPage from './pages/ExportNotesPage'
import SeriesPage from './pages/SeriesPage'
import ShelvesPage from './pages/ShelvesPage'
import PublisherPage from './pages/PublisherPage'
import ReaderAmbient from './components/ReaderAmbient'
import ClubsPage from './pages/ClubsPage'
import ClubPage from './pages/ClubPage'
import AuthorApplyPage from './pages/AuthorApplyPage'
import AuthorDashboardPage from './pages/AuthorDashboardPage'
import ReaderPage from './reader/ReaderPage'

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
  }, [pathname])
  return null
}

// Cross-device sync (batch 3, feature 1): after sign-in, pull the
// resume row from the cloud and apply it to this device. Lives here —
// not in AuthContext — because applying the theme needs useApp, and
// AuthProvider wraps AppProvider, so AuthContext cannot use useApp.
function SyncOnLogin() {
  const { user } = useAuth()
  const { setTheme } = useApp()
  const syncedFor = useRef<string | null>(null)

  useEffect(() => {
    if (!user) {
      syncedFor.current = null
      return
    }
    if (syncedFor.current === user.id) return
    syncedFor.current = user.id
    void (async () => {
      try {
        const result = await syncAllOnLogin(user.id)
        // Theme: apply to live state (applyRemoteState already wrote the
        // localStorage key; this updates the mounted app). Reader
        // settings need no live step — TextReader reads its keys
        // (rfs / rlh / rmode) from localStorage on mount.
        if (result.theme) setTheme(result.theme)
      } catch {
        // Sync never breaks login.
      }
    })()
  }, [user, setTheme])

  return null
}

// Ambient sounds (batch 5, feature 1): one persistent floating panel
// for the whole reading session. Rendered only on /read/* routes, so
// opening another book or switching readers never unmounts it —
// playback survives until the reader is left.
function ReaderAmbientMount() {
  const { pathname } = useLocation()
  if (!pathname.startsWith('/read/')) return null
  return <ReaderAmbient />
}

// B17 / B6 / C3 / B2: global auth notices. The demo-mode banner only
// renders when Supabase is NOT configured, so it never shows on the
// live site (where VITE_SUPABASE_URL + VITE_SUPABASE_ANON_KEY are set).
function AuthBanners() {
  const { t } = useApp()
  const {
    user,
    profileError,
    retryProfile,
    sessionTimedOut,
    retrySession,
    sessionExpired,
    dismissSessionExpired,
  } = useAuth()
  const tx = (key: string, fallback: string): string => {
    try {
      const v = t(key)
      return v && v !== key ? v : fallback
    } catch {
      return fallback
    }
  }
  const demoMode = !isSupabaseConfigured()
  if (!demoMode && !sessionTimedOut && !sessionExpired && !(user && profileError)) return null
  return (
    <div className="mb-4 space-y-2">
      {demoMode && (
        <p role="status" className="m-0 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-700">
          {tx(
            'authDemoModeBanner',
            'ডেমো মোড চলছে — Supabase সেট করা হয়নি, তাই নমুনা বই দেখানো হচ্ছে। লগইন বন্ধ আছে।',
          )}
        </p>
      )}
      {sessionTimedOut && (
        <div role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-600">
          <span>{tx('authSessionTimeout', 'লগইন তথ্য লোড হতে দেরি হচ্ছে — আবার চেষ্টা করুন।')}</span>{' '}
          <button
            type="button"
            className="font-medium underline-offset-2 hover:underline"
            onClick={() => void retrySession()}
          >
            {tx('authRetry', 'আবার চেষ্টা করুন')}
          </button>
        </div>
      )}
      {sessionExpired && (
        <div role="status" className="flex items-center justify-between gap-3 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-700">
          <span>{tx('authSessionExpired', 'সেশন শেষ হয়েছে — আবার লগইন করুন।')}</span>
          <button
            type="button"
            className="shrink-0 font-medium underline-offset-2 hover:underline"
            onClick={dismissSessionExpired}
          >
            {tx('authDismiss', 'বন্ধ করো')}
          </button>
        </div>
      )}
      {user && profileError && (
        <div role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-600">
          <span>{tx('authProfileLoadFailed', 'প্রোফাইল লোড হয়নি — আবার চেষ্টা করুন।')}</span>{' '}
          <button
            type="button"
            className="font-medium underline-offset-2 hover:underline"
            onClick={() => void retryProfile()}
          >
            {tx('authRetry', 'আবার চেষ্টা করুন')}
          </button>
        </div>
      )}
    </div>
  )
}

// B4: when the dashboard opens with a signed-in user but no profile
// yet (e.g. the sign-up trigger row was still being written), refresh
// the profile. Lives here — not in DashboardPage — because this
// worker owns App.tsx, and the dashboard already mounts under it.
function DashboardProfileRefresh() {
  const { pathname } = useLocation()
  const { user, profile, refreshProfile } = useAuth()
  const refreshRef = useRef(refreshProfile)
  refreshRef.current = refreshProfile
  useEffect(() => {
    if (pathname !== '/dashboard' || !user || profile) return
    void refreshRef.current()
  }, [pathname, user, profile])
  return null
}

export default function App() {
  return (
    <AuthProvider>
      <AppProvider>
        <ScrollToTop />
        <SyncOnLogin />
        <DashboardProfileRefresh />
        <ReaderAmbientMount />
        <div className="aurora" aria-hidden="true">
          <i className="a1" />
          <i className="a2" />
          <i className="a3" />
        </div>
        <Header />
        <main className="relative z-10 mx-auto w-full max-w-[1120px] px-3.5 pb-24 pt-[68px] md:pb-12">
          <AuthBanners />
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/library" element={<LibraryPage />} />
            <Route path="/book/:id" element={<BookDetailsPage />} />
            <Route path="/clubs" element={<ClubsPage />} />
            <Route path="/club/:id" element={<ClubPage />} />
            <Route path="/premium" element={<PremiumPage />} />
            <Route path="/auth" element={<AuthPage />} />
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/admin" element={<AdminPage />} />
            <Route path="/author/apply" element={<AuthorApplyPage />} />
            <Route path="/author/dashboard" element={<AuthorDashboardPage />} />
            <Route path="/notes" element={<NotesPage />} />
            <Route path="/shelves" element={<ShelvesPage />} />
            <Route path="/publisher/:id" element={<PublisherPage />} />
            <Route path="/notes/export" element={<ExportNotesPage />} />
            <Route path="/notes/export/:bookId" element={<ExportNotesPage />} />
            <Route path="/series" element={<SeriesPage />} />
            <Route path="/series/:slug" element={<SeriesPage />} />
            <Route path="/read/:id" element={<ReaderPage />} />
            <Route path="*" element={<HomePage />} />
          </Routes>
        </main>
        <footer className="relative z-10 border-t border-line pb-20 pt-6 text-center text-xs text-mut md:pb-6">
          <p className="m-0 font-serif text-sm font-bold text-ink">READORA — রিডোরা</p>
          <p className="m-0 mt-1">প্রতিটি পাতায়, নতুন এক জগৎ · Every page, a new world</p>
        </footer>
        <BottomNav />
      </AppProvider>
    </AuthProvider>
  )
}
