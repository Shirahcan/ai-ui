/**
 * What the tab checks with its own eyes: words on the page, a field's value, something visible, a toast, a request the
 * page sent, no console errors. Each fails saying what it looked for and what it found instead.
 *
 * Two kinds (plan walk-sync-journal 04a, owner 2026-12-06: "are there no better synchronisation options instead of
 * patching"):
 *  - STATE checks (text, link_to, visible, disabled, enabled, field) ask what the page shows NOW. They never wait: the
 *    runtime settles the page after every action and on every new page, so each is read ONCE, and `not` simply flips
 *    the answer. A "wait up to 10 s" passed `expect text` the moment stale words were still there.
 *  - EVENT checks (toast, request, console_errors) ask whether something HAPPENED since the last action. They read the
 *    walk journal (04b), never the live page: a toast that came and went before the walk looked is still there, with
 *    every text it showed and how long it showed.
 */
import { missing } from './actions';
import { pageHealthy, quick, readA11y, readCount, readFirstPerson, readFocus, readMoney, readOrder, readReachable, readSays, stable } from './checks';
import { consoleErrors } from './capture';
import { duration, since as journalSince, update as journalUpdate, type JournalEntry } from './journal';
import { loadingSeen, settle, stillArriving } from './settle';
import { find as findTarget, nearby, norm } from './targets';
import { walkExpressions, WalkExpressionError, workOut } from './types';
import type { WalkOutcome, WalkTarget } from './types';

/** The page's words, never the walk's own overlay (it shows the step being checked, words and all). */
/**
 * What the page's forms show that would stop them sending: a field marked invalid, an alert, or the red text a form
 * puts under a field it refused, plus the text fields left empty. Read when a request the walk expected never went.
 */
export function formTrouble(): { form_says?: string[]; invalid_fields?: string[]; empty_fields?: string[] } {
  const says = new Set<string>();
  const invalid: string[] = [];
  const empty: string[] = [];
  const nameOfField = (el: Element): string =>
    el.getAttribute('aria-label') ?? (el.id ? Array.from(document.querySelectorAll('label')).find((l) => l.htmlFor === el.id)?.textContent?.trim() : null) ?? el.getAttribute('name') ?? el.tagName.toLowerCase();
  for (const form of Array.from(document.querySelectorAll('form'))) {
    form.querySelectorAll('[role="alert"], [class*="text-red-"], [class*="text-destructive"]').forEach((el) => {
      const t = (el.textContent ?? '').trim();
      if (t && t.length <= 200) says.add(t);
    });
    form.querySelectorAll('[aria-invalid="true"]').forEach((el) => invalid.push(nameOfField(el)));
    form.querySelectorAll('input:not([type]), input[type="text"], input[type="email"], input[type="password"], input[type="tel"], textarea').forEach((el) => {
      if ((el as HTMLInputElement).value === '' && !(el as HTMLInputElement).disabled) empty.push(nameOfField(el));
    });
  }
  return {
    ...(says.size ? { form_says: [...says].slice(0, 8) } : {}),
    ...(invalid.length ? { invalid_fields: invalid.slice(0, 8) } : {}),
    ...(empty.length ? { empty_fields: empty.slice(0, 8) } : {}),
  };
}

function pageText(): string {
  const parts = Array.from(document.body?.children ?? [])
    .filter((el) => !el.hasAttribute('data-walk-overlay'))
    .map((el) => (el as HTMLElement).innerText ?? el.textContent ?? '');
  return norm([...parts, ...framedText()].join(' '));
}

/**
 * The words of the documents framed on the page that a tester reads as part of it: an email drawn with `srcDoc` in
 * Portify's Test inbox, a preview. Same origin only (a cross-origin frame cannot be read and is skipped).
 *
 * ⚠ Until 2026-12-10 `expect text` never looked inside a frame, so a walk checking an email's own words passed only
 * when the same words happened to sit on the page behind the inbox (Portify flow H1), and failed when they did not
 * (flow H2: "You can reply to this email").
 */
