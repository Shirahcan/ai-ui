/**
 * What the tab checks with its own eyes: words on the page, a field's value, something visible, a toast, a request the
 * page sent, no console errors. Each fails saying what it looked for and what it found instead.
 *
 * Two kinds (plan walk-sync-journal 04a, owner 2026-12-06: "are there no better synchronisation options instead of
 * patching"):
 *  - STATE checks (text, link_to, visible, disabled, enabled, field) ask what the page shows NOW. They never wait: the
 *    runtime settles the page after every action and on every new page, so each is read ONCE, and `not` simply flips
 *    the answer. A "wait up to 10 s" passed `expect text` the moment stale words were still there.
 *  - EVENT checks (toast, request, console_errors) ask whether something HAPPENED since the last action.
 */
import { missing, sleep } from './actions';
import { MESSAGES, appearedAt, consoleErrors, messagesSince, requestsSince, stillSending } from './capture';
import { find as findTarget, nearby, norm } from './targets';
import type { WalkOutcome, WalkTarget } from './types';

const WAIT = 10000;

/** The page's words, never the walk's own overlay (it shows the step being checked, words and all). */
function pageText(): string {
  const parts = Array.from(document.body?.children ?? [])
    .filter((el) => !el.hasAttribute('data-walk-overlay'))
    .map((el) => (el as HTMLElement).innerText ?? el.textContent ?? '');
  return norm(parts.join(' '));
}

/** What counts as one banner, card or section around a heading's words: semantic first, then a bordered card. */
const CONTAINER =
  'section,article,aside,[role="region"],[role="alert"],[role="status"],[role="dialog"],[role="group"],li,tr,fieldset,form,[class*="rounded-"][class*="border"]';

/**
 * The banner, card or section whose text holds `anchor` (its heading, usually), for `expect text "X" in "<anchor>"`
 * (2026-12-01: "this client is no longer in the waiting banner" while other clients still wait in it). The deepest
 * element holding the words, then its closest container. Null when no such words are on the page.
 */
export function region(anchor: string): HTMLElement | null {
  const want = norm(anchor);
  // The FIRST deepest element holding the words, top of the page down, as a person reads it.
  const find = (el: Element): HTMLElement | null => {
    if (el.hasAttribute('data-walk-overlay')) return null;
    if (!norm((el as HTMLElement).innerText ?? el.textContent ?? '').includes(want)) return null;
    for (const child of Array.from(el.children)) {
      const hit = find(child);
      if (hit) return hit;
    }
    return el as HTMLElement;
  };
  // A heading or a labelled region NAMES a section, and wins over the same words in a menu or a step list
  // (2026-12-01: `in "Payment"` landed on the side menu, not the payment step). Exact before partial.
  const named = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role="heading"],legend,[aria-label]'))
    .filter((el) => !el.closest('[data-walk-overlay]') && !el.closest('nav,[role="navigation"]')) as HTMLElement[];
  const label = (el: HTMLElement) => norm(el.matches('[aria-label]') && !el.matches('h1,h2,h3,h4,h5,h6,[role="heading"],legend') ? el.getAttribute('aria-label') ?? '' : el.innerText ?? el.textContent ?? '');
  const heading = (el: HTMLElement) => el.matches('h1,h2,h3,h4,h5,h6,[role="heading"],legend');
  const own = (el: HTMLElement) => (heading(el) ? ((el.closest(CONTAINER) as HTMLElement | null) ?? el.parentElement ?? el) : el);
  const pick = named.find((el) => label(el) === want) ?? named.find((el) => heading(el) && label(el).includes(want)) ?? named.find((el) => !heading(el) && label(el).includes(want));
  if (pick) return own(pick);
  const found = document.body ? find(document.body) : null;
  if (!found) return null;
  return (found.closest(CONTAINER) as HTMLElement | null) ?? found.parentElement ?? found;
}

const regionText = (el: HTMLElement) => norm(el.innerText ?? el.textContent ?? '');

/**
 * The NAME of the section the words are really in: the labelled region (or the heading of the container) closest around
 * them. Lets a walk that named the wrong section be corrected in place to the right one, the words unchanged.
 */
