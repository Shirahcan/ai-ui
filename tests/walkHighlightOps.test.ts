import { afterEach, describe, expect, it, vi } from 'vitest';
import { anchoredRingCss, captionCount, captionOf, demoWaits, highlight, highlightMany, highlightFor } from '../src/qa/walk/demo';
import { highlightItems, runTabStep } from '../src/qa/walk/runner';
import type { Walk, WalkAdapter, WalkStep } from '../src/qa/walk/types';

/** qa-kit 0.66.0 / 0.67.0 (owner 2026-12-18): highlight (kinds, length), highlight all blocks, while ... end while. */
const step = (line: number, verb: string, args: Record<string, unknown> = {}): WalkStep => ({ line, verb, args, engine: 'tab', raw: `${verb} ${line}` });
const walkOf = (steps: WalkStep[]): Walk => ({ id: 'w', steps, cursor: 0, saved: {} }) as unknown as Walk;
const adapter = {} as unknown as WalkAdapter;
const ctx = { adapter, walk: walkOf([]), since: 0 };
const rings = () => Array.from(document.querySelectorAll('[data-demo-highlight]'));
const shown = () => rings().filter((r) => (r as HTMLElement).style.display !== 'none');

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('highlight kinds and length', () => {
  it('draws each kind, and clears when its time is up', async () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<main><button>Pay now</button></main>';
    for (const kind of ['ring', 'flash', 'breathe', 'spotlight'] as const) {
      const clear = highlight(['button', 'Pay now'], kind);
      expect(rings()[0]?.getAttribute('data-highlight-kind')).toBe(kind);
      clear();
    }
    expect(rings()).toHaveLength(0);

    const done = highlightFor(['button', 'Pay now'], 'breathe', 800);
    expect(rings()).toHaveLength(1);
    vi.advanceTimersByTime(800);
    await expect(done).resolves.toEqual({ found: true });
    expect(rings()).toHaveLength(0);
  });

  it('as a step: passes on what is there, fails naming what is not', async () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<main><button>Remove a</button></main>';
    const one = runTabStep(step(1, 'highlight', { target: ['button', 'Remove a'], ms: 300, kind: 'flash' }), ctx);
    await vi.advanceTimersByTimeAsync(300);
    expect((await one).status).toBe('passed');

    const missing = await runTabStep(step(2, 'highlight', { target: ['button', 'Nope'] }), ctx);
    expect(missing.status).toBe('failed');
    expect(missing.error).toContain('Nope');
  });
});

describe('where the ring sits (owner 2026-12-18: anchored to its target, a frame loop as the fallback)', () => {
  it('without anchor positioning, the ring copies its element\'s place', () => {
    document.body.innerHTML = '<main><button>Pay now</button></main>';
    const btn = document.querySelector('button') as HTMLElement;
    btn.getBoundingClientRect = () => ({ left: 10, top: 40, width: 100, height: 30, right: 110, bottom: 70, x: 10, y: 40, toJSON: () => ({}) }) as DOMRect;
    btn.scrollIntoView = () => undefined;
    const clear = highlight(['button', 'Pay now']);
    const ring = rings()[0] as HTMLElement;
    expect(ring.hasAttribute('data-highlight-anchored')).toBe(false);
    expect([ring.style.left, ring.style.top, ring.style.width]).toEqual(['4px', '34px', '112px']);
    clear();
  });

  it('with anchor positioning, the ring is declared on its target and never placed by hand', () => {
    const real = globalThis.CSS;
    (globalThis as { CSS?: unknown }).CSS = { supports: () => true };
    try {
      document.body.innerHTML = '<main><button>Pay now</button></main>';
      const btn = document.querySelector('button') as HTMLElement;
      btn.getBoundingClientRect = () => ({ left: 10, top: 40, width: 100, height: 30, right: 110, bottom: 70, x: 10, y: 40, toJSON: () => ({}) }) as DOMRect;
      btn.scrollIntoView = () => undefined;
      const clear = highlight(['button', 'Pay now'], 'breathe');
      const ring = rings()[0] as HTMLElement;
      expect(ring.hasAttribute('data-highlight-anchored')).toBe(true);
      // Its edges are the anchor's (no pixel copied from the element).
      expect(ring.style.left).toContain('anchor(left)');
      expect(ring.style.left).not.toContain('4px');
      clear();
      expect(rings()).toHaveLength(0);
    } finally {
      (globalThis as { CSS?: unknown }).CSS = real;
    }
    expect(anchoredRingCss('--qa-hl-7')).toContain('position-anchor:--qa-hl-7');
    expect(anchoredRingCss('--qa-hl-7')).toContain('top:calc(anchor(top) - 6px)');
  });

  it('is placed by hand when the browser says it anchors and draws the ring elsewhere (2026-12-28, Chromium 143 in a menu)', () => {
    const real = globalThis.CSS;
    const realRect = HTMLElement.prototype.getBoundingClientRect;
    (globalThis as { CSS?: unknown }).CSS = { supports: () => true };
    const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
    // The menu stands at 150, 300; the browser left that shift out.
    let first: HTMLElement | null = null;
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      if (this.hasAttribute('data-highlight-anchored')) first = this;
      return this.hasAttribute('data-demo-highlight') ? box(4, 14, 112, 42) : box(160, 320, 100, 30);
    };
    try {
      // On an ordinary page (mid-scroll, read a frame apart) the browser keeps the ring.
      document.body.innerHTML = '<main><button>Pay now</button></main>';
      (document.querySelector('button') as HTMLElement).scrollIntoView = () => undefined;
      const plain = highlight(['button', 'Pay now']);
      expect((rings()[0] as HTMLElement).hasAttribute('data-highlight-anchored')).toBe(true);
      plain();

      document.body.innerHTML = '<div role="menu" style="transform: translate(150px, 300px)"><button>Remind me later</button></div>';
      const btn = document.querySelector('button') as HTMLElement;
      btn.scrollIntoView = () => undefined;
      const clear = highlight(['button', 'Remind me later']);
      expect(rings()).toHaveLength(1);
      const anchoredOne = first;
      const ring = rings()[0] as HTMLElement;
      // A new ring: the anchored one goes on being painted shifted by the scroll, whatever its styles say.
      expect(anchoredOne).not.toBeNull();
      expect(ring).not.toBe(anchoredOne);
      expect([ring.style.left, ring.style.top, ring.style.width]).toEqual(['154px', '314px', '112px']);
      expect(ring.hasAttribute('data-highlight-anchored')).toBe(false);
      expect(ring.style.cssText).not.toContain('anchor');
      expect(ring.style.display).toBe('block');
      expect(btn.style.getPropertyValue('anchor-name')).toBe('');
      clear();
      expect(rings()).toHaveLength(0);
    } finally {
      (globalThis as { CSS?: unknown }).CSS = real;
      HTMLElement.prototype.getBoundingClientRect = realRect;
    }
  });

  it('never writes into a rich text editor: words being edited anchor on the box that holds the editor (2026-12-19)', () => {
    const real = globalThis.CSS;
    (globalThis as { CSS?: unknown }).CSS = { supports: () => true };
    try {
      document.body.innerHTML = '<main><div id="box"><div contenteditable="true" role="textbox"><p>This month brought a new plan</p></div></div></main>';
      const p = document.querySelector('p') as HTMLElement;
      p.getBoundingClientRect = () => ({ left: 10, top: 40, width: 100, height: 30, right: 110, bottom: 70, x: 10, y: 40, toJSON: () => ({}) }) as DOMRect;
      p.scrollIntoView = () => undefined;
      const clear = highlight(['text', 'This month brought a new plan']);
      expect(p.style.getPropertyValue('anchor-name')).toBe('');
      expect((document.querySelector('[contenteditable]') as HTMLElement).style.getPropertyValue('anchor-name')).toBe('');
      expect((document.getElementById('box') as HTMLElement).style.getPropertyValue('anchor-name')).toMatch(/^--qa-hl-\d+$/);
      clear();
      expect((document.getElementById('box') as HTMLElement).style.getPropertyValue('anchor-name')).toBe('');
    } finally {
      (globalThis as { CSS?: unknown }).CSS = real;
    }
  });
});

