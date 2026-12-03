// Auto character extraction — অটো চরিত্র বানানো (Feature: auto-characters).
//
// HEURISTIC, NOT AI: this is a rule-based extractor, not an AI model and
// it needs no API key. It reads a book's sample text from
// src/data/texts.ts, counts repeated proper names, and builds a
// character candidate list from them. It WILL miss names that appear
// only once, and it CAN include false positives (a place, a boat, or a
// repeated common noun that looks like a name). That is why the
// AdminPage always shows the candidates for review first — the admin
// removes wrong ones and only then saves. Nothing is written to the
// database by this file; insertCharacters() in characters.ts does that.
//
// How it works:
//   * Bengali: 1–2 word phrases of Bengali words, counted across the
//     whole sample text. A phrase must appear at least twice; a single
//     word must appear at least 3 times. Common words, verbs, places
//     and kinship words used alone (চাচা, বেগম, বাবা…) are ignored.
//     Possessive forms are normalised (নাবিলের → নাবিল, রূপার → রূপা).
//   * English: capitalised 1–2 word phrases (Maya Chen, Mr. Thistledown),
//     appearing at least twice, ignoring sentence-start common words.
//   * Candidates are ranked by frequency. The most frequent one is
//     'প্রধান', the rest are 'সহায়ক'. At most 8 candidates.
//   * Description = the first sentence that mentions the name.
//     descriptionEn = the English parallel of that sentence when the
//     book has dual-language text (src/data/parallel.ts, নদীর ডাক
//     ch. 1 only); otherwise the same sentence is reused as a fallback
//     — the extractor cannot translate, and it never pretends to.

import { TEXTS } from '../data/texts'
import { PARALLEL_TEXTS } from '../data/parallel'

export interface AutoCharacterCandidate {
  name: string
  nameEn: string
  description: string
  descriptionEn: string
  role: 'প্রধান' | 'সহায়ক'
  sortOrder: number
}

export const MAX_AUTO_CHARACTERS = 8

const BN_RANGE = /[\u0980-\u09FF]+/g
const BN_CHAR = /[\u0980-\u09FF]/

