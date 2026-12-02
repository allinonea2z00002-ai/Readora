import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Book } from '../data/books';
import type { BookText } from '../data/texts';
import { chapterWordTotal, wordsBefore } from '../data/texts';
import { getPositionBookmarks, isPositionBookmarked, togglePositionBookmark } from '../lib/store';
import { useApp } from '../contexts/AppContext';
import { useAuth } from '../contexts/AuthContext';
import {
  HIGHLIGHT_BG,
  HIGHLIGHT_COLORS,
  HIGHLIGHT_SWATCH,
  createHighlight,
  createNote,
  deleteHighlight,
  deleteNote,
  listHighlights,
  listNotes,
} from '../lib/highlights';
import type { Highlight, HighlightColor, Note } from '../lib/highlights';
import QuoteCard from '../components/QuoteCard';
import FocusTimer from '../components/FocusTimer';
import CharacterSheet from '../components/CharacterSheet';
import ReaderChrome from './ReaderChrome';
import InBookSearch from '../components/InBookSearch';
import { searchBookText, type BookTextMatch } from '../lib/bookSearch';
import ParallelReader from '../components/ParallelReader';
import { fetchParallel } from '../lib/parallel';
import type { ParallelSegment } from '../lib/parallel';

export type ReaderMode = 'page' | 'scroll';

export type TextReaderProps = {
  book: Book;
  text: BookText;
  startChapter?: number;
  startPage?: number;
  onProgress?: (pct: number, page: number, chapter: number) => void;
  /** Optional close handler (ReaderPage passes a navigate back to /book/:id). Defaults to history.back(). */
  onClose?: () => void;
  /** Jump target from NotesPage (?chapter=&para=&hl=): paragraph to land on. */
  initialAnchor?: { chapter: number; para: number };
  /** Highlight id to flash after jumping (from NotesPage). */
  focusHighlightId?: string;
};

/** A live text selection inside one paragraph, ready to become a highlight. */
type SelectionInfo = {
  chapter: number;
  para: number;
  start: number;
  end: number;
  text: string;
  top: number;
  left: number;
};

const COLOUR_LABEL_KEY: Record<HighlightColor, string> = {
  yellow: 'hlYellow',
  green: 'hlGreen',
  pink: 'hlPink',
  blue: 'hlBlue',
};

/**
 * Offset of a (container, offset) pair inside a paragraph element's plain
 * text. Handles selections whose boundary sits on a text node (the usual
 * case) or on an element boundary (e.g. at the edge of a <mark>).
 */
function offsetOf(paraEl: HTMLElement, container: Node, offset: number): number {
  let target: Node = container;
  let extra = offset;
  if (container.nodeType === Node.ELEMENT_NODE) {
    const el = container as HTMLElement;
    const child = el.childNodes[offset] ?? null;
    if (child) {
      target = child;
      extra = 0;
    } else {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let last: Text | null = null;
      let n: Text | null;
      while ((n = walker.nextNode() as Text | null)) last = n;
      if (!last) return paraEl.textContent?.length ?? 0;
      target = last;
      extra = last.textContent?.length ?? 0;
    }
  }
  const walker = document.createTreeWalker(paraEl, NodeFilter.SHOW_TEXT);
  let acc = 0;
  let node: Text | null;
  while ((node = walker.nextNode() as Text | null)) {
    if (node === target) return acc + extra;
    acc += node.textContent?.length ?? 0;
  }
  return acc;
}

/** Demo pagination: ~1500 chars per page at 18px, shrinking as the font grows. */
function paginate(paras: string[], fontSize: number): number[][] {
  const target = Math.round(1500 * Math.pow(18 / fontSize, 1.6));
  const pages: number[][] = [];
  let cur: number[] = [];
  let len = 0;
  paras.forEach((p, i) => {
    if (len > 0 && len + p.length > target) {
      pages.push(cur);
      cur = [];
      len = 0;
    }
    cur.push(i);
    len += p.length;
  });
  if (cur.length) pages.push(cur);
  return pages.length ? pages : [[0]];
}

function countWords(s: string): number {
  return s.split(/\s+/).filter(Boolean).length;
}

function readNum(key: string, fallback: number): number {
  try {
    const v = window.localStorage.getItem(key);
    if (v === null) return fallback;
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  } catch {
    return fallback;
  }
}

