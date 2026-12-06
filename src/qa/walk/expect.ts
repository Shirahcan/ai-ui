/**
 * What the tab checks with its own eyes: words on the page, a field's value, something visible, a toast, a request the
 * page sent, no console errors. Each waits a little (pages settle after their data arrives) and fails saying what it
 * looked for and what it found instead.
 */
import { missing, sleep } from './actions';
import { MESSAGES, appearedAt, consoleErrors, messagesSince, requestsSince, stillSending } from './capture';
import { find as findTarget, nearby, norm, waitFind } from './targets';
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

/**
 * `expect not <check>` (qa-kit 0.39.0, owner 2026-12-06: "the negation should be standard regardless of what
 * follows"). A check with its own negative runs THAT, keeping its own wait and words: absent text waits a beat then
 * looks once, where inverting "text" would wait the whole 10 s for words that should never come. `not disabled` is a
 * control that is there and switched on, so it is `enabled`, and the other way round. Every negation is named
 * `not_<what>` (ai-ui 1.127.0: the old `no_*` names are gone with the walk forms that used them, qa-kit 0.41.0).
 */
const OWN_NEGATIVE: Record<string, string> = {
  text: 'not_text',
  link_to: 'not_link_to',
  visible: 'not_visible',
  console_errors: 'not_console_errors',
  disabled: 'enabled',
  enabled: 'disabled',
};

/** The check a step really runs: its own negative when negated and it has one, `not_<what>` (inverted) otherwise. */
export function effectiveWhat(args: Record<string, unknown>): string {
  const what = String(args.what);
  if (!args.negated) return what;
  return OWN_NEGATIVE[what] ?? `not_${what}`;
}

/** The ONE place a tab check is inverted. A check that could not run (not checked, skipped) stays as it was. */
export function negate(outcome: WalkOutcome): WalkOutcome {
  if (outcome.status === 'passed') {
    return { status: 'failed', evidence: { ...outcome.evidence, negated: true }, error: 'This should NOT hold, and it does.' };
  }
  if (outcome.status === 'failed') {
    return { status: 'passed', evidence: { ...outcome.evidence, negated: true, as_expected: outcome.error ?? '' } };
  }
  return outcome;
}

export async function expectTab(args: Record<string, unknown>, ctx: ExpectContext): Promise<WalkOutcome> {
  if (!args.negated) return checkTab(args, ctx);
  const own = OWN_NEGATIVE[String(args.what)];
  const positive = { ...args, negated: undefined };
  return own ? checkTab({ ...positive, what: own }, ctx) : negate(await checkTab(positive, ctx));
}

