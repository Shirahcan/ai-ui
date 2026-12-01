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
