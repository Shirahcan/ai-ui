/**
 * Settle: one barrier after every acting step (plan walk-sync-journal 03, owner 2026-12-06: "are there no better
 * synchronisation options instead of patching"). A check never waits "up to N seconds" for its own answer; the step
 * before it waits until the page has TAKEN EFFECT, and then every check reads the page once.
 *
 * Settled means all three, at the same moment:
 *  1. no request the step sent is still in flight (the journal's `request` entries for this step);
 *  2. the app says it is idle (`window.__qaAppIdle()`: nothing fetching or saving, no navigation pending), when the
 *     app offers it;
 *  3. the page has stopped changing for a short beat (the walk's own card is never counted).
 *
 * The bound is a FAILURE bound, never a verdict: a page that never settles fails naming what it is still waiting on.
 */
import { open, type JournalEntry } from './journal';

declare global {
  interface Window {
    /** The app's own word that it has nothing in flight (Portify: React Query and the router). */
    __qaAppIdle?: () => boolean;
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
export const SETTLE_BOUND_MS = 30_000;
export const SETTLE_BOUND_SENDING_MS = 60_000;

const OVERLAY = '[data-walk-overlay]';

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
 * Whether this page has settled at least once since it loaded. A full load (a reload, a switch of person, a click that
 * left the app) starts this module again, so the flag is false exactly while the page is new and nothing has waited
 * for it: the runtime then settles before the first step reads or acts on it.
 */
let settledHere = false;

export function pageSettled(): boolean {
  return settledHere;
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

  const observer = typeof MutationObserver !== 'undefined' && typeof document !== 'undefined'
    ? new MutationObserver((changes) => {
        if (changes.some((c) => !ownChange(c.target))) lastChange = Date.now();
      })
    : null;
  observer?.observe(document.body, { childList: true, characterData: true, subtree: true });

  return new Promise((resolve) => {
    const finish = (result: Settled) => {
      observer?.disconnect();
      clearInterval(timer);
      if (result.settled) settledHere = true;
      resolve(result);
    };
    const check = () => {
      const now = Date.now();
      const sending = open('request').filter((r) => step === null || r.step === step);
      const idle = appIdle();
      const quiet = now - lastChange >= quietMs;
      if (sending.length === 0 && idle && quiet) {
        finish({ settled: true, waited_ms: now - started });
        return;
      }
      if (now - started >= (sending.length > 0 ? boundSending : bound)) {
        const waiting: string[] = sending.map(describe);
        if (!idle) waiting.push('the app is still loading or saving');
        if (!quiet) waiting.push('the page keeps changing');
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