function namedSectionOf(words: string): string | null {
  const want = norm(words);
  const holders = Array.from(document.querySelectorAll('[role="region"][aria-label],section[aria-label],[role="alert"][aria-label],[role="status"][aria-label]'))
    .filter((el) => !el.closest('[data-walk-overlay]') && regionText(el as HTMLElement).includes(want)) as HTMLElement[];
  // The innermost one: a labelled block inside a labelled page section names the block.
  const inner = holders.find((el) => !holders.some((o) => o !== el && el.contains(o)));
  return inner?.getAttribute('aria-label')?.trim() || null;
}

/** Messages the page showed as a REPLY: a standing banner (there before the walk began) never counts. */
const toasts = (since = 0) => {
  const now = Array.from(document.querySelectorAll(MESSAGES)).filter((t) => !t.closest('[data-walk-overlay]') && (t.matches('[data-sonner-toast]') || appearedAt(t) > 0));
  // ...and the replies that came and went since the walk's last action (a toast lasts a few seconds).
  const gone = since > 0 ? messagesSince(since).filter((t) => !now.includes(t)) : [];
  return [...now, ...gone];
};

async function until(test: () => boolean, ms = WAIT): Promise<boolean> {
  const end = Date.now() + ms;
  for (;;) {
    if (test()) return true;
    if (Date.now() >= end) return false;
    await sleep(200);
  }
}

export interface ExpectContext {
  walkId: string;
  /** When the step before this one started (requests after it count). */
  since: number;
}

/** Checks that read what the page shows now, once. */
const STATE = ['text', 'link_to', 'visible', 'disabled', 'enabled', 'field'];

/**
 * The name of the check a step runs, for the lists that pick steps by kind (judged, momentary): `not_<what>` when
 * negated. ONE negation (qa-kit 0.39.0, owner 2026-12-06: "why not have a general positive check then negate the
 * boolean result?"): no check has its own negative any more, so `not disabled` is `not_disabled`.
 */
export function effectiveWhat(args: Record<string, unknown>): string {
  const what = String(args.what);
  return args.negated ? `not_${what}` : what;
}

/** The ONE place an event check is inverted. A check that could not run (not checked, skipped) stays as it was. */
export function negate(outcome: WalkOutcome): WalkOutcome {
  if (outcome.status === 'passed') {
    return { status: 'failed', evidence: { ...outcome.evidence, negated: true }, error: 'This should NOT hold, and it does.' };
  }
  if (outcome.status === 'failed') {
    return { status: 'passed', evidence: { ...outcome.evidence, negated: true, as_expected: outcome.error ?? '' } };
  }
  return outcome;
}

/**
 * One reading of the page. `holds` null: the check cannot be read at all (the control it names is not there), which
 * fails BOTH ways, so `not disabled` never passes on a button that is missing.
 */
interface Reading {
  holds: boolean | null;
  evidence: Record<string, unknown>;
  /** Why the positive failed (holds false). */
  error?: string;
  /** Why the negated failed (holds true). */
  notError?: string;
  /** The outcome when it cannot be read. */
  unreadable?: WalkOutcome;
}

const named = (target: WalkTarget) => `${target[0]} "${target[1]}"`;

function readText(args: Record<string, unknown>): Reading {
  const words = String(args.words);
  if (!args.within) {
    const holds = pageText().includes(norm(words));
    return holds
      ? { holds, evidence: { found: words }, notError: `"${words}" is on the page, and it should not be.` }
      : { holds, evidence: { looked_for: words, page: location.pathname, headings: nearby('heading') }, error: `"${words}" is not on ${location.pathname}.` };
  }
  const within = String(args.within);
  const el = region(within);
  // Gone from THAT banner: the banner itself may stay, listing other people, or be gone altogether.
  if (el === null) {
    return { holds: false, evidence: { looked_for: words, within, page: location.pathname, banner: 'not shown at all' },
      error: `There is no banner, card or section with "${within}" on ${location.pathname}.` };
  }
  const shows = regionText(el);
  if (shows.includes(norm(words))) {
    return { holds: true, evidence: { found: words, within, it_shows: shows.slice(0, 400) },
      notError: `"${words}" is still in the "${within}" banner, card or section, and it should not be.` };
  }
  const elsewhere = namedSectionOf(words);
  return { holds: false, evidence: { looked_for: words, within, it_shows: shows.slice(0, 400), ...(elsewhere ? { found_in: elsewhere } : {}) },
    error: `"${words}" is not in the "${within}" banner, card or section.` + (elsewhere ? ` It is in "${elsewhere}".` : '') };
}

