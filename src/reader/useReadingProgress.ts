import { useCallback, useEffect, useRef } from 'react';
import {
  getProgress,
  setProgress,
  pushProgressToServer,
  enqueuePendingOp,
} from '../lib/store';
import { isSupabaseConfigured } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';

export type ReadingProgress = {
  pct: number;
  page: number;
  chapter: number;
};

const SAVE_THROTTLE_MS = 5000;

export function useReadingProgress(bookId: string): {
  progress: ReadingProgress | null;
  save: (pct: number, page: number, chapter: number) => void;
} {
  const { user } = useAuth();
  const lastSaveRef = useRef(0);
  const pendingRef = useRef<ReadingProgress | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const userIdRef = useRef<string | undefined>(user?.id);
  userIdRef.current = user?.id;

  // B12: a failed cloud save is queued for retry (flushed on login /
  // `online` by src/lib/sync.ts) instead of being lost. The cloud
  // `reading_progress.book_id` is a UUID FK, so the slug is resolved
  // server-side via pushProgressToServer — upserting the slug itself
  // would fail the FK check on every save.
  const doSave = useCallback(
    (p: ReadingProgress) => {
      // Local first — always.
      try {
        setProgress(bookId, p);
      } catch {
        // Local storage failure must never break reading.
      }
      // Cloud sync only when a user is logged in and Supabase is configured.
      if (!isSupabaseConfigured() || !userIdRef.current) return;
      const userId = userIdRef.current;
      void (async () => {
        const ok = await pushProgressToServer(userId, bookId, p);
        if (!ok) {
          enqueuePendingOp(
            'progress',
            userId,
            { bookId, pct: p.pct, page: p.page, chapter: p.chapter },
            `progress:${bookId}`,
          );
        }
      })();
    },
    [bookId],
  );

  const save = useCallback(
    (pct: number, page: number, chapter: number) => {
      const p: ReadingProgress = {
        pct: Math.max(0, Math.min(1, pct)),
        page,
        chapter,
      };
      const now = Date.now();
      if (now - lastSaveRef.current >= SAVE_THROTTLE_MS) {
        lastSaveRef.current = now;
        pendingRef.current = null;
        if (timerRef.current) {
          clearTimeout(timerRef.current);
          timerRef.current = null;
        }
        doSave(p);
      } else {
        // Remember the latest position and flush it when the window opens.
        pendingRef.current = p;
        if (!timerRef.current) {
          timerRef.current = setTimeout(() => {
            timerRef.current = null;
            if (pendingRef.current) {
              lastSaveRef.current = Date.now();
              const flush = pendingRef.current;
              pendingRef.current = null;
              doSave(flush);
            }
          }, SAVE_THROTTLE_MS - (now - lastSaveRef.current));
        }
      }
    },
    [doSave],
  );

  // B13: flush any pending save when the reader closes/unmounts — do
  // not rely only on the 5s timer. The position is queued optimistically
  // as well as saved directly: the queue entry is deduped by book and
  // the cloud upsert is idempotent, so a double delivery is harmless,
  // but a save cut off by the tab closing is not lost.
  const flushPending = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const p = pendingRef.current;
    if (!p) return;
    pendingRef.current = null;
    try {
      setProgress(bookId, p);
    } catch {
      /* ignore */
    }
    if (isSupabaseConfigured() && userIdRef.current) {
      enqueuePendingOp(
        'progress',
        userIdRef.current,
        { bookId, pct: p.pct, page: p.page, chapter: p.chapter },
        `progress:${bookId}`,
      );
      doSave(p);
    }
  }, [bookId, doSave]);

  useEffect(() => {
    window.addEventListener('pagehide', flushPending);
    return () => {
      window.removeEventListener('pagehide', flushPending);
      flushPending();
    };
  }, [flushPending]);

  let progress: ReadingProgress | null = null;
  try {
    progress = getProgress(bookId) ?? null;
  } catch {
    progress = null;
  }

  return { progress, save };
}