// Bengali words that are never a character name on their own, and are
// also rejected inside a 2-word candidate (except the kinship suffixes
// listed separately, which are only allowed as the second word).
const BN_STOP = new Set([
  'আমি', 'তুমি', 'তুই', 'সে', 'তার', 'তারা', 'তাদের', 'এই', 'ওই', 'সেই',
  'যে', 'যারা', 'যাদের', 'কি', 'কী', 'কেন', 'কখন', 'কোথায়', 'কিভাবে',
  'আর', 'এবং', 'কিন্তু', 'তবে', 'যদি', 'তাহলে', 'এখন', 'তখন', 'আজ',
  'কাল', 'পরে', 'আগে', 'ভেতর', 'ভেতরে', 'বাইরে', 'উপরে', 'নিচে',
  'পাশে', 'সামনে', 'পেছনে', 'মাঝে', 'মাঝখানে', 'দিকে', 'মতো', 'মত',
  'একটা', 'একটু', 'একবার', 'এটা', 'ওটা', 'সেটা', 'এখানে', 'ওখানে',
  'সেখানে', 'যেখানে', 'তিনি', 'তাঁর', 'তাঁকে', 'তারপর', 'ভোর', 'যায়',
  'আসে', 'যাচ্ছে', 'আসছে', 'হচ্ছে', 'বলছে', 'দেখছে', 'থেকে', 'জন্য',
  'কাছে', 'মনে', 'হলে', 'দিল', 'নিল', 'বসল', 'দাঁড়িয়ে', 'বসে',
  'ছিল', 'ছিলেন', 'আছে', 'আছেন', 'হবে', 'হলো', 'হয়েছে', 'হয়',
  'করে', 'করল', 'করলেন', 'করতে', 'করা', 'গেল', 'গেলেন', 'এল', 'এলেন',
  'বলল', 'বললেন', 'বলেছিল', 'বলেছিলেন', 'বলতে', 'বলে', 'তাকাল',
  'তাকিয়ে', 'হাসল', 'হাসলেন', 'দেখল', 'দেখলেন', 'শুনল', 'শুনতে',
  'নদী', 'ঘাট', 'গ্রাম', 'বাড়ি', 'স্কুল', 'বই', 'নৌকা', 'পথ', 'দিন',
  'রাত', 'সকাল', 'সন্ধ্যা', 'বছর', 'সময়', 'মানুষ', 'ছেলে', 'মেয়ে',
  'শহর', 'পাহাড়', 'বাগান', 'ছাদ', 'উঠোন', 'ঘর', 'দরজা', 'জানালা',
  'আকাশ', 'বৃষ্টি', 'মেঘ', 'জল', 'মাটি', 'গাছ', 'ফুল', 'পাখি', 'মাছ',
  'বাবা', 'মা', 'দাদি', 'ঠাকুরমা', 'চাচা', 'বেগম', 'শেখ', 'খালা',
  'স্যার', 'ম্যাডাম', 'ভাই', 'বোন', 'বন্ধু', 'লোক', 'লোকজন',
  'নদীর', 'ঘাটের', 'গ্রামের', 'বাড়ির', 'ছাদের', 'পাহাড়ের', 'বাগানের',
  'শহরের', 'শিশির', 'পুরনো', 'নতুন', 'বড়', 'ছোট', 'অনেক', 'ভালো',
  'এক', 'দুই', 'তিন', 'চার', 'পাঁচ', 'ছয়', 'সাত', 'আট', 'নয়', 'দশ',
  'পনেরো', 'বাইশ', 'একশো', 'দুইশো',
  'গেছে', 'নিয়ে', 'ভেসে', 'রইল', 'থাকল', 'পারল', 'বলতে', 'করতে',
  'যেতে', 'আসতে', 'দেখতে', 'শুনতে', 'বসতে', 'থাকতে', 'হতে', 'দিতে',
  'নিতে', 'পেরেছে', 'লাগল', 'করলেন', 'বললেন', 'দেখলেন', 'গেলেন',
  'এলেন', 'হাসলেন', 'তাকালেন', 'ভাবল', 'ভাবলেন', 'হলো', 'যাবে',
  'আসবে', 'থাকবে', 'এসেছে', 'গিয়েছে', 'চলল', 'ফিরল', 'দাঁড়াল', 'বসল',
  'কিছু', 'শুধু', 'শুধুমাত্র', 'আরও', 'এখনও', 'তখনও', 'কখনও', 'যেমন',
  'তেমন', 'এমন', 'কেমন', 'কত', 'কতটা', 'কোন', 'কোনো',
])

// Kinship / title words allowed only as the SECOND word of a name
// ("রহিম চাচা", "সখিনা বেগম", "করিম শেখ").
const BN_SUFFIX_OK = new Set(['চাচা', 'বেগম', 'শেখ', 'জোবেদা', 'শাহানা'])

// English words that start sentences but are not names.
const EN_STOP = new Set([
  'The', 'A', 'An', 'But', 'And', 'Or', 'If', 'When', 'While', 'After',
  'Before', 'Inside', 'Outside', 'Every', 'One', 'Two', 'Three', 'Now',
  'Then', 'There', 'Here', 'She', 'He', 'It', 'They', 'We', 'You', 'His',
  'Her', 'Their', 'This', 'That', 'These', 'Those', 'What', 'Who', 'How',
  'Garden', 'Meridian', 'Station', 'Library', 'City', 'River', 'House',
])

export function splitSentences(text: string): string[] {
  // Protect abbreviations whose period is not a sentence end ("Mr."
  // would otherwise split "Mr. Thistledown" into two sentences).
  const guarded = text
    .replace(/\b(Mr|Mrs|Ms|Dr|St)\./g, '$1@@@')
    .replace(/\ba\.m\./gi, 'a@@@m@@@')
    .replace(/\bp\.m\./gi, 'p@@@m@@@')
  const out: string[] = []
  const re = /[^।.!?]+[।.!?]+|[^।.!?]+$/g
  let m: RegExpExecArray | null
  while ((m = re.exec(guarded)) !== null) {
    const s = m[0].replace(/@@@/g, '.').trim()
    if (s) out.push(s)
  }
  return out
}

function getBookParas(bookSlug: string): string[] {
  const book = TEXTS[bookSlug]
  if (!book) return []
  const paras: string[] = []
  for (const ch of book.chapters) paras.push(...ch.paras)
  return paras
}

