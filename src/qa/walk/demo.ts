import { find, nameOf, norm } from './targets';
import type { WalkStep, WalkTarget } from './types';

/**
 * Walkthrough demos (Portify plan porter-walkthrough-demos 06a). A demo is a tab walk in `demo` mode: a `say` step
 * shows its caption (and detail) and waits for Next; every other step then runs by itself until the next caption,
 * so "Porter acts, the admin presses Next".
 */

export interface DemoCaption {
  idx: number;
  caption: string;
  detail: string | null;
  target: WalkTarget | null;
  /**
   * Set on a `scenario` step (2026-12-03: one demo shows several variants of a flow, e.g. paying in full, in
   * instalments, by a sponsor): which of the demo's scenarios this opens. The caption is then the scenario's name.
   */
  scenario?: { index: number; total: number };
  /** A `while say` (qa-kit 0.66.0): its steps play WHILE it is read, so the demo moves on at once instead of after it. */
  alongside?: boolean;
  /**
   * A caption the product shows as a full-screen scene of its own (a demo's opening and ending), and what it needs to
   * draw it: whatever the `say` step carries as `scene`. Drawn by {@link WalkAdapter.demoScene}.
   */
  scene?: Record<string, unknown>;
}

/** The `say` a `while say` runs alongside its steps (qa-kit 0.66.0), or null. */
export function whileSay(step: WalkStep | undefined): Record<string, unknown> | null {
  const op = step?.verb === 'while' ? (step.args as { op?: { verb?: string; args?: Record<string, unknown> } }).op : undefined;
  return op?.verb === 'say' ? op.args ?? {} : null;
}

/** Whether a step stops for Next in a demo: a caption (a `while say` too), or the start of a scenario. */
function isStop(step: WalkStep | undefined): boolean {
  return step?.verb === 'say' || step?.verb === 'scenario' || whileSay(step) !== null;
}

/** The caption a `say` (or `scenario`) step carries, or null for any other step. Pass `steps` to number a scenario. */
export function captionOf(step: WalkStep | undefined, idx: number, steps?: WalkStep[]): DemoCaption | null {
  if (step?.verb === 'scenario') {
    const a = step.args as { name?: unknown; detail?: unknown };
    const all = (steps ?? []).map((s, i) => (s.verb === 'scenario' ? i : -1)).filter((i) => i >= 0);
    const at = all.indexOf(idx);
    return {
      idx,
      caption: String(a.name ?? ''),
      detail: a.detail ? String(a.detail) : null,
      target: null,
      scenario: { index: at >= 0 ? at + 1 : 1, total: Math.max(all.length, 1) },
    };
  }
  const said = step?.verb === 'say' ? (step.args as Record<string, unknown>) : whileSay(step);
  if (!said) return null;
  const a = said as { caption?: unknown; detail?: unknown; target?: unknown; scene?: unknown };
  const target = Array.isArray(a.target) && a.target.length === 2 ? (a.target as WalkTarget) : null;
  // Never on a `while say`: its steps play while it is read, and a scene would cover them.
  const scene = step?.verb === 'say' && a.scene && typeof a.scene === 'object' && !Array.isArray(a.scene) ? { scene: a.scene as Record<string, unknown> } : {};
  return { idx, caption: String(a.caption ?? ''), detail: a.detail ? String(a.detail) : null, target, ...scene, ...(step?.verb === 'while' ? { alongside: true } : {}) };
}

/** Every caption up to and including `cursor`, oldest first: what Back steps through (it never undoes a step). */
export function captionsUpTo(steps: WalkStep[], cursor: number): DemoCaption[] {
  const out: DemoCaption[] = [];
  for (let i = 0; i <= Math.min(cursor, steps.length - 1); i++) {
    const c = captionOf(steps[i], i, steps);
    if (c) out.push(c);
  }
  return out;
}

/** How many captions the demo has (scenario openings included): its "steps" as a viewer counts them. */
export function captionCount(steps: WalkStep[]): number {
  return steps.filter(isStop).length;
}

/**
 * Where a demo holds for its getting-ready screen: the first step a viewer would SEE, a caption, a `while say`, an `as`
 * (it signs the browser in as someone else) or a `goto` (Portify owner 2026-12-19: "The demo is supposed to pause/wait
 * before the first 'as' or 'goto' op when 'getting ready'"). The server's setup before it runs underneath; nothing the
 * viewer would watch happens until the screen lets go. Holding before `as` also keeps the screen's own checks running
 * as the person who started the demo, not as the client it is about to become.
 */
