import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { BOOKS, PLANS, CATEGORIES } from '../data/books'
import { useAuth } from '../contexts/AuthContext'
import { useApp } from '../contexts/AppContext'
import { supabase, isSupabaseConfigured } from '../lib/supabase'
import {
  fetchAllAuthorApplications,
  fetchAllPayouts,
  fetchDraftBooks,
  fetchPendingBooks,
  markPayoutPaid,
  reviewAuthorApplication,
  reviewBook,
  setBookStatus,
  updateAuthorBook,
  uploadAuthorBook,
} from '../lib/authors'
import type { AuthorApplication, AuthorBook, PayoutRequest } from '../lib/authors'
import { listPublishers } from '../lib/publishers'
import type { Publisher } from '../lib/publishers'
import { fetchBookBySlug, fetchBooks } from '../lib/catalog'
import { notifyPriceDrop } from '../lib/notifications'
import { extractCharacters, extractCharactersFromText } from '../lib/characterAuto'
import type { AutoCharacterCandidate } from '../lib/characterAuto'
import { extractAllForBook, autoDescriptionForUpload, extractDescriptionFromFile } from '../lib/bookAuto'
import type { AutoSummary } from '../lib/bookAuto'
import { insertCharacters } from '../lib/characters'
import { saveSummary } from '../lib/summaries'
import { saveQuiz } from '../lib/quizzes'
import type { QuizQuestion } from '../data/quizzes'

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

interface AdminBook {
  slug: string
  title: string
  author: string
  tier: string
  priceBdt: number
}

interface AdminUser {
  id: string
  display_name: string | null
  role: string
  created_at: string
}

interface AdminPlan {
  slug: string
  name: string
  price: number
}

interface AdminCategory {
  id: string
  slug: string
  name_bn: string
  name_en: string
}

function normalizeAdminBook(b: unknown): AdminBook | null {
  if (!b || typeof b !== 'object') return null
  const r = b as Record<string, unknown>
  const slug = String(r.slug ?? r.id ?? '')
  if (!slug) return null
  return {
    slug,
    title: String(r.title ?? ''),
    author: String(r.author ?? ''),
    tier: String(r.tier ?? 'free'),
    priceBdt: Number(r.priceBdt ?? r.price_bdt ?? 0) || 0,
  }
}

// Book Trash (018_book_trash.sql): a trashed book is a live book with
// deleted_at set. TRASH_RETENTION_DAYS must match the pg_cron purge
// (`deleted_at < now() - interval '30 days'`) and the lazy purge below.
interface TrashedBook extends AdminBook {
  deleted_at: string
  status: string
}

const TRASH_RETENTION_DAYS = 30

function normalizeTrashedBook(b: unknown): TrashedBook | null {
  const base = normalizeAdminBook(b)
  if (!base) return null
  const r = b as Record<string, unknown>
  const deletedAt = String(r.deleted_at ?? '')
  if (!deletedAt) return null
  return { ...base, deleted_at: deletedAt, status: String(r.status ?? 'approved') }
}

/** Whole days left before the 30-day permanent purge (0 once overdue). */
function trashDaysLeft(deletedAt: string): number {
  const ms = Date.now() - new Date(deletedAt).getTime()
  const days = Number.isFinite(ms) ? Math.floor(ms / 86400000) : 0
  return Math.max(0, TRASH_RETENTION_DAYS - days)
}

/** True when Supabase says the deleted_at column is not in the schema
 *  yet (migration 018 not applied) — PostgREST PGRST204. */
function isMissingColumnError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false
  if (err.code === 'PGRST204' || err.code === '42703') return true
  const msg = err.message ?? ''
  return /deleted_at/i.test(msg) && /column|schema cache/i.test(msg)
}

function normalizeAdminPlan(p: unknown): AdminPlan | null {
  if (!p || typeof p !== 'object') return null
  const r = p as Record<string, unknown>
  const slug = String(r.slug ?? r.id ?? '')
  if (!slug) return null
  return {
    slug,
    name: String(r.nameBn ?? r.name_bn ?? r.name ?? slug),
    price: Number(r.priceBdt ?? r.price_bdt ?? r.price ?? 0) || 0,
  }
}

const LOCAL_BOOKS: AdminBook[] = (BOOKS as unknown[])
  .map(normalizeAdminBook)
  .filter((b): b is AdminBook => b !== null)
const LOCAL_PLANS: AdminPlan[] = (PLANS as unknown[])
  .map(normalizeAdminPlan)
  .filter((p): p is AdminPlan => p !== null)
// Slug map matching supabase/seed.sql, keyed by the demo category name.
const CATEGORY_SLUGS: Record<string, string> = {
  'উপন্যাস': 'novel',
  Fantasy: 'fantasy',
  'ছোটগল্প': 'short-stories',
  'রোমান্স': 'romance',
  'Sci-Fi': 'sci-fi',
  'ভ্রমণ': 'travel',
  Adventure: 'adventure',
  'কবিতা': 'poetry',
  'থ্রিলার': 'thriller',
  'ইতিহাস': 'history',
  Mystery: 'mystery',
  'সামাজিক': 'social',
  Literary: 'literary',
}

const LOCAL_CATEGORIES: AdminCategory[] = CATEGORIES.map((c) => {
  const slug = CATEGORY_SLUGS[c.bn] ?? c.en.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  return { id: slug, slug, name_bn: c.bn, name_en: c.en }
})

