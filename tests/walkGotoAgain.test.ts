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

  it('fails once, naming where the app went, when a goto it already sent twice lands elsewhere (Portify 2026-12-09: an hour-long redirect loop)', async () => {
    let navigated = 0;
    const adapter = { navigate: () => { navigated += 1; } } as unknown as WalkAdapter;
    const billing = [step(1, 'goto', { path: '/consultant/settings/billing' })];
    // The runtime on the page the app redirected to takes the same step again: this goto already sent the browser twice.
    window.sessionStorage.setItem('qa-walk-goto:w:0', '2');
    const out = await runTabStep(billing[0]!, { adapter, walk: walkAt(billing, 0), since: 0 });
    expect(out.status).toBe('failed');
    expect(out.evidence).toMatchObject({ wanted: '/consultant/settings/billing', at: '/', redirected: true });
    expect(out.error).toContain('the app sent the browser to / instead');
    expect(navigated).toBe(0);
    expect(window.sessionStorage.getItem('qa-walk-goto:w:0')).toBeNull();
  });

  it('sends a goto again when a landing an earlier step started overtook its first send (Portify 2026-12-15: as {case}.consultant landed on the dashboard)', async () => {
    let navigated = 0;
    const adapter = {
      navigate: (p: string) => {
        navigated += 1;
        window.history.pushState({}, '', p);
      },
    } as unknown as WalkAdapter;
    const open = [step(1, 'goto', { path: '/consultant/cases/c1' })];
    // Sent once, then the account switch's own load put the browser on the dashboard.
    window.history.pushState({}, '', '/consultant/dashboard');
    window.sessionStorage.setItem('qa-walk-goto:w:0', '1');
    const out = await runTabStep(open[0]!, { adapter, walk: walkAt(open, 0), since: 0 });
    expect(navigated).toBe(1);
    expect(out.status).toBe('passed');
    expect(out.evidence).toMatchObject({ opened: '/consultant/cases/c1' });
    expect(window.sessionStorage.getItem('qa-walk-goto:w:0')).toBeNull();
    window.history.pushState({}, '', '/');
  });

  it('forgets a sent goto once the browser is on its page', async () => {
    const adapter = { navigate: () => undefined } as unknown as WalkAdapter;
    window.sessionStorage.setItem('qa-walk-goto:w:0', '1');
    await runTabStep(steps[0]!, { adapter, walk: walkAt(steps, 0), since: 0 });
    expect(window.sessionStorage.getItem('qa-walk-goto:w:0')).toBeNull();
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

  it('leaves the view behind when the same page is asked for without a query (Portify 2026-12-29: /list?view=before, then goto /list)', async () => {
    const adapter = { navigate: () => undefined } as unknown as WalkAdapter;
    window.history.pushState({}, '', '/?view=before');
    const plain = await runTabStep(steps[0]!, { adapter, walk: walkAt(steps, 0), since: 0 });
    expect(plain.evidence).toMatchObject({ reloaded: true, load: '/' });

    // The app put the query there itself while this very goto was arriving: that is the page asked for.
    window.sessionStorage.setItem('qa-walk-goto:w:0', '1');
    const added = await runTabStep(steps[0]!, { adapter, walk: walkAt(steps, 0), since: 0 });
    expect(added.status).toBe('passed');
    expect(added.evidence?.reloaded).toBeUndefined();
    window.history.pushState({}, '', '/');
  });
});