export function demoHoldsHere(step: WalkStep | undefined): boolean {
  return isStop(step) || whileSay(step) !== null || step?.verb === 'as' || step?.verb === 'goto';
}

/** In a demo, only a caption (or a scenario's opening) waits for Next. */
export function demoWaits(step: WalkStep | undefined): boolean {
  return isStop(step);
}

/** The scenario a caption at `idx` belongs to: the nearest `scenario` before it, or null when the demo has none. */
export function scenarioAt(steps: WalkStep[], idx: number): DemoCaption | null {
  for (let i = Math.min(idx, steps.length - 1); i >= 0; i--) {
    if (steps[i]?.verb === 'scenario') return captionOf(steps[i], i, steps);
  }
  return null;
}

/**
 * Draws a ring around a caption's target while it shows. The ring is on the PAGE (not in the walk chrome), so a
 * recording keeps it. Returns the clean-up; a target not on the page draws nothing.
 */
/** The demo's own layers (the bar, its panels, the ring, a guest's click shield): never what "covers" an element. */
const DEMO_CHROME = '[data-walk-overlay], [data-porter-chrome], [data-demo-highlight], [data-demo-bar], [data-guest-demo-shield]';

/** How a highlight draws attention (qa-kit 0.66.0, owner 2026-12-18). */
export type HighlightKind = 'ring' | 'flash' | 'breathe' | 'spotlight';
export const HIGHLIGHT_KINDS: readonly HighlightKind[] = ['ring', 'flash', 'breathe', 'spotlight'];

const RING_CSS = 'box-sizing:border-box;position:fixed;pointer-events:none;z-index:2147482000;border:3px solid #4361EE;border-radius:12px;box-shadow:0 0 0 6px rgba(67,97,238,0.18);transition:opacity .2s ease,box-shadow .2s ease;display:none';
const KIND_CSS: Record<HighlightKind, string> = {
  ring: '',
  // (The ring's POSITION never animates: it is placed every frame, and a slide made it trail a scroll, owner 2026-12-18.)
  // Three quick blinks, then steady.
  flash: 'animation:qa-hl-flash .32s ease-in-out 3;',
  // A slow pulse for as long as it shows.
  breathe: 'animation:qa-hl-breathe 1.6s ease-in-out infinite;',
  // The page dims around the element.
  spotlight: 'box-shadow:0 0 0 6px rgba(67,97,238,0.25),0 0 0 9999px rgba(15,23,42,0.55);',
};

/** The keyframes the kinds use, added to the page once. */
function ensureKeyframes(): void {
  if (document.getElementById('qa-hl-keyframes')) return;
  const style = document.createElement('style');
  style.id = 'qa-hl-keyframes';
  style.textContent = '@keyframes qa-hl-flash{0%,100%{opacity:1}50%{opacity:0}}'
    + '@keyframes qa-hl-breathe{0%,100%{box-shadow:0 0 0 4px rgba(67,97,238,0.15)}50%{box-shadow:0 0 0 14px rgba(67,97,238,0.35)}}'
    + '@media (prefers-reduced-motion: reduce){[data-demo-highlight]{animation:none!important}}';
  document.head.appendChild(style);
}

/**
 * Highlight `target` for `ms` milliseconds in `kind` (the `highlight` step, and the moment before every action):
 * resolves once it has shown and been cleared. `found` says whether the element was ever on the page to show.
 */
export function highlightFor(target: WalkTarget, kind: HighlightKind = 'ring', ms = 1500): Promise<{ found: boolean }> {
  if (typeof document === 'undefined') return Promise.resolve({ found: false });
  const found = find(target[0], target[1]) !== null;
  const clear = highlight(target, kind);
  return new Promise((resolve) => {
    window.setTimeout(() => {
      clear();
      resolve({ found });
    }, ms);
  });
}

/** One element of a `highlight all` block (qa-kit 0.67.0): its target, and where to look for it (its `in`). */
export interface HighlightItem {
  target: WalkTarget;
  scope?: () => ParentNode | null;
}

/**
 * `highlight all` (qa-kit 0.67.0, owner 2026-12-18): a ring on every pick at once, each found in its own scope and
 * re-placed as the page changes. A spotlight dims the page once, around the first pick, so several never black it
 * out. Returns the clean-up.
 */
export function highlightMany(items: HighlightItem[], kind: HighlightKind = 'ring'): () => void {
  const clears = items.map((item, i) => highlight(item.target, kind === 'spotlight' && i > 0 ? 'ring' : kind, item.scope));
  return () => clears.forEach((clear) => clear());
}

