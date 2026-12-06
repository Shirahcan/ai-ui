/**
 * What the page did while a walk runs: the requests it sent (method, path, status) and what it wrote to the console as
 * an error. Installed once, only while a walk is live in this tab; it wraps fetch and XMLHttpRequest without changing
 * what they return. Console errors are kept per walk in sessionStorage, so "since the walk started" survives the full
 * reload an impersonation does.
 */
import { begin, closeJournal, end, openJournal } from './journal';
import { recordLoad } from './pageLoad';

export interface SeenRequest {
  method: string;
  path: string;
  status: number;
  at: number;
}

const requests: SeenRequest[] = [];
let installed = false;
let walkId: string | null = null;

const KEY = (id: string) => `walk-console-errors:${id}`;

function pathOf(url: string): string {
  try {
    return new URL(url, window.location.href).pathname;
  } catch {
    return url;
  }
}

/**
 * Requests sent and not answered yet. A request is SEEN only when it answers, so a slow one (an instalment request
 * that notifies every admin took longer than the wait, 2026-12-01: the button still read "Sending...") looked like no
 * request at all. An expectation keeps waiting while a matching one is still on its way.
 */
const inFlight = new Map<number, { method: string; path: string; entry: string }>();
let nextFlight = 0;

/** A request leaving: in flight, and in the journal against the step that sent it (settle waits on exactly these). */
function started(method: string, url: string): number {
  const id = ++nextFlight;
  const m = method.toUpperCase();
  const path = pathOf(url);
  inFlight.set(id, { method: m, path, entry: begin('request', { data: { method: m, path } }) });
  return id;
}

/** A request answered (status 0: it never got an answer, a network failure or an abort). */
function answered(flight: number | null, status: number): void {
  if (flight === null) return;
  const f = inFlight.get(flight);
  inFlight.delete(flight);
  if (f?.entry) end(f.entry, Date.now(), { data: { status } });
}

/** Whether a request matching the test is still on its way. */
export function stillSending(test: (r: { method: string; path: string }) => boolean): boolean {
  for (const r of inFlight.values()) if (test(r)) return true;
  return false;
}

function seen(method: string, url: string, status: number): void {
  requests.push({ method: method.toUpperCase(), path: pathOf(url), status, at: Date.now() });
  if (requests.length > 300) requests.splice(0, requests.length - 300);
}

/**
 * Browser notices that arrive as an `error` event but are not a fault of the page: the ResizeObserver loop notice is
 * the browser saying it deferred a resize to the next frame (spec-defined, harmless, never seen by the user). It failed
 * a walk on a page with no error at all (2026-12-01).
 */
const NOT_A_FAULT = [/^ResizeObserver loop (completed with undelivered notifications|limit exceeded)/];

/**
 * While a `watch click` blocks the page's requests (and a moment after, for the rejections it causes), an error the
 * page logs is the walk's own doing: a blocked request reads back as axios "Network Error". It failed a signing check's
 * audit on 2026-12-04 (a background request fired inside the watch window). Those errors are not kept.
 */
let blockedUntil = 0;
export function blockingRequests(on: boolean): void {
  blockedUntil = on ? Number.POSITIVE_INFINITY : Date.now() + 1000;
}