function readLink(args: Record<string, unknown>): Reading {
  // One entry of a list, by the address its own button goes to (2026-12-01: "checking against the specific URL of
  // the CTA ... if the client has more than 1 requests"). The address names THIS case, so nobody else's entry,
  // and none of the same client's other cases, can stand in for it.
  const href = String(args.href);
  const within = args.within ? String(args.within) : null;
  const scope: ParentNode | null = within ? region(within) : document;
  const links = scope
    ? Array.from(scope.querySelectorAll('a[href]'))
        .filter((a) => !a.closest('[data-walk-overlay]'))
        .map((a) => {
          const url = new URL((a as HTMLAnchorElement).href, location.href);
          return url.pathname + url.search;
        })
    : [];
  const where = within ? ` in the "${within}" banner, card or section` : ` on ${location.pathname}`;
  const inside = within ? { within, banner: scope ? 'shown' : 'not shown at all' } : {};
  if (links.some((h) => h.includes(href))) {
    return { holds: true, evidence: { links_to: href, ...inside }, notError: `Something${where} still links to ${href}, and it should not.` };
  }
  return { holds: false, evidence: { looked_for: href, ...inside, links_there: links.slice(0, 12) },
    error: within && !scope ? `There is no banner, card or section with "${within}" on ${location.pathname}.` : `Nothing${where} links to ${href}.` };
}

function readVisible(target: WalkTarget): Reading {
  if (findTarget(target[0], target[1])) {
    return { holds: true, evidence: { visible: named(target) }, notError: `The ${named(target)} is on ${location.pathname}, and it should not be.` };
  }
  // Gone, or never there (2026-12-02: a walk could say "the button is shown" but not "it is not").
  const miss = missing(target);
  return { holds: false, evidence: { ...miss.evidence, absent: named(target) }, error: miss.error };
}

function readSwitch(what: string, target: WalkTarget): Reading {
  // Owner 2026-12-04: "Decline for good" stays off until the reason is long enough.
  const el = findTarget(target[0], target[1]);
  if (!el) return { holds: null, evidence: {}, unreadable: missing(target) };
  const off = (el as HTMLButtonElement).disabled === true || el.getAttribute('aria-disabled') === 'true';
  const wantOff = what === 'disabled';
  const is = off ? 'off' : 'on';
  return {
    holds: off === wantOff,
    evidence: { target: named(target), is: `switched ${is}` },
    error: `The ${named(target)} is switched ${is}, and it should be switched ${wantOff ? 'off' : 'on'}.`,
    notError: `The ${named(target)} is switched ${is}, and it should be switched ${wantOff ? 'on' : 'off'}.`,
  };
}

function readField(target: WalkTarget, want: string): Reading {
  const el = findTarget(target[0], target[1]);
  if (!el) return { holds: null, evidence: {}, unreadable: missing(target) };
  const field = el instanceof HTMLLabelElement ? (el.control ?? el) : el;
  const value =
    field instanceof HTMLSelectElement
      ? field.selectedOptions[0]?.text ?? ''
      : field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
        ? field.value
        : (field as HTMLElement).innerText ?? '';
  return {
    holds: norm(value) === norm(want),
    evidence: { expected: want, found: value },
    error: `"${target[1]}" holds "${value}", not "${want}".`,
    notError: `"${target[1]}" holds "${value}", and it should not.`,
  };
}

function readState(what: string, args: Record<string, unknown>): Reading {
  switch (what) {
    case 'text':
      return readText(args);
    case 'link_to':
      return readLink(args);
    case 'visible':
      return readVisible(args.target as WalkTarget);
    case 'disabled':
    case 'enabled':
      return readSwitch(what, args.target as WalkTarget);
    default:
      return readField(args.target as WalkTarget, String(args.value));
  }
}