/** `highlight all` for `ms`; resolves with the picks that were on the page and those that were not. */
export function highlightManyFor(items: HighlightItem[], kind: HighlightKind = 'ring', ms = 1500): Promise<{ found: WalkTarget[]; missing: WalkTarget[] }> {
  if (typeof document === 'undefined') return Promise.resolve({ found: [], missing: items.map((i) => i.target) });
  const found: WalkTarget[] = [];
  const missing: WalkTarget[] = [];
  for (const item of items) {
    const root = item.scope ? item.scope() : document;
    (root && find(item.target[0], item.target[1], root) ? found : missing).push(item.target);
  }
  const clear = highlightMany(items, kind);
  return new Promise((resolve) => {
    window.setTimeout(() => {
      clear();
      resolve({ found, missing });
    }, ms);
  });
}

/**
 * Whether this browser positions an element relative to another (CSS anchor positioning: Chrome and Edge 125+, Safari
 * 26). Then the ring is declared ON its target and the browser keeps it there through scrolling and reflow; elsewhere
 * the ring's position is copied from the target every frame (owner 2026-12-18: anchoring first, the loop as fallback).
 */
export function anchorsSupported(): boolean {
  try {
    return typeof CSS !== 'undefined' && typeof CSS.supports === 'function'
      && CSS.supports('anchor-name', '--qa-hl') && CSS.supports('top', 'anchor(top)') && CSS.supports('position-anchor', '--qa-hl');
  } catch {
    return false;
  }
}

/** The ring's placement against the anchor named `name`: 6 px outside each edge of the target, hidden when it is. */
export function anchoredRingCss(name: string): string {
  return `position-anchor:${name};top:calc(anchor(top) - 6px);left:calc(anchor(left) - 6px);`
    + 'right:calc(anchor(right) - 6px);bottom:calc(anchor(bottom) - 6px);width:auto;height:auto;position-visibility:anchors-visible;';
}

let anchorSeq = 0;

/** How far from the window's edge a bar may begin and still be one that rests on the bar at the edge, in pixels. */
const NEXT_TO_EDGE = 96;

/** How long a ringed element stays put out of sight before its scroll is taken for lost. */
const STANDS_STILL_MS = 400;

/**
 * The element that carries a ring's anchor name: the target itself, or, for words inside an editable region, the
 * element holding that region. A rich text editor (ProseMirror, TipTap) owns every node inside it and redraws any it
 * did not change itself, so an anchor name set on its paragraph was wiped, set again on the new paragraph, and wiped
 * again, about 50 times a second: the page never went still and the step failed "the page keeps changing"
 * (2026-12-19, the newsletter designer's in-place paragraph editor).
 */
export function anchorHost(e: HTMLElement): HTMLElement {
  const editing = e.closest('[contenteditable]:not([contenteditable="false"])');
  return editing?.parentElement ?? e;
}

