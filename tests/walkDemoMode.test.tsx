import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WalkRuntime } from '../src/qa/walk/WalkRuntime';
import { captionsUpTo } from '../src/qa/walk/demo';
import type { Walk, WalkAdapter, WalkOutcome, WalkStep } from '../src/qa/walk/types';

const step = (line: number, verb: string, args: Record<string, unknown> = {}, engine: WalkStep['engine'] = 'tab', raw = `${verb} ${line}`): WalkStep => ({ line, verb, args, engine, raw });

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  window.localStorage.clear();
  // The runtime remembers the steps it took per walk id ('wd' in every test): a later test must start clean.
  window.sessionStorage.clear();
  vi.restoreAllMocks();
});

/** A demo (Portify plan porter-walkthrough-demos 06a): captions wait for Next, Porter acts through to the next one. */
describe('WalkRuntime in demo mode', () => {
  function harness(steps: WalkStep[]) {
    document.body.innerHTML = '<main><button id="pay">Pay now</button><p id="msg"></p></main>';
    document.getElementById('pay')!.addEventListener('click', () => {
      document.getElementById('msg')!.textContent = 'Payment received';
    });
    let walk: Walk = {
      id: 'wd', unit_key: 'demo:1', engine: 'tab', status: 'running', cursor: 0, steps, mode: 'demo',
      acting_as: null, error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
    };
    const records: Array<[number, string]> = [];
    const adapter: WalkAdapter = {
      live: vi.fn(async () => ({ walk: ['running', 'paused'].includes(walk.status) ? walk : null, writing: null })),
      record: vi.fn(async (_id, idx, outcome: WalkOutcome) => {
        records.push([idx, outcome.status]);
        walk = { ...walk, cursor: idx + 1, status: idx + 1 >= walk.steps.length ? 'passed' : 'running',
          results: [...walk.results, { idx, status: outcome.status, evidence: null, error: null }] };
        return walk;
      }),
      stop: vi.fn(async () => (walk = { ...walk, status: 'stopped' })),
      specimen: vi.fn(), navigate: vi.fn(), whoAmI: () => null, actAs: vi.fn(),
      titleOf: () => 'A client pays',
      demoMissing: vi.fn(async () => undefined),
      repair: vi.fn(async () => false),
    };
    return { adapter, records };
  }

  const PAYS = [
    step(1, 'goto', { path: '/' }),
    step(2, 'say', { caption: 'The client pays by card', detail: 'Payment runs on a hosted page.', target: ['button', 'Pay now'] }),
    step(3, 'click', { target: ['button', 'Pay now'] }),
    step(4, 'expect', { what: 'text', words: 'Payment received' }),
    step(5, 'say', { caption: 'The payment is in', detail: null }),
    step(6, 'expect', { what: 'text', words: 'Payment received' }),
  ];

  it('shows a caption with its detail and ring, waits for Next, then acts through to the next caption', async () => {
    const { adapter, records } = harness(PAYS);
    // A presenter who drives it themselves (autoplay is the default since 2026-12-04).
    adapter.demoAutoplay = () => false;
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });

    // The goto settles the page first (plan walk-sync-journal 04a), so the caption comes a quiet beat later.
    await waitFor(() => expect(screen.getByText('The client pays by card')).toBeTruthy(), { timeout: 3000 });
    expect(screen.getByText('Payment runs on a hosted page.')).toBeTruthy();
    expect(screen.getByText(/step 1 of 2/)).toBeTruthy();
    await waitFor(() => expect(document.querySelector('[data-demo-highlight]')).not.toBeNull());
    expect(records).toEqual([[0, 'passed']]);

    // Next is pressable once the caption is waiting: the ring is drawn a beat before (a press then was ignored).
    await waitFor(() => expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    // The click settles before its check reads the page.
    await waitFor(() => expect(screen.getByText('The payment is in')).toBeTruthy(), { timeout: 5000 });
    expect(records.map((r) => r[0])).toEqual([0, 1, 2, 3]);
    expect(document.getElementById('msg')!.textContent).toBe('Payment received');

    // Back shows the earlier caption and never acts; Next returns.
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByText('The client pays by card')).toBeTruthy();
    expect(screen.getByText(/earlier, step 1 of 2/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('The payment is in')).toBeTruthy();
    expect(records.map((r) => r[0])).toEqual([0, 1, 2, 3]);

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(screen.getByText(/That is the end of the demo/)).toBeTruthy());
    // Its own waits allow 8 s: the click shows its ring for 0.7 s first (since 2026-12-18).
  }, 15000);

  it('a missing target pauses with what it could not find, never repairs, and Skip carries on', async () => {
    const steps = [step(1, 'say', { caption: 'Open the case' }), step(2, 'click', { target: ['button', 'Open case'] }), step(3, 'say', { caption: 'Done' }), step(4, 'expect', { what: 'text', words: 'Pay now' })];
    const { adapter, records } = harness(steps);
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(screen.getByText('Open the case')).toBeTruthy());
    vi.useFakeTimers({ shouldAdvanceTime: true });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(25000);
    });
    vi.useRealTimers();

    await waitFor(() => expect(screen.getByText(/I could not find .*Open case.* on this page/)).toBeTruthy());
    expect(adapter.repair).not.toHaveBeenCalled();
    expect(adapter.demoMissing).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Skip this step' }));
    await waitFor(() => expect(screen.getByText('Done')).toBeTruthy());
    expect(records).toContainEqual([1, 'skipped']);
  });

  it('a health check that does not hold never stops the viewer: recorded as not checked with what it found (owner 2026-12-19)', async () => {
    const steps = [
      step(1, 'say', { caption: 'The client pays' }),
      step(2, 'click', { target: ['button', 'Pay now'] }),
      step(3, 'expect', { what: 'page_healthy' }),
      step(4, 'say', { caption: 'Still going' }),
    ];
    const { adapter, records } = harness(steps);
    adapter.demoAutoplay = () => false;
    // The page breaks: an error screen shows, which page_healthy reports.
    document.getElementById('pay')!.addEventListener('click', () => {
      document.getElementById('msg')!.textContent = 'Something went wrong';
    });
    const outcomes: WalkOutcome[] = [];
    const record = adapter.record;
    adapter.record = vi.fn(async (id, idx, outcome: WalkOutcome) => {
      outcomes[idx] = outcome;
      return record(id, idx, outcome);
    });
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(screen.getByText('The client pays')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));

    await waitFor(() => expect(screen.getByText('Still going')).toBeTruthy(), { timeout: 8000 });
    expect(records).toContainEqual([2, 'not_checked']);
    expect(String(outcomes[2]!.evidence?.health_fault)).toMatch(/something went wrong/i);
    expect(screen.queryByText(/I stopped here/)).toBeNull();
    expect(adapter.demoMissing).not.toHaveBeenCalled();
  }, 15000);

  it('a recording reads each caption and moves on by itself when the narration ends', async () => {
    const { adapter, records } = harness(PAYS);
    const read: string[] = [];
    // The recorder speaks (custom): the demo moves on a breath after each caption's voice ends.
    adapter.demoNarration = () => ({ kind: 'custom', say: async (text: string) => { read.push(text); } });
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });

    await waitFor(() => expect(screen.getByText(/That is the end of the demo/)).toBeTruthy(), { timeout: 6000 });
    expect(read).toEqual(['The client pays by card. Payment runs on a hosted page.', 'The payment is in']);
    expect(records.map((r) => r[0])).toEqual([0, 1, 2, 3, 4, 5]);
  }, 10000);

  it('plays by itself by default: with nothing heard, each caption stays for its reading time, then the demo moves on', async () => {
    const { adapter, records } = harness(PAYS);
    // Nothing can be spoken here (no speech in the test browser): the demo paces itself by reading time instead.
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(screen.getByText('The client pays by card')).toBeTruthy());
    await new Promise((r) => setTimeout(r, 1500));
    // Still on the first caption well inside its reading time (only the opening goto is taken): a person gets to read it.
    expect(records.map((r) => r[0])).toEqual([0]);
    await waitFor(() => expect(screen.getByText(/That is the end of the demo/)).toBeTruthy(), { timeout: 12000 });
    expect(records.map((r) => r[0])).toEqual([0, 1, 2, 3, 4, 5]);
  }, 20000);

  it('rings what Porter is about to click while it acts between captions (2026-12-04)', async () => {
    // The caption names NO target, so any ring drawn comes from the click that follows it.
    const { adapter } = harness([
      step(1, 'goto', { path: '/' }),
      step(2, 'say', { caption: 'The client pays by card', detail: null }),
      step(3, 'click', { target: ['button', 'Pay now'] }),
      step(4, 'say', { caption: 'The payment is in', detail: null }),
    ]);
    adapter.demoAutoplay = () => false;
    const rung: string[] = [];
    const watch = new MutationObserver(() => {
      if (document.querySelector('[data-demo-highlight]')) rung.push('ring');
    });
    watch.observe(document.body, { childList: true });
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(screen.getByText('The client pays by card')).toBeTruthy());
    // Next is pressable once the caption is waiting (the opening steps may still be settling as it first shows).
    await waitFor(() => expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(screen.getByText('The payment is in')).toBeTruthy(), { timeout: 5000 });
    watch.disconnect();
    expect(rung.length).toBeGreaterThan(0);
  }, 10000);

  it('Stop ends the run through the adapter', async () => {
    const { adapter } = harness(PAYS);
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(screen.getByText('The client pays by card')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    await waitFor(() => expect(screen.getByText(/The demo was stopped/)).toBeTruthy());
    expect(adapter.stop).toHaveBeenCalledWith('wd');
  });

  // Owner 2026-12-21: "a shortcut/hotkey that can be readily used to terminate", "it should toggle visibility and apply
  // to all walk types".
  it('Escape hides and shows the card, and Escape twice stops the run', async () => {
    const { adapter } = harness(PAYS);
    adapter.demoAutoplay = () => false;
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(screen.getByText('The client pays by card')).toBeTruthy());

    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByText('The client pays by card')).toBeNull();
    expect(document.querySelector('[data-demo-bar-hidden]')).not.toBeNull();

    nowSpy.mockReturnValue(1_005_000);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByText('The client pays by card')).toBeTruthy();
    expect(adapter.stop).not.toHaveBeenCalled();

    nowSpy.mockReturnValue(1_005_400);
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(adapter.stop).toHaveBeenCalledWith('wd'));
  });

  it('leaves an Escape the page used (a dialog closing) alone', async () => {
    const { adapter } = harness(PAYS);
    adapter.demoAutoplay = () => false;
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(screen.getByText('The client pays by card')).toBeTruthy());
    const closesDialog = (e: KeyboardEvent) => e.preventDefault();
    document.addEventListener('keydown', closesDialog, { capture: true });

    fireEvent.keyDown(document.body, { key: 'Escape' });
    fireEvent.keyDown(document.body, { key: 'Escape' });

    document.removeEventListener('keydown', closesDialog, { capture: true });
    expect(screen.getByText('The client pays by card')).toBeTruthy();
    expect(adapter.stop).not.toHaveBeenCalled();
  });

  it('a walk\'s own press Escape neither hides the card nor stops the run', async () => {
    const { adapter } = harness([
      step(1, 'press', { key: 'Escape' }),
      step(2, 'press', { key: 'Escape' }),
      step(3, 'say', { caption: 'Still here', detail: null }),
    ]);
    adapter.demoAutoplay = () => false;
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });

    await waitFor(() => expect(screen.getByText('Still here')).toBeTruthy(), { timeout: 5000 });
    expect(adapter.stop).not.toHaveBeenCalled();
  }, 10000);

  it('lists the captions up to the cursor for Back', () => {
    expect(captionsUpTo(PAYS, 3).map((c) => c.caption)).toEqual(['The client pays by card']);
    expect(captionsUpTo(PAYS, 4).map((c) => c.caption)).toEqual(['The client pays by card', 'The payment is in']);
  });

  it('shows each scenario as its own stop, and names it on the captions inside it', async () => {
    const { adapter } = harness([
      step(1, 'scenario', { name: 'Paying in full', detail: 'One card payment.' }),
      step(2, 'say', { caption: 'The client pays by card', detail: null }),
      step(3, 'scenario', { name: 'Paying in instalments', detail: null }),
      step(4, 'say', { caption: 'The client picks three payments', detail: null }),
    ]);
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(screen.getByText('Paying in full')).toBeTruthy());
    expect(screen.getByText('Scenario 1 of 2')).toBeTruthy();
    expect(screen.getByText(/step 1 of 4/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(screen.getByText('The client pays by card')).toBeTruthy());
    expect(screen.getByText('Scenario 1 of 2: Paying in full')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(screen.getByText('Paying in instalments')).toBeTruthy());
    expect(screen.getByText('Scenario 2 of 2')).toBeTruthy();
    expect(captionsUpTo(
      [step(1, 'scenario', { name: 'A' }), step(2, 'say', { caption: 'x' }), step(3, 'scenario', { name: 'B' })], 2,
    ).map((c) => c.scenario?.index ?? 0)).toEqual([1, 0, 2]);
  });

  it('answers the viewer keys (right = Next, left = Back, Space = pause) and remembers the speed', async () => {
    const { adapter } = harness(PAYS);
    adapter.demoAutoplay = () => false;
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    // The goto settles the page first (plan walk-sync-journal 04a): the caption comes a quiet beat later.
    await waitFor(() => expect(screen.getByText('The client pays by card')).toBeTruthy(), { timeout: 3000 });
    await waitFor(() => expect((screen.getByRole('button', { name: 'Next' }) as HTMLButtonElement).disabled).toBe(false));

    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => expect(screen.getByText('The payment is in')).toBeTruthy(), { timeout: 4000 });
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    await waitFor(() => expect(screen.getByText(/earlier, step 1 of 2/)).toBeTruthy());
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    await waitFor(() => expect(screen.getByText('The payment is in')).toBeTruthy());

    fireEvent.keyDown(window, { key: ' ' });
    expect(screen.getByRole('button', { name: 'Resume' })).toBeTruthy();
    fireEvent.keyDown(window, { key: ' ' });
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();

    // Typing in a field is never a key press for the demo.
    const field = document.createElement('input');
    document.body.appendChild(field);
    fireEvent.keyDown(field, { key: ' ' });
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Speed 1x/ }));
    expect(screen.getByRole('button', { name: /^Speed 1\.5x/ })).toBeTruthy();
    expect(window.localStorage.getItem('qa-demo:speed')).toBe('1.5');
  });
});
