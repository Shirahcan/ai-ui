/**
 * A strip of tabs with no room for all of them folds the last ones into a menu it names "N more <strip name>"
 * ("2 more case sections"). A person opens that menu and picks the tab there. Which tabs fold depends on the width of
 * the window and on the names in the strip, so a walk cannot know it, and every script grew a twin step for the
 * tablet (Portify 2026-12-28).
 */
import { candidates, find, nameOf, norm, visible, waitFind } from './targets';
import type { WalkTarget } from './types';

/** How long the tab itself is looked for before the menu is tried: a strip draws all its tabs at once. */
const STRIP_WAIT_MS = 1500;
const MENU_WAIT_MS = 2000;

/** The menu button of a strip that has folded tabs, only when it carries the strip's own name. */
function foldedMenu(scope: ParentNode): HTMLElement | null {
  const buttons = candidates('button', scope).filter((b) => b.getAttribute('aria-haspopup') === 'menu' && visible(b));
  const more = buttons.find((b) => {
    const strip = norm(b.parentElement?.closest('nav[aria-label], [role=tablist][aria-label], [role=navigation][aria-label]')?.getAttribute('aria-label'));
    return strip !== '' && new RegExp(`(^|\\s)\\d+ more `).test(norm(nameOf(b))) && norm(nameOf(b)).endsWith(` more ${strip}`);
  });
  return more instanceof HTMLElement ? more : null;
}

export interface UnfoldedTab {
  item: HTMLElement;
  /** The menu's name, for the evidence. */
  menu: string;
}

/**
 * The tab, found inside its strip's own menu, which is left open for the press. Null when the tab is in the strip, when
 * nothing is folded, or when the menu does not hold it (the menu is closed again).
 */
export async function unfoldTab(
  [role, name]: WalkTarget,
  press: (el: HTMLElement) => void,
  within?: () => ParentNode | null,
): Promise<UnfoldedTab | null> {
  if (role !== 'link' && role !== 'tab') return null;
  if (await waitFind(role, name, STRIP_WAIT_MS, within)) return null;
  const scope = within ? within() : document;
  const more = scope ? foldedMenu(scope) : null;
  if (!more) return null;

  const menu = nameOf(more).trim();
  if (more.getAttribute('aria-expanded') !== 'true') press(more);
  const until = Date.now() + MENU_WAIT_MS;
  for (;;) {
    const open = Array.from(document.querySelectorAll('[role=menu]')).filter(visible).pop();
    const item = open ? find('menuitem', name, open) : null;
    if (item instanceof HTMLElement) return { item, menu };
    // Open and without it: its items are all drawn at once, so there is nothing to wait for.
    if (open || Date.now() >= until) break;
    await new Promise((r) => setTimeout(r, 50));
  }
  (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  return null;
}