export function highlight(target: WalkTarget | null, kind: HighlightKind = 'ring', scope?: () => ParentNode | null): () => void {
  if (!target || typeof document === 'undefined') return () => undefined;
  ensureKeyframes();
  // Found lazily and found AGAIN when it leaves the page (2026-12-04: the ring missed a modal's text box, which was
  // not on the page yet when the ring was drawn): a dialog that opens or re-renders gets its element ringed.
  let el: Element | null = null;
  // The full name of what it ringed, and that name once the element has left the page.
  let ringed = '';
  let left: string | null = null;
  let anchored = anchorsSupported();
  const mine = ++anchorSeq;
  const name = `--qa-hl-${mine}`;
  // The element carrying this ring's anchor name, and the anchor names it had of its own (put back when it is let go).
  let held: { el: HTMLElement; own: string } | null = null;
  const letGo = () => {
    if (!held) return;
    if (held.own) held.el.style.setProperty('anchor-name', held.own);
    else held.el.style.removeProperty('anchor-name');
    held = null;
  };
  const anchorTo = (target: Element) => {
    if (!(target instanceof HTMLElement)) return;
    const e = anchorHost(target);
    if (held?.el === e) return;
    letGo();
    const own = e.style.getPropertyValue('anchor-name');
    e.style.setProperty('anchor-name', own ? `${own}, ${name}` : name);
    held = { el: e, own };
  };
  let ring = document.createElement('div');
  ring.setAttribute('data-demo-highlight', '');
  ring.setAttribute('data-highlight-kind', kind);
  if (anchored) ring.setAttribute('data-highlight-anchored', '');
  ring.style.cssText = RING_CSS + ';' + KIND_CSS[kind] + (anchored ? anchoredRingCss(name) : '');
  // A bar that stays at an edge (a phone's bottom navigation, a top bar) hides what is behind it only until the page
  // scrolls: taken for a pop-up, a phone video ended on "everybody has signed" with those words behind the bar, neither
  // scrolled to nor ringed (Portify, 2026-12-25). So it never counts as covering, and the scroll below clears it.
  const inBar = (h: Element) => {
    for (let n: Element | null = h; n && n !== document.body; n = n.parentElement) {
      const at = window.getComputedStyle(n).position;
      if (at !== 'fixed' && at !== 'sticky') continue;
      const b = n.getBoundingClientRect();
      const atEdge = b.top <= 1 || b.bottom >= window.innerHeight - 1;
      // A wide bar that rests on another one is a bar too: the "Back" bar of a step stands on a phone's bottom menu, so a
      // phone film said "I have read the number" with that number behind it, neither scrolled to nor ringed (2027-01-01).
      const onAnother = (b.top <= NEXT_TO_EDGE || b.bottom >= window.innerHeight - NEXT_TO_EDGE)
        && b.width >= window.innerWidth / 2 && n.querySelector('[role="menu"], [role="listbox"]') === null;
      return b.height > 0 && b.height < window.innerHeight / 3 && (atEdge || onAnother) && n.closest('[role="dialog"], [role="alertdialog"]') === null;
    }
    return false;
  };
  // The fallback, where the browser cannot anchor (owner 2026-12-18, autoplay): a walk moves on while the page is still
  // smooth-scrolling and its lists are still loading in, so a ring placed only on a scroll event or a 250 ms tick sat
  // 30 to 100 px off its element. Placed each frame, it stays on it.
  let loop = 0;
  const follow = () => {
    place();
    loop = window.requestAnimationFrame(follow);
  };
  const startFollowing = () => {
    if (!loop && typeof window.requestAnimationFrame === 'function') loop = window.requestAnimationFrame(follow);
  };
  /** Whether something the target stands in (or itself) is put in place by a shift: a menu, a window. */
  const shifted = (e: Element) => {
    for (let n: Element | null = e; n && n !== document.documentElement; n = n.parentElement) {
      const s = window.getComputedStyle(n);
      if ([s.transform, s.translate, s.scale, s.rotate].some((v) => v && v !== 'none')) return true;
    }
    return false;
  };
  /**
   * Whether the browser really drew the anchored ring around its target. Measured only inside something shifted: in the
   * middle of a smooth scroll the two are read a frame apart, and a ring on an ordinary page was let go for nothing.
   */
  const aroundIt = (e: Element) => {
    if (!shifted(e)) return true;
    const t = (held?.el ?? e).getBoundingClientRect();
    const at = ring.getBoundingClientRect();
    if (at.width === 0 && at.height === 0) return true;
    return Math.abs(at.left - (t.left - 6)) <= 2 && Math.abs(at.top - (t.top - 6)) <= 2
      && Math.abs(at.right - (t.right + 6)) <= 2 && Math.abs(at.bottom - (t.bottom + 6)) <= 2;
  };
  // ⚠ A browser can say it anchors and still miss (2026-12-28, Portify's phone films). Chromium 143, which records the
  // videos, leaves a parent's `transform` out: every menu and window is put in place by one, so the ring for a menu's
  // "Remind me later" stood on the page's name, off by exactly that shift. Measured, never guessed from the version.
  const byHand = () => {
    anchored = false;
    letGo();
    // ⚠ A NEW ring, never the anchored one with its anchor taken away: the browser goes on painting that one shifted by
    // the scroll it last followed, while getBoundingClientRect() reports it in place (Chromium 143 and 159, seen only in
    // the pixels: a text field in a phone's scrolled window, 2026-12-28).
    const fresh = document.createElement('div');
    fresh.setAttribute('data-demo-highlight', '');
    fresh.setAttribute('data-highlight-kind', kind);
    fresh.style.cssText = `${RING_CSS};${KIND_CSS[kind]}display:block;`;
    ring.replaceWith(fresh);
    ring = fresh;
    startFollowing();
  };
  // One smooth scroll is asked for when the element is found, and it can be lost: another scroll, or a page that grows
  // above it, leaves it out of sight, and a film then spoke of a setting nobody saw (Portify, 2027-01-01). So while the
  // page stands still with the element's middle outside the window, it is brought in at once. Twice at most, so a person
  // who scrolls away from a ring that stays on is not pulled back for ever. Only the NEWEST ring does it: two that
  // stand together pulled the page to and fro between them, and it came to rest on the older one (2027-01-02).
  let stood: { at: number; top: number } | null = null;
  let broughtIn = 0;
  const arrive = (e: Element, r: DOMRect) => {
    const middle = r.top + r.height / 2;
    if (mine !== anchorSeq || broughtIn >= 2 || (middle >= 0 && middle <= window.innerHeight)) {
      stood = null;
      return;
    }
    const now = Date.now();
    if (!stood || Math.abs(stood.top - r.top) > 1) {
      stood = { at: now, top: r.top };
      return;
    }
    if (now - stood.at < STANDS_STILL_MS) return;
    stood = null;
    broughtIn += 1;
    try {
      e.scrollIntoView({ block: 'center', behavior: 'auto' });
    } catch {
      // An element that cannot scroll is still ringed where it is.
    }
  };
  const place = () => {
    // A dialog that opened on top wins: the same name behind its overlay is not what a person is looking at.
    const dialogs = document.querySelectorAll('[role="dialog"], [role="alertdialog"]');
    const dialog: Element | null = dialogs.item(dialogs.length - 1);
    // Something drawn OVER the element (a modal and its overlay) means nobody can see it, so it is not ringed: the ring
    // sat on the button that opened a modal, under its overlay, until the next step moved it (owner 2026-12-04). A hit
    // test, because that modal was a plain fixed div with no role, no aria-hidden and no body lock.
    const covered = (e: Element) => {
      if (dialog !== null && !dialog.contains(e) && e.closest('[aria-hidden="true"], [inert]') !== null) return true;
      if (typeof document.elementsFromPoint !== 'function') return false;
      const r = e.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      if (r.width === 0 || x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return false;
      const top = document.elementsFromPoint(x, y).find((h) => !h.closest(DEMO_CHROME));
      return top !== undefined && top !== e && !e.contains(top) && !inBar(top);
    };
    // A pick's own `in` (qa-kit 0.67.0) is where it is looked for; otherwise an open dialog first, then the page.
    const root = scope ? scope() : null;
    if (scope && !root) {
      el = null;
      letGo();
      ring.style.display = 'none';
      return;
    }
    if (!root && el && dialog && !dialog.contains(el) && find(target[0], target[1], dialog)) el = null;
    if (el && covered(el)) el = null;
    // Its element left the page: only the SAME one drawn again is it. A step's name also matches a longer one, so after a
    // press on "Continue" moved the page on, the ring sat on "Continue later" (Portify demo, 2026-12-24).
    if (el && !el.isConnected) left = ringed;
    if (!el || !el.isConnected) {
      const candidate = root ? find(target[0], target[1], root) : (dialog ? find(target[0], target[1], dialog) : null) ?? find(target[0], target[1]);
      const same = candidate !== null && (left === null || norm(nameOf(candidate)) === left);
      const found = candidate && same && !covered(candidate) ? candidate : null;
      if (!found) {
        el = null;
        letGo();
        ring.style.display = 'none';
        return;
      }
      el = found;
      ringed = norm(nameOf(el));
      if (anchored) anchorTo(el);
      try {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      } catch {
        // An element that cannot scroll is still ringed where it is.
      }
    }
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) {
      ring.style.display = 'none';
      return;
    }
    arrive(el, r);
    ring.style.display = '';
    // Anchored, the browser places it; otherwise its position is copied from the element (every frame, below).
    if (anchored && aroundIt(el)) return;
    if (anchored) byHand();
    ring.style.left = `${r.left - 6}px`;
    ring.style.top = `${r.top - 6}px`;
    ring.style.width = `${r.width + 12}px`;
    ring.style.height = `${r.height + 12}px`;
  };
  document.body.appendChild(ring);
  place();
  // The checks above (found, covered by a modal, re-drawn by the app) run on these; only the fallback places by hand.
  window.addEventListener('scroll', place, true);
  window.addEventListener('resize', place);
  const timer = window.setInterval(place, 250);
  if (!anchored) startFollowing();
  // A modal that opens adds nodes: re-check on the next frame, so the ring leaves a button it covers at once instead of
  // up to a tick later (owner 2026-12-04). Child lists only: the ring's own style changes are attributes, never a loop.
  let frame = 0;
  const watch = typeof MutationObserver === 'function'
    ? new MutationObserver(() => {
        if (frame) return;
        frame = window.requestAnimationFrame(() => {
          frame = 0;
          place();
        });
      })
    : null;
  watch?.observe(document.body, { childList: true, subtree: true });
  return () => {
    watch?.disconnect();
    if (frame) window.cancelAnimationFrame(frame);
    if (loop) window.cancelAnimationFrame(loop);
    window.clearInterval(timer);
    window.removeEventListener('scroll', place, true);
    window.removeEventListener('resize', place);
    letGo();
    ring.remove();
  };
}