export default function TextReader({
  book,
  text,
  startChapter = 0,
  startPage = 0,
  onProgress,
  onClose,
  initialAnchor,
  focusHighlightId,
}: TextReaderProps) {
  const { lang, theme, t, toast } = useApp();
  const { user } = useAuth();
  const bn = lang === 'bn';

  const [chapter, setChapter] = useState(() =>
    Math.min(Math.max(0, startChapter), Math.max(0, text.chapters.length - 1)),
  );
  const [page, setPage] = useState(() => Math.max(0, startPage));
  const [fontSize, setFontSize] = useState(() => {
    const v = readNum('rfs', 18);
    return Math.min(30, Math.max(15, v));
  });
  const [lineSpacing, setLineSpacing] = useState(() => {
    const v = readNum('rlh', 1.9);
    return Math.min(2.2, Math.max(1.4, v));
  });
  const [mode, setMode] = useState<ReaderMode>(() => {
    try {
      return window.localStorage.getItem('rmode') === 'scroll' ? 'scroll' : 'page';
    } catch {
      return 'page';
    }
  });
  const [chromeVisible, setChromeVisible] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [bookmarked, setBookmarked] = useState(false);

  // ---- dual-language parallel text (batch 4) ----
  const [parallelOn, setParallelOn] = useState(false);
  const [parallelSegments, setParallelSegments] = useState<ParallelSegment[] | null>(null);

  // ---- highlights + notes (Features 1 + 2) ----
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [notesByHighlight, setNotesByHighlight] = useState<Record<string, Note>>({});
  const [selection, setSelection] = useState<SelectionInfo | null>(null);
  const [selColour, setSelColour] = useState<HighlightColor>('yellow');
  const [noteFormOpen, setNoteFormOpen] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [activeHl, setActiveHl] = useState<Highlight | null>(null);
  const [activeNoteDraft, setActiveNoteDraft] = useState('');
  const [shareTarget, setShareTarget] = useState<{ quote: string } | null>(null);
  const [flashHlId, setFlashHlId] = useState<string | null>(null);
  // ---- in-book search (Batch 2) ----
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<BookTextMatch[]>([]);
  // ---- character sheet (batch 5, feature 2) ----
  const [charSheetOpen, setCharSheetOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [flashPara, setFlashPara] = useState<string | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const chromeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const anchorParaRef = useRef<number>(0);
  const onProgressRef = useRef(onProgress);
  onProgressRef.current = onProgress;

  const chapters = text.chapters;
  const currentChapter = chapters[chapter] ?? chapters[0];
  const totalWords = useMemo(() => chapterWordTotal(text), [text]);

  const pages = useMemo(
    () => paginate(currentChapter.paras, fontSize),
    [currentChapter, fontSize],
  );
  const safePage = Math.min(page, pages.length - 1);

  // ---- progress (same math as the demo) ----
  const pct = useMemo(() => {
    if (!totalWords) return 0;
    if (mode === 'scroll') {
      return 0; // scroll pct is tracked live below
    }
    const before = wordsBefore(text, chapter);
    const upto = pages[safePage] ? pages[safePage][pages[safePage].length - 1] : 0;
    let inCh = 0;
    for (let i = 0; i <= upto && i < currentChapter.paras.length; i++) {
      inCh += countWords(currentChapter.paras[i]);
    }
    return Math.min(1, (before + inCh) / totalWords);
  }, [mode, totalWords, text, chapter, pages, safePage, currentChapter]);

  const [scrollPct, setScrollPct] = useState(0);
  const livePct = mode === 'scroll' ? scrollPct : pct;
  const minutesLeft = Math.max(1, Math.round((totalWords * (1 - livePct)) / 200));

  // ---- chrome auto-hide ----
  const pokeChrome = useCallback(() => {
    setChromeVisible(true);
    if (chromeTimer.current) clearTimeout(chromeTimer.current);
    chromeTimer.current = setTimeout(() => {
      setChromeVisible((v) => {
        if (sheetOpen) return v;
        return false;
      });
    }, 4000);
  }, [sheetOpen]);

  useEffect(() => {
    pokeChrome();
    return () => {
      if (chromeTimer.current) clearTimeout(chromeTimer.current);
    };
  }, [pokeChrome]);

  // ---- bookmark state ----
  useEffect(() => {
    try {
      setBookmarked(isPositionBookmarked(book.id, chapter, safePage));
    } catch {
      setBookmarked(false);
    }
  }, [book.id, chapter, safePage]);

  // ---- dual-language parallel text (batch 4) ----
  useEffect(() => {
    let cancelled = false;
    setParallelOn(false);
    setParallelSegments(null);
    void fetchParallel(book.id, chapter).then((segs) => {
      if (!cancelled) setParallelSegments(segs);
    });
    return () => {
      cancelled = true;
    };
  }, [book.id, chapter]);

  // ---- highlights + notes (Features 1 + 2) ----
  useEffect(() => {
    let cancelled = false;
    const uid = user?.id ?? null;
    void Promise.all([listHighlights(book.id, uid), listNotes(book.id, uid)]).then(
      ([hs, ns]) => {
        if (cancelled) return;
        setHighlights(hs);
        const map: Record<string, Note> = {};
        for (const n of ns) {
          if (n.highlight_id) map[n.highlight_id] = n;
        }
        setNotesByHighlight(map);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [book.id, user?.id]);

  // Jump to a highlight anchor from NotesPage (?chapter=&para=&hl=).
  // Runs once on mount: picks the chapter + page holding the paragraph.
  const anchorAppliedRef = useRef(false);
  useEffect(() => {
    if (anchorAppliedRef.current || !initialAnchor) return;
    anchorAppliedRef.current = true;
    const ch = Math.min(
      Math.max(0, initialAnchor.chapter),
      Math.max(0, chapters.length - 1),
    );
    anchorParaRef.current = initialAnchor.para;
    setChapter(ch);
    const built = paginate(chapters[ch]?.paras ?? [], fontSize);
    for (let i = 0; i < built.length; i++) {
      if (built[i].indexOf(initialAnchor.para) >= 0) {
        setPage(i);
        break;
      }
    }
    if (focusHighlightId) setFlashHlId(focusHighlightId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Flash + scroll to the jumped-to highlight once it is rendered.
  useEffect(() => {
    if (!flashHlId) return;
    const timer = window.setTimeout(() => {
      const el = document.querySelector(
        `[data-hl-id="${flashHlId}"]`,
      ) as HTMLElement | null;
      if (el) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        el.style.outline = '2px solid var(--gold)';
        el.style.outlineOffset = '2px';
        window.setTimeout(() => {
          el.style.outline = '';
          el.style.outlineOffset = '';
        }, 2500);
        setFlashHlId(null);
      }
    }, 150);
    return () => window.clearTimeout(timer);
  }, [flashHlId, highlights, chapter, safePage, mode]);

  // Flash + scroll to the paragraph a search match jumped to.
  useEffect(() => {
    if (!flashPara) return;
    const timer = window.setTimeout(() => {
      const el = document.querySelector(
        `[data-para="${flashPara}"]`,
      ) as HTMLElement | null;
      if (el) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        el.style.outline = '2px solid var(--gold)';
        el.style.outlineOffset = '2px';
        window.setTimeout(() => {
          el.style.outline = '';
          el.style.outlineOffset = '';
        }, 2500);
        setFlashPara(null);
      }
    }, 150);
    return () => window.clearTimeout(timer);
  }, [flashPara, chapter, safePage, mode]);

  // Read the live selection: only single-paragraph selections inside the
  // reader text become highlights (cross-paragraph drags are ignored).
  const handleSelection = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
      setSelection(null);
      return;
    }
    const range = sel.getRangeAt(0);
    const container = contentRef.current;
    if (!container || !container.contains(range.commonAncestorContainer)) {
      setSelection(null);
      return;
    }
    const paraOf = (node: Node): HTMLElement | null => {
      let cur: Node | null = node;
      while (cur && cur !== container) {
        if (cur instanceof HTMLElement && cur.dataset?.para) return cur;
        cur = cur.parentNode;
      }
      return null;
    };
    const paraEl = paraOf(range.startContainer);
    if (!paraEl || paraOf(range.endContainer) !== paraEl) {
      setSelection(null);
      return;
    }
    const parts = (paraEl.dataset.para ?? '0:0').split(':');
    const ch = parseInt(parts[0], 10);
    const pa = parseInt(parts[1], 10);
    if (Number.isNaN(ch) || Number.isNaN(pa)) {
      setSelection(null);
      return;
    }
    const start = offsetOf(paraEl, range.startContainer, range.startOffset);
    const end = offsetOf(paraEl, range.endContainer, range.endOffset);
    const text = range.toString();
    if (end <= start || !text.trim()) {
      setSelection(null);
      return;
    }
    const rect = range.getBoundingClientRect();
    setSelection({
      chapter: ch,
      para: pa,
      start,
      end,
      text,
      top: rect.top,
      left: rect.left,
    });
    setNoteFormOpen(false);
    setNoteDraft('');
  }, []);

  const clearSelectionRanges = useCallback(() => {
    try {
      window.getSelection()?.removeAllRanges();
    } catch {
      /* ignore */
    }
    setSelection(null);
    setNoteFormOpen(false);
    setNoteDraft('');
  }, []);

  const saveHighlight = useCallback(
    async (withNote: boolean) => {
      if (!selection) return;
      const uid = user?.id ?? null;
      const h = await createHighlight(
        {
          book_id: book.id,
          chapter: selection.chapter,
          para: selection.para,
          start: selection.start,
          end: selection.end,
          text: selection.text,
          colour: selColour,
        },
        uid,
      );
      if (withNote && noteDraft.trim()) {
        const n = await createNote(
          { book_id: book.id, highlight_id: h.id, text: noteDraft.trim() },
          uid,
        );
        setNotesByHighlight((prev) => ({ ...prev, [h.id]: n }));
        toast(t('noteSaved'));
      } else {
        toast(t('hlSaved'));
      }
      setHighlights((prev) => [...prev, h]);
      clearSelectionRanges();
    },
    [selection, selColour, noteDraft, book.id, user?.id, t, toast, clearSelectionRanges],
  );

  const saveActiveNote = useCallback(async () => {
    if (!activeHl || !activeNoteDraft.trim()) return;
    const uid = user?.id ?? null;
    const n = await createNote(
      { book_id: book.id, highlight_id: activeHl.id, text: activeNoteDraft.trim() },
      uid,
    );
    setNotesByHighlight((prev) => ({ ...prev, [activeHl.id]: n }));
    setActiveNoteDraft('');
    toast(t('noteSaved'));
  }, [activeHl, activeNoteDraft, book.id, user?.id, t, toast]);

  const deleteActiveHighlight = useCallback(async () => {
    if (!activeHl) return;
    await deleteHighlight(activeHl.id, user?.id ?? null);
    setHighlights((prev) => prev.filter((h) => h.id !== activeHl.id));
    setNotesByHighlight((prev) => {
      const next = { ...prev };
      delete next[activeHl.id];
      return next;
    });
    setActiveHl(null);
    toast(t('hlDeleted'));
  }, [activeHl, user?.id, t, toast]);

  const deleteActiveNote = useCallback(async () => {
    if (!activeHl) return;
    const n = notesByHighlight[activeHl.id];
    if (!n) return;
    await deleteNote(n.id, user?.id ?? null);
    setNotesByHighlight((prev) => {
      const next = { ...prev };
      delete next[activeHl.id];
      return next;
    });
    toast(t('noteDeleted'));
  }, [activeHl, notesByHighlight, user?.id, t, toast]);

  // Split one paragraph's text into plain runs + <mark> runs for its highlights.
  const renderParaText = useCallback(
    (ci: number, pi: number, paraText: string) => {
      const hs = highlights
        .filter((h) => h.chapter === ci && h.para === pi)
        .sort((a, b) => a.start - b.start || a.end - b.end);
      if (!hs.length) return paraText;
      const nodes: React.ReactNode[] = [];
      let pos = 0;
      hs.forEach((h, idx) => {
        const s = Math.min(Math.max(h.start, pos), paraText.length);
        const e = Math.min(Math.max(h.end, s), paraText.length);
        if (s > pos) nodes.push(paraText.slice(pos, s));
        if (e > s) {
          nodes.push(
            <mark
              key={`${h.id}-${idx}`}
              data-hl-id={h.id}
              onClick={(ev) => {
                ev.stopPropagation();
                setActiveHl(h);
                setActiveNoteDraft('');
              }}
              style={{
                background: HIGHLIGHT_BG[h.colour],
                color: 'inherit',
                borderRadius: 3,
                padding: '0 1px',
                cursor: 'pointer',
              }}
            >
              {paraText.slice(s, e)}
            </mark>,
          );
        }
        pos = Math.max(pos, e);
      });
      if (pos < paraText.length) nodes.push(paraText.slice(pos));
      return nodes;
    },
    [highlights],
  );

  // ---- report progress ----
  useEffect(() => {
    onProgressRef.current?.(livePct, safePage, chapter);
  }, [livePct, safePage, chapter]);

  // ---- page navigation (page mode) ----
  const gotoPage = useCallback(
    (p: number) => {
      if (p < 0) {
        if (chapter > 0) {
          setChapter(chapter - 1);
          setPage(Number.MAX_SAFE_INTEGER);
        }
        return;
      }
      if (p >= pages.length) {
        if (chapter < chapters.length - 1) {
          setChapter(chapter + 1);
          setPage(0);
        } else {
          setPage(pages.length - 1);
        }
        return;
      }
      setPage(p);
    },
    [chapter, chapters.length, pages.length],
  );

  // Clamp the page when the chapter changes (e.g. going to the last page of the previous chapter).
  useEffect(() => {
    if (page >= pages.length) setPage(pages.length - 1);
  }, [page, pages.length]);

  // Restore scroll position when entering scroll mode.
  useEffect(() => {
    if (mode !== 'scroll') return;
    const sc = scrollRef.current;
    if (!sc) return;
    requestAnimationFrame(() => {
      const el = sc.querySelector(
        `[data-para="${chapter}:${anchorParaRef.current}"]`,
      ) as HTMLElement | null;
      if (el) {
        sc.scrollTop = Math.max(0, el.offsetTop - 90);
      } else if (livePct > 0) {
        sc.scrollTop = livePct * (sc.scrollHeight - sc.clientHeight);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const scrollByPage = useCallback((dir: number) => {
    const sc = scrollRef.current;
    if (!sc) return;
    sc.scrollBy({ top: dir * sc.clientHeight * 0.85, behavior: 'smooth' });
  }, []);

  const handlePrev = useCallback(() => {
    pokeChrome();
    setSelection(null);
    if (mode === 'page') gotoPage(safePage - 1);
    else scrollByPage(-1);
  }, [mode, gotoPage, safePage, scrollByPage, pokeChrome]);

  const handleNext = useCallback(() => {
    pokeChrome();
    setSelection(null);
    if (mode === 'page') gotoPage(safePage + 1);
    else scrollByPage(1);
  }, [mode, gotoPage, safePage, scrollByPage, pokeChrome]);

  // ---- in-book search (Batch 2): whole sample text, jump via
  // paginate + data-para anchor + gold flash (same as the NotesPage
  // anchor jump above).
  const handleSearch = useCallback((query: string) => {
    setSearching(true);
    // searchBookText is synchronous; yield one frame so the spinner paints.
    window.setTimeout(() => {
      setSearchResults(searchBookText(text, query));
      setSearching(false);
    }, 0);
  }, [text]);

  const jumpToMatch = useCallback((m: BookTextMatch) => {
    setSearchOpen(false);
    const ch = Math.min(Math.max(0, m.chapter), Math.max(0, chapters.length - 1));
    anchorParaRef.current = m.para;
    setChapter(ch);
    const built = paginate(chapters[ch]?.paras ?? [], fontSize);
    for (let i = 0; i < built.length; i++) {
      if (built[i].indexOf(m.para) >= 0) {
        setPage(i);
        break;
      }
    }
    setFlashPara(`${ch}:${m.para}`);
  }, [chapters, fontSize]);

  // ---- keyboard navigation ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [handleNext, handlePrev]);

  // ---- scroll-mode tracking ----
  const scrollTick = useRef(false);
  const handleScroll = useCallback(() => {
    if (scrollTick.current) return;
    scrollTick.current = true;
    window.setTimeout(() => {
      scrollTick.current = false;
      const sc = scrollRef.current;
      if (!sc) return;
      if (sc.scrollHeight > sc.clientHeight) {
        setScrollPct(Math.min(1, sc.scrollTop / (sc.scrollHeight - sc.clientHeight)));
      }
      const paras = sc.querySelectorAll('[data-para]');
      for (let i = 0; i < paras.length; i++) {
        const r = paras[i].getBoundingClientRect();
        if (r.bottom > 110) {
          const parts = (paras[i].getAttribute('data-para') ?? '0:0').split(':');
          const ch = parseInt(parts[0], 10);
          const pa = parseInt(parts[1], 10);
          if (!Number.isNaN(ch) && !Number.isNaN(pa)) {
            setChapter(ch);
            anchorParaRef.current = pa;
          }
          break;
        }
      }
    }, 160);
  }, []);

  // ---- settings ----
  const changeFontSize = (v: number) => {
    const anchor = pages[safePage] ? pages[safePage][0] : 0;
    anchorParaRef.current = anchor;
    setFontSize(v);
    try {
      window.localStorage.setItem('rfs', String(v));
    } catch {
      /* ignore */
    }
    // Re-anchor to the same paragraph after re-pagination.
    window.setTimeout(() => {
      const rebuilt = paginate(currentChapter.paras, v);
      for (let i = 0; i < rebuilt.length; i++) {
        if (rebuilt[i].indexOf(anchor) >= 0) {
          setPage(i);
          break;
        }
      }
    }, 0);
  };

  const changeLineSpacing = (v: number) => {
    setLineSpacing(v);
    try {
      window.localStorage.setItem('rlh', String(v));
    } catch {
      /* ignore */
    }
  };

  const changeMode = (m: ReaderMode) => {
    if (m === mode) return;
    setSelection(null);
    if (mode === 'page' && pages[safePage]) {
      anchorParaRef.current = pages[safePage][0];
    }
    setMode(m);
    try {
      window.localStorage.setItem('rmode', m);
    } catch {
      /* ignore */
    }
    pokeChrome();
  };

  const goToChapter = (idx: number) => {
    setChapter(idx);
    setPage(0);
    setSelection(null);
    anchorParaRef.current = 0;
    setSheetOpen(false);
    pokeChrome();
  };

  const toggleBookmarkAt = () => {
    try {
      togglePositionBookmark(book.id, chapter, safePage);
      setBookmarked(isPositionBookmarked(book.id, chapter, safePage));
    } catch {
      /* ignore */
    }
    pokeChrome();
  };

  // Position bookmarks for this book (chapter + page).
  type StoredBookmark = { chapter: number; page: number };
  const myBookmarks: StoredBookmark[] = (() => {
    try {
      return getPositionBookmarks(book.id);
    } catch {
      return [];
    }
  })();

  const pageLabel =
    mode === 'page'
      ? `${currentChapter.title} · ${bn ? 'পৃষ্ঠা' : 'Page'} ${safePage + 1}/${pages.length}`
      : currentChapter.title;
  const minutesLabel = bn
    ? `আর ${minutesLeft} মিনিট`
    : `${minutesLeft} min left`;

  const textStyle: React.CSSProperties = {
    fontSize: `${fontSize}px`,
    lineHeight: lineSpacing,
  };

  // Per-theme reader typography: editorial = serif magazine column with
  // gold chapter rules; minimal = flat sans body, square chrome;
  // library = light-green page, compact sans headings; ivory = default
  // serif paper.
  const bodyFontCls = theme === 'minimal' ? 'font-sans' : 'font-serif'
  const colCls =
    theme === 'editorial' || theme === 'minimal'
      ? 'mx-auto max-w-2xl px-5 pt-20 pb-28'
      : 'mx-auto max-w-3xl px-5 pt-20 pb-28'
  const chHeadCls =
    theme === 'editorial'
      ? 'text-center font-bold mb-2 font-serif'
      : theme === 'minimal' || theme === 'library'
        ? 'text-center font-bold mb-6'
        : 'text-center font-bold mb-6'
  const sheetCls =
    theme === 'editorial'
      ? 'w-full max-w-3xl max-h-[80dvh] overflow-y-auto rounded-t-3xl border border-[#e6d9ba] bg-[#fffaf0] p-5 shadow-[0_14px_34px_rgba(90,70,25,0.18)]'
      : theme === 'minimal'
        ? 'w-full max-w-3xl max-h-[80dvh] overflow-y-auto rounded-t-2xl border border-line bg-white p-5'
        : theme === 'library'
          ? 'w-full max-w-3xl max-h-[80dvh] overflow-y-auto rounded-t-2xl border border-line bg-[#f6f9f6] p-5'
          : 'w-full max-w-3xl max-h-[80dvh] overflow-y-auto rounded-t-3xl bg-bg border border-line shadow-card p-5'

  // Selection popup placement (fixed, near the selected text).
  const popupH = noteFormOpen ? 272 : 176;
  let popupTop = 0;
  let popupLeft = 8;
  if (selection) {
    popupTop = selection.top + 28;
    if (popupTop + popupH > window.innerHeight - 12) {
      popupTop = Math.max(64, selection.top - popupH - 8);
    }
    popupLeft = Math.max(8, Math.min(window.innerWidth - 296, selection.left));
  }

  return (
    <div className="min-h-dvh bg-readerbg text-readerink">
      <ReaderChrome
        title={book.title}
        pct={livePct}
        pageLabel={pageLabel}
        minutesLeft={minutesLabel}
        onPrev={handlePrev}
        onNext={handleNext}
        onClose={() => {
          if (onClose) onClose();
          else window.history.back();
        }}
        onToggleBookmark={toggleBookmarkAt}
        bookmarked={bookmarked}
        onOpenSettings={() => {
          setSheetOpen((o) => !o);
          pokeChrome();
        }}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenCharacters={() => setCharSheetOpen(true)}
        visible={chromeVisible}
        canPrev={!(mode === 'page' && chapter === 0 && safePage === 0)}
      />

      <FocusTimer
        bookId={book.id}
        userId={user?.id ?? null}
        onSessionEnd={() => toast(t('focusDone'))}
      />

      <div
        ref={contentRef}
        className={colCls}
        onMouseUp={handleSelection}
        onTouchEnd={handleSelection}
        onDoubleClick={(e) => {
          const t = e.target as HTMLElement;
          if (t.closest('.r-chrome, button, input, a')) return;
          setChromeVisible((v) => !v);
          pokeChrome();
        }}
        onClick={pokeChrome}
      >
        {parallelOn && parallelSegments ? (
          <ParallelReader
            segments={parallelSegments}
            fontSize={fontSize}
            lineSpacing={lineSpacing}
            onShowBengaliOnly={() => setParallelOn(false)}
          />
        ) : (
          <>
            {parallelSegments && (
              <div className="mb-5 flex justify-center">
                <button
                  type="button"
                  onClick={() => setParallelOn(true)}
                  className="btn-ghost !py-2 !text-xs"
                >
                  {t('parallelShow')}
                </button>
              </div>
            )}
            {mode === 'page' ? (
          <div className={bodyFontCls}>
            {safePage === 0 && (
              <>
                <h2 className={chHeadCls} style={{ fontSize: `${fontSize + 6}px` }}>
                  {currentChapter.title}
                </h2>
                {theme === 'editorial' && (
                  <div className="mx-auto mb-6 h-px w-24 bg-gold/60" aria-hidden="true" />
                )}
              </>
            )}
            <div style={textStyle} className="space-y-5 text-justify">
              {(pages[safePage] ?? []).map((i) => (
                <p key={i} data-para={`${chapter}:${i}`}>
                  {renderParaText(chapter, i, currentChapter.paras[i])}
                </p>
              ))}
            </div>
            {safePage === pages.length - 1 && (
              <p className="text-center mt-10 opacity-60 tracking-widest">✦ ✦ ✦</p>
            )}
            {/* Tap zones */}
            <button
              type="button"
              aria-label="Previous page"
              onClick={handlePrev}
              className="fixed left-0 top-0 bottom-0 w-14 z-10"
            />
            <button
              type="button"
              aria-label="Next page"
              onClick={handleNext}
              className="fixed right-0 top-0 bottom-0 w-14 z-10"
            />
          </div>
        ) : (
          <div
            ref={scrollRef}
            onScroll={handleScroll}
            className={`${bodyFontCls} overflow-y-auto`}
            style={{ maxHeight: 'calc(100dvh - 160px)' }}
          >
            <div style={textStyle} className="space-y-5 text-justify pr-1">
              {chapters.map((c, ci) => (
                <div key={ci}>
                  <h2
                    data-chhead={ci}
                    className={chHeadCls + ' mt-8 first:mt-0'}
                    style={{ fontSize: `${fontSize + 6}px` }}
                  >
                    {c.title}
                  </h2>
                  {theme === 'editorial' && (
                    <div className="mx-auto mb-6 h-px w-24 bg-gold/60" aria-hidden="true" />
                  )}
                  {c.paras.map((p, pi) => (
                    <p key={pi} data-para={`${ci}:${pi}`}>
                      {renderParaText(ci, pi, p)}
                    </p>
                  ))}
                  <p className="text-center mt-8 opacity-60 tracking-widest">✦ ✦ ✦</p>
                </div>
              ))}
            </div>
          </div>
            )}
          </>
        )}
      </div>

      {/* Selection popup: highlight / note / share */}
      {selection && (
        <div
          className="fixed z-[60] w-72 rounded-2xl border border-line bg-glass p-3 shadow-card backdrop-blur"
          style={{ top: popupTop, left: popupLeft }}
          role="dialog"
          aria-label={t('hlAdd')}
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="line-clamp-1 min-w-0 flex-1 text-xs font-semibold text-mut">
              {selection.text}
            </span>
            <button
              type="button"
              onClick={clearSelectionRanges}
              aria-label={t('close')}
              className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-ink hover:bg-chip"
            >
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <div className="mb-3 flex items-center gap-2" role="group" aria-label={t('hlAdd')}>
            {HIGHLIGHT_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={t(COLOUR_LABEL_KEY[c])}
                aria-pressed={selColour === c}
                onClick={() => setSelColour(c)}
                className={`h-7 w-7 rounded-full border-2 transition-transform ${selColour === c ? 'scale-110 border-ink' : 'border-transparent'}`}
                style={{ background: HIGHLIGHT_SWATCH[c] }}
              />
            ))}
          </div>
          {noteFormOpen ? (
            <>
              <textarea
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                rows={3}
                placeholder={t('notePh')}
                className="input mb-2 resize-none"
                autoFocus
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void saveHighlight(true)}
                  className="btn-primary flex-1 !py-2 !text-xs"
                >
                  {t('save')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNoteFormOpen(false);
                    setNoteDraft('');
                  }}
                  className="btn-ghost flex-1 !py-2 !text-xs"
                >
                  {t('cancel')}
                </button>
              </div>
            </>
          ) : (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void saveHighlight(false)}
                className="btn-primary flex-1 !py-2 !text-xs"
              >
                {t('hlAdd')}
              </button>
              <button
                type="button"
                onClick={() => setNoteFormOpen(true)}
                className="btn-ghost flex-1 !py-2 !text-xs"
              >
                {t('addNote')}
              </button>
              <button
                type="button"
                onClick={() => setShareTarget({ quote: selection.text })}
                aria-label={t('qcShareQuote')}
                className="btn-ghost !px-2.5 !py-2"
              >
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="18" cy="5" r="3" />
                  <circle cx="6" cy="12" r="3" />
                  <circle cx="18" cy="19" r="3" />
                  <path d="M8.6 10.6l6.8-4.2M8.6 13.4l6.8 4.2" />
                </svg>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Tapped highlight: its note + share + delete */}
      {activeHl && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40"
          onClick={() => setActiveHl(null)}
        >
          <div
            className="card m-3 w-full max-w-lg p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <blockquote
              className="rounded-xl px-3 py-2 font-serif text-[15px] leading-relaxed text-ink"
              style={{ background: HIGHLIGHT_BG[activeHl.colour] }}
            >
              {activeHl.text}
            </blockquote>
            {notesByHighlight[activeHl.id] ? (
              <div className="mt-3">
                <p className="rounded-xl bg-chip px-3 py-2 text-sm text-ink2">
                  {notesByHighlight[activeHl.id].text}
                </p>
                <button
                  type="button"
                  onClick={() => void deleteActiveNote()}
                  className="mt-2 text-xs font-semibold text-mut underline"
                >
                  {t('noteDelete')}
                </button>
              </div>
            ) : (
              <div className="mt-3">
                <textarea
                  value={activeNoteDraft}
                  onChange={(e) => setActiveNoteDraft(e.target.value)}
                  rows={2}
                  placeholder={t('notePh')}
                  className="input resize-none"
                />
                <button
                  type="button"
                  onClick={() => void saveActiveNote()}
                  disabled={!activeNoteDraft.trim()}
                  className="btn-ghost mt-2 !py-1.5 !text-xs disabled:opacity-40"
                >
                  {t('addNote')}
                </button>
              </div>
            )}
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setShareTarget({ quote: activeHl.text })}
                className="btn-primary flex-1 !py-2 !text-xs"
              >
                {t('qcShareQuote')}
              </button>
              <button
                type="button"
                onClick={() => void deleteActiveHighlight()}
                className="btn-ghost flex-1 !py-2 !text-xs"
              >
                {t('hlDelete')}
              </button>
              <button
                type="button"
                onClick={() => setActiveHl(null)}
                className="btn-ghost !py-2 !text-xs"
              >
                {t('close')}
              </button>
            </div>
          </div>
        </div>
      )}

      {shareTarget && (
        <QuoteCard
          quote={shareTarget.quote}
          title={book.title}
          author={book.author}
          onClose={() => setShareTarget(null)}
        />
      )}

      {/* Settings sheet */}
      {sheetOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" onClick={() => setSheetOpen(false)}>
          <div
            className={sheetCls}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-bold text-ink text-lg mb-4">
              {bn ? 'পাঠকের সেটিংস' : 'Reader settings'}
            </h3>

            <label className="block text-sm text-mut mb-2">
              {bn ? 'পড়ার ধরন' : 'Reading mode'}
            </label>
            <div className="flex rounded-xl overflow-hidden border border-line mb-5">
              <button
                type="button"
                onClick={() => changeMode('page')}
                className={`flex-1 py-2.5 text-sm font-semibold ${mode === 'page' ? 'bg-acc text-white' : 'bg-input text-ink'}`}
              >
                {bn ? 'পৃষ্ঠা' : 'Page'}
              </button>
              <button
                type="button"
                onClick={() => changeMode('scroll')}
                className={`flex-1 py-2.5 text-sm font-semibold ${mode === 'scroll' ? 'bg-acc text-white' : 'bg-input text-ink'}`}
              >
                {bn ? 'স্ক্রল' : 'Scroll'}
              </button>
            </div>

            <label className="flex justify-between text-sm text-mut mb-1">
              <span>{bn ? 'ফন্টের আকার' : 'Font size'}</span>
              <b className="text-ink">{fontSize}px</b>
            </label>
            <input
              type="range"
              min={15}
              max={30}
              step={1}
              value={fontSize}
              onChange={(e) => changeFontSize(Number(e.target.value))}
              className="w-full mb-4 accent-[var(--acc)]"
              aria-label={bn ? 'ফন্টের আকার' : 'Font size'}
            />

            <label className="flex justify-between text-sm text-mut mb-1">
              <span>{bn ? 'লাইনের ফাঁকা' : 'Line spacing'}</span>
              <b className="text-ink">{lineSpacing.toFixed(1)}</b>
            </label>
            <input
              type="range"
              min={1.4}
              max={2.2}
              step={0.1}
              value={lineSpacing}
              onChange={(e) => changeLineSpacing(Number(e.target.value))}
              className="w-full mb-5 accent-[var(--acc)]"
              aria-label={bn ? 'লাইনের ফাঁকা' : 'Line spacing'}
            />

            <label className="block text-sm text-mut mb-2">
              {bn ? 'সূচিপত্র' : 'Contents'}
            </label>
            <div className="space-y-1 mb-5">
              {chapters.map((c, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => goToChapter(i)}
                  className={`w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm ${i === chapter ? 'bg-chip font-semibold text-ink' : 'text-ink2 hover:bg-chip'}`}
                >
                  <span className="truncate">{c.title}</span>
                  <small className="text-mut shrink-0">
                    {bn ? `অধ্যায় ${i + 1}` : `Chapter ${i + 1}`}
                  </small>
                </button>
              ))}
            </div>

            <label className="block text-sm text-mut mb-2">
              {bn ? 'আমার বুকমার্ক' : 'Your bookmarks'}
            </label>
            {myBookmarks.length ? (
              <div className="space-y-1 mb-4">
                {myBookmarks.map((b, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      setChapter(b.chapter);
                      setPage(b.page);
                      setSheetOpen(false);
                      pokeChrome();
                    }}
                    className="w-full flex items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left text-sm text-ink2 hover:bg-chip"
                  >
                    <span className="truncate">
                      {chapters[b.chapter]?.title ?? ''}
                    </span>
                    <small className="text-mut shrink-0">
                      {bn ? `পৃষ্ঠা ${b.page + 1}` : `Page ${b.page + 1}`}
                    </small>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-sm text-mut mb-4">
                {bn ? 'এই বইয়ে এখনো কোনো বুকমার্ক নেই।' : 'No bookmarks in this book yet.'}
              </p>
            )}

            <button
              type="button"
              onClick={() => setSheetOpen(false)}
              className="w-full py-2.5 rounded-xl border border-line text-ink font-semibold"
            >
              OK
            </button>
          </div>
        </div>
      )}

      {searchOpen && (
        <InBookSearch
          onSearch={handleSearch}
          results={searchResults}
          searching={searching}
          onJump={jumpToMatch}
          onClose={() => setSearchOpen(false)}
        />
      )}

      <CharacterSheet
        bookId={book.id}
        open={charSheetOpen}
        onClose={() => setCharSheetOpen(false)}
      />
    </div>
  );
}
