/**
 * What the page did while a walk runs: the requests it sent (method, path, status) and what it wrote to the console as
 * an error. Installed once, only while a walk is live in this tab; it wraps fetch and XMLHttpRequest without changing
 * what they return. Console errors are kept per walk in sessionStorage, so "since the walk started" survives the full
 * reload an impersonation does.
 */
import { framedByOwnPage } from './tabLease';
import { begin, closeJournal, end, keptJournalWalk, openJournal, update } from './journal';
import { delay, forgetNetwork, isAppNavigation, keptShapedWalk, network, networkOwner, offlineError, opensAPage, wholeBody } from './network';
import { watchShifts } from './checks';
import { recordLoad } from './pageLoad';
import { noteActivity, watchCode } from './settle';
import { reportedByApp } from './taps';

let installed = false;
let walkId: string | null = null;

const KEY = (id: string) => `walk-console-errors:${id}`;

/**
 * The mark a product puts on the walk's OWN calls (the live poll, results, repairs, a demo's voices and clips): they
 * are the player's bookkeeping, not the page under test, so they are never journaled and never waited on by settle.
 * A demo stopped at its first caption on 2026-12-06: "never settled, still waiting on GET .../demos/{id}/voices", a
 * request the demo player itself sent. Mark only the player's calls: a page the walk drives (the Test inbox) is the
 * page under test even when its requests carry the tester mark.
 */
export const WALK_OWN_HEADER = 'x-qa-walk-own';

/** Whether a fetch carries {@link WALK_OWN_HEADER}, in its init headers or on its Request. */
function ownFetch(input: RequestInfo | URL, init?: RequestInit): boolean {
  try {
    if (init?.headers && new Headers(init.headers).has(WALK_OWN_HEADER)) return true;
    return input instanceof Request && input.headers.has(WALK_OWN_HEADER);
  } catch {
    return false;
  }
}

/** XHRs that set {@link WALK_OWN_HEADER} before sending. */
const ownXhr = new WeakSet<XMLHttpRequest>();

/** What each XHR was opened for, journalled when it is sent. */
const opened = new WeakMap<XMLHttpRequest, { method: string; url: string }>();

/** Requests `network slow` is holding back, with the timer that will send each. */
const held = new WeakMap<XMLHttpRequest, ReturnType<typeof setTimeout>>();

function pathOf(url: string): string {
  try {
    return new URL(url, window.location.href).pathname;
  } catch {
    return url;
  }
}

/**
 * Requests sent and not answered yet, each with its journal entry. The journal holds every request from send to answer
 * (plan walk-sync-journal 04b), so a slow one (2026-12-01: an instalment request that notifies every admin) is an open
 * entry settle waits on, never a missing request.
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
  // The walk's own `network offline`: a page that logs the dropped request is doing right. Any other error (a crash on
  // the missing data) is still kept.
  if (network().mode === 'offline' && /failed to fetch|network ?error|ERR_NETWORK|load failed|no response (received )?from|(network|internet) connection/i.test(said)) return;
  // In the journal too, against the step it came in, so a judge can tell which step caused it.
  const now = Date.now();
  begin('console', { text: said.slice(0, 500), tone: 'error', at: now, ended: now });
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

/** What the page shows as a message: a toast, a status line, an alert. */
export const MESSAGES = '[data-sonner-toast], [role=status], [role=alert], .toast, [data-radix-toast-viewport] li';

/**
 * Flashes (plan walk-sync-journal 04b, owner 2026-12-06: "they should report the following: on init, duration, on
 * destruct"). Every message that APPEARS while the walk runs is a `flash` entry in the journal: when it appeared, every
 * text it showed ("Saving..." then "Saved"), its tone, and when it went. A toast shown for a second and gone before the
 * walk looks is still known. This DOM watch is the FALLBACK source: an app tap (Portify's toast libraries) reports
 * flashes it knows directly. A message already standing when the walk began (an impersonation banner) is no flash.
 */
const standing = new WeakSet<Element>();
const showing = new Map<Element, string>();

/** The words a message shows: its title and description are separate nodes, joined with a space. */
export function messageWords(el: Element): string {
  const leaves = Array.from(el.querySelectorAll('*'))
    .filter((n) => n.children.length === 0)
    .map((n) => (n.textContent ?? '').trim())
    .filter(Boolean);
  return (leaves.length ? leaves.join(' ') : (el.textContent ?? '')).replace(/\s+/g, ' ').trim();
}

const TONES = ['success', 'error', 'warning', 'info', 'loading'] as const;

function toneOf(el: Element): (typeof TONES)[number] | undefined {
  const said = el.getAttribute('data-type') ?? '';
  return (TONES as readonly string[]).includes(said) ? (said as (typeof TONES)[number]) : undefined;
}

