import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { User } from '@supabase/supabase-js'
import { supabase, isSupabaseConfigured } from '../lib/supabase'

export interface Profile {
  id: string
  display_name: string | null
  avatar_url: string | null
  role: 'user' | 'admin' | 'author'
  /** Batch 2: whether the user's reading activity may appear in
   *  followers' feeds (profiles.share_activity, default true). */
  share_activity: boolean
  created_at: string
}

export interface AuthContextValue {
  user: User | null
  profile: Profile | null
  loading: boolean
  isPremium: boolean
  /** Set when the signed-in user's profile could not be loaded (B2).
   *  The profile stays as it was (never wiped by a failed fetch); call
   *  retryProfile() to try again. */
  profileError: string | null
  retryProfile: () => Promise<void>
  /** True when the initial session load hit the ~8s timeout (B6). */
  sessionTimedOut: boolean
  retrySession: () => Promise<void>
  /** True when a previously signed-in session ended by expiry (C3),
   *  as opposed to an explicit sign-out. Dismiss with
   *  dismissSessionExpired(). */
  sessionExpired: boolean
  dismissSessionExpired: () => void
  signIn: (email: string, password: string) => Promise<{ error?: string }>
  signUp: (email: string, password: string, displayName?: string) => Promise<{ error?: string }>
  signInWithGoogle: () => Promise<{ error?: string }>
  resetPassword: (email: string) => Promise<{ error?: string }>
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

const NOT_CONFIGURED_ERROR = 'Supabase সেট করা হয়নি — ডেমো মোডে লগইন বন্ধ আছে।'
const PROFILE_LOAD_ERROR = 'প্রোফাইল লোড হয়নি — ইন্টারনেট দেখে আবার চেষ্টা করুন।'
const GOOGLE_NOT_ENABLED_ERROR =
  'Google লগইন এখনো চালু করা হয়নি — ইমেইল আর পাসওয়ার্ড দিয়ে লগইন করুন।'
const DUPLICATE_EMAIL_ERROR = 'এই ইমেইলে অ্যাকাউন্ট আছে — লগইন করুন।'
const SESSION_TIMEOUT_MS = 8000

/** C1: Supabase returns raw English errors — translate them to Bengali
 *  before they ever reach the screen. Unknown messages fall back to a
 *  generic Bengali message instead of leaking English. */
export function translateAuthError(raw: string | undefined | null): string {
  if (!raw) return 'কিছু একটা সমস্যা হয়েছে — আবার চেষ্টা করুন।'
  const msg = raw.toLowerCase()
  if (
    msg.includes('user already registered') ||
    msg.includes('already registered') ||
    msg.includes('user already exists') ||
    msg.includes('email already') ||
    msg.includes('already exists') ||
    msg.includes('duplicate')
  ) {
    return DUPLICATE_EMAIL_ERROR
  }
  if (
    msg.includes('invalid login credentials') ||
    msg.includes('invalid email or password') ||
    msg.includes('invalid credentials')
  ) {
    return 'ভুল ইমেইল বা পাসওয়ার্ড — আবার চেষ্টা করুন।'
  }
  if (msg.includes('email not confirmed') || msg.includes('not confirmed')) {
    return 'ইমেইল এখনো নিশ্চিত করা হয়নি — ইনবক্সে পাঠানো লিংকটি খুলে নিশ্চিত করুন।'
  }
  if (msg.includes('expired') && msg.includes('link')) {
    return 'লিংকটির মেয়াদ শেষ হয়েছে — আবার নতুন লিংক চেয়ে নিন।'
  }
  if (msg.includes('user not found')) {
    return 'এই ইমেইলে কোনো অ্যাকাউন্ট নেই — আগে অ্যাকাউন্ট খুলুন।'
  }
  if (msg.includes('password') && (msg.includes('at least') || msg.includes('short'))) {
    return 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'
  }
  if (
    msg.includes('too many requests') ||
    msg.includes('rate limit') ||
    msg.includes('email rate limit')
  ) {
    return 'অনেকবার চেষ্টা করা হয়েছে — কিছুক্ষণ পরে আবার চেষ্টা করুন।'
  }
  if (
    msg.includes('failed to fetch') ||
    msg.includes('fetch failed') ||
    msg.includes('network') ||
    msg.includes('network request failed')
  ) {
    return 'ইন্টারনেট সংযোগ পাওয়া যাচ্ছে না — সংযোগ দেখে আবার চেষ্টা করুন।'
  }
  if (msg.includes('invalid email')) {
    return 'সঠিক ইমেইল ঠিকানা দিন।'
  }
  if (
    msg.includes('provider is not enabled') ||
    msg.includes('unsupported provider') ||
    msg.includes('oauth') ||
    msg.includes('provider')
  ) {
    return GOOGLE_NOT_ENABLED_ERROR
  }
  if (msg.includes('signup') && msg.includes('disabled')) {
    return 'নতুন অ্যাকাউন্ট খোলা এখন বন্ধ আছে।'
  }
  if (msg.includes('otp') && msg.includes('expired')) {
    return 'কোডটির মেয়াদ শেষ হয়েছে — আবার নতুন কোড চেয়ে নিন।'
  }
  return 'কিছু একটা সমস্যা হয়েছে — আবার চেষ্টা করুন।'
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

/** B2: a failed profile fetch is now logged instead of silently
 *  returning null. Callers decide what to do with the null. */
async function fetchProfile(userId: string): Promise<Profile | null> {
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, display_name, avatar_url, role, share_activity, created_at')
      .eq('id', userId)
      .single()
    if (error || !data) {
      console.error('[AuthContext] fetchProfile failed', userId, error?.message ?? 'no row')
      return null
    }
    return data as Profile
  } catch (err) {
    console.error('[AuthContext] fetchProfile threw', userId, err)
    return null
  }
}

/** B4: right after sign-up the handle_new_user trigger may not have
 *  written the profile row yet — retry a few times with a short pause
 *  before giving up. */
async function fetchProfileWithRetry(userId: string, attempts = 3): Promise<Profile | null> {
  let last: Profile | null = null
  for (let i = 0; i < attempts; i++) {
    last = await fetchProfile(userId)
    if (last) return last
    if (i < attempts - 1) await sleep(i === 0 ? 600 : 1200)
  }
  return last
}

async function fetchPremium(): Promise<boolean> {
  try {
    const { data, error } = await supabase.functions.invoke('verify-premium')
    if (error || !data) return false
    return Boolean((data as { premium?: boolean }).premium)
  } catch {
    return false
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [isPremium, setIsPremium] = useState(false)
  const [profileError, setProfileError] = useState<string | null>(null)
  const [sessionTimedOut, setSessionTimedOut] = useState(false)
  const [sessionExpired, setSessionExpired] = useState(false)
  // Refs so listeners / retries always see the latest user and whether
  // a sign-out was explicit (C3 must not fire on a manual log-out).
  const userRef = useRef<User | null>(null)
  const signingOutRef = useRef(false)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const setUserAndRef = useCallback((u: User | null) => {
    userRef.current = u
    setUser(u)
  }, [])

  /** Load the profile for a signed-in user. A failed fetch never wipes
   *  an existing good profile (B23) — it only records profileError so
   *  the UI can offer a retry (B2). */
  const loadForUser = useCallback(
    async (u: User | null) => {
      if (!u) {
        setProfile(null)
        setProfileError(null)
        setIsPremium(false)
        return
      }
      const p = await fetchProfileWithRetry(u.id)
      if (!mountedRef.current) return
      if (p) {
        setProfile(p)
        setProfileError(null)
      } else {
        // Keep whatever profile we already had; only report the failure.
        setProfileError(PROFILE_LOAD_ERROR)
      }
      // Premium resolves independently, afterwards.
      void fetchPremium().then((prem) => {
        if (mountedRef.current) setIsPremium(prem)
      })
    },
    [],
  )

  /** B6: the initial session load gets an ~8s timeout so the app can
   *  never hang forever on "লোড হচ্ছে…". On timeout loading ends and
   *  sessionTimedOut is set; retrySession() tries again. */
  const loadSession = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setLoading(false)
      return
    }
    setLoading(true)
    setSessionTimedOut(false)
    let settled = false
    const timer = window.setTimeout(() => {
      if (settled || !mountedRef.current) return
      settled = true
      console.error('[AuthContext] getSession timed out after 8s')
      setSessionTimedOut(true)
      setLoading(false)
    }, SESSION_TIMEOUT_MS)
    try {
      const { data } = await supabase.auth.getSession()
      if (settled || !mountedRef.current) return
      settled = true
      window.clearTimeout(timer)
      const u = data.session?.user ?? null
      setUserAndRef(u)
      setLoading(false)
      void loadForUser(u)
    } catch (err) {
      if (settled || !mountedRef.current) return
      settled = true
      window.clearTimeout(timer)
      console.error('[AuthContext] getSession failed', err)
      setSessionTimedOut(true)
      setLoading(false)
    }
  }, [loadForUser, setUserAndRef])

  const retrySession = useCallback(async () => {
    await loadSession()
  }, [loadSession])

  useEffect(() => {
    void loadSession()

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      const u = session?.user ?? null
      // C3: Supabase fires SIGNED_OUT when a stored session expires
      // (token refresh fails). That is not a manual log-out — tell the
      // user instead of silently dropping them to the logged-out state.
      if (event === 'SIGNED_OUT' && !signingOutRef.current && userRef.current) {
        setSessionExpired(true)
      }
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        setSessionExpired(false)
        setSessionTimedOut(false)
      }
      setUserAndRef(u)
      void loadForUser(u)
    })

    return () => {
      listener.subscription.unsubscribe()
    }
  }, [loadSession, loadForUser, setUserAndRef])

  const retryProfile = useCallback(async () => {
    const u = userRef.current
    if (!u || !isSupabaseConfigured()) return
    setProfileError(null)
    const p = await fetchProfileWithRetry(u.id)
    if (!mountedRef.current) return
    if (p) {
      setProfile(p)
      setProfileError(null)
    } else {
      setProfileError(PROFILE_LOAD_ERROR)
    }
  }, [])

  const dismissSessionExpired = useCallback(() => {
    setSessionExpired(false)
  }, [])

  async function signIn(email: string, password: string): Promise<{ error?: string }> {
    if (!isSupabaseConfigured()) return { error: NOT_CONFIGURED_ERROR }
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) return { error: translateAuthError(error.message) }
    return {}
  }

  async function signUp(
    email: string,
    password: string,
    displayName?: string,
  ): Promise<{ error?: string }> {
    if (!isSupabaseConfigured()) return { error: NOT_CONFIGURED_ERROR }
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName ?? '' } },
    })
    if (error) return { error: translateAuthError(error.message) }
    // B5: when email confirmation is on, Supabase answers a duplicate-
    // email sign-up with NO error and a user whose identities list is
    // empty — it used to look successful and then do nothing. Detect
    // that case and say so plainly.
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return { error: DUPLICATE_EMAIL_ERROR }
    }
    // B4: the handle_new_user trigger creates the profile row; it may
    // not exist yet on the very first read, so retry a few times.
    if (data.user) {
      const p = await fetchProfileWithRetry(data.user.id)
      if (p) setProfile(p)
    }
    return {}
  }

  /** B1: Google login is NOT configured (no Google provider in
   *  Supabase Auth) and this does not enable it. The old version
   *  swallowed the OAuth error and the button silently did nothing.
   *  Now the error is returned so the page can show it in Bengali. */
  async function signInWithGoogle(): Promise<{ error?: string }> {
    if (!isSupabaseConfigured()) return { error: NOT_CONFIGURED_ERROR }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/dashboard` },
    })
    if (error) return { error: translateAuthError(error.message) }
    return {}
  }

  /** C4: forgot-password — sends Supabase's reset email. The link
   *  lands back on /auth, where the user sets a new password. */
  async function resetPassword(email: string): Promise<{ error?: string }> {
    if (!isSupabaseConfigured()) return { error: NOT_CONFIGURED_ERROR }
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/auth?reset=1`,
    })
    if (error) return { error: translateAuthError(error.message) }
    return {}
  }

  async function signOut(): Promise<void> {
    signingOutRef.current = true
    try {
      if (isSupabaseConfigured()) {
        await supabase.auth.signOut()
      }
    } finally {
      setUserAndRef(null)
      setProfile(null)
      setProfileError(null)
      setIsPremium(false)
      setSessionExpired(false)
      // Let the next sign-in's listener see a fresh flag.
      window.setTimeout(() => {
        signingOutRef.current = false
      }, 0)
    }
  }

  /** B23: only overwrite the profile when the fetch actually returned
   *  one. A failed fetch (network / RLS / missing row) keeps the good
   *  profile that the menu's Admin item depends on, and records the
   *  error so the user can retry instead of silently losing the menu. */
  async function refreshProfile(): Promise<void> {
    const u = userRef.current
    if (!u || !isSupabaseConfigured()) return
    // Same rule as loadForUser: set the profile as soon as it
    // resolves; the premium check must never block it.
    const p = await fetchProfileWithRetry(u.id)
    if (!mountedRef.current) return
    if (p) {
      setProfile(p)
      setProfileError(null)
    } else {
      console.error('[AuthContext] refreshProfile failed — keeping existing profile')
      setProfileError(PROFILE_LOAD_ERROR)
    }
    void fetchPremium().then((prem) => {
      if (mountedRef.current) setIsPremium(prem)
    })
  }

  const value: AuthContextValue = {
    user,
    profile,
    loading,
    isPremium,
    profileError,
    retryProfile,
    sessionTimedOut,
    retrySession,
    sessionExpired,
    dismissSessionExpired,
    signIn,
    signUp,
    signInWithGoogle,
    resetPassword,
    signOut,
    refreshProfile,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}
