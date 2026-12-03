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
}

/** The caption a `say` step carries, or null for any other step. */
export function captionOf(step: WalkStep | undefined, idx: number): DemoCaption | null {
  if (!step || step.verb !== 'say') return null;
  const a = step.args as { caption?: unknown; detail?: unknown; target?: unknown };
  const target = Array.isArray(a.target) && a.target.length === 2 ? (a.target as WalkTarget) : null;
  return { idx, caption: String(a.caption ?? ''), detail: a.detail ? String(a.detail) : null, target };
}

/** Every caption up to and including `cursor`, oldest first: what Back steps through (it never undoes a step). */
export function captionsUpTo(steps: WalkStep[], cursor: number): DemoCaption[] {
  const out: DemoCaption[] = [];
  for (let i = 0; i <= Math.min(cursor, steps.length - 1); i++) {
    const c = captionOf(steps[i], i);
    if (c) out.push(c);
  }
  return out;
}

/** How many captions the demo has: its "steps" as a viewer counts them. */
export function captionCount(steps: WalkStep[]): number {
  return steps.filter((s) => s.verb === 'say').length;
}

/** In a demo, only a caption waits for Next. */
export function demoWaits(step: WalkStep | undefined): boolean {
  return step?.verb === 'say';
}

/**
 * Draws a ring around a caption's target while it shows. The ring is on the PAGE (not in the walk chrome), so a
 * recording keeps it. Returns the clean-up; a target not on the page draws nothing.
 */
export function highlight(target: WalkTarget | null): () => void {
  if (!target || typeof document === 'undefined') return () => undefined;
  const el = find(target[0], target[1]);
  if (!el) return () => undefined;
  const ring = document.createElement('div');
  ring.setAttribute('data-demo-highlight', '');
  ring.style.cssText = 'position:fixed;pointer-events:none;z-index:2147482000;border:3px solid #4361EE;border-radius:12px;box-shadow:0 0 0 6px rgba(67,97,238,0.18);transition:all .2s ease';
  const place = () => {
    const r = el.getBoundingClientRect();
    ring.style.left = `${r.left - 6}px`;
    ring.style.top = `${r.top - 6}px`;
    ring.style.width = `${r.width + 12}px`;
    ring.style.height = `${r.height + 12}px`;
  };
  place();
  document.body.appendChild(ring);
  try {
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  } catch {
    // An element that cannot scroll is still ringed where it is.
  }
  window.addEventListener('scroll', place, true);
  window.addEventListener('resize', place);
  const timer = window.setInterval(place, 250);
  return () => {
    window.clearInterval(timer);
    window.removeEventListener('scroll', place, true);
    window.removeEventListener('resize', place);
    ring.remove();
  };
}
