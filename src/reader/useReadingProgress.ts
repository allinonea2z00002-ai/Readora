import { useCallback, useEffect, useRef } from 'react';
import { getProgress, setProgress } from '../lib/store';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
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

  const doSave = useCallback((p: ReadingProgress) => {
    // Local first — always.
    try {
      setProgress(bookId, p);
    } catch {
      // Local storage failure must never break reading.
    }
    // Cloud sync only when a user is logged in and Supabase is configured.
    if (!isSupabaseConfigured() || !userIdRef.current) return;
    void (async () => {
      try {
        await supabase.from('reading_progress').upsert(
          {
            user_id: userIdRef.current,
            book_id: bookId,
            pct: p.pct,
            page: p.page,
            chapter: p.chapter,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,book_id' },
        );
      } catch {
        // Offline / network failure: local progress is the source of truth.
      }
    })();
  }, [bookId]);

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

  // Flush any pending save when the reader unmounts.
  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (pendingRef.current) {
        try {
          setProgress(bookId, pendingRef.current);
        } catch {
          /* ignore */
        }
        pendingRef.current = null;
      }
    };
  }, [bookId]);

  let progress: ReadingProgress | null = null;
  try {
    progress = getProgress(bookId) ?? null;
  } catch {
    progress = null;
  }

  return { progress, save };
}
