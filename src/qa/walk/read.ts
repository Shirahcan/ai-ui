/**
 * The read verbs (v1.86.0, Porter work sessions): Porter reads a page as a test person without changing it.
 *
 * - `look [in ...]`: headings, words, fields (label, type, required: NEVER a value), buttons and links.
 * - `watch click <target>`: the requests one click WOULD send (method, path, body field names: never values), each
 *   stopped before it leaves; a link is read, never followed.
 * - `console`: the console errors captured since the walk began.
 */
import { blockingRequests, consoleErrors, consoleSince, installCapture } from './capture';
import { waitFor } from './actions';
import { region } from './expect';
import { find, nameOf, norm, visible } from './targets';
import type { WalkOutcome, WalkTarget } from './types';

const MAX = 120;

export interface LookCapture {
  headings: string[];
  texts: string[];
  fields: { label: string; type: string; required: boolean }[];
  buttons: string[];
  links: { text: string; href: string }[];
  /** Set when an open dialog was read instead of the page: its name. */
  dialog?: string;
  /** With a dialog open: what the page behind it shows. */
  behind?: LookCapture;
  /**
   * Buttons drawn only for the TESTER (inside `[data-qa-tester-chrome]`: the Test inbox, the test console), never for
   * the person being acted as (Portify G38 2026-12-05: a read through impersonation made Porter conclude "a signed-in
   * client sees the Test inbox"). Kept apart so a walk can still click them, and nobody mistakes them for the page.
   */
  tester_only?: string[];
}

/** Marks chrome shown to the tester and never to the person being acted as. */
const TESTER_CHROME = '[data-qa-tester-chrome]';

const clean = (s: string): string => s.replace(/\s+/g, ' ').trim();
/**
 * Texts in page order, a repeat kept only when it follows different words (Portify 2026-12-05): "$2,500" under
 * "Starting At" and again under "Estimated Total" read as one, so the reader concluded the total had no figure and a
 * demo told viewers so. A value is only meaningful beside its label; card boilerplate repeated with the same
 * neighbour still collapses.
 */
