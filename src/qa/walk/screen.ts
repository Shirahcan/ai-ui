/**
 * What a person can see on the page, in the walk's own terms (`role "name"`), recorded with every tab step so Porter
 * writes the next walk from the screen's REAL words instead of guessing them (Portify plan walk-reliability 02a).
 *
 * ⚠ Names only, never a field's VALUE: a textbox is named by its label or placeholder, never by what was typed into
 * it. The walk's own overlay is never read (`visible` skips it).
 */
import { nameOf, visible } from './targets';

const ROLES: Array<[string, string]> = [
  ['heading', 'h1, h2, h3, [role=heading]'],
  ['tab', '[role=tab]'],
  ['button', 'button, [role=button], input[type=submit], input[type=button]'],
  /*
   * ⚠ A menu's own items (test box 2026-12-08). With a menu open the rest of the page is hidden, and its items were
   * never read, so the screen after "More actions" said only `link "View Profile"`. A repair, shown no "Details"
   * item, clicked "More actions" again, closing the menu it needed. Listed before links: an item may wrap one.
   */
  ['menuitem', '[role=menuitem], [role=menuitemcheckbox], [role=menuitemradio]'],
  ['option', '[role=option]'],
  ['link', 'a[href], [role=link]'],
  [
    'textbox',
    'input:not([type]), input[type=text], input[type=email], input[type=search], input[type=tel], input[type=url], input[type=number], input[type=date], input[type=month], input[type=week], input[type=time], input[type=datetime-local], textarea',
  ],
  ['combobox', 'select, [role=combobox]'],
  ['checkbox', 'input[type=checkbox], [role=checkbox]'],
  ['radio', 'input[type=radio], [role=radio]'],
  ['message', '[data-sonner-toast], [role=status], [role=alert]'],
];

export interface ScreenWords {
  path: string;
  words: string[];
}

/**
 * What the page marks as missing or wrong after a save it refused (owner 2026-12-08: "is Porter able to add a step when
 * ... a validation error is encountered, either browser or server validation"): fields the page flags (`aria-invalid`),
 * fields the browser itself refuses (a `required` box left empty), and the error lines a form or dialog shows. Names
 * and messages only, never what was typed. Empty when nothing is marked, and then there is nothing to repair.
 */
export function invalidFields(limit = 10): string[] {
  const out = new Set<string>();
  const within = (el: Element) => !el.closest('[data-walk-overlay], [data-porter-chrome]') && visible(el);
  for (const el of Array.from(document.querySelectorAll('input, textarea, select, [aria-invalid="true"]'))) {
    if (!within(el)) continue;
    const field = el as HTMLInputElement;
    const flagged = el.getAttribute('aria-invalid') === 'true';
    const refusedByBrowser = typeof field.checkValidity === 'function' && field.willValidate && !field.validity.valid;
    if (!flagged && !refusedByBrowser) continue;
    const name = nameOf(el).replace(/\s+/g, ' ').trim().slice(0, 80);
    if (name) out.add(`field "${name}"${refusedByBrowser && field.validationMessage ? `: ${field.validationMessage}` : ''}`);
  }
  for (const el of Array.from(document.querySelectorAll('[role=alert]'))) {
    // Only an error a FORM or DIALOG shows: the app's route announcer and toasts are alerts too.
    if (!within(el) || !el.closest('form, [role=dialog], [role=alertdialog]')) continue;
    const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (text && text.length <= 200) out.add(`says "${text}"`);
  }

  return Array.from(out).slice(0, limit);
}

/**
 * What the page offers RIGHT NOW, for a repair (owner 2026-12-01): every named control by role, the open dialog first,
 * then the page's main content, then the rest (navigation). One `role "name"` per line under a heading.
 */
export function pageControls(limit = 160): string {
  const dialog = Array.from(document.querySelectorAll('[role=dialog], [role=alertdialog]')).filter(visible).pop() ?? null;
  // An open menu or list is what the next step most likely picks from, so it is read first.
  const menu = Array.from(document.querySelectorAll('[role=menu], [role=listbox]')).filter(visible).pop() ?? null;
  const main = document.querySelector('main');
  const parts: Array<[string, ParentNode | null]> = [
    ['In the open menu', menu],
    ['In the open dialog', dialog],
    ['On the page', main],
    ['Around it (navigation and the rest)', document],
  ];
  const seen = new Set<Element>();
  const out: string[] = [`Page: ${window.location.pathname}`];
  let count = 0;
  for (const [title, root] of parts) {
    if (!root) continue;
    const lines: string[] = [];
    for (const [role, selector] of ROLES) {
      if (role === 'message') continue;
      for (const el of Array.from(root.querySelectorAll(selector))) {
        if (count >= limit || seen.has(el) || !visible(el)) continue;
        seen.add(el);
        const name = nameOf(el).replace(/\s+/g, ' ').trim().slice(0, 120);
        if (!name) continue;
        lines.push(`${role} "${name}"`);
        count++;
      }
    }
    if (lines.length) out.push(`${title}:`, ...lines);
  }
  return out.join('\n');
}

/**
 * The page as a judge reads it (owner 2026-12-02): its address and title, its headings, each labelled section with
 * its own text, the controls, then the visible text. The walk's own card is never part of it.
 */
export function pageForJudge(limit = 12_000): string {
  const own = (el: Element) => !!el.closest('[data-walk-overlay]');
  const text = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
  const out: string[] = [`Address: ${window.location.pathname}${window.location.search}`, `Title: ${document.title}`];
  const headings = Array.from(document.querySelectorAll('h1,h2,h3,h4,[role="heading"]')).filter((el) => !own(el) && visible(el)).map((el) => `- ${text(el).slice(0, 160)}`);
  if (headings.length) out.push('Headings:', ...headings.slice(0, 40));
  const sections = Array.from(document.querySelectorAll('[role="region"][aria-label],section[aria-label],[role="alert"],[role="status"]'))
    .filter((el) => !own(el) && visible(el) && text(el))
    .map((el) => `- "${el.getAttribute('aria-label') ?? el.getAttribute('role')}": ${text(el).slice(0, 600)}`);
  if (sections.length) out.push('Labelled sections:', ...sections.slice(0, 30));
  out.push('Controls:', pageControls(120));
  const body = Array.from(document.body?.children ?? []).filter((el) => !own(el)).map(text).join(' ');
  out.push('Visible text:', body);
  return out.join('\n').slice(0, limit);
}

export function screenWords(limit = 80): ScreenWords {
  const seen = new Set<string>();
  const words: string[] = [];
  for (const [role, selector] of ROLES) {
    for (const el of Array.from(document.querySelectorAll(selector))) {
      if (words.length >= limit) break;
      if (!visible(el)) continue;
      const name = nameOf(el).replace(/\s+/g, ' ').trim().slice(0, 120);
      if (!name) continue;
      const word = `${role} "${name}"`;
      if (!seen.has(word)) {
        seen.add(word);
        words.push(word);
      }
    }
  }
  return { path: window.location.pathname, words };
}
