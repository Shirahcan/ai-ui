/**
 * The bad connection (qa-kit 0.51.0, `network slow 3s | offline | normal`): how THIS tab's page requests behave while a
 * walk lives. Kept per walk in sessionStorage, so a page load in the middle of a slow stretch stays slow, and dropped
 * with the walk ({@link forgetNetwork}). The walk's own calls (`x-qa-walk-own`) are never shaped: the capture wrappers
 * skip them before asking.
 */
export type NetworkMode = { mode: 'normal' } | { mode: 'slow'; ms: number } | { mode: 'offline' };

const KEY = 'walk-network';

let current: NetworkMode | null = null;

export function setNetwork(next: NetworkMode): void {
  current = next.mode === 'normal' ? null : next;
  try {
    if (current) sessionStorage.setItem(KEY, JSON.stringify(current));
    else sessionStorage.removeItem(KEY);
  } catch {
    // storage blocked: the mode holds until this page goes
  }
}

/** The mode now: what this page set, else what an earlier page of the same walk set. */
export function network(): NetworkMode {
  if (current) return current;
  try {
    const kept = sessionStorage.getItem(KEY);
    if (kept) return (current = JSON.parse(kept) as NetworkMode);
  } catch {
    // nothing kept
  }
  return { mode: 'normal' };
}

export function forgetNetwork(): void {
  setNetwork({ mode: 'normal' });
}

/** The error a fetch gives on a dropped connection, word for word as browsers give it. */
export function offlineError(): TypeError {
  return new TypeError('Failed to fetch');
}

export const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
