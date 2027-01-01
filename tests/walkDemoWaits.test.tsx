import React from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WalkRuntime } from '../src/qa/walk/WalkRuntime';
import type { Walk, WalkAdapter, WalkOutcome, WalkStep } from '../src/qa/walk/types';

/**
 * Portify owner 2026-12-25: a video may leave out the loading after a press. The demo tab says when a wait for the page
 * begins and when the page has settled; the recorder, in another window, cuts between the two.
 */
const step = (line: number, verb: string, args: Record<string, unknown> = {}): WalkStep => ({ line, verb, args, engine: 'tab', raw: `${verb} ${line}` });

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.unstubAllGlobals();
});

describe('the waits a demo announces', () => {
  it('says waiting at a press and settled once the page is ready, and nothing for a step that keeps its wait', async () => {
    const heard: string[] = [];
    vi.stubGlobal('BroadcastChannel', class {
      onmessage = null;
      postMessage(m: { type: string; runId?: string; still?: boolean; away?: boolean }) {
        if (m.type === 'waiting' || m.type === 'settled') heard.push(`${m.type} ${m.runId}${m.still ? ' still' : ''}${m.away ? ' away' : ''}`);
      }
      close() {}
    });
    document.body.innerHTML = '<main><button>Open</button><button>Ask</button></main>';
    const steps = [
      step(1, 'click', { target: ['button', 'Open'] }),
      step(2, 'click', { target: ['button', 'Ask'], keep_wait: true }),
      step(3, 'wait_for', { target: ['button', 'Ask'] }),
      step(4, 'goto', { path: '/next' }),
    ];
    let walk: Walk = {
      id: 'wt', unit_key: 'demo:9', engine: 'tab', status: 'running', cursor: 0, steps, mode: 'demo',
      acting_as: null, error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
    };
    const at: number[] = [];
    const adapter: WalkAdapter = {
      live: vi.fn(async () => ({ walk: walk.status === 'running' ? walk : null, writing: null })),
      record: vi.fn(async (_id, idx, outcome: WalkOutcome) => {
        at.push(heard.filter((h) => h.startsWith('waiting')).length);
        walk = { ...walk, cursor: idx + 1, status: idx + 1 >= steps.length ? 'passed' : 'running',
          results: [...walk.results, { idx, status: outcome.status, evidence: null, error: null }] };
        return walk;
      }),
      stop: vi.fn(async () => (walk = { ...walk, status: 'stopped' })),
      specimen: vi.fn(), navigate: vi.fn((to: string) => window.history.pushState({}, '', to)), whoAmI: () => null, actAs: vi.fn(),
      titleOf: () => 'A client pays', demoMissing: vi.fn(async () => undefined), repair: vi.fn(async () => false),
      demoNarration: () => null,
    };
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(at).toHaveLength(4), { timeout: 12000 });
    const away = heard.map((h, i) => (h.endsWith(' away') ? i : -1)).filter((i) => i >= 0);
    expect(away.length, 'leaving the page says so').toBeGreaterThan(0);
    expect(heard.slice(0, away[0]).some((h) => h.endsWith(' still')), 'and only then, never at a press or a wait').toBe(true);
    const only = heard.filter((h) => h.endsWith(' still'));
    expect(only.length, 'the step that only waits says so').toBeGreaterThan(0);
    expect(heard.filter((h) => h.startsWith('waiting')).slice(0, at[1]).some((h) => h.endsWith(' still')), 'a press never does').toBe(false);

    const first = heard.indexOf('waiting wt');
    expect(first).toBeGreaterThanOrEqual(0);
    expect(heard.slice(first).includes('settled wt')).toBe(true);
    expect(at[1], 'the step that keeps its wait announced none').toBe(at[0]);
  }, 15000);

  it('never calls a page settled that is about to be loaded again', async () => {
    const heard: string[] = [];
    vi.stubGlobal('BroadcastChannel', class {
      onmessage = null;
      postMessage(m: { type: string }) { if (m.type === 'waiting' || m.type === 'settled') heard.push(m.type); }
      close() {}
    });
    document.body.innerHTML = '<main><p>Here</p></main>';
    const steps = [step(1, 'reload')];
    let walk: Walk = {
      id: 'wr', unit_key: 'demo:9', engine: 'tab', status: 'running', cursor: 0, steps, mode: 'demo',
      acting_as: null, error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
    };
    let recorded = false;
    const adapter: WalkAdapter = {
      live: vi.fn(async () => ({ walk: walk.status === 'running' ? walk : null, writing: null })),
      record: vi.fn(async (_id, idx, outcome: WalkOutcome) => {
        recorded = true;
        walk = { ...walk, cursor: idx + 1, status: 'passed', results: [{ idx, status: outcome.status, evidence: null, error: null }] };
        return walk;
      }),
      stop: vi.fn(async () => (walk = { ...walk, status: 'stopped' })),
      specimen: vi.fn(), navigate: vi.fn(), whoAmI: () => null, actAs: vi.fn(),
      titleOf: () => 'A client pays', demoMissing: vi.fn(async () => undefined), repair: vi.fn(async () => false),
      demoNarration: () => null,
    };
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(recorded).toBe(true), { timeout: 12000 });
    expect(heard.at(-1), 'the next page says it').toBe('waiting');
  }, 15000);
});
