import { createContext, useContext, useEffect, useState } from 'react'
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
  signIn: (email: string, password: string) => Promise<{ error?: string }>
  signUp: (email: string, password: string, displayName?: string) => Promise<{ error?: string }>
  signInWithGoogle: () => Promise<void>
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

const NOT_CONFIGURED_ERROR = 'Supabase সেট করা হয়নি — ডেমো মোডে লগইন বন্ধ আছে।'

async function fetchProfile(userId: string): Promise<Profile | null> {
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, display_name, avatar_url, role, share_activity, created_at')
      .eq('id', userId)
      .single()
    if (error || !data) return null
    return data as Profile
  } catch {
    return null
  }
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

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setLoading(false)
      return
    }
    let alive = true

    async function loadForUser(u: User | null) {
      if (!u) {
        if (!alive) return
        setProfile(null)
        setIsPremium(false)
        return
      }
      // Profile first: the menu's Admin item (and the profile name)
      // depend on it. Never let the premium check delay it — the
      // verify-premium Edge Function may not be deployed, and on a
      // slow network that call can stall for a long time, leaving
      // profile null and the Admin Panel hidden.
      const p = await fetchProfile(u.id)
      if (!alive) return
      setProfile(p)
      // Premium resolves independently, afterwards.
      void fetchPremium().then((prem) => {
        if (alive) setIsPremium(prem)
      })
    }

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!alive) return
        const u = data.session?.user ?? null
        setUser(u)
        setLoading(false)
        void loadForUser(u)
      })
      .catch(() => {
        if (alive) setLoading(false)
      })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      const u = session?.user ?? null
      setUser(u)
      void loadForUser(u)
    })

    return () => {
      alive = false
      listener.subscription.unsubscribe()
    }
  }, [])

  async function signIn(email: string, password: string): Promise<{ error?: string }> {
    if (!isSupabaseConfigured()) return { error: NOT_CONFIGURED_ERROR }
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) return { error: error.message }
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
    if (error) return { error: error.message }
    // The handle_new_user trigger creates the profile row; pick it up if
    // a session was established straight away (no email confirmation).
    if (data.user) {
      const p = await fetchProfile(data.user.id)
      if (p) setProfile(p)
    }
    return {}
  }

  async function signInWithGoogle(): Promise<void> {
    if (!isSupabaseConfigured()) return
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/dashboard` },
    })
  }

  async function signOut(): Promise<void> {
    if (isSupabaseConfigured()) {
      await supabase.auth.signOut()
    }
    setUser(null)
    setProfile(null)
    setIsPremium(false)
  }

  async function refreshProfile(): Promise<void> {
    if (!user || !isSupabaseConfigured()) return
    // Same rule as loadForUser: set the profile as soon as it
    // resolves; the premium check must never block it.
    const p = await fetchProfile(user.id)
    setProfile(p)
    void fetchPremium().then((prem) => setIsPremium(prem))
  }

  const value: AuthContextValue = {
    user,
    profile,
    loading,
    isPremium,
    signIn,
    signUp,
    signInWithGoogle,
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
