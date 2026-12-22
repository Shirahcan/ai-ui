import { useEffect, useState } from 'react';

/** How long a scene takes to clear once its turn is over. */
export const SCENE_LEAVE_MS = 600;

/**
 * What has just stopped being shown, for as long as it takes to leave: the page fades it out over what comes next
 * instead of cutting. Null once it is gone. Give it something `===` can compare (a name, a number).
 */
export function useLeaving<K extends string | number>(current: K | null, ms = SCENE_LEAVE_MS): K | null {
  const [seen, setSeen] = useState<{ current: K | null; leaving: K | null }>({ current, leaving: null });
  if (seen.current !== current) setSeen({ current, leaving: seen.current });
  const leaving = seen.current === current ? seen.leaving : seen.current;

  useEffect(() => {
    if (leaving === null) return undefined;
    const timer = setTimeout(() => setSeen((s) => ({ ...s, leaving: null })), ms);
    return () => clearTimeout(timer);
  }, [leaving, ms]);

  return leaving === current ? null : leaving;
}
