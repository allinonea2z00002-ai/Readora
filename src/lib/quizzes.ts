// Quizzes after finishing a book (batch 4).
//
// - Supabase configured: quizzes come from the `quizzes` table (see
//   /tmp/batch4/quizzes.sql — merged into the batch-4 migration by the
//   coordinator). One quiz per book (UNIQUE book_id); questions live in
//   the jsonb column as [{ q: {bn,en}, options: [{bn,en} x4],
//   answer: 0-3, explanation: {bn,en} }]. Attempts go to the
//   `quiz_attempts` table; RLS restricts them to their owner.
// - Supabase NOT configured (demo / offline mode): the seeded quizzes in
//   src/data/quizzes.ts are the read-only fallback, and attempts are
//   kept in localStorage under QUIZ_ATTEMPTS_KEY (same key the app uses
//   for other device-local data — see src/lib/store.ts).
//
// The app identifies books by slug (Book.id is the slug); the `quizzes`
// and `quiz_attempts` tables reference books by uuid, so the slug is
// resolved to the uuid with one cheap lookup before any read or write
// (same pattern as src/lib/reviews.ts: resolveBookUuid).
//
// Points: 1 per correct answer, so a 3-question quiz is worth 3 points.
// fetchTotalPoints sums the BEST score per quiz (best-per-book, since a
// book has at most one quiz), computed client-side from the attempts.

import { getQuiz } from '../data/quizzes'
import type { Quiz, QuizQuestion } from '../data/quizzes'
import { isSupabaseConfigured, supabase } from './supabase'
import { resolveBookUuid } from './reviews'

export type { Quiz, QuizQuestion }

/** localStorage key for offline attempts (demo mode / signed out). */
const QUIZ_ATTEMPTS_KEY = 'readora_quiz_attempts'

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export interface LocalAttempt {
  quizId: string
  bookId: string
  score: number
  total: number
  createdAt: string
}

export interface AttemptResult {
  /** True when the attempt was recorded somewhere (remote or local). */
  saved: boolean
  /** True when it reached Supabase; false means localStorage only. */
  remote: boolean
}

function readLocalAttempts(): LocalAttempt[] {
  try {
    const raw = window.localStorage.getItem(QUIZ_ATTEMPTS_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as LocalAttempt[]) : []
  } catch {
    return []
  }
}

function saveLocalAttempt(attempt: LocalAttempt): void {
  try {
    const all = readLocalAttempts()
    all.push(attempt)
    window.localStorage.setItem(QUIZ_ATTEMPTS_KEY, JSON.stringify(all))
  } catch {
    // Storage full or unavailable — the attempt is simply lost.
  }
}

async function currentUserId(): Promise<string | null> {
  if (!isSupabaseConfigured()) return null
  const { data } = await supabase.auth.getUser()
  return data.user?.id ?? null
}

function isValidQuiz(questions: unknown): questions is QuizQuestion[] {
  if (!Array.isArray(questions) || questions.length === 0) return false
  return questions.every(
    (q) =>
      q &&
      typeof q === 'object' &&
      Array.isArray((q as QuizQuestion).options) &&
      (q as QuizQuestion).options.length === 4 &&
      typeof (q as QuizQuestion).answer === 'number' &&
      (q as QuizQuestion).answer >= 0 &&
      (q as QuizQuestion).answer <= 3,
  )
}

/**
 * The quiz for a book slug. Falls back to the offline seeded data when
 * Supabase is not configured; returns null on a DB error or when the
 * book has no quiz row (no silent fallback, which would hide DB state).
 */
export async function fetchQuiz(bookSlug: string): Promise<Quiz | null> {
  if (!bookSlug) return null
  if (!isSupabaseConfigured()) return getQuiz(bookSlug) ?? null
  const bookUuid = await resolveBookUuid(bookSlug)
  if (!bookUuid) return null
  const { data, error } = await supabase
    .from('quizzes')
    .select('id, book_id, questions')
    .eq('book_id', bookUuid)
    .maybeSingle()
  if (error || !data) {
    if (error) console.error('quizzes: failed to load quiz', bookSlug, error.message)
    return null
  }
  const row = data as { id: string; questions: unknown }
  if (!isValidQuiz(row.questions)) {
    console.error('quizzes: malformed questions for book', bookSlug)
    return null
  }
  return { id: row.id, bookId: bookSlug, questions: row.questions }
}

export type SaveQuizError =
  | 'not-configured'
  | 'not-signed-in'
  | 'empty'
  | 'save-failed'

/**
 * Create or replace the quiz for a book (admin/author write path used
 * by the AdminPage auto feature). The upsert targets the UNIQUE
 * (book_id) constraint, so a second save edits the existing quiz
 * instead of creating a duplicate. RLS restricts writes to admins —
 * a rejected write surfaces as 'save-failed'. Questions must be
 * exactly the QuizQuestion shape (4 options, answer 0–3).
 */
