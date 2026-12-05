import { useCallback, useEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, TouchEvent as ReactTouchEvent } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { useApp } from '../contexts/AppContext';
import ReaderChrome from './ReaderChrome';
import InBookSearch from '../components/InBookSearch';
import { searchPdf, type PdfMatch } from '../lib/bookSearch';
import { extractPdfText, searchExtractedText, type ExtractedPage } from '../lib/pdfText';

pdfjsLib.GlobalWorkerOptions.workerSrc = PdfWorker;

export type PdfReaderProps = {
  fileUrl: string;
  /** 1-based page to open on (resume position from ReaderPage). */
  startPage?: number;
  onProgress?: (page: number, total: number) => void;
  onClose?: () => void;
};

/** Reading mode: 'page' = one page at a time (default), 'scroll' = one
 *  continuous vertical scroll of page bitmaps, 'text' = reflowed text
 *  ("লেখা": pdf.js getTextContent cleaned up by src/lib/pdfText.ts —
 *  pre-base vowel reorder, fake-space removal, paragraph grouping —
 *  rendered as flowing HTML at a chosen font size). Persisted in
 *  localStorage.
 *
 *  Text mode became possible in Dec 2026 when the book's PDF was
 *  rebuilt with a correct ToUnicode map (the old file's ligature
 *  glyphs mapped to U+0000, so words like টেকনাফ could never be
 *  recovered). Accuracy on this book is ~95% of words; the known
 *  wart is a few glued word pairs at word-final conjuncts
 *  (e.g. "বৃদ্ধচাচা"). Search runs on the same cleaned text, never
 *  on the raw pdf.js items. */
type ReadMode = 'page' | 'scroll' | 'text';
const MODE_KEY = 'readora_pdf_read_mode';
const ZOOM_KEY = 'readora_pdf_zoom';

function readStoredMode(): ReadMode {
  try {
    const v = window.localStorage.getItem(MODE_KEY);
    return v === 'scroll' || v === 'text' ? v : 'page';
  } catch {
    return 'page';
  }
}

/** Read a number from localStorage (same helper TextReader uses for
 *  the shared 'rfs' font-size key). */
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

/** Bitmap render scale: the PDF is rendered at zoom × the phone's
 *  pixel density (at least 2×), so text stays crisp at every zoom —
 *  zooming out used to render at a flat 2×zoom, which on a dense phone
 *  screen is fewer pixels than the screen shows, so the text looked
 *  blurry. Capped at 4× so a zoomed-in page never turns into a giant
 *  bitmap that eats memory. */
function renderScale(zoom: number): number {
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  return Math.min(zoom * Math.max(2, dpr), 4);
}

/** Render one PDF page to an off-screen canvas and hand the finished
 *  bitmap back. The visible canvas is only touched once the bitmap is
 *  complete (drawImage), so the old page stays visible while the new
 *  one renders — never a blank flash or a stretched stale bitmap.
 *  Returns a promise that resolves to the bitmap (null when cancelled
 *  or failed) plus a cancel() that stops the render. */
function renderPageBitmap(
  doc: pdfjsLib.PDFDocumentProxy,
  pageNum: number,
  scale: number,
): { promise: Promise<HTMLCanvasElement | null>; cancel: () => void } {
  const off = document.createElement('canvas');
  let cancelled = false;
  let task: pdfjsLib.RenderTask | null = null;
  const promise = doc
    .getPage(pageNum)
    .then((pdfPage) => {
      if (cancelled) return null;
      const viewport = pdfPage.getViewport({ scale });
      const ctx = off.getContext('2d');
      if (!ctx) return null;
      off.width = viewport.width;
      off.height = viewport.height;
      task = pdfPage.render({ canvasContext: ctx, viewport });
      return task.promise.then(() => (cancelled ? null : off)).catch(() => null);
    })
    .catch(() => null);
  return {
    promise,
    cancel: () => {
      cancelled = true;
      if (task) task.cancel();
    },
  };
}

/** Paint a finished bitmap onto a visible canvas in one synchronous
 *  step (drawImage) — the swap itself never shows a half-drawn page. */
function blitBitmap(canvas: HTMLCanvasElement, bmp: HTMLCanvasElement) {
  canvas.width = bmp.width;
  canvas.height = bmp.height;
  const ctx = canvas.getContext('2d');
  if (ctx) ctx.drawImage(bmp, 0, 0);
}

type Turn = { to: number; dir: 'next' | 'prev'; ready: boolean };

