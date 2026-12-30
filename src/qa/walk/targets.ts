/**
 * Finding what a person sees: a ROLE and its accessible NAME, the way a screen reader would announce it. Never CSS,
 * never ids, so a walk survives a restyle and fails only when what the person sees really changed.
 */

const IMPLICIT: Record<string, string> = {
  button: 'button, input[type=button], input[type=submit], input[type=reset], [role=button]',
  link: 'a[href], [role=link]',
  textbox:
    'input:not([type]), input[type=text], input[type=email], input[type=search], input[type=tel], input[type=url], input[type=number], input[type=password], input[type=date], input[type=month], input[type=week], input[type=time], input[type=datetime-local], textarea, [contenteditable=true], [role=textbox]',
  combobox: 'select, [role=combobox], [role=listbox]',
  checkbox: 'input[type=checkbox], [role=checkbox]',
  radio: 'input[type=radio], [role=radio]',
  switch: '[role=switch], button[aria-checked]',
  tab: '[role=tab]',
  menuitem: '[role=menuitem], [role=menuitemcheckbox], [role=menuitemradio]',
  option: 'option, [role=option]',
  heading: 'h1, h2, h3, h4, h5, h6, [role=heading]',
  dialog: 'dialog, [role=dialog], [role=alertdialog]',
  region: 'section[aria-label], section[aria-labelledby], [role=region], main, nav, aside',
  row: 'tr, [role=row]',
  cell: 'td, th, [role=cell], [role=gridcell], [role=columnheader]',
  img: 'img, svg[aria-label], [role=img]',
  label: 'label',
  file: 'input[type=file]',
};

export const norm = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * The parts of the page whose words a person can read, without the walk's own card.
 *
 * ⚠ What draws nothing is left out: `innerText` of an element that is not drawn is its whole text, and the scripts Next
 * writes into the body are full of data. `expect not text "$"` failed on a page without a dollar sign, and `expect text`
 * could pass on words nobody saw (Portify 2026-12-29).
 */
export const drawnParts = (): HTMLElement[] =>
  (Array.from(document.body?.children ?? []) as HTMLElement[]).filter((el) => !el.closest('[data-walk-overlay]') && window.getComputedStyle(el).display !== 'none');

/**
 * The words of the documents framed on the page that a tester reads as part of it: an email drawn with `srcDoc` in
 * Portify's Test inbox, a preview. Same origin only (a cross-origin frame cannot be read and is skipped).
 *
 * ⚠ Until 2026-12-10 `expect text` never looked inside a frame, so a walk checking an email's own words passed only
 * when the same words happened to sit on the page behind the inbox (Portify flow H1), and failed when they did not
 * (flow H2: "You can reply to this email").
 */
export function framedText(): string[] {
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

export function visible(el: Element): boolean {
  if (!(el instanceof HTMLElement || el instanceof SVGElement)) return false;
  if (el.closest('[aria-hidden=true], [hidden], [data-walk-overlay]')) return false;
  const style = window.getComputedStyle(el);
  if (style.visibility === 'hidden' || style.display === 'none') return false;
  // What stands in a closed fold is not drawn, but a browser still gives it boxes and no words: `expect a11y` called three
  // named buttons in one "a button with no name" (Portify 2026-12-30). Only the fold's own summary is seen.
  for (let fold = el.parentElement?.closest('details:not([open])'); fold; fold = fold.parentElement?.closest('details:not([open])')) {
    if (!Array.from(fold.children).some((c) => c.tagName === 'SUMMARY' && c.contains(el))) return false;
  }
  // jsdom has no layout; a real browser draws nothing for an element with no boxes.
  if (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent)) return true;
  // `display: contents` (2026-12-18: a post's paragraph words sit in one) has no box of its own but draws its words:
  // it is shown when they are, measured as a range.
  if (style.display === 'contents') {
    const range = document.createRange();
    range.selectNodeContents(el);
    return range.getClientRects().length > 0;
  }
  return el.getClientRects().length > 0;
}

/** The element itself, or for a `display: contents` one the nearest around it with a box, where a click can land. */
export function boxed(el: Element): Element {
  let at = el;
  while (at.parentElement && window.getComputedStyle(at).display === 'contents') at = at.parentElement;
  return at;
}

