/**
 * Settle: one barrier after every acting step (plan walk-sync-journal 03, owner 2026-12-06: "are there no better
 * synchronisation options instead of patching"). A check never waits "up to N seconds" for its own answer; the step
 * before it waits until the page has TAKEN EFFECT, and then every check reads the page once.
 *
 * Settled means all of these, at the same moment:
 *  1. no request the step sent is still in flight (the journal's `request` entries for this step);
 *  2. the app says it is idle (`window.__qaAppIdle()`: nothing fetching or saving, no navigation pending), when the
 *     app offers it;
 *  3. the page has stopped changing, and the app has begun no new work, for a short beat (the walk's own card is
 *     never counted);
 *  4. no lazily loaded code is still arriving, and the page shows nothing loading (below).
 *
 * The bound is a FAILURE bound, never a verdict: a page that never settles fails naming what it is still waiting on.
 */
import { open, type JournalEntry } from './journal';

declare global {
  interface Window {
    /** The app's own word that it has nothing in flight (Portify: React Query and the router). */
    __qaAppIdle?: () => boolean;
    /** Why the page has not said it is ready (the app's walk taps), for a wait that ran out. */
    __qaNotReadyBecause?: () => string[];
    /** Asks the app's taps to look again whether the page at the CURRENT address is ready (page-ready's wait). */
    __qaRecheckReady?: () => void;
  }
}

export interface Settled {
  settled: boolean;
  waited_ms: number;
  /** What it was still waiting on when the bound passed. */
  waiting_on?: string[];
}

export interface SettleOptions {
  /** How long the page must stop changing (ms). */
  quietMs?: number;
  /** The bound with nothing in flight (ms). */
  bound?: number;
  /** The bound while one of the step's requests is still on its way (ms): a slow save is waited for, not failed. */
  boundWhileSending?: number;
}

export const QUIET_MS = 300;
/** A gap between two checks (every 50 ms) longer than this means the tab was frozen, not that time passed for the page. */
const FREEZE_MS = 1000;
export const SETTLE_BOUND_MS = 30_000;
export const SETTLE_BOUND_SENDING_MS = 60_000;

/**
 * What is not the page: the walk's own card, and Porter's chrome (the docked console and its live transcript), which the
 * expectations already never read. ⚠ The console streams while Porter works, so counting it as the page made every
 * page "keep changing": a tester with a work session running saw "The page never settled after this step (waited 36
 * s): still waiting on the page keeps changing" on a page that was still (Portify test box 2026-12-08: 127 changes in
 * 10 s on an idle Finance page, 89 of them in the console's Transcript).
 */
const OVERLAY = '[data-walk-overlay], [data-porter-chrome]';

function ownChange(node: Node | null): boolean {
  const el = node instanceof Element ? node : node?.parentElement ?? null;
  return el?.closest(OVERLAY) != null;
}

function appIdle(): boolean {
  try {
    return typeof window.__qaAppIdle === 'function' ? window.__qaAppIdle() !== false : true;
  } catch {
    return true;
  }
}

const describe = (r: JournalEntry) => `${String(r.data?.method ?? '')} ${String(r.data?.path ?? '')}`.trim();

/**
 * Lazily mounted work (owner 2026-12-06: "the lazily mounted queries"), three signals the page gives off while it is
 * still arriving, each a cause rather than a guess at how long it takes:
 *  - CODE: a lazily imported component arrives as a `<script>` (or a stylesheet) the request journal never sees; the
 *    page can sit still while it downloads, then start its queries after settle has said "done".
 *  - ACTIVITY: the app reports that work began (a query added or started, a save begun); the quiet beat restarts, so a
 *    dependent query that starts a moment after the first one answers is waited for.
 *  - LOADING: what the page SHOWS while it loads (a skeleton, a busy region, the app's loading bar), visible.
 */
let lastActivity = 0;
let lastActivityWhat = '';

/**
 * The app began some work (a query, a save): the page is not quiet yet. `what` names it (a query's key, a save, a
 * route), so a page that never settles says WHICH work kept starting (2026-12-12: "the page keeps changing" named no
 * cause, and finding one took an evening).
 */
export function noteActivity(what = ''): void {
  lastActivity = Date.now();
  lastActivityWhat = what;
}

/** A short, readable name for a changed node: its tag, id or class, and the start of its text. */
export function describeChange(node: Node | null): string {
  const el = node instanceof Element ? node : node?.parentElement ?? null;
  if (!el) return 'an element';
  const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 3).join('.') : '';
  const label = el.getAttribute('aria-label') ?? el.getAttribute('data-slot') ?? '';
  const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
  return [`${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${cls ? `.${cls}` : ''}`, label && `"${label}"`, text && `"${text}"`]
    .filter(Boolean).join(' ');
}

