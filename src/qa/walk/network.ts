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

/**
 * The app's own navigation data (a Next.js router request: `RSC: 1` header or `?_rsc=`), which `offline` never drops
 * (2026-12-14, messaging suite). Dropping it made Next fall back to a full page load, and with the mode kept across
 * loads the reloaded page could not even read the session: it drew an empty shell, never the page's own "could not
 * load" state the walk was looking for. A walk's `offline` means the SERVICE is unreachable while the page is open.
 */
export function isAppNavigation(input: RequestInfo | URL, init?: RequestInit): boolean {
  try {
    const url = input instanceof Request ? input.url : String(input);
    if (/[?&]_rsc=/.test(url)) return true;
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    return headers.get('RSC') === '1' || headers.has('Next-Router-State-Tree');
  } catch {
    return false;
  }
}

/** The error a fetch gives on a dropped connection, word for word as browsers give it. */
export function offlineError(): TypeError {
  return new TypeError('Failed to fetch');
}

export const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
