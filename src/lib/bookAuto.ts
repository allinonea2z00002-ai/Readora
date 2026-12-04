// Auto summary + auto quiz — অটো সারাংশ ও অটো কুইজ (Feature: auto-all).
//
// HEURISTIC, NOT AI: both helpers below are rule-based extractors, not
// an AI model, and they need no API key. They only reuse sentences
// that are already in the book's sample text (src/data/texts.ts), so
// they cannot invent plot details.
//
// Auto-summary: extractive and spoiler-free by construction — it takes
// only the first 2–3 meaningful sentences of the sample text (the
// opening, never the ending), so it cannot reveal how the story ends.
// Bengali + English come from the dual-language text when available
// (src/data/parallel.ts, নদীর ডাক ch. 1 only); otherwise the English
// summary is left empty — the extractor cannot translate, and it never
// pretends to (B15: Bengali must not be copied into the English field).
//
// Auto-quiz: 3 fill-in-the-blank questions. Each question blanks out
// one key word of a real sentence from the sample text (a character
// name, a number, or a distinctive word); the correct option is that
// word and the 3 wrong options are other words taken from the same
// book's text. Every question is provable from the sample text.

import { TEXTS } from '../data/texts'
import { PARALLEL_TEXTS } from '../data/parallel'
import type { QuizQuestion } from '../data/quizzes'
import { extractCharacters, extractCharactersFromText, splitSentences } from './characterAuto'
import type { AutoCharacterCandidate } from './characterAuto'

export interface AutoSummary {
  bn: string
  en: string
}

export interface AutoBookResult {
  characters: AutoCharacterCandidate[]
  summary: AutoSummary | null
  quiz: QuizQuestion[]
}

const BN_CHAR = /[\u0980-\u09FF]/
const BN_DIGITS = /[০-৯]+/
const EN_DIGITS = /[0-9]+/

const BN_NUMBER_WORDS = [
  'পনেরো', 'বাইশ', 'দশ', 'পাঁচ', 'তিন', 'দুই', 'এক', 'চার', 'ছয়',
  'সাত', 'আট', 'নয়', 'বিশ', 'ত্রিশ', 'চল্লিশ', 'একশো', 'দুইশো',
]

const BN_STOP_QUIZ = new Set([
  'আমি', 'তুমি', 'সে', 'তার', 'তারা', 'এই', 'ওই', 'সেই', 'যে', 'যারা',
  'কি', 'কী', 'কেন', 'কখন', 'কোথায়', 'আর', 'এবং', 'কিন্তু', 'তবে',
  'যদি', 'তাহলে', 'এখন', 'তখন', 'আজ', 'কাল', 'পরে', 'আগে', 'ছিল',
  'আছে', 'হবে', 'করে', 'গেল', 'এল', 'বলল', 'নদী', 'ঘাট', 'গ্রাম',
  'বাড়ি', 'স্কুল', 'বই', 'নৌকা', 'পথ', 'দিন', 'রাত', 'সকাল', 'বছর',
  'সময়', 'মানুষ', 'শহর', 'পাহাড়', 'বাগান', 'ছাদ', 'আকাশ',
  'একটা', 'একটু', 'একবার', 'এটা', 'ওটা', 'সেটা', 'তিনি', 'তাঁর',
  'যায়', 'আসে', 'ভোরে', 'ছাদে', 'ঘাটে', 'ঘাটের', 'ধারে', 'পাশে',
  'ভেতরে', 'বাইরে', 'উপরে', 'নিচে', 'মাঝে', 'নদীর', 'মনে', 'থেকে',
  'জন্য', 'কাছে', 'দিল', 'নিল', 'ভোর', 'সন্ধ্যা',
])

/** All sample-text sentences for a book, in reading order. */
export function getBookSentences(bookSlug: string, pastedText = ''): string[] {
  const paras: string[] = []
  if (pastedText.trim()) {
    paras.push(...pastedText.split(/\n+/).map((p) => p.trim()).filter(Boolean))
  } else {
    const book = TEXTS[bookSlug]
    if (!book) return []
    for (const ch of book.chapters) paras.push(...ch.paras)
  }
  const sentences: string[] = []
  for (const p of paras) sentences.push(...splitSentences(p))
  return sentences
}