export default function AdminPage() {
  const { user, profile, loading } = useAuth()
  const { theme, lang } = useApp()
  const tx = useT()
  const [counts, setCounts] = useState<{ users: number | null; books: number | null; purchases: number | null; revenue: number | null }>({
    users: null,
    books: null,
    purchases: null,
    revenue: null,
  })
  // Audit A5: the book list comes from the live DB via fetchBooks()
  // (like the storefront) whenever Supabase is configured — the
  // hardcoded demo list is only the offline fallback while
  // unconfigured. Showing demo books as admin data hid real books
  // and made price/tier edits land on the wrong rows.
  const [books, setBooks] = useState<AdminBook[]>(() =>
    isSupabaseConfigured() ? [] : LOCAL_BOOKS,
  )
  const [users, setUsers] = useState<AdminUser[]>([])
  const [plans, setPlans] = useState<AdminPlan[]>(LOCAL_PLANS)
  const [categories, setCategories] = useState<AdminCategory[]>(LOCAL_CATEGORIES)
  // Batch 2 — publishers + per-book price drafts (price-drop alerts).
  const [publishers, setPublishers] = useState<Publisher[]>([])
  const [priceDrafts, setPriceDrafts] = useState<Record<string, string>>({})
  const [pubName, setPubName] = useState('')
  const [pubNameEn, setPubNameEn] = useState('')
  const [pubDesc, setPubDesc] = useState('')
  const [pubLogoFile, setPubLogoFile] = useState<File | null>(null)
  const [addingPub, setAddingPub] = useState(false)
  // Auto features — characters / summary / quiz from the book text.
  // Nothing is saved until the admin reviews the preview and confirms.
  const [autoBookSlug, setAutoBookSlug] = useState('')
  const [autoText, setAutoText] = useState('')
  const [autoCandidates, setAutoCandidates] = useState<AutoCharacterCandidate[] | null>(null)
  const [autoSummary, setAutoSummary] = useState<AutoSummary | null>(null)
  const [autoQuiz, setAutoQuiz] = useState<QuizQuestion[] | null>(null)
  const [autoBusy, setAutoBusy] = useState(false)
  const [autoSaving, setAutoSaving] = useState(false)
  // Feature 5 — Authors: applications, pending books, payout requests.
  const [authorApps, setAuthorApps] = useState<AuthorApplication[]>([])
  const [pendingBooks, setPendingBooks] = useState<AuthorBook[]>([])
  const [payouts, setPayouts] = useState<PayoutRequest[]>([])
  // Admin direct upload (019): no author application, no approval step.
  // publishNow = true inserts status 'approved' (visible immediately);
  // false inserts status 'draft' (Admin-only until published).
  const [drafts, setDrafts] = useState<AuthorBook[]>([])
  const [upTitle, setUpTitle] = useState('')
  const [upAuthorName, setUpAuthorName] = useState('')
  const [upDescription, setUpDescription] = useState('')
  // Multi-genre (020): the admin can pick several genres for one book.
  // The first picked genre is the primary (books.category_id); the full
  // set goes to the book_categories join table via uploadAuthorBook.
  const [upCategorySlugs, setUpCategorySlugs] = useState<string[]>([])
  // Auto description: true while the description shown came from the
  // book file itself (extractDescriptionFromFile) — cleared as soon as
  // the admin types, so the note never claims file origin for
  // hand-written text. `upDescDetecting` is the in-flight indicator.
  const [upDescFromFile, setUpDescFromFile] = useState(false)
  const [upDescDetecting, setUpDescDetecting] = useState(false)
  // Latest description value for async extraction callbacks — state in
  // a closure would be stale by the time the file has been read.
  const upDescriptionRef = useRef('')
  useEffect(() => {
    upDescriptionRef.current = upDescription
  }, [upDescription])
  const [upBookLang, setUpBookLang] = useState<'bn' | 'en'>('bn')
  const [upFormat, setUpFormat] = useState<'PDF' | 'EPUB'>('PDF')
  const [upTier, setUpTier] = useState<'free' | 'premium'>('free')
  const [upPrice, setUpPrice] = useState('')
  const [upPages, setUpPages] = useState('')
  const [upBookFile, setUpBookFile] = useState<File | null>(null)
  const [upCoverFile, setUpCoverFile] = useState<File | null>(null)
  const [upPublishNow, setUpPublishNow] = useState(true)
  const [upUploading, setUpUploading] = useState(false)
  // Edit mode: editing an existing book reuses the upload form below.
  // editSlug is the books.slug being edited (null = create mode);
  // editBookId is the books.id UUID for the book_categories join rows;
  // editCoverUrl is the current cover, shown until a new one is picked.
  const [editSlug, setEditSlug] = useState<string | null>(null)
  const [editBookId, setEditBookId] = useState('')
  const [editCoverUrl, setEditCoverUrl] = useState<string | null>(null)
  // Bumping upFormKey remounts the file inputs, clearing a previously
  // chosen file from the DOM (setting the File state to null alone
  // does not clear an <input type="file">).
  const [upFormKey, setUpFormKey] = useState(0)
  const upFormRef = useRef<HTMLFormElement | null>(null)
  // Persistent upload error shown directly under the "বই আপলোড করুন"
  // button. showToast() renders at the top of the page and auto-hides
  // after 4 s, so an admin scrolled down to the button never saw why an
  // upload failed — this message stays put until the next attempt,
  // a successful upload, or an edit to the form.
  const [upError, setUpError] = useState('')
  // Any edit to the upload form clears the stale error — the admin is
  // already fixing the problem, so the old message must not linger.
  useEffect(() => {
    setUpError('')
  }, [upTitle, upAuthorName, upDescription, upCategorySlugs, upBookLang, upFormat, upTier, upPrice, upPages, upBookFile, upCoverFile, upPublishNow])
  // Success message for the upload, shown under the button next to the
  // error above — set on a successful upload, cleared on the next submit.
  const [upSuccess, setUpSuccess] = useState('')
  const [publishingSlug, setPublishingSlug] = useState<string | null>(null)
  const [unpublishingSlug, setUnpublishingSlug] = useState<string | null>(null)
  // Toast with an optional action button (e.g. Trash undo — "ফিরিয়ে আনুন").
  // Plain showToast() callers are unchanged; action toasts stay up longer
  // (8 s) so the admin has time to tap the action.
  const [toast, setToast] = useState<{ text: string; actionLabel?: string; onAction?: () => void } | null>(null)
  const [catNameBn, setCatNameBn] = useState('')
  const [catNameEn, setCatNameEn] = useState('')
  const [catSlug, setCatSlug] = useState('')
  const [addingCat, setAddingCat] = useState(false)
  const toastTimer = useRef<number | null>(null)

  // Book Trash: trashed rows, plus which row is mid-confirm.
  // (Two-step confirms are per-row state, so only one row can be
  // confirming at a time and a stray tap never deletes anything.)
  const [trash, setTrash] = useState<TrashedBook[]>([])
  const [trashLoaded, setTrashLoaded] = useState(false)
  const [confirmDeleteSlug, setConfirmDeleteSlug] = useState<string | null>(null)
  const [confirmPurgeSlug, setConfirmPurgeSlug] = useState<string | null>(null)

  function showToast(msg: string) {
    setToast({ text: msg })
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 4000)
  }

  function showToastWithAction(msg: string, actionLabel: string, onAction: () => void) {
    setToast({ text: msg, actionLabel, onAction })
    if (toastTimer.current) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(null), 8000)
  }

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current)
    }
  }, [])

  useEffect(() => {
    if (!user || profile?.role !== 'admin' || !isSupabaseConfigured()) return
    let alive = true
    ;(async () => {
      try {
        const [usersRes, booksRes, purchRes] = await Promise.all([
          supabase.from('profiles').select('id', { count: 'exact', head: true }),
          supabase.from('books').select('id', { count: 'exact', head: true }),
          supabase
            .from('purchases')
            .select('amount_bdt', { count: 'exact' })
            .eq('status', 'completed'),
        ])
        const revenue = ((purchRes.data ?? []) as Array<{ amount_bdt: number }>).reduce(
          (s, p) => s + (Number(p.amount_bdt) || 0),
          0,
        )
        if (!alive) return
        setCounts({
          users: usersRes.count ?? null,
          books: booksRes.count ?? null,
          purchases: purchRes.count ?? null,
          revenue,
        })
      } catch {
        // Counts stay '—' when Supabase is unreachable.
      }
    })()
    return () => {
      alive = false
    }
  }, [user, profile?.role])

  useEffect(() => {
    if (!user || profile?.role !== 'admin' || !isSupabaseConfigured()) return
    let alive = true
    ;(async () => {
      try {
        const [liveBooks, usersRes, plansRes, catsRes, trashedSlugs] = await Promise.all([
          fetchBooks(),
          supabase
            .from('profiles')
            .select('id, display_name, role, created_at')
            .order('created_at', { ascending: false }),
          supabase.from('plans').select('slug, name_bn, name_en, price_bdt').order('price_bdt'),
          supabase.from('categories').select('id, slug, name_bn, name_en').order('name_bn'),
          // Trash loads with the books: the lazy purge runs first, then
          // the trashed slugs filter the table (fetchBooks() itself has
          // no deleted_at filter — it is shared with the storefront).
          loadTrash(),
        ])
        if (!alive) return
        // Real DB list (audit A5) — replaces the list wholesale, even
        // when empty, so demo books never masquerade as live data.
        // fetchBooks() filters status='approved'; pending author
        // uploads stay visible in their own section below.
        setBooks(
          (liveBooks as unknown[])
            .map(normalizeAdminBook)
            .filter((b): b is AdminBook => b !== null)
            // Only non-deleted books: filter deleted_at is null
            // (via the trashed slugs from loadTrash() above).
            .filter((b) => !trashedSlugs.has(b.slug)),
        )
        if (!usersRes.error && usersRes.data) {
          setUsers(usersRes.data as AdminUser[])
        }
        if (!plansRes.error && plansRes.data) {
          const rows = (plansRes.data as Array<{ slug: string; name_bn: string; name_en: string; price_bdt: number }>).map(
            (p) => ({ slug: p.slug, name: p.name_bn || p.name_en, price: Number(p.price_bdt) || 0 }),
          )
          if (rows.length > 0) setPlans(rows)
        }
        if (!catsRes.error && catsRes.data) {
          const rows = (catsRes.data as AdminCategory[]).filter((c) => c.slug)
          if (rows.length > 0) setCategories(rows)
        }
      } catch {
        // Local fallbacks already in state.
      }
    })()
    return () => {
      alive = false
    }
  }, [user, profile?.role])

  // Batch 2 — publishers for the admin section below.
  useEffect(() => {
    if (!user || profile?.role !== 'admin' || !isSupabaseConfigured()) return
    let alive = true
    void listPublishers().then((rows) => {
      if (alive) setPublishers(rows)
    })
    return () => {
      alive = false
    }
  }, [user, profile?.role])

  // Feature 5 — Authors: applications, pending books, payout requests.
  useEffect(() => {
    if (!user || profile?.role !== 'admin' || !isSupabaseConfigured()) return
    let alive = true
    ;(async () => {
      try {
        const [apps, pendBooks, pays, draftRows] = await Promise.all([
          fetchAllAuthorApplications(),
          fetchPendingBooks(),
          fetchAllPayouts(),
          fetchDraftBooks(),
        ])
        if (!alive) return
        setAuthorApps(apps)
        setPendingBooks(pendBooks)
        setPayouts(pays)
        setDrafts(draftRows)
      } catch {
        // Sections stay empty when Supabase is unreachable.
      }
    })()
    return () => {
      alive = false
    }
  }, [user, profile?.role])

  async function reviewAuthor(app: AuthorApplication, approve: boolean) {
    if (!isSupabaseConfigured()) {
      showToast(tx('demoNoSave', 'ডেমো মোড — পরিবর্তন শুধু এই স্ক্রিনেই থাকবে।'))
      return
    }
    const res = await reviewAuthorApplication(app, approve)
    if (!res.ok) {
      showToast(res.error ?? tx('authorReviewFail', 'আবেদনটি আপডেট করা যায়নি।'))
      return
    }
    setAuthorApps((prev) =>
      prev.map((a) => (a.id === app.id ? { ...a, status: approve ? 'approved' : 'rejected' } : a)),
    )
    if (approve) {
      setUsers((prev) => prev.map((u) => (u.id === app.user_id ? { ...u, role: 'author' } : u)))
    }
    showToast(
      approve
        ? tx('authorApproved', 'লেখক অনুমোদিত হয়েছেন।')
        : tx('authorRejected', 'আবেদনটি বাতিল করা হয়েছে।'),
    )
  }

  async function reviewPendingBook(book: AuthorBook, approve: boolean) {
    if (!isSupabaseConfigured()) {
      showToast(tx('demoNoSave', 'ডেমো মোড — পরিবর্তন শুধু এই স্ক্রিনেই থাকবে।'))
      return
    }
    const res = await reviewBook(book.slug, approve)
    if (!res.ok) {
      showToast(res.error ?? tx('bookReviewFail', 'বইটি আপডেট করা যায়নি।'))
      return
    }
    setPendingBooks((prev) => prev.filter((b) => b.slug !== book.slug))
    showToast(
      approve
        ? tx('bookApproved', 'বইটি অনুমোদিত হয়েছে — লাইব্রেরিতে দেখা যাবে।')
        : tx('bookRejected', 'বইটি বাতিল করা হয়েছে।'),
    )
  }

  // ---------------------------------------------------------- Admin upload
  // Reload the approved-books table the same way the page mount does
  // (fetchBooks filters status = 'approved'; trashed rows stay hidden).
  async function reloadAdminBooks() {
    if (!isSupabaseConfigured()) return
    const liveBooks = await fetchBooks()
    const trashedSlugs = new Set(trash.map((t) => t.slug))
    setBooks(
      (liveBooks as unknown[])
        .map(normalizeAdminBook)
        .filter((b): b is AdminBook => b !== null)
        .filter((b) => !trashedSlugs.has(b.slug)),
    )
  }

  // Admin direct upload: no author application, no approval step.
  // publishNow inserts status 'approved' (live immediately); otherwise
  // status 'draft' (Admin-only until published from the draft list).
  // Auto description (rule-based, NOT AI — see bookAuto.ts): FIRST the
  // description is detected from the book file itself (the first 2–3
  // meaningful sentences of the PDF/EPUB text); only when the file has
  // no readable text (e.g. a scanned PDF) does the title/author/
  // category template fill the gap. The admin always sees the text in
  // the form and can edit it; only the title is required — an empty
  // description never blocks the upload again.
  function buildAutoDescription(): string {
    const cat = categories.find((c) => c.slug === upCategorySlugs[0])
    return autoDescriptionForUpload({
      title: upTitle,
      authorName: upAuthorName.trim(),
      categoryName: cat ? (lang === 'bn' ? cat.name_bn : cat.name_en) : '',
      lang: upBookLang,
    })
  }

  // Read the book file's own text and fill the description with it —
  // only when the field is still empty, so hand-typed text is never
  // overwritten. Returns the detected text ('' when none).
  async function detectDescriptionFromFile(file: File): Promise<string> {
    setUpDescDetecting(true)
    let detected = ''
    try {
      detected = await extractDescriptionFromFile(file)
    } catch {
      detected = ''
    }
    setUpDescDetecting(false)
    if (detected && !upDescriptionRef.current.trim()) {
      setUpDescription(detected)
      setUpDescFromFile(true)
    }
    return detected
  }

  // A new file is chosen: a description detected from a previous file
  // belongs to that file, so it is cleared and the new file's text can
  // take its place. A hand-typed description is never touched.
  function handleUpBookFileChange(file: File | null) {
    setUpBookFile(file)
    if (!file) return
    if (upDescFromFile) {
      setUpDescription('')
      setUpDescFromFile(false)
    }
    if (upDescriptionRef.current.trim() && !upDescFromFile) return
    void detectDescriptionFromFile(file)
  }

  async function fillAutoDescription() {
    // File first: the book's own text, when the file has any.
    if (upBookFile) {
      const detected = await detectDescriptionFromFile(upBookFile)
      if (detected) {
        setUpSuccess(tx('autoDescFilled', 'বিবরণ বই থেকে নেওয়া হয়েছে — চাইলে এডিট করুন।'))
        return
      }
      // No readable text (e.g. scanned PDF) — fall through to the
      // template below instead of blocking.
    }
    if (!upTitle.trim()) {
      const msg = tx('autoDescNeedTitle', 'আগে শিরোনাম লিখুন — তারপর বিবরণ অটো লেখা যাবে।')
      setUpError(msg)
      showToast(msg)
      return
    }
    setUpDescription(buildAutoDescription())
    setUpDescFromFile(false)
    setUpSuccess(tx('autoDescFilled', 'বিবরণ অটো লেখা হয়েছে — চাইলে এডিট করুন।'))
  }

  // Clear every upload-form field back to create mode (used after a
  // successful edit and when cancelling an edit).
  function resetUploadForm() {
    setUpTitle('')
    setUpAuthorName('')
    setUpDescription('')
    setUpDescFromFile(false)
    setUpCategorySlugs([])
    setUpPrice('')
    setUpPages('')
    setUpBookFile(null)
    setUpCoverFile(null)
    setUpPublishNow(true)
    setEditSlug(null)
    setEditBookId('')
    setEditCoverUrl(null)
    setUpFormKey((k) => k + 1)
  }

  function cancelEdit() {
    resetUploadForm()
    setUpError('')
    setUpSuccess('')
  }

  // Edit a published book: fetch the full row and pre-fill the upload
  // form, then scroll to it. The description shown is the saved one —
  // auto-description only runs on a new file select while the field is
  // empty, so entering edit mode never overwrites it. The author field
  // is left blank when the book uses the 'অজানা লেখক' fallback, so the
  // admin sees it as "not set" rather than as a typed name.
  async function startEdit(book: AdminBook) {
    if (!isSupabaseConfigured()) {
      showToast(tx('demoNoSave', 'ডেমো মোড — পরিবর্তন শুধু এই স্ক্রিনেই থাকবে।'))
      return
    }
    const full = await fetchBookBySlug(book.slug)
    if (!full) {
      showToast(tx('editLoadFail', 'বইয়ের তথ্য লোড করা যায়নি।'))
      return
    }
    setUpTitle(full.title)
    setUpAuthorName(full.author === 'অজানা লেখক' ? '' : full.author)
    setUpDescription(full.descBn || full.descEn || '')
    setUpDescFromFile(false)
    // Genres: the join set (primary first) when present; otherwise the
    // primary category matched by name.
    const genreSlugs = (full.genres ?? [])
      .map((g) => g.slug)
      .filter((s) => s && categories.some((c) => c.slug === s))
    if (genreSlugs.length === 0) {
      const primary = categories.find(
        (c) => c.name_bn === full.cat || c.name_en === full.catEn,
      )
      if (primary) genreSlugs.push(primary.slug)
    }
    setUpCategorySlugs(genreSlugs)
    setUpBookLang(full.lang)
    setUpFormat(full.format)
    setUpTier(full.tier)
    setUpPrice(full.tier === 'premium' ? String(full.priceBdt ?? '') : '')
    setUpPages(full.pages ? String(full.pages) : '')
    setUpBookFile(null)
    setUpCoverFile(null)
    setUpPublishNow(true)
    setEditSlug(full.id)
    setEditBookId(full.uuid ?? '')
    setEditCoverUrl(full.coverUrl ?? null)
    setUpError('')
    setUpSuccess('')
    setUpFormKey((k) => k + 1)
    upFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  async function submitAdminUpload(e: FormEvent) {
    e.preventDefault()
    if (!user) return
    // Fresh attempt: clear the previous inline result first.
    setUpError('')
    setUpSuccess('')
    if (!upTitle.trim()) {
      setUpError(tx('fillTitle', 'শিরোনাম লিখুন।'))
      showToast(tx('fillTitle', 'শিরোনাম লিখুন।'))
      return
    }
    // Empty description no longer blocks. Fallbacks, in order: (1) the
    // book file's own text, (2) the title/author/category template —
    // which always yields text once a title exists. The detected /
    // fallback text is shown in the form, so the admin sees what was
    // saved and can edit it on the next upload.
    let description = upDescription.trim()
    if (!description && upBookFile) {
      description = await detectDescriptionFromFile(upBookFile)
    }
    if (!description) {
      description = buildAutoDescription()
      if (!upDescription.trim()) setUpDescription(description)
    }
    // In edit mode the file is optional — without a new file the
    // existing file_path stays untouched.
    if (!upBookFile && !editSlug) {
      setUpError(tx('fileRequired', 'বইয়ের PDF বা EPUB ফাইলটি বেছে নিন।'))
      showToast(tx('fileRequired', 'বইয়ের PDF বা EPUB ফাইলটি বেছে নিন।'))
      return
    }
    const priceNum = upTier === 'premium' ? Number(upPrice) : 0
    if (upTier === 'premium' && !(priceNum > 0)) {
      setUpError(tx('invalidPrice', 'প্রিমিয়াম বইয়ের জন্য সঠিক দাম দিন।'))
      showToast(tx('invalidPrice', 'প্রিমিয়াম বইয়ের জন্য সঠিক দাম দিন।'))
      return
    }
    if (!isSupabaseConfigured()) {
      setUpError(tx('demoNoSave', 'ডেমো মোড — বই আপলোড করা যাবে না।'))
      showToast(tx('demoNoSave', 'ডেমো মোড — বই আপলোড করা যাবে না।'))
      return
    }
    setUpError('')
    setUpUploading(true)
    // Edit mode: update the existing row (status and slug untouched),
    // then leave edit mode and refresh the table.
    if (editSlug) {
      const res = await updateAuthorBook({
        slug: editSlug,
        bookId: editBookId,
        userId: user.id,
        title: upTitle,
        authorName: upAuthorName.trim() || 'অজানা লেখক',
        description,
        categorySlugs: upCategorySlugs,
        lang: upBookLang,
        format: upFormat,
        tier: upTier,
        priceBdt: priceNum,
        pages: upPages.trim() ? Math.max(1, Math.round(Number(upPages))) || null : null,
        file: upBookFile,
        cover: upCoverFile,
      })
      setUpUploading(false)
      if (!res.ok) {
        const msg = res.error ?? tx('bookUpdateFail', 'বই আপডেট করা যায়নি।')
        setUpError(msg)
        showToast(msg)
        return
      }
      resetUploadForm()
      await reloadAdminBooks()
      const msg = tx('bookUpdated', 'বইটি আপডেট হয়েছে।')
      setUpSuccess(msg)
      showToast(msg)
      return
    }
    // Reached only in create mode, where the file check above already
    // guaranteed a file — this re-narrows the type for TS.
    if (!upBookFile) {
      setUpError(tx('fileRequired', 'বইয়ের PDF বা EPUB ফাইলটি বেছে নিন।'))
      showToast(tx('fileRequired', 'বইয়ের PDF বা EPUB ফাইলটি বেছে নিন।'))
      return
    }
    const res = await uploadAuthorBook({
      userId: user.id,
      title: upTitle,
      authorName: upAuthorName.trim() || 'অজানা লেখক',
      description,
      categorySlug: upCategorySlugs[0] ?? '',
      categorySlugs: upCategorySlugs,
      lang: upBookLang,
      format: upFormat,
      tier: upTier,
      priceBdt: priceNum,
      pages: upPages.trim() ? Math.max(1, Math.round(Number(upPages))) || null : null,
      file: upBookFile,
      cover: upCoverFile,
      status: upPublishNow ? 'approved' : 'draft',
    })
    setUpUploading(false)
    if (!res.ok) {
      // A CHECK-constraint failure on 'draft' means migration 019 has
      // not been applied yet — publish-now still works, draft does not.
      if (!upPublishNow && res.error && /check constraint/i.test(res.error)) {
        const msg = tx(
          'draftNotReady',
          'ড্রাফট সুবিধা এখনো চালু হয়নি — ডাটাবেস আপডেট (019) চালানো হয়নি। এখন "প্রকাশ করুন" দিয়ে আপলোড করুন, অথবা 019 চালিয়ে ড্রাফট ব্যবহার করুন।',
        )
        setUpError(msg)
        showToast(msg)
        return
      }
      const msg = res.error ?? tx('uploadFail', 'বই আপলোড করা যায়নি।')
      setUpError(msg)
      showToast(msg)
      return
    }
    setUpTitle('')
    setUpAuthorName('')
    setUpDescription('')
    setUpDescFromFile(false)
    setUpCategorySlugs([])
    setUpPrice('')
    setUpPages('')
    setUpBookFile(null)
    setUpCoverFile(null)
    if (upPublishNow) {
      await reloadAdminBooks()
      const msg = tx('adminUploadPublished', 'বইটি প্রকাশ হয়েছে — লাইব্রেরিতে দেখা যাবে।')
      setUpSuccess(msg)
      showToast(msg)
    } else {
      setDrafts(await fetchDraftBooks())
      const msg = tx('adminUploadDraft', 'বইটি ড্রাফট হিসেবে রাখা হয়েছে — লাইব্রেরিতে দেখা যাবে না।')
      setUpSuccess(msg)
      showToast(msg)
    }
  }

  // Publish a draft: status 'draft' -> 'approved', then it shows in the
  // books table (and the storefront) on the next reload.
  async function publishDraft(book: AuthorBook) {
    if (!isSupabaseConfigured()) {
      showToast(tx('demoNoSave', 'ডেমো মোড — পরিবর্তন শুধু এই স্ক্রিনেই থাকবে।'))
      return
    }
    setPublishingSlug(book.slug)
    const res = await reviewBook(book.slug, true)
    setPublishingSlug(null)
    if (!res.ok) {
      showToast(res.error ?? tx('bookReviewFail', 'বইটি আপডেট করা যায়নি।'))
      return
    }
    setDrafts((prev) => prev.filter((d) => d.slug !== book.slug))
    await reloadAdminBooks()
    showToast(tx('draftPublished', 'বইটি প্রকাশ হয়েছে — লাইব্রেরিতে দেখা যাবে।'))
  }

  // Unpublish a live book: status 'approved' -> 'draft'. It leaves the
  // books table (and the storefront) and appears in the draft list,
  // where "প্রকাশ করুন" brings it back. One click — instantly
  // reversible, so no confirm step like the Trash delete.
  async function unpublishBookRow(book: AdminBook) {
    if (!isSupabaseConfigured()) {
      showToast(tx('demoNoSave', 'ডেমো মোড — পরিবর্তন শুধু এই স্ক্রিনেই থাকবে।'))
      return
    }
    setUnpublishingSlug(book.slug)
    const res = await setBookStatus(book.slug, 'draft')
    setUnpublishingSlug(null)
    if (!res.ok) {
      // A CHECK-constraint failure means migration 019 has not been
      // applied yet — 'draft' is not an allowed status until then.
      if (res.error && /check constraint/i.test(res.error)) {
        showToast(
          tx(
            'draftNotReady',
            'ড্রাফট সুবিধা এখনো চালু হয়নি — ডাটাবেস আপডেট (019) চালানো হয়নি।',
          ),
        )
        return
      }
      showToast(res.error ?? tx('bookReviewFail', 'বইটি আপডেট করা যায়নি।'))
      return
    }
    setBooks((prev) => prev.filter((b) => b.slug !== book.slug))
    setDrafts(await fetchDraftBooks())
    showToast(tx('bookUnpublished', 'বইটি আনপাবলিশ হয়েছে — লাইব্রেরিতে আর দেখা যাবে না।'))
  }

  async function payOut(p: PayoutRequest) {
    if (!isSupabaseConfigured()) {
      showToast(tx('demoNoSave', 'ডেমো মোড — পরিবর্তন শুধু এই স্ক্রিনেই থাকবে।'))
      return
    }
    const res = await markPayoutPaid(p.id)
    if (!res.ok) {
      showToast(res.error ?? tx('payoutFail', 'পেআউট আপডেট করা যায়নি।'))
      return
    }
    setPayouts((prev) => prev.map((x) => (x.id === p.id ? { ...x, status: 'paid' } : x)))
    showToast(tx('paidToast', 'পেআউট "পেইড" হিসেবে চিহ্নিত হয়েছে।'))
  }

  async function toggleTier(book: AdminBook) {
    const next = book.tier === 'premium' ? 'free' : 'premium'
    setBooks((prev) => prev.map((b) => (b.slug === book.slug ? { ...b, tier: next } : b)))
    if (!isSupabaseConfigured()) {
      showToast(tx('demoNoSave', 'ডেমো মোড — পরিবর্তন শুধু এই স্ক্রিনেই থাকবে।'))
      return
    }
    const { error } = await supabase.from('books').update({ tier: next }).eq('slug', book.slug)
    if (error) {
      setBooks((prev) => prev.map((b) => (b.slug === book.slug ? { ...b, tier: book.tier } : b)))
      showToast(error.message)
    } else {
      showToast(tx('tierSaved', 'বইয়ের টায়ার বদলানো হয়েছে।'))
    }
  }

  // Batch 2 — save a book's edited price; a LOWER price notifies the
  // users who wishlisted the book (notify_price_drop RPC, migration 008).
  async function savePrice(book: AdminBook) {
    const raw = priceDrafts[book.slug]
    const next = raw === undefined ? book.priceBdt : Number(raw)
    if (!Number.isFinite(next) || next < 0 || next === book.priceBdt) return
    if (!isSupabaseConfigured()) {
      showToast(tx('demoNoSave', 'ডেমো মোড — পরিবর্তন শুধু এই স্ক্রিনেই থাকবে।'))
      return
    }
    const old = book.priceBdt
    const rounded = Math.round(next)
    const { error } = await supabase
      .from('books')
      .update({ price_bdt: rounded })
      .eq('slug', book.slug)
    if (error) {
      showToast(error.message)
      return
    }
    setBooks((prev) =>
      prev.map((b) => (b.slug === book.slug ? { ...b, priceBdt: rounded } : b)),
    )
    setPriceDrafts((prev) => {
      const rest = { ...prev }
      delete rest[book.slug]
      return rest
    })
    if (rounded < old) {
      const notified = await notifyPriceDrop(book.slug, old, rounded)
      showToast(
        notified > 0
          ? tx('priceDropToast', 'দাম কমার নোটিফিকেশন পাঠানো হয়েছে')
          : tx('priceUpdated', 'দাম আপডেট হয়েছে'),
      )
    } else {
      showToast(tx('priceUpdated', 'দাম আপডেট হয়েছে'))
    }
  }

  // ---------------------------------------------------------- Book Trash
  // Lazy purge + Trash list. Runs whenever the Trash section loads
  // (admin page mount): FIRST permanently delete books trashed more
  // than 30 days ago, THEN list what is left. The pg_cron job in
  // 018 does the same nightly; this is the safety net for when the
  // admin opens Trash between cron runs (or pg_cron is not enabled).
  // Returns the trashed slugs so the books table can hide them even
  // though fetchBooks() (catalog, shared with the storefront) has no
  // deleted_at filter.
  async function loadTrash(): Promise<Set<string>> {
    if (!isSupabaseConfigured()) return new Set()
    const cutoff = new Date(Date.now() - TRASH_RETENTION_DAYS * 86400000).toISOString()
    const purgeRes = await supabase.from('books').delete().lt('deleted_at', cutoff)
    if (purgeRes.error) {
      if (isMissingColumnError(purgeRes.error)) {
        showToast(tx('trashNotReady', 'ট্র্যাশ সুবিধা এখনো চালু হয়নি — ডাটাবেস আপডেট (018) চালানো হয়নি।'))
        return new Set()
      }
      showToast(purgeRes.error.message)
      // Fall through: the list below still runs, so trashed books are
      // at least hidden from the books table even if the purge failed.
    }
    const { data, error } = await supabase
      .from('books')
      .select('slug, title, author, tier, price_bdt, status, deleted_at')
      .not('deleted_at', 'is', null)
      .order('deleted_at', { ascending: false })
    if (error) {
      if (isMissingColumnError(error)) {
        showToast(tx('trashNotReady', 'ট্র্যাশ সুবিধা এখনো চালু হয়নি — ডাটাবেস আপডেট (018) চালানো হয়নি।'))
      } else {
        showToast(error.message)
      }
      return new Set()
    }
    const rows = ((data ?? []) as unknown[])
      .map(normalizeTrashedBook)
      .filter((b): b is TrashedBook => b !== null)
    setTrash(rows)
    setTrashLoaded(true)
    return new Set(rows.map((r) => r.slug))
  }

  // Step 2 of the books-table delete: soft delete (deleted_at = now),
  // remove from the list, and offer an undo toast ("ফিরিয়ে আনুন").
  async function softDeleteBook(book: AdminBook) {
    setConfirmDeleteSlug(null)
    const nowIso = new Date().toISOString()
    // fetchBooks() only returns approved books, so a book deleted from
    // this table is approved — restore puts it back in the table.
    const trashed: TrashedBook = { ...book, deleted_at: nowIso, status: 'approved' }
    if (!isSupabaseConfigured()) {
      setBooks((prev) => prev.filter((b) => b.slug !== book.slug))
      setTrash((prev) => [trashed, ...prev])
      showToastWithAction(
        tx('bookTrashed', `‘${book.title}’ ট্র্যাশে গেছে।`),
        tx('restore', 'ফিরিয়ে আনুন'),
        () => void restoreBook(trashed),
      )
      return
    }
    const { error } = await supabase
      .from('books')
      .update({ deleted_at: nowIso })
      .eq('slug', book.slug)
    if (error) {
      showToast(
        isMissingColumnError(error)
          ? tx('trashNotReady', 'ট্র্যাশ সুবিধা এখনো চালু হয়নি — ডাটাবেস আপডেট (018) চালানো হয়নি।')
          : error.message,
      )
      return
    }
    setBooks((prev) => prev.filter((b) => b.slug !== book.slug))
    setTrash((prev) => [trashed, ...prev])
    showToastWithAction(
      tx('bookTrashed', `‘${book.title}’ ট্র্যাশে গেছে।`),
      tx('restore', 'ফিরিয়ে আনুন'),
      () => void restoreBook(trashed),
    )
  }

  // Restore a trashed book (deleted_at = null). Only approved books go
  // back into the books table — a trashed pending author upload stays
  // out of it until an admin approves it.
  async function restoreBook(t: TrashedBook) {
    const backToTable = (prev: AdminBook[]): AdminBook[] =>
      prev.some((b) => b.slug === t.slug)
        ? prev
        : [...prev, { slug: t.slug, title: t.title, author: t.author, tier: t.tier, priceBdt: t.priceBdt }]
    if (!isSupabaseConfigured()) {
      setTrash((prev) => prev.filter((x) => x.slug !== t.slug))
      setBooks(backToTable)
      showToast(tx('bookRestored', `‘${t.title}’ ফিরিয়ে আনা হয়েছে।`))
      return
    }
    const { error } = await supabase
      .from('books')
      .update({ deleted_at: null })
      .eq('slug', t.slug)
    if (error) {
      showToast(
        isMissingColumnError(error)
          ? tx('trashNotReady', 'ট্র্যাশ সুবিধা এখনো চালু হয়নি — ডাটাবেস আপডেট (018) চালানো হয়নি।')
          : error.message,
      )
      return
    }
    setTrash((prev) => prev.filter((x) => x.slug !== t.slug))
    if (t.status === 'approved') setBooks(backToTable)
    showToast(tx('bookRestored', `‘${t.title}’ ফিরিয়ে আনা হয়েছে।`))
  }

  // Step 2 of the Trash permanent delete: hard DELETE. No undo —
  // the row's own two-step confirm says so before this runs.
  async function purgeBook(t: TrashedBook) {
    setConfirmPurgeSlug(null)
    if (!isSupabaseConfigured()) {
      setTrash((prev) => prev.filter((x) => x.slug !== t.slug))
      showToast(tx('bookPurged', `‘${t.title}’ চিরতরে মুছে ফেলা হয়েছে।`))
      return
    }
    const { error } = await supabase.from('books').delete().eq('slug', t.slug)
    if (error) {
      showToast(
        isMissingColumnError(error)
          ? tx('trashNotReady', 'ট্র্যাশ সুবিধা এখনো চালু হয়নি — ডাটাবেস আপডেট (018) চালানো হয়নি।')
          : error.message,
      )
      return
    }
    setTrash((prev) => prev.filter((x) => x.slug !== t.slug))
    showToast(tx('bookPurged', `‘${t.title}’ চিরতরে মুছে ফেলা হয়েছে।`))
  }

  // Auto features — rule-based, not AI (see src/lib/characterAuto.ts
  // and src/lib/bookAuto.ts). The admin always reviews the preview
  // before anything is saved.
  function autoParas(): string[] {
    return autoText.split(/\n+/).map((p) => p.trim()).filter(Boolean)
  }

  function runAutoCharacters() {
    const slug = autoBookSlug || books[0]?.slug || ''
    if (!slug) {
      showToast(tx('autoNoBook', 'প্রথমে একটি বই বেছে নিন।'))
      return
    }
    const paras = autoParas()
    const found =
      paras.length > 0
        ? extractCharactersFromText(paras, slug)
        : extractCharacters(slug)
    setAutoCandidates(found)
    setAutoSummary(null)
    setAutoQuiz(null)
    showToast(
      found.length > 0
        ? tx('autoFoundChars', `${found.length}টি চরিত্র পাওয়া গেছে — দেখে নিয়ে সেভ করুন।`)
        : tx('autoNoChars', 'এই লেখা থেকে কোনো চরিত্র পাওয়া যায়নি।'),
    )
  }

  function runAutoAll() {
    const slug = autoBookSlug || books[0]?.slug || ''
    if (!slug) {
      showToast(tx('autoNoBook', 'প্রথমে একটি বই বেছে নিন।'))
      return
    }
    setAutoBusy(true)
    try {
      const result = extractAllForBook(slug, autoText)
      setAutoCandidates(result.characters)
      setAutoSummary(result.summary)
      setAutoQuiz(result.quiz)
      const parts = [
        `${result.characters.length} চরিত্র`,
        result.summary ? 'সারাংশ' : null,
        result.quiz.length > 0 ? `${result.quiz.length}টি প্রশ্ন` : null,
      ]
        .filter(Boolean)
        .join(', ')
      showToast(
        parts
          ? tx('autoAllFound', `পাওয়া গেছে: ${parts} — দেখে নিয়ে সেভ করুন।`)
          : tx('autoAllNone', 'এই লেখা থেকে কিছু বানানো যায়নি।'),
      )
    } finally {
      setAutoBusy(false)
    }
  }

  async function saveAutoAll() {
    const slug = autoBookSlug || books[0]?.slug || ''
    if (!slug) return
    if (!isSupabaseConfigured()) {
      showToast(tx('demoNoSave', 'ডেমো মোড — পরিবর্তন শুধু এই স্ক্রিনেই থাকবে।'))
      return
    }
    setAutoSaving(true)
    const done: string[] = []
    const failed: string[] = []
    if (autoCandidates && autoCandidates.length > 0) {
      const res = await insertCharacters(slug, autoCandidates)
      if (res.ok) done.push(`${res.inserted} চরিত্র`)
      else failed.push(`চরিত্র (${res.error ?? 'ব্যর্থ'})`)
    }
    if (autoSummary) {
      const res = await saveSummary(slug, autoSummary.bn, autoSummary.en)
      if (!res.error && res.summary) done.push('সারাংশ')
      else failed.push('সারাংশ')
    }
    if (autoQuiz && autoQuiz.length > 0) {
      const res = await saveQuiz(slug, autoQuiz)
      if (!res.error && res.quiz) done.push(`${autoQuiz.length}টি প্রশ্ন`)
      else failed.push('কুইজ')
    }
    setAutoSaving(false)
    if (done.length > 0) {
      setAutoCandidates(null)
      setAutoSummary(null)
      setAutoQuiz(null)
      showToast(
        tx('autoSaved', `সেভ হয়েছে: ${done.join(', ')}`) +
          (failed.length > 0 ? ` — হয়নি: ${failed.join(', ')}` : ''),
      )
    } else {
      showToast(tx('autoSaveFail', 'কিছুই সেভ হয়নি — আবার চেষ্টা করুন।'))
    }
  }

  // Batch 2 — add a publisher (logo uploads to the `covers` bucket).
  // Audit B16: the old path `publishers/<file>` matched NO storage
  // insert policy, so every upload failed — and the error was swallowed
  // (`if (!upErr) logoUrl = path`), creating the publisher with no
  // logo and no message. The only covers insert policy is "authors
  // upload covers" (006_authors.sql): author-covers/<own uid>/...,
  // which admins satisfy via is_admin(). So publisher logos go under
  // that folder, and an upload failure now aborts with the real error
  // instead of silently dropping the logo.
  async function addPublisher(e: FormEvent) {
    e.preventDefault()
    if (!pubName.trim()) return
    if (!isSupabaseConfigured()) {
      showToast(tx('demoNoSave', 'ডেমো মোড — পরিবর্তন শুধু এই স্ক্রিনেই থাকবে।'))
      return
    }
    if (!user) return
    setAddingPub(true)
    let logoUrl: string | null = null
    if (pubLogoFile) {
      const path = `author-covers/${user.id}/publishers-${Date.now()}-${pubLogoFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
      const { error: upErr } = await supabase.storage.from('covers').upload(path, pubLogoFile)
      if (upErr) {
        setAddingPub(false)
        showToast(`লোগো আপলোড হয়নি: ${upErr.message}`)
        return
      }
      logoUrl = path
    }
    const { data, error } = await supabase
      .from('publishers')
      .insert({
        name: pubName.trim(),
        name_en: pubNameEn.trim() || null,
        description: pubDesc.trim() || null,
        logo_url: logoUrl,
      })
      .select('id, name, name_en, description, logo_url, created_at')
      .single()
    setAddingPub(false)
    if (error || !data) {
      showToast(error?.message ?? tx('pubAddFail', 'প্রকাশনী যোগ করা যায়নি।'))
      return
    }
    setPublishers((prev) => [...prev, data as Publisher])
    setPubName('')
    setPubNameEn('')
    setPubDesc('')
    setPubLogoFile(null)
    showToast(tx('pubAdded', 'প্রকাশনী যোগ হয়েছে'))
  }

  async function deletePublisher(pub: Publisher) {
    if (!isSupabaseConfigured()) {
      showToast(tx('demoNoSave', 'ডেমো মোড — পরিবর্তন শুধু এই স্ক্রিনেই থাকবে।'))
      return
    }
    const { error } = await supabase.from('publishers').delete().eq('id', pub.id)
    if (error) {
      showToast(error.message)
      return
    }
    setPublishers((prev) => prev.filter((p) => p.id !== pub.id))
    showToast(tx('pubDeleted', 'প্রকাশনী মুছে ফেলা হয়েছে'))
  }

  // Audit C5: role changes need a confirm — one tap used to demote
  // an admin (or promote a stranger) with no way back.
  async function toggleRole(u: AdminUser) {
    const next = u.role === 'admin' ? 'user' : 'admin'
    const name = u.display_name?.trim() || u.id.slice(0, 8)
    const ok =
      next === 'admin'
        ? window.confirm(`"${name}"-কে অ্যাডমিন করা হবে — নিশ্চিত?`)
        : window.confirm(
            `"${name}"-কে অ্যাডমিন থেকে ইউজার করা হবে — তিনি আর অ্যাডমিন প্যানেল খুলতে পারবেন না। নিশ্চিত?`,
          )
    if (!ok) return
    if (!isSupabaseConfigured()) {
      showToast(tx('demoNoSave', 'ডেমো মোড — পরিবর্তন শুধু এই স্ক্রিনেই থাকবে।'))
      return
    }
    const { error } = await supabase.from('profiles').update({ role: next }).eq('id', u.id)
    if (error) {
      showToast(error.message)
    } else {
      setUsers((prev) => prev.map((x) => (x.id === u.id ? { ...x, role: next } : x)))
      showToast(tx('roleSaved', 'ব্যবহারকারীর ভূমিকা বদলানো হয়েছে।'))
    }
  }

  async function addCategory(e: FormEvent) {
    e.preventDefault()
    if (!catSlug.trim() || !catNameBn.trim() || !catNameEn.trim()) {
      showToast(tx('catFields', 'সব ঘর পূরণ করুন।'))
      return
    }
    if (!isSupabaseConfigured()) {
      showToast(tx('demoNoSave', 'ডেমো মোড — ক্যাটাগরি যোগ করা যাবে না।'))
      return
    }
    setAddingCat(true)
    const { data, error } = await supabase
      .from('categories')
      .insert({ slug: catSlug.trim(), name_bn: catNameBn.trim(), name_en: catNameEn.trim() })
      .select('id, slug, name_bn, name_en')
      .single()
    setAddingCat(false)
    if (error || !data) {
      showToast(error?.message ?? tx('catAddFail', 'ক্যাটাগরি যোগ করা যায়নি।'))
      return
    }
    setCategories((prev) => [...prev, data as AdminCategory])
    setCatNameBn('')
    setCatNameEn('')
    setCatSlug('')
    showToast(tx('catAdded', 'ক্যাটাগরি যোগ হয়েছে।'))
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-16 text-center text-mut">
        {tx('loading', 'লোড হচ্ছে…')}
      </div>
    )
  }
  if (!user) return <Navigate to="/auth" replace />
  if (profile?.role !== 'admin') {
    return (
      <div className="mx-auto max-w-5xl px-4 py-16 text-center">
        <h1 className="font-serif text-2xl font-bold">{tx('notAdmin', 'আপনি অ্যাডমিন নন')}</h1>
        <p className="mt-2 text-sm text-mut">
          {tx('notAdminSub', 'এই পৃষ্ঠাটি শুধু অ্যাডমিনদের জন্য।')}
        </p>
        <Link to="/dashboard" className="btn btn-primary mt-6">
          {tx('backDashboard', 'ড্যাশবোর্ডে ফিরুন')}
        </Link>
      </div>
    )
  }

  const fmt = (n: number | null) => (n === null ? '—' : n.toLocaleString('bn-BD'))

  // Per-theme admin layout: editorial = serif headings, warm stat tiles
  // and tables; minimal = flat white, compact rows; library = dense
  // tables, compact tiles; ivory = default glass cards.
  const titleCls =
    theme === 'minimal' || theme === 'library'
      ? 'text-2xl font-bold sm:text-3xl'
      : 'font-serif text-2xl font-bold sm:text-3xl'
  const statCls =
    theme === 'editorial'
      ? 'rounded-2xl border border-[#e6d9ba] border-t-2 border-t-gold bg-[#fffaf0] p-4 text-center'
      : theme === 'minimal'
        ? 'rounded-2xl border border-line bg-white p-4 text-center'
        : theme === 'library'
          ? 'rounded-xl border border-line bg-white p-3 text-center'
          : 'card p-4 text-center'
  const tableWrapCls =
    theme === 'editorial'
      ? 'mt-3 overflow-x-auto rounded-xl border border-[#e6d9ba] bg-[#fffaf0]'
      : theme === 'minimal'
        ? 'mt-3 overflow-x-auto rounded-xl border border-line bg-white'
        : theme === 'library'
          ? 'mt-3 overflow-x-auto rounded-lg border border-line bg-white'
          : 'mt-3 overflow-x-auto rounded-xl border border-line bg-glass'
  const listCls =
    theme === 'editorial'
      ? 'mt-3 divide-y divide-[#e6d9ba] rounded-xl border border-[#e6d9ba] bg-[#fffaf0]'
      : theme === 'minimal'
        ? 'mt-3 divide-y divide-line rounded-xl border border-line bg-white'
        : theme === 'library'
          ? 'mt-3 divide-y divide-line rounded-lg border border-line bg-white'
          : 'mt-3 divide-y divide-line rounded-xl border border-line bg-glass'

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className={titleCls}>{tx('admin', 'অ্যাডমিন প্যানেল')}</h1>
      <p className="mt-1 text-sm text-mut">
        {tx('adminSub', 'বই, ব্যবহারকারী, প্ল্যান আর ক্যাটাগরি পরিচালনা করুন।')}
        {!isSupabaseConfigured() && ` ${tx('demoMode', 'ডেমো মোড — লাইভ তথ্য নেই।')}`}
      </p>

      {toast && (
        <div role="status" className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-ink px-4 py-3 text-sm text-bg">
          <span>{toast.text}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              type="button"
              className="shrink-0 rounded-full bg-bg px-3 py-1 text-xs font-bold text-ink"
              onClick={() => {
                const action = toast.onAction
                setToast(null)
                if (toastTimer.current) window.clearTimeout(toastTimer.current)
                action?.()
              }}
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
      )}

      {/* Analytics */}
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className={statCls}>
          <div className="text-2xl font-bold text-acc">{fmt(counts.users)}</div>
          <div className="text-xs text-mut">{tx('users', 'ব্যবহারকারী')}</div>
        </div>
        <div className={statCls}>
          <div className="text-2xl font-bold text-acc">{fmt(counts.books)}</div>
          <div className="text-xs text-mut">{tx('books', 'বই')}</div>
        </div>
        <div className={statCls}>
          <div className="text-2xl font-bold text-acc">{fmt(counts.purchases)}</div>
          <div className="text-xs text-mut">{tx('purchases', 'কেনাকাটা')}</div>
        </div>
        <div className={statCls}>
          <div className="text-2xl font-bold text-acc">
            {counts.revenue === null ? '—' : `৳${counts.revenue.toLocaleString('bn-BD')}`}
          </div>
          <div className="text-xs text-mut">{tx('revenue', 'মোট আয়')}</div>
        </div>
      </div>

      {/* Books */}
      <h2 className="mt-8 text-lg font-bold">{tx('books', 'বই')}</h2>

      {/* Admin direct upload — no author application, no approval step.
          "প্রকাশ করুন" inserts status 'approved' (live immediately);
          "ড্রাফট হিসেবে রাখুন" inserts status 'draft' (019) — visible
          only in the draft list below until published. */}
      <form ref={upFormRef} onSubmit={submitAdminUpload} className="card mt-3 space-y-3 p-4">
        <h3 className="text-base font-bold">
          {editSlug ? tx('editBookTitle', 'বই এডিট করুন') : tx('adminUploadBook', 'বই আপলোড করুন')}
        </h3>
        <input
          className="input"
          value={upTitle}
          onChange={(e) => setUpTitle(e.target.value)}
          placeholder={tx('bookTitlePh', 'বইয়ের শিরোনাম')}
        />
        <input
          className="input"
          value={upAuthorName}
          onChange={(e) => setUpAuthorName(e.target.value)}
          placeholder={tx('authorNameOptionalPh', 'লেখকের নাম (ঐচ্ছিক)')}
        />
        <p className="-mt-2 text-xs text-mut">
          {tx('authorNameOptionalNote', 'খালি রাখলে ‘অজানা লেখক’ দেখাবে।')}
        </p>
        <textarea
          className="input min-h-[90px] resize-y"
          value={upDescription}
          onChange={(e) => {
            setUpDescription(e.target.value)
            // Hand-typed text is the admin's own — it is no longer
            // "from the book", so the file-origin note goes away.
            setUpDescFromFile(false)
          }}
          placeholder={tx('descriptionPh', 'বই সম্পর্কে সংক্ষেপে লিখুন')}
        />
        <div className="-mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn-ghost rounded-full px-3 py-1 text-xs font-semibold"
            onClick={fillAutoDescription}
            disabled={upDescDetecting}
          >
            {tx('autoDescription', 'বিবরণ অটো লিখুন')}
          </button>
          <p className="text-xs text-mut">
            {upDescDetecting
              ? tx('autoDescDetecting', 'বইয়ের ভেতর থেকে বিবরণ খুঁজছি…')
              : upDescFromFile
                ? tx('autoDescFromFile', 'বইয়ের ভেতর থেকে নেওয়া হয়েছে — চাইলে এডিট করুন।')
                : tx(
                    'autoDescNote',
                    'খালি রাখলে বইয়ের ভেতর থেকে বিবরণ নেওয়া হবে — না পেলে শিরোনাম থেকে লেখা হবে।',
                  )}
          </p>
        </div>
        <div>
          <p className="mb-1 text-sm font-semibold">
            {tx('category', 'ক্যাটাগরি')}{' '}
            <span className="font-normal text-mut">
              ({tx('multiGenreHint', 'একাধিক বেছে নিতে পারেন')})
            </span>
          </p>
          <div className="flex flex-wrap gap-2">
            {categories.map((c) => {
              const name = lang === 'bn' ? c.name_bn : c.name_en
              const on = upCategorySlugs.includes(c.slug)
              return (
                <button
                  key={c.slug}
                  type="button"
                  aria-pressed={on}
                  className={`chip ${on ? 'chip-on' : ''}`}
                  onClick={() =>
                    setUpCategorySlugs((prev) =>
                      on ? prev.filter((s) => s !== c.slug) : [...prev, c.slug],
                    )
                  }
                >
                  {name}
                </button>
              )
            })}
          </div>
        </div>
        <select
          className="input select"
          value={upBookLang}
          onChange={(e) => setUpBookLang(e.target.value === 'en' ? 'en' : 'bn')}
          aria-label={tx('language', 'ভাষা')}
        >
          <option value="bn">{tx('bnLang', 'বাংলা')}</option>
          <option value="en">{tx('enLang', 'English')}</option>
        </select>
        <div className="grid grid-cols-2 gap-2">
          <select
            className="input select"
            value={upFormat}
            onChange={(e) => setUpFormat(e.target.value === 'EPUB' ? 'EPUB' : 'PDF')}
            aria-label={tx('format', 'ফরম্যাট')}
          >
            <option value="PDF">PDF</option>
            <option value="EPUB">EPUB</option>
          </select>
          <select
            className="input select"
            value={upTier}
            onChange={(e) => setUpTier(e.target.value === 'premium' ? 'premium' : 'free')}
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
            value={upPrice}
            disabled={upTier !== 'premium'}
            onChange={(e) => setUpPrice(e.target.value)}
            placeholder={tx('pricePh', 'দাম (৳)')}
          />
          <input
            className="input"
            type="number"
            min={1}
            value={upPages}
            onChange={(e) => setUpPages(e.target.value)}
            placeholder={tx('pagesPh', 'পৃষ্ঠা সংখ্যা')}
          />
        </div>
        <div>
          <label className="mb-1 block text-sm font-semibold" htmlFor="admin-book-file">
            {tx('bookFile', 'বইয়ের ফাইল (PDF / EPUB)')}
          </label>
          <input
            id="admin-book-file"
            key={`book-${upFormKey}`}
            className="input"
            type="file"
            accept=".pdf,.epub,application/pdf,application/epub+zip"
            onChange={(e) => handleUpBookFileChange(e.target.files?.[0] ?? null)}
          />
          {upBookFile && <p className="mt-1 text-xs text-mut">{upBookFile.name}</p>}
          {editSlug && (
            <p className="mt-1 text-xs text-mut">
              {tx('editFileNote', 'নতুন ফাইল না বাছলে আগের ফাইলটাই থাকবে।')}
            </p>
          )}
        </div>
        <div>
          <label className="mb-1 block text-sm font-semibold" htmlFor="admin-cover-file">
            {tx('coverImage', 'কভার ছবি')}
          </label>
          <input
            id="admin-cover-file"
            key={`cover-${upFormKey}`}
            className="input"
            type="file"
            accept="image/*"
            onChange={(e) => setUpCoverFile(e.target.files?.[0] ?? null)}
          />
          {upCoverFile && <p className="mt-1 text-xs text-mut">{upCoverFile.name}</p>}
          {editSlug && editCoverUrl && (
            <img
              src={editCoverUrl}
              alt={tx('currentCover', 'বর্তমান কভার')}
              className="mt-2 h-24 w-auto rounded-lg border border-line object-cover"
            />
          )}
          {editSlug && !editCoverUrl && (
            <p className="mt-1 text-xs text-mut">{tx('noCoverYet', 'এই বইয়ের এখনো কভার নেই।')}</p>
          )}
          {editSlug && (
            <p className="mt-1 text-xs text-mut">
              {tx('editCoverNote', 'নতুন কভার না বাছলে আগের কভারটাই থাকবে।')}
            </p>
          )}
          <p className="mt-1 text-xs text-mut">
            {tx('coverSizeNote', 'কভার ৩:৪ অনুপাতে ভালো দেখায় — ৬০০×৮০০ পিক্সেল।')}
          </p>
        </div>
        {/* Edit mode: the publish/draft choice does not apply — the
            book's status stays exactly as it is. */}
        {editSlug ? (
          <p className="text-xs text-mut">
            {tx('editStatusNote', 'বইয়ের অবস্থা (প্রকাশিত) অপরিবর্তিত থাকবে।')}
          </p>
        ) : (
          <>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="admin-publish"
                  checked={upPublishNow}
                  onChange={() => setUpPublishNow(true)}
                />
                {tx('publishNow', 'প্রকাশ করুন')}
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="admin-publish"
                  checked={!upPublishNow}
                  onChange={() => setUpPublishNow(false)}
                />
                {tx('keepDraft', 'ড্রাফট হিসেবে রাখুন')}
              </label>
            </div>
            <p className="text-xs text-mut">
              {upPublishNow
                ? tx(
                    'publishNowNote',
                    'আপলোডের সঙ্গে সঙ্গে লাইব্রেরিতে দেখা যাবে — আলাদা অনুমোদন লাগবে না।',
                  )
                : tx(
                    'draftNote',
                    'লাইব্রেরিতে দেখা যাবে না — শুধু Admin প্যানেলের ড্রাফট তালিকায় থাকবে, পরে এখান থেকে প্রকাশ করা যাবে।',
                  )}
            </p>
          </>
        )}
        <button type="submit" className="btn btn-primary w-full" disabled={upUploading}>
          {upUploading
            ? editSlug
              ? tx('savingChanges', 'সংরক্ষণ হচ্ছে…')
              : tx('uploading', 'আপলোড হচ্ছে…')
            : editSlug
              ? tx('saveChanges', 'পরিবর্তন সংরক্ষণ করুন')
              : tx('upload', 'বই আপলোড করুন')}
        </button>
        {editSlug && (
          <button type="button" className="btn btn-ghost w-full" onClick={cancelEdit} disabled={upUploading}>
            {tx('cancelEdit', 'বাতিল করুন')}
          </button>
        )}
        {/* Persistent inline result — stays under the button until the
            next submit, so a failed upload's reason is visible exactly
            where the admin is looking (the top toast vanishes in 4 s). */}
        {upError && (
          <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm font-medium text-red-600">
            {upError}
          </p>
        )}
        {upSuccess && (
          <p role="status" className="rounded-lg border border-green-600/40 bg-green-600/10 px-3 py-2 text-sm font-medium text-green-700">
            {upSuccess}
          </p>
        )}
      </form>

      <div className={tableWrapCls}>
        <table className="w-full min-w-[520px] text-left text-sm">
          <thead>
            <tr className="border-b border-line text-mut">
              <th className="px-4 py-3 font-medium">{tx('title', 'শিরোনাম')}</th>
              <th className="px-4 py-3 font-medium">{tx('author', 'লেখক')}</th>
              <th className="px-4 py-3 font-medium">{tx('tier', 'টায়ার')}</th>
              <th className="px-4 py-3 font-medium">{tx('status', 'অবস্থা')}</th>
              <th className="px-4 py-3 font-medium">{tx('price', 'দাম')}</th>
              <th className="px-4 py-3 font-medium">{tx('action', 'পরিবর্তন')}</th>
            </tr>
          </thead>
          <tbody>
            {books.map((b) => (
              <tr key={b.slug} className="border-b border-line last:border-0">
                <td className="px-4 py-3 font-medium">{b.title}</td>
                <td className="px-4 py-3 text-mut">{b.author}</td>
                <td className="px-4 py-3">
                  <span className={`chip ${b.tier === 'premium' ? 'bg-gold/15 text-gold' : ''}`}>
                    {b.tier === 'premium' ? tx('premium', 'প্রিমিয়াম') : tx('free', 'ফ্রি')}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <span className="chip bg-acc/10 text-acc">{tx('published', 'প্রকাশিত')}</span>
                </td>
                <td className="px-4 py-3">
                  <span className="flex items-center gap-1">
                    <span className="text-mut">৳</span>
                    <input
                      type="number"
                      min={0}
                      value={priceDrafts[b.slug] ?? String(b.priceBdt)}
                      onChange={(e) =>
                        setPriceDrafts((prev) => ({ ...prev, [b.slug]: e.target.value }))
                      }
                      className="input w-20 !px-2 !py-1 text-sm"
                      aria-label={tx('price', 'দাম')}
                    />
                    <button
                      type="button"
                      className="btn btn-ghost !px-2 !py-1 text-xs"
                      onClick={() => void savePrice(b)}
                    >
                      {tx('shelfSave', 'সেভ করো')}
                    </button>
                  </span>
                </td>
                <td className="px-4 py-3">
                  {confirmDeleteSlug === b.slug ? (
                    <span className="flex flex-col gap-2">
                      <span className="text-xs font-medium">
                        {tx('deleteConfirm', 'নিশ্চিত করুন — ট্র্যাশে যাবে?')}
                      </span>
                      <span className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="btn btn-ghost !px-3 !py-1 text-xs text-red-600"
                          onClick={() => void softDeleteBook(b)}
                        >
                          {tx('moveToTrash', 'ট্র্যাশে পাঠান')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost !px-3 !py-1 text-xs"
                          onClick={() => setConfirmDeleteSlug(null)}
                        >
                          {tx('cancel', 'বাতিল')}
                        </button>
                      </span>
                    </span>
                  ) : (
                    <span className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className="btn btn-ghost"
                        onClick={() => void startEdit(b)}
                      >
                        {tx('editBook', 'এডিট করুন')}
                      </button>
                      <button type="button" className="btn btn-ghost" onClick={() => void toggleTier(b)}>
                        {b.tier === 'premium' ? tx('makeFree', 'ফ্রি করুন') : tx('makePremium', 'প্রিমিয়াম করুন')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        disabled={unpublishingSlug === b.slug}
                        onClick={() => void unpublishBookRow(b)}
                      >
                        {unpublishingSlug === b.slug
                          ? tx('unpublishing', 'আনপাবলিশ হচ্ছে…')
                          : tx('unpublish', 'আনপাবলিশ করুন')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost text-red-600"
                        onClick={() => setConfirmDeleteSlug(b.slug)}
                      >
                        {tx('deleteBook', 'মুছুন')}
                      </button>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Drafts — admin-uploaded books kept unpublished (019).
          Drafts are invisible on the storefront (catalog filters
          status = 'approved') and never enter the approval queue. */}
      <h2 className="mt-8 text-lg font-bold">{tx('draftBooks', 'ড্রাফট বই')}</h2>
      <p className="mt-1 text-sm text-mut">
        {tx(
          'draftBooksSub',
          'ড্রাফট বই লাইব্রেরিতে দেখা যায় না — শুধু এখানে থাকে। প্রকাশ করলে সঙ্গে সঙ্গে লাইব্রেরিতে দেখা যাবে।',
        )}
      </p>
      {drafts.length === 0 ? (
        <p className="mt-3 text-sm text-mut">{tx('noDrafts', 'কোনো ড্রাফট বই নেই।')}</p>
      ) : (
        <div className={tableWrapCls}>
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-mut">
                <th className="px-4 py-3 font-medium">{tx('title', 'শিরোনাম')}</th>
                <th className="px-4 py-3 font-medium">{tx('author', 'লেখক')}</th>
                <th className="px-4 py-3 font-medium">{tx('tier', 'টায়ার')}</th>
                <th className="px-4 py-3 font-medium">{tx('action', 'পরিবর্তন')}</th>
              </tr>
            </thead>
            <tbody>
              {drafts.map((d) => (
                <tr key={d.slug} className="border-b border-line last:border-0">
                  <td className="px-4 py-3 font-medium">
                    {d.title}{' '}
                    <span className="chip bg-gold/15 text-gold">{tx('draft', 'ড্রাফট')}</span>
                  </td>
                  <td className="px-4 py-3 text-mut">{d.author}</td>
                  <td className="px-4 py-3">
                    <span className={`chip ${d.tier === 'premium' ? 'bg-gold/15 text-gold' : ''}`}>
                      {d.tier === 'premium' ? tx('premium', 'প্রিমিয়াম') : tx('free', 'ফ্রি')}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      className="btn btn-ghost"
                      disabled={publishingSlug === d.slug}
                      onClick={() => void publishDraft(d)}
                    >
                      {publishingSlug === d.slug
                        ? tx('publishing', 'প্রকাশ হচ্ছে…')
                        : tx('publish', 'প্রকাশ করুন')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Trash — soft-deleted books, auto-purged after 30 days. */}
      <h2 className="mt-8 text-lg font-bold">{tx('trash', 'ট্র্যাশ')}</h2>
      <p className="mt-1 text-sm text-mut">
        {tx(
          'trashSub',
          'মুছে ফেলা বই ৩০ দিন ট্র্যাশে থাকে, তারপর চিরতরে মুছে যায়। ফিরিয়ে আনলে আবার লাইব্রেরিতে দেখা যাবে।',
        )}
      </p>
      {trash.length === 0 ? (
        <p className="mt-3 text-sm text-mut">
          {isSupabaseConfigured() && !trashLoaded
            ? tx('loading', 'লোড হচ্ছে…')
            : tx('trashEmpty', 'ট্র্যাশ খালি — মুছে ফেলা বই এখানে আসবে।')}
        </p>
      ) : (
        <div className={tableWrapCls}>
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-mut">
                <th className="px-4 py-3 font-medium">{tx('title', 'শিরোনাম')}</th>
                <th className="px-4 py-3 font-medium">{tx('trashDeletedOn', 'মোছার তারিখ')}</th>
                <th className="px-4 py-3 font-medium">{tx('trashDaysLeft', 'বাকি দিন')}</th>
                <th className="px-4 py-3 font-medium">{tx('action', 'পরিবর্তন')}</th>
              </tr>
            </thead>
            <tbody>
              {trash.map((t) => (
                <tr key={t.slug} className="border-b border-line last:border-0">
                  <td className="px-4 py-3 font-medium">
                    {t.title}
                    <div className="text-xs font-normal text-mut">{t.author}</div>
                  </td>
                  <td className="px-4 py-3 text-mut">
                    {new Date(t.deleted_at).toLocaleDateString('bn-BD', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </td>
                  <td className="px-4 py-3">
                    {tx(
                      'trashDaysLeftText',
                      `আর ${trashDaysLeft(t.deleted_at).toLocaleString('bn-BD')} দিন বাকি`,
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {confirmPurgeSlug === t.slug ? (
                      <span className="flex flex-col gap-2">
                        <span className="text-xs font-medium">
                          {tx(
                            'purgeConfirm',
                            `‘${t.title}’ চিরতরে মুছে যাবে — আর ফেরানো যাবে না। নিশ্চিত?`,
                          )}
                        </span>
                        <span className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className="btn btn-ghost !px-3 !py-1 text-xs text-red-600"
                            onClick={() => void purgeBook(t)}
                          >
                            {tx('purgeForever', 'চিরতরে মুছুন')}
                          </button>
                          <button
                            type="button"
                            className="btn btn-ghost !px-3 !py-1 text-xs"
                            onClick={() => setConfirmPurgeSlug(null)}
                          >
                            {tx('cancel', 'বাতিল')}
                          </button>
                        </span>
                      </span>
                    ) : (
                      <span className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          className="btn btn-ghost"
                          onClick={() => void restoreBook(t)}
                        >
                          {tx('restore', 'ফিরিয়ে আনুন')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost text-red-600"
                          onClick={() => setConfirmPurgeSlug(t.slug)}
                        >
                          {tx('purgeForever', 'চিরতরে মুছুন')}
                        </button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Auto features — characters, summary and quiz from the book text.
          Rule-based only, never AI; the admin reviews before saving. */}
      <h2 className="mt-8 text-lg font-bold">{tx('autoTitle', 'অটো বানাও')}</h2>
      <p className="mt-1 text-sm text-mut">
        {tx(
          'autoSub',
          'বই বেছে নিন — লেখা থেকে চরিত্র, সারাংশ আর কুইজ নিজে থেকে বানানো হবে। সেভ করার আগে দেখে নিন, ভুল থাকলে মুছে ফেলুন।',
        )}
      </p>
      <div className="card mt-3 space-y-3 p-4">
        <div className="flex flex-wrap gap-2">
          <select
            className="input flex-1"
            value={autoBookSlug || books[0]?.slug || ''}
            onChange={(e) => setAutoBookSlug(e.target.value)}
            aria-label={tx('book', 'বই')}
          >
            {books.map((b) => (
              <option key={b.slug} value={b.slug}>
                {b.title}
              </option>
            ))}
          </select>
        </div>
        <textarea
          className="input w-full"
          rows={3}
          value={autoText}
          onChange={(e) => setAutoText(e.target.value)}
          placeholder={tx(
            'autoTextPh',
            'নতুন গল্পের নমুনা লেখা এখানে বসান (খালি রাখলে বইয়ের সংরক্ষিত নমুনা লেখা ব্যবহার হবে)',
          )}
        />
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" onClick={runAutoCharacters} disabled={autoBusy}>
            {tx('autoCharsBtn', 'অটো চরিত্র বানাও')}
          </button>
          <button type="button" className="btn btn-gold" onClick={runAutoAll} disabled={autoBusy}>
            {autoBusy ? tx('autoWorking', 'বানানো হচ্ছে…') : tx('autoAllBtn', 'অটো সব বানাও')}
          </button>
        </div>

        {autoCandidates !== null && (
          <div>
            <h3 className="text-sm font-bold">
              {tx('autoCharsPreview', 'চরিত্র')} ({autoCandidates.length})
            </h3>
            {autoCandidates.length === 0 ? (
              <p className="mt-1 text-sm text-mut">{tx('autoNoChars', 'এই লেখা থেকে কোনো চরিত্র পাওয়া যায়নি।')}</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {autoCandidates.map((c, i) => (
                  <li key={`${c.name}-${i}`} className="flex items-start justify-between gap-2 rounded-lg border border-line px-3 py-2 text-sm">
                    <span>
                      <span className="font-medium">{c.name}</span>
                      <span className="ml-2 text-xs text-mut">
                        {c.role === 'প্রধান' ? tx('mainRole', 'প্রধান') : tx('supportRole', 'সহায়ক')}
                      </span>
                      {c.description && <span className="mt-1 block text-mut">{c.description}</span>}
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost !px-2 !py-1 text-xs"
                      onClick={() =>
                        setAutoCandidates((prev) => (prev ?? []).filter((_, j) => j !== i))
                      }
                      aria-label={tx('remove', 'মুছে ফেলো')}
                    >
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {autoSummary && (
          <div>
            <h3 className="text-sm font-bold">{tx('autoSummaryPreview', 'সারাংশ')}</h3>
            <p className="mt-1 text-sm text-mut">{autoSummary.bn}</p>
          </div>
        )}

        {autoQuiz !== null && autoQuiz.length > 0 && (
          <div>
            <h3 className="text-sm font-bold">
              {tx('autoQuizPreview', 'কুইজ')} ({autoQuiz.length})
            </h3>
            <ul className="mt-2 space-y-2 text-sm">
              {autoQuiz.map((q, i) => (
                <li key={i} className="rounded-lg border border-line px-3 py-2">
                  <span className="font-medium">{q.q.bn}</span>
                  <span className="mt-1 block text-mut">
                    {q.options.map((o, oi) => `${oi === q.answer ? '✓' : '·'} ${o.bn}`).join('  ')}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {(autoCandidates !== null || autoSummary || (autoQuiz !== null && autoQuiz.length > 0)) && (
          <button type="button" className="btn btn-primary w-full" onClick={() => void saveAutoAll()} disabled={autoSaving}>
            {autoSaving ? tx('saving', 'সেভ হচ্ছে…') : tx('autoSaveBtn', 'দেখে নিয়ে সেভ করো')}
          </button>
        )}
      </div>

      {/* Batch 2 — Publishers */}
      <h2 className="mt-8 text-lg font-bold">{tx('adminPublishers', 'প্রকাশনী')}</h2>
      {publishers.length === 0 ? (
        <p className="mt-3 text-sm text-mut">
          {tx('noPublishers', 'এখনো কোনো প্রকাশনী নেই।')}
        </p>
      ) : (
        <div className={tableWrapCls}>
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-mut">
                <th className="px-4 py-3 font-medium">{tx('pubName', 'প্রকাশনীর নাম')}</th>
                <th className="px-4 py-3 font-medium">{tx('pubDesc', 'বিবরণ')}</th>
                <th className="px-4 py-3 font-medium">{tx('action', 'পরিবর্তন')}</th>
              </tr>
            </thead>
            <tbody>
              {publishers.map((p) => (
                <tr key={p.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3 font-medium">
                    {p.name}
                    {p.name_en && (
                      <div className="text-xs font-normal text-mut">{p.name_en}</div>
                    )}
                  </td>
                  <td className="max-w-[220px] truncate px-4 py-3 text-mut">
                    {p.description ?? '—'}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => void deletePublisher(p)}
                    >
                      {tx('pubDelete', 'মুছে ফেলো')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <form onSubmit={addPublisher} className="card mt-3 space-y-2 p-4">
        <div className="grid grid-cols-2 gap-2">
          <input
            className="input w-full"
            value={pubName}
            onChange={(e) => setPubName(e.target.value)}
            placeholder={tx('pubName', 'প্রকাশনীর নাম')}
          />
          <input
            className="input w-full"
            value={pubNameEn}
            onChange={(e) => setPubNameEn(e.target.value)}
            placeholder={tx('pubNameEn', 'নাম (ইংরেজি)')}
          />
        </div>
        <input
          className="input w-full"
          value={pubDesc}
          onChange={(e) => setPubDesc(e.target.value)}
          placeholder={tx('pubDesc', 'বিবরণ')}
        />
        <label className="block text-xs font-semibold text-mut">
          {tx('pubLogo', 'লোগো (ছবি)')}
          <input
            type="file"
            accept="image/*"
            className="mt-1 block w-full text-sm"
            onChange={(e) => setPubLogoFile(e.target.files?.[0] ?? null)}
          />
        </label>
        <button type="submit" className="btn btn-primary w-full" disabled={addingPub}>
          {addingPub ? tx('adding', 'যোগ হচ্ছে…') : tx('pubAdd', 'প্রকাশনী যোগ করো')}
        </button>
      </form>

      {/* Users */}
      <h2 className="mt-8 text-lg font-bold">{tx('users', 'ব্যবহারকারী')}</h2>
      {users.length === 0 ? (
        <p className="mt-3 text-sm text-mut">
          {tx('noUsers', 'ব্যবহারকারীর তালিকা পাওয়া যায়নি।')}
        </p>
      ) : (
        <div className={tableWrapCls}>
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-mut">
                <th className="px-4 py-3 font-medium">{tx('name', 'নাম')}</th>
                <th className="px-4 py-3 font-medium">{tx('role', 'ভূমিকা')}</th>
                <th className="px-4 py-3 font-medium">{tx('joined', 'যোগদান')}</th>
                <th className="px-4 py-3 font-medium">{tx('action', 'পরিবর্তন')}</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3 font-medium">
                    {u.display_name ?? tx('noName', 'নাম নেই')}
                    <div className="font-mono text-xs text-mut">{u.id.slice(0, 8)}…</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`chip ${u.role === 'admin' ? 'bg-gold/15 text-gold' : ''}`}>
                      {u.role}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-mut">
                    {new Date(u.created_at).toLocaleDateString('bn-BD', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </td>
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => void toggleRole(u)}
                      disabled={u.id === user.id}
                      title={u.id === user.id ? tx('cantChangeSelf', 'নিজের ভূমিকা বদলানো যাবে না') : undefined}
                    >
                      {u.role === 'admin' ? tx('makeUser', 'ইউজার করুন') : tx('makeAdmin', 'অ্যাডমিন করুন')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Feature 5 — Author applications */}
      <h2 className="mt-8 text-lg font-bold">{tx('adminAuthors', 'লেখকের আবেদন')}</h2>
      {authorApps.length === 0 ? (
        <p className="mt-3 text-sm text-mut">
          {tx('noApplications', 'কোনো লেখকের আবেদন নেই।')}
        </p>
      ) : (
        <div className={tableWrapCls}>
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-mut">
                <th className="px-4 py-3 font-medium">{tx('penName', 'ছদ্মনাম')}</th>
                <th className="px-4 py-3 font-medium">{tx('sampleWork', 'নমুনা লেখা')}</th>
                <th className="px-4 py-3 font-medium">{tx('status', 'অবস্থা')}</th>
                <th className="px-4 py-3 font-medium">{tx('action', 'পরিবর্তন')}</th>
              </tr>
            </thead>
            <tbody>
              {authorApps.map((a) => (
                <tr key={a.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3 font-medium">
                    {a.pen_name}
                    {a.bio && <div className="max-w-[260px] truncate text-xs font-normal text-mut">{a.bio}</div>}
                  </td>
                  <td className="max-w-[220px] truncate px-4 py-3 text-mut">{a.sample_work ?? '—'}</td>
                  <td className="px-4 py-3">
                    <span className={`chip ${a.status === 'approved' ? 'bg-acc/10 text-acc' : a.status === 'rejected' ? 'bg-gold/15 text-gold' : ''}`}>
                      {a.status === 'approved'
                        ? tx('approved', 'অনুমোদিত')
                        : a.status === 'rejected'
                          ? tx('rejected', 'বাতিল')
                          : tx('pending', 'অপেক্ষমাণ')}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {a.status === 'pending' && (
                      <span className="flex gap-2">
                        <button type="button" className="btn btn-primary" onClick={() => void reviewAuthor(a, true)}>
                          {tx('approve', 'অনুমোদন')}
                        </button>
                        <button type="button" className="btn btn-ghost" onClick={() => void reviewAuthor(a, false)}>
                          {tx('reject', 'বাতিল')}
                        </button>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Feature 5 — Pending author books */}
      <h2 className="mt-8 text-lg font-bold">{tx('adminPendingBooks', 'অনুমোদনের অপেক্ষায় থাকা বই')}</h2>
      {pendingBooks.length === 0 ? (
        <p className="mt-3 text-sm text-mut">
          {tx('noPendingBooks', 'অপেক্ষমাণ কোনো বই নেই।')}
        </p>
      ) : (
        <div className={tableWrapCls}>
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-mut">
                <th className="px-4 py-3 font-medium">{tx('title', 'শিরোনাম')}</th>
                <th className="px-4 py-3 font-medium">{tx('author', 'লেখক')}</th>
                <th className="px-4 py-3 font-medium">{tx('price', 'দাম')}</th>
                <th className="px-4 py-3 font-medium">{tx('action', 'পরিবর্তন')}</th>
              </tr>
            </thead>
            <tbody>
              {pendingBooks.map((b) => (
                <tr key={b.slug} className="border-b border-line last:border-0">
                  <td className="px-4 py-3 font-medium">{b.title}</td>
                  <td className="px-4 py-3 text-mut">{b.author}</td>
                  <td className="px-4 py-3">{b.price_bdt > 0 ? `৳${b.price_bdt.toLocaleString('bn-BD')}` : '—'}</td>
                  <td className="px-4 py-3">
                    <span className="flex gap-2">
                      <button type="button" className="btn btn-primary" onClick={() => void reviewPendingBook(b, true)}>
                        {tx('approve', 'অনুমোদন')}
                      </button>
                      <button type="button" className="btn btn-ghost" onClick={() => void reviewPendingBook(b, false)}>
                        {tx('reject', 'বাতিল')}
                      </button>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Feature 5 — Payout requests (manual) */}
      <h2 className="mt-8 text-lg font-bold">{tx('adminPayouts', 'পেআউট অনুরোধ')}</h2>
      {payouts.length === 0 ? (
        <p className="mt-3 text-sm text-mut">
          {tx('noPayoutRequests', 'কোনো পেআউট অনুরোধ নেই।')}
        </p>
      ) : (
        <div className={tableWrapCls}>
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-mut">
                <th className="px-4 py-3 font-medium">{tx('author', 'লেখক')}</th>
                <th className="px-4 py-3 font-medium">{tx('amount', 'টাকা')}</th>
                <th className="px-4 py-3 font-medium">{tx('method', 'মাধ্যম')}</th>
                <th className="px-4 py-3 font-medium">{tx('account', 'অ্যাকাউন্ট')}</th>
                <th className="px-4 py-3 font-medium">{tx('status', 'অবস্থা')}</th>
                <th className="px-4 py-3 font-medium">{tx('action', 'পরিবর্তন')}</th>
              </tr>
            </thead>
            <tbody>
              {payouts.map((p) => (
                <tr key={p.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3 font-medium">{p.pen_name ?? p.author_id.slice(0, 8)}</td>
                  <td className="px-4 py-3 font-semibold">৳{p.amount.toLocaleString('bn-BD')}</td>
                  <td className="px-4 py-3 text-mut">
                    {p.method === 'bank' ? tx('payoutBank', 'ব্যাংক') : tx('payoutBkash', 'বিকাশ')}
                  </td>
                  <td className="max-w-[200px] truncate px-4 py-3 text-mut">{p.account_details}</td>
                  <td className="px-4 py-3">
                    <span className={`chip ${p.status === 'paid' ? 'bg-acc/10 text-acc' : ''}`}>
                      {p.status === 'paid' ? tx('paid', 'পেইড') : tx('requested', 'অনুরোধ করা হয়েছে')}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {p.status === 'requested' && (
                      <button type="button" className="btn btn-gold" onClick={() => void payOut(p)}>
                        {tx('markPaid', 'পেইড করুন')}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-8 grid gap-8 md:grid-cols-2">
        {/* Plans */}
        <div>
          <h2 className="text-lg font-bold">{tx('plans', 'প্ল্যান')}</h2>
          <ul className={listCls}>
            {plans.map((p) => (
              <li key={p.slug} className="flex items-center justify-between px-4 py-3 text-sm">
                <span className="font-medium">{p.name}</span>
                <span className="font-semibold text-acc">৳{p.price.toLocaleString('bn-BD')}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Categories */}
        <div>
          <h2 className="text-lg font-bold">{tx('categories', 'ক্যাটাগরি')}</h2>
          <ul className={listCls}>
            {categories.map((c) => (
              <li key={c.id} className="flex items-center justify-between px-4 py-3 text-sm">
                <span className="font-medium">{c.name_bn}</span>
                <span className="text-mut">{c.name_en}</span>
              </li>
            ))}
          </ul>
          <form onSubmit={addCategory} className="card mt-3 space-y-2 p-4">
            <div className="grid grid-cols-2 gap-2">
              <input
                className="input w-full"
                value={catNameBn}
                onChange={(e) => setCatNameBn(e.target.value)}
                placeholder={tx('catNameBn', 'নাম (বাংলা)')}
              />
              <input
                className="input w-full"
                value={catNameEn}
                onChange={(e) => setCatNameEn(e.target.value)}
                placeholder={tx('catNameEn', 'Name (English)')}
              />
            </div>
            <input
              className="input w-full"
              value={catSlug}
              onChange={(e) => setCatSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))}
              placeholder={tx('catSlug', 'slug — যেমন: uponyas')}
            />
            <button type="submit" className="btn btn-primary w-full" disabled={addingCat}>
              {addingCat ? tx('adding', 'যোগ হচ্ছে…') : tx('addCategory', 'ক্যাটাগরি যোগ করুন')}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