export async function saveQuiz(
  bookSlug: string,
  questions: QuizQuestion[],
): Promise<{ quiz: Quiz | null; error: SaveQuizError | null }> {
  if (!questions || questions.length === 0 || !isValidQuiz(questions)) {
    return { quiz: null, error: 'empty' }
  }
  if (!isSupabaseConfigured()) {
    return { quiz: null, error: 'not-configured' }
  }
  const bookUuid = await resolveBookUuid(bookSlug)
  if (!bookUuid) {
    return { quiz: null, error: 'save-failed' }
  }
  const { data: userData } = await supabase.auth.getUser()
  if (!userData.user) {
    return { quiz: null, error: 'not-signed-in' }
  }
  const { data, error } = await supabase
    .from('quizzes')
    .upsert({ book_id: bookUuid, questions }, { onConflict: 'book_id' })
    .select('id, book_id, questions')
    .single()
  if (error || !data) {
    console.error('quizzes: failed to save quiz', error?.message)
    return { quiz: null, error: 'save-failed' }
  }
  const row = data as { id: string; questions: unknown }
  if (!isValidQuiz(row.questions)) {
    return { quiz: null, error: 'save-failed' }
  }
  return { quiz: { id: row.id, bookId: bookSlug, questions: row.questions }, error: null }
}

/**
 * Record a finished quiz. `quizId` is the id fetchQuiz returned (the
 * Supabase row uuid when loaded from the DB, the book slug for the
 * local fallback); `bookId` is the book slug. When Supabase is
 * configured and the user is signed in, the attempt is inserted into
 * `quiz_attempts`; otherwise it is kept in localStorage so the points
 * still count on this device.
 */
export async function submitAttempt(
  quizId: string,
  bookId: string,
  score: number,
  total: number,
): Promise<AttemptResult> {
  const safeScore = Math.max(0, Math.min(total, Math.round(score)))
  const safeTotal = Math.max(0, Math.round(total))
  const local: LocalAttempt = {
    quizId,
    bookId,
    score: safeScore,
    total: safeTotal,
    createdAt: new Date().toISOString(),
  }
  if (!isSupabaseConfigured()) {
    saveLocalAttempt(local)
    return { saved: true, remote: false }
  }
  const [bookUuid, myId] = await Promise.all([
    resolveBookUuid(bookId),
    currentUserId(),
  ])
  if (!bookUuid || !myId) {
    saveLocalAttempt(local)
    return { saved: true, remote: false }
  }
  // A local-fallback quiz carries the book slug as its id, not a uuid —
  // resolve the real quiz row before inserting, so the FK always holds.
  let quizUuid = quizId
  if (!UUID_RE.test(quizId)) {
    const { data } = await supabase
      .from('quizzes')
      .select('id')
      .eq('book_id', bookUuid)
      .maybeSingle()
    if (!data) {
      saveLocalAttempt(local)
      return { saved: true, remote: false }
    }
    quizUuid = (data as { id: string }).id
  }
  const { error } = await supabase.from('quiz_attempts').insert({
    user_id: myId,
    quiz_id: quizUuid,
    book_id: bookUuid,
    score: safeScore,
    total: safeTotal,
  })
  if (error) {
    console.error('quizzes: failed to save attempt', error.message)
    saveLocalAttempt(local)
    return { saved: true, remote: false }
  }
  return { saved: true, remote: true }
}

/**
 * Total quiz points: the sum of the BEST score per quiz (best-per-book,
 * since a book has at most one quiz), computed client-side from the
 * attempts. Remote attempts (when signed in with Supabase configured)
 * and this device's local attempts are combined, so points earned while
 * signed out are not lost.
 */
export async function fetchTotalPoints(userId: string | null): Promise<number> {
  const bestByBook = new Map<string, number>()
  const consider = (bookKey: string, score: number) => {
    const prev = bestByBook.get(bookKey) ?? 0
    if (score > prev) bestByBook.set(bookKey, score)
  }
  for (const a of readLocalAttempts()) {
    consider(a.bookId || a.quizId, a.score)
  }
  if (isSupabaseConfigured() && userId) {
    const { data, error } = await supabase
      .from('quiz_attempts')
      .select('quiz_id, book_id, score')
      .eq('user_id', userId)
    if (error) {
      console.error('quizzes: failed to load attempts', error.message)
    } else {
      const rows = (data ?? []) as Array<{
        quiz_id: string
        book_id: string | null
        score: number
      }>
      // quiz_attempts.book_id is a books uuid; map it to a slug so a
      // remote attempt and a local attempt for the same book share one
      // best score (same pattern as DashboardPage's slug mapping).
      const uuids = [...new Set(rows.map((r) => r.book_id).filter((b): b is string => Boolean(b)))]
      const slugById = new Map<string, string>()
      if (uuids.length > 0) {
        const { data: booksData } = await supabase
          .from('books')
          .select('id, slug')
          .in('id', uuids)
        for (const b of (booksData ?? []) as Array<{ id: string; slug: string }>) {
          slugById.set(b.id, b.slug)
        }
      }
      for (const r of rows) {
        consider(r.book_id ? (slugById.get(r.book_id) ?? r.book_id) : r.quiz_id, r.score)
      }
    }
  }
  let total = 0
  for (const v of bestByBook.values()) total += v
  return total
}
