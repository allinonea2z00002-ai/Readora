import { useState } from 'react';
import { useApp } from '../contexts/AppContext';
import type { SearchMatch } from '../lib/bookSearch';

export type InBookSearchProps<M extends SearchMatch = SearchMatch> = {
  /** Called with the trimmed query when the user searches. The parent
   *  runs the matching search function and passes the hits back as
   *  `results`. */
  onSearch: (query: string) => void;
  results: M[];
  searching: boolean;
  /** Jump to a match (parent closes the panel and navigates). */
  onJump: (m: M) => void;
  onClose: () => void;
};

/** Short location label per match kind, e.g. "পৃষ্ঠা 12" / "অধ্যায় 3". */
function locationLabel(m: SearchMatch, t: (key: string) => string): string {
  if (m.kind === 'pdf') return `${t('inBookSearchPage')} ${m.page}`;
  if (m.kind === 'epub') return m.href ? m.href.split('/').pop() ?? '' : '';
  if ('chapter' in m) return `${t('inBookSearchChapter')} ${m.chapter + 1}`;
  return '';
}

/** The context snippet with the query emphasised via start/end offsets. */
function Snippet({ m }: { m: SearchMatch }) {
  const { context, start, end } = m;
  const s = Math.max(0, Math.min(start, context.length));
  const e = Math.max(s, Math.min(end, context.length));
  return (
    <span className="text-sm leading-relaxed text-ink2">
      {s > 0 ? '…' : ''}
      {context.slice(0, s)}
      <mark
        className="rounded px-0.5 font-semibold text-ink"
        style={{ background: 'var(--gold)' }}
      >
        {context.slice(s, e)}
      </mark>
      {context.slice(e)}
      {e < context.length ? '…' : ''}
    </span>
  );
}

export default function InBookSearch<M extends SearchMatch>({
  onSearch,
  results,
  searching,
  onJump,
  onClose,
}: InBookSearchProps<M>) {
  const { t } = useApp();
  const [query, setQuery] = useState('');
  const [hasSearched, setHasSearched] = useState(false);

  const submit = () => {
    const q = query.trim();
    if (!q || searching) return;
    setHasSearched(true);
    onSearch(q);
  };

  const searched = hasSearched && !searching && results.length === 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40"
      onClick={onClose}
      role="dialog"
      aria-label={t('inBookSearch')}
    >
      <div
        className="card m-3 flex max-h-[80dvh] w-full max-w-lg flex-col p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-lg font-bold text-ink">{t('inBookSearch')}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-ink hover:bg-chip"
          >
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className="mb-1 flex gap-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                submit();
              }
            }}
            placeholder={t('inBookSearchPh')}
            className="input flex-1"
            autoFocus
            aria-label={t('inBookSearch')}
          />
          <button
            type="button"
            onClick={submit}
            disabled={!query.trim() || searching}
            className="btn-gold shrink-0 disabled:opacity-40"
          >
            {t('inBookSearchBtn')}
          </button>
        </div>
        <p className="mb-3 text-xs text-mut">{t('inBookSearchHint')}</p>

        {searching ? (
          <div className="flex items-center justify-center gap-2 py-8">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-line border-t-acc" />
            <p className="text-sm text-mut">{t('inBookSearchSearching')}</p>
          </div>
        ) : (
          <>
            <p className="mb-2 text-sm font-semibold text-ink" aria-live="polite">
              {results.length > 0
                ? `${results.length} ${t('inBookSearchResults')}`
                : searched
                  ? t('inBookSearchNoResults')
                  : ''}
            </p>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto pr-1">
              {results.map((m, i) => (
                <button
                  key={`${m.kind}-${i}-${m.start}`}
                  type="button"
                  onClick={() => onJump(m)}
                  className="w-full rounded-xl border border-line bg-chip px-3 py-2.5 text-left hover:border-gold"
                >
                  {locationLabel(m, t) && (
                    <span className="mb-1 block text-xs font-semibold text-gold">
                      {locationLabel(m, t)}
                    </span>
                  )}
                  <Snippet m={m} />
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