function keepError(args: unknown[]): void {
  if (!walkId) return;
  if (Date.now() <= blockedUntil) return;
  const said = args.map((a) => (a instanceof Error ? a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' ');
  if (NOT_A_FAULT.some((re) => re.test(said.trim()))) return;
  try {
    const list = JSON.parse(sessionStorage.getItem(KEY(walkId)) ?? '[]') as string[];
    list.push(said.slice(0, 500));
    sessionStorage.setItem(KEY(walkId), JSON.stringify(list.slice(-50)));
    // When each was kept, so a page read can report only its own page's errors (consoleSince).
    const at = JSON.parse(sessionStorage.getItem(`${KEY(walkId)}:at`) ?? '[]') as number[];
    at.push(Date.now());
    sessionStorage.setItem(`${KEY(walkId)}:at`, JSON.stringify(at.slice(-50)));
  } catch {
    // storage blocked or full: the expectation then reads what this page saw only
  }
}

/**
 * The errors kept since `since` (ms). A work session's page read asks for those since THIS page began loading: the
 * list is kept per session across pages, so without this an error from an earlier page (or from before a fix) was
 * reported on every later read (2026-12-03: a fixed `setRequestHeader` error kept failing audits).
 */
export function consoleSince(id: string, since: number): string[] {
  const all = consoleErrors(id);
  try {
    const at = JSON.parse(sessionStorage.getItem(`${KEY(id)}:at`) ?? '[]') as number[];
    // Aligned from the end: both lists keep their last 50. An error with no time (kept before times were) is old.
    const offset = all.length - at.length;
    return all.filter((_, i) => i >= offset && (at[i - offset] ?? 0) >= since);
  } catch {
    return [];
  }
}

/** A message (toast, status, alert) and when it first appeared; one already standing when the walk began is 0. */
export const MESSAGES = '[data-sonner-toast], [role=status], [role=alert], .toast, [data-radix-toast-viewport] li';
const firstSeen = new WeakMap<Element, number>();
/**
 * Every message that APPEARED while the walk ran, kept after it is gone: a toast shows for a few seconds, and the walk
 * records a step and keeps a screenshot before it looks (2026-12-01: "Request sent" was shown and then missed).
 * A removed element keeps its text, so it is read when the walk looks. The last 50 only.
 */
const appeared: Array<{ el: Element; at: number }> = [];

function note(el: Element, at: number): void {
  if (firstSeen.has(el)) return;
  firstSeen.set(el, at);
  if (at > 0) {
    appeared.push({ el, at });
    if (appeared.length > 50) appeared.shift();
  }
}

function noteMessages(root: ParentNode, at: number): void {
  if (root instanceof Element && root.matches(MESSAGES)) note(root, at);
  root.querySelectorAll?.(MESSAGES).forEach((el) => note(el, at));
}

/** The messages that appeared at or after `since` (ms), whether or not they are still on the page. */
export function messagesSince(since: number): Element[] {
  return appeared.filter((m) => m.at >= since).map((m) => m.el);
}

/** When this message first appeared (ms), 0 when it was already on the page as the walk began (a standing banner). */
export function appearedAt(el: Element): number {
  return firstSeen.get(el) ?? 0;
}

export function installCapture(forWalk: string): void {
  walkId = forWalk;
  // The journal (plan walk-sync-journal 01-02) lives exactly as long as the capture: opened here on every load (it
  // reads back what the walk recorded before the load), with this page's own load written first.
  openJournal(forWalk);
  recordLoad();
  if (installed || typeof window === 'undefined') return;
  installed = true;

  // Plan walk-reliability 03: a missed toast once listed the standing "You're impersonating" banner as what the page
  // "said". Messages present now are standing; one that appears later is a reply to something the walk did.
  noteMessages(document, 0);
  if (typeof MutationObserver !== 'undefined') {
    new MutationObserver((changes) => {
      const at = Date.now();
      for (const c of changes) c.addedNodes.forEach((n) => n instanceof Element && noteMessages(n, at));
    }).observe(document.body, { childList: true, subtree: true });
  }

  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    const url = input instanceof Request ? input.url : String(input);
    const flight = started(method, url);
    let status = 0;
    try {
      const res = await realFetch(input, init);
      status = res.status;
      seen(method, url, res.status);
      return res;
    } finally {
      answered(flight, status);
    }
  };

  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest & { __walk?: [string, string] }, method: string, url: string | URL, ...rest: unknown[]) {
    this.__walk = [method, String(url)];
    let flight: number | null = null;
    this.addEventListener('loadstart', () => { flight = started(method, String(url)); });
    this.addEventListener('loadend', () => {
      answered(flight, this.status);
      flight = null;
      if (this.__walk) seen(this.__walk[0], this.__walk[1], this.status);
    });
    return (open as (...a: unknown[]) => void).call(this, method, url, ...rest);
  } as typeof XMLHttpRequest.prototype.open;

  const error = console.error;
  console.error = (...args: unknown[]) => {
    keepError(args);
    error.apply(console, args);
  };
  window.addEventListener('error', (e) => keepError([e.message]));
  window.addEventListener('unhandledrejection', (e) => keepError([e.reason instanceof Error ? e.reason.message : String(e.reason)]));
}

/** Requests seen since `since` (ms), newest last. */
export function requestsSince(since: number): SeenRequest[] {
  return requests.filter((r) => r.at >= since);
}

export function consoleErrors(id: string): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(KEY(id)) ?? '[]') as string[];
  } catch {
    return [];
  }
}

export function forgetWalk(id: string): void {
  try {
    sessionStorage.removeItem(KEY(id));
    // The steps this tab took (kept so a refused record is re-sent, never acted out twice): done with them now.
    Object.keys(sessionStorage)
      .filter((k) => k.startsWith(`qa-walk-done:${id}:`))
      .forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // nothing kept
  }
  closeJournal(id);
  if (walkId === id) walkId = null;
}