function noteFlash(el: Element): void {
  // A flash the app reports itself (taps.ts tapFlash) is one entry, never a second one read off the DOM.
  if (standing.has(el) || showing.has(el) || el.closest('[data-walk-overlay]') || reportedByApp(el)) return;
  const tone = toneOf(el);
  const id = begin('flash', { text: messageWords(el), ...(tone ? { tone } : {}), data: { source: 'page', ...(network().mode === 'offline' ? { offline: true } : {}) } });
  if (id) showing.set(el, id);
}

function noteMessages(root: ParentNode, seen: (el: Element) => void): void {
  if (root instanceof Element && root.matches(MESSAGES)) seen(root);
  root.querySelectorAll?.(MESSAGES).forEach(seen);
}

/** Every flash still showing: a new text is added to its record, and one no longer on the page has ended. */
function followFlashes(): void {
  const now = Date.now();
  for (const [el, id] of showing) {
    if (!el.isConnected) {
      end(id, now);
      showing.delete(el);
      continue;
    }
    const tone = toneOf(el);
    update(id, { text: messageWords(el), ...(tone ? { tone } : {}) });
  }
}

export function installCapture(forWalk: string): void {
  walkId = forWalk;
  // A bad connection set by an earlier walk in this tab never carries into this one.
  networkOwner(forWalk);
  // The journal (plan walk-sync-journal 01-02) lives exactly as long as the capture: opened here on every load (it
  // reads back what the walk recorded before the load), with this page's own load written first.
  openJournal(forWalk);
  recordLoad();
  if (installed || typeof window === 'undefined') return;
  installed = true;
  // Lazily imported code arrives as script elements the request journal never sees: settle waits for them too.
  watchCode();
  // Layout shifts, for `expect stable` (qa-kit 0.51.0).
  watchShifts();

  // Plan walk-reliability 03: a missed toast once listed the standing "You're impersonating" banner as what the page
  // "said". Messages present now are standing; one that appears later is a reply to something the walk did.
  noteMessages(document, (el) => standing.add(el));
  if (typeof MutationObserver !== 'undefined') {
    new MutationObserver((changes) => {
      for (const c of changes) c.addedNodes.forEach((n) => n instanceof Element && noteMessages(n, noteFlash));
      if (showing.size) followFlashes();
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['data-type'] });
  }

  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    const url = input instanceof Request ? input.url : String(input);
    if (ownFetch(input, init)) return realFetch(input, init);
    const flight = started(method, url);
    let status = 0;
    let arriving = false;
    try {
      // The bad connection (qa-kit 0.51.0): held, or dropped as a real one drops.
      // The app's own navigation data is never shaped, slow included (2026-12-14): a slowed router fetch made a `goto`
      // outlast its arrival wait, and the walk read the move as the app sending the browser elsewhere.
      const net = isAppNavigation(input, init) ? ({ mode: 'normal' } as const) : network();
      if (net.mode === 'offline') throw offlineError();
      if (net.mode === 'slow') await delay(net.ms);
      const res = await realFetch(input, init);
      status = res.status;
      // The next page is still on its way until its data is all here: the old one stays on screen meanwhile. Its arrival
      // restarts the quiet beat, so the page is read once it has been drawn.
      if (opensAPage(input, init)) {
        arriving = true;
        void wholeBody(res).then(() => {
          answered(flight, res.status);
          noteActivity('the next page arriving');
        });
      }
      return res;
    } finally {
      if (!arriving) answered(flight, status);
    }
  };

  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    opened.set(this, { method, url: String(url) });
    return (open as (...a: unknown[]) => void).call(this, method, url, ...rest);
  } as typeof XMLHttpRequest.prototype.open;
  // Journalled from send, so a request the bad connection HOLDS (qa-kit 0.51.0) is in flight, and waited on, from the
  // moment the page sends it. Held before it leaves, or failed the way a dropped connection fails it (`error` then
  // `loadend`, status 0), so axios reports "Network Error" exactly as it would for real.
  const send = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (this: XMLHttpRequest, body?: Document | XMLHttpRequestBodyInit | null) {
    if (ownXhr.has(this)) return send.call(this, body);
    const sent = opened.get(this);
    const flight = sent ? started(sent.method, sent.url) : null;
    this.addEventListener('loadend', () => answered(flight, this.status), { once: true });
    const net = network();
    if (net.mode === 'offline') {
      setTimeout(() => ['loadstart', 'error', 'loadend'].forEach((type) => this.dispatchEvent(new ProgressEvent(type))), 0);
      return;
    }
    if (net.mode === 'slow') {
      held.set(this, setTimeout(() => {
        held.delete(this);
        send.call(this, body);
      }, net.ms));
      return;
    }
    return send.call(this, body);
  };
  // A request cancelled while it is held never leaves, as in a real browser. The browser's own abort does nothing to a
  // request it was not given yet, so the timer sent it anyway and a cancelled upload still arrived (2026-12-22).
  const abort = XMLHttpRequest.prototype.abort;
  XMLHttpRequest.prototype.abort = function (this: XMLHttpRequest) {
    const timer = held.get(this);
    if (timer === undefined) return abort.call(this);
    clearTimeout(timer);
    held.delete(this);
    abort.call(this);
    ['abort', 'loadend'].forEach((type) => this.dispatchEvent(new ProgressEvent(type)));
  };
  const setHeader = XMLHttpRequest.prototype.setRequestHeader;
  XMLHttpRequest.prototype.setRequestHeader = function (this: XMLHttpRequest, name: string, value: string) {
    if (name.toLowerCase() === WALK_OWN_HEADER) ownXhr.add(this);
    return setHeader.call(this, name, value);
  };

  const error = console.error;
  console.error = (...args: unknown[]) => {
    keepError(args);
    error.apply(console, args);
  };
  window.addEventListener('error', (e) => keepError([e.message]));
  window.addEventListener('unhandledrejection', (e) => keepError([e.reason instanceof Error ? e.reason.message : String(e.reason)]));
  installExits();
}

