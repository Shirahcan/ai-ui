/**
 * The bad connection (qa-kit 0.51.0, `network slow 3s | offline | normal`): how THIS tab's page requests behave while a
 * walk lives. Kept per walk in sessionStorage, so a page load in the middle of a slow stretch stays slow, and dropped
 * with the walk ({@link forgetNetwork}). The walk's own calls (`x-qa-walk-own`) are never shaped: the capture wrappers
 * skip them before asking.
 */
export type NetworkMode = { mode: 'normal' } | { mode: 'slow'; ms: number } | { mode: 'offline' };

const KEY = 'walk-network';

let current: NetworkMode | null = null;
/** The walk this tab is taking now ({@link networkOwner}); a kept mode applies only to the walk that set it. */
let owner: string | null = null;

type Kept = NetworkMode & { walk?: string | null; at?: number };

/** How long a kept mode may shape a page load before the runtime has confirmed its walk is still live. */
export const KEPT_EARLY_MS = 30 * 60 * 1000;

/**
 * The walk a page load should shape from its FIRST request (2026-12-17, Portify: after a full page load the runtime
 * adopted the walk only after its own read, so the page's first requests went out on a normal connection and an
 * `offline` / `slow` page check never saw its error or loading state). A kept slow or offline mode set recently, else
 * null. The runtime forgets it at once if that walk is not live in this tab ({@link forgetNetwork}).
 */
export function keptShapedWalk(now: number = Date.now()): string | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Kept | null;
    if (!kept || kept.mode === 'normal' || !kept.walk || typeof kept.at !== 'number') return null;
    return now - kept.at < KEPT_EARLY_MS ? kept.walk : null;
  } catch {
    return null;
  }
}

/**
 * ⚠ The mode belongs to ONE walk (2026-12-14, Portify): an `offline` walk stopped from elsewhere never ran its
 * forgetWalk, so the mode outlived it in sessionStorage and the tab's NEXT walk ran offline: its person switch
 * ("Failed to fetch") never happened and it sat on "Switching to ..." for good. A different walk, or none, now starts
 * on a normal connection.
 */
export function networkOwner(walk: string | null): void {
  if (owner === walk) return;
  owner = walk;
  current = null;
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Kept | null;
    if (kept && kept.walk !== walk) sessionStorage.removeItem(KEY);
  } catch {
    // nothing kept
  }
}

export function setNetwork(next: NetworkMode): void {
  current = next.mode === 'normal' ? null : next;
  try {
    if (current) sessionStorage.setItem(KEY, JSON.stringify({ ...current, walk: owner, at: Date.now() } satisfies Kept));
    else sessionStorage.removeItem(KEY);
  } catch {
    // storage blocked: the mode holds until this page goes
  }
}

/** The mode now: what this page set, else what an earlier page of the SAME walk set. No walk, no shaping. */
export function network(): NetworkMode {
  if (current) return current;
  if (!owner) return { mode: 'normal' };
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Kept | null;
    if (kept && kept.walk === owner && kept.mode !== 'normal') {
      const { walk: _walk, ...mode } = kept;
      return (current = mode as NetworkMode);
    }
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

/** Longest a page's data is waited for once it began to answer: a page that streams on and on never holds a walk. */
export const PAGE_BODY_BOUND_MS = 15_000;

/** A router request that opens a page now, and not one the router makes ahead of a press. */
export function opensAPage(input: RequestInfo | URL, init?: RequestInit): boolean {
  if (!isAppNavigation(input, init)) return false;
  try {
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    return !headers.has('Next-Router-Prefetch') && !headers.has('Next-Router-Segment-Prefetch');
  } catch {
    return false;
  }
}

/**
 * Resolves when a page's data has arrived in full. `fetch` answers at the headers, while the router keeps the OLD page
 * on screen until the body is there: a press on a link settled after 407 ms on the page it was leaving, and the next
 * check read that page (Portify, 2026-12-24). The copy is read, so the router's own answer is untouched.
 */
export async function wholeBody(res: Response): Promise<void> {
  let bound: ReturnType<typeof setTimeout> | undefined;
  try {
    const read = res.clone().arrayBuffer();
    await Promise.race([read, new Promise((r) => { bound = setTimeout(r, PAGE_BODY_BOUND_MS); })]);
  } catch {
    // Cancelled or cut off: nothing more is coming.
  } finally {
    clearTimeout(bound);
  }
}

/** The error a fetch gives on a dropped connection, word for word as browsers give it. */
export function offlineError(): TypeError {
  return new TypeError('Failed to fetch');
}

export const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