/** The accessible name, in the order a screen reader takes it. */
export function nameOf(el: Element): string {
  const by = el.getAttribute('aria-labelledby');
  if (by) {
    const text = by
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join(' ');
    if (norm(text)) return text;
  }
  const aria = el.getAttribute('aria-label');
  if (aria && norm(aria)) return aria;
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
    const labels = el.labels ? Array.from(el.labels).map((l) => l.textContent ?? '').join(' ') : '';
    if (norm(labels)) return labels;
    if (el instanceof HTMLInputElement && ['button', 'submit', 'reset'].includes(el.type)) return el.value;
    const ph = el.getAttribute('placeholder');
    if (ph) return ph;
  }
  // A button is labelable too: a dropdown's trigger (Radix renders <button role=combobox>) is named by its <label for>,
  // as a screen reader names it, not by the value it shows (2026-12-01: "Second payment" was taken for its name).
  if (el instanceof HTMLButtonElement && el.labels && el.labels.length > 0) {
    const labels = Array.from(el.labels).map((l) => l.textContent ?? '').join(' ');
    if (norm(labels)) return labels;
  }
  if (el instanceof HTMLImageElement) return el.alt;
  const text = (el as HTMLElement).innerText ?? el.textContent ?? '';
  if (norm(text)) return text;
  // An image inside names it, as a screen reader names it from its content: a logo link (<a><img alt="Portify"></a>)
  // is "Portify" (Portify flow run 2026-12-09: `expect a11y` called the sidebar logo "a link with no name").
  const pictured = Array.from(el.querySelectorAll('img[alt], svg[aria-label], [role=img][aria-label]'))
    .map((i) => (i instanceof HTMLImageElement ? i.alt : i.getAttribute('aria-label') ?? ''))
    .join(' ');
  if (norm(pictured)) return pictured;
  return el.getAttribute('title') ?? '';
}

/** What is never looked in: the walk's own card and bar, plus what an open assist adds (the assistant's own panel). */
const WALK_CHROME = '[data-walk-overlay]';
let offLimits = WALK_CHROME;

/**
 * While an assist acts in a person's tab, the assistant's own panels are not the page (Portify 2026-12-22: the card that
 * asked for a "New street address" was filled instead of the page's own field, and the address was about to be saved
 * without it). Null puts it back. A WALK keeps looking there: many of them test the assistant's panel itself.
 */
export function keepOutOf(selector: string | null): void {
  offLimits = selector ? `${WALK_CHROME}, ${selector}` : WALK_CHROME;
}