const uniqBesideLabel = (xs: string[]): string[] => {
  const seen = new Set<string>();
  return xs.filter((x, i) => {
    const k = `${i > 0 ? xs[i - 1] : ''}\u0000${x}`;
    if (!x || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

const uniq = <T,>(xs: T[], key: (x: T) => string): T[] => {
  const seen = new Set<string>();
  return xs.filter((x) => {
    const k = key(x);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

/** Where a look reads: a banner/card/section by its words, one container by role + name, or the whole page. */
function scope(args: Record<string, unknown>): ParentNode | null {
  if (typeof args.within === 'string') return region(args.within);
  const t = args.within_target as WalkTarget | undefined;
  if (Array.isArray(t)) return find(t[0], t[1]);
  // An open dialog is what the person sees (2026-12-03: an intake helper opened over the journey page, which then hid
  // behind aria-hidden and read as empty). Porter's own chrome is never it.
  const dialogs = Array.from(document.querySelectorAll('[role=dialog], [role=alertdialog]'))
    .filter((d) => d.closest('[data-porter-chrome]') === null && visible(d));
  if (dialogs.length > 0) return dialogs[dialogs.length - 1]!;
  return document.querySelector('main') ?? document.body;
}

export function look(args: Record<string, unknown>): WalkOutcome {
  const root = scope(args);
  if (root === null) {
    const where = typeof args.within === 'string' ? `"${args.within}"` : (args.within_target as WalkTarget | undefined)?.join(' ') ?? '';
    return { status: 'failed', evidence: { page: location.pathname }, error: `There is no ${where} on ${location.pathname} to read.` };
  }
  const inDialog = root instanceof Element && /^(alert)?dialog$/.test(root.getAttribute('role') ?? '');
  const capture = read(root, false);
  if (!inDialog) return { status: 'passed', evidence: { look: capture, page: location.pathname } };
  // The page behind an open dialog is drawn but hidden from assistive tech; it is read too, so a dialog that opens on
  // arrival (the intake helper over the journey) never hides what the page itself shows.
  const page = document.querySelector('main');
  const behind = page && page !== root ? read(page, true) : null;
  return { status: 'passed', evidence: { look: { ...capture, dialog: clean(nameOf(root as Element)) || 'a dialog', ...(behind ? { behind } : {}) }, page: location.pathname } };
}

function read(root: ParentNode, behindDialog: boolean): LookCapture {
  // Porter's own chrome (the console, the walk and work cards) is never part of the page being read. Behind a dialog,
  // aria-hidden is the dialog's doing, not the page's, so only real hiding counts there.
  const shown = (el: Element): boolean => (behindDialog ? drawn(el) : visible(el));
  const onPage = (el: Element): boolean => shown(el) && el.closest('[data-porter-chrome]') === null;
  const all = (sel: string): Element[] => Array.from(root.querySelectorAll(sel)).filter((el) => onPage(el) && el.closest(TESTER_CHROME) === null);
  const testerOnly = Array.from(root.querySelectorAll(`${TESTER_CHROME} button, ${TESTER_CHROME} [role=button]`))
    .filter(onPage).map((b) => clean(nameOf(b))).filter(Boolean);
  const headings = all('h1, h2, h3, h4, [role=heading]').map((h) => clean(h.textContent ?? ''));
  // A `div` holding words and no element of its own counts too: card titles and descriptions are divs
  // (2026-12-05: "Verify Your Email" and its line were never read, so a sign-up demo could not cite them).
  const texts = all('p, li, td, th, dt, dd, label, span, small, div, [role=status], [role=alert]')
    .filter((el) => Array.from(el.children).every((c) => !norm(c.textContent)))
    .filter((el) => el.tagName !== 'DIV' || el.children.length === 0)
    .map((el) => clean(el.textContent ?? ''))
    .filter((t) => t.length >= 2 && t.length <= 200);
  // A Radix/shadcn tick-box is a <button role="checkbox"> (also switch, radio): it is a field the walk checks, not a button
  // (2026-12-05: the sign-up terms box read as a button, so the audit could not back `check checkbox`).
  const TOGGLE = '[role=checkbox], [role=switch], [role=radio]';
  const fields = all(`input:not([type=hidden]):not([type=button]):not([type=submit]), textarea, select, [role=combobox], [role=textbox], ${TOGGLE}`).map((el) => ({
    label: clean(nameOf(el)),
    type: el instanceof HTMLInputElement ? el.type || 'text' : el.tagName.toLowerCase() === 'textarea' ? 'textarea' : el.tagName.toLowerCase() === 'select' ? 'select' : el.getAttribute('role') ?? 'field',
    required: el.hasAttribute('required') || el.getAttribute('aria-required') === 'true',
  }));
  const buttons = all('button, [role=button], input[type=submit], input[type=button]').filter((b) => !b.matches(TOGGLE)).map((b) => clean(nameOf(b)));
  const links = all('a[href]').map((a) => ({ text: clean(nameOf(a)), href: (a as HTMLAnchorElement).getAttribute('href') ?? '' }));
  return {
    headings: uniq(headings, (x) => x).slice(0, MAX),
    texts: uniqBesideLabel(texts).slice(0, MAX),
    fields: uniq(fields, (f) => `${f.label}|${f.type}`).slice(0, MAX),
    buttons: uniq(buttons, (x) => x).slice(0, MAX),
    links: uniq(links, (l) => `${l.text}|${l.href}`).slice(0, MAX),
    ...(testerOnly.length > 0 ? { tester_only: uniq(testerOnly, (x) => x) } : {}),
  };
}

/** Drawn on screen, ignoring aria-hidden (behind a modal dialog). */
function drawn(el: Element): boolean {
  if (!(el instanceof HTMLElement || el instanceof SVGElement)) return false;
  if (el.closest('[hidden], [data-walk-overlay]')) return false;
  const style = window.getComputedStyle(el);
  if (style.visibility === 'hidden' || style.display === 'none') return false;
  return el.getClientRects().length > 0 || (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent));
}

export interface WatchedRequest {
  method: string;
  path: string;
  fields: string[];
}

/** The field names of a request body: JSON keys or form names. Never the values. */
function bodyFields(body: unknown): string[] {
  try {
    if (body == null) return [];
    if (typeof FormData !== 'undefined' && body instanceof FormData) return Array.from(new Set(Array.from(body.keys())));
    if (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams) return Array.from(new Set(Array.from(body.keys())));
    if (typeof body === 'string') {
      const parsed = JSON.parse(body) as unknown;
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? Object.keys(parsed as object) : [];
    }
  } catch {
    // a body that is not JSON: its names are not readable, and that is fine
  }
  return [];
}

const pathOf = (url: string): string => {
  try {
    return new URL(url, location.origin).pathname;
  } catch {
    return url;
  }
};

const BLOCKED = 'Stopped by the walk: watch only reads what a click would send.';

/**
 * Clicks once and reports every request the click makes. A read (GET, HEAD) goes through, so a dialog that loads its
 * list on opening shows it; anything that could change something is stopped before it leaves, and the page's own code
 * sees that request fail (as if offline), which is the price of sending nothing.
 */
export async function watchClick(target: WalkTarget, settleMs = 1500): Promise<WalkOutcome> {
  const el = find(target[0], target[1]);
  if (el === null) return { status: 'failed', evidence: { looked_for: target }, error: `There is no ${target[0]} "${target[1]}" on ${location.pathname}.` };
  const anchor = el.closest('a[href]') as HTMLAnchorElement | null;
  if (anchor) {
    return { status: 'passed', evidence: { watch: { requests: [], link: anchor.getAttribute('href') ?? '' }, note: 'A link: read, not followed.' } };
  }
  const watched: WatchedRequest[] = [];
  const realFetch = window.fetch;
  const realOpen = XMLHttpRequest.prototype.open;
  const realSend = XMLHttpRequest.prototype.send;
  // The stand-in open never opens the request, so the real setRequestHeader would throw "The object's state must be
  // OPENED" on every axios call, before send: the request was lost and the throw read back as the PAGE's console error
  // (2026-12-03, the client journey "logged" it on every audit). Headers are accepted and dropped while watching.
  const realSetHeader = XMLHttpRequest.prototype.setRequestHeader;
  // A READ goes through (Portify 2026-12-05): a dialog that loads its list when it opens showed "could not load" to every
  // page read, so a walk could never be written against its rows. Only a request that could change something is stopped;
  // every request is still reported.
  const reads = (method: string) => method === 'GET' || method === 'HEAD';
  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const url = input instanceof Request ? input.url : String(input);
    watched.push({ method, path: pathOf(url), fields: bodyFields(init?.body) });
    if (reads(method)) return realFetch(input, init);
    throw new TypeError(BLOCKED);
  }) as typeof window.fetch;
  type Watching = XMLHttpRequest & { __watch?: [string, string] };
  XMLHttpRequest.prototype.open = function (this: Watching, method: string, url: string | URL, ...rest: unknown[]) {
    this.__watch = [method.toUpperCase(), String(url)];
    if (reads(this.__watch[0])) (realOpen as (...a: unknown[]) => void).call(this, method, url, ...rest);
  } as typeof XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.setRequestHeader = function (this: Watching, name: string, value: string) {
    // A stopped request was never opened, so its headers are dropped (the real call would throw "must be OPENED").
    if (this.__watch && reads(this.__watch[0])) realSetHeader.call(this, name, value);
  };
  XMLHttpRequest.prototype.send = function (this: Watching, body?: Document | XMLHttpRequestBodyInit | null) {
    if (this.__watch) watched.push({ method: this.__watch[0], path: pathOf(this.__watch[1]), fields: bodyFields(body) });
    if (this.__watch && reads(this.__watch[0])) return realSend.call(this, body);
    queueMicrotask(() => this.dispatchEvent(new ProgressEvent('error')));
  };
  const stopSubmit = (e: Event) => e.preventDefault();
  document.addEventListener('submit', stopSubmit, true);
  blockingRequests(true);
  try {
    (el as HTMLElement).click();
    await new Promise((r) => setTimeout(r, settleMs));
  } finally {
    window.fetch = realFetch;
    XMLHttpRequest.prototype.open = realOpen;
    XMLHttpRequest.prototype.send = realSend;
    XMLHttpRequest.prototype.setRequestHeader = realSetHeader;
    document.removeEventListener('submit', stopSubmit, true);
    blockingRequests(false);
  }
  return { status: 'passed', evidence: { watch: { requests: watched } } };
}

export function consoleNow(walkId: string): WalkOutcome {
  return { status: 'passed', evidence: { console: consoleErrors(walkId) } };
}

/** One read step a Porter work session's `browse` sends (the server parsed and checked it: read verbs only). */
export interface ReadStep {
  verb: 'wait_for' | 'look' | 'watch' | 'console';
  args: Record<string, unknown>;
  raw?: string;
}

/**
 * Reads the page this tab is on for a Porter work session (v1.88.0): runs the read steps in order and returns what
 * they saw, keyed `look` / `watch` / `console` (several looks or watches become lists). Nothing here changes the page:
 * `watch click` stops the request it catches. A step that fails ends the read with `error`.
 */
/**
 * Waits until the page has loaded what it shows (2026-12-03: a work session read a page the moment its URL matched,
 * before its data arrived, and got nothing back): something to read, no spinner or busy region, and the same reading
 * twice in a row. Gives up after `maxMs` and reads whatever is there.
 */
export async function settle(maxMs = 15000, everyMs = 400): Promise<void> {
  const started = Date.now();
  let last = '';
  while (Date.now() - started < maxMs) {
    const r = look({});
    const c = (r.evidence?.look ?? {}) as Partial<LookCapture>;
    const size = (c.headings?.length ?? 0) + (c.texts?.length ?? 0) + (c.buttons?.length ?? 0) + (c.fields?.length ?? 0);
    // A dialog is drawn outside main (a portal), so its loading counts too (Portify 2026-12-05).
    const busy = document.querySelector(['main', '[role="dialog"]'].flatMap((at) => [`${at} [aria-busy="true"]`, `${at} .animate-spin`, `${at} [role="progressbar"]`]).join(', ')) !== null
      || loadingBars() >= 2;
    const now = JSON.stringify(c);
    if (size > 0 && !busy && now === last) return;
    last = now;
    await new Promise((res) => setTimeout(res, everyMs));
  }
}

/**
 * Empty pulsing bars: a skeleton standing in for data that has not arrived (2026-12-05: a services list showed five
 * skeleton cards under a finished heading, and the read reported no services). A loading state draws several; a single
 * pulsing dot is decoration, so it takes two to count.
 */
function loadingBars(): number {
  let n = 0;
  for (const el of Array.from(document.querySelectorAll('main .animate-pulse'))) {
    if ((el.textContent ?? '').trim() === '' && el.querySelector('img, svg, video, canvas') === null && ++n >= 2) break;
  }
  return n;
}

export async function readPage(steps: ReadStep[], captureId: string, settleMs = 15000): Promise<Record<string, unknown>> {
  installCapture(captureId);
  // A read that names what to wait for waits for that; otherwise the page is read once it has settled.
  if (steps[0]?.verb !== 'wait_for' && settleMs > 0) await settle(settleMs);
  // A look after a wait_for settles too: the awaited heading often renders before the data under it (2026-12-05).
  const settled = steps[0]?.verb !== 'wait_for' || settleMs <= 0;
  const out: { look: unknown[]; watch: unknown[]; console?: unknown; requests?: string[] } = { look: [], watch: [], requests: loadedRequests() };
  try {
    return await readSteps(steps, captureId, settleMs, settled, out);
  } finally {
    if (steps.some((s) => s.verb === 'watch')) await closeWhatAWatchOpened();
  }
}

/**
 * A read leaves the page as it found it (Portify 2026-12-05): a `watch click` that opened a dialog left it open, the
 * page behind went aria-hidden, and every later read of that tab answered "There is no button" for the very button
 * that had opened it. Escape closes a dialog, a menu or a popover the way a person would.
 */
async function closeWhatAWatchOpened(): Promise<void> {
  for (let i = 0; i < 3 && document.querySelector('[role=dialog], [role=alertdialog], [role=menu]') !== null; i++) {
    const at = document.activeElement ?? document.body;
    at.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 150));
  }
}

async function readSteps(
  steps: ReadStep[],
  captureId: string,
  settleMs: number,
  settledAtStart: boolean,
  out: { look: unknown[]; watch: unknown[]; console?: unknown; requests?: string[] },
): Promise<Record<string, unknown>> {
  let settled = settledAtStart;
  for (const step of steps) {
    const target = step.args.target as WalkTarget;
    const r =
      step.verb === 'wait_for' ? await waitFor(target, typeof step.args.within_ms === 'number' ? step.args.within_ms : undefined)
      : step.verb === 'look' ? (settled ? look(step.args) : (await settle(settleMs), (settled = true), look(step.args)))
      // What a watch opened loads after the click (Portify 2026-12-05: the Test inbox read "Loading..."), so the look
      // after it settles again.
      : step.verb === 'watch' ? await watchClick(target).then((w) => ((settled = settleMs <= 0), w))
      // Only this page's errors: the session's list spans every page it read (and every fix since).
      : step.verb === 'console' ? ({ status: 'passed', evidence: { console: consoleSince(captureId, Math.floor(performance.timeOrigin)) } } as WalkOutcome)
      : ({ status: 'failed', error: `"${String(step.verb)}" is not a read step.` } as WalkOutcome);
    if (r.status !== 'passed') {
      return { ...pick(out), error: r.error ?? `${step.raw ?? step.verb} did not work.` };
    }
    if (step.verb === 'look') out.look.push(r.evidence?.look);
    if (step.verb === 'watch') out.watch.push((r.evidence?.watch as { requests?: unknown })?.requests ?? []);
    if (step.verb === 'console') out.console = r.evidence?.console;
  }
  return pick(out);
}

/**
 * The API requests this page made while it loaded (2026-12-04, demo watch links): the browser's own resource timing,
 * same-origin fetch / XHR paths only (no query, no values). It says WHICH routes a page reads, so a shared demo can be
 * fenced to exactly them; it does not say the method, which a page load almost always sends as GET.
 */
export function loadedRequests(): string[] {
  try {
    const seen = new Set<string>();
    for (const e of performance.getEntriesByType('resource') as PerformanceResourceTiming[]) {
      if (e.initiatorType !== 'fetch' && e.initiatorType !== 'xmlhttprequest') continue;
      const u = new URL(e.name, window.location.href);
      if (u.origin === window.location.origin && u.pathname.startsWith('/api/')) seen.add(u.pathname);
    }
    return Array.from(seen).slice(0, 200);
  } catch {
    return [];
  }
}

function pick(o: { look: unknown[]; watch: unknown[]; console?: unknown; requests?: string[] }): Record<string, unknown> {
  const r: Record<string, unknown> = {};
  if (o.requests?.length) r.requests = o.requests;
  if (o.look.length) r.look = o.look.length === 1 ? o.look[0] : o.look;
  if (o.watch.length) r.watch = o.watch.length === 1 ? o.watch[0] : o.watch;
  if (o.console !== undefined) r.console = o.console;
  return r;
}