/**
 * What leaves the page (plan walk-sync-journal 05c): a copy to the clipboard, a download, a new tab, a native browser
 * dialog. A walk could not see any of them before. Nothing is blocked or changed: each wrapper calls the real function
 * and journals what it did.
 */
function installExits(): void {
  const now = () => Date.now();
  const clip = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
  if (clip && typeof clip.writeText === 'function') {
    const write = clip.writeText.bind(clip);
    try {
      clip.writeText = async (text: string) => {
        await write(text);
        const at = now();
        begin('clipboard', { text: String(text).slice(0, 500), at, ended: at });
      };
    } catch {
      // A browser that will not let the method be replaced: copies are simply not journalled.
    }
  }

  const openWindow = window.open?.bind(window);
  if (openWindow) {
    window.open = (url?: string | URL, target?: string, features?: string) => {
      const opened = openWindow(url, target, features);
      const at = now();
      begin('window', { data: { url: url === undefined ? null : String(url), target: target ?? null }, at, ended: at });
      return opened;
    };
  }

  // A download is a link with `download`, or a blob: link, clicked (by a person or by code).
  document.addEventListener('click', (e) => {
    const a = (e.target instanceof Element ? e.target.closest('a[href]') : null) as HTMLAnchorElement | null;
    if (!a || a.closest('[data-walk-overlay]')) return;
    if (!a.hasAttribute('download') && !a.href.startsWith('blob:')) return;
    const at = now();
    begin('download', { data: { file: a.getAttribute('download') || null, href: a.href.startsWith('blob:') ? 'blob' : a.href }, at, ended: at });
  }, true);

  // A native dialog is forbidden by the product's own UI rules: journalled so a walk can flag one if it ever fires.
  const native = (kind: 'alert' | 'confirm' | 'prompt') => {
    const real = window[kind]?.bind(window) as ((...a: unknown[]) => unknown) | undefined;
    if (!real) return;
    (window as unknown as Record<string, unknown>)[kind] = (...args: unknown[]) => {
      const id = begin('dialog', { text: String(args[0] ?? ''), data: { kind, native: true } });
      const answer = real(...args);
      end(id, now(), { data: { answer: answer === undefined ? null : typeof answer === 'string' ? answer : Boolean(answer) } });
      return answer;
    };
  };
  native('alert');
  native('confirm');
  native('prompt');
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
  forgetNetwork();
  if (early === id) early = null;
  if (walkId === id) {
    walkId = null;
    networkOwner(null);
  }
}

/**
 * ⚠ SHAPED FROM THE FIRST REQUEST AFTER A PAGE LOAD (2026-12-17, Portify: a walk went `network offline`, then a link
 * that loads a whole page; the runtime installed the capture only after reading its walk, so the page's own first
 * requests went out normally and the page check never saw its error state). A recent slow or offline mode kept for a
 * walk installs the capture as this module loads, before any page code runs. The runtime confirms the walk on its first
 * read and forgets it at once if it is not live here ({@link earlyCaptureWalk}), so a stale mode never holds a tab.
 */
let early: string | null = null;

/** The walk the capture was installed for as the page loaded, until the runtime has confirmed or forgotten it. */
export function earlyCaptureWalk(): string | null {
  return early;
}

/** The runtime has confirmed the early walk is live here: nothing more to settle. */
export function confirmEarlyCapture(): void {
  early = null;
}

// Never in a frame of the product's own page: it shares the walk's storage, and would write its record over the page's.
if (typeof window !== 'undefined' && !framedByOwnPage()) {
  // A kept slow/offline mode, else the walk whose journal this tab has open: either way the page's first requests are
  // recorded, not only those after the runtime's own read (keptJournalWalk).
  const kept = keptShapedWalk() ?? keptJournalWalk();
  if (kept) {
    early = kept;
    installCapture(kept);
  }
}
