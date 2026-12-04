import { find } from './targets';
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
}

/** Whether a step stops for Next in a demo: a caption, or the start of a scenario. */
function isStop(step: WalkStep | undefined): boolean {
  return step?.verb === 'say' || step?.verb === 'scenario';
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
  if (!step || step.verb !== 'say') return null;
  const a = step.args as { caption?: unknown; detail?: unknown; target?: unknown };
  const target = Array.isArray(a.target) && a.target.length === 2 ? (a.target as WalkTarget) : null;
  return { idx, caption: String(a.caption ?? ''), detail: a.detail ? String(a.detail) : null, target };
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

export function highlight(target: WalkTarget | null): () => void {
  if (!target || typeof document === 'undefined') return () => undefined;
  // Found lazily and found AGAIN when it leaves the page (2026-12-04: the ring missed a modal's text box, which was
  // not on the page yet when the ring was drawn): a dialog that opens or re-renders gets its element ringed.
  let el: Element | null = null;
  const ring = document.createElement('div');
  ring.setAttribute('data-demo-highlight', '');
  ring.style.cssText = 'position:fixed;pointer-events:none;z-index:2147482000;border:3px solid #4361EE;border-radius:12px;box-shadow:0 0 0 6px rgba(67,97,238,0.18);transition:all .2s ease;display:none';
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
      return top !== undefined && top !== e && !e.contains(top);
    };
    if (el && dialog && !dialog.contains(el) && find(target[0], target[1], dialog)) el = null;
    if (el && covered(el)) el = null;
    if (!el || !el.isConnected) {
      const candidate = (dialog ? find(target[0], target[1], dialog) : null) ?? find(target[0], target[1]);
      const found = candidate && !covered(candidate) ? candidate : null;
      if (!found) {
        el = null;
        ring.style.display = 'none';
        return;
      }
      el = found;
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
    ring.style.display = '';
    ring.style.left = `${r.left - 6}px`;
    ring.style.top = `${r.top - 6}px`;
    ring.style.width = `${r.width + 12}px`;
    ring.style.height = `${r.height + 12}px`;
  };
  document.body.appendChild(ring);
  place();
  window.addEventListener('scroll', place, true);
  window.addEventListener('resize', place);
  const timer = window.setInterval(place, 250);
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
    window.clearInterval(timer);
    window.removeEventListener('scroll', place, true);
    window.removeEventListener('resize', place);
    ring.remove();
  };
}
