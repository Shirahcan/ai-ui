import type { GuideItem, GuidePerson } from './types';

/**
 * Helpers for the guided run's card (2026-12-07: the tester's people, checklist and "Jump to").
 */

/** Whether two addresses are the same person (case-insensitive; null never matches). */
export function samePerson(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** The one of the walk's people this tab is, or null (the tester's own portal included, when they are not one). */
export function whoAmong(people: GuidePerson[], me: string | null): GuidePerson | null {
  return people.find((p) => samePerson(p.email, me)) ?? null;
}

/**
 * The item that offers "Jump to": the one right after the LAST completed item (owner 2026-12-07), or the first when
 * none is done. Null once every item is done.
 */
export function nextItem(items: GuideItem[], done: number[]): number | null {
  const last = done.length > 0 ? Math.max(...done) : -1;
  return last + 1 < items.length ? last + 1 : null;
}

/** The path part of a page address ("/admin/finance?tab=x" -> "/admin/finance"). */
export function pathOf(path: string): string {
  const cut = path.search(/[?#]/);
  const p = cut >= 0 ? path.slice(0, cut) : path;
  return p.length > 1 ? p.replace(/\/+$/, '') : p;
}

/** Whether the tab is on this page now. */
export function onPage(path: string | null): boolean {
  if (!path || typeof window === 'undefined') return false;
  return pathOf(window.location.pathname) === pathOf(path);
}

/** Puts text on the clipboard; throws a readable reason when the browser refuses. */
export async function copyText(text: string): Promise<void> {
  if (typeof navigator === 'undefined' || !navigator.clipboard) {
    throw new Error('This browser cannot copy from here. Select the text and copy it by hand.');
  }
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    throw new Error('The browser refused to copy. Select the text and copy it by hand.');
  }
}

/** A person as the card names them: "Walk Client (client)", or "you" for the tester. */
export function labelOf(p: GuidePerson): string {
  if (p.is_guest) return p.name;
  return p.is_me ? `${p.name} (you)` : `${p.name} (${p.role})`;
}
