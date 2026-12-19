import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WalkRuntime } from '../src/qa/walk/WalkRuntime';
import type { NarrationReadinessStatus } from '../src/qa/narration/NarrationReadiness';
import type { Walk, WalkAdapter, WalkOutcome, WalkStep } from '../src/qa/walk/types';

const step = (line: number, verb: string, args: Record<string, unknown> = {}, engine: WalkStep['engine'] = 'tab'): WalkStep => ({ line, verb, args, engine, raw: `${verb} ${line}` });

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.restoreAllMocks();
});

/** Owner 2026-12-19: the narration and the people-and-data getting-ready screens are ONE screen. */
describe('a demo opens on one getting-ready screen', () => {
  const STEPS = [
    step(1, 'make', { what: 'user' }, 'server'),
    step(2, 'say', { caption: 'The client signs in', detail: null }),
    step(3, 'say', { caption: 'Their dashboard opens', detail: null }),
  ];

  function harness(ready: () => NarrationReadinessStatus) {
    let walk: Walk = {
      id: 'wr', unit_key: 'demo:1', engine: 'tab', status: 'running', cursor: 0, steps: STEPS, mode: 'demo',
      acting_as: null, error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
    };
    const finishSetup = () => {
      walk = { ...walk, cursor: 1, results: [{ idx: 0, status: 'passed', evidence: null, error: null }] };
    };
    const adapter: WalkAdapter = {
      live: vi.fn(async () => ({ walk: ['running', 'paused'].includes(walk.status) ? walk : null, writing: null })),
      record: vi.fn(async (_id, idx, outcome: WalkOutcome) => {
        walk = { ...walk, cursor: idx + 1, status: idx + 1 >= walk.steps.length ? 'passed' : 'running',
          results: [...walk.results, { idx, status: outcome.status, evidence: null, error: null }] };
        return walk;
      }),
      stop: vi.fn(async () => (walk = { ...walk, status: 'stopped' })),
      specimen: vi.fn(), navigate: vi.fn(), whoAmI: () => null, actAs: vi.fn(),
      titleOf: () => 'A client signs in',
      demoAutoplay: () => false,
      demoNarration: () => ({ kind: 'off' }),
      demoReadiness: vi.fn(async () => ready()),
    };
    return { adapter, finishSetup };
  }

  const status = (ready: boolean): NarrationReadinessStatus => ({
    voice: 'narrator_neutral', total: 2, ready: ready ? 2 : 0, rate: 0.5, ready_captions: 2, max_wait_seconds: 60,
    captions: [{ text: 'The client signs in', ready }, { text: 'Their dashboard opens', ready }],
  });

  it('shows the people and the narration together, and holds the first caption until both are ready', async () => {
    let voiced = false;
    const { adapter, finishSetup } = harness(() => status(voiced));
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });

    // Setup runs on the server: one screen, both rows getting ready, and no separate demo card.
    await waitFor(() => expect(screen.getByText('Getting the demo ready')).toBeTruthy());
    expect(screen.getByText('People and data')).toBeTruthy();
    expect(screen.getByText('Narration')).toBeTruthy();
    expect(screen.queryByText(/Setting up the people and data for this demo/)).toBeNull();

    // The people are made, the voice is not: still the one screen, the caption held.
    finishSetup();
    await waitFor(() => expect(screen.getByText(/Everyone in the demo is signed up/)).toBeTruthy(), { timeout: 3000 });
    // Held while the voice is behind: still the screen a beat later, asked again, and no caption card.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 600));
    });
    expect(screen.getByText('Getting the demo ready')).toBeTruthy();
    expect(screen.getByText('0 of 2 captions have their voice.')).toBeTruthy();
    expect(screen.queryByText(/step 1 of 2/)).toBeNull();
    expect(adapter.demoReadiness).toHaveBeenCalled();

    // The voice catches up: the demo starts at its first caption.
    voiced = true;
    await waitFor(() => expect(screen.queryByText('Getting the demo ready')).toBeNull(), { timeout: 4000 });
    await waitFor(() => expect(screen.getByText(/step 1 of 2/)).toBeTruthy());
  }, 15000);

  it('Start now never skips the setup: it starts once the people are made', async () => {
    const { adapter, finishSetup } = harness(() => status(false));
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    const start = await screen.findByRole('button', { name: 'Start as soon as it is set up' }, { timeout: 4000 });
    fireEvent.click(start);
    expect(screen.getByText('Getting the demo ready')).toBeTruthy();

    finishSetup();
    await waitFor(() => expect(screen.getByText(/step 1 of 2/)).toBeTruthy(), { timeout: 4000 });
    // Past the screen once: a page load in the same run does not show it again.
    expect(window.sessionStorage.getItem('qa-demo:readied')).toBe('wr');
  }, 15000);

  it('holds before the first goto and never switches person until the screen lets go (owner 2026-12-19)', async () => {
    let voiced = false;
    let walk: Walk = {
      id: 'wg', unit_key: 'demo:2', engine: 'tab', status: 'running', cursor: 1, mode: 'demo',
      // The server already took its `as`: the run now acts as the client, the browser is still the admin.
      acting_as: 'client@example.com', error: null, saved: {}, finding_id: null,
      results: [{ idx: 0, status: 'passed', evidence: null, error: null }], started_at: null, ended_at: null,
      steps: [step(1, 'as', { who: 'client' }, 'server'), step(2, 'goto', { path: '/client/dashboard' }), step(3, 'say', { caption: 'Their dashboard opens', detail: null })],
    };
    const adapter: WalkAdapter = {
      live: vi.fn(async () => ({ walk, writing: null })),
      record: vi.fn(async () => walk),
      stop: vi.fn(async () => (walk = { ...walk, status: 'stopped' })),
      specimen: vi.fn(), navigate: vi.fn(), whoAmI: () => 'admin@example.com', actAs: vi.fn(),
      titleOf: () => 'A client asks to pay in instalments',
      demoAutoplay: () => false,
      demoNarration: () => ({ kind: 'off' }),
      demoReadiness: vi.fn(async () => ({
        voice: 'narrator_neutral', total: 1, ready: voiced ? 1 : 0, rate: 0.5, ready_captions: 1, max_wait_seconds: 60,
        captions: [{ text: 'Their dashboard opens', ready: voiced }],
      })),
    };
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(screen.getByText(/Everyone in the demo is signed up/)).toBeTruthy(), { timeout: 3000 });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 600));
    });
    // Held: still the admin, nothing opened, the screen up.
    expect(adapter.actAs).not.toHaveBeenCalled();
    expect(adapter.navigate).not.toHaveBeenCalled();
    expect(screen.getByText('Getting the demo ready')).toBeTruthy();

    voiced = true;
    await waitFor(() => expect(adapter.actAs).toHaveBeenCalledWith('client@example.com'), { timeout: 4000 });
  }, 15000);

  it('a failed check is asked again instead of starting the demo at once', async () => {
    let calls = 0;
    const { adapter, finishSetup } = harness(() => {
      calls++;
      if (calls < 3) throw new Error('switches still loading');
      return status(false);
    });
    finishSetup();
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(screen.getByText('0 of 2 captions have their voice.')).toBeTruthy(), { timeout: 8000 });
    expect(screen.getByText('Getting the demo ready')).toBeTruthy();
    expect(screen.queryByText(/step 1 of 2/)).toBeNull();
  }, 15000);

  it('null from demoReadiness (no studio voice) starts at once', async () => {
    const { adapter, finishSetup } = harness(() => status(false));
    adapter.demoReadiness = vi.fn(async () => null);
    finishSetup();
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(screen.getByText(/step 1 of 2/)).toBeTruthy(), { timeout: 4000 });
  }, 10000);

  it('a demo without demoReadiness keeps the setup on its card, as before', async () => {
    const { adapter } = harness(() => status(true));
    delete adapter.demoReadiness;
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(screen.getByText(/Setting up the people and data for this demo/)).toBeTruthy());
    expect(screen.queryByText('Getting the demo ready')).toBeNull();
  }, 10000);
});