const BUSY_DEFAULT = '[aria-busy="true"]';
let loadingSelector = BUSY_DEFAULT;

/** What the app shows while something loads, as a selector (Portify: its skeletons and its page loading bar). */
export function setLoadingSelector(selector: string | null): void {
  loadingSelector = selector ? `${BUSY_DEFAULT}, ${selector}` : BUSY_DEFAULT;
}

function loadingShown(): string | null {
  if (typeof document === 'undefined') return null;
  try {
    for (const el of Array.from(document.querySelectorAll(loadingSelector))) {
      if (el.closest(OVERLAY) || el.getClientRects().length === 0) continue;
      const what = el.getAttribute('aria-label') || el.getAttribute('data-slot') || el.tagName.toLowerCase();
      seenLoading ??= what;
      return what;
    }
  } catch {
    // A selector the browser refuses reads as nothing loading, never as a page that never settles.
  }
  seenLoading ??= loadingSaid();
  return null;
}

/** "Loading", "Loading payments...", on its own: words that say the page is waiting, not a sentence about loading. */
const LOADING_WORDS = /^loading(\s[^.\u2026]{1,50})?(\.{3}|\u2026)$|^loading$/i;

/**
 * Loading a person can see but no selector names (Portify 2026-12-23: 114 screens say "Loading..." in plain words, 49
 * draw their own pulsing bars, and a walk said each showed nothing). It counts for `expect loading` only. Settle does
 * NOT wait on it: words that stay on a finished page would hold every walk there.
 */
function loadingSaid(): string | null {
  const page = document.querySelector('main') ?? document.body;
  if (!page) return null;
  const shown = (el: Element | null) => el !== null && !el.closest(OVERLAY) && el.getClientRects().length > 0;
  let bars = 0;
  for (const el of Array.from(page.querySelectorAll('.animate-pulse'))) {
    if ((el.textContent ?? '').trim() === '' && shown(el) && ++bars >= 2) return 'pulsing bars';
  }
  const texts = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const said = (texts.currentNode.nodeValue ?? '').trim();
    if (LOADING_WORDS.test(said) && shown(texts.currentNode.parentElement)) return said;
  }
  return null;
}

/**
 * `expect loading` (qa-kit 0.58.0, plan porter-runs-page-checks): what the page showed as loading since the step that
 * opened it began, or null. The opening step waits for the page's data before the check runs, so the check cannot look
 * at the page then; settle (and the page-ready wait) look every 50 ms while it waits, and the first thing seen loading
 * is kept here. Cleared as each step that opens or changes a page begins.
 */
let seenLoading: string | null = null;

export function forgetLoadingSeen(): void {
  seenLoading = null;
}

/** Looks now (the page-ready wait calls it too), then says what was seen loading since the step began. */
export function loadingSeen(): string | null {
  loadingShown();
  return seenLoading;
}

/** Code the page asked for and has not got yet (script or stylesheet element, by its address). */
const codeArriving = new Map<Element, string>();
let codeWatched = false;

function noteCode(node: Node): void {
  const el = node as Element;
  const src = el instanceof HTMLScriptElement ? el.src
    : el instanceof HTMLLinkElement && /^(stylesheet|modulepreload)$/.test(el.rel) ? el.href
      : '';
  if (!src) return;
  codeArriving.set(el, src);
  const done = () => codeArriving.delete(el);
  el.addEventListener('load', done, { once: true });
  el.addEventListener('error', done, { once: true });
}

