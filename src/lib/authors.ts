// src/lib/authors.ts — Feature 5: Authors (লেখকদের জন্য)
//
// Data layer for the author flow: apply → admin approves → upload books →
// manual payouts. All user-visible strings live in i18n (see
// .integration/feature-5-patch.md); this file holds no UI copy.
//
// Security notes (do not weaken):
// - `books.file_path` is NEVER selected here. Author uploads write the
//   path on insert only; file downloads still go through the server-side
//   `book-file-url` Edge Function, exactly like every other book.
// - No `createSignedUrl` anywhere in this file.
// - Uploads go to the `book-files` bucket under <user_id>/... and covers
//   under author-covers/<user_id>/... — the storage policies in
//   supabase/migrations/006_authors.sql only allow an author/admin to
//   write inside their own folder.

import { supabase, isSupabaseConfigured } from './supabase'

/**
 * Commission split for author earnings.
 * CHANGE THIS ONE NUMBER to change the split for every author:
 * 0.70 = the author keeps 70% of each sale, the platform keeps 30%.
 */
export const AUTHOR_COMMISSION = 0.7

export type AuthorStatus = 'pending' | 'approved' | 'rejected'
export type PayoutMethod = 'bkash' | 'bank'
export type PayoutStatus = 'requested' | 'paid'
export type BookStatus = 'pending' | 'approved' | 'rejected' | 'draft'

export interface AuthorApplication {
  id: string
  user_id: string
  pen_name: string
  bio: string | null
  sample_work: string | null
  status: AuthorStatus
  created_at: string
}

export interface AuthorBook {
  slug: string
  title: string
  author: string
  tier: string
  status: BookStatus
  price_bdt: number
  created_at: string
}

export interface PayoutRequest {
  id: string
  author_id: string
  amount: number
  method: PayoutMethod
  account_details: string
  status: PayoutStatus
  created_at: string
  pen_name?: string
}

export interface AuthorCategory {
  slug: string
  name_bn: string
  name_en: string
}

export interface AuthorSales {
  /** True — purchases.book_id (migration 007) links book sales to authors. */
  wired: boolean
  salesCount: number
  grossBdt: number
  earningsBdt: number
}

/** Author's share of a gross sale amount, in BDT. */
export function authorEarnings(grossBdt: number): number {
  return Math.round(Math.max(0, grossBdt) * AUTHOR_COMMISSION)
}

// ------------------------------------------------------------------ apply

export async function fetchMyAuthorApplication(
  userId: string,
): Promise<AuthorApplication | null> {
  if (!userId || !isSupabaseConfigured()) return null
  const { data, error } = await supabase
    .from('authors')
    .select('id, user_id, pen_name, bio, sample_work, status, created_at')
    .eq('user_id', userId)
    .maybeSingle()
  if (error || !data) return null
  return data as AuthorApplication
}

export async function submitAuthorApplication(input: {
  userId: string
  penName: string
  bio: string
  sampleWork: string
}): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: 'demo' }
  // Upsert on the unique user_id: a first application inserts, a rejected
  // (or pending) one is re-submitted as 'pending'. The RLS policy in
  // 006_authors.sql forbids turning an approved application back, so an
  // approved author cannot overwrite their own approval this way.
  const { error } = await supabase
    .from('authors')
    .upsert(
      {
        user_id: input.userId,
        pen_name: input.penName.trim(),
        bio: input.bio.trim() || null,
        sample_work: input.sampleWork.trim() || null,
        status: 'pending',
      },
      { onConflict: 'user_id' },
    )
    .select('id')
    .single()
  if (error) return { ok: false, error: error.message }
  return { ok: true }
}

// ------------------------------------------------------------------ admin

export async function fetchAllAuthorApplications(): Promise<AuthorApplication[]> {
  if (!isSupabaseConfigured()) return []
  const { data, error } = await supabase
    .from('authors')
    .select('id, user_id, pen_name, bio, sample_work, status, created_at')
    .order('created_at', { ascending: false })
  if (error || !data) return []
  return data as AuthorApplication[]
}

/**
 * Approve or reject an application. Approving ALSO sets
 * profiles.role = 'author' so the user can upload books; rejecting leaves
 * their role untouched (they may re-apply).
 *
 * ORDERING (audit A3): the profiles role change runs FIRST and the
 * authors status is only marked 'approved' after it succeeds. The old
 * order (status first, role second) left a half-approved state — the
 * application showed approved while the user never became an author —
 * whenever the role update failed (e.g. no admin-update policy on
 * profiles, audit A2). If the role update fails, this returns an error
 * and the application stays 'pending', so the admin can retry after
 * the policy is fixed. If the status update then fails (rare), the
 * role is rolled back to what it was before, best-effort, and an
 * error is returned — never a silent half-approval.
 */
