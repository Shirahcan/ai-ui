import { useCallback, useEffect, useRef, useState } from 'react';
import type { CompareApi, CompareState } from './compare';

export const COMPARE_POLL_MS = 2500;
/** A dropped connection is not a failed comparison: only this many in a row are said. */
const TRIES = 4;

/** A comparison followed until it is ready or failed. `lost` is why it can no longer be followed; `again` picks it up. */
export function useComparison(api: CompareApi): { state: CompareState | null; lost: unknown; again: () => void } {
  const [state, setState] = useState<{ of: CompareApi; is: CompareState } | null>(null);
  const [lost, setLost] = useState<{ of: CompareApi; why: unknown } | null>(null);
  const [round, setRound] = useState(0);
  const missed = useRef(0);

  useEffect(() => {
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    missed.current = 0;
    const ask = () => {
      api.state().then((is) => {
        if (gone) return;
        missed.current = 0;
        setState({ of: api, is });
        if (is.status === 'queued' || is.status === 'working') timer = setTimeout(ask, COMPARE_POLL_MS);
      }, (why: unknown) => {
        if (gone) return;
        // Refused outright (gone, not theirs) or unreachable for a while: say so. Otherwise ask again.
        const status = (why as { status?: number; response?: { status?: number } } | null)?.status ?? (why as { response?: { status?: number } } | null)?.response?.status ?? 0;
        if ((status >= 400 && status < 500 && status !== 429) || ++missed.current >= TRIES) setLost({ of: api, why });
        else timer = setTimeout(ask, COMPARE_POLL_MS * missed.current);
      });
    };
    ask();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [api, round]);

  const again = useCallback(() => {
    setLost(null);
    setRound((n) => n + 1);
  }, []);
  return { state: state?.of === api ? state.is : null, lost: lost?.of === api ? lost.why : null, again };
}
