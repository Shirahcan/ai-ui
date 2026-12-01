/**
 * Finding what a person sees: a ROLE and its accessible NAME, the way a screen reader would announce it. Never CSS,
 * never ids, so a walk survives a restyle and fails only when what the person sees really changed.
 */

const IMPLICIT: Record<string, string> = {
  button: 'button, input[type=button], input[type=submit], input[type=reset], [role=button]',
  link: 'a[href], [role=link]',
  textbox:
    'input:not([type]), input[type=text], input[type=email], input[type=search], input[type=tel], input[type=url], input[type=number], input[type=password], input[type=date], textarea, [contenteditable=true], [role=textbox]',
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
};

export const norm = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

export function visible(el: Element): boolean {
  if (!(el instanceof HTMLElement || el instanceof SVGElement)) return false;
  if (el.closest('[aria-hidden=true], [hidden], [data-walk-overlay]')) return false;
  const style = window.getComputedStyle(el);
  if (style.visibility === 'hidden' || style.display === 'none') return false;
  // jsdom has no layout; a real browser draws nothing for an element with no boxes.
  return el.getClientRects().length > 0 || typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent);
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
  if (el instanceof HTMLImageElement) return el.alt;
  const text = (el as HTMLElement).innerText ?? el.textContent ?? '';
  if (norm(text)) return text;
  return el.getAttribute('title') ?? '';
}

function candidates(role: string, root: ParentNode): Element[] {
  if (role === 'text') {
    // The deepest visible elements whose own words carry the name.
    return Array.from(root.querySelectorAll('body *')).filter(
      (el) => !['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName) && Array.from(el.children).every((c) => !norm(c.textContent)),
    );
  }
  const selector = IMPLICIT[role] ?? `[role=${role}]`;
  return Array.from(root.querySelectorAll(selector));
}

/**
 * The element a person means by role + name: an exact name first, then one that starts with it, then one that
 * contains it. Ties go to the first in the page (reading order). Hidden things are never found.
 */
export function find(role: string, name: string, root: ParentNode = document): Element | null {
  const want = norm(name);
  const seen = candidates(role, root).filter(visible);
  const named = seen.map((el) => [el, norm(nameOf(el))] as const);
  return (
    named.find(([, n]) => n === want)?.[0] ??
    named.find(([, n]) => n.startsWith(want))?.[0] ??
    named.find(([, n]) => n.includes(want))?.[0] ??
    null
  );
}

/** Whether an element (or one around it) is announced as this role. */
export function insideRole(el: Element, role: string): boolean {
  return el.closest(IMPLICIT[role] ?? `[role=${role}]`) !== null;
}

/** Up to `ms`, until the target is there (pages render after their data arrives). */
export async function waitFind(role: string, name: string, ms = 20000): Promise<Element | null> {
  const until = Date.now() + ms;
  for (;;) {
    const el = find(role, name);
    if (el || Date.now() >= until) return el;
    await new Promise((r) => setTimeout(r, 200));
  }
}

/** What the page offers near a missing target, so a failure says what the person would have seen instead. */
export function nearby(role: string, limit = 8): string[] {
  return candidates(role, document)
    .filter(visible)
    .map((el) => nameOf(el).replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, limit);
}