export async function reviewAuthorApplication(
  app: AuthorApplication,
  approve: boolean,
): Promise<{ ok: boolean; error?: string }> {
  if (!approve) {
    const { error } = await supabase
      .from('authors')
      .update({ status: 'rejected' })
      .eq('id', app.id)
    if (error) return { ok: false, error: error.message }
    return { ok: true }
  }

  // 1. Remember the current role so a later failure can roll it back.
  const { data: profileRow } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', app.user_id)
    .maybeSingle()
  const previousRole = (profileRow as { role?: string } | null)?.role ?? 'user'

  // 2. Role FIRST — do not touch the application until this succeeds.
  const { error: roleError } = await supabase
    .from('profiles')
    .update({ role: 'author' })
    .eq('id', app.user_id)
  if (roleError) return { ok: false, error: roleError.message }

  // 3. Only now mark the application approved.
  const { error: statusError } = await supabase
    .from('authors')
    .update({ status: 'approved' })
    .eq('id', app.id)
  if (statusError) {
    // Roll the role back so nothing is left half-approved.
    await supabase
      .from('profiles')
      .update({ role: previousRole })
      .eq('id', app.user_id)
    return { ok: false, error: statusError.message }
  }
  return { ok: true }
}

export async function fetchPendingBooks(): Promise<AuthorBook[]> {
  if (!isSupabaseConfigured()) return []
  const { data, error } = await supabase
    .from('books')
    .select('slug, title, author, tier, status, price_bdt, created_at')
    .eq('status', 'pending')
    // Trash (soft delete): a trashed pending book leaves the approval
    // queue — it must not be approvable any more.
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
  if (error || !data) return []
  return data as AuthorBook[]
}

/**
 * Admin draft books (019_admin_upload_draft.sql): books the admin
 * uploaded with "ড্রাফট হিসেবে রাখুন". They are invisible on the
 * storefront (catalog filters status = 'approved') and never enter the
 * approval queue (that filters status = 'pending'). Publishing a draft
 * is reviewBook(slug, true) — it just flips status to 'approved'.
 */
export async function fetchDraftBooks(): Promise<AuthorBook[]> {
  if (!isSupabaseConfigured()) return []
  const { data, error } = await supabase
    .from('books')
    .select('slug, title, author, tier, status, price_bdt, created_at')
    .eq('status', 'draft')
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
  if (error || !data) return []
  return data as AuthorBook[]
}

export async function reviewBook(
  slug: string,
  approve: boolean,
): Promise<{ ok: boolean; error?: string }> {
  const status: BookStatus = approve ? 'approved' : 'rejected'
  const { error } = await supabase.from('books').update({ status }).eq('slug', slug)
  if (error) return { ok: false, error: error.message }
  return { ok: true }
}

/**
 * Set any book status directly (admin only — the "admin write" FOR ALL
 * policy on books covers the update). Used for Publish/Unpublish:
 * 'approved' publishes (visible on the storefront), 'draft' unpublishes
 * (hidden again until re-published). Setting 'draft' needs migration
 * 019 — without it the CHECK constraint rejects the update.
 */
export async function setBookStatus(
  slug: string,
  status: BookStatus,
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase.from('books').update({ status }).eq('slug', slug)
  if (error) return { ok: false, error: error.message }
  return { ok: true }
}

// ------------------------------------------------------------------ books

export async function fetchAuthorCategories(): Promise<AuthorCategory[]> {
  if (!isSupabaseConfigured()) return []
  const { data, error } = await supabase
    .from('categories')
    .select('slug, name_bn, name_en')
    .order('name_bn')
  if (error || !data) return []
  return data as AuthorCategory[]
}

export async function fetchAuthorBooks(userId: string): Promise<AuthorBook[]> {
  if (!userId || !isSupabaseConfigured()) return []
  const { data, error } = await supabase
    .from('books')
    .select('slug, title, author, tier, status, price_bdt, created_at')
    .eq('author_id', userId)
    // Trash (soft delete): trashed books stay hidden from the author's
    // own book list as well.
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
  if (error || !data) return []
  return data as AuthorBook[]
}

