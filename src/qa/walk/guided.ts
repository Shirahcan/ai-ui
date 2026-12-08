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

/** Whether every query value the item's address names is on the current address too ("?caseId=A" is not "?caseId=B"). */
function sameQuery(path: string): boolean {
  const cut = path.indexOf('?');
  if (cut < 0) return true;
  const want = new URLSearchParams(path.slice(cut + 1).split('#')[0]);
  const have = new URLSearchParams(window.location.search);
  let same = true;
  want.forEach((value, key) => {
    if (have.get(key) !== value) same = false;
  });
  return same;
}

const JUMP_KEY = 'qa-guided-jump';
const LANDED_KEY = 'qa-guided-landed';
/** How long after a Jump a change of address is still the page's own redirect, not the tester moving on. */
const REDIRECT_WINDOW_MS = 10_000;

function readStore<T>(key: string, fallback: T): T {
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStore(key: string, value: unknown): void {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage refused (private mode, quota): the card falls back to comparing addresses only.
  }
}

/**
 * Remember that the card just sent the tab to this item's address, so a redirect the page makes on arrival can be
 * learnt (see `learnLanding`). Kept in sessionStorage because a Jump that switches person reloads the page first.
 */
export function noteJump(path: string): void {
  if (typeof window === 'undefined') return;
  writeStore(JUMP_KEY, { path, at: Date.now() });
}

/**
 * Called on the card's address tick: if the tab left a Jump's address on its own within a few seconds, the page
 * redirected (an unaccepted consultant opening a case tab lands on the case overview), and THAT page is where the item
 * is done. Without this the card said "Not on this page yet" for ever while the tester stood exactly where the test
 * sends them, and Jump to sent them round the same redirect again (test box 2026-12-08).
 */
export function learnLanding(): void {
  if (typeof window === 'undefined') return;
  const jump = readStore<{ path: string; at: number } | null>(JUMP_KEY, null);
  if (!jump || Date.now() - jump.at > REDIRECT_WINDOW_MS) return;
  const here = pathOf(window.location.pathname);
  if (here === pathOf(jump.path)) return;
  writeStore(LANDED_KEY, { ...readStore<Record<string, string>>(LANDED_KEY, {}), [jump.path]: here });
  writeStore(JUMP_KEY, null);
}

/** Whether the tab is on this page now: the address itself (query included), or where its Jump was redirected to. */
export function onPage(path: string | null): boolean {
  if (!path || typeof window === 'undefined') return false;
  const here = pathOf(window.location.pathname);
  if (here === pathOf(path) && sameQuery(path)) return true;
  return readStore<Record<string, string>>(LANDED_KEY, {})[path] === here;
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
