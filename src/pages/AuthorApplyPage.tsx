import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useApp } from '../contexts/AppContext'
import { isSupabaseConfigured } from '../lib/supabase'
import { fetchMyAuthorApplication, submitAuthorApplication } from '../lib/authors'
import type { AuthorApplication } from '../lib/authors'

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

export default function AuthorApplyPage() {
  const { user, loading } = useAuth()
  const tx = useT()
  const [app, setApp] = useState<AuthorApplication | null>(null)
  const [appLoading, setAppLoading] = useState(true)
  const [penName, setPenName] = useState('')
  const [bio, setBio] = useState('')
  const [sampleWork, setSampleWork] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const msgTimer = useRef<number | null>(null)

  function showMsg(m: string) {
    setMsg(m)
    if (msgTimer.current) window.clearTimeout(msgTimer.current)
    msgTimer.current = window.setTimeout(() => setMsg(null), 5000)
  }

  useEffect(() => {
    return () => {
      if (msgTimer.current) window.clearTimeout(msgTimer.current)
    }
  }, [])

  useEffect(() => {
    if (!user || !isSupabaseConfigured()) {
      setAppLoading(false)
      return
    }
    let alive = true
    ;(async () => {
      const row = await fetchMyAuthorApplication(user.id)
      if (!alive) return
      setApp(row)
      if (row) {
        setPenName(row.pen_name)
        setBio(row.bio ?? '')
        setSampleWork(row.sample_work ?? '')
      }
      setAppLoading(false)
    })()
    return () => {
      alive = false
    }
  }, [user])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!user) return
    if (!penName.trim()) {
      showMsg(tx('fillPenName', 'ছদ্মনাম লিখুন।'))
      return
    }
    if (!isSupabaseConfigured()) {
      showMsg(tx('demoNoSave', 'ডেমো মোড — আবেদন জমা দেওয়া যাবে না।'))
      return
    }
    setSubmitting(true)
    const res = await submitAuthorApplication({
      userId: user.id,
      penName,
      bio,
      sampleWork,
    })
    setSubmitting(false)
    if (!res.ok) {
      showMsg(res.error === 'demo' ? tx('demoNoSave', 'ডেমো মোড — আবেদন জমা দেওয়া যাবে না।') : (res.error ?? tx('appSubmitFail', 'আবেদন জমা দেওয়া যায়নি।')))
      return
    }
    const row = await fetchMyAuthorApplication(user.id)
    setApp(row)
    showMsg(tx('appSubmitted', 'আবেদন জমা হয়েছে — অ্যাডমিন দেখে জানাবেন।'))
  }

  if (loading || appLoading) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center text-mut">
        {tx('loading', 'লোড হচ্ছে…')}
      </div>
    )
  }
  if (!user) return <Navigate to="/auth" replace />

  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="font-serif text-2xl font-bold sm:text-3xl">
        {tx('authorApply', 'লেখক হোন')}
      </h1>
      <p className="mt-1 text-sm text-mut">
        {tx('authorApplySub', 'নিজের বই প্রকাশ করুন আর পাঠকের কাছে পৌঁছে দিন। অ্যাডমিন অনুমোদন দিলে লেখক ড্যাশবোর্ড খুলে যাবে।')}
        {!isSupabaseConfigured() && ` ${tx('demoMode', 'ডেমো মোড — লাইভ তথ্য নেই।')}`}
      </p>

      {msg && (
        <div role="status" className="mt-4 rounded-lg bg-ink px-4 py-3 text-sm text-bg">
          {msg}
        </div>
      )}

      {app?.status === 'approved' && (
        <div className="card mt-6 p-5">
          <h2 className="text-lg font-bold">{tx('appApproved', 'আপনার আবেদন অনুমোদিত হয়েছে')}</h2>
          <p className="mt-1 text-sm text-mut">
            {tx('appApprovedSub', 'অভিনন্দন! এখন আপনি বই আপলোড করতে পারবেন।')}
          </p>
          <Link to="/author/dashboard" className="btn btn-primary mt-4">
            {tx('goAuthorDashboard', 'লেখক ড্যাশবোর্ডে যান')}
          </Link>
        </div>
      )}

      {app?.status === 'pending' && (
        <div className="card mt-6 p-5">
          <h2 className="text-lg font-bold">{tx('appPending', 'আবেদনটি পর্যালোচনায় আছে')}</h2>
          <p className="mt-1 text-sm text-mut">
            {tx('appPendingSub', 'অ্যাডমিন আপনার আবেদন দেখছেন — অনুমোদন হলে এখানেই জানতে পারবেন।')}
          </p>
          <p className="mt-3 text-sm">
            <span className="font-semibold">{tx('penName', 'ছদ্মনাম')}:</span> {app.pen_name}
          </p>
        </div>
      )}

      {(!app || app.status === 'rejected') && (
        <form onSubmit={submit} className="card mt-6 space-y-4 p-5">
          {app?.status === 'rejected' && (
            <p className="rounded-lg bg-gold/10 px-4 py-3 text-sm">
              {tx('appRejectedSub', 'আগের আবেদনটি গৃহীত হয়নি — তথ্য ঠিক করে আবার আবেদন করতে পারেন।')}
            </p>
          )}
          <div>
            <label className="mb-1 block text-sm font-semibold" htmlFor="pen-name">
              {tx('penName', 'ছদ্মনাম')}
            </label>
            <input
              id="pen-name"
              className="input"
              value={penName}
              onChange={(e) => setPenName(e.target.value)}
              placeholder={tx('penNamePh', 'যে নামে বই প্রকাশ করতে চান')}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-semibold" htmlFor="bio">
              {tx('bio', 'নিজের সম্পর্কে')}
            </label>
            <textarea
              id="bio"
              className="input min-h-[90px] resize-y"
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder={tx('bioPh', 'সংক্ষেপে নিজের পরিচয় আর লেখালেখির অভিজ্ঞতা লিখুন')}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-semibold" htmlFor="sample">
              {tx('sampleWork', 'নমুনা লেখা')}
            </label>
            <textarea
              id="sample"
              className="input min-h-[110px] resize-y"
              value={sampleWork}
              onChange={(e) => setSampleWork(e.target.value)}
              placeholder={tx('sampleWorkPh', 'নমুনা লেখার লিংক বা কিছু লাইন এখানে দিন')}
            />
            <p className="mt-1 text-xs text-mut">
              {tx('sampleWorkHint', 'লিংক দিলে অ্যাডমিন সেটা খুলে দেখতে পারবেন; চাইলে সরাসরি লেখাও দিতে পারেন।')}
            </p>
          </div>
          <button type="submit" className="btn btn-primary w-full" disabled={submitting}>
            {submitting
              ? tx('submitting', 'জমা হচ্ছে…')
              : app?.status === 'rejected'
                ? tx('reapply', 'আবার আবেদন করুন')
                : tx('submitApplication', 'আবেদন জমা দিন')}
          </button>
        </form>
      )}

      <p className="mt-6 text-center text-sm text-mut">
        <Link to="/dashboard" className="underline">
          {tx('backDashboard', 'ড্যাশবোর্ডে ফিরুন')}
        </Link>
      </p>
    </div>
  )
}
