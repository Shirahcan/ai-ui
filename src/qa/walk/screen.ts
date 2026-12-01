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
  ['link', 'a[href], [role=link]'],
  [
    'textbox',
    'input:not([type]), input[type=text], input[type=email], input[type=search], input[type=tel], input[type=url], input[type=number], input[type=date], textarea',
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
 * What the page offers RIGHT NOW, for a repair (owner 2026-12-01): every named control by role, the open dialog first,
 * then the page's main content, then the rest (navigation). One `role "name"` per line under a heading.
 */
export function pageControls(limit = 160): string {
  const dialog = Array.from(document.querySelectorAll('[role=dialog], [role=alertdialog]')).filter(visible).pop() ?? null;
  const main = document.querySelector('main');
  const parts: Array<[string, ParentNode | null]> = [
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