function framedText(): string[] {
  return Array.from(document.querySelectorAll('iframe'))
    .filter((frame) => !frame.closest('[data-walk-overlay]'))
    .map((frame) => {
      try {
        const body = frame.contentDocument?.body;
        return body ? ((body as HTMLElement).innerText ?? body.textContent ?? '') : '';
      } catch {
        return '';
      }
    });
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

export interface ExpectContext {
  walkId: string;
  /** When the step before this one started (requests after it count). */
  since: number;
  /** What the walk saved, for `expect value {= expr }` (qa-kit 0.47.0). */
  saved?: Record<string, string>;
}

/**
 * `expect [not] value {= expr }`: the expression, over what the walk saved, is true. The evidence names the expression
 * and what it came to, so a failure reads as arithmetic, not as a missing element.
 */
function checkValue(args: Record<string, unknown>, ctx: ExpectContext): WalkOutcome {
  const expression = String(args.expression ?? '');
  const negated = Boolean(args.negated);
  try {
    const [whole, inner] = walkExpressions(expression)[0] ?? [expression, expression];
    const r = workOut(whole, inner, ctx.saved ?? {}, (args.exprs as Record<string, unknown> | undefined) ?? {});
    const evidence = { expression: whole, came_to: r.text, ...(negated ? { negated: true } : {}) };
    return r.truthy !== negated
      ? { status: 'passed', evidence }
      : { status: 'failed', evidence, error: negated ? `${whole} is true, and it should not be.` : `${whole} is not true: it came to ${r.text}.` };
  } catch (e) {
    if (e instanceof WalkExpressionError) return { status: 'failed', evidence: { expression }, error: e.message };
    throw e;
  }
}

/** Checks that read what the page shows now, once. */
const STATE = ['text', 'link_to', 'visible', 'disabled', 'enabled', 'field', 'money', 'reachable', 'focus', 'count', 'order', 'first_person', 'a11y'];

/** Where a v0.51.0 check reads: `in "<words>"`, `in <role> "<name>"`, or the whole page. Null: that section is not there. */
function scopeOf(args: Record<string, unknown>): ParentNode | null {
  if (typeof args.within === 'string') return region(args.within);
  const t = args.within_target as WalkTarget | undefined;
  if (Array.isArray(t)) return findTarget(t[0], t[1]);
  return document;
}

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
  const target = args.within_target as WalkTarget | undefined;
  // `in <role> "<name>"` scopes the check too (2026-12-12: it read the whole page, so `expect not text "Government
  // fees" in region "Your fee on this payment"` failed on the words in the payer's region beside it).
  if (!args.within && !Array.isArray(target)) {
    const holds = pageText().includes(norm(words));
    return holds
      ? { holds, evidence: { found: words }, notError: `"${words}" is on the page, and it should not be.` }
      : { holds, evidence: { looked_for: words, page: location.pathname, headings: nearby('heading') }, error: `"${words}" is not on ${location.pathname}.` };
  }
  const within = Array.isArray(target) ? named(target) : String(args.within);
  const el = (Array.isArray(target) ? findTarget(target[0], target[1]) : region(within)) as HTMLElement | null;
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

/** The section a check was limited to, in words, or null for the whole page. */
function sectionName(args: Record<string, unknown>): string | null {
  if (typeof args.within === 'string') return `"${args.within}"`;
  return Array.isArray(args.within_target) ? named(args.within_target as WalkTarget) : null;
}

/** The thing a check names, looked for only in the section it names. */
function targetIn(args: Record<string, unknown>): Element | null {
  const target = args.target as WalkTarget;
  const scope = scopeOf(args);
  return scope ? findTarget(target[0], target[1], scope) : null;
}

/** Why it was not found: not on the page at all, or on the page but outside the section named. */
function missingIn(args: Record<string, unknown>): WalkOutcome {
  const target = args.target as WalkTarget;
  const section = sectionName(args);
  if (section === null) return missing(target);
  const elsewhere = findTarget(target[0], target[1]) !== null;
  const shown = scopeOf(args) !== null;
  return {
    status: 'failed',
    evidence: { looked_for: named(target), within: section, page: location.pathname, section: shown ? 'shown' : 'not shown at all', elsewhere_on_the_page: elsewhere },
    error: (shown ? `No ${named(target)} in ${section} on ${location.pathname}.` : `There is no ${section} on ${location.pathname}.`)
      + (elsewhere ? ` There is one elsewhere on the page.` : ''),
  };
}

// `in ...` limits these three as it limits `text` (2026-12-27: `expect not visible link "Messages" in region "Case
// sections"` failed on the side menu's own Messages, and the positive form passed on it with the tab missing).
function readVisible(args: Record<string, unknown>): Reading {
  const target = args.target as WalkTarget;
  const section = sectionName(args);
  if (targetIn(args)) {
    return { holds: true, evidence: { visible: named(target), ...(section ? { within: section } : {}) },
      notError: `The ${named(target)} is ${section ? `in ${section} ` : ''}on ${location.pathname}, and it should not be.` };
  }
  // Gone, or never there (2026-12-02: a walk could say "the button is shown" but not "it is not").
  const miss = missingIn(args);
  return { holds: false, evidence: { ...miss.evidence, absent: named(target) }, error: miss.error };
}

function readSwitch(what: string, args: Record<string, unknown>): Reading {
  // Owner 2026-12-04: "Decline for good" stays off until the reason is long enough.
  const target = args.target as WalkTarget;
  const el = targetIn(args);
  if (!el) return { holds: null, evidence: {}, unreadable: missingIn(args) };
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

function readField(args: Record<string, unknown>): Reading {
  const target = args.target as WalkTarget;
  const want = String(args.value);
  const el = targetIn(args);
  if (!el) return { holds: null, evidence: {}, unreadable: missingIn(args) };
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
      return readVisible(args);
    case 'disabled':
    case 'enabled':
      return readSwitch(what, args);
    case 'money':
      return readMoney(String(args.label), String(args.value), scopeOf(args));
    case 'reachable':
      return readReachable(args.target as WalkTarget, scopeOf(args));
    case 'focus':
      return readFocus(args.target as WalkTarget);
    case 'count': {
      const want = Number(args.count);
      if (!Number.isInteger(want)) {
        return { holds: null, evidence: {}, unreadable: { status: 'failed', evidence: { count: String(args.count) }, error: `"${String(args.count)}" is not a number to count to.` } };
      }
      return readCount(String(args.role), typeof args.name === 'string' ? args.name : null, want, scopeOf(args));
    }
    case 'order':
      return readOrder(String(args.first), String(args.second), scopeOf(args));
    case 'first_person': {
      if (!args.within && !args.within_target) return readFirstPerson(null);
      const scope = scopeOf(args);
      return scope ? readFirstPerson(scope) : { holds: null, evidence: {}, unreadable: { status: 'failed', evidence: {}, error: 'The section to read is not on the page.' } };
    }
    case 'a11y':
      return readA11y(scopeOf(args));
    default:
      return readField(args);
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
  if (what === 'page_healthy') return `The page is healthy (${location.pathname}), and it should not be.`;
  if (what === 'quick') return `Every request answered in time (${String(out.evidence?.slowest ?? 'none sent')}), and it should not have.`;
  if (what === 'stable') return `The page held steady (shift ${String(out.evidence?.layout_shift ?? 0)}), and it should not have.`;
  if (what === 'loading') return `The page showed it was loading (${String(out.evidence?.loading_shown ?? '')}), and it should not have.`;
  return null;
}

/** Checks that measure the moment itself (how fast, how steady, what loaded): never read a second time. */
const MEASURES = ['quick', 'stable', 'loading', 'console_errors'];
/** How long a check that did not hold waits for a page that is still arriving, before it is read again. */
const ARRIVING_BOUND_MS = 15_000;

/**
 * Reads the check once. When it does not hold AND the page is visibly still arriving, the page settles and the check is
 * read once more: the answer then is the page's, not its loading screen's. A settled page is never waited for, so a
 * check that fails still fails at once.
 */
export async function expectTab(args: Record<string, unknown>, ctx: ExpectContext): Promise<WalkOutcome> {
  const what = String(args.what);
  // Text for the judge is always read from a page that has arrived: a loading page's words would be judged as the answer.
  if (what === 'says' && !args.from && stillArriving()) await settle(null, { bound: ARRIVING_BOUND_MS });
  const first = await readOnce(args, ctx);
  if (first.status !== 'failed' || what === 'says' || MEASURES.includes(what) || !stillArriving()) return first;
  const waited = await settle(null, { bound: ARRIVING_BOUND_MS });
  const again = await readOnce(args, ctx);
  return { ...again, evidence: { ...again.evidence, page_arrived_ms: waited.waited_ms } };
}

async function readOnce(args: Record<string, unknown>, ctx: ExpectContext): Promise<WalkOutcome> {
  const what = String(args.what);
  const negated = Boolean(args.negated);
  if (what === 'value') return checkValue(args, ctx);
  // Read here, judged on the server, which applies `not` itself (a meaning check is never an inverted pass).
  if (what === 'says') return readSays(args, args.within || args.within_target ? scopeOf(args) : null);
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

/** A flash as a tester reads it: every text in order ("Saving... -> Saved"). */
const shownAs = (f: JournalEntry) => (f.text ?? []).join(' -> ');

/** A request as a tester reads it, answered or not. */
const sentAs = (r: JournalEntry) =>
  `${String(r.data?.method ?? '')} ${String(r.data?.path ?? '')} -> ${r.ended === undefined ? 'no answer yet' : String(r.data?.status ?? '')}`;

function checkEvent(args: Record<string, unknown>, ctx: ExpectContext): WalkOutcome {
  const what = String(args.what);
  switch (what) {
    case 'toast': {
      const words = String(args.words);
      const flashes = journalSince(ctx.since, 'flash');
      // Any text the message showed counts, so "Saving..." that became "Saved" is found by either.
      const hit = flashes.find((f) => (f.text ?? []).some((t) => norm(t).includes(norm(words))));
      if (hit) {
        // A message the walk checked on purpose (a refusal it means to show) is not a fault for `expect page_healthy`.
        journalUpdate(hit.id, { data: { expected: true } });
        return { status: 'passed', evidence: { toast: words, showed: hit.text ?? [], shown_ms: duration(hit), ...(hit.tone ? { tone: hit.tone } : {}) } };
      }
      const shown = [...new Set(flashes.map(shownAs).filter(Boolean))];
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
      // Sent since the last action began: the click's own request, never an earlier one with the same address.
      const sent = journalSince(ctx.since, 'request');
      const loose = sent.filter((r) => r.data?.method === method && String(r.data?.path ?? '').includes(path));
      // A request whose path ENDS with the one named is the one meant: `POST /admin/users/onboard-client` is the create,
      // never the `/onboard-client/preview` the same dialog sends as it draws the email (2026-12-18, a walk read the
      // preview's 200 as the create's answer). Only when none ends with it does the old contains-match apply, which
      // walks use on purpose for a partial address (`/reactions/`, `/intake/`).
      const ends = loose.filter((r) => (String(r.data?.path ?? '').split(/[?#]/)[0] ?? '').endsWith(path));
      const hits = ends.length ? ends : loose;
      // times=N (qa-kit 0.51.0): exactly how many went, so a double press that sent two is caught.
      if (typeof args.times === 'number' && hits.length !== args.times) {
        return { status: 'failed', evidence: { looked_for: `${method} …${path}`, sent_times: hits.length, expected_times: args.times, sent: hits.map(sentAs) },
          error: `The page sent ${method} …${path} ${hits.length} time(s), not ${args.times}.` };
      }
      if (args.times === 0) return { status: 'passed', evidence: { looked_for: `${method} …${path}`, sent_times: 0 } };
      const last = hits[hits.length - 1];
      if (!last) {
        // Why a form sent nothing is usually on it (2026-12-18: the sign-up walk failed "sent no POST" one run in two,
        // and nothing on record said the form had refused a field). What the forms show now goes with the failure.
        const trouble = formTrouble();
        return { status: 'failed', evidence: { looked_for: `${method} …${path}`, sent: sent.filter((r) => r.data?.method !== 'GET').map(sentAs), ...trouble },
          error: `The page sent no ${method} …${path}.` + (trouble.form_says?.length ? ` The form says: ${trouble.form_says.join(' / ')}.` : '') };
      }
      // Still open: expectTab waits for the page to settle and reads this again; one open after that was never answered.
      if (last.ended === undefined) {
        return { status: 'failed', evidence: { request: sentAs(last), waited_ms: duration(last) }, error: `${method} ${String(last.data?.path ?? '')} was sent and never answered.` };
      }
      const got = Number(last.data?.status);
      // A refusal the walk checked on purpose (`-> 404` for a dead link) is not a fault for `expect page_healthy`.
      if (got === status && status >= 400 && status < 500) {
        for (const r of hits) if (Number(r.data?.status) === status) journalUpdate(r.id, { data: { expected: true } });
      }
      return got === status
        ? { status: 'passed', evidence: { request: sentAs(last), took_ms: duration(last) } }
        : { status: 'failed', evidence: { request: sentAs(last) }, error: `${method} ${String(last.data?.path ?? '')} answered ${got}, not ${status}.` };
    }
    case 'console_errors': {
      const errors = consoleErrors(ctx.walkId);
      // The steps they came in (from the journal), so a judge can tell which step caused each.
      const steps = [...new Set(journalSince(0, 'console').map((e) => e.step).filter((s): s is number => s !== null))];
      return errors.length > 0
        ? { status: 'passed', evidence: { console_errors: errors.slice(0, 10), ...(steps.length ? { in_steps: steps } : {}) } }
        : { status: 'failed', evidence: {}, error: 'The console has no errors.' };
    }
    // qa-kit 0.51.0: the page's health, speed and steadiness, read from the journal.
    case 'page_healthy':
      return pageHealthy(ctx.walkId, ctx.since);
    case 'quick':
      return quick(Number(args.seconds), ctx.since);
    case 'stable':
      return stable(ctx.since);
    // qa-kit 0.58.0: the page SHOWED it was loading while the step that opened it waited for its data.
    case 'loading': {
      const seen = loadingSeen();
      return seen !== null
        ? { status: 'passed', evidence: { loading_shown: seen } }
        : { status: 'failed', evidence: { page: location.pathname },
            error: `${location.pathname} showed nothing loading while it waited for its data: no placeholder, busy region (aria-busy) or loading bar. Slow the connection first (network slow 5s) so it has a moment to show one.` };
    }
    default:
      return { status: 'not_checked', evidence: { why: `The server checks "${what}".` } };
  }
}