function englishForSentence(bnSentence: string, bookSlug: string): string | null {
  const chapter = PARALLEL_TEXTS.find((c) => c.bookId === bookSlug)
  if (!chapter) return null
  const t = bnSentence.trim()
  for (const seg of chapter.segments) {
    if (t.includes(seg.bn.trim()) || seg.bn.trim().includes(t)) return seg.en
  }
  return null
}

/**
 * Extractive summary: the first 2–3 meaningful sentences of the sample
 * text (opening only — spoiler-free). Returns null when there is no
 * usable text.
 */
export function extractSummary(
  bookSlug: string,
  pastedText = '',
): AutoSummary | null {
  const sentences = getBookSentences(bookSlug, pastedText)
  const meaningful = sentences.filter((s) => s.length >= 40 && s.length <= 400)
  const picked = meaningful.slice(0, 3)
  if (picked.length === 0) return null
  const bn = picked.join(' ')
  // B15: English comes only from a real parallel translation. A Bengali
  // sentence with no English parallel leaves the English summary empty
  // — the old code copied the Bengali sentence into the English field,
  // so 13 books shipped a "English" summary written in Bengali.
  const enParts = picked.map((s) =>
    BN_CHAR.test(s) ? englishForSentence(s, bookSlug) : s,
  )
  const en = enParts.filter((x): x is string => typeof x === 'string' && x.length > 0).join(' ')
  return { bn, en }
}

function keyWordOf(sentence: string, names: string[]): string | null {
  // Prefer a character name mentioned in this sentence.
  for (const name of names) {
    const first = name.split(' ')[0]
    if (sentence.includes(name) || sentence.includes(first)) {
      return sentence.includes(name) ? name : first
    }
  }
  // Then a number (digits or a Bengali number word, whole-word only —
  // a substring check would match "এক" inside "একটা").
  const num = sentence.match(BN_DIGITS) ?? sentence.match(EN_DIGITS)
  if (num) return num[0]
  const tokens: string[] = sentence.match(/[\u0980-\u09FF]+|[A-Za-z]+/g) ?? []
  for (const w of BN_NUMBER_WORDS) {
    if (tokens.includes(w)) return w
  }
  // Otherwise the longest content word in the sentence.
  const words = tokens.filter(
    (w) => w.length >= 4 && !BN_STOP_QUIZ.has(w),
  )
  if (words.length === 0) return null
  return words.reduce((a, b) => (b.length > a.length ? b : a))
}

function distractorsFor(
  correct: string,
  pool: string[],
  needed: number,
): string[] {
  const out: string[] = []
  for (const p of pool) {
    if (out.length >= needed) break
    // A distractor must not contain the answer or be part of it
    // ("Wren" must not sit next to "Wren Halloway").
    if (!p || p === correct || p.includes(correct) || correct.includes(p)) continue
    if (!out.includes(p)) out.push(p)
  }
  return out
}

/**
 * 3 fill-in-the-blank questions from the sample text. Each question
 * blanks out one key word of a real sentence; options come from the
 * same book's text. Returns fewer than 3 when the text is too short
 * to build honest questions from.
 */