/** Every element announced as this role inside `root` (shown or not), never the walk's own chrome. */
export function candidates(role: string, root: ParentNode): Element[] {
  if (role === 'text') {
    // The deepest visible elements whose own words carry the name.
    return Array.from(root.querySelectorAll('body *')).filter(
      (el) => !['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName) && Array.from(el.children).every((c) => !norm(c.textContent))
        && !el.closest(offLimits),
    );
  }
  const selector = IMPLICIT[role] ?? `[role=${role}]`;
  // Never the walk's own card or bar (2026-12-07: a guided run's card has a "Comments" box of its own, which a step
  // naming the page's "Comments" field must not fill).
  return Array.from(root.querySelectorAll(selector)).filter((el) => !el.closest(offLimits));
}

/** Switched off for a person: the same test the click action makes before it refuses a control. */
function isDisabled(el: Element): boolean {
  return (el as HTMLButtonElement).disabled === true || el.getAttribute('aria-disabled') === 'true';
}

/**
 * The element a person means by role + name: an exact name first, then one that starts with it, then one that
 * contains it. Ties go to the first in the page (reading order). Hidden things are never found.
 */
export function find(role: string, name: string, root: ParentNode = document): Element | null {
  const want = norm(name);
  // Within a tier, a control a person could use beats a disabled one (2026-12-21: a booking month names every day
  // "<day>: <n> open times" and past days "no open times", disabled and first in reading order, so `click button
  // "open times"` took a day nobody can pick). A disabled one is still found when nothing usable matches, so a check
  // that a button IS disabled keeps working.
  const usableFirst = (els: (readonly [Element, string])[]) => [...els.filter(([el]) => !isDisabled(el)), ...els.filter(([el]) => isDisabled(el))];
  const pick = (els: Element[]): Element | null => {
    const named = usableFirst(els.filter(visible).map((el) => [el, norm(nameOf(el))] as const));
    return (
      named.find(([, n]) => n === want)?.[0] ??
      named.find(([, n]) => n.startsWith(want))?.[0] ??
      named.find(([, n]) => n.includes(want))?.[0] ??
      null
    );
  };
  const found = pick(candidates(role, root));
  // Words split across inline tags (2026-12-05: `<h1>Support for hiring <span>international talent.</span></h1>` was
  // read whole, but no single leaf holds the phrase): an element with words of its own beside its children, matched on
  // all its words. A wrapper with no words of its own never matches, so a section is not taken for its sentence.
  const el = found ?? (role === 'text' ? pick(mixedText(root)) : null) ?? (role === 'textbox' ? byHint(want, root) : null);
  return el ? boxed(el) : null;
}

/**
 * A field nothing is NAMED like, by the words shown inside it (Portify 2026-12-22: "Street address" is the hint in a field
 * labelled "Address Line 1"). Last, and only the whole hint: a name always wins.
 */
function byHint(want: string, root: ParentNode): Element | null {
  const hinted = candidates('textbox', root).filter((el) => visible(el) && norm(el.getAttribute('placeholder')) === want);
  return hinted.find((el) => !isDisabled(el)) ?? hinted[0] ?? null;
}

/** Elements holding words of their own next to child elements, deepest first. */
function mixedText(root: ParentNode): Element[] {
  return Array.from(root.querySelectorAll('body *'))
    .filter((el) => !['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName) && el.children.length > 0 && !el.closest(offLimits)
      && Array.from(el.childNodes).some((c) => c.nodeType === Node.TEXT_NODE && norm(c.textContent) !== ''))
    .reverse();
}

/** Whether an element (or one around it) is announced as this role. */
export function insideRole(el: Element, role: string): boolean {
  return el.closest(IMPLICIT[role] ?? `[role=${role}]`) !== null;
}

/** Up to `ms`, until the target is there (pages render after their data arrives). */
export async function waitFind(role: string, name: string, ms = 20000, within?: () => ParentNode | null): Promise<Element | null> {
  const until = Date.now() + ms;
  for (;;) {
    // `in ...` (qa-kit 0.59.0): looked for inside that container only, found afresh each time (it may load late).
    const root = within ? within() : document;
    const el = root ? find(role, name, root) : null;
    if (el || Date.now() >= until) return el;
    await new Promise((r) => setTimeout(r, 200));
  }
}

/** What the page offers near a missing target, so a failure says what the person would have seen instead. */
/**
 * What else of this kind the page offers, closest first: an open dialog, then the page's main content, then the rest
 * (2026-12-01: a miss inside Finance listed the sidebar's links, which told the walk nothing).
 */
export function nearby(role: string, limit = 8): string[] {
  const dialog = Array.from(document.querySelectorAll('[role=dialog], [role=alertdialog]')).filter(visible).pop();
  const root: ParentNode = dialog ?? document.querySelector('main') ?? document;
  return candidates(role, root)
    .filter(visible)
    .map((el) => nameOf(el).replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, limit);
}

/** Kinds a person clicks: one with the asked name under another of these is the same thing, named by the wrong kind. */
const CLICKABLE = ['button', 'link', 'tab', 'menuitem'];

/**
 * The same name under ANOTHER kind (2026-12-01: a walk asked for link "Receivables" on a page whose "Receivables" is a
 * tab, and for a radio "Second payment" that is an option of a dropdown). The kind and the element, or null.
 */
export function otherKind(role: string, name: string, kinds: string[] = [...CLICKABLE, 'combobox', 'radio', 'checkbox', 'option']): [string, Element] | null {
  for (const kind of kinds) {
    if (kind === role) continue;
    const el = find(kind, name);
    // ⚠ ONLY THE SAME NAME (Portify 2026-12-09). find() falls back to a name that merely CONTAINS the words, so
    // `click tab "Portify"` with the tab tucked under "More" pressed button "Account menu for Pia Portify" and passed.
    // Another kind of control is the same click only when it is called exactly that.
    if (!el || norm(nameOf(el)) !== norm(name)) continue;
    // Named by what it IS: a <button role=combobox> is a dropdown, not a button.
    if (visible(el)) return [el.getAttribute('role') ?? kind, el];
  }
  // A dropdown SHOWING the words (its chosen value) is the control to choose from.
  if (role === 'radio' || role === 'option') {
    const box = Array.from(document.querySelectorAll('select, [role=combobox]')).filter(visible).find((e) => norm((e as HTMLElement).innerText ?? e.textContent).includes(norm(name)));
    if (box) return ['combobox', box];
  }
  return null;
}

export function isClickable(kind: string): boolean {
  return CLICKABLE.includes(kind);
}