describe('highlight all (a block of picks)', () => {
  it('rings every pick, each found inside its own in', () => {
    document.body.innerHTML = '<main><section aria-label="Documents"><p>Documents</p><button>Remove</button></section>'
      + '<section aria-label="Notes"><p>Notes</p><button>Remove</button></section><input aria-label="Amount" /></main>';
    const items = highlightItems([
      { target: ['button', 'Remove'], within_target: ['region', 'Notes'] },
      { target: ['textbox', 'Amount'] },
    ]);
    expect(items).toHaveLength(2);
    const clear = highlightMany(items);
    expect(rings()).toHaveLength(2);
    clear();
    expect(rings()).toHaveLength(0);
  });

  it('as a step: passes when any pick is there, names the missing, fails only when none is', async () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<main><button>Save</button></main>';
    const some = runTabStep(step(1, 'highlight', { all: true, ms: 300, targets: [{ target: ['button', 'Save'] }, { target: ['button', 'Gone'] }] }), ctx);
    await vi.advanceTimersByTimeAsync(300);
    const out = await some;
    expect(out.status).toBe('passed');
    expect(out.evidence?.not_on_the_page).toEqual(['button "Gone"']);

    const none = runTabStep(step(2, 'highlight', { all: true, ms: 300, targets: [{ target: ['button', 'Gone'] }] }), ctx);
    await vi.advanceTimersByTimeAsync(300);
    expect((await none).status).toBe('failed');
  });

  it('a spotlight dims the page once, around the first pick only', () => {
    document.body.innerHTML = '<main><button>A</button><button>B</button></main>';
    const clear = highlightMany(highlightItems([{ target: ['button', 'A'] }, { target: ['button', 'B'] }]), 'spotlight');
    expect(rings().map((r) => r.getAttribute('data-highlight-kind'))).toEqual(['spotlight', 'ring']);
    clear();
    expect(shown()).toHaveLength(0);
  });
});

describe('while', () => {
  const whileSay = step(1, 'while', { op: { verb: 'say', args: { caption: 'The client pays', detail: 'Watch the total.' } } });

  it('a while say is a caption the demo stops at, read alongside its steps', () => {
    expect(demoWaits(whileSay)).toBe(true);
    expect(captionOf(whileSay, 1)).toMatchObject({ caption: 'The client pays', detail: 'Watch the total.', alongside: true });
    expect(captionCount([whileSay, step(2, 'click', { target: ['button', 'Pay'] }), step(3, 'end', { what: 'while' })])).toBe(1);
    expect(captionOf(step(4, 'while', { op: { verb: 'highlight', args: { target: ['region', 'Totals'] } } }), 4)).toBeNull();
  });

  it('while and end while are steps the tab takes and passes', async () => {
    expect((await runTabStep(whileSay, ctx)).evidence?.alongside).toBe('say');
    expect((await runTabStep(step(2, 'end', { what: 'while' }), ctx)).status).toBe('passed');
  });
});