export function extractQuiz(
  bookSlug: string,
  pastedText = '',
): QuizQuestion[] {
  const sentences = getBookSentences(bookSlug, pastedText)
  if (sentences.length < 3) return []
  const names = (
    pastedText.trim()
      ? extractCharactersFromText(
          pastedText.split(/\n+/).map((p) => p.trim()).filter(Boolean),
          bookSlug,
        )
      : extractCharacters(bookSlug)
  ).map((c) => c.name)
  // Distractor pool: other names, numbers and long words from the text.
  const poolSet = new Set<string>()
  for (const n of names) poolSet.add(n)
  for (const s of sentences) {
    for (const m of s.match(BN_DIGITS) ?? []) poolSet.add(m)
    for (const m of s.match(EN_DIGITS) ?? []) poolSet.add(m)
    for (const w of s.match(/[\u0980-\u09FF]+|[A-Z][a-z]+/g) ?? []) {
      if (w.length >= 4 && !BN_STOP_QUIZ.has(w)) poolSet.add(w)
    }
  }
  const pool = [...poolSet]

  // Spread the questions across the text: early, middle, late.
  const usable = sentences.filter((s) => s.length >= 40 && s.length <= 260)
  if (usable.length < 3) return []
  const picks = [
    usable[0],
    usable[Math.floor(usable.length / 2)],
    usable[usable.length - 1],
  ]
  const seen = new Set<string>()
  const questions: QuizQuestion[] = []
  picks.forEach((sentence, qi) => {
    if (questions.length >= 3) return
    const key = keyWordOf(sentence, names)
    if (!key || seen.has(key)) return
    const wrong = distractorsFor(key, pool, 3)
    if (wrong.length < 3) return
    seen.add(key)
    // C8: the correct answer position is randomised — the old code used
    // qi % 4, so the answer was always option 1, 2, 3 in order.
    const answerIndex = Math.floor(Math.random() * 4)
    const options: { bn: string; en: string }[] = []
    let wi = 0
    for (let i = 0; i < 4; i++) {
      const value = i === answerIndex ? key : wrong[wi++]
      options.push({ bn: value, en: value })
    }
    const isBn = BN_CHAR.test(sentence)
    const blanked = sentence.replace(key, '___')
    questions.push({
      q: {
        bn: isBn
          ? `“${blanked}” — শূন্যস্থানে কী বসবে?`
          : `“${blanked}” — what goes in the blank?`,
        en: isBn
          ? `In the sentence “${blanked}”, what goes in the blank?`
          : `“${blanked}” — what goes in the blank?`,
      },
      options,
      answer: answerIndex,
      explanation: {
        bn: `বইয়ের লেখায় বলা হয়েছে: “${sentence}”`,
        en: BN_CHAR.test(sentence)
          ? `The book's text says: “${sentence}”`
          : `The book's text says: “${sentence}”`,
      },
    })
  })
  return questions
}

/**
 * Run all three auto extractors for one book. `pastedText` is the new
 * story's sample text when it is not in src/data/texts.ts yet; when
 * empty, the book's saved sample text is used.
 */
export function extractAllForBook(
  bookSlug: string,
  pastedText = '',
): AutoBookResult {
  const paras = pastedText.trim()
    ? pastedText.split(/\n+/).map((p) => p.trim()).filter(Boolean)
    : []
  const characters =
    paras.length > 0
      ? extractCharactersFromText(paras, bookSlug)
      : extractCharacters(bookSlug)
  return {
    characters,
    summary: extractSummary(bookSlug, pastedText),
    quiz: extractQuiz(bookSlug, pastedText),
  }
}

// ------------------------------------------------------------------
// Description from the book file itself — extractive, NOT AI.
// `extractDescriptionFromFile` reads real text out of the uploaded
// PDF (first 1–2 pages, pdfjs-dist — already a dependency, same
// library PdfReader uses) or EPUB (first sections, epubjs — already
// a dependency, same loading as searchEpub in bookSearch.ts), then
// picks the first 2–3 meaningful sentences exactly like
// extractSummary above (length 40–400 chars, opening only). No
// invented content: a scanned-image PDF has no text layer, so it
// yields '' and the caller falls back to the template below.
// The heavy libraries are dynamic-imported so the admin bundle does
// not pay for pdf.js / epub.js until a file is actually chosen.
// ------------------------------------------------------------------

/** Collapse whitespace runs and cap the source text before splitting. */
function cleanFileText(raw: string): string {
  return String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 3000)
}

async function extractPdfText(file: File): Promise<string> {
  const pdfjs = await import('pdfjs-dist')
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = worker
  const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
  try {
    const parts: string[] = []
    const pages = Math.min(doc.numPages, 2)
    for (let n = 1; n <= pages; n++) {
      const page = await doc.getPage(n)
      const content = await page.getTextContent()
      // pdf.js splits a page into items (often one per word/line) —
      // join with a space, same as searchPdf in bookSearch.ts.
      parts.push(
        (content?.items ?? [])
          .map((item) => (typeof (item as { str?: unknown }).str === 'string' ? (item as { str: string }).str : ''))
          .join(' '),
      )
      if (parts.join(' ').length >= 2000) break
    }
    return cleanFileText(parts.join(' '))
  } finally {
    await doc.destroy()
  }
}

