/**
 * App taps (plan walk-sync-journal 05a, owner 2026-12-06: "are there no better synchronisation options instead of
 * patching"): what only the APP knows, told to the walk. The walk can see requests and the page; it cannot see that a
 * data library is still fetching, or that a page has finished starting up. An app hands those over here, and the
 * walk's settle and page-ready read them.
 *
 * Structural, so any product's React Query client fits without this package depending on it. Every tap records only
 * while a walk's journal is open in the tab (the journal's own rule); outside a walk it is a few closures and nothing
 * more.
 */
import { begin, end, update, type JournalTone } from './journal';
import { network } from './network';
import { READY_EVENT } from './pageLoad';
import { noteActivity, setLoadingSelector } from './settle';

/** The parts of a React Query (TanStack) client a tap reads. */
export interface QueryClientLike {
  isFetching(): number;
  isMutating(): number;
  getQueryCache(): { subscribe(listener: (event: QueryEventLike) => void): () => void };
  getMutationCache(): { subscribe(listener: (event: MutationEventLike) => void): () => void };
}

export interface QueryEventLike {
  type: string;
  action?: { type?: string };
  query?: { queryHash?: string };
}

export interface MutationEventLike {
  type: string;
  action?: { type?: string };
  mutation?: { mutationId?: number; options?: { mutationKey?: unknown } };
}

/** The parts of a client router a tap watches (Next's app router fits): the moves that change the address. */
export interface RouterLike {
  push(href: string, ...rest: unknown[]): unknown;
  replace(href: string, ...rest: unknown[]): unknown;
}

export interface AppTapOptions {
  queryClient: QueryClientLike;
  /** Whether the signed-in session (or the guest state) has resolved: a page is never ready before it. */
  sessionReady: () => boolean;
  /**
   * What the app shows while something loads (its skeletons, its page loading bar), as a selector: settle waits while
   * one is visible. `[aria-busy="true"]` always counts.
   */
  loading?: string;
}

let client: QueryClientLike | null = null;
let sessionReady: () => boolean = () => true;
let readyFor: string | null = null;
let checkQueued = false;

const fetching = new Map<string, string>();
const mutating = new Map<number, string>();

/** A router move started and not committed yet: where it is going and since when. */
let moving: { to: string; since: number } | null = null;
/** A move that never commits (refused, or the same address) stops counting after this, so a walk is never held forever. */
export const MOVE_BOUND_MS = 15_000;

function moveInProgress(): boolean {
  if (moving === null) return false;
  // Committed: the address bar holds where it was going (a search-only move never changes the pathname tapRoute sees).
  if (window.location.pathname + window.location.search === moving.to) moving = null;
  else if (Date.now() - moving.since > MOVE_BOUND_MS) moving = null;
  return moving !== null;
}

/** The address a router move is going to, as tapRoute will report it (pathname plus search). */
function routeOf(href: string): string | null {
  try {
    const url = new URL(href, window.location.href);
    if (url.origin !== window.location.origin) return null;
    return url.pathname + url.search;
  } catch {
    return null;
  }
}

const WATCHED = Symbol.for('ai-ui.qa.routerWatched');

/**
 * A router move is in progress until the app commits the new address (tapRoute, or the address bar reaching it): the
 * old page stays on screen meanwhile, idle by every other measure (2026-12-07: a walk read "Sending..." on the old page
 * and failed "Payment request sent is not on the page" while the router was still on its way; measured on a production
 * build, the app read idle for the whole 0.7 s move).
 *
 * ⚠ Pass the app's SHARED router (Next's app router: `window.next.router`), and call this as the app STARTS, at module
 * load, never in an effect: Next 16's `useRouter()` hands each component its own copy of push and replace, taken when
 * that component first renders, so wrapping a copy, or wrapping the shared one after the page has rendered, never sees
 * the button that navigates. Once per router; returns the unwrap.
 */
export function tapRouter(router: RouterLike | null | undefined): () => void {
  if (!router) return () => {};
  const marked = router as RouterLike & { [WATCHED]?: () => void };
  if (marked[WATCHED]) return marked[WATCHED];
  const push = router.push;
  const replace = router.replace;
  const started = (href: unknown) => {
    const to = typeof href === 'string' ? routeOf(href) : null;
    // Already there: the router commits nothing, so nothing is waited for.
    if (to === null || to === window.location.pathname + window.location.search) return;
    moving = { to, since: Date.now() };
    noteActivity(`a move to ${to}`);
  };
  router.push = function (this: unknown, href: string, ...rest: unknown[]) {
    started(href);
    return push.call(this ?? router, href, ...rest);
  };
  router.replace = function (this: unknown, href: string, ...rest: unknown[]) {
    started(href);
    return replace.call(this ?? router, href, ...rest);
  };
  // ⚠ v1.144.2 also counted a click on an in-app <a href> as a move; it regressed walks on Portify's test box (a row
  // that held a link stayed "moving", error walks never settled) and was taken out in v1.145.1. A walk that reads a
  // tab's late-arriving state uses `wait_for` for it instead.
  const unwrap = () => {
    router.push = push;
    router.replace = replace;
    delete marked[WATCHED];
    moving = null;
  };
  marked[WATCHED] = unwrap;
  return unwrap;
}

