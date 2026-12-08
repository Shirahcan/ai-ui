/**
 * The people who break things by accident (qa-kit 0.51.0, plan bwl-expansion-2026-12-08): the impatient one who
 * presses twice, the slow typist, the fidgeter, and the one who presses Back. None of them changes data on its own: a
 * double press sends whatever the page lets it send, which is exactly what is being tested.
 */
import { missing, pressLikeAPerson, resolve, setNative, sleep } from './actions';
import { find, nameOf, visible } from './targets';
import type { WalkOutcome, WalkTarget } from './types';

/** `click twice`: two real presses with no wait between, the way an impatient person double-presses Pay. */
export async function clickTwice(target: WalkTarget): Promise<WalkOutcome> {
  const el = await resolve(target);
  if (!el) return missing(target);
  if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') {
    return { status: 'failed', evidence: { target: nameOf(el) }, error: `${target[0]} "${target[1]}" is there but switched off (disabled).` };
  }
  pressLikeAPerson(el);
  // The second press lands on the same control if it is still there; a page that swapped or disabled it is the
  // protection working, and the evidence says so.
  const again = el.isConnected ? el : (find(target[0], target[1]) as HTMLElement | null);
  const blocked = !again || (again as HTMLButtonElement).disabled || again.getAttribute('aria-disabled') === 'true';
  if (again && !blocked) pressLikeAPerson(again);
  return { status: 'passed', evidence: { clicked_twice: `${target[0]} "${target[1]}"`, ...(blocked ? { second_press: 'blocked by the page (switched off or gone)' } : {}) } };
}

/** Between keys when typing slowly: a quick person's pace. */
export const KEY_GAP_MS = 80;

/** `type ... slowly`: key by key, an input event each, so a field that searches as you type sees every key. */
export async function typeSlowly(target: WalkTarget, text: string, gap = KEY_GAP_MS): Promise<WalkOutcome> {
  const found = await resolve(target);
  if (!found) return missing(target);
  const el = found instanceof HTMLLabelElement ? ((found.control as HTMLElement | null) ?? found) : found;
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement)) {
    return { status: 'failed', evidence: { target: nameOf(el) }, error: `${target[0]} "${target[1]}" cannot be typed into key by key (only plain fields can).` };
  }
  el.focus();
  setNative(el, '');
  for (const ch of Array.from(text)) {
    const init = { key: ch, bubbles: true, cancelable: true };
    el.dispatchEvent(new KeyboardEvent('keydown', init));
    setNative(el, el.value + ch);
    el.dispatchEvent(new KeyboardEvent('keyup', init));
    await sleep(gap);
  }
  return { status: 'passed', evidence: { typed_slowly_into: `${target[0]} "${target[1]}"`, keys: Array.from(text).length } };
}

/** A small seeded random, so a walk's fidgets are the same on every run of the same walk. */
function seeded(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const keyOn = (el: Element, key: string) => {
  const init = { key, code: key, bubbles: true, cancelable: true };
  el.dispatchEvent(new KeyboardEvent('keydown', init));
  el.dispatchEvent(new KeyboardEvent('keyup', init));
};

/**
 * `chaos n=N`: harmless fidgets, never a click and never a key that types. Scrolling, Escape, Tab and hovering are
 * what a restless person does while a page loads; a page that breaks under them is broken for that person.
 */
export async function chaos(n: number, seed = n * 7919, gap = 120): Promise<WalkOutcome> {
  const rand = seeded(seed);
  const did: string[] = [];
  for (let i = 0; i < n; i++) {
    const pick = Math.floor(rand() * 4);
    if (pick === 0) {
      const by = Math.round((rand() - 0.5) * window.innerHeight);
      window.scrollBy?.(0, by);
      did.push(`scrolled ${by > 0 ? 'down' : 'up'} ${Math.abs(by)}px`);
    } else if (pick === 1) {
      keyOn(document.activeElement ?? document.body, 'Escape');
      did.push('pressed Escape');
    } else if (pick === 2) {
      keyOn(document.activeElement ?? document.body, 'Tab');
      did.push('pressed Tab');
    } else {
      const buttons = Array.from(document.querySelectorAll('button, [role=button]')).filter((b) => visible(b) && !b.closest('[data-walk-overlay],[data-porter-chrome]'));
      const b = buttons[Math.floor(rand() * buttons.length)];
      if (b) {
        b.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
        b.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
        did.push(`hovered "${nameOf(b).trim().slice(0, 30)}"`);
      } else {
        did.push('found nothing to hover');
      }
    }
    await sleep(gap);
  }
  return { status: 'passed', evidence: { fidgets: did } };
}
