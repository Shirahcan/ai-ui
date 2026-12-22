import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { noteShift, SWAP_PAINT_MS } from '../src/qa/walk/checks';
import { expectTab } from '../src/qa/walk/expect';
import { runTabStep } from '../src/qa/walk/runner';
import type { Walk, WalkAdapter, WalkStep } from '../src/qa/walk/types';

/**
 * Portify 2026-12-22: a walk's `goto` from a case to Messages keeps the app's shell, whose sidebar folds as Messages
 * opens. That one page replacing another read as "the page jumped" (0.179). The count now starts once the page is up.
 */
const goto = (path: string): WalkStep => ({ line: 1, verb: 'goto', args: { path }, engine: 'tab', raw: `goto ${path}` });
const open = async (path: string, moveMs: number) => {
  const step = goto(path);
  const adapter = { navigate: (to: string) => void setTimeout(() => window.history.pushState({}, '', to), moveMs) } as unknown as WalkAdapter;
  return runTabStep(step, { adapter, walk: { id: `w${path}`, steps: [step], cursor: 0, saved: {} } as unknown as Walk, since: 0 });
};
const stable = (since: number) => expectTab({ what: 'stable' }, { walkId: 'w', since });

beforeEach(() => window.history.pushState({}, '', '/case'));
afterEach(() => window.history.pushState({}, '', '/'));

describe('expect stable after an in-app goto', () => {
  it('leaves out what moved as one page replaced the other, however long the move took, and says so', async () => {
    const since = Date.now();
    const out = await open('/messages', 700);
    expect(out.status).toBe('passed');
    noteShift(Date.now(), 0.179); // the sidebar folding in the new page's first paint

    const held = await stable(since);
    expect(held.status).toBe('passed');
    expect(held.evidence).toMatchObject({ layout_shift: 0, moved_as_the_page_opened: 0.179 });
  });

  it('still fails when the page moves after it has opened', async () => {
    const since = Date.now();
    await open('/messages', 0);
    noteShift(Date.now() + SWAP_PAINT_MS + 50, 0.179);

    const held = await stable(since);
    expect(held.status).toBe('failed');
    expect(held.evidence).toMatchObject({ layout_shift: 0.179 });
  });

  it('counts everything when the goto opened nothing new', async () => {
    const since = Date.now() + 5_000;
    await open('/case', 0);
    noteShift(since + 1, 0.12);

    expect((await stable(since)).status).toBe('failed');
  });
});
