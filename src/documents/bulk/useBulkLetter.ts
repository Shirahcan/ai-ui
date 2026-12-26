import { useCallback, useEffect, useRef, useState } from 'react';
import { isBulkDraft, type BulkChanges, type BulkLetterApi, type BulkLetterShown } from './api';

export interface BulkLetterWork {
  letter: BulkLetterShown | null;
  /** The first look failed: nothing can be shown. */
  failed: string | null;
  /** The last change that was refused, in the server's words. */
  wrong: string | null;
  /** Blank id or `@name` => what was wrong with it. */
  faults: Record<string, string>;
  busy: boolean;
  again: () => void;
  keep: (changes: BulkChanges) => Promise<boolean>;
  sheet: (file: File) => Promise<boolean>;
  send: (people: number) => Promise<boolean>;
  cancel: () => Promise<boolean>;
  retry: () => Promise<boolean>;
  /** Once every change made so far has been saved: how the letter stands. Await it before going to the next step. */
  settled: () => Promise<BulkLetterShown | null>;
}

const EVERY_MS = 3000;
const said = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * One letter for many people, kept on the server as it is worked on (1.220.0). Changes are saved one after another, in the
 * order they were made, and only the newest answer is shown, so a slow save never puts an old answer back on the screen.
 */
export function useBulkLetter(api: BulkLetterApi, id: string | null, onError?: (error: unknown) => void): BulkLetterWork {
  const [known, setKnown] = useState<{ id: string; letter: BulkLetterShown | null; failed: string | null } | null>(null);
  const [wrong, setWrong] = useState<{ said: string; faults: Record<string, string> } | null>(null);
  const [waiting, setWaiting] = useState(0);
  const line = useRef<Promise<unknown>>(Promise.resolve());
  const made = useRef(0);
  const latest = useRef<BulkLetterShown | null>(null);
  const tell = useRef(onError);
  useEffect(() => { tell.current = onError; });

  const show = useCallback((of: string, letter: BulkLetterShown) => {
    latest.current = letter;
    setKnown({ id: of, letter, failed: null });
  }, []);

  const load = useCallback(async () => {
    if (id === null) return;
    const before = made.current;
    try {
      const letter = await api.show(id);
      if (made.current === before) show(id, letter);
    } catch (e) {
      setKnown((k) => (k?.id === id && k.letter ? k : { id, letter: null, failed: said(e) }));
      tell.current?.(e);
    }
  }, [api, id, show]);

  useEffect(() => {
    latest.current = null;
    void load();
  }, [load]);

  const letter = known?.id === id ? known.letter : null;
  const moving = letter?.status === 'sending' || (isBulkDraft(letter) && letter.sheet?.status === 'reading');
  useEffect(() => {
    if (!moving) return undefined;
    const every = setInterval(() => { if (document.visibilityState !== 'hidden') void load(); }, EVERY_MS);
    return () => clearInterval(every);
  }, [moving, load]);

  const act = useCallback((run: (id: string) => Promise<BulkLetterShown>): Promise<boolean> => {
    if (id === null) return Promise.resolve(false);
    const mine = ++made.current;
    setWaiting((n) => n + 1);
    const done = line.current.then(async () => {
      try {
        const now = await run(id);
        latest.current = now;
        if (mine === made.current) { show(id, now); setWrong(null); }
        return true;
      } catch (e) {
        setWrong({ said: said(e), faults: (e as { missing?: Record<string, string> }).missing ?? {} });
        // What was saved before the one that was refused still stands.
        if (mine === made.current && latest.current) show(id, latest.current);
        tell.current?.(e);
        return false;
      } finally {
        setWaiting((n) => n - 1);
      }
    });
    line.current = done;
    return done;
  }, [id, show]);

  return {
    letter,
    failed: known?.id === id ? known.failed : null,
    wrong: wrong?.said ?? null,
    faults: wrong?.faults ?? {},
    busy: waiting > 0,
    again: () => void load(),
    keep: useCallback((changes) => act((of) => api.keep(of, changes)), [act, api]),
    sheet: useCallback((file) => act((of) => api.sheet(of, file)), [act, api]),
    send: useCallback((people) => act((of) => api.send(of, people)), [act, api]),
    cancel: useCallback(() => act((of) => api.cancel(of)), [act, api]),
    retry: useCallback(() => act((of) => api.again(of)), [act, api]),
    settled: useCallback(async () => {
      let seen: unknown;
      do { seen = line.current; await seen; } while (seen !== line.current);
      return latest.current;
    }, []),
  };
}