function slugifyTitle(title: string): string {
  const base = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`
  return `${base || 'boi'}-${suffix}`
}

function fileExt(name: string): string {
  const m = name.toLowerCase().match(/\.([a-z0-9]+)$/)
  return m ? m[1] : 'pdf'
}

/** Resolve genre slugs to category ids, in order (first = primary). */
async function resolveCategoryIds(genreSlugs: string[]): Promise<string[]> {
  const slugs = genreSlugs.filter(Boolean)
  if (slugs.length === 0) return []
  const { data } = await supabase
    .from('categories')
    .select('id, slug')
    .in('slug', slugs)
  const bySlug = new Map(
    ((data ?? []) as Array<{ id: string; slug: string }>).map((r) => [r.slug, r.id]),
  )
  return slugs.map((s) => bySlug.get(s)).filter((x): x is string => typeof x === 'string')
}

export interface UploadBookInput {
  userId: string
  title: string
  authorName: string
  description: string
  /** Primary genre slug (first genre). Kept for the author flow, which
   *  still picks one genre — the admin form passes categorySlugs. */
  categorySlug: string
  /** Multi-genre (020): all picked genre slugs, first = primary.
   *  When non-empty it wins over categorySlug. */
  categorySlugs?: string[]
  lang: 'bn' | 'en'
  format: 'PDF' | 'EPUB'
  tier: 'free' | 'premium'
  priceBdt: number
  pages: number | null
  file: File
  cover: File | null
  /**
   * Row status to insert. Authors always upload 'pending' (admin
   * approval needed). The admin upload passes 'approved' (publish now)
   * or 'draft' (019_admin_upload_draft.sql adds 'draft' to the books
   * status CHECK — without that migration a draft insert fails with a
   * check-constraint error and the caller must tell the admin to run 019).
   */
  status?: BookStatus
}

/**
 * Upload a book file (+ optional cover) and insert the book row.
 * Authors upload with status = 'pending' and stay invisible on the
 * storefront until an admin approves them (catalog.ts filters
 * status = 'approved'). The admin upload passes 'approved' to publish
 * immediately or 'draft' to keep the book hidden until published from
 * the Admin panel. On insert failure the uploaded objects are removed
 * again on a best-effort basis.
 */
export async function uploadAuthorBook(
  input: UploadBookInput,
): Promise<{ ok: boolean; slug?: string; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: 'demo' }
  const slug = slugifyTitle(input.title)
  const stamp = Date.now()
  const ext = fileExt(input.file.name)
  const filePath = `${input.userId}/${slug}-${stamp}.${ext}`

  const { error: fileError } = await supabase.storage
    .from('book-files')
    .upload(filePath, input.file, {
      contentType: input.file.type || undefined,
      upsert: false,
    })
  if (fileError) return { ok: false, error: fileError.message }

  let coverUrl: string | null = null
  let coverPath: string | null = null
  if (input.cover) {
    coverPath = `author-covers/${input.userId}/${slug}-${stamp}.${fileExt(input.cover.name)}`
    const { error: coverError } = await supabase.storage
      .from('covers')
      .upload(coverPath, input.cover, {
        contentType: input.cover.type || undefined,
        upsert: false,
      })
    if (coverError) {
      await supabase.storage.from('book-files').remove([filePath])
      return { ok: false, error: coverError.message }
    }
    coverUrl = supabase.storage.from('covers').getPublicUrl(coverPath).data.publicUrl
  }

  // Multi-genre (020): resolve every picked slug to an id, in order —
  // the first is the primary genre (books.category_id), the full set
  // goes to the book_categories join table below.
  const genreSlugs = (
    input.categorySlugs?.length ? input.categorySlugs : input.categorySlug ? [input.categorySlug] : []
  ).filter(Boolean)
  const categoryIds = await resolveCategoryIds(genreSlugs)
  const categoryId = categoryIds[0] ?? null

  const { data: inserted, error: insertError } = await supabase
    .from('books')
    .insert({
      slug,
      title: input.title.trim(),
      author: input.authorName.trim(),
      category_id: categoryId,
      lang: input.lang,
      format: input.format,
      tier: input.tier,
      price_bdt: input.tier === 'premium' ? Math.max(0, Math.round(input.priceBdt)) : 0,
      pages: input.pages,
      desc_bn: input.description.trim(),
      desc_en: input.description.trim(),
      file_path: filePath,
      cover_url: coverUrl,
      author_id: input.userId,
      status: input.status ?? 'pending',
    })
    .select('id, slug')
    .single()
  if (insertError || !inserted) {
    await supabase.storage.from('book-files').remove([filePath])
    if (coverPath) await supabase.storage.from('covers').remove([coverPath])
    return { ok: false, error: insertError?.message ?? 'insert failed' }
  }
  // Best-effort join rows: before migration 020 runs, the
  // book_categories table does not exist yet — the upload must still
  // succeed with the primary category_id above, so a failure here is
  // only warned about, never fatal.
  const insertedRow = inserted as { id?: string; slug?: string }
  if (categoryIds.length > 0 && insertedRow.id) {
    const { error: joinError } = await supabase
      .from('book_categories')
      .insert(categoryIds.map((cid) => ({ book_id: insertedRow.id, category_id: cid })))
    if (joinError) console.warn('book_categories insert skipped:', joinError.message)
  }
  return { ok: true, slug: insertedRow.slug ?? slug }
}

export interface UpdateBookInput {
  /** books.slug — the row key; the slug never changes on edit, so
   *  links and bookmarks keep working after a title change. */
  slug: string
  /** books.id (UUID) — the book_categories join key. */
  bookId: string
  userId: string
  title: string
  authorName: string
  description: string
  /** Multi-genre (020): all picked genre slugs, first = primary. */
  categorySlugs?: string[]
  lang: 'bn' | 'en'
  format: 'PDF' | 'EPUB'
  tier: 'free' | 'premium'
  priceBdt: number
  pages: number | null
  /** New book file — when null/omitted the existing file_path is kept. */
  file?: File | null
  /** New cover — when null/omitted the existing cover_url is kept. */
  cover?: File | null
}

/**
 * Edit an existing book (admin panel). Updates the books row by slug —
 * title, author, description, primary category, language, format, tier,
 * price, pages — and replaces the book_categories join rows with the
 * new genre set. The status is NEVER touched (a published book stays
 * published, a draft stays a draft) and neither is the slug. A new
 * file/cover replaces file_path/cover_url only when one is uploaded;
 * otherwise the existing values are kept. Join-table replacement is
 * best-effort like the create path — the edit already succeeded when
 * the row update lands, so a missing book_categories table (020 not
 * run yet) only warns and never fails the edit. On update failure,
 * newly uploaded objects are removed again on a best-effort basis.
 */
export async function updateAuthorBook(
  input: UpdateBookInput,
): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: 'demo' }
  const stamp = Date.now()
  let filePath: string | null = null
  if (input.file) {
    filePath = `${input.userId}/${input.slug}-${stamp}.${fileExt(input.file.name)}`
    const { error: fileError } = await supabase.storage
      .from('book-files')
      .upload(filePath, input.file, {
        contentType: input.file.type || undefined,
        upsert: false,
      })
    if (fileError) return { ok: false, error: fileError.message }
  }

  let coverUrl: string | null = null
  let coverPath: string | null = null
  if (input.cover) {
    coverPath = `author-covers/${input.userId}/${input.slug}-${stamp}.${fileExt(input.cover.name)}`
    const { error: coverError } = await supabase.storage
      .from('covers')
      .upload(coverPath, input.cover, {
        contentType: input.cover.type || undefined,
        upsert: false,
      })
    if (coverError) {
      if (filePath) await supabase.storage.from('book-files').remove([filePath])
      return { ok: false, error: coverError.message }
    }
    coverUrl = supabase.storage.from('covers').getPublicUrl(coverPath).data.publicUrl
  }

  const categoryIds = await resolveCategoryIds(input.categorySlugs ?? [])
  const patch: Record<string, unknown> = {
    title: input.title.trim(),
    author: input.authorName.trim(),
    category_id: categoryIds[0] ?? null,
    lang: input.lang,
    format: input.format,
    tier: input.tier,
    price_bdt: input.tier === 'premium' ? Math.max(0, Math.round(input.priceBdt)) : 0,
    pages: input.pages,
    desc_bn: input.description.trim(),
    desc_en: input.description.trim(),
  }
  // Only a newly uploaded file/cover replaces the stored one.
  if (filePath) patch.file_path = filePath
  if (coverUrl) patch.cover_url = coverUrl

  const { error: updateError } = await supabase
    .from('books')
    .update(patch)
    .eq('slug', input.slug)
    .select('id')
    .single()
  if (updateError) {
    if (filePath) await supabase.storage.from('book-files').remove([filePath])
    if (coverPath) await supabase.storage.from('covers').remove([coverPath])
    return { ok: false, error: updateError.message }
  }

  // Replace the join rows with the new genre set. A failed delete
  // (table missing before 020) skips the insert too — the row update
  // above already succeeded, so this is best-effort only.
  if (input.bookId) {
    const { error: delError } = await supabase
      .from('book_categories')
      .delete()
      .eq('book_id', input.bookId)
    if (delError) {
      console.warn('book_categories delete skipped:', delError.message)
    } else if (categoryIds.length > 0) {
      const { error: joinError } = await supabase
        .from('book_categories')
        .insert(categoryIds.map((cid) => ({ book_id: input.bookId, category_id: cid })))
      if (joinError) console.warn('book_categories insert skipped:', joinError.message)
    }
  }
  return { ok: true }
}

// ------------------------------------------------------------------ sales
//
// Real per-book sales (Feature 7): `purchases` now has `book_id`
// (migration 007), and a completed `item_type = 'book'` purchase is one
// sale of that book. The author's own books are found by author_id, then
// completed book purchases for those books are summed; earnings are the
// gross times AUTHOR_COMMISSION (70%). The purchases select policy in
// 007 ("author read own book sales") lets an author read exactly these
// rows — purchases of other authors' books stay invisible.
export async function fetchAuthorSales(authorId: string): Promise<AuthorSales> {
  const zero: AuthorSales = { wired: true, salesCount: 0, grossBdt: 0, earningsBdt: 0 }
  if (!authorId || !isSupabaseConfigured()) return zero
  const { data: books, error: booksError } = await supabase
    .from('books')
    .select('id')
    .eq('author_id', authorId)
  if (booksError || !books || books.length === 0) return zero
  const ids = (books as Array<{ id: string }>).map((b) => b.id)
  const { data: purchases, error: purchasesError } = await supabase
    .from('purchases')
    .select('amount_bdt')
    .eq('item_type', 'book')
    .eq('status', 'completed')
    .in('book_id', ids)
  if (purchasesError || !purchases) return zero
  const rows = purchases as Array<{ amount_bdt: number | null }>
  const gross = rows.reduce((sum, p) => sum + (Number(p.amount_bdt) || 0), 0)
  return {
    wired: true,
    salesCount: rows.length,
    grossBdt: gross,
    earningsBdt: authorEarnings(gross),
  }
}

// ---------------------------------------------------------------- payouts

export async function requestPayout(input: {
  authorId: string
  amount: number
  method: PayoutMethod
  accountDetails: string
}): Promise<{ ok: boolean; error?: string }> {
  if (!isSupabaseConfigured()) return { ok: false, error: 'demo' }
  const { error } = await supabase.from('payout_requests').insert({
    author_id: input.authorId,
    amount: Math.round(input.amount),
    method: input.method,
    account_details: input.accountDetails.trim(),
    status: 'requested',
  })
  if (error) return { ok: false, error: error.message }
  return { ok: true }
}

export async function fetchMyPayouts(authorId: string): Promise<PayoutRequest[]> {
  if (!authorId || !isSupabaseConfigured()) return []
  const { data, error } = await supabase
    .from('payout_requests')
    .select('id, author_id, amount, method, account_details, status, created_at')
    .eq('author_id', authorId)
    .order('created_at', { ascending: false })
  if (error || !data) return []
  return data as PayoutRequest[]
}

export async function fetchAllPayouts(): Promise<PayoutRequest[]> {
  if (!isSupabaseConfigured()) return []
  const { data, error } = await supabase
    .from('payout_requests')
    .select('id, author_id, amount, method, account_details, status, created_at, authors(pen_name)')
    .order('created_at', { ascending: false })
  if (error || !data) return []
  return (data as Array<Record<string, unknown>>).map((r) => {
    const author = r.authors as { pen_name?: string } | null
    return {
      id: String(r.id),
      author_id: String(r.author_id),
      amount: Number(r.amount) || 0,
      method: r.method as PayoutMethod,
      account_details: String(r.account_details ?? ''),
      status: r.status as PayoutStatus,
      created_at: String(r.created_at ?? ''),
      pen_name: author?.pen_name ?? undefined,
    }
  })
}

export async function markPayoutPaid(id: string): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase
    .from('payout_requests')
    .update({ status: 'paid' })
    .eq('id', id)
  if (error) return { ok: false, error: error.message }
  return { ok: true }
}
