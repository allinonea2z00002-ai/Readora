export interface ReadingProgress {
  pct: number
  page: number
  chapter: number
  ts?: number
}

export interface Highlight {
  page: number
  text: string
}

const PROGRESS_KEY = 'readora_progress'
const BOOKMARKS_KEY = 'readora_bookmarks'
const HIGHLIGHTS_PREFIX = 'readora_highlights_'

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // storage full or unavailable — ignore silently
  }
}

export function getProgress(bookId: string): ReadingProgress | null {
  const all = readJson<Record<string, ReadingProgress>>(PROGRESS_KEY, {})
  const p = all[bookId]
  if (!p) return null
  return { pct: p.pct ?? 0, page: p.page ?? 0, chapter: p.chapter ?? 0, ts: p.ts }
}

export function getAllProgress(): Record<string, ReadingProgress> {
  return readJson<Record<string, ReadingProgress>>(PROGRESS_KEY, {})
}

export function setProgress(bookId: string, p: { pct: number; page: number; chapter: number }): void {
  const all = readJson<Record<string, ReadingProgress>>(PROGRESS_KEY, {})
  all[bookId] = { ...p, ts: Date.now() }
  writeJson(PROGRESS_KEY, all)
}

export function getBookmarks(): string[] {
  return readJson<string[]>(BOOKMARKS_KEY, [])
}

export function toggleBookmark(bookId: string): boolean {
  const list = getBookmarks()
  const idx = list.indexOf(bookId)
  if (idx >= 0) {
    list.splice(idx, 1)
    writeJson(BOOKMARKS_KEY, list)
    return false
  }
  list.push(bookId)
  writeJson(BOOKMARKS_KEY, list)
  return true
}

export function isBookmarked(bookId: string): boolean {
  return getBookmarks().includes(bookId)
}

export function getHighlights(bookId: string): Highlight[] {
  return readJson<Highlight[]>(HIGHLIGHTS_PREFIX + bookId, [])
}

export function addHighlight(bookId: string, h: Highlight): void {
  const list = getHighlights(bookId)
  list.push(h)
  writeJson(HIGHLIGHTS_PREFIX + bookId, list)
}

// ---- position bookmarks (chapter + page inside one book) ----
export interface PositionBookmark {
  chapter: number
  page: number
}

const POS_BOOKMARKS_KEY = 'readora_posbookmarks'

export function getPositionBookmarks(bookId: string): PositionBookmark[] {
  const all = readJson<Record<string, PositionBookmark[]>>(POS_BOOKMARKS_KEY, {})
  return all[bookId] ?? []
}

export function isPositionBookmarked(bookId: string, chapter: number, page: number): boolean {
  return getPositionBookmarks(bookId).some((b) => b.chapter === chapter && b.page === page)
}

export function togglePositionBookmark(bookId: string, chapter: number, page: number): boolean {
  const all = readJson<Record<string, PositionBookmark[]>>(POS_BOOKMARKS_KEY, {})
  const list = all[bookId] ?? []
  const idx = list.findIndex((b) => b.chapter === chapter && b.page === page)
  if (idx >= 0) {
    list.splice(idx, 1)
    all[bookId] = list
    writeJson(POS_BOOKMARKS_KEY, all)
    return false
  }
  list.push({ chapter, page })
  all[bookId] = list
  writeJson(POS_BOOKMARKS_KEY, all)
  return true
}