export default function PdfReader({ fileUrl, startPage, onProgress, onClose }: PdfReaderProps) {
  const { lang, theme, t, toast } = useApp();
  const bn = lang === 'bn';

  // Per-theme PDF controls: editorial = warm cream buttons; minimal = flat
  // white; library = compact light-green; ivory = default glass.
  const ctrlBtnCls =
    theme === 'editorial'
      ? 'w-8 h-8 shrink-0 rounded-xl border border-[#e6d9ba] bg-[#fffaf0] text-ink disabled:opacity-30'
      : theme === 'minimal'
        ? 'w-8 h-8 shrink-0 rounded-lg border border-line bg-white text-ink disabled:opacity-30'
        : theme === 'library'
          ? 'w-8 h-8 shrink-0 rounded-lg border border-line bg-[#f6f9f6] text-ink disabled:opacity-30'
          : 'w-8 h-8 shrink-0 rounded-xl border border-line bg-glass text-ink disabled:opacity-30'
  const pageInputCls =
    theme === 'editorial'
      ? 'w-12 shrink-0 rounded-lg border border-[#e6d9ba] bg-[#fffaf0] px-1 py-1.5 text-center text-ink'
      : theme === 'minimal'
        ? 'w-12 shrink-0 rounded-lg border border-line bg-white px-1 py-1.5 text-center text-ink'
        : 'w-12 shrink-0 rounded-lg border border-line bg-input px-1 py-1.5 text-center text-ink'

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const turnCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const docRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const onProgressRef = useRef(onProgress);
  onProgressRef.current = onProgress;
  const startPageRef = useRef(startPage ?? 1);
  startPageRef.current = startPage ?? 1;

  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(() => Math.max(1, startPage ?? 1));
  // Page/scroll zoom, persisted like the mode and the text-mode font
  // size — a refresh used to reset it to 100% every time.
  const [zoom, setZoom] = useState(() => {
    const v = readNum(ZOOM_KEY, 1);
    return Math.min(2, Math.max(0.5, v));
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chromeVisible, setChromeVisible] = useState(true);
  const chromeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // ---- in-book search (Batch 2) ----
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<PdfMatch[]>([]);
  const [searching, setSearching] = useState(false);

  // ---- reading mode: 'page' (default), 'scroll' or 'text', persisted ----
  const [mode, setMode] = useState<ReadMode>(readStoredMode);

  // ---- text ("লেখা") mode ----
  // Extracted pages, cached in a ref so search and jump can use them
  // without waiting on state. Extraction runs lazily on first entry
  // into text mode (or on the first search) and takes ~2 s for a
  // 53-page book; the progress bar shows it.
  const textPagesRef = useRef<ExtractedPage[] | null>(null);
  const textExtractingRef = useRef(false);
  const [textPages, setTextPages] = useState<ExtractedPage[] | null>(null);
  const [textExtracting, setTextExtracting] = useState(false);
  const [textProgress, setTextProgress] = useState(0);
  // True when the PDF yielded no text AND no images at all (a scanned
  // book with no extractable content) — text mode then shows a notice
  // with a way back to page mode instead of a blank screen.
  const [textEmpty, setTextEmpty] = useState(false);
  // Font size for text mode, shared with TextReader via the 'rfs'
  // localStorage key (15–30 px, default 18). The bottom-bar −/+ row
  // controls THIS in text mode (fixed width, reflow — no panning),
  // and the bitmap zoom in page/scroll modes.
  const [fontSize, setFontSize] = useState(() => {
    const v = readNum('rfs', 18);
    return Math.min(30, Math.max(15, v));
  });
  // Section wrappers per PDF page (data-page), for scroll tracking
  // and for jumping to a page / search match.
  const textWrapRefs = useRef(new Map<number, HTMLDivElement>());
  // The paragraph a search jump landed on — flashed briefly so the
  // eye finds it. { page, block index within that page }.
  const [flashPara, setFlashPara] = useState<{ page: number; para: number } | null>(null);

  // ---- page-turn crossfade (page mode) ----
  // The old turn felt abrupt because the wrapper remounted per page
  // (key={page}): the outgoing page vanished instantly and the new
  // canvas started blank until its render finished. Now the main canvas
  // keeps showing the old page while the target page renders into an
  // overlay canvas; the overlay then fades/slides in OVER the old page
  // (~300 ms) and only on animation end is its bitmap painted onto the
  // main canvas and the page committed. Rapid turns settle the
  // in-flight turn first, so taps never stack up.
  const [turn, setTurn] = useState<Turn | null>(null);
  const turnRef = useRef<Turn | null>(null);
  useEffect(() => {
    turnRef.current = turn;
  }, [turn]);
  // What the main canvas currently shows — a re-render is skipped when
  // it already matches the page + zoom (e.g. just committed from a
  // turn, whose bitmap was painted there directly).
  const paintedRef = useRef<{ page: number; zoom: number } | null>(null);
  // The zoom the main canvas actually displays. The wrapper's width
  // follows this, not the target zoom, so a zoom change never stretches
  // the stale bitmap while the new one renders — width and bitmap swap
  // together when the render lands.
  const [shownZoom, setShownZoom] = useState(1);
  const zoomRef = useRef(zoom);
  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);
  const pageRef = useRef(page);
  pageRef.current = page;

  /** Paint the finished turn bitmap onto the main canvas and commit
   *  the page. No-op when the turn never rendered (its canvas is
   *  empty) — the main render effect then draws the page fresh. */
  const commitTurn = useCallback(() => {
    const t = turnRef.current;
    if (!t || !t.ready) return;
    const overlay = turnCanvasRef.current;
    const main = canvasRef.current;
    if (overlay && overlay.width > 1 && main) {
      blitBitmap(main, overlay);
      paintedRef.current = { page: t.to, zoom: zoomRef.current };
      setShownZoom(zoomRef.current);
    }
    setPage(t.to);
    setTurn(null);
  }, []);

  /** Settle an in-flight turn before doing something that changes the
   *  page or zoom (turning again, zooming, switching mode): commit it
   *  if its bitmap is ready, otherwise jump straight to its page so
   *  the main render effect draws it fresh. */
  const settleTurn = useCallback(() => {
    const t = turnRef.current;
    if (!t) return;
    if (t.ready) commitTurn();
    else {
      setPage(t.to);
      setTurn(null);
    }
  }, [commitTurn]);

  const startTurn = useCallback(
    (target: number) => {
      if (!total) return;
      const to = Math.min(Math.max(1, target), total);
      const from = turnRef.current ? turnRef.current.to : pageRef.current;
      if (to === from) return;
      settleTurn();
      setTurn({ to, dir: to > from ? 'next' : 'prev', ready: false });
    },
    [total, settleTurn],
  );

  // Render the turn's target page into the overlay canvas (off-screen
  // bitmap first, then blit — the overlay stays invisible until its
  // bitmap is ready, so the old page is never covered by a blank).
  useEffect(() => {
    if (mode !== 'page' || !turn || turn.ready) return;
    const doc = docRef.current;
    const canvas = turnCanvasRef.current;
    if (!doc || !canvas || loading || error) return;
    const { promise, cancel } = renderPageBitmap(doc, turn.to, renderScale(zoom));
    let alive = true;
    promise.then((bmp) => {
      if (!alive) return;
      if (bmp) blitBitmap(canvas, bmp);
      setTurn((cur) => (cur && cur.to === turn.to ? { ...cur, ready: true } : cur));
    });
    return () => {
      alive = false;
      cancel();
    };
  }, [turn, mode, zoom, loading, error]);

  // Safety net: if the turn animation's animationend never fires, the
  // turn still commits shortly after its 300 ms animation.
  useEffect(() => {
    if (!turn?.ready) return;
    const to = turn.to;
    const timer = setTimeout(() => {
      if (turnRef.current?.to === to) commitTurn();
    }, 400);
    return () => clearTimeout(timer);
  }, [turn?.ready, turn?.to, commitTurn]);

  const setReadMode = useCallback(
    (m: ReadMode) => {
      settleTurn();
      setMode(m);
      try {
        window.localStorage.setItem(MODE_KEY, m);
      } catch {
        /* private mode — the choice just won't persist */
      }
    },
    [settleTurn],
  );

  const changeZoom = useCallback(
    (next: number) => {
      settleTurn();
      setZoom(next);
      try {
        window.localStorage.setItem(ZOOM_KEY, String(next));
      } catch {
        /* private mode — the choice just won't persist */
      }
    },
    [settleTurn],
  );

  // ---- text ("লেখা") mode: extraction, scrolling, font size ----

  /** Run the text extraction once and cache it (ref + state). Returns
   *  null when the document isn't loaded or extraction failed. Safe
   *  to call repeatedly — concurrent calls share the one run. */
  const ensureTextExtracted = useCallback(async (): Promise<ExtractedPage[] | null> => {
    if (textPagesRef.current) return textPagesRef.current;
    const doc = docRef.current;
    if (!doc || textExtractingRef.current) return textPagesRef.current;
    textExtractingRef.current = true;
    setTextExtracting(true);
    setTextProgress(0);
    try {
      const pages = await extractPdfText(doc, (done) => setTextProgress(done));
      textPagesRef.current = pages;
      setTextPages(pages);
      setTextEmpty(pages.every((pg) => pg.blocks.length === 0));
      return pages;
    } catch {
      return null;
    } finally {
      textExtractingRef.current = false;
      setTextExtracting(false);
    }
  }, []);

  const setTextWrapRef = useCallback(
    (p: number) => (el: HTMLDivElement | null) => {
      if (el) textWrapRefs.current.set(p, el);
      else textWrapRefs.current.delete(p);
    },
    [],
  );

  const scrollToTextPage = useCallback((p: number, behavior: ScrollBehavior) => {
    const el = textWrapRefs.current.get(p);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 72;
    window.scrollTo({ top: Math.max(0, top), behavior });
  }, []);

  /** Font size for text mode (15–30 px, shared 'rfs' key with
   *  TextReader). Reflow moves the page tops, so re-anchor to the
   *  current page's section after the re-render. */
  const changeFontSize = useCallback((v: number) => {
    const clamped = Math.min(30, Math.max(15, v));
    setFontSize(clamped);
    try {
      window.localStorage.setItem('rfs', String(clamped));
    } catch {
      /* private mode — the choice just won't persist */
    }
    window.setTimeout(() => scrollToTextPage(pageRef.current, 'auto'), 0);
  }, [scrollToTextPage]);

  // ---- scroll mode: one canvas per page, rendered lazily ----
  // Only pages near the viewport (visible ±1, via IntersectionObserver)
  // are rendered; pages that scroll away have their render cancelled
  // and their canvas blanked, so a 57-page book never holds 57 bitmaps.
  const pageWrapRefs = useRef(new Map<number, HTMLDivElement>());
  const pageCanvasRefs = useRef(new Map<number, HTMLCanvasElement>());
  const renderTasksRef = useRef(new Map<number, { cancel: () => void }>());
  // page -> zoom it was rendered at (a re-render is needed on zoom change)
  const renderedRef = useRef<Record<number, number>>({});
  const [nearPages, setNearPages] = useState<ReadonlySet<number>>(new Set());
  const nearPagesRef = useRef<ReadonlySet<number>>(nearPages);
  // Width/height ratio of page 1 — wrappers keep it so the scroll
  // position never jumps when a canvas is blanked or not yet rendered.
  const [pageRatio, setPageRatio] = useState<number | null>(null);

  useEffect(() => {
    nearPagesRef.current = nearPages;
  }, [nearPages]);

  const pokeChrome = useCallback(() => {
    setChromeVisible(true);
    if (chromeTimer.current) clearTimeout(chromeTimer.current);
    chromeTimer.current = setTimeout(() => setChromeVisible(false), 4000);
  }, []);

  useEffect(() => {
    pokeChrome();
    return () => {
      if (chromeTimer.current) clearTimeout(chromeTimer.current);
    };
  }, [pokeChrome]);

  // Load the document.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setTotal(0);
    setPage(Math.max(1, startPageRef.current));
    setPageRatio(null);
    renderedRef.current = {};
    textPagesRef.current = null;
    textExtractingRef.current = false;
    setTextPages(null);
    setTextEmpty(false);
    setTextProgress(0);
    setFlashPara(null);
    paintedRef.current = null;
    setShownZoom(1);
    setTurn(null);
    renderTasksRef.current.forEach((task) => task.cancel());
    renderTasksRef.current.clear();
    const task = pdfjsLib.getDocument({ url: fileUrl });
    task.promise
      .then((doc) => {
        if (cancelled) {
          void doc.destroy();
          return;
        }
        docRef.current = doc;
        setTotal(doc.numPages);
        setPage((p) => Math.min(Math.max(1, p), doc.numPages));
        setLoading(false);
        void doc
          .getPage(1)
          .then((pg) => {
            if (cancelled) return;
            const v = pg.getViewport({ scale: 1 });
            if (v.height > 0) setPageRatio(v.width / v.height);
          })
          .catch(() => {
            /* ratio stays at the A4-ish default */
          });
      })
      .catch(() => {
        if (!cancelled) {
          setLoading(false);
          setError('load');
        }
      });
    return () => {
      cancelled = true;
      void task.destroy();
      if (docRef.current) {
        void docRef.current.destroy();
        docRef.current = null;
      }
      renderTasksRef.current.forEach((rt) => rt.cancel());
      renderTasksRef.current.clear();
    };
  }, [fileUrl]);

  // Render the current page (page mode only). The bitmap is rendered
  // off-screen first and blitted in one step, so a zoom change never
  // shows a blank or stretched canvas mid-render.
  useEffect(() => {
    if (mode !== 'page') return;
    const doc = docRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas || loading || error) return;
    // Already showing exactly this page at this zoom (e.g. just
    // committed from a turn — the bitmap was painted there directly).
    if (paintedRef.current?.page === page && paintedRef.current?.zoom === zoom) return;
    const { promise, cancel } = renderPageBitmap(doc, page, renderScale(zoom));
    let alive = true;
    promise.then((bmp) => {
      if (!alive || !bmp || !canvasRef.current) return;
      blitBitmap(canvasRef.current, bmp);
      paintedRef.current = { page, zoom };
      setShownZoom(zoom);
    });
    return () => {
      alive = false;
      cancel();
    };
  }, [page, zoom, loading, error, total, mode]);

  // ---- scroll mode: per-page rendering ----

  const cancelAllScrollRenders = useCallback(() => {
    renderTasksRef.current.forEach((task) => task.cancel());
    renderTasksRef.current.clear();
  }, []);

  const blankScrollPage = useCallback((p: number) => {
    const task = renderTasksRef.current.get(p);
    if (task) {
      task.cancel();
      renderTasksRef.current.delete(p);
    }
    const canvas = pageCanvasRefs.current.get(p);
    if (canvas) {
      canvas.width = 1;
      canvas.height = 1;
    }
    delete renderedRef.current[p];
  }, []);

  const renderScrollPage = useCallback((p: number, scaleZoom: number) => {
    const doc = docRef.current;
    const canvas = pageCanvasRefs.current.get(p);
    if (!doc || !canvas) return;
    const prev = renderTasksRef.current.get(p);
    if (prev) {
      prev.cancel();
      renderTasksRef.current.delete(p);
    }
    // Off-screen bitmap first, then blit: the old bitmap stays visible
    // while the new one renders, so a zoom change never flashes blank.
    const { promise, cancel } = renderPageBitmap(doc, p, renderScale(scaleZoom));
    renderTasksRef.current.set(p, { cancel });
    promise.then((bmp) => {
      renderTasksRef.current.delete(p);
      if (!bmp) return;
      // The page may have scrolled away while its data was loading.
      if (!nearPagesRef.current.has(p)) return;
      const c = pageCanvasRefs.current.get(p);
      if (!c) return;
      blitBitmap(c, bmp);
      renderedRef.current[p] = scaleZoom;
    });
  }, []);

  // Track which pages are near the viewport (visible ±1 page).
  useEffect(() => {
    if (mode !== 'scroll' || total <= 0 || loading || error) return;
    const wrappers = pageWrapRefs.current;
    if (wrappers.size === 0) return;
    const obs = new IntersectionObserver(
      (entries) => {
        setNearPages((prev) => {
          const next = new Set(prev);
          let changed = false;
          for (const e of entries) {
            const p = Number((e.target as HTMLElement).dataset.page);
            if (!p) continue;
            if (e.isIntersecting) {
              if (!next.has(p)) {
                next.add(p);
                changed = true;
              }
            } else if (next.delete(p)) {
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      },
      { root: null, rootMargin: '100% 0px 100% 0px', threshold: 0 },
    );
    wrappers.forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [mode, total, loading, error]);

  // Render near pages; cancel + blank pages that scrolled away.
  useEffect(() => {
    if (mode !== 'scroll' || loading || error || total <= 0) return;
    nearPages.forEach((p) => {
      if (renderedRef.current[p] !== zoom) renderScrollPage(p, zoom);
    });
    Object.keys(renderedRef.current).forEach((key) => {
      const p = Number(key);
      if (!nearPages.has(p)) blankScrollPage(p);
    });
    renderTasksRef.current.forEach((_, p) => {
      if (!nearPages.has(p)) blankScrollPage(p);
    });
  }, [mode, nearPages, zoom, loading, error, total, renderScrollPage, blankScrollPage]);

  // Leaving scroll mode drops its in-flight renders (page mode renders
  // the single canvas instead).
  useEffect(() => {
    if (mode !== 'scroll') cancelAllScrollRenders();
  }, [mode, cancelAllScrollRenders]);

  const setWrapRef = useCallback(
    (p: number) => (el: HTMLDivElement | null) => {
      if (el) pageWrapRefs.current.set(p, el);
      else pageWrapRefs.current.delete(p);
    },
    [],
  );
  const setCanvasRef = useCallback(
    (p: number) => (el: HTMLCanvasElement | null) => {
      if (el) pageCanvasRefs.current.set(p, el);
      else pageCanvasRefs.current.delete(p);
    },
    [],
  );

  const scrollToPage = useCallback((p: number, behavior: ScrollBehavior) => {
    const el = pageWrapRefs.current.get(p);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - 72;
    window.scrollTo({ top: Math.max(0, top), behavior });
  }, []);

  // Scroll mode: the current page is the most visible one. Runs on
  // scroll (rAF-throttled) so the progress bar, page label and saved
  // resume position follow the scroll.
  useEffect(() => {
    if (mode !== 'scroll' || total <= 0) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const vh = window.innerHeight;
      let best = -1;
      let bestVisible = 0;
      pageWrapRefs.current.forEach((el, p) => {
        const r = el.getBoundingClientRect();
        const visible = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
        if (visible > bestVisible) {
          bestVisible = visible;
          best = p;
        }
      });
      if (best > 0) setPage((cur) => (cur === best ? cur : best));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    update();
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [mode, total]);

  // Scroll mode: when the document loads, or when switching into scroll
  // mode, start scrolled to the current (resume) page.
  useEffect(() => {
    if (mode !== 'scroll' || total <= 0 || loading || error) return;
    const raf = requestAnimationFrame(() => scrollToPage(pageRef.current, 'auto'));
    return () => cancelAnimationFrame(raf);
  }, [mode, total, loading, error, scrollToPage]);

  // ---- text ("লেখা") mode effects ----

  // Lazy extraction: start it the first time text mode is entered
  // (the document must be loaded). Cached, so re-entering is instant.
  useEffect(() => {
    if (mode !== 'text' || loading || error || total <= 0) return;
    void ensureTextExtracted();
  }, [mode, loading, error, total, ensureTextExtracted]);

  // Text mode: the current page is the most visible section. Runs on
  // scroll (rAF-throttled) so the progress bar, page label and saved
  // resume position follow the scroll — same pattern as scroll mode.
  useEffect(() => {
    if (mode !== 'text' || total <= 0 || !textPages) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const vh = window.innerHeight;
      let best = -1;
      let bestVisible = 0;
      textWrapRefs.current.forEach((el, p) => {
        const r = el.getBoundingClientRect();
        const visible = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0));
        if (visible > bestVisible) {
          bestVisible = visible;
          best = p;
        }
      });
      if (best > 0) setPage((cur) => (cur === best ? cur : best));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    update();
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [mode, total, textPages]);

  // Text mode: when the sections exist (extraction done, or switching
  // into text mode with the cache warm), start scrolled to the
  // current (resume) page.
  useEffect(() => {
    if (mode !== 'text' || total <= 0 || loading || error || !textPages) return;
    const raf = requestAnimationFrame(() => scrollToTextPage(pageRef.current, 'auto'));
    return () => cancelAnimationFrame(raf);
  }, [mode, total, loading, error, textPages, scrollToTextPage]);

  useEffect(() => {
    if (total > 0) onProgressRef.current?.(page, total);
  }, [page, total]);

  const goTo = useCallback(
    (p: number) => {
      if (!total) return;
      const target = Math.min(Math.max(1, p), total);
      pokeChrome();
      if (mode === 'text') {
        // Same pattern as scroll mode. If extraction hasn't finished
        // yet the section doesn't exist and the scroll is a no-op —
        // the enter-text-mode effect scrolls to this page once the
        // sections arrive.
        setPage(target);
        scrollToTextPage(target, 'smooth');
      } else if (mode === 'scroll') {
        // The scroll handler confirms the page as it becomes most
        // visible; set it now so the input + progress update at once.
        setPage(target);
        scrollToPage(target, 'smooth');
      } else {
        startTurn(target);
      }
    },
    [total, pokeChrome, mode, scrollToPage, scrollToTextPage, startTurn],
  );

  // ---- in-book search ----
  // Search runs on the CLEANED extracted text (src/lib/pdfText.ts):
  // the raw pdf.js items split Bengali words across items
  // ("েটক"+"নাফ"), so a query like "টেকনাফ" never matches the raw
  // join in searchPdf. Extraction is cached, so the first search in
  // a session pays the ~2 s extraction and later ones are instant.
  // Fallback to searchPdf only when extraction fails (e.g. a PDF
  // whose text layer pdf.js cannot read at all).
  const handleSearch = useCallback(async (query: string) => {
    const doc = docRef.current;
    if (!doc) return;
    setSearching(true);
    try {
      const pages = await ensureTextExtracted();
      const hits = pages ? searchExtractedText(pages, query) : await searchPdf(doc, query);
      setSearchResults(hits);
    } finally {
      setSearching(false);
    }
  }, [ensureTextExtracted]);

  const jumpToMatch = useCallback(
    (m: PdfMatch) => {
      setSearchOpen(false);
      if (mode === 'text') {
        // Scroll to the page's section and flash the paragraph that
        // holds the match, so the eye finds it in the flowing text.
        void ensureTextExtracted().then((pages) => {
          goTo(m.page);
          if (!pages) return;
          const pg = pages[m.page - 1];
          if (!pg) return;
          let paraIdx = -1;
          for (let i = 0; i < pg.blocks.length; i++) {
            const b = pg.blocks[i];
            if ((b.kind === 'para' || b.kind === 'heading') && b.text.indexOf(m.text) >= 0) {
              paraIdx = i;
              break;
            }
          }
          if (paraIdx >= 0) {
            setFlashPara({ page: m.page, para: paraIdx });
            window.setTimeout(
              () =>
                setFlashPara((cur) =>
                  cur && cur.page === m.page && cur.para === paraIdx ? null : cur,
                ),
              2500,
            );
          }
        });
      } else {
        goTo(m.page);
        toast(m.context);
      }
    },
    [goTo, toast, mode, ensureTextExtracted],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goTo(page + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goTo(page - 1);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [goTo, page]);

  // ---- page mode: horizontal swipe to change pages ----
  // Swipe left = next page, right = previous. ~50 px threshold, and the
  // swipe must be mostly horizontal — vertical scrolling and taps are
  // untouched (nothing is preventDefaulted here). Zoomed in, a
  // horizontal drag pans the page instead of turning it.
  const touchRef = useRef<{ x: number; y: number } | null>(null);
  // Set when a swipe just turned the page: the synthetic click that
  // follows the touchend must not ALSO turn a page (tap zone). Cleared
  // by the tap handler, or by a timeout if no click follows.
  const swipedRef = useRef(false);
  const swipeFlagTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onTouchStart = (e: ReactTouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) {
      touchRef.current = null;
      return;
    }
    touchRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  };
  const onTouchEnd = (e: ReactTouchEvent<HTMLDivElement>) => {
    const start = touchRef.current;
    touchRef.current = null;
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (zoom > 1) return;
    if (Math.abs(dx) >= 50 && Math.abs(dx) > Math.abs(dy)) {
      swipedRef.current = true;
      if (swipeFlagTimer.current) clearTimeout(swipeFlagTimer.current);
      swipeFlagTimer.current = setTimeout(() => {
        swipedRef.current = false;
      }, 400);
      if (dx < 0) goTo(page + 1);
      else goTo(page - 1);
    }
  };

  // ---- page mode: tap the page edges to turn ----
  // Left ~30% = previous page, right ~30% = next page, middle = show
  // the top chrome. Only on the page/canvas area (never buttons,
  // inputs or links) and only when the page fits the screen
  // (zoom === 1 — zoomed in, taps/drags are for panning).
  const onPageTap = (e: ReactMouseEvent<HTMLDivElement>) => {
    if (swipedRef.current) {
      swipedRef.current = false;
      return;
    }
    const t = e.target as HTMLElement;
    if (t.closest('button, input, a, select, textarea')) return;
    if (zoom !== 1) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width;
    if (x < 0.3) goTo(page - 1);
    else if (x > 0.7) goTo(page + 1);
    else pokeChrome();
    e.stopPropagation();
  };

  const pct = total > 0 ? page / total : 0;
  const pageLabel = total > 0
    ? `${bn ? 'পৃষ্ঠা' : 'Page'} ${page}/${total}`
    : '';

  return (
    <div
      className="min-h-dvh bg-readerbg text-readerink"
      onClick={pokeChrome}
      onDoubleClick={(e) => {
        const t = e.target as HTMLElement;
        if (t.closest('button, input, a')) return;
        setChromeVisible((v) => !v);
        pokeChrome();
      }}
    >
      <ReaderChrome
        title={bn ? 'PDF বই' : 'PDF book'}
        pct={pct}
        pageLabel={pageLabel}
        minutesLeft=""
        onPrev={() => goTo(page - 1)}
        onNext={() => goTo(page + 1)}
        onClose={() => {
          if (onClose) onClose();
          else window.history.back();
        }}
        onToggleBookmark={() => undefined}
        bookmarked={false}
        onOpenSettings={() => undefined}
        onOpenSearch={() => setSearchOpen(true)}
        visible={chromeVisible}
        canPrev={page > 1}
        showBookmark={false}
        showSettings={false}
        showBottomBar={false}
      />

      <div className="mx-auto max-w-3xl px-4 pt-20 pb-28">
        {loading && (
          <div className="py-24 text-center">
            <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-2 border-line border-t-acc" />
            <p className="text-mut">{bn ? 'PDF লোড হচ্ছে…' : 'Loading PDF…'}</p>
          </div>
        )}

        {error && (
          <div className="py-24 text-center">
            <p className="text-lg font-semibold mb-2">
              {bn ? 'PDF খুলতে পারিনি' : 'Could not open the PDF'}
            </p>
            <p className="text-mut text-sm">
              {bn
                ? 'ফাইলটি পাওয়া যায়নি বা ইন্টারনেট সংযোগে সমস্যা আছে। আবার চেষ্টা করো, অথবা নমুনা পাঠ পড়ো।'
                : 'The file could not be found or there is a connection problem. Try again, or read the sample text instead.'}
            </p>
          </div>
        )}

        {!loading && !error && total > 0 && (
          <>
            {mode === 'text' ? (
              textExtracting ? (
                <div className="py-24 text-center">
                  <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-2 border-line border-t-acc" />
                  <p className="text-mut">
                    {bn
                      ? `লেখা তৈরি হচ্ছে… ${textProgress}/${total} পৃষ্ঠা`
                      : `Preparing text… ${textProgress}/${total} pages`}
                  </p>
                </div>
              ) : textEmpty || !textPages ? (
                <div className="py-24 text-center">
                  <p className="text-lg font-semibold mb-2">
                    {bn ? 'এই বইয়ে লেখা পাওয়া যায়নি' : 'No extractable text in this book'}
                  </p>
                  <p className="text-mut text-sm mb-4">
                    {bn
                      ? 'এটি স্ক্যান করা বই হতে পারে। পৃষ্ঠা মোডে পড়ো।'
                      : 'This may be a scanned book. Read it in page mode.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setReadMode('page')}
                    className="rounded-lg bg-acc px-4 py-2 font-semibold text-white"
                  >
                    {bn ? 'পৃষ্ঠা মোডে যাও' : 'Go to page mode'}
                  </button>
                </div>
              ) : (
                <div className="flex flex-col gap-6">
                  {textPages.map((pg) => (
                    <section
                      key={pg.page}
                      ref={setTextWrapRef(pg.page)}
                      data-page={pg.page}
                      className="scroll-mt-20"
                    >
                      {pg.blocks.map((b, bi) => {
                        const isFlash =
                          flashPara?.page === pg.page && flashPara?.para === bi;
                        const flashStyle = isFlash
                          ? { background: 'rgba(250, 204, 21, 0.35)' }
                          : undefined;
                        if (b.kind === 'image') {
                          return (
                            <img
                              key={bi}
                              src={b.src}
                              alt=""
                              loading="lazy"
                              className="mb-2 w-full rounded-lg shadow-card"
                            />
                          );
                        }
                        if (b.kind === 'heading') {
                          return (
                            <h2
                              key={bi}
                              style={{ fontSize: `${fontSize + 6}px`, ...flashStyle }}
                              className="mb-2 rounded px-1 font-bold leading-snug text-ink"
                            >
                              {b.text}
                            </h2>
                          );
                        }
                        return (
                          <p
                            key={bi}
                            style={{ fontSize: `${fontSize}px`, lineHeight: 1.9, ...flashStyle }}
                            className="mb-3 rounded px-1 text-readerink"
                          >
                            {b.text}
                          </p>
                        );
                      })}
                    </section>
                  ))}
                </div>
              )
            ) : mode === 'scroll' ? (
              <div className="flex flex-col gap-4 overflow-x-auto">
                {Array.from({ length: total }, (_, i) => i + 1).map((p) => (
                  <div
                    key={p}
                    ref={setWrapRef(p)}
                    data-page={p}
                    className="w-full"
                    style={{
                      aspectRatio: pageRatio ?? 1 / 1.414,
                      // Zoom scales the DISPLAYED page like in page mode:
                      // above 1 the page gets wider than the viewport
                      // and the list scrolls sideways (pan).
                      width: zoom > 1 ? `${zoom * 100}%` : '100%',
                      marginLeft: zoom > 1 ? 0 : 'auto',
                      marginRight: zoom > 1 ? 0 : 'auto',
                    }}
                  >
                    <canvas
                      ref={setCanvasRef(p)}
                      className="mx-auto block h-full w-full rounded-lg shadow-card bg-white"
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div
                onTouchStart={onTouchStart}
                onTouchEnd={onTouchEnd}
                onClick={onPageTap}
                onDoubleClick={(e) => e.stopPropagation()}
                className="overflow-x-auto"
              >
                {/* The wrapper's width follows shownZoom (the zoom the
                    canvas actually displays), so a zoom change never
                    stretches the old bitmap while the new one renders. */}
                <div
                  className="relative"
                  style={{
                    width: `${shownZoom * 100}%`,
                    margin: shownZoom > 1 ? '0' : '0 auto',
                  }}
                >
                  <canvas
                    ref={canvasRef}
                    className="block w-full rounded-lg shadow-card bg-white"
                    style={{ height: 'auto' }}
                  />
                  {turn && (
                    <canvas
                      ref={turnCanvasRef}
                      key={turn.to}
                      onAnimationEnd={commitTurn}
                      className={`pointer-events-none absolute inset-0 block h-full w-full rounded-lg shadow-card bg-white ${
                        turn.ready
                          ? turn.dir === 'prev'
                            ? 'pdf-turn-in-prev'
                            : 'pdf-turn-in-next'
                          : 'opacity-0'
                      }`}
                    />
                  )}
                </div>
              </div>
            )}

            {/* ONE bottom control bar: progress + prev/next + mode +
                zoom + page number. Sticky at the viewport bottom and
                always fully visible — the app bottom nav is hidden on
                /read/* routes, the chrome bottom bar is off for the PDF
                reader, and the floating sound/timer buttons sit above
                it, so nothing covers it. */}
            <div className="sticky bottom-0 z-20 -mx-4 mt-4 border-t border-line bg-readerbg/95 px-2 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
              <div className="h-1.5 rounded-full bg-line overflow-hidden">
                <i
                  className={`block h-full rounded-full transition-[width] duration-300 ${theme === 'editorial' ? 'bg-gold' : 'bg-acc'}`}
                  style={{ width: `${Math.round(pct * 100)}%` }}
                />
              </div>
              {/* First row must fit a ~360px phone with nothing cut off:
                  compact buttons (w-8), tight toggle (px-2, 13px), narrow
                  page input (w-12), small gaps — total ≈ 320px. */}
              <div className="mt-2 flex items-center justify-center gap-1.5 whitespace-nowrap text-sm">
                <button
                  type="button"
                  onClick={() => goTo(page - 1)}
                  disabled={page <= 1}
                  className={ctrlBtnCls}
                  aria-label={bn ? 'আগের পৃষ্ঠা' : 'Previous page'}
                >
                  ‹
                </button>
                <div
                  className="flex shrink-0 overflow-hidden rounded-lg border border-line text-[13px]"
                  role="group"
                  aria-label={bn ? 'পড়ার ধরন' : 'Reading mode'}
                >
                  <button
                    type="button"
                    onClick={() => setReadMode('page')}
                    aria-pressed={mode === 'page'}
                    className={
                      mode === 'page'
                        ? 'px-2 py-1.5 bg-acc text-white font-semibold'
                        : 'px-2 py-1.5 text-mut'
                    }
                  >
                    {bn ? 'পৃষ্ঠা' : 'Page'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setReadMode('scroll')}
                    aria-pressed={mode === 'scroll'}
                    className={
                      mode === 'scroll'
                        ? 'px-2 py-1.5 bg-acc text-white font-semibold'
                        : 'px-2 py-1.5 text-mut'
                    }
                  >
                    {bn ? 'স্ক্রল' : 'Scroll'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setReadMode('text')}
                    aria-pressed={mode === 'text'}
                    className={
                      mode === 'text'
                        ? 'px-2 py-1.5 bg-acc text-white font-semibold'
                        : 'px-2 py-1.5 text-mut'
                    }
                  >
                    {bn ? 'লেখা' : 'Text'}
                  </button>
                </div>
                <input
                  type="number"
                  min={1}
                  max={total}
                  value={page}
                  onChange={(e) => goTo(Number(e.target.value) || 1)}
                  className={pageInputCls}
                  aria-label={bn ? 'পৃষ্ঠা নম্বর' : 'Page number'}
                />
                <span className="shrink-0 text-mut">/ {total}</span>
                <button
                  type="button"
                  onClick={() => goTo(page + 1)}
                  disabled={page >= total}
                  className={ctrlBtnCls}
                  aria-label={bn ? 'পরের পৃষ্ঠা' : 'Next page'}
                >
                  ›
                </button>
              </div>
              <div className="mt-2 flex items-center justify-center gap-3 text-sm">
                {mode === 'text' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => changeFontSize(fontSize - 1)}
                      disabled={fontSize <= 15}
                      className={ctrlBtnCls}
                      aria-label={bn ? 'অক্ষর ছোট করো' : 'Decrease font size'}
                    >
                      −
                    </button>
                    <span className="w-14 text-center text-mut">{fontSize}px</span>
                    <button
                      type="button"
                      onClick={() => changeFontSize(fontSize + 1)}
                      disabled={fontSize >= 30}
                      className={ctrlBtnCls}
                      aria-label={bn ? 'অক্ষর বড় করো' : 'Increase font size'}
                    >
                      +
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => changeZoom(Math.max(0.5, +(zoom - 0.25).toFixed(2)))}
                      disabled={zoom <= 0.5}
                      className={ctrlBtnCls}
                      aria-label="Zoom out"
                    >
                      −
                    </button>
                    <span className="w-14 text-center text-mut">{Math.round(zoom * 100)}%</span>
                    <button
                      type="button"
                      onClick={() => changeZoom(Math.min(2, +(zoom + 0.25).toFixed(2)))}
                      disabled={zoom >= 2}
                      className={ctrlBtnCls}
                      aria-label="Zoom in"
                    >
                      +
                    </button>
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {searchOpen && (
        <InBookSearch
          onSearch={(q) => void handleSearch(q)}
          results={searchResults}
          searching={searching}
          onJump={jumpToMatch}
          onClose={() => setSearchOpen(false)}
        />
      )}
    </div>
  );
}
