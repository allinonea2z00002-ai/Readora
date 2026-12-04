import { useApp } from '../contexts/AppContext'

export type ReaderChromeProps = {
  title: string;
  pct: number;
  pageLabel: string;
  minutesLeft: string;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onToggleBookmark: () => void;
  bookmarked: boolean;
  onOpenSettings: () => void;
  /** Open the in-book search panel (Batch 2). Hidden when omitted. */
  onOpenSearch?: () => void;
  /** Open the character sheet (Batch 5, feature 2). Hidden when omitted. */
  onOpenCharacters?: () => void;
  visible: boolean;
  canPrev?: boolean;
  /** Hide the bookmark star (e.g. PDF/EPUB readers, where position bookmarks don't apply). */
  showBookmark?: boolean;
  /** Hide the settings gear (e.g. PDF/EPUB readers, which have their own controls). */
  showSettings?: boolean;
  /** Hide the floating bottom bar (progress + prev/next). The PDF reader
   *  passes false: its own sticky control bar already holds zoom, mode,
   *  page input, prev/next and progress, and two bottom bars overlap —
   *  the fixed chrome bar used to cover the sticky one. */
  showBottomBar?: boolean;
};

export default function ReaderChrome({
  title,
  pct,
  pageLabel,
  minutesLeft,
  onPrev,
  onNext,
  onClose,
  onToggleBookmark,
  bookmarked,
  onOpenSettings,
  onOpenSearch,
  onOpenCharacters,
  visible,
  canPrev = true,
  showBookmark = true,
  showSettings = true,
  showBottomBar = true,
}: ReaderChromeProps) {
  const { theme, t } = useApp()
  const barCls = visible
    ? 'translate-y-0 opacity-100'
    : 'opacity-0 pointer-events-none';
  const topCls = visible ? '' : '-translate-y-full';
  const botCls = visible ? '' : 'translate-y-full';

  // Per-theme reader chrome: editorial = warm cream bars with gold
  // progress + serif title; minimal = flat white bars, square corners;
  // library = light-green compact bars; ivory = default glass bars.
  const barSurfaceCls =
    theme === 'editorial'
      ? 'flex items-center gap-1 rounded-2xl border border-[#e6d9ba] bg-[#fffaf0]/95 px-2 py-1.5 shadow-[0_6px_18px_rgba(90,70,25,0.12)] backdrop-blur'
      : theme === 'minimal'
        ? 'flex items-center gap-1 rounded-xl border border-line bg-white px-2 py-1.5'
        : theme === 'library'
          ? 'flex items-center gap-1 rounded-xl border border-line bg-[#f6f9f6]/95 px-2 py-1.5 shadow-card backdrop-blur'
          : 'flex items-center gap-1 rounded-2xl bg-glass border border-line shadow-card backdrop-blur px-2 py-1.5'
  const botSurfaceCls =
    theme === 'editorial'
      ? 'rounded-2xl border border-[#e6d9ba] bg-[#fffaf0]/95 px-3 pt-2.5 pb-2 shadow-[0_6px_18px_rgba(90,70,25,0.12)] backdrop-blur'
      : theme === 'minimal'
        ? 'rounded-xl border border-line bg-white px-3 pt-2.5 pb-2'
        : theme === 'library'
          ? 'rounded-xl border border-line bg-[#f6f9f6]/95 px-3 pt-2.5 pb-2 shadow-card backdrop-blur'
          : 'rounded-2xl bg-glass border border-line shadow-card backdrop-blur px-3 pt-2.5 pb-2'
  const progressCls =
    theme === 'editorial'
      ? 'block h-full rounded-full bg-gold transition-[width] duration-300'
      : 'block h-full rounded-full bg-acc transition-[width] duration-300'
  const titleCls =
    theme === 'minimal' || theme === 'library'
      ? 'flex-1 min-w-0 truncate text-center font-semibold text-ink text-[15px] px-1'
      : 'flex-1 min-w-0 truncate text-center font-serif font-semibold text-ink text-[15px] px-1'

  return (
    <>
      {/* Floating top bar */}
      <div
        className={`fixed top-0 inset-x-0 z-40 transition-all duration-300 ${barCls} ${topCls}`}
      >
        <div className="mx-auto max-w-3xl px-3 pt-3">
          <div className={barSurfaceCls}>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close reader"
              className="shrink-0 w-9 h-9 rounded-xl grid place-items-center text-ink hover:bg-chip transition-colors"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="w-5 h-5">
                <path d="M15 5l-7 7 7 7" />
              </svg>
            </button>
            <h3 className={titleCls}>
              {title}
            </h3>
            {showBookmark && (
              <button
                type="button"
                onClick={onToggleBookmark}
                aria-label="Bookmark"
                className={`shrink-0 w-9 h-9 rounded-xl grid place-items-center transition-colors hover:bg-chip ${bookmarked ? 'text-gold' : 'text-ink'}`}
              >
                <svg viewBox="0 0 24 24" fill={bookmarked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" className="w-5 h-5">
                  <path d="M6 3h12v18l-6-4.5L6 21z" />
                </svg>
              </button>
            )}
            {onOpenSearch && (
              <button
                type="button"
                onClick={onOpenSearch}
                aria-label={t('inBookSearch')}
                className="shrink-0 w-9 h-9 rounded-xl grid place-items-center text-ink hover:bg-chip transition-colors"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="w-5 h-5">
                  <circle cx="11" cy="11" r="7" />
                  <path d="m20 20-3.5-3.5" />
                </svg>
              </button>
            )}
            {onOpenCharacters && (
              <button
                type="button"
                onClick={onOpenCharacters}
                aria-label={t('charactersTitle')}
                className="shrink-0 w-9 h-9 rounded-xl grid place-items-center text-ink hover:bg-chip transition-colors"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5">
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                  <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                </svg>
              </button>
            )}
            {showSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Reader settings"
                className="shrink-0 w-9 h-9 rounded-xl grid place-items-center text-ink hover:bg-chip transition-colors"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="w-5 h-5">
                  <path d="M4 8h10M18 8h2M4 16h2M10 16h10" />
                  <circle cx="16" cy="8" r="2.2" />
                  <circle cx="8" cy="16" r="2.2" />
                </svg>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Floating bottom bar — omitted when the reader has its own
          bottom control bar (PDF reader: showBottomBar={false}). */}
      {showBottomBar && (
      <div
        className={`fixed bottom-0 inset-x-0 z-40 transition-all duration-300 ${barCls} ${botCls}`}
      >
        <div className="mx-auto max-w-3xl px-3 pb-3">
          <div className={botSurfaceCls}>
            <div className="h-1.5 rounded-full bg-line overflow-hidden">
              <i
                className={progressCls}
                style={{ width: `${Math.round(pct * 100)}%` }}
              />
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <button
                type="button"
                onClick={onPrev}
                disabled={!canPrev}
                aria-label="Previous"
                className="shrink-0 w-9 h-9 rounded-xl grid place-items-center text-ink hover:bg-chip transition-colors disabled:opacity-30 disabled:pointer-events-none"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="w-5 h-5">
                  <path d="M15 5l-7 7 7 7" />
                </svg>
              </button>
              <div className="flex-1 min-w-0 text-center text-[13px] text-mut truncate">
                {pageLabel}
                {pageLabel && minutesLeft ? ' · ' : ''}
                {minutesLeft}
              </div>
              <button
                type="button"
                onClick={onNext}
                aria-label="Next"
                className="shrink-0 w-9 h-9 rounded-xl grid place-items-center text-ink hover:bg-chip transition-colors"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="w-5 h-5">
                  <path d="m9 5 7 7-7 7" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </div>
      )}
    </>
  );
}