async function checkTab(args: Record<string, unknown>, ctx: ExpectContext): Promise<WalkOutcome> {
  const what = String(args.what);
  switch (what) {
    case 'text': {
      const words = String(args.words);
      if (args.within) {
        const within = String(args.within);
        const inside = () => {
          const el = region(within);
          return el !== null && regionText(el).includes(norm(words));
        };
        if (await until(inside)) return { status: 'passed', evidence: { found: words, within } };
        const el = region(within);
        return el === null
          ? { status: 'failed', evidence: { looked_for: words, within, page: location.pathname }, error: `There is no banner, card or section with "${within}" on ${location.pathname}.` }
          : { status: 'failed', evidence: { looked_for: words, within, it_shows: regionText(el).slice(0, 400), ...(namedSectionOf(words) ? { found_in: namedSectionOf(words) } : {}) },
              error: `"${words}" is not in the "${within}" banner, card or section.` + (namedSectionOf(words) ? ` It is in "${namedSectionOf(words)}".` : '') };
      }
      return (await until(() => pageText().includes(norm(words))))
        ? { status: 'passed', evidence: { found: words } }
        : { status: 'failed', evidence: { looked_for: words, page: location.pathname, headings: nearby('heading') }, error: `"${words}" is not on ${location.pathname}.` };
    }
    case 'not_text': {
      const words = String(args.words);
      await sleep(1000);
      if (args.within) {
        // Gone from THAT banner: the banner itself may stay, listing other people, or be gone altogether.
        const within = String(args.within);
        const el = region(within);
        if (el === null) return { status: 'passed', evidence: { absent: words, within, banner: 'not shown at all' } };
        return regionText(el).includes(norm(words))
          ? { status: 'failed', evidence: { found: words, within, it_shows: regionText(el).slice(0, 400) }, error: `"${words}" is still in the "${within}" banner, card or section, and it should not be.` }
          : { status: 'passed', evidence: { absent: words, within } };
      }
      return pageText().includes(norm(words))
        ? { status: 'failed', evidence: { found: words }, error: `"${words}" is on the page, and it should not be.` }
        : { status: 'passed', evidence: { absent: words } };
    }
    case 'link_to':
    case 'not_link_to': {
      // One entry of a list, by the address its own button goes to (2026-12-01: "checking against the specific URL of
      // the CTA ... if the client has more than 1 requests"). The address names THIS case, so nobody else's entry,
      // and none of the same client's other cases, can stand in for it.
      const href = String(args.href);
      const within = args.within ? String(args.within) : null;
      const links = () => {
        const scope: ParentNode | null = within ? region(within) : document;
        if (!scope) return [] as string[];
        return Array.from(scope.querySelectorAll('a[href]'))
          .filter((a) => !a.closest('[data-walk-overlay]'))
          .map((a) => new URL((a as HTMLAnchorElement).href, location.href).pathname + new URL((a as HTMLAnchorElement).href, location.href).search);
      };
      const has = () => links().some((h) => h.includes(href));
      const where = within ? ` in the "${within}" banner, card or section` : ` on ${location.pathname}`;
      if (what === 'link_to') {
        if (await until(has)) return { status: 'passed', evidence: { links_to: href, ...(within ? { within } : {}) } };
        return { status: 'failed', evidence: { looked_for: href, ...(within ? { within } : {}), links_there: links().slice(0, 12) },
          error: within && !region(within) ? `There is no banner, card or section with "${within}" on ${location.pathname}.` : `Nothing${where} links to ${href}.` };
      }
      await sleep(1000);
      return has()
        ? { status: 'failed', evidence: { found: href, ...(within ? { within } : {}) }, error: `Something${where} still links to ${href}, and it should not.` }
        : { status: 'passed', evidence: { absent: href, ...(within ? { within, banner: region(within) ? 'shown' : 'not shown at all' } : {}) } };
    }
    case 'visible': {
      const target = args.target as WalkTarget;
      return (await waitFind(target[0], target[1], WAIT)) ? { status: 'passed', evidence: { visible: `${target[0]} "${target[1]}"` } } : missing(target);
    }
    case 'disabled':
    case 'enabled': {
      // Owner 2026-12-04: "Decline for good" stays off until the reason is long enough. Waits for the state, not only
      // the control, because a button usually turns on a beat after the field that enables it changes.
      const target = args.target as WalkTarget;
      const want = what === 'disabled';
      const isOff = (el: Element) => (el as HTMLButtonElement).disabled === true || el.getAttribute('aria-disabled') === 'true';
      const el = await waitFind(target[0], target[1], WAIT);
      if (!el) return missing(target);
      if (await until(() => {
        const now = findTarget(target[0], target[1]);
        return now !== null && isOff(now) === want;
      })) {
        return { status: 'passed', evidence: { [want ? 'switched_off' : 'switched_on']: `${target[0]} "${target[1]}"` } };
      }
      return {
        status: 'failed',
        evidence: { target: `${target[0]} "${target[1]}"`, is: want ? 'switched on' : 'switched off' },
        error: `The ${target[0]} "${target[1]}" is switched ${want ? 'on' : 'off'}, and it should be switched ${want ? 'off' : 'on'}.`,
      };
    }
    case 'not_visible': {
      // Gone, or never there (2026-12-02: a walk could say "the button is shown" but not "it is not"). A beat first, so a
      // page still settling cannot pass by not having drawn it yet.
      const target = args.target as WalkTarget;
      await sleep(1000);
      return findTarget(target[0], target[1])
        ? { status: 'failed', evidence: { found: `${target[0]} "${target[1]}"` }, error: `The ${target[0]} "${target[1]}" is on ${location.pathname}, and it should not be.` }
        : { status: 'passed', evidence: { absent: `${target[0]} "${target[1]}"` } };
    }
    case 'field': {
      const target = args.target as WalkTarget;
      const want = String(args.value);
      const el = await waitFind(target[0], target[1], WAIT);
      if (!el) return missing(target);
      const field = el instanceof HTMLLabelElement ? (el.control ?? el) : el;
      const value =
        field instanceof HTMLSelectElement
          ? field.selectedOptions[0]?.text ?? ''
          : field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
            ? field.value
            : (field as HTMLElement).innerText ?? '';
      return norm(value) === norm(want)
        ? { status: 'passed', evidence: { value } }
        : { status: 'failed', evidence: { expected: want, found: value }, error: `"${target[1]}" holds "${value}", not "${want}".` };
    }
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
    case 'not_console_errors': {
      const errors = consoleErrors(ctx.walkId);
      return errors.length === 0
        ? { status: 'passed', evidence: {} }
        : { status: 'failed', evidence: { console_errors: errors.slice(0, 10) }, error: `The console has ${errors.length} error(s): ${errors[0]}` };
    }
    // The positive of not_console_errors (qa-kit 0.39.0), so `not console_errors` reads like every other negation.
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