/** Why a negated event check failed, in the words of what happened. */
function happened(what: string, out: WalkOutcome): string | null {
  if (what === 'console_errors') {
    const errors = (out.evidence?.console_errors as string[] | undefined) ?? [];
    return `The console has ${errors.length} error(s): ${errors[0] ?? ''}`;
  }
  if (what === 'toast') return `A message saying "${String(out.evidence?.toast ?? '')}" appeared, and it should not have.`;
  if (what === 'request') return `The page sent ${String(out.evidence?.request ?? '')}, and it should not have.`;
  return null;
}

export async function expectTab(args: Record<string, unknown>, ctx: ExpectContext): Promise<WalkOutcome> {
  const what = String(args.what);
  const negated = Boolean(args.negated);
  if (STATE.includes(what)) {
    const r = readState(what, args);
    if (r.holds === null) return r.unreadable ?? { status: 'failed', evidence: r.evidence, error: 'This could not be read.' };
    const evidence = negated ? { ...r.evidence, negated: true } : r.evidence;
    return r.holds !== negated
      ? { status: 'passed', evidence }
      : { status: 'failed', evidence, error: (negated ? r.notError : r.error) ?? 'This check did not hold.' };
  }
  const out = await checkEvent({ ...args, negated: undefined }, ctx);
  if (!negated) return out;
  const flipped = negate(out);
  return flipped.status === 'failed' ? { ...flipped, error: happened(what, out) ?? flipped.error } : flipped;
}

async function checkEvent(args: Record<string, unknown>, ctx: ExpectContext): Promise<WalkOutcome> {
  const what = String(args.what);
  switch (what) {
    case 'toast': {
      const words = String(args.words);
      const hit = () => toasts(ctx.since).some((t) => norm(t.textContent).includes(norm(words)));
      if (await until(hit)) return { status: 'passed', evidence: { toast: words } };
      // A toast's title and description are separate nodes: join their words with a space ("Request sent. We'll email you").
      const words_of = (t: Element) => Array.from(t.querySelectorAll('*')).filter((n) => n.children.length === 0).map((n) => (n.textContent ?? '').trim()).filter(Boolean).join(' ') || (t.textContent ?? '').trim();
      const shown = [...new Set(toasts(ctx.since).map(words_of).filter(Boolean))];
      // The words may be on the page as an inline notice: then the WALK expected the wrong kind of thing, not the product.
      const inline = pageText().includes(norm(words));
      return {
        status: 'failed',
        evidence: { looked_for: words, toasts: shown, on_page_not_as_message: inline },
        error:
          `No message saying "${words}" appeared.` +
          (shown.length ? ` It said: ${shown.join(' / ')}.` : '') +
          (inline ? ` "${words}" is on the page, but not as a message (an inline notice): expect text instead.` : ''),
      };
    }
    case 'request': {
      const method = String(args.method);
      const path = String(args.path);
      const status = Number(args.status);
      const match = () => requestsSince(ctx.since).filter((r) => r.method === method && r.path.includes(path));
      const wanted = (r: { method: string; path: string }) => r.method === method && r.path.includes(path);
      await until(() => match().length > 0);
      // Still on its way: wait for the answer (up to a minute) rather than call a slow request a missing one.
      if (match().length === 0 && stillSending(wanted)) await until(() => match().length > 0 || !stillSending(wanted), 60_000);
      const hits = match();
      const last = hits[hits.length - 1];
      if (!last) {
        const sent = requestsSince(ctx.since).filter((r) => r.method !== 'GET').map((r) => `${r.method} ${r.path} -> ${r.status}`);
        return { status: 'failed', evidence: { looked_for: `${method} …${path}`, sent }, error: `The page sent no ${method} …${path}.` };
      }
      return last.status === status
        ? { status: 'passed', evidence: { request: `${last.method} ${last.path} -> ${last.status}` } }
        : { status: 'failed', evidence: { request: `${last.method} ${last.path} -> ${last.status}` }, error: `${last.method} ${last.path} answered ${last.status}, not ${status}.` };
    }
    case 'console_errors': {
      const errors = consoleErrors(ctx.walkId);
      return errors.length > 0
        ? { status: 'passed', evidence: { console_errors: errors.slice(0, 10) } }
        : { status: 'failed', evidence: {}, error: 'The console has no errors.' };
    }
    default:
      return { status: 'not_checked', evidence: { why: `The server checks "${what}".` } };
  }
}
