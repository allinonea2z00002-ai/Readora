import { useCallback, useEffect, useRef, useState } from 'react';
import ePub from 'epubjs';
import { useApp } from '../contexts/AppContext';
import ReaderChrome from './ReaderChrome';
import InBookSearch from '../components/InBookSearch';
import { searchEpub, type EpubMatch } from '../lib/bookSearch';

export type EpubReaderProps = {
  fileUrl: string;
  onProgress?: (pct: number) => void;
  onClose?: () => void;
};

export default function EpubReader({ fileUrl, onProgress, onClose }: EpubReaderProps) {
  const { lang, theme } = useApp();
  const bn = lang === 'bn';

  // Per-theme EPUB surface + controls: editorial = warm paper frame;
  // minimal = flat white; library = light-green frame; ivory = default.
  const frameCls =
    theme === 'editorial'
      ? 'mx-auto w-full overflow-hidden rounded-lg bg-[#fffaf0] shadow-[0_6px_18px_rgba(90,70,25,0.10)]'
      : theme === 'minimal'
        ? 'mx-auto w-full overflow-hidden rounded-lg border border-line bg-white'
        : theme === 'library'
          ? 'mx-auto w-full overflow-hidden rounded-lg bg-[#fbfdfb] shadow-card'
          : 'mx-auto w-full overflow-hidden rounded-lg bg-white shadow-card'
  const ctrlBtnCls =
    theme === 'editorial'
      ? 'w-9 h-9 rounded-xl border border-[#e6d9ba] bg-[#fffaf0] text-ink disabled:opacity-30'
      : theme === 'minimal'
        ? 'w-9 h-9 rounded-lg border border-line bg-white text-ink disabled:opacity-30'
        : theme === 'library'
          ? 'w-9 h-9 rounded-lg border border-line bg-[#f6f9f6] text-ink disabled:opacity-30'
          : 'w-9 h-9 rounded-xl border border-line bg-glass text-ink disabled:opacity-30'

  const containerRef = useRef<HTMLDivElement | null>(null);
  const bookRef = useRef<any>(null);
  const renditionRef = useRef<any>(null);
  const onProgressRef = useRef(onProgress);
  onProgressRef.current = onProgress;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pct, setPct] = useState(0);
  const [fontSize, setFontSize] = useState(100);
  const [chromeVisible, setChromeVisible] = useState(true);
  const chromeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // ---- in-book search (Batch 2) ----
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<EpubMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const currentHrefRef = useRef<string | null>(null);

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

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPct(0);

    const book = ePub(fileUrl);
    bookRef.current = book;

    const rendition = book.renderTo(container, {
      width: '100%',
      height: '100%',
      flow: 'paginated',
      spread: 'none',
    });
    renditionRef.current = rendition;

    const onRelocated = (location: any) => {
      if (cancelled) return;
      try {
        currentHrefRef.current =
          typeof location?.start?.href === 'string' ? location.start.href : null;
        const percent =
          typeof location?.start?.percentage === 'number'
            ? location.start.percentage
            : 0;
        setPct(percent);
        onProgressRef.current?.(percent);
      } catch {
        /* ignore */
      }
    };
    rendition.on('relocated', onRelocated);

    book.ready
      .then(() => book.locations.generate(1024))
      .then(() => rendition.display())
      .then(() => {
        if (!cancelled) setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setLoading(false);
          setError('load');
        }
      });

    return () => {
      cancelled = true;
      try {
        rendition.off('relocated', onRelocated);
      } catch {
        /* ignore */
      }
      try {
        book.destroy();
      } catch {
        /* ignore */
      }
      bookRef.current = null;
      renditionRef.current = null;
      container.innerHTML = '';
    };
  }, [fileUrl]);

  // Font size via epub.js themes.
  useEffect(() => {
    const rendition = renditionRef.current;
    if (!rendition) return;
    try {
      rendition.themes.fontSize(`${fontSize}%`);
    } catch {
      /* ignore */
    }
  }, [fontSize]);

  const goPrev = useCallback(() => {
    try {
      renditionRef.current?.prev();
    } catch {
      /* ignore */
    }
    pokeChrome();
  }, [pokeChrome]);

  const goNext = useCallback(() => {
    try {
      renditionRef.current?.next();
    } catch {
      /* ignore */
    }
    pokeChrome();
  }, [pokeChrome]);

  // ---- in-book search (Batch 2): iterate spine sections via
  // searchEpub; a jump displays the match's CFI (section-level — the
  // rendition lands at the section start).
  const handleSearch = useCallback(async (query: string) => {
    const book = bookRef.current;
    if (!book) return;
    setSearching(true);
    try {
      const hits = await searchEpub(book, query, currentHrefRef.current ?? undefined);
      setSearchResults(hits);
    } finally {
      setSearching(false);
    }
  }, []);

  const jumpToMatch = useCallback((m: EpubMatch) => {
    setSearchOpen(false);
    try {
      const rendition = renditionRef.current;
      if (!rendition) return;
      if (m.cfi) rendition.display(m.cfi);
      else if (m.href) rendition.display(m.href);
    } catch {
      /* unknown CFI — stay on the current page */
    }
    pokeChrome();
  }, [pokeChrome]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [goNext, goPrev]);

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
        title={bn ? 'EPUB বই' : 'EPUB book'}
        pct={pct}
        pageLabel={`${Math.round(pct * 100)}%`}
        minutesLeft=""
        onPrev={goPrev}
        onNext={goNext}
        onClose={() => {
          if (onClose) onClose();
          else window.history.back();
        }}
        onToggleBookmark={() => undefined}
        bookmarked={false}
        onOpenSettings={() => undefined}
        onOpenSearch={() => setSearchOpen(true)}
        visible={chromeVisible}
        showBookmark={false}
        showSettings={false}
      />

      <div className="mx-auto max-w-3xl px-4 pt-20 pb-28">
        {loading && (
          <div className="py-24 text-center">
            <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-2 border-line border-t-acc" />
            <p className="text-mut">{bn ? 'EPUB লোড হচ্ছে…' : 'Loading EPUB…'}</p>
          </div>
        )}

        {error && (
          <div className="py-24 text-center">
            <p className="text-lg font-semibold mb-2">
              {bn ? 'EPUB খুলতে পারিনি' : 'Could not open the EPUB'}
            </p>
            <p className="text-mut text-sm">
              {bn
                ? 'ফাইলটি পাওয়া যায়নি বা ইন্টারনেট সংযোগে সমস্যা আছে। আবার চেষ্টা করো, অথবা নমুনা পাঠ পড়ো।'
                : 'The file could not be found or there is a connection problem. Try again, or read the sample text instead.'}
            </p>
          </div>
        )}

        <div
          ref={containerRef}
          className={frameCls}
          style={{ height: 'calc(100dvh - 220px)', minHeight: 420 }}
        />

        {!loading && !error && (
          <div className="mt-4 flex items-center justify-center gap-3 text-sm">
            <span className="text-mut">{bn ? 'ফন্ট' : 'Font'}</span>
            <button
              type="button"
              onClick={() => setFontSize((f) => Math.max(80, f - 10))}
              disabled={fontSize <= 80}
              className={ctrlBtnCls}
              aria-label="Smaller font"
            >
              A−
            </button>
            <span className="w-12 text-center text-mut">{fontSize}%</span>
            <button
              type="button"
              onClick={() => setFontSize((f) => Math.min(160, f + 10))}
              disabled={fontSize >= 160}
              className={ctrlBtnCls}
              aria-label="Larger font"
            >
              A+
            </button>
          </div>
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
