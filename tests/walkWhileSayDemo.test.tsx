import React from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WalkRuntime } from '../src/qa/walk/WalkRuntime';
import type { Walk, WalkAdapter, WalkOutcome, WalkStep } from '../src/qa/walk/types';

/**
 * qa-kit 0.66.0 `while say` in a DEMO with autoplay on (2026-12-18, Lead's Growth demos): every while say stopped for
 * Next, its narration came before its steps, and end while then sat 20 to 30 s. Its own file, so the shared per-tab walk
 * loop starts clean.
 */
const step = (line: number, verb: string, args: Record<string, unknown> = {}): WalkStep => ({ line, verb, args, engine: 'tab', raw: `${verb} ${line}` });

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.restoreAllMocks();
});

describe('a while say in a demo with autoplay on', () => {
  it('is read WHILE its steps play, with no Next, and end while waits for the reading', async () => {
    document.body.innerHTML = '<main><button id="pay">Pay now</button><p id="msg"></p></main>';
    document.getElementById('pay')!.addEventListener('click', () => {
      document.getElementById('msg')!.textContent = 'Payment received';
    });
    const steps = [
      step(1, 'goto', { path: '/' }),
      step(2, 'while', { op: { verb: 'say', args: { caption: 'The client pays by card', detail: null } } }),
      step(3, 'click', { target: ['button', 'Pay now'] }),
      step(4, 'end', { what: 'while' }),
      step(5, 'expect', { what: 'text', words: 'Payment received' }),
    ];
    let walk: Walk = {
      id: 'ws', unit_key: 'demo:2', engine: 'tab', status: 'running', cursor: 0, steps, mode: 'demo',
      acting_as: null, error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
    };
    const records: number[] = [];
    const said: string[] = [];
    let finish: () => void = () => undefined;
    const adapter: WalkAdapter = {
      live: vi.fn(async () => ({ walk: ['running', 'paused'].includes(walk.status) ? walk : null, writing: null })),
      record: vi.fn(async (_id, idx, outcome: WalkOutcome) => {
        records.push(idx);
        walk = { ...walk, cursor: idx + 1, status: idx + 1 >= walk.steps.length ? 'passed' : 'running',
          results: [...walk.results, { idx, status: outcome.status, evidence: null, error: null }] };
        return walk;
      }),
      stop: vi.fn(async () => (walk = { ...walk, status: 'stopped' })),
      specimen: vi.fn(), navigate: vi.fn(), whoAmI: () => null, actAs: vi.fn(),
      titleOf: () => 'A client pays',
      demoMissing: vi.fn(async () => undefined),
      repair: vi.fn(async () => false),
      demoNarration: () => ({ kind: 'custom', say: (text: string) => { said.push(text); return new Promise<void>((r) => { finish = r; }); } }),
    };
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });

    try {
      // The click happens while the caption is still being read, and nobody pressed Next.
      await waitFor(() => expect(records).toEqual([0, 1, 2]), { timeout: 5000 });
      expect(said).toEqual(['The client pays by card']);
      expect(document.getElementById('msg')!.textContent).toBe('Payment received');
      // end while waits for the reading to end.
      await new Promise((r) => setTimeout(r, 200));
      expect(records).toEqual([0, 1, 2]);
    } finally {
      finish();
    }
    // Then the demo goes on by itself.
    await waitFor(() => expect(records).toEqual([0, 1, 2, 3, 4]), { timeout: 5000 });
  }, 15000);

  it('is read when it is the first thing on the page a change of person has just loaded', async () => {
    document.body.innerHTML = '<main><button id="pay">Pay now</button></main>';
    const steps = [
      step(1, 'as', { person: 'client' }),
      step(2, 'while', { op: { verb: 'say', args: { caption: 'It waits on her dashboard', detail: null } } }),
      step(3, 'click', { target: ['button', 'Pay now'] }),
      step(4, 'end', { what: 'while' }),
    ];
    let walk: Walk = {
      id: 'wp', unit_key: 'demo:3', engine: 'tab', status: 'running', cursor: 1, steps, mode: 'demo',
      acting_as: null, error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
    };
    const said: string[] = [];
    const adapter: WalkAdapter = {
      live: vi.fn(async () => ({ walk: walk.status === 'running' ? walk : null, writing: null })),
      record: vi.fn(async (_id, idx) => (walk = { ...walk, cursor: idx + 1, status: idx + 1 >= walk.steps.length ? 'passed' : 'running' })),
      stop: vi.fn(async () => (walk = { ...walk, status: 'stopped' })),
      specimen: vi.fn(), navigate: vi.fn(), whoAmI: () => null, actAs: vi.fn(),
      titleOf: () => 'A client pays',
      demoMissing: vi.fn(async () => undefined),
      repair: vi.fn(async () => false),
      demoNarration: () => ({ kind: 'custom', say: async (text: string) => void said.push(text) }),
    };
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });

    await waitFor(() => expect(walk.status).toBe('passed'), { timeout: 5000 });
    expect(said).toEqual(['It waits on her dashboard']);
  }, 15000);
});
