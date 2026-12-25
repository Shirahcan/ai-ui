import { useCallback, useEffect, useRef, useState } from 'react';
import type { TranslatedDocumentApi, TranslatedDocumentState } from './types';

const POLL_MS = 2500;

/**
 * One document's state, asked again while a check or a translation is under way.
 *
 * ⚠ OPENING ASKS, IT NEVER STARTS: AI runs only when the reader presses something. `api` must keep its identity between
 * renders (memoise it), or every render would ask again.
 */
export function useTranslatedDocument(api: TranslatedDocumentApi, onError: (error: unknown) => void) {
  const [state, setState] = useState<TranslatedDocumentState | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  // An answer to an older question never overwrites a newer one (a slow poll after the reader picked another language).
  const asked = useRef(0);

  const ask = useCallback(async (question: () => Promise<TranslatedDocumentState>, quiet = false) => {
    const mine = ++asked.current;
    if (!quiet) setBusy(true);
    try {
      const answer = await question();
      if (mine === asked.current) {
        setState(answer);
        setFailed(false);
      }
      return true;
    } catch (e) {
      // A poll that missed once is asked again; anything the reader pressed is told.
      if (!quiet) onError(e);
      return false;
    } finally {
      if (!quiet) setBusy(false);
    }
  }, [onError]);

  useEffect(() => {
    let gone = false;
    const mine = ++asked.current;
    api.state(null).then(
      (s) => { if (!gone && mine === asked.current) setState(s); },
      (e) => { if (!gone) { setFailed(true); onError(e); } },
    );
    return () => { gone = true; };
  }, [api, onError]);

  const target = state?.target ?? null;
  const pending = state?.offer === 'checking' || state?.translation?.status === 'queued' || state?.translation?.status === 'working';

  useEffect(() => {
    if (!pending || busy) return;
    const timer = window.setInterval(() => void ask(() => api.state(target), true), POLL_MS);
    return () => window.clearInterval(timer);
  }, [pending, busy, target, api, ask]);

  return { state, failed, busy, pending, ask };
}

/** The file for this version. The one before it stays until the new one is here. */
export function useFile(load: (() => Promise<Blob>) | null, version: string, onError: (error: unknown) => void) {
  const [file, setFile] = useState<{ version: string; blob: Blob } | null>(null);

  useEffect(() => {
    if (load === null) return;
    let gone = false;
    load().then(
      (blob) => {
        if (!gone) setFile({ version, blob });
      },
      (e) => { if (!gone) onError(e); },
    );
    return () => { gone = true; };
  }, [load, version, onError]);

  return { file, loading: load !== null && file?.version !== version };
}
