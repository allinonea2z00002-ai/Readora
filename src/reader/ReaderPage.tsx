import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { TEXTS } from '../data/texts';
import type { Book } from '../data/books';
import { fetchBookBySlug, requestBookFileUrl } from '../lib/catalog';
import type { BookFileErrorKind } from '../lib/catalog';
import { isBookOwned } from '../lib/purchases';
import { isSupabaseConfigured } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useApp } from '../contexts/AppContext';
import TextReader from './TextReader';
import PdfReader from './PdfReader';
import EpubReader from './EpubReader';
import { useReadingProgress } from './useReadingProgress';
import { logActivity } from '../lib/follows';
import { checkAllBadges } from '../lib/badges';
import { recordCurrentBook } from '../lib/sync';
import { fetchQuiz } from '../lib/quizzes';
import type { Quiz } from '../data/quizzes';
import QuizCard from '../components/QuizCard';

export default function ReaderPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, isPremium } = useAuth();
  const { lang } = useApp();
  const bn = lang === 'bn';

  // Jump target from NotesPage: /read/:id?chapter=&para=&hl= — the chapter
  // + paragraph to land on, and the highlight id to flash once rendered.
  // Invalid numbers fall back to 0.
  const location = useLocation();
  const search = new URLSearchParams(location.search);
  const anchorChapter = search.get('chapter');
  const anchorPara = search.get('para');
  const focusHl = search.get('hl');
  const initialAnchor =
    anchorChapter !== null && anchorPara !== null
      ? { chapter: Number(anchorChapter) || 0, para: Number(anchorPara) || 0 }
      : undefined;
  const focusHighlightId = focusHl ?? undefined;

  // Book comes from the catalog layer (Supabase when configured, the
  // offline fallback in src/data/books.ts otherwise). `undefined` = still
  // loading, `null` = not found.
  const [book, setBook] = useState<Book | null | undefined>(undefined);
  const { progress, save } = useReadingProgress(id ?? '');

  // Batch 2 — log "finished a book" once per book (activity feed +
  // badges). The ref resets when the reader opens another book.
  const finishedLoggedRef = useRef(false);
  useEffect(() => {
    finishedLoggedRef.current = false;
  }, [id]);
  const logFinishedOnce = useCallback(() => {
    if (!user || !id || finishedLoggedRef.current) return;
    finishedLoggedRef.current = true;
    void logActivity(user.id, 'finished', id);
    void checkAllBadges(user.id);
  }, [user, id]);

  // Quiz (batch 4) state: offered when the book is actually finished
  // (pct >= 0.99). `gated` is defined below, next to the progress
  // handlers, because it needs the `owned` state declared further down;
  // the premium sample branch reuses the same handlers and its pct can
  // reach 1.0 on chapter 1 alone, so a gated reader must never trigger it.
  const [quizOffer, setQuizOffer] = useState(false);
  const [quizOpen, setQuizOpen] = useState(false);
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [quizLoading, setQuizLoading] = useState(false);

  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [fileState, setFileState] = useState<'idle' | 'loading' | 'ready' | 'fallback'>(
    'idle',
  );

  // Why the file request failed (null = no specific reason — the generic
  // "no content" screen stays, e.g. the 14 demo books with no file).
  const [fileError, setFileError] = useState<BookFileErrorKind | null>(null);
  // Bumped by the retry button so the file-URL effect runs again.
  const [fileRetry, setFileRetry] = useState(0);

  // Feature 7 — owned-book check: a completed single-book purchase
  // unlocks the full book exactly like Premium. Only needed for premium
  // books when the reader is not already premium; `ownedChecked` tells
  // the gate below whether the answer is in yet, so an owned book never
  // flashes the premium sample first.
  const [owned, setOwned] = useState(false);
  const [ownedChecked, setOwnedChecked] = useState(false);

  useEffect(() => {
    setOwned(false);
    setOwnedChecked(false);
    if (!book || book.tier !== 'premium' || isPremium || !user || !isSupabaseConfigured()) {
      setOwnedChecked(true);
      return;
    }
    let cancelled = false;
    void isBookOwned(user.id, book.id).then((o) => {
      if (cancelled) return;
      setOwned(o);
      setOwnedChecked(true);
    });
    return () => {
      cancelled = true;
    };
  }, [book, isPremium, user]);

  const goBack = useCallback(() => {
    if (id) navigate(`/book/${id}`);
    else navigate('/');
  }, [id, navigate]);

  // Retry the file-URL request (the "আবার চেষ্টা করুন" button on the
  // diagnostic screen) — bumps fileRetry so the effect above runs again.
  const retryFile = useCallback(() => {
    setFileError(null);
    setFileRetry((n) => n + 1);
  }, []);

  // Quiz (batch 4): load the book's quiz on demand.
  const openQuiz = useCallback(() => {
    if (!id) return;
    setQuizOpen(true);
    setQuizLoading(true);
    void fetchQuiz(id).then((q) => {
      setQuiz(q);
      setQuizLoading(false);
    });
  }, [id]);

  useEffect(() => {
    let cancelled = false;
    setBook(undefined);
    setFileUrl(null);
    setFileState('idle');
    setFileError(null);
    void fetchBookBySlug(id ?? '').then((b) => {
      if (!cancelled) setBook(b);
    });
    return () => {
      cancelled = true;
    };
  }, [id]);

  // File URL — requested ONLY after the premium gate passes, and only from
  // the server-side `book-file-url` Edge Function (supabase.functions.invoke).
  // There is no direct client-side signed-URL minting for book files
  // anywhere: the function looks the file path up server-side, re-checks the
  // premium purchase for premium books, and returns a 10-minute signed URL
  // (never a raw storage path). A non-premium reader never gets a file URL
  // for a premium book — only the chapter-1 sample rendered below.
  // Feature 7: an owned book (completed single-book purchase) passes this
  // gate the same way Premium does. The file itself still comes only from
  // `book-file-url` — which needs its owned-book branch (see
  // .integration/feature-6-7-patch.md) or the request 403s and the reader
  // falls back to the built-in sample text below.
  useEffect(() => {
    if (book === undefined) return;
    if (!book) {
      setFileState('fallback');
      setFileError(null);
      setFileUrl(null);
      return;
    }
    if (book.tier === 'premium' && !isPremium && !owned) {
      // Still checking ownership for a signed-in reader — wait before
      // falling back to the sample, so an owned book does not flash the
      // premium gate.
      if (user && !ownedChecked) return;
      setFileState('fallback');
      setFileError(null);
      setFileUrl(null);
      return;
    }
    if (!isSupabaseConfigured()) {
      setFileState('fallback');
      setFileError(null);
      setFileUrl(null);
      return;
    }
    let cancelled = false;
    setFileState('loading');
    setFileError(null);
    void requestBookFileUrl(book.id).then((result) => {
      if (cancelled) return;
      if (result.url) {
        setFileUrl(result.url);
        setFileState('ready');
      } else {
        setFileUrl(null);
        // The specific reason (auth / not-found / network / …) is kept
        // so the fallback screen below can say it; 'no-file' and null
        // mean "genuinely no file" — the old generic screen stays.
        setFileError(result.error);
        setFileState('fallback');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [book, isPremium, owned, ownedChecked, user, fileRetry]);

  // Quiz (batch 4): `gated` must be visible to the progress handlers below.
  const gated = book !== undefined && book !== null && book.tier === 'premium' && !isPremium && !owned;

  // Returning reader who already finished the book (progress is read
  // from localStorage / Supabase by useReadingProgress).
  useEffect(() => {
    if (!gated && progress && progress.pct >= 0.99) setQuizOffer(true);
  }, [gated, progress?.pct]);

  const handleTextProgress = useCallback(
    (pct: number, page: number, chapter: number) => {
      save(pct, page, chapter);
      recordCurrentBook(id ?? '', pct, page, chapter);
      if (pct >= 0.98 && !gated) logFinishedOnce();
      if (pct >= 0.99 && !gated) setQuizOffer(true);
    },
    [save, id, gated, logFinishedOnce],
  );

  const handlePdfProgress = useCallback(
    (page: number, total: number) => {
      const pct = total > 0 ? page / total : 0;
      save(pct, page - 1, 0);
      recordCurrentBook(id ?? '', pct, page - 1, 0);
      if (pct >= 0.98 && !gated) logFinishedOnce();
      if (pct >= 0.99 && !gated) setQuizOffer(true);
    },
    [save, id, gated, logFinishedOnce],
  );

  const handleEpubProgress = useCallback(
    (pct: number) => {
      save(pct, 0, 0);
      recordCurrentBook(id ?? '', pct, 0, 0);
      if (pct >= 0.98 && !gated) logFinishedOnce();
      if (pct >= 0.99 && !gated) setQuizOffer(true);
    },
    [save, id, gated, logFinishedOnce],
  );

  // While the ownership check is pending for a premium book, stay on the
  // spinner instead of flashing the premium sample for an owned book.
  const ownershipPending =
    book !== undefined &&
    book !== null &&
    book.tier === 'premium' &&
    !isPremium &&
    user !== null &&
    !ownedChecked;

  if (book === undefined || fileState === 'loading' || ownershipPending) {
    return (
      <div className="min-h-dvh bg-readerbg flex flex-col items-center justify-center text-readerink">
        <div className="mb-4 h-8 w-8 animate-spin rounded-full border-2 border-line border-t-acc" />
        <p className="text-mut">{bn ? 'বই খুলছে…' : 'Opening book…'}</p>
      </div>
    );
  }

  if (!book) {
    return (
      <div className="min-h-dvh bg-bg text-ink flex flex-col items-center justify-center px-6 text-center">
        <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mb-4 text-mut">
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4a2 2 0 0 0-2-2H6.5A2.5 2.5 0 0 0 4 4.5v15Z" />
          <path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />
        </svg>
        <h1 className="text-xl font-bold mb-2">
          {bn ? 'বইটি পাওয়া যায়নি' : 'Book not found'}
        </h1>
        <p className="text-mut text-sm mb-6">
          {bn
            ? 'এই ঠিকানায় কোনো বই নেই। লাইব্রেরিতে ফিরে যাও।'
            : 'There is no book at this address. Head back to the library.'}
        </p>
        <Link
          to="/"
          className="px-5 py-2.5 rounded-xl bg-acc text-white font-semibold"
        >
          {bn ? 'লাইব্রেরিতে যাও' : 'Back to library'}
        </Link>
      </div>
    );
  }

  const text = TEXTS[book.id];
  // Feature 7: owned books pass the gate exactly like Premium.
  // (`gated` is defined above the hooks so the progress handlers can use it.)
  const startChapter = progress?.chapter ?? 0;
  const startPage = progress?.page ?? 0;

  // Quiz overlay (batch 4): offered when the book is finished; rendered
  // in the full-book branches only, never in the gated-sample branch.
  const quizOverlay = quizOffer ? (
    <div className="fixed inset-x-0 bottom-24 z-40 flex justify-center px-4 pointer-events-none">
      <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-gold/50 bg-bg shadow-card p-4 text-center">
        <p className="font-bold text-ink">{bn ? 'বই শেষ করেছো!' : 'You finished the book!'}</p>
        <p className="text-sm text-mut mt-1">
          {bn ? 'কুইজ দিয়ে দেখো কতটা মনে আছে।' : 'Take the quiz to see how much you remember.'}
        </p>
        <button type="button" onClick={openQuiz} className="mt-3 px-5 py-2.5 rounded-xl bg-acc text-white font-semibold">
          {bn ? 'কুইজ শুরু করো' : 'Start quiz'}
        </button>
        <button
          type="button"
          onClick={() => setQuizOffer(false)}
          className="mt-2 ml-2 px-4 py-2.5 rounded-xl border border-line text-ink text-sm font-semibold"
        >
          {bn ? 'পরে' : 'Later'}
        </button>
      </div>
      {quizOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 pointer-events-auto" onClick={() => setQuizOpen(false)}>
          <div className="w-full max-w-lg p-3" onClick={(e) => e.stopPropagation()}>
            {quizLoading ? (
              <div className="card p-5 text-center text-mut">{bn ? 'লোড হচ্ছে…' : 'Loading…'}</div>
            ) : quiz ? (
              <QuizCard
                quiz={quiz}
                bookTitle={book.title}
                onFinish={() => setQuizOffer(false)}
                onClose={() => setQuizOpen(false)}
              />
            ) : (
              <div className="card p-5 text-center text-mut">
                {bn ? 'এই বইয়ের কুইজ এখনো তৈরি হয়নি।' : 'No quiz has been made for this book yet.'}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  ) : null;

  // Premium gate: non-premium readers see only the first sample chapter.
  if (gated && text) {
    const sampleText = { chapters: [text.chapters[0]] };
    return (
      <div className="relative">
        <TextReader
          book={book}
          text={sampleText}
          startChapter={0}
          startPage={0}
          onProgress={handleTextProgress}
          onClose={goBack}
          initialAnchor={initialAnchor}
          focusHighlightId={focusHighlightId}
        />
        <div className="fixed inset-x-0 bottom-24 z-40 flex justify-center px-4 pointer-events-none">
          <div className="pointer-events-auto w-full max-w-md rounded-2xl border border-gold/50 bg-bg shadow-card p-4 text-center">
            <p className="font-bold text-ink">
              ✦ {bn ? 'READORA Premium' : 'READORA Premium'}
            </p>
            <p className="text-sm text-mut mt-1">
              {bn
                ? 'পুরো বইটি পড়তে প্রিমিয়াম আনলক করো।'
                : 'Unlock Premium to read the full book.'}
            </p>
            <Link
              to="/premium"
              className="mt-3 inline-block px-5 py-2.5 rounded-xl bg-gold text-black font-semibold"
            >
              {bn ? 'প্রিমিয়াম দেখো' : 'View Premium'}
            </Link>
            <p className="text-xs text-mut mt-2">
              {bn ? 'ডেমো — পেমেন্ট চালু নয়' : 'Demo — payments are not live'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Full file readers (premium members or free books with a stored file).
  if (fileState === 'ready' && fileUrl) {
    if (book.format === 'PDF') {
      return (<><PdfReader fileUrl={fileUrl} startPage={startPage + 1} onProgress={handlePdfProgress} onClose={goBack} />{quizOverlay}</>);
    }
    if (book.format === 'EPUB') {
      return (<><EpubReader fileUrl={fileUrl} onProgress={handleEpubProgress} onClose={goBack} />{quizOverlay}</>);
    }
  }

  // Built-in sample text (fallback when there is no file, or the file failed to load).
  if (text) {
    return (
      <>
        <TextReader
          book={book}
          text={text}
          startChapter={startChapter}
          startPage={startPage}
          onProgress={handleTextProgress}
          onClose={goBack}
          initialAnchor={initialAnchor}
          focusHighlightId={focusHighlightId}
        />
        {quizOverlay}
      </>
    );
  }

  // The file request failed for a specific reason — say which one, and
  // what to do about it. 'no-file' (a book with no stored file, e.g. the
  // 14 demo books) and a null error fall through to the old generic
  // screen below — that case is unchanged.
  if (fileError && fileError !== 'no-file') {
    const detail =
      fileError === 'auth'
        ? {
            title: bn ? 'সেশন শেষ হয়ে গেছে' : 'Your session has expired',
            body: bn
              ? 'আবার লগইন করলে বইটি খুলবে।'
              : 'Sign in again to open this book.',
            action: 'login' as const,
          }
        : fileError === 'forbidden'
          ? {
              title: bn
                ? 'এই বইটি পড়তে প্রিমিয়াম প্রয়োজন'
                : 'Premium is needed to read this book',
              body: bn
                ? 'প্রিমিয়াম আনলক করলে পুরো বইটি পড়তে পারবে।'
                : 'Unlock Premium to read the full book.',
              action: 'premium' as const,
            }
          : fileError === 'not-found'
            ? {
                title: bn ? 'বইয়ের ফাইল পাওয়া যায়নি' : 'Book file not found',
                body: bn
                  ? 'সার্ভারে এই বইয়ের ফাইলটি খুঁজে পাওয়া যায়নি।'
                  : 'The file for this book was not found on the server.',
                action: 'retry' as const,
              }
            : fileError === 'gone'
              ? {
                  title: bn
                    ? 'এই বইটি সরিয়ে ফেলা হয়েছে'
                    : 'This book has been removed',
                  body: bn
                    ? 'বইটি ট্র্যাশে সরিয়ে ফেলা হয়েছে, তাই আর খোলা যাবে না।'
                    : 'This book was moved to Trash, so it can no longer be opened.',
                  action: 'back' as const,
                }
              : fileError === 'server'
                ? {
                    title: bn
                      ? 'সার্ভারে সমস্যা হয়েছে'
                      : 'Something went wrong on the server',
                    body: bn
                      ? 'বইয়ের ফাইল খোলা যায়নি। আবার চেষ্টা করো।'
                      : 'The book file could not be opened. Please try again.',
                    action: 'retry' as const,
                  }
                : {
                    title: bn
                      ? 'ইন্টারনেট সংযোগে সমস্যা'
                      : 'Internet connection problem',
                    body: bn
                      ? 'ইন্টারনেট চেক করে আবার চেষ্টা করো।'
                      : 'Check your internet connection and try again.',
                    action: 'retry' as const,
                  };
    return (
      <div className="min-h-dvh bg-bg text-ink flex flex-col items-center justify-center px-6 text-center">
        <h1 className="text-xl font-bold mb-2">{detail.title}</h1>
        <p className="text-mut text-sm mb-6">{detail.body}</p>
        {detail.action === 'login' ? (
          <Link
            to="/auth"
            className="px-5 py-2.5 rounded-xl bg-acc text-white font-semibold"
          >
            {bn ? 'লগইন করুন' : 'Sign in'}
          </Link>
        ) : detail.action === 'premium' ? (
          <Link
            to="/premium"
            className="px-5 py-2.5 rounded-xl bg-gold text-black font-semibold"
          >
            {bn ? 'প্রিমিয়াম দেখো' : 'View Premium'}
          </Link>
        ) : detail.action === 'retry' ? (
          <button
            type="button"
            onClick={retryFile}
            className="px-5 py-2.5 rounded-xl bg-acc text-white font-semibold"
          >
            {bn ? 'আবার চেষ্টা করুন' : 'Try again'}
          </button>
        ) : null}
        <button
          type="button"
          onClick={goBack}
          className="mt-3 px-5 py-2.5 rounded-xl border border-line text-ink font-semibold"
        >
          {bn ? 'ফিরে যাও' : 'Go back'}
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-bg text-ink flex flex-col items-center justify-center px-6 text-center">
      <h1 className="text-xl font-bold mb-2">
        {bn ? 'এই বইয়ের পাঠ এখনো যোগ হয়নি' : 'This book has no readable content yet'}
      </h1>
      <button
        type="button"
        onClick={goBack}
        className="mt-4 px-5 py-2.5 rounded-xl bg-acc text-white font-semibold"
      >
        {bn ? 'ফিরে যাও' : 'Go back'}
      </button>
    </div>
  );
}
