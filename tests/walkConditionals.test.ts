import { afterEach, describe, expect, it } from 'vitest';
import { flows, startsWindow } from '../src/qa/walk/autoplay';
import { runTabStep } from '../src/qa/walk/runner';
import type { Walk, WalkAdapter, WalkStep } from '../src/qa/walk/types';

/** qa-kit 0.60.0 (owner 2026-12-15): `if <expect body>` reads the page once and never fails the walk. */
const step = (line: number, verb: string, args: Record<string, unknown> = {}, engine: WalkStep['engine'] = 'tab'): WalkStep => ({ line, verb, args, engine, raw: `${verb} ${line}` });
const walkOf = (steps: WalkStep[]): Walk => ({ id: 'w', steps, cursor: 0, saved: {} }) as unknown as Walk;
const adapter = {} as unknown as WalkAdapter;

afterEach(() => {
  document.body.innerHTML = '';
});

describe('if', () => {
  it('holds when the page shows the words, and passes either way', async () => {
    document.body.innerHTML = '<main><p>Files you uploaded</p></main>';
    const yes = step(1, 'if', { what: 'text', words: 'Files you uploaded' });
    const held = await runTabStep(yes, { adapter, walk: walkOf([yes]), since: 0 });
    expect(held.status).toBe('passed');
    expect(held.evidence?.condition).toBe(true);

    const no = step(2, 'if', { what: 'text', words: 'Nothing here' });
    const missed = await runTabStep(no, { adapter, walk: walkOf([no]), since: 0 });
    expect(missed.status).toBe('passed');
    expect(missed.evidence?.condition).toBe(false);
    expect(String(missed.evidence?.did_not_hold ?? '')).not.toBe('');
  });

  it('reads not the same way as expect not', async () => {
    document.body.innerHTML = '<main><p>Files you uploaded</p></main>';
    const s = step(1, 'if', { what: 'text', words: 'Nothing here', negated: true });
    const out = await runTabStep(s, { adapter, walk: walkOf([s]), since: 0 });
    expect(out.evidence?.condition).toBe(true);
  });

  it('refuses a judged meaning check', async () => {
    const s = step(1, 'if', { what: 'says', claim: 'x' });
    expect((await runTabStep(s, { adapter, walk: walkOf([s]), since: 0 })).status).toBe('failed');
  });

  it('never waits for Next and never opens a new request window', () => {
    const steps = [step(1, 'goto', { path: '/' }), step(2, 'click', { target: ['button', 'A'] }), step(3, 'if', { what: 'text', words: 'x' })];
    expect(flows(steps, 2)).toBe(true);
    expect(startsWindow(steps[2]!)).toBe(false);
  });
});