async function extractEpubText(file: File): Promise<string> {
  const ePub = (await import('epubjs')).default
  const book = ePub(await file.arrayBuffer())
  await book.ready
  const parts: string[] = []
  const items: Array<{ load: () => Promise<unknown>; unload: () => void }> =
    (book.spine?.spineItems ?? []) as Array<{ load: () => Promise<unknown>; unload: () => void }>
  try {
    for (const section of items) {
      let loaded: unknown = null
      try {
        loaded = await section.load()
        // Same plain-text read as sectionText() in bookSearch.ts.
        const doc = (loaded as { document?: Document })?.document ?? (loaded as Document | null)
        const text =
          (doc as Document | null)?.body?.textContent ??
          (doc as Document | null)?.documentElement?.textContent ??
          (loaded as { textContent?: string })?.textContent ??
          ''
        parts.push(String(text))
      } catch {
        // One unreadable section must not kill the extraction.
      } finally {
        try {
          section.unload()
        } catch {
          /* a section that never loaded has nothing to unload */
        }
      }
      if (parts.join(' ').length >= 2000 || parts.length >= 3) break
    }
  } finally {
    try {
      book.destroy()
    } catch {
      /* ignore — extraction already has what it needs */
    }
  }
  return cleanFileText(parts.join(' '))
}

/**
 * The description for a freshly uploaded book, taken from the book
 * itself: the first 2–3 meaningful sentences of its real text.
 * Returns '' when the file has no readable text (e.g. a scanned PDF)
 * or is not a PDF/EPUB — the caller then falls back to
 * autoDescriptionForUpload (template) and never blocks the upload.
 */
export async function extractDescriptionFromFile(file: File): Promise<string> {
  const name = (file?.name ?? '').toLowerCase()
  let text = ''
  try {
    if (name.endsWith('.pdf') || file.type === 'application/pdf') {
      text = await extractPdfText(file)
    } else if (name.endsWith('.epub') || file.type === 'application/epub+zip') {
      text = await extractEpubText(file)
    }
  } catch {
    return ''
  }
  if (!text) return ''
  const meaningful = splitSentences(text).filter((s) => s.length >= 40 && s.length <= 400)
  return meaningful.slice(0, 3).join(' ')
}

// ------------------------------------------------------------------
// Auto description for the Admin upload form — rule-based template,
// NOT AI. FALLBACK ONLY: the description comes from the book file
// itself (extractDescriptionFromFile above) whenever the file has
// readable text. This template is used only when extraction yields
// nothing (e.g. a scanned-image PDF) — it fills the gap from facts
// the admin already typed (title, author, category): two plain
// sentences, no plot claims invented, nothing about the story's
// contents. The admin sees the generated text in the form and can
// edit it before submitting; the submit handler also falls back to
// it when the field is still empty, so only the title is required.
// ------------------------------------------------------------------
export function autoDescriptionForUpload(input: {
  title: string
  authorName?: string
  categoryName?: string
  lang?: 'bn' | 'en'
}): string {
  const title = (input.title ?? '').trim()
  const author = (input.authorName ?? '').trim()
  const category = (input.categoryName ?? '').trim()
  if (!title) return ''
  if ((input.lang ?? 'bn') === 'en') {
    const what = category ? `a ${category} book` : 'a book'
    const by = author ? ` by ${author}` : ''
    return `“${title}” — ${what}${by}. A book for readers who love a good story.`
  }
  const what = category ? `একটি ${category} বই` : 'একটি বই'
  const by = author ? `${author}-এর লেখা ` : ''
  return `${title} — ${by}${what}। ভালো বই পড়ার আনন্দ যারা খোঁজেন, তাদের জন্য এই বইটি।`
}
