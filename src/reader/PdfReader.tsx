import { useCallback, useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { useApp } from '../contexts/AppContext';
import ReaderChrome from './ReaderChrome';
import InBookSearch from '../components/InBookSearch';
import { searchPdf, type PdfMatch } from '../lib/bookSearch';

pdfjsLib.GlobalWorkerOptions.workerSrc = PdfWorker;

export type PdfReaderProps = {
  fileUrl: string;
  onProgress?: (page: number, total: number) => void;
  onClose?: () => void;
};

export default function PdfReader({ fileUrl, onProgress, onClose }: PdfReaderProps) {
  const { lang, theme, t, toast } = useApp();
  const bn = lang === 'bn';

  // Per-theme PDF controls: editorial = warm cream buttons; minimal = flat
  // white; library = compact light-green; ivory = default glass.
  const ctrlBtnCls =
    theme === 'editorial'
      ? 'w-9 h-9 rounded-xl border border-[#e6d9ba] bg-[#fffaf0] text-ink disabled:opacity-30'
      : theme === 'minimal'
        ? 'w-9 h-9 rounded-lg border border-line bg-white text-ink disabled:opacity-30'
        : theme === 'library'
          ? 'w-9 h-9 rounded-lg border border-line bg-[#f6f9f6] text-ink disabled:opacity-30'
          : 'w-9 h-9 rounded-xl border border-line bg-glass text-ink disabled:opacity-30'
  const pageInputCls =
    theme === 'editorial'
      ? 'w-16 rounded-lg border border-[#e6d9ba] bg-[#fffaf0] px-2 py-1.5 text-center text-ink'
      : theme === 'minimal'
        ? 'w-16 rounded-lg border border-line bg-white px-2 py-1.5 text-center text-ink'
        : 'w-16 rounded-lg border border-line bg-input px-2 py-1.5 text-center text-ink'

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const docRef = useRef<pdfjsLib.PDFDocumentProxy | null>(null);
  const renderTaskRef = useRef<pdfjsLib.RenderTask | null>(null);
  const onProgressRef = useRef(onProgress);
  onProgressRef.current = onProgress;

  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [chromeVisible, setChromeVisible] = useState(true);
  const chromeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // ---- in-book search (Batch 2) ----
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<PdfMatch[]>([]);
  const [searching, setSearching] = useState(false);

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
    setPage(1);
    const task = pdfjsLib.getDocument({ url: fileUrl });
    task.promise
      .then((doc) => {
        if (cancelled) {
          void doc.destroy();
          return;
        }
        docRef.current = doc;
        setTotal(doc.numPages);
        setLoading(false);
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
    };
  }, [fileUrl]);

  // Render the current page at 2x scale.
  useEffect(() => {
    const doc = docRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas || loading || error) return;
    let cancelled = false;
    void doc.getPage(page).then((pdfPage) => {
      if (cancelled) return;
      const viewport = pdfPage.getViewport({ scale: 2 * zoom });
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      canvas.style.width = '100%';
      canvas.style.height = 'auto';
      const renderTask = pdfPage.render({ canvasContext: ctx, viewport });
      renderTaskRef.current = renderTask;
      void renderTask.promise.catch(() => {
        /* superseded by a newer render */
      });
    });
    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        renderTaskRef.current.cancel();
        renderTaskRef.current = null;
      }
    };
  }, [page, zoom, loading, error, total]);

  useEffect(() => {
    if (total > 0) onProgressRef.current?.(page, total);
  }, [page, total]);

  const goTo = useCallback(
    (p: number) => {
      if (!total) return;
      setPage(Math.min(Math.max(1, p), total));
      pokeChrome();
    },
    [total, pokeChrome],
  );

  // ---- in-book search (Batch 2): pdf.js getTextContent per page.
  // Canvas-only rendering, so a jump lands on the page and the matched
  // snippet is shown as a toast (no in-page highlight is possible).
  const handleSearch = useCallback(async (query: string) => {
    const doc = docRef.current;
    if (!doc) return;
    setSearching(true);
    try {
      const hits = await searchPdf(doc, query);
      setSearchResults(hits);
    } finally {
      setSearching(false);
    }
  }, []);

  const jumpToMatch = useCallback((m: PdfMatch) => {
    setSearchOpen(false);
    goTo(m.page);
    toast(m.context);
  }, [goTo, toast]);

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
            <canvas ref={canvasRef} className="mx-auto rounded-lg shadow-card bg-white" />
            <div className="mt-4 flex items-center justify-center gap-3 text-sm">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}
                disabled={zoom <= 0.5}
                className={ctrlBtnCls}
                aria-label="Zoom out"
              >
                −
              </button>
              <span className="w-14 text-center text-mut">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(2, +(z + 0.25).toFixed(2)))}
                disabled={zoom >= 2}
                className={ctrlBtnCls}
                aria-label="Zoom in"
              >
                +
              </button>
              <span className="text-mut">·</span>
              <input
                type="number"
                min={1}
                max={total}
                value={page}
                onChange={(e) => goTo(Number(e.target.value) || 1)}
                className={pageInputCls}
                aria-label={bn ? 'পৃষ্ঠা নম্বর' : 'Page number'}
              />
              <span className="text-mut">/ {total}</span>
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