function normalizeBnWord(word: string): string {
  let w = word
  for (const suffix of ['দের', 'ের', 'কে', 'তে']) {
    if (w.length > suffix.length + 2 && w.endsWith(suffix)) {
      w = w.slice(0, -suffix.length)
      break
    }
  }
  // Possessive -র: "রূপার" → "রূপা". Only when the stem ends in া,
  // so real words ending in র (শিশির, সাগর) are left alone; the
  // possessive forms of place words are listed in BN_STOP instead.
  if (w.length >= 4 && w.endsWith('র')) {
    const stem = w.slice(0, -1)
    if (stem.endsWith('া')) {
      w = stem
    }
  }
  // Locative -ে: "ঘাটে" → "ঘাট", "ছাদে" → "ছাদ" (then stopword-filtered).
  if (w.length >= 3 && w.endsWith('ে')) {
    const stem = w.slice(0, -1)
    if (BN_STOP.has(stem)) w = stem
  }
  return w
}

function englishDescriptionFor(bnSentence: string, bookSlug: string): string | null {
  const chapter = PARALLEL_TEXTS.find((c) => c.bookId === bookSlug)
  if (!chapter) return null
  const bnTrim = bnSentence.trim()
  for (const seg of chapter.segments) {
    if (bnTrim.includes(seg.bn.trim()) || seg.bn.trim().includes(bnTrim)) {
      return seg.en
    }
  }
  return null
}

interface Scored {
  name: string
  nameEn: string
  count: number
  score: number
  firstSeen: number
}

/** True when every word of `needle` appears as whole words, in order,
 *  inside `haystack` ("সখিনা" in "সখিনা বেগম", but not "রূপা" in
 *  "রূপালী"). Used for the C12 word-boundary containment check. */
function containsNameWords(haystack: string, needle: string): boolean {
  const h = haystack.split(/\s+/).filter(Boolean)
  const n = needle.split(/\s+/).filter(Boolean)
  if (n.length === 0 || n.length > h.length) return false
  for (let i = 0; i + n.length <= h.length; i++) {
    if (n.every((w, j) => h[i + j] === w)) return true
  }
  return false
}

