import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import { useApp } from '../contexts/AppContext'
import { isSupabaseConfigured } from '../lib/supabase'
import {
  AUTHOR_COMMISSION,
  fetchAuthorBooks,
  fetchAuthorCategories,
  fetchAuthorSales,
  fetchMyAuthorApplication,
  fetchMyPayouts,
  requestPayout,
  uploadAuthorBook,
} from '../lib/authors'
import type {
  AuthorApplication,
  AuthorBook,
  AuthorCategory,
  AuthorSales,
  PayoutMethod,
  PayoutRequest,
} from '../lib/authors'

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

export default function AuthorDashboardPage() {
  const { user, loading } = useAuth()
  const { lang } = useApp()
  const tx = useT()
  const [app, setApp] = useState<AuthorApplication | null>(null)
  const [appLoading, setAppLoading] = useState(true)
  const [books, setBooks] = useState<AuthorBook[]>([])
  const [categories, setCategories] = useState<AuthorCategory[]>([])
  const [sales, setSales] = useState<AuthorSales>({
    wired: false,
    salesCount: 0,
    grossBdt: 0,
    earningsBdt: 0,
  })
  const [payouts, setPayouts] = useState<PayoutRequest[]>([])
  const [msg, setMsg] = useState<string | null>(null)
  const msgTimer = useRef<number | null>(null)

  // Upload form
  const [title, setTitle] = useState('')
  const [authorName, setAuthorName] = useState('')
  const [description, setDescription] = useState('')
  const [categorySlug, setCategorySlug] = useState('')
  const [bookLang, setBookLang] = useState<'bn' | 'en'>('bn')
  const [format, setFormat] = useState<'PDF' | 'EPUB'>('PDF')
  const [tier, setTier] = useState<'free' | 'premium'>('free')
  const [price, setPrice] = useState('')
  const [pages, setPages] = useState('')
  const [bookFile, setBookFile] = useState<File | null>(null)
  const [coverFile, setCoverFile] = useState<File | null>(null)
  const [uploading, setUploading] = useState(false)

  // Payout form
  const [payoutAmount, setPayoutAmount] = useState('')
  const [payoutMethod, setPayoutMethod] = useState<PayoutMethod>('bkash')
  const [accountDetails, setAccountDetails] = useState('')
  const [requesting, setRequesting] = useState(false)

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
      setAppLoading(false)
      if (row?.status === 'approved') {
        if (!authorName) setAuthorName(row.pen_name)
        const [b, c, s, p] = await Promise.all([
          fetchAuthorBooks(user.id),
          fetchAuthorCategories(),
          fetchAuthorSales(row.id),
          fetchMyPayouts(row.id),
        ])
        if (!alive) return
        setBooks(b)
        setCategories(c)
        setSales(s)
        setPayouts(p)
      }
    })()
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user])

  const locale = lang === 'bn' ? 'bn-BD' : 'en-US'
  const fmtMoney = (n: number) => `৳${n.toLocaleString(locale)}`
  const paidOut = payouts
    .filter((p) => p.status === 'paid')
    .reduce((s, p) => s + p.amount, 0)
  const requestedOut = payouts
    .filter((p) => p.status === 'requested')
    .reduce((s, p) => s + p.amount, 0)
  const availableBalance = Math.max(0, sales.earningsBdt - paidOut - requestedOut)
  const commissionPct = Math.round(AUTHOR_COMMISSION * 100)

  async function submitBook(e: FormEvent) {
    e.preventDefault()
    if (!user || !app) return
    if (!title.trim() || !authorName.trim() || !description.trim()) {
      showMsg(tx('fillBookFields', 'শিরোনাম, লেখকের নাম আর বিবরণ — সব ঘর পূরণ করুন।'))
      return
    }
    if (!bookFile) {
      showMsg(tx('fileRequired', 'বইয়ের PDF বা EPUB ফাইলটি বেছে নিন।'))
      return
    }
    const priceNum = tier === 'premium' ? Number(price) : 0
    if (tier === 'premium' && !(priceNum > 0)) {
      showMsg(tx('invalidPrice', 'প্রিমিয়াম বইয়ের জন্য সঠিক দাম দিন।'))
      return
    }
    if (!isSupabaseConfigured()) {
      showMsg(tx('demoNoSave', 'ডেমো মোড — বই আপলোড করা যাবে না।'))
      return
    }
    setUploading(true)
    const res = await uploadAuthorBook({
      userId: user.id,
      title,
      authorName,
      description,
      categorySlug,
      lang: bookLang,
      format,
      tier,
      priceBdt: priceNum,
      pages: pages.trim() ? Math.max(1, Math.round(Number(pages))) || null : null,
      file: bookFile,
      cover: coverFile,
    })
    setUploading(false)
    if (!res.ok) {
      showMsg(res.error === 'demo' ? tx('demoNoSave', 'ডেমো মোড — বই আপলোড করা যাবে না।') : (res.error ?? tx('uploadFail', 'বই আপলোড করা যায়নি।')))
      return
    }
    setBooks(await fetchAuthorBooks(user.id))
    setTitle('')
    setDescription('')
    setCategorySlug('')
    setPrice('')
    setPages('')
    setBookFile(null)
    setCoverFile(null)
    showMsg(tx('uploadSuccess', 'বই আপলোড হয়েছে — অ্যাডমিন অনুমোদন দিলে লাইব্রেরিতে দেখা যাবে।'))
  }

  async function submitPayout(e: FormEvent) {
    e.preventDefault()
    if (!app) return
    const amount = Math.round(Number(payoutAmount))
    if (!(amount > 0)) {
      showMsg(tx('invalidAmount', 'সঠিক টাকার পরিমাণ দিন।'))
      return
    }
    if (!accountDetails.trim()) {
      showMsg(tx('fillAccount', 'অ্যাকাউন্টের তথ্য দিন — বিকাশ নম্বর বা ব্যাংক অ্যাকাউন্ট।'))
      return
    }
    if (!isSupabaseConfigured()) {
      showMsg(tx('demoNoSave', 'ডেমো মোড — পেআউট অনুরোধ করা যাবে না।'))
      return
    }
    setRequesting(true)
    const res = await requestPayout({
      authorId: app.id,
      amount,
      method: payoutMethod,
      accountDetails,
    })
    setRequesting(false)
    if (!res.ok) {
      showMsg(res.error === 'demo' ? tx('demoNoSave', 'ডেমো মোড — পেআউট অনুরোধ করা যাবে না।') : (res.error ?? tx('payoutRequestFail', 'পেআউট অনুরোধ করা যায়নি।')))
      return
    }
    setPayouts(await fetchMyPayouts(app.id))
    setPayoutAmount('')
    setAccountDetails('')
    showMsg(tx('payoutRequested', 'পেআউট অনুরোধ জমা হয়েছে — অ্যাডমিন পেমেন্ট করে জানাবেন।'))
  }

  if (loading || appLoading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-16 text-center text-mut">
        {tx('loading', 'লোড হচ্ছে…')}
      </div>
    )
  }
  if (!user) return <Navigate to="/auth" replace />

  if (!app || app.status !== 'approved') {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <h1 className="font-serif text-2xl font-bold">{tx('notAuthor', 'আপনি এখনো লেখক নন')}</h1>
        <p className="mt-2 text-sm text-mut">
          {app?.status === 'pending'
            ? tx('appPendingSub', 'অ্যাডমিন আপনার আবেদন দেখছেন — অনুমোদন হলে এখানেই জানতে পারবেন।')
            : tx('notAuthorSub', 'বই আপলোড করতে প্রথমে লেখক হিসেবে আবেদন করুন।')}
        </p>
        <Link to="/author/apply" className="btn btn-primary mt-6">
          {tx('applyAsAuthor', 'লেখক হিসেবে আবেদন করুন')}
        </Link>
      </div>
    )
  }

  const statusChip = (s: string) => {
    const label =
      s === 'approved'
        ? tx('approved', 'অনুমোদিত')
        : s === 'rejected'
          ? tx('rejected', 'বাতিল')
          : s === 'draft'
            ? tx('draft', 'ড্রাফট')
            : tx('pending', 'অপেক্ষমাণ')
    return (
      <span className={`chip ${s === 'approved' ? 'bg-acc/10 text-acc' : s === 'rejected' || s === 'draft' ? 'bg-gold/15 text-gold' : ''}`}>
        {label}
      </span>
    )
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="font-serif text-2xl font-bold sm:text-3xl">
        {tx('authorDashboard', 'লেখক ড্যাশবোর্ড')}
      </h1>
      <p className="mt-1 text-sm text-mut">
        {tx('authorDashboardSub', 'বই আপলোড করুন, বিক্রি দেখুন আর পেআউট নিন।')}
        {!isSupabaseConfigured() && ` ${tx('demoMode', 'ডেমো মোড — লাইভ তথ্য নেই।')}`}
      </p>

      {msg && (
        <div role="status" className="mt-4 rounded-lg bg-ink px-4 py-3 text-sm text-bg">
          {msg}
        </div>
      )}

      {/* Earnings */}
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card p-4 text-center">
          <div className="text-2xl font-bold text-acc">{books.length.toLocaleString(locale)}</div>
          <div className="text-xs text-mut">{tx('myBooks', 'আমার বই')}</div>
        </div>
        <div className="card p-4 text-center">
          <div className="text-2xl font-bold text-acc">
            {sales.wired ? sales.salesCount.toLocaleString(locale) : '—'}
          </div>
          <div className="text-xs text-mut">{tx('totalSales', 'মোট বিক্রি')}</div>
        </div>
        <div className="card p-4 text-center">
          <div className="text-2xl font-bold text-acc">
            {sales.wired ? fmtMoney(sales.earningsBdt) : '—'}
          </div>
          <div className="text-xs text-mut">
            {tx('earnings', 'আয়')} ({commissionPct}%)
          </div>
        </div>
        <div className="card p-4 text-center">
          <div className="text-2xl font-bold text-acc">{fmtMoney(availableBalance)}</div>
          <div className="text-xs text-mut">{tx('availableBalance', 'তোলা যাবে')}</div>
        </div>
      </div>
      <p className="mt-2 text-xs text-mut">
        {tx('commissionNote', 'প্রতি বিক্রিতে লেখক পান ৭০%, প্ল্যাটফর্ম রাখে ৩০%।')}
      </p>
      {!sales.wired && (
        <p className="mt-1 rounded-lg bg-gold/10 px-4 py-3 text-xs">
          {tx(
            'salesNotWired',
            'বিক্রির হিসাব এখনো চালু হয়নি — কেনাকাটার সঙ্গে বইয়ের সংযোগ (purchases.book_id) যোগ হলে এখানে আসল বিক্রি আর আয় দেখা যাবে।',
          )}
        </p>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-2">
        {/* Upload a book */}
        <div>
          <h2 className="text-lg font-bold">{tx('uploadBook', 'নতুন বই আপলোড করুন')}</h2>
          <form onSubmit={submitBook} className="card mt-3 space-y-3 p-4">
            <input
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={tx('bookTitlePh', 'বইয়ের শিরোনাম')}
            />
            <input
              className="input"
              value={authorName}
              onChange={(e) => setAuthorName(e.target.value)}
              placeholder={tx('authorNamePh', 'লেখকের নাম')}
            />
            <textarea
              className="input min-h-[90px] resize-y"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={tx('descriptionPh', 'বই সম্পর্কে সংক্ষেপে লিখুন')}
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                className="input select"
                value={categorySlug}
                onChange={(e) => setCategorySlug(e.target.value)}
                aria-label={tx('category', 'ক্যাটাগরি')}
              >
                <option value="">{tx('category', 'ক্যাটাগরি')}</option>
                {categories.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {lang === 'bn' ? c.name_bn : c.name_en}
                  </option>
                ))}
              </select>
              <select
                className="input select"
                value={bookLang}
                onChange={(e) => setBookLang(e.target.value === 'en' ? 'en' : 'bn')}
                aria-label={tx('language', 'ভাষা')}
              >
                <option value="bn">{tx('bnLang', 'বাংলা')}</option>
                <option value="en">{tx('enLang', 'English')}</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <select
                className="input select"
                value={format}
                onChange={(e) => setFormat(e.target.value === 'EPUB' ? 'EPUB' : 'PDF')}
                aria-label={tx('format', 'ফরম্যাট')}
              >
                <option value="PDF">PDF</option>
                <option value="EPUB">EPUB</option>
              </select>
              <select
                className="input select"
                value={tier}
                onChange={(e) => setTier(e.target.value === 'premium' ? 'premium' : 'free')}
                aria-label={tx('tier', 'ধরন')}
              >
                <option value="free">{tx('free', 'ফ্রি')}</option>
                <option value="premium">{tx('premium', 'প্রিমিয়াম')}</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                className="input"
                type="number"
                min={0}
                value={price}
                disabled={tier !== 'premium'}
                onChange={(e) => setPrice(e.target.value)}
                placeholder={tx('pricePh', 'দাম (৳)')}
              />
              <input
                className="input"
                type="number"
                min={1}
                value={pages}
                onChange={(e) => setPages(e.target.value)}
                placeholder={tx('pagesPh', 'পৃষ্ঠা সংখ্যা')}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-semibold" htmlFor="book-file">
                {tx('bookFile', 'বইয়ের ফাইল (PDF / EPUB)')}
              </label>
              <input
                id="book-file"
                className="input"
                type="file"
                accept=".pdf,.epub,application/pdf,application/epub+zip"
                onChange={(e) => setBookFile(e.target.files?.[0] ?? null)}
              />
              {bookFile && <p className="mt-1 text-xs text-mut">{bookFile.name}</p>}
            </div>
            <div>
              <label className="mb-1 block text-sm font-semibold" htmlFor="cover-file">
                {tx('coverImage', 'কভার ছবি')}
              </label>
              <input
                id="cover-file"
                className="input"
                type="file"
                accept="image/*"
                onChange={(e) => setCoverFile(e.target.files?.[0] ?? null)}
              />
              {coverFile && <p className="mt-1 text-xs text-mut">{coverFile.name}</p>}
            </div>
            <p className="text-xs text-mut">
              {tx('bookPendingNote', 'বইটি প্রথমে অ্যাডমিনের অনুমোদনের জন্য যাবে — অনুমোদন হলে লাইব্রেরিতে দেখা যাবে।')}
            </p>
            <button type="submit" className="btn btn-primary w-full" disabled={uploading}>
              {uploading ? tx('uploading', 'আপলোড হচ্ছে…') : tx('upload', 'বই আপলোড করুন')}
            </button>
          </form>
        </div>

        {/* Payout */}
        <div>
          <h2 className="text-lg font-bold">{tx('payout', 'পেআউট নিন')}</h2>
          <form onSubmit={submitPayout} className="card mt-3 space-y-3 p-4">
            <p className="text-xs text-mut">
              {tx('payoutSub', 'পেআউট হাতে দেওয়া হয় — অনুরোধ করলে অ্যাডমিন বিকাশ/ব্যাংকে পাঠিয়ে "পেইড" করবেন।')}
            </p>
            <input
              className="input"
              type="number"
              min={1}
              value={payoutAmount}
              onChange={(e) => setPayoutAmount(e.target.value)}
              placeholder={tx('payoutAmountPh', 'টাকার পরিমাণ (৳)')}
            />
            <select
              className="input select"
              value={payoutMethod}
              onChange={(e) => setPayoutMethod(e.target.value === 'bank' ? 'bank' : 'bkash')}
              aria-label={tx('payoutMethod', 'পেমেন্টের মাধ্যম')}
            >
              <option value="bkash">{tx('payoutBkash', 'বিকাশ')}</option>
              <option value="bank">{tx('payoutBank', 'ব্যাংক')}</option>
            </select>
            <input
              className="input"
              value={accountDetails}
              onChange={(e) => setAccountDetails(e.target.value)}
              placeholder={tx('accountDetailsPh', 'বিকাশ নম্বর বা ব্যাংক অ্যাকাউন্টের তথ্য')}
            />
            <button type="submit" className="btn btn-gold w-full" disabled={requesting}>
              {requesting ? tx('requesting', 'অনুরোধ হচ্ছে…') : tx('requestPayout', 'পেআউট অনুরোধ করুন')}
            </button>
          </form>

          <h2 className="mt-6 text-lg font-bold">{tx('payoutHistory', 'পেআউটের ইতিহাস')}</h2>
          {payouts.length === 0 ? (
            <p className="mt-3 text-sm text-mut">{tx('noPayouts', 'এখনো কোনো পেআউট অনুরোধ নেই।')}</p>
          ) : (
            <ul className="mt-3 divide-y divide-line rounded-xl border border-line bg-glass">
              {payouts.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 px-4 py-3 text-sm">
                  <span>
                    <span className="font-semibold">{fmtMoney(p.amount)}</span>
                    <span className="text-mut"> · {p.method === 'bank' ? tx('payoutBank', 'ব্যাংক') : tx('payoutBkash', 'বিকাশ')}</span>
                    <div className="text-xs text-mut">
                      {new Date(p.created_at).toLocaleDateString(locale, {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </div>
                  </span>
                  {statusChip(p.status)}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* My books */}
      <h2 className="mt-8 text-lg font-bold">{tx('myBooks', 'আমার বই')}</h2>
      {books.length === 0 ? (
        <p className="mt-3 text-sm text-mut">{tx('noBooks', 'এখনো কোনো বই আপলোড করেননি।')}</p>
      ) : (
        <div className="mt-3 overflow-x-auto rounded-xl border border-line bg-glass">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-mut">
                <th className="px-4 py-3 font-medium">{tx('title', 'শিরোনাম')}</th>
                <th className="px-4 py-3 font-medium">{tx('tier', 'ধরন')}</th>
                <th className="px-4 py-3 font-medium">{tx('price', 'দাম')}</th>
                <th className="px-4 py-3 font-medium">{tx('status', 'অবস্থা')}</th>
              </tr>
            </thead>
            <tbody>
              {books.map((b) => (
                <tr key={b.slug} className="border-b border-line last:border-0">
                  <td className="px-4 py-3 font-medium">{b.title}</td>
                  <td className="px-4 py-3">
                    {b.tier === 'premium' ? tx('premium', 'প্রিমিয়াম') : tx('free', 'ফ্রি')}
                  </td>
                  <td className="px-4 py-3">{b.price_bdt > 0 ? fmtMoney(b.price_bdt) : '—'}</td>
                  <td className="px-4 py-3">{statusChip(b.status)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="mt-4 text-xs text-mut">
        {tx('earningsNote', 'আয় হিসাব: বিক্রির ৭০% লেখকের, ৩০% প্ল্যাটফর্মের।')}
        {' '}{tx('earningsFormula', 'যেমন: ৳১০০ বিক্রিতে লেখক পান ৳৭০।')}
      </p>
    </div>
  )
}
