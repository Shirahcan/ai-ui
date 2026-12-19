import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { DictationConfig } from './session';
import type { LiveVoiceAvailability } from './voiceNote';

export interface LiveVoice {
  /** Offer the live microphone. True until the product says otherwise, and always without an `availability` call. */
  live: boolean;
  /** Offer a voice note instead (live is out, and the product can still write a note down). */
  voiceNote: boolean;
  availability: LiveVoiceAvailability | null;
  /** Ask again now, e.g. after a phrase was refused. */
  recheck: () => void;
}

const RECHECK_MS = 5 * 60 * 1000;

/**
 * Whether live dictation is offered right now (1.159, self-hosted-stt 03b). Asked on mount, every 5 minutes, at
 * the moment the product said it would be back, and whenever the composer calls `recheck`.
 *
 * ⚠ A FAILED CHECK KEEPS THE LAST ANSWER. Not knowing is not "used up": the live microphone stays, and its own
 * errors explain a refusal.
 */
export function useLiveVoiceAvailability(config: DictationConfig | undefined): LiveVoice {
  const fetcher = config?.availability;
  const fetcherRef = useRef(fetcher);
  useLayoutEffect(() => {
    fetcherRef.current = fetcher;
  });

  const [availability, setAvailability] = useState<LiveVoiceAvailability | null>(null);
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;

    return () => {
      aliveRef.current = false;
    };
  }, []);

  const recheck = useCallback(() => {
    const ask = fetcherRef.current;
    if (!ask) return;
    ask()
      .then((next) => {
        if (aliveRef.current) setAvailability(next);
      })
      .catch(() => {
        // Keep the last answer: see the note above.
      });
  }, []);

  const has = Boolean(fetcher);
  useEffect(() => {
    if (!has) return undefined;
    recheck();
    const id = window.setInterval(recheck, RECHECK_MS);

    return () => window.clearInterval(id);
  }, [has, recheck]);

  // Back at the time the product named (plus a moment, so the service has rolled over).
  const retryAt = availability && !availability.liveAvailable ? availability.retryAt : null;
  useEffect(() => {
    if (!retryAt) return undefined;
    const wait = Date.parse(retryAt) - Date.now();
    if (!(wait > 0)) return undefined;
    const id = window.setTimeout(recheck, Math.min(wait + 5000, 2_147_000_000));

    return () => window.clearTimeout(id);
  }, [retryAt, recheck]);

  return {
    live: !has || availability === null || availability.liveAvailable,
    voiceNote: Boolean(config?.voiceNote) && availability !== null && !availability.liveAvailable && availability.voiceNoteAvailable,
    availability,
    recheck,
  };
}