const busy = () => (client !== null && (client.isFetching() > 0 || client.isMutating() > 0)) || moveInProgress();

function announce(path: string): void {
  window.__qaPageReady = path;
  window.dispatchEvent(new Event(READY_EVENT));
}

/** The page is ready once the session is known and the data library has gone quiet for the first time on this path. */
function checkReady(): void {
  checkQueued = false;
  // Uninstalled while a check was queued: nobody is reporting any more, so nothing is announced.
  if (client === null) return;
  const path = window.location.pathname;
  if (readyFor === path) return;
  if (!sessionReady() || busy()) return;
  readyFor = path;
  announce(path);
}

/**
 * Looks again after the page has drawn: a path's first queries start in its components' effects, and the tap may hear
 * of the path before they have. A frame and a task later they have begun, so "quiet" is not read too early.
 */
function queueCheck(): void {
  if (checkQueued || typeof window === 'undefined') return;
  checkQueued = true;
  // ⚠ Never on a frame alone: a browser pauses frames in a tab that is not in front, so a walk running while its
  // tester looked at another tab never had its check run, and `checkQueued` then refused every later one (2026-12-07:
  // ~20 walks failed "never finished loading" on dashboards that had drawn in full). Whichever comes first runs it once.
  let ran = false;
  const once = () => {
    if (ran) return;
    ran = true;
    setTimeout(checkReady, 0);
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(once);
  setTimeout(once, 100);
}

/**
 * Why this page has not said it is ready, for a step that waited for it in vain: the session not yet known, requests
 * still running, a router move not landed, the tab not in front. Read by the walk when its wait runs out.
 */
export function notReadyBecause(): string[] {
  const why: string[] = [];
  if (client === null) return ['the app has not started its walk taps'];
  if (!sessionReady()) why.push('the signed-in session is still being checked');
  const fetching = client.isFetching();
  if (fetching > 0) why.push(`${fetching} data request${fetching === 1 ? ' is' : 's are'} still running`);
  const saving = client.isMutating();
  if (saving > 0) why.push(`${saving} save${saving === 1 ? ' is' : 's are'} still running`);
  if (moving) why.push(`a move to ${moving.to} has not landed`);
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') why.push('the tab was not in front');
  return why;
}

function onQuery(event: QueryEventLike): void {
  const hash = event.query?.queryHash;
  const action = event.action?.type;
  // A query that mounted, or began fetching, is new work: the page is not quiet yet (a dependent query starts a moment
  // after the one it waits on answers).
  if (event.type === 'added' || (event.type === 'updated' && action === 'fetch')) {
    noteActivity(`query ${(hash ?? 'unnamed').slice(0, 120)}`);
  }
  if (event.type === 'updated' && hash) {
    if (action === 'fetch' && !fetching.has(hash)) {
      const id = begin('query', { data: { key: hash.slice(0, 200), kind: 'fetch' } });
      if (id) fetching.set(hash, id);
    } else if ((action === 'success' || action === 'error') && fetching.has(hash)) {
      end(fetching.get(hash) ?? '', Date.now(), { data: { outcome: action } });
      fetching.delete(hash);
    }
  }
  if (event.type === 'removed' && hash && fetching.has(hash)) {
    end(fetching.get(hash) ?? '', Date.now(), { data: { outcome: 'removed' } });
    fetching.delete(hash);
  }
  queueCheck();
}

function onMutation(event: MutationEventLike): void {
  const id = event.mutation?.mutationId;
  const action = event.action?.type;
  if (event.type === 'updated' && action === 'pending') {
    const key = event.mutation?.options?.mutationKey;
    noteActivity(`a save ${key === undefined ? '(unnamed)' : JSON.stringify(key).slice(0, 120)}`);
  }
  if (event.type === 'updated' && typeof id === 'number') {
    if (action === 'pending' && !mutating.has(id)) {
      const key = event.mutation?.options?.mutationKey;
      const entry = begin('query', { data: { kind: 'mutation', key: key === undefined ? null : JSON.stringify(key).slice(0, 200) } });
      if (entry) mutating.set(id, entry);
    } else if ((action === 'success' || action === 'error') && mutating.has(id)) {
      end(mutating.get(id) ?? '', Date.now(), { data: { outcome: action } });
      mutating.delete(id);
    }
  }
  queueCheck();
}

/**
 * Installs the app's taps: settle asks `window.__qaAppIdle()` (nothing fetching or saving), and page-ready is
 * announced by this tap from now on. Returns the uninstall.
 */
export function tapApp(options: AppTapOptions): () => void {
  client = options.queryClient;
  sessionReady = options.sessionReady;
  const idle = () => !busy();
  window.__qaAppIdle = idle;
  window.__qaNotReadyBecause = notReadyBecause;
  // ⚠ The address can change with no event the taps hear: `history.replaceState` (Portify's direct link turns
  // /marketplace/intake/<ref> into ?session=<token> that way) and a router move that times out. Ready had been
  // announced for the OLD path, nothing queued a check for the new one, and a page that had drawn in full "never
  // finished loading" with no reason given (2026-12-18). Page-ready's wait asks again on each of its ticks.
  window.__qaRecheckReady = queueCheck;
  window.__qaPageReadySupported = true;
  setLoadingSelector(options.loading ?? null);
  const mine = client;
  const offQueries = mine.getQueryCache().subscribe(onQuery);
  const offMutations = mine.getMutationCache().subscribe(onMutation);
  queueCheck();
  return () => {
    offQueries();
    offMutations();
    // ⚠ Only what this install still owns (2026-12-14, Portify `/wa/<token>`): a page outside the app shell installs
    // its own taps, and the shell's copy unmounting AFTER it wiped them, so settle saw no app and the walk stalled.
    if (window.__qaAppIdle !== idle) return;
    setLoadingSelector(null);
    if (client === mine) client = null;
    delete window.__qaAppIdle;
    delete window.__qaNotReadyBecause;
    delete window.__qaRecheckReady;
    window.__qaPageReadySupported = false;
  };
}

let lastRoute: string | null = null;

/**
 * The app committed a new address (an in-app navigation: pathname or search changed). Journalled as a navigation, and
 * the new path is not ready until its own data has loaded.
 */
export function tapRoute(route: string): void {
  if (route === lastRoute) return;
  const from = lastRoute;
  lastRoute = route;
  // The app committed an address: whatever move was in progress has landed (a redirect may land somewhere else).
  moving = null;
  if (from !== null) {
    const now = Date.now();
    begin('navigation', { data: { from, to: route }, at: now, ended: now });
  }
  const path = route.split('?')[0] ?? route;
  if (readyFor !== path) {
    readyFor = null;
    window.__qaPageReady = null;
  }
  queueCheck();
}

/** The session resolved (or changed): the page may now be ready. */
export function tapSession(): void {
  queueCheck();
}

/**
 * Flashes at the source (plan walk-sync-journal 05b): a toast library knows its toast's id, tone and every text it
 * showed, and when it was dismissed, better than the DOM can tell. `appId` is the library's own id; a second call with
 * the same id adds its text and tone to the same flash ("Saving..." then "Saved").
 */
const flashIds = new Map<string, string>();

export interface FlashFields {
  text?: string;
  tone?: JournalTone;
  /** Which library reported it ("sonner", "react-hot-toast", "radix"). */
  source: string;
}

export function tapFlash(appId: string, fields: FlashFields): void {
  const key = `${fields.source}:${appId}`;
  const known = flashIds.get(key);
  if (known) {
    update(known, { ...(fields.text ? { text: fields.text } : {}), ...(fields.tone ? { tone: fields.tone } : {}) });
    return;
  }
  const id = begin('flash', { ...(fields.text ? { text: fields.text } : {}), ...(fields.tone ? { tone: fields.tone } : {}), data: { source: fields.source, app_id: appId, ...(network().mode === 'offline' ? { offline: true } : {}) } });
  if (id) flashIds.set(key, id);
}

/** The library dismissed or removed the flash. */
export function tapFlashGone(appId: string, source: string): void {
  const key = `${source}:${appId}`;
  const id = flashIds.get(key);
  if (!id) return;
  end(id);
  flashIds.delete(key);
}

/**
 * Flashes the app reports itself are not ALSO read off the DOM: the DOM watch skips elements matching these
 * selectors (e.g. `[data-sonner-toast]` once sonner is tapped), so one toast is one entry.
 */
const tappedSelectors = new Set<string>();

export function tapFlashSource(selector: string): void {
  tappedSelectors.add(selector);
}

export function reportedByApp(el: Element): boolean {
  for (const s of tappedSelectors) {
    try {
      if (el.matches(s)) return true;
    } catch {
      // A selector the browser cannot read: it never matches.
    }
  }
  return false;
}

/** A dialog, sheet or alert dialog opened or closed (05b), by the app's own wrapper. */
const dialogIds = new Map<string, string>();

export function tapDialog(appId: string, open: boolean, fields: { title?: string; kind?: string } = {}): void {
  const known = dialogIds.get(appId);
  if (open && !known) {
    const id = begin('dialog', { ...(fields.title ? { text: fields.title } : {}), data: { kind: fields.kind ?? 'dialog' } });
    if (id) dialogIds.set(appId, id);
  } else if (!open && known) {
    end(known);
    dialogIds.delete(appId);
  }
}

/** A form field's message shown (or cleared, with null) (05b). */
const fieldIds = new Map<string, string>();

export function tapValidation(field: string, message: string | null): void {
  const known = fieldIds.get(field);
  if (message) {
    if (known) update(known, { text: message });
    else {
      const id = begin('validation', { text: message, tone: 'error', data: { field } });
      if (id) fieldIds.set(field, id);
    }
  } else if (known) {
    end(known);
    fieldIds.delete(field);
  }
}

/**
 * A live push the tab RECEIVED (05c): the one change settle cannot see, because another person or a queued job made
 * it. A walk waits for it by name.
 */
export function tapPush(channel: string, event: string): void {
  const now = Date.now();
  begin('push', { data: { channel, event }, at: now, ended: now });
}