export function extractCharactersFromText(
  paras: string[],
  bookSlug = '',
  maxCandidates: number = MAX_AUTO_CHARACTERS,
): AutoCharacterCandidate[] {
  const sentences: string[] = []
  for (const p of paras) sentences.push(...splitSentences(p))
  if (sentences.length === 0) return []

  const singleCount = new Map<string, number>()
  const pairCount = new Map<string, number>()
  const firstSeen = new Map<string, number>()
  const enCount = new Map<string, number>()
  const enFirstSeen = new Map<string, number>()
  const enWordCount = new Map<string, number>()

  sentences.forEach((sentence, si) => {
    const bnWords = (sentence.match(BN_RANGE) ?? []).map(normalizeBnWord)
    bnWords.forEach((w) => {
      if (w.length < 3 || BN_STOP.has(w)) return
      singleCount.set(w, (singleCount.get(w) ?? 0) + 1)
      if (!firstSeen.has(w)) firstSeen.set(w, si)
    })
    for (let i = 0; i + 1 < bnWords.length; i++) {
      const a = bnWords[i]
      const b = bnWords[i + 1]
      if (a.length < 2 || b.length < 2) continue
      if (a.endsWith('ে') || b.endsWith('ে')) continue
      if (BN_STOP.has(a)) continue
      if (BN_STOP.has(b) && !BN_SUFFIX_OK.has(b)) continue
      const phrase = `${a} ${b}`
      pairCount.set(phrase, (pairCount.get(phrase) ?? 0) + 1)
      if (!firstSeen.has(phrase)) firstSeen.set(phrase, si)
    }

    // English capitalised phrases, e.g. "Maya Chen", "Mr. Thistledown".
    const enMatches =
      sentence.match(/Mr\.\s+[A-Z][a-z]+|[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?/g) ?? []
    for (const raw of enMatches) {
      const phrase = raw.replace(/\s+/g, ' ').trim()
      const parts = phrase.replace(/^Mr\.\s*/, '').split(' ')
      if (parts.some((p) => EN_STOP.has(p))) continue
      if (phrase === 'Mr') continue
      for (const p of parts) {
        enWordCount.set(p, (enWordCount.get(p) ?? 0) + 1)
      }
      enCount.set(phrase, (enCount.get(phrase) ?? 0) + 1)
      if (!enFirstSeen.has(phrase)) enFirstSeen.set(phrase, si)
    }
  })

  const scored: Scored[] = []

  // Two-word Bengali names first: they are the most specific.
  // C9: a Bengali name has no English form — nameEn stays empty
  // instead of holding the Bengali name (the extractor cannot
  // transliterate, and it never pretends to).
  for (const [phrase, count] of pairCount) {
    if (count < 2) continue
    scored.push({
      name: phrase,
      nameEn: '',
      count,
      score: count * 2,
      firstSeen: firstSeen.get(phrase) ?? 0,
    })
  }
  // Single Bengali names, unless they are mostly just part of a
  // selected two-word name (e.g. "সখিনা" inside "সখিনা বেগম").
  for (const [word, count] of singleCount) {
    if (count < 3) continue
    if (word.endsWith('ে')) continue
    const covering = scored.find(
      (s) => s.name.startsWith(`${word} `) && s.count >= count * 0.5,
    )
    if (covering) continue
    scored.push({
      name: word,
      nameEn: '',
      count,
      score: count,
      firstSeen: firstSeen.get(word) ?? 0,
    })
  }
  // English names. Full names first: a two-word name is promoted even
  // when it appears once in full, if its first word is mentioned often
  // in any form ("Wren Halloway" once + "Wren" six times; "Maya Chen"
  // once + "Maya" once more). The bare first name is then dropped in
  // favour of the full name.
  for (const [phrase, count] of enCount) {
    if (!phrase.includes(' ')) continue
    const first = phrase.replace(/^Mr\.\s*/, '').split(' ')[0]
    const mentions = enWordCount.get(first) ?? 0
    if (count < 2 && mentions < 2) continue
    const effective = Math.max(count, mentions)
    scored.push({
      name: phrase,
      nameEn: phrase,
      count: effective,
      score: effective * 2,
      firstSeen: enFirstSeen.get(phrase) ?? 0,
    })
  }
  for (const [phrase, count] of enCount) {
    if (phrase.includes(' ')) continue
    if (count < 2) continue
    // A single first name that is really part of a fuller name already
    // picked ("Maya" inside "Maya Chen") is dropped in favour of it.
    const covering = scored.find(
      (s) =>
        s.name !== phrase &&
        (s.name.startsWith(`${phrase} `) || s.name.endsWith(` ${phrase}`)) &&
        s.count >= count * 0.5,
    )
    if (covering) continue
    scored.push({
      name: phrase,
      nameEn: phrase,
      count,
      score: count * 2,
      firstSeen: enFirstSeen.get(phrase) ?? 0,
    })
  }

  scored.sort((a, b) => b.score - a.score || b.count - a.count || a.firstSeen - b.firstSeen)

  // Drop a candidate that is fully contained in a stronger one.
  // C12: containment is compared on whole-word boundaries, not
  // substrings — "রূপা" inside "রূপালী" (or "Wren" inside "Wrenfield")
  // is a different name, not a shorter form of the same one.
  const picked: Scored[] = []
  for (const cand of scored) {
    if (picked.length >= maxCandidates) break
    const dominated = picked.some(
      (p) => p.name !== cand.name && containsNameWords(p.name, cand.name) && p.count >= cand.count,
    )
    if (dominated) continue
    picked.push(cand)
  }

  return picked.map((cand, i) => {
    const firstWord = cand.name.split(' ')[0]
    const desc =
      sentences.find((s) => s.includes(cand.name) || s.includes(firstWord)) ?? ''
    const trimmed = desc.length > 280 ? `${desc.slice(0, 277)}…` : desc
    const descriptionEn = BN_CHAR.test(trimmed)
      ? (englishDescriptionFor(trimmed, bookSlug) ?? trimmed)
      : trimmed
    return {
      name: cand.name,
      nameEn: cand.nameEn,
      description: trimmed,
      descriptionEn,
      role: i === 0 ? 'প্রধান' : 'সহায়ক',
      sortOrder: i + 1,
    }
  })
}

/**
 * Auto-extract characters for a book from its saved sample text in
 * src/data/texts.ts. Returns [] when the book has no sample text here —
 * new books whose text is not in texts.ts yet should use
 * extractCharactersFromText() with the pasted text instead.
 */
export function extractCharacters(
  bookSlug: string,
  maxCandidates: number = MAX_AUTO_CHARACTERS,
): AutoCharacterCandidate[] {
  if (!bookSlug) return []
  return extractCharactersFromText(getBookParas(bookSlug), bookSlug, maxCandidates)
}
