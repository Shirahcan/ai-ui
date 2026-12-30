/**
 * The tab's checks added in qa-kit 0.51.0 (plan bwl-expansion-2026-12-08): money on the page, whether a person can
 * reach a control, where the keyboard is, how many and in what order, the assistant's voice, basic accessibility, and
 * the page's health, speed and stability. Each returns a {@link Reading} (STATE: read once, now) or an outcome built
 * from the journal (EVENT: what happened since a moment); expect.ts applies the one negation.
 */
import { consoleErrors } from './capture';
import { duration, since as journalSince, type JournalEntry } from './journal';
import { candidates, drawnParts, find, nameOf, norm, visible } from './targets';
import type { WalkOutcome, WalkTarget } from './types';

export interface Reading {
  holds: boolean | null;
  evidence: Record<string, unknown>;
  error?: string;
  notError?: string;
  unreadable?: WalkOutcome;
}

const named = (target: WalkTarget) => `${target[0]} "${target[1]}"`;

/** A money figure in words as a person writes it: "CA$1,234.50", "$625", "625.00 CAD", "-$25.00", "($25.00)". */
export interface Money {
  value: number;
  currency: string | null;
  text: string;
}

const MONEY = /(\(?)\s*(-|−)?\s*([A-Z]{1,3})?\s*([$€£])?\s*(-|−)?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?\s*([A-Z]{3})?(\)?)/;

export function parseMoney(text: string): Money | null {
  const m = MONEY.exec(text);
  if (!m || (!m[4] && !m[3] && !m[8] && !m[7])) {
    // A bare number counts only as the whole text (a cell holding just "625.00").
    const bare = /^\s*(-|−)?\s*(\d{1,3}(?:,\d{3})+|\d+)(\.\d{1,2})?\s*$/.exec(text);
    if (!bare) return null;
    const v = Number(`${bare[2]!.replace(/,/g, '')}${bare[3] ?? ''}`);
    return { value: bare[1] ? -v : v, currency: null, text: text.trim() };
  }
  const v = Number(`${m[6]!.replace(/,/g, '')}${m[7] ?? ''}`);
  const negative = Boolean(m[2] || m[5] || (m[1] && m[9]));
  const prefix = m[3] && m[3] !== 'C' ? m[3] : m[3] === 'C' ? 'CA' : null;
  const symbolCurrency = m[4] === '€' ? 'EUR' : m[4] === '£' ? 'GBP' : null;
  const currency = m[8] ?? (prefix === 'CA' ? 'CAD' : prefix === 'US' ? 'USD' : prefix && prefix.length === 3 ? prefix : symbolCurrency);
  return { value: negative ? -v : v, currency, text: m[0].trim() };
}

const ownText = (el: Element) => norm((el as HTMLElement).innerText ?? el.textContent ?? '');

/**
 * The amount shown BESIDE a label, read the way a person reads a summary: the label's own element first (when the
 * figure is in it, "Total due: $625"), then its row or definition pair, then the element right after it, then its
 * container. Never the walk's own chrome.
 */
