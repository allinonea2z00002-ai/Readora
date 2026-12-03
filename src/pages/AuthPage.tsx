import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Navigate, Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useApp } from '../contexts/AppContext'
import { supabase } from '../lib/supabase'
import { maybeRecordPendingReferral, savePendingReferralCode } from '../lib/referrals'

function useT() {
  const { t } = useApp()
  return (key: string, fallback: string): string => {
    try {
      const v = t(key)
      return v && v !== key ? v : fallback
    } catch {
      return fallback
    }
  }
}

export default function AuthPage() {
  const {
    user,
    loading,
    signIn,
    signUp,
    signInWithGoogle,
    resetPassword,
    sessionTimedOut,
    retrySession,
    sessionExpired,
  } = useAuth()
  const { theme } = useApp()
  const tx = useT()
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [searchParams] = useSearchParams()

  // Feature 6 — Referral: a friend's invite link lands here as
  // /auth?ref=RD-XXXXXXXX. The code is stashed in localStorage so it
  // survives the email-confirmation round trip and the Google OAuth
  // redirect; it is recorded once the new user has a session (below,
  // and again from the Dashboard as a backstop).
  useEffect(() => {
    const ref = searchParams.get('ref')
    if (ref) savePendingReferralCode(ref)
  }, [searchParams])

  // Best-effort: if a session already exists, record the stashed invite
  // code now. Never blocks the auth flow.
  async function recordPendingReferralNow() {
    try {
      const { data } = await supabase.auth.getUser()
      if (data.user) await maybeRecordPendingReferral(data.user.id)
    } catch {
      // Referral recording is best-effort; the Dashboard retries it.
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center text-mut">
        {tx('loading', 'লোড হচ্ছে…')}
      </div>
    )
  }
  if (user) return <Navigate to="/dashboard" replace />

  function validate(): string | null {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return tx('invalidEmail', 'সঠিক ইমেইল ঠিকানা দিন।')
    }
    if (password.length < 6) {
      return tx('passwordShort', 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।')
    }
    if (mode === 'signup' && displayName.trim().length < 2) {
      return tx('nameRequired', 'আপনার নাম দিন।')
    }
    return null
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setInfo(null)
    const v = validate()
    if (v) {
      setError(v)
      return
    }
    setBusy(true)
    try {
      if (mode === 'signin') {
        const res = await signIn(email.trim(), password)
        if (res.error) setError(res.error)
        else await recordPendingReferralNow()
      } else {
        const res = await signUp(email.trim(), password, displayName.trim())
        if (res.error) {
          setError(res.error)
        } else {
          setInfo(
            tx(
              'signupDone',
              'অ্যাকাউন্ট তৈরি হয়েছে! ইমেইলে পাঠানো লিংক দিয়ে নিশ্চিত করুন, তারপর লগইন করুন।',
            ),
          )
          setMode('signin')
          // No email confirmation configured: a session already exists,
          // so the referral can be recorded right away. Otherwise the
          // Dashboard records it after the user confirms and signs in.
          await recordPendingReferralNow()
        }
      }
    } finally {
      setBusy(false)
    }
  }

  // B1: the old version swallowed the Google OAuth error, so the button
  // silently did nothing. signInWithGoogle now returns the error and it
  // is shown here in Bengali. Google login itself is NOT configured and
  // is not enabled by this change.
  async function onGoogle() {
    setError(null)
    setInfo(null)
    setBusy(true)
    try {
      const res = await signInWithGoogle()
      if (res.error) setError(res.error)
    } finally {
      setBusy(false)
    }
  }

  // C4: forgot-password — sends Supabase's reset email to the address
  // typed above. No new password is set here; the emailed link brings
  // the user back to /auth.
  async function onForgotPassword() {
    setError(null)
    setInfo(null)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError(tx('authResetEnterEmail', 'পাসওয়ার্ড রিসেটের লিংক পেতে প্রথমে ইমেইল দিন।'))
      return
    }
    setBusy(true)
    try {
      const res = await resetPassword(email.trim())
      if (res.error) {
        setError(res.error)
      } else {
        setInfo(
          tx(
            'authResetLinkSent',
            'পাসওয়ার্ড রিসেটের লিংক ইমেইলে পাঠানো হয়েছে — ইনবক্স (আর স্প্যাম) দেখুন।',
          ),
        )
      }
    } finally {
      setBusy(false)
    }
  }

  // Per-theme auth card: editorial = warm paper with gold top rule and
  // serif title; minimal = flat white, sans title; library = compact white
  // card with green accent; ivory = default glass card.
  const cardCls =
    theme === 'editorial'
      ? 'rounded-3xl border border-[#e6d9ba] border-t-4 border-t-gold bg-[#fffaf0] p-6 shadow-[0_14px_34px_rgba(90,70,25,0.13)] sm:p-8'
      : theme === 'minimal'
        ? 'rounded-3xl border border-line bg-white p-6 sm:p-8'
        : theme === 'library'
          ? 'rounded-2xl border border-line border-t-4 border-t-acc bg-white p-6 sm:p-8'
          : 'card p-6 sm:p-8'
  const titleCls =
    theme === 'minimal' || theme === 'library' ? 'text-2xl font-bold' : 'font-serif text-2xl font-bold'

  return (
    <div className="mx-auto max-w-md px-4 py-10">
      <div className={cardCls}>
        <h1 className={titleCls}>
          {mode === 'signin' ? tx('signIn', 'লগইন করুন') : tx('signUp', 'অ্যাকাউন্ট খুলুন')}
        </h1>
        <p className="mt-1 text-sm text-mut">
          {mode === 'signin'
            ? tx('signInSub', 'আপনার লাইব্রেরি, বুকমার্ক আর অগ্রগতি ফিরে পান।')
            : tx('signUpSub', 'ফ্রি অ্যাকাউন্ট খুলে পড়া শুরু করুন।')}
        </p>

        {/* C3: a previous session ended by expiry, not by log-out. */}
        {sessionExpired && (
          <p role="status" className="mt-4 rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-700">
            {tx('authSessionExpired', 'সেশন শেষ হয়েছে — আবার লগইন করুন।')}
          </p>
        )}

        {/* B6: the session load hit the ~8s timeout — offer a retry
            instead of leaving the page on "লোড হচ্ছে…" forever. */}
        {sessionTimedOut && (
          <div role="alert" className="mt-4 rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-600">
            <p className="m-0">
              {tx('authSessionTimeout', 'লগইন তথ্য লোড হতে দেরি হচ্ছে — আবার চেষ্টা করুন।')}
            </p>
            <button
              type="button"
              className="mt-2 font-medium underline-offset-2 hover:underline"
              onClick={() => void retrySession()}
            >
              {tx('authRetry', 'আবার চেষ্টা করুন')}
            </button>
          </div>
        )}

        <form onSubmit={onSubmit} className="mt-6 space-y-4">
          {mode === 'signup' && (
            <div>
              <label htmlFor="auth-name" className="mb-1 block text-sm font-medium">
                {tx('displayName', 'নাম')}
              </label>
              <input
                id="auth-name"
                className="input w-full"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={tx('namePh', 'আপনার নাম')}
                autoComplete="name"
              />
            </div>
          )}
          <div>
            <label htmlFor="auth-email" className="mb-1 block text-sm font-medium">
              {tx('email', 'ইমেইল')}
            </label>
            <input
              id="auth-email"
              className="input w-full"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              required
            />
          </div>
          <div>
            <label htmlFor="auth-password" className="mb-1 block text-sm font-medium">
              {tx('password', 'পাসওয়ার্ড')}
            </label>
            <input
              id="auth-password"
              className="input w-full"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              required
            />
            {mode === 'signin' && (
              <div className="mt-2 text-right">
                <button
                  type="button"
                  className="text-sm text-acc underline-offset-2 hover:underline"
                  onClick={() => void onForgotPassword()}
                  disabled={busy}
                >
                  {tx('authForgotPassword', 'পাসওয়ার্ড ভুলে গেছেন?')}
                </button>
              </div>
            )}
          </div>

          {error && (
            <p role="alert" className="rounded-lg bg-red-500/10 px-3 py-2 text-sm text-red-600">
              {error}
            </p>
          )}
          {info && (
            <p className="rounded-lg bg-acc/10 px-3 py-2 text-sm text-acc">{info}</p>
          )}

          <button type="submit" className="btn btn-primary w-full" disabled={busy}>
            {busy
              ? tx('pleaseWait', 'অপেক্ষা করুন…')
              : mode === 'signin'
                ? tx('signIn', 'লগইন করুন')
                : tx('createAccount', 'অ্যাকাউন্ট তৈরি করুন')}
          </button>
        </form>

        <div className="my-5 flex items-center gap-3 text-xs text-mut">
          <span className="h-px flex-1 bg-line" />
          {tx('or', 'অথবা')}
          <span className="h-px flex-1 bg-line" />
        </div>

        <button type="button" className="btn btn-ghost w-full" onClick={onGoogle} disabled={busy}>
          {tx('continueGoogle', 'Google দিয়ে চালিয়ে যান')}
        </button>

        <p className="mt-6 text-center text-sm text-mut">
          {mode === 'signin' ? (
            <>
              {tx('noAccount', 'অ্যাকাউন্ট নেই?')}{' '}
              <button
                type="button"
                className="font-medium text-acc underline-offset-2 hover:underline"
                onClick={() => {
                  setMode('signup')
                  setError(null)
                  setInfo(null)
                }}
              >
                {tx('signUp', 'অ্যাকাউন্ট খুলুন')}
              </button>
            </>
          ) : (
            <>
              {tx('haveAccount', 'অ্যাকাউন্ট আছে?')}{' '}
              <button
                type="button"
                className="font-medium text-acc underline-offset-2 hover:underline"
                onClick={() => {
                  setMode('signin')
                  setError(null)
                  setInfo(null)
                }}
              >
                {tx('signIn', 'লগইন করুন')}
              </button>
            </>
          )}
        </p>

        <p className="mt-4 text-center text-xs text-mut">
          <Link to="/" className="hover:underline">
            {tx('backHome', '← হোমে ফিরুন')}
          </Link>
        </p>
      </div>
    </div>
  )
}
