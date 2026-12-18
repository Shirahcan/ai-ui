import { afterEach, describe, expect, it, vi } from 'vitest';
import { captionCount, captionOf, demoWaits, highlight, highlightMany, highlightFor } from '../src/qa/walk/demo';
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
