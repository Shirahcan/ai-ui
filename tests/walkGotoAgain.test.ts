import { describe, expect, it } from 'vitest';
import { changedBehindThePage, runTabStep } from '../src/qa/walk/runner';
import type { Walk, WalkAdapter, WalkStep } from '../src/qa/walk/types';

const step = (line: number, verb: string, args: Record<string, unknown> = {}, engine: WalkStep['engine'] = 'tab'): WalkStep => ({ line, verb, args, engine, raw: `${verb} ${line}` });

const walkAt = (steps: WalkStep[], cursor: number): Walk => ({ id: 'w', steps, cursor, saved: {} }) as unknown as Walk;

describe('goto the page the tab is already on', () => {
  const steps = [
    step(1, 'goto', { path: '/' }),
    step(2, 'expect', { what: 'text', words: 'Offer' }),
    step(3, 'pay', {}, 'server'),
    step(4, 'goto', { path: '/' }),
    step(5, 'goto', { path: '/' }),
  ];

  it('knows a server step ran since the tab last opened a page', () => {
    expect(changedBehindThePage(walkAt(steps, 1))).toBe(false);
    expect(changedBehindThePage(walkAt(steps, 3))).toBe(true);
    // The goto at line 4 opened the page afresh: nothing changed behind it since.
    expect(changedBehindThePage(walkAt(steps, 4))).toBe(false);
  });

  it('does not take a switch of person as a fresh page: the server may have switched there and back unseen (2026-12-07)', () => {
    // as admin, the admin's server steps, as client: the tab may never have left the client, so its journey is stale.
    const roundTrip = [
      step(1, 'goto', { path: '/j' }),
      step(2, 'as', { person: 'admin' }, 'both'),
      step(3, 'call', { method: 'POST', path: '/api/pay' }, 'server'),
      step(4, 'as', { person: 'client' }, 'both'),
      step(5, 'goto', { path: '/j' }),
    ];
    expect(changedBehindThePage(walkAt(roundTrip, 4))).toBe(true);
  });

  it('opens it again after a server step, and leaves it alone otherwise', async () => {
    const adapter = { navigate: () => undefined } as unknown as WalkAdapter;
    const again = await runTabStep(steps[3]!, { adapter, walk: walkAt(steps, 3), since: 0 });
    expect(again.status).toBe('passed');
    expect(again.evidence).toMatchObject({ reloaded: true });

    const stay = await runTabStep(steps[0]!, { adapter, walk: walkAt(steps, 0), since: 0 });
    expect(stay.evidence?.reloaded).toBeUndefined();
  });

  it('loads the same page with another query at that address (Portify 2026-12-08: ?payment=success never applied)', async () => {
    let navigated: string | null = null;
    const adapter = { navigate: (p: string) => { navigated = p; } } as unknown as WalkAdapter;
    const back = [step(1, 'goto', { path: '/' }), step(2, 'goto', { path: '/?payment=success' })];
    const out = await runTabStep(back[1]!, { adapter, walk: walkAt(back, 1), since: 0 });
    expect(out.status).toBe('passed');
    expect(out.evidence).toMatchObject({ reloaded: true, load: '/?payment=success' });
    expect(navigated).toBeNull();
  });
});