/** Watches for code added to the page from now on (installed with the walk's capture, once per load). */
export function watchCode(): void {
  if (codeWatched || typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;
  codeWatched = true;
  new MutationObserver((changes) => {
    for (const c of changes) c.addedNodes.forEach(noteCode);
  }).observe(document.documentElement, { childList: true, subtree: true });
}

function pathOfCode(src: string): string {
  try {
    return new URL(src, window.location.href).pathname;
  } catch {
    return src;
  }
}

/**
 * Whether this page has settled at least once since it loaded. A full load (a reload, a switch of person, a click that
 * left the app) starts this module again, so the flag is false exactly while the page is new and nothing has waited
 * for it: the runtime then settles before the first step reads or acts on it.
 */
let settledHere = false;

export function pageSettled(): boolean {
  return settledHere;
}

/**
 * Whether something is still on its way NOW: a request open, code arriving, the app busy, or the page showing that it
 * loads. A click that opens another page can settle on the OLD page (nothing changes while the new one is fetched) and
 * the new page then starts its own data requests, so a check read at that moment is read too early (Portify 2026-12-22:
 * a tester's "Get Matched Now" check failed 3 ms in, on "Getting Porter ready…").
 */
export function stillArriving(): boolean {
  return open('request').length > 0 || codeArriving.size > 0 || !appIdle() || loadingShown() !== null;
}

/**
 * Waits until the page has taken in what step `step` did, or the bound passes. `step` null waits on EVERY request
 * still open (a page that has just loaded: its own data requests belong to no step).
 */
export function settle(step: number | null, options: SettleOptions = {}): Promise<Settled> {
  const quietMs = options.quietMs ?? QUIET_MS;
  const bound = options.bound ?? SETTLE_BOUND_MS;
  const boundSending = options.boundWhileSending ?? SETTLE_BOUND_SENDING_MS;
  const started = Date.now();
  let lastChange = started;
  let lastChangeNode: Node | null = null;

  const observer = typeof MutationObserver !== 'undefined' && typeof document !== 'undefined'
    ? new MutationObserver((changes) => {
        const theirs = changes.find((c) => !ownChange(c.target));
        if (theirs) {
          lastChange = Date.now();
          lastChangeNode = theirs.target;
        }
      })
    : null;
  observer?.observe(document.body, { childList: true, characterData: true, subtree: true });

  // Time the tab could not run this check at all (a long task froze it: a heavy render, a capture). It is not time the
  // page had to settle, so it never counts against the bound; it is named if the wait fails (2026-12-12: a ~55 s freeze
  // spent the whole bound in one gap, and the step failed blaming the list's redraw that the freeze had delayed).
  // A gap while the tab is HIDDEN is not a freeze: Chrome throttles a background tab's timers (to about once a minute
  // after five minutes hidden), so every check comes late. Counting that as frozen made the bound unreachable, and a
  // step waited forever in a tab the tester had switched away from (2026-12-17: a demo's "Draft with Porter" click
  // never finished, its draft long done). Hidden time counts as time; the next tick that comes settles it or fails it.
  let lastTick = started;
  let lastBusy = started;
  let frozen = 0;
  let longestFreeze = 0;
  const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden';

  return new Promise((resolve) => {
    const finish = (result: Settled) => {
      observer?.disconnect();
      clearInterval(timer);
      if (result.settled) settledHere = true;
      resolve(result);
    };
    const check = () => {
      const now = Date.now();
      const gap = now - lastTick;
      lastTick = now;
      if (gap > FREEZE_MS && !hidden()) {
        frozen += gap;
        longestFreeze = Math.max(longestFreeze, gap);
      }
      const sending = open('request').filter((r) => step === null || r.step === step);
      const idle = appIdle();
      const quiet = now - Math.max(lastChange, lastActivity) >= quietMs;
      const code = [...codeArriving.values()];
      const loading = loadingShown();
      if (sending.length === 0 && idle && quiet && code.length === 0 && loading === null) {
        finish({ settled: true, waited_ms: now - started });
        return;
      }
      // The page gets its own bound to go quiet AFTER the last request answers. Measured from the step's start, a request
      // that took longer than the bound failed the step the instant it answered, blamed on the page redrawing its answer
      // (2026-12-18: "Draft with Porter" answered at ~35 s and the step failed with "the page keeps changing").
      if (sending.length > 0 || code.length > 0) {
        lastBusy = now;
      }
      const busySpan = Math.max(0, lastBusy - started);
      const limit = sending.length > 0 || code.length > 0 ? boundSending : Math.max(bound, Math.min(boundSending, busySpan) + bound);
      if (now - started - frozen >= limit) {
        const waiting: string[] = sending.map(describe);
        if (longestFreeze > 0) waiting.push(`the tab was frozen for ${Math.round(longestFreeze / 1000)} s (a long task on the page)`);
        if (!idle) waiting.push('the app is still loading or saving');
        if (!quiet) {
          // Which of the two kept it from going quiet, named, so the cause is in the failure rather than a guess.
          waiting.push(lastActivity >= lastChange
            ? `the app keeps starting work (latest: ${lastActivityWhat || 'unnamed'})`
            : `the page keeps changing (latest: ${describeChange(lastChangeNode)})`);
        }
        for (const src of code) waiting.push(`code still arriving: ${pathOfCode(src)}`);
        if (loading !== null) waiting.push(`the page still shows it is loading (${loading})`);
        finish({ settled: false, waited_ms: now - started, waiting_on: waiting });
      }
    };
    const timer = setInterval(check, 50);
    check();
  });
}

/** The step's failure when the page never settled, in words a tester reads. */
export function notSettled(result: Settled): string {
  const on = result.waiting_on?.length ? `: still waiting on ${result.waiting_on.join(', ')}` : '';
  return `The page never settled after this step (waited ${Math.round(result.waited_ms / 1000)} s)${on}.`;
}
