/**
 * Page loads and page-ready (plan walk-sync-journal 02, owner 2026-12-06: "will it work if it's a browser page load
 * or reload? Or maybe we also add proper infra for when pages load").
 *
 * A full load or reload replaces the tab's JavaScript, so nothing in memory sees it. The browser keeps its own record
 * of how THIS page was reached (Navigation Timing): read once per page, it becomes a `load` entry in the journal (a
 * navigate, a reload or back/forward, the address it landed on, how many redirects, when it finished loading).
 *
 * Page-ready is the APP saying it has finished starting up on this address (its session resolved, its first data
 * loaded), never the address bar matching. An app that supports it sets `window.__qaPageReadySupported = true` on
 * start, and on each address it is ready for sets `window.__qaPageReady = <pathname>` and fires `qa:page-ready`
 * (a flag as well as an event, so a signal that came before the walk looked is not missed). An app that does not
 * support it is waited for by settle alone.
 */
import { begin } from './journal';
import { loadingSeen } from './settle';

export const READY_EVENT = 'qa:page-ready';

declare global {
  interface Window {
    __qaPageReady?: string | null;
    __qaPageReadySupported?: boolean;
  }
}

export interface PageReady {
  /** The app said this page is ready ('app'), it never says ('none'), or it did not within the bound ('timeout'). */
  how: 'app' | 'none' | 'timeout';
  waited_ms: number;
  path: string;
  /** On a timeout: what the app said was still holding the page (empty when it could not say). */
  because?: string[];
}

/** " (still: a, b)" for an error line, or nothing when the reason is unknown. */
export function becauseText(ready: PageReady): string {
  return ready.because && ready.because.length > 0 ? ` (still: ${ready.because.join('; ')})` : '';
}

/** How long a page may take to finish starting up before the step fails saying so. */
export const READY_BOUND_MS = 30_000;

let recorded = false;

/** How this page was reached, from the browser's own record. Null where the browser keeps none. */
export function howLoaded(): { type: string; path: string; redirects: number; started: number; loaded: number | null } | null {
  if (typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function') return null;
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  if (!nav) return null;
  let path = location.pathname;
  try {
    path = new URL(nav.name, location.href).pathname;
  } catch {
    // The current address stands in.
  }
  const origin = performance.timeOrigin;
  const finished = nav.loadEventEnd || nav.domContentLoadedEventEnd;

  return {
    type: nav.type,
    path,
    redirects: nav.redirectCount,
    started: Math.round(origin + nav.startTime),
    loaded: finished ? Math.round(origin + finished) : null,
  };
}

/**
 * Writes this page's load to the journal, once per page (a full load gives a fresh module, so the next page records
 * its own). Call after the journal is open.
 */
export function recordLoad(): void {
  if (recorded) return;
  const load = howLoaded();
  if (!load) return;
  const id = begin('load', {
    at: load.started,
    ended: load.loaded ?? undefined,
    data: { type: load.type, path: load.path, redirects: load.redirects },
  });
  if (id) recorded = true;
}

const readyFor = (path: string) => typeof window !== 'undefined' && window.__qaPageReady === path;

/**
 * Waits until the app says the page at the current address is ready. Resolves at once with `none` for an app that
 * never says (settle covers it), and with `timeout` after the bound: the caller fails the step naming the page.
 */
export function pageReady(bound: number = READY_BOUND_MS): Promise<PageReady> {
  const started = Date.now();
  const path = () => location.pathname;
  const done = (how: PageReady['how']): PageReady => ({ how, waited_ms: Date.now() - started, path: path() });
  if (typeof window === 'undefined' || window.__qaPageReadySupported !== true) return Promise.resolve(done('none'));
  if (readyFor(path())) return Promise.resolve(done('app'));

  return new Promise((resolve) => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const finish = (how: PageReady['how']) => {
      window.removeEventListener(READY_EVENT, check);
      if (timer) clearInterval(timer);
      resolve(done(how));
    };
    // The event says "something is ready"; the flag says for which address (a redirect may have moved us on).
    function check() {
      // A page may show its placeholder before it says it is ready: `expect loading` must not miss it.
      loadingSeen();
      if (readyFor(path())) finish('app');
      // Not ready for THIS address: ask the app to look again (an address it was never told about, see taps.ts).
      else if (Date.now() - started < bound) window.__qaRecheckReady?.();
      else if (Date.now() - started >= bound) {
        let because: string[] = [];
        try {
          because = window.__qaNotReadyBecause?.() ?? [];
        } catch {
          // the reason is evidence only; a fault reading it never changes the outcome
        }
        window.removeEventListener(READY_EVENT, check);
        if (timer) clearInterval(timer);
        resolve({ ...done('timeout'), because });
      }
    }
    window.addEventListener(READY_EVENT, check);
    timer = setInterval(check, 100);
  });
}