export function amountNear(label: string, root: ParentNode = document): { money: Money; at: Element } | { money: null; why: string } {
  const want = norm(label);
  const leaves = candidates('text', root).filter((el) => visible(el) && ownText(el).includes(want) && !el.closest('[data-porter-chrome]'));
  // The tightest holder of the label words: exact first.
  const holder = leaves.find((el) => ownText(el) === want) ?? leaves[0];
  if (!holder) return { money: null, why: `There is no "${label}" on ${location.pathname}.` };
  const tries: Element[] = [];
  const after = (el: Element | null) => {
    for (let n = el?.nextElementSibling ?? null; n; n = n.nextElementSibling) tries.push(n);
  };
  // The label's own text, minus the label words ("Total due: CA$625.00"), case kept so the currency reads.
  const raw = ((holder as HTMLElement).innerText ?? holder.textContent ?? '').replace(/\s+/g, ' ');
  const own = raw.replace(new RegExp(label.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'), 'i'), '');
  const inOwn = parseMoney(own);
  if (inOwn) return { money: inOwn, at: holder };
  after(holder);
  for (let up = holder.parentElement, depth = 0; up && depth < 4; up = up.parentElement, depth++) {
    after(up);
    if (up.matches('tr,[role=row],dl,li')) break;
  }
  const row = holder.closest('tr,[role=row],li');
  if (row) tries.push(row);
  for (const el of tries) {
    if (el.closest('[data-walk-overlay]')) continue;
    const money = parseMoney((el as HTMLElement).innerText ?? el.textContent ?? '');
    if (money) return { money, at: el };
  }
  return { money: null, why: `"${label}" is on the page, but no amount is shown beside it.` };
}

/** `expect money "<label>" = "<amount>"`: to the cent; the currency too when the walk names one. */
export function readMoney(label: string, want: string, root: ParentNode | null): Reading {
  if (!root) return { holds: null, evidence: {}, unreadable: { status: 'failed', evidence: { label }, error: 'The section it is in is not on the page.' } };
  const expected = parseMoney(want);
  if (!expected) return { holds: null, evidence: {}, unreadable: { status: 'failed', evidence: { amount: want }, error: `"${want}" is not an amount.` } };
  const found = amountNear(label, root);
  if (found.money === null) return { holds: null, evidence: { label }, unreadable: { status: 'failed', evidence: { label }, error: found.why } };
  const sameCents = Math.round(found.money.value * 100) === Math.round(expected.value * 100);
  const sameCurrency = !expected.currency || !found.money.currency || expected.currency === found.money.currency;
  return {
    holds: sameCents && sameCurrency,
    evidence: { label, shows: found.money.text, expected: want },
    error: `"${label}" shows ${found.money.text}, not ${want}.`,
    notError: `"${label}" shows ${found.money.text}, and it should not.`,
  };
}

/** Elements between `el` and the page that scroll their content. */
function scrollers(el: Element): HTMLElement[] {
  const out: HTMLElement[] = [];
  for (let p = el.parentElement; p; p = p.parentElement) {
    const s = window.getComputedStyle(p);
    if (/(auto|scroll)/.test(`${s.overflowY}${s.overflowX}`) && (p.scrollHeight > p.clientHeight || p.scrollWidth > p.clientWidth)) out.push(p);
  }
  return out;
}

/**
 * `expect reachable`: scrolled into view through every scrolling parent, the target sits inside the window, inside
 * every clipping parent, and is the topmost thing at its centre (nothing covers it). A modal whose footer is cut off by
 * a `max-h` with no scroller fails here while `expect visible` passes.
 */
export function readReachable(target: WalkTarget, root: ParentNode | null): Reading {
  const el = root ? find(target[0], target[1], root) : null;
  if (!el) return { holds: false, evidence: { absent: named(target) }, error: `The ${named(target)} is not on ${location.pathname}.`, notError: '' };
  (el as HTMLElement).scrollIntoView?.({ block: 'center', inline: 'center' });
  const r = el.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const why: string[] = [];
  if (r.width === 0 || r.height === 0) why.push('it has no size');
  if (cx < 0 || cy < 0 || cx > vw || cy > vh) why.push(`its centre (${Math.round(cx)}, ${Math.round(cy)}) is outside the ${vw}x${vh} window`);
  // Every parent that clips, up to (not including) body: an open dialog locks the body with overflow:hidden, and the
  // window check above already covers the page itself.
  for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement && why.length === 0; p = p.parentElement) {
    const s = window.getComputedStyle(p);
    if (!/(hidden|clip|auto|scroll)/.test(`${s.overflow} ${s.overflowY} ${s.overflowX}`)) continue;
    const b = p.getBoundingClientRect();
    if (cy < b.top || cy > b.bottom || cx < b.left || cx > b.right) {
      why.push(`it is cut off by ${p.tagName.toLowerCase()}${p.getAttribute('role') ? `[role=${p.getAttribute('role')}]` : ''} (overflow ${s.overflowY}), with no way to scroll to it`);
    }
  }
  let top = why.length === 0 && typeof document.elementFromPoint === 'function' ? document.elementFromPoint(cx, cy) : null;
  // The walk's own banner lies over the foot of a phone's window, where a dialog keeps its button; a person never has it.
  if (top?.closest(WALK_OWN)) top = document.elementsFromPoint?.(cx, cy).find((e) => !e.closest(WALK_OWN)) ?? null;
  if (top && top !== el && !el.contains(top) && !top.contains(el)) {
    why.push(`${top.tagName.toLowerCase()} "${nameOf(top).trim().slice(0, 40)}" covers it`);
  }
  return why.length === 0
    ? { holds: true, evidence: { reachable: named(target), scrolled_through: scrollers(el).length }, notError: `The ${named(target)} can be reached and pressed, and it should not.` }
    : { holds: false, evidence: { target: named(target), window: `${vw}x${vh}`, why }, error: `The ${named(target)} cannot be reached: ${why.join('; ')}.` };
}

/** `expect focus`: the keyboard is on the target (or inside it). */
export function readFocus(target: WalkTarget): Reading {
  const el = find(target[0], target[1]);
  if (!el) return { holds: null, evidence: {}, unreadable: { status: 'failed', evidence: { absent: named(target) }, error: `The ${named(target)} is not on ${location.pathname}.` } };
  const active = document.activeElement;
  const on = active !== null && (active === el || el.contains(active) || (el instanceof HTMLLabelElement && el.control === active));
  const at = active && active !== document.body ? `${active.tagName.toLowerCase()} "${nameOf(active).trim().slice(0, 40)}"` : 'nothing';
  return {
    holds: on,
    evidence: { target: named(target), focus_is_on: at },
    error: `The keyboard is on ${at}, not on the ${named(target)}.`,
    notError: `The keyboard is on the ${named(target)}, and it should not be.`,
  };
}

/** `expect count <role> ["<words>"] = N`. */
export function readCount(role: string, name: string | null, want: number, root: ParentNode | null): Reading {
  if (!root) return { holds: null, evidence: {}, unreadable: { status: 'failed', evidence: {}, error: 'The section to count in is not on the page.' } };
  const all = candidates(role, root).filter(visible).filter((el) => name === null || norm(nameOf(el)).includes(norm(name)));
  const what = `${role}${name ? ` "${name}"` : ''}`;
  return {
    holds: all.length === want,
    evidence: { counted: what, found: all.length, expected: want, first: all.slice(0, 5).map((el) => nameOf(el).trim().slice(0, 60)) },
    error: `There are ${all.length} ${what}, not ${want}.`,
    notError: `There are exactly ${want} ${what}, and there should not be.`,
  };
}

/** `expect order "<first>" before "<second>"`, reading the scope's words top to bottom. */
export function readOrder(first: string, second: string, root: ParentNode | null): Reading {
  const text = root ? norm(root instanceof Document ? root.body?.innerText ?? root.body?.textContent : (root as HTMLElement).innerText ?? (root as Element).textContent) : '';
  const a = text.indexOf(norm(first));
  const b = text.indexOf(norm(second));
  if (a < 0 || b < 0) {
    const gone = a < 0 ? first : second;
    return { holds: null, evidence: {}, unreadable: { status: 'failed', evidence: { looked_for: gone }, error: `"${gone}" is not on the page, so the order cannot be read.` } };
  }
  return {
    holds: a < b,
    evidence: { first, second },
    error: `"${second}" comes before "${first}".`,
    notError: `"${first}" comes before "${second}", and it should not.`,
  };
}

/**
 * The walk's own parts on the page: its card, and the small pill left while the card is hidden. The pill carries
 * `data-porter-chrome` but not the overlay mark, so with the card hidden it was the only "assistant" on a public page
 * and its label ("Walk running: show the card") was judged as Porter's answer (Portify 2026-12-22, four guided intake checks).
 */
const WALK_OWN = '[data-walk-overlay], [data-walk-card-pill]';

/**
 * What nobody reads in a scope: the walk's own parts, and a closed panel that stays mounted (`inert`). The console's
 * holder on the page (`ConsoleHost`) is always shown and holds its console closed, so testing the holder alone let the
 * closed console's words through (Portify walk 01a2a109, 2026-12-23).
 */
const UNREAD = `${WALK_OWN}, [inert]`;

/**
 * A scope's text without its unread parts, read piece by piece from the page itself. A copy taken off the page has no
 * layout: its innerText is its raw text, words run together ("SearchCtrl KHelp99+") and hidden parts included.
 */
function spokenText(scope: Element): string {
  if (!scope.querySelector(UNREAD)) return (scope as HTMLElement).innerText ?? scope.textContent ?? '';
  return Array.from(scope.childNodes)
    .map((node) => {
      if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
      if (!(node instanceof Element) || node.matches(UNREAD)) return '';
      return getComputedStyle(node).display === 'none' ? '' : spokenText(node);
    })
    .filter((text) => text.trim() !== '')
    .join('\n');
}

/** Assistant chrome that holds only a closed panel says nothing, so it is not an open assistant. */
const speaks = (el: Element): boolean => !el.matches('[data-porter-chrome]') || spokenText(el).trim() !== '';

/** An assistant naming itself: "Porter will", "Mira can", "Reeve is" ... (the first-person directive). */
const THIRD_PERSON = /\b(Porter|Mira|Reeve)\s+(will|can|could|is|has|would|won't|cannot|can't|was|did|does|should|may|might|'ll|'s going to)\b/gi;

/**
 * `expect first_person`: in what the assistant says, never its own name as the speaker. The assistant's panel is
 * `[data-porter-chrome]`, a region named Porter, or the `in` scope the walk gives.
 *
 * ⚠ The walk's OWN banner ("Porter is walking: <check> · Step 18 of 22") is `[data-walk-overlay]` and also carries
 * `data-porter-chrome`, so it was read as the assistant and failed every walk that checked first person (byo.money,
 * 2026-12-14). That line is the PRODUCT naming the assistant, which the directive allows; the overlay is never read.
 */
export function readFirstPerson(root: ParentNode | null): Reading {
  const scopes: Element[] = (root && root !== document
    ? [root as Element]
    : Array.from(document.querySelectorAll('[data-porter-chrome], [role=region][aria-label*="Porter" i], [role=dialog][aria-label*="Porter" i]'))
      // A closed panel can stay on the page, hidden: its words are not what a person sees (see readSays).
      .filter(visible))
    .filter((s) => !s.closest(WALK_OWN) && (s === root || speaks(s)));
  if (scopes.length === 0) {
    return { holds: null, evidence: {}, unreadable: { status: 'not_checked', evidence: { why: 'No assistant panel is open on this page: open it, or say in region "<its name>".' } } };
  }
  const slips = [...new Set(scopes.flatMap((s) => Array.from(spokenText(s).matchAll(THIRD_PERSON)).map((m) => m[0])))];
  return {
    holds: slips.length === 0,
    evidence: slips.length ? { slips } : { first_person: true },
    error: `The assistant speaks of itself in the third person: ${slips.slice(0, 5).map((s) => `"${s}"`).join(', ')}.`,
    notError: 'The assistant speaks in the first person, and it should not.',
  };
}

/** The most text a `says` step sends to be judged; the server's judge reads at most this much too. */
export const SAYS_TEXT_MAX = 20000;

/**
 * `expect says` in a browser walk: the text to judge, read here and judged on the server (WalkMeaningCheck), because
 * the judge is a model call and never runs in the page. The server alone decides the verdict, negation included.
 *
 * Read from the `in` scope the walk gives; else the assistant's open panel (a region or dialog named Porter), so an
 * answer is never judged by a brief card elsewhere on the page that states the same figures; else any assistant
 * chrome; else the page. `from response:` / `from saved:` steps read the server's own record, so nothing is sent.
 *
 * ⚠ Before this (Portify byo.money, 2026-12-14) a browser `says` was handed to the server with no text, the server
 * could judge only an API answer, and every such walk ended "partial" with its meaning never checked.
 *
 * ⚠ A closed panel that stays on the page (the test console: aria-hidden and inert) is not open. Its empty text was
 * judged in place of the page (Portify marketplace.sharing, 2026-12-23), so only what is shown is read.
 */
export function readSays(args: Record<string, unknown>, scope: ParentNode | null): WalkOutcome {
  if (typeof args.from === 'string' && args.from !== '') {
    return { status: 'not_checked', evidence: { why: 'The server judges "says" from its own record.' } };
  }
  if (args.within || args.within_target) {
    if (!scope) {
      return { status: 'failed', evidence: { within: String(args.within ?? '') }, error: `There is no banner, card or section with "${String(args.within ?? '')}" on ${location.pathname}.` };
    }
    return saysText(spokenText(scope as Element), 'section');
  }
  const live = (sel: string) => Array.from(document.querySelectorAll(sel)).filter((s) => !s.closest(WALK_OWN) && visible(s));
  const panel = live('[role=region][aria-label*="Porter" i], [role=dialog][aria-label*="Porter" i]');
  if (panel.length > 0) return saysText(panel.map(spokenText).join('\n\n'), 'assistant');
  const chrome = live('[data-porter-chrome]').filter(speaks);
  if (chrome.length > 0) return saysText(chrome.map(spokenText).join('\n\n'), 'assistant');
  const main = document.querySelector('main') ?? document.body;
  return saysText(spokenText(main), 'page');
}

function saysText(text: string, read: 'section' | 'assistant' | 'page'): WalkOutcome {
  const trimmed = text.replace(/\n{3,}/g, '\n\n').trim();
  if (trimmed === '') {
    return { status: 'failed', evidence: { read }, error: 'There is no text to judge: the place it reads is empty.' };
  }
  return { status: 'not_checked', evidence: { why: 'The server judges "says".', read, says_text: trimmed.slice(0, SAYS_TEXT_MAX) } };
}

/** `expect a11y`: the basic faults a screen-reader or keyboard user meets first. Each names its element. */
export function readA11y(root: ParentNode | null): Reading {
  const scope = root ?? document;
  const shown = (sel: string) => Array.from(scope.querySelectorAll(sel)).filter((el) => visible(el) && !el.closest('[data-walk-overlay],[data-porter-chrome]'));
  const tag = (el: Element) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${el.className && typeof el.className === 'string' ? `.${el.className.split(/\s+/)[0]}` : ''}`;
  const faults: string[] = [];
  for (const el of shown('button, a[href], [role=button], [role=link]')) {
    if (!norm(nameOf(el))) faults.push(`a ${el.matches('a,[role=link]') ? 'link' : 'button'} with no name (${tag(el)})`);
  }
  for (const el of shown('img')) {
    if (!el.hasAttribute('alt')) faults.push(`an image with no alt (${(el as HTMLImageElement).src.split('/').pop()?.slice(0, 40) ?? tag(el)})`);
  }
  for (const el of shown('input:not([type=hidden]):not([type=button]):not([type=submit]):not([type=reset]), textarea, select')) {
    if (!norm(nameOf(el))) faults.push(`a field with no label (${tag(el)})`);
  }
  // A heading inside an editor is a heading of the document being written, not one of the page's.
  // The same in pml's editor, whose parts carry their place in the design: a published page's parts carry none.
  const h1 = shown('h1').filter((el) => !el.closest('[contenteditable]:not([contenteditable="false"]), [data-pml-section], [data-pml-path]'));
  if (h1.length > 1) faults.push(`${h1.length} main headings (h1): ${h1.map((h) => `"${nameOf(h).trim().slice(0, 30)}"`).join(', ')}`);
  for (const el of shown('[tabindex]')) {
    if (Number(el.getAttribute('tabindex')) > 0) faults.push(`a positive tabindex (${tag(el)} tabindex=${el.getAttribute('tabindex')})`);
  }
  const ids = new Map<string, number>();
  scope.querySelectorAll('[id]').forEach((el) => ids.set(el.id, (ids.get(el.id) ?? 0) + 1));
  for (const [id, n] of ids) if (id && n > 1) faults.push(`the id "${id}" is used ${n} times`);
  return {
    holds: faults.length === 0,
    evidence: faults.length ? { faults: faults.slice(0, 20), count: faults.length } : { a11y: 'no basic faults' },
    error: `${faults.length} accessibility fault(s): ${faults.slice(0, 5).join('; ')}.`,
    notError: 'The page has none of the basic accessibility faults, and it should have one.',
  };
}

/** Words an error screen shows (Next's and the product's error boundaries). */
const ERROR_SCREENS = ['something went wrong', 'application error', 'unhandled runtime error', 'this page could not be found', 'internal server error'];

/**
 * `expect page_healthy` (EVENT + STATE): no console error since the walk started, no request answered 500+ since the
 * walk started, no 4xx since the step before that the walk did not expect, no error message shown that the walk did
 * not expect, and no error screen now.
 */
export function pageHealthy(walkId: string, since: number): WalkOutcome {
  const faults: string[] = [];
  const errors = consoleErrors(walkId);
  if (errors.length) faults.push(`${errors.length} console error(s), first: ${errors[0]!.slice(0, 160)}`);
  const asked = (r: JournalEntry) => `${String(r.data?.method ?? '')} ${String(r.data?.path ?? '')} -> ${String(r.data?.status ?? '')}`;
  const broken = journalSince(0, 'request').filter((r) => Number(r.data?.status ?? 0) >= 500);
  if (broken.length) faults.push(`server error(s): ${broken.slice(0, 3).map(asked).join(', ')}`);
  const refused = journalSince(since, 'request').filter((r) => {
    const s = Number(r.data?.status ?? 0);
    return s >= 400 && s < 500 && r.data?.expected !== true;
  });
  if (refused.length) faults.push(`refused request(s) since the step before: ${refused.slice(0, 3).map(asked).join(', ')}`);
  // An error message the person saw (a Porter notice, an error toast) is a fault the console and status codes can miss:
  // a demo passed while Porter said "Action could not complete" (2026-12-18). One the walk checked with `expect toast`
  // is meant (a refusal it shows on purpose) and does not count. Nor does one shown while the walk itself had dropped the
  // connection (`network offline`): the page saying so is what it should do (Portify 2026-12-23).
  const shownErrors = journalSince(0, 'flash').filter((f) => f.tone === 'error' && f.data?.expected !== true && f.data?.offline !== true);
  if (shownErrors.length) {
    faults.push(`an error message showed: ${shownErrors.slice(0, 2).map((f) => `"${(f.text ?? []).join(' / ').slice(0, 160)}"`).join(', ')}`);
  }
  const text = norm(drawnParts().map((el) => el.innerText ?? el.textContent ?? '').join(' '));
  const screen = ERROR_SCREENS.find((w) => text.includes(w));
  if (screen) faults.push(`the page shows "${screen}"`);
  return faults.length === 0
    ? { status: 'passed', evidence: { healthy: location.pathname } }
    : { status: 'failed', evidence: { page: location.pathname, faults }, error: `The page is not healthy: ${faults.join('; ')}.` };
}

/** `expect quick <N>s` (EVENT): every request since the step before answered within N seconds. */
export function quick(seconds: number, since: number): WalkOutcome {
  const sent = journalSince(since, 'request');
  const timed = sent.map((r) => ({ r, ms: duration(r) })).sort((a, b) => b.ms - a.ms);
  const slowest = timed[0];
  const limit = seconds * 1000;
  const late = timed.filter((t) => t.ms > limit || t.r.ended === undefined);
  const said = (t: { r: JournalEntry; ms: number }) => `${String(t.r.data?.method ?? '')} ${String(t.r.data?.path ?? '')} ${t.r.ended === undefined ? 'still waiting after' : 'took'} ${(t.ms / 1000).toFixed(1)} s`;
  if (late.length === 0) {
    return { status: 'passed', evidence: { requests: sent.length, ...(slowest ? { slowest: said(slowest) } : {}), within_s: seconds } };
  }
  return { status: 'failed', evidence: { within_s: seconds, late: late.slice(0, 5).map(said) }, error: `Not quick: ${said(late[0]!)}, over ${seconds} s.` };
}

/**
 * Layout shifts the browser reported, with when (ms epoch), whether a person's input caused them, and how much of each
 * was floating chrome moving (0..1 of its moved area).
 */
const shifts: { at: number; value: number; input: boolean; floatShare: number; moved?: string[] }[] = [];
let shiftsWatched: boolean | null = null;

type ShiftSource = { node?: Node | null; previousRect?: DOMRectReadOnly; currentRect?: DOMRectReadOnly };

/**
 * What moved in one shift, in words a person can find on the page: the element's own label (or its first words) and how
 * far it went. Until 2026-12-10 a failed `expect stable` gave only a number, so a jump could not be traced without
 * reproducing it by hand (Portify flow H2 at tablet size).
 */
function describeMoved(sources: ShiftSource[] | undefined): string[] {
  return (sources ?? []).slice(0, 3).map((s) => {
    const el = s.node && s.node.nodeType === 1 ? (s.node as Element) : (s.node?.parentElement ?? null);
    const label = el
      ? (el.getAttribute('aria-label') ?? (el.textContent ?? '').replace(/\s+/g, ' ').trim()).slice(0, 50) || el.tagName.toLowerCase()
      : 'something that left the page';
    const before = s.previousRect;
    const after = s.currentRect;
    if (!before || !after) return `"${label}"`;
    if (after.height === 0 && after.width === 0) return `"${label}" disappeared`;
    if (before.height === 0 && before.width === 0) return `"${label}" appeared`;
    const dy = Math.round(after.y - before.y);
    const dh = Math.round(after.height - before.height);
    const parts = [dy !== 0 ? `moved ${Math.abs(dy)}px ${dy > 0 ? 'down' : 'up'}` : '', dh !== 0 ? `${dh > 0 ? 'grew' : 'shrank'} ${Math.abs(dh)}px` : ''].filter(Boolean);
    return `"${label}" ${parts.join(' and ') || 'moved sideways'}`;
  });
}

/** The walk's own card, or anything `position: fixed` (a dock that rises above a pinned composer, a launcher). */
function floats(node: Node | null | undefined): boolean {
  let el: Element | null = node ? (node.nodeType === 1 ? (node as Element) : node.parentElement) : null;
  if (!el) return false;
  // The test console is drawn over the page in a sticky, zero-height anchor, never `fixed`: a phone's top bar changing
  // height moved the closed console 40px and scored a steady page 0.314 (Portify 2026-12-22).
  if (el.closest('[data-walk-overlay], [data-console-box]')) return true;
  for (; el && el !== document.body; el = el.parentElement) {
    if (getComputedStyle(el).position === 'fixed') return true;
  }
  return false;
}

/**
 * How much of a shift was floating chrome moving over the page, by moved area (Portify 2026-12-09: a composer lifting
 * the floating dock and the walk card by 286px read as "the page jumped" though nothing a person was reading moved).
 * Chrome scores the whole shift as one number; this gives the page only its own part of it. A source with no node left
 * (removed) is the page's, and a shift with no sources at all is wholly the page's.
 */
function floatingShare(sources: ShiftSource[] | undefined): number {
  if (!sources || sources.length === 0) return 0;
  const area = (r?: DOMRectReadOnly) => (r ? Math.max(0, r.width) * Math.max(0, r.height) : 0);
  let floating = 0;
  let total = 0;
  for (const s of sources) {
    // A source with no rects still counts, as one unit, so a removed node is never weightless.
    const moved = area(s.previousRect) + area(s.currentRect) || 1;
    total += moved;
    if (floats(s.node)) floating += moved;
  }
  return total > 0 ? floating / total : 0;
}

/** Starts listening once per page load; false when the browser cannot measure shifts. */
export function watchShifts(): boolean {
  if (shiftsWatched !== null) return shiftsWatched;
  shiftsWatched = false;
  try {
    if (typeof PerformanceObserver === 'undefined' || !PerformanceObserver.supportedEntryTypes?.includes('layout-shift')) return false;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & { value?: number; hadRecentInput?: boolean; sources?: ShiftSource[] })[]) {
        shifts.push({ at: performance.timeOrigin + e.startTime, value: e.value ?? 0, input: Boolean(e.hadRecentInput), floatShare: floatingShare(e.sources),
          moved: (e.value ?? 0) >= 0.005 ? describeMoved(e.sources) : undefined });
      }
    }).observe({ type: 'layout-shift', buffered: true });
    shiftsWatched = true;
  } catch {
    shiftsWatched = false;
  }
  return shiftsWatched;
}

/**
 * When the walk itself last pressed, typed or chose something (ms epoch). Chrome marks a shift within 500ms of a
 * PERSON's input as theirs (hadRecentInput) and the page is not blamed for it, but a walk's press is a synthetic event,
 * which Chrome never marks: a phone's view change on the tap itself read as "the page jumped" (Portify 2026-12-09).
 */
const inputs: number[] = [];
export const INPUT_WINDOW_MS = 500;

/** The runner calls this as each action step ends (its input has just been dispatched). */
export function noteInput(at: number = Date.now()): void {
  inputs.push(at);
  if (inputs.length > 50) inputs.shift();
}

const afterInput = (at: number): boolean => inputs.some((t) => at >= t - 50 && at - t < INPUT_WINDOW_MS);

/**
 * When a `goto` moved inside the app: sent, and the new page on screen. The app keeps its shell across such a move, so
 * a shell that changes with the page (Portify 2026-12-22: the consultant's sidebar folds to icons on Messages) reads as
 * a shift, though it is one page replacing another. A person's click there is input; a walk's `goto` stands for that
 * click. Only the swap is left out: whatever moves once the new page is up still counts.
 */
const swaps: { from: number; to: number }[] = [];
/** The address changes as the new page is committed; its first paint, with the shift, follows within a frame or two. */
export const SWAP_PAINT_MS = 100;

/** The runner calls this when an in-app `goto` has arrived. A full page load never does: nothing of the old page is left. */
export function noteSwap(sent: number, arrived: number): void {
  swaps.push({ from: sent, to: arrived + SWAP_PAINT_MS });
  if (swaps.length > 50) swaps.shift();
}

const inSwap = (at: number): boolean => swaps.some((s) => at >= s.from && at <= s.to);

/** Tests only: a shift as the browser reports it. */
export function noteShift(at: number, value: number, input = false, floatShare = 0, sources?: ShiftSource[]): void {
  shiftsWatched = true;
  shifts.push({ at, value, input, floatShare, moved: sources ? describeMoved(sources) : undefined });
}

/** Tests only: how much of a shift was floating chrome. */
export const shiftFloatingShare = floatingShare;

export const STABLE_LIMIT = 0.1;

/**
 * `expect stable` (EVENT): the shifts no person caused since the step before add up to under 0.1 (a shift within 500ms
 * of the walk's own press counts as the person's, as Chrome counts a real one). Floating chrome
 * moving over the page (see floatingShare) is not the page jumping: its part is only counted in the evidence. After a
 * `goto` the count starts when the new page is up (see noteSwap); what moved in the swap itself is in the evidence too.
 */
export function stable(since: number): WalkOutcome {
  if (!watchShifts()) return { status: 'not_checked', evidence: { why: 'This browser cannot measure layout shifts (Chrome and Edge can).' } };
  const unprompted = shifts.filter((s) => s.at >= since && !s.input && !afterInput(s.at));
  const mine = unprompted.filter((s) => !inSwap(s.at));
  const swapped = unprompted.filter((s) => inSwap(s.at)).reduce((n, s) => n + s.value * (1 - s.floatShare), 0);
  const score = mine.reduce((n, s) => n + s.value * (1 - s.floatShare), 0);
  const floated = mine.reduce((n, s) => n + s.value * s.floatShare, 0);
  const rounded = Math.round(score * 1000) / 1000;
  const extra = {
    ...(floated > 0 ? { floating_moved: Math.round(floated * 1000) / 1000 } : {}),
    ...(swapped > 0 ? { moved_as_the_page_opened: Math.round(swapped * 1000) / 1000 } : {}),
  };
  if (score < STABLE_LIMIT) return { status: 'passed', evidence: { layout_shift: rounded, ...extra } };
  // The biggest jumps first, each with what moved, so the failure names what to look at.
  const biggest = [...mine].sort((a, b) => b.value - a.value).slice(0, 4)
    .map((s) => ({ shift: Math.round(s.value * 1000) / 1000, moved: s.moved ?? [] }));

  return { status: 'failed', evidence: { layout_shift: rounded, limit: STABLE_LIMIT, ...extra, biggest },
    error: `The page jumped: its layout shifted by ${rounded} (under ${STABLE_LIMIT} is steady).` };
}
