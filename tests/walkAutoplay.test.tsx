import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WalkRuntime } from '../src/qa/walk/WalkRuntime';
import { flows } from '../src/qa/walk/autoplay';
import type { Walk, WalkAdapter, WalkOutcome, WalkStep } from '../src/qa/walk/types';

const step = (line: number, verb: string, args: Record<string, unknown> = {}, engine: WalkStep['engine'] = 'tab', raw = `${verb} ${line}`): WalkStep => ({ line, verb, args, engine, raw });

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe('flows (which steps never wait for Next)', () => {
  const steps = [
    step(1, 'server', {}, 'server'),
    step(2, 'as', { person: 'x' }, 'both'),
    step(3, 'goto', { path: '/a' }),
    step(4, 'click', { target: ['button', 'Save'] }),
    step(5, 'expect', { what: 'text', words: 'Saved' }),
    step(6, 'expect', { what: 'visible', target: ['heading', 'Done'] }),
    step(7, 'goto', { path: '/b' }),
    step(8, 'expect', { what: 'text', words: 'Settled' }),
    step(9, 'expect', { what: 'toast', words: 'Updated' }),
    step(10, 'save', { name: 'x', value: 'path:2' }),
    step(11, 'wait_for', { target: ['button', 'Go'] }),
  ];

  it('lets setup, server steps, saves and time-sensitive checks run straight on', () => {
    expect([0, 1, 2].map((i) => flows(steps, i))).toEqual([true, true, true]); // the leading setup
    expect(flows(steps, 3)).toBe(false); // the first action waits
    expect(flows(steps, 4)).toBe(true); // what the click showed, straight away
    expect(flows(steps, 5)).toBe(true); // still the click's immediate result
    expect(flows(steps, 6)).toBe(false); // a goto after setup is a step a person watches
    expect(flows(steps, 7)).toBe(false); // a settled page after a goto can wait
    expect(flows(steps, 8)).toBe(true); // a toast is a moment
    expect(flows(steps, 9)).toBe(true); // bookkeeping
    expect(flows(steps, 10)).toBe(true); // waiting for something to appear
  });

  it('counts the server making data with a call as setup, so the page it opens next runs straight on', () => {
    const opening = [
      step(1, 'as', { person: 'x' }, 'both'),
      step(2, 'call', { method: 'POST', path: '/api/x' }, 'server'),
      step(3, 'expect', { what: 'request' }, 'server'),
      step(4, 'goto', { path: '/x' }),
      step(5, 'type', { target: ['textbox', 'Search'], value: 'v' }),
    ];
    expect([0, 1, 2, 3].map((i) => flows(opening, i))).toEqual([true, true, true, true]);
    expect(flows(opening, 4)).toBe(false);
  });

  it('takes `expect not console_errors` at once, as the moment it is (it parses as console_errors, negated)', () => {
    const settled = [
      step(1, 'goto', { path: '/a' }),
      step(2, 'click', { target: ['button', 'Save'] }),
      step(3, 'goto', { path: '/b' }),
      step(4, 'expect', { what: 'console_errors', negated: true }),
      step(5, 'expect', { what: 'text', words: 'Settled' }),
    ];
    expect(flows(settled, 3)).toBe(true);
    expect(flows(settled, 4)).toBe(false); // a state check after a goto still waits
  });
});

describe('WalkRuntime autoplay', () => {
  function harness() {
    document.body.innerHTML = '<main><button id="go">Go</button><p id="msg"></p></main>';
    document.getElementById('go')!.addEventListener('click', () => {
      document.getElementById('msg')!.textContent = 'Request sent';
    });
    let walk: Walk = {
      id: 'wa', unit_key: 'k', engine: 'tab', status: 'running', cursor: 0,
      steps: [
        step(1, 'goto', { path: '/' }),
        step(2, 'click', { target: ['button', 'Go'] }, 'tab', 'click button "Go"'),
        step(3, 'expect', { what: 'text', words: 'Request sent' }, 'tab', 'expect text "Request sent"'),
        step(4, 'click', { target: ['button', 'Go'] }, 'tab', 'click button "Go" again'),
      ],
      acting_as: null, error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
    };
    const records: number[] = [];
    const adapter: WalkAdapter = {
      live: vi.fn(async () => ({ walk: walk.status === 'running' ? walk : null, writing: null })),
      record: vi.fn(async (_id, idx, outcome: WalkOutcome) => {
        records.push(idx);
        walk = {
          ...walk, cursor: idx + 1, status: idx + 1 >= walk.steps.length ? 'passed' : 'running',
          results: [...walk.results, { idx, status: outcome.status, evidence: null, error: null }],
        };
        return walk;
      }),
      stop: vi.fn(), specimen: vi.fn(), navigate: vi.fn(), whoAmI: () => null, actAs: vi.fn(),
    };
    return { adapter, records };
  }

  it('with autoplay off, waits for Next before each action and takes the click\'s own check at once', async () => {
    window.localStorage.setItem('qa-walk:autoplay', 'off');
    const { adapter, records } = harness();
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });

    // The setup (goto) ran by itself; the first click waits.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Next' })).toBeTruthy());
    expect(records).toEqual([0]);
    expect(screen.getByRole('switch', { name: 'Autoplay' }).getAttribute('aria-checked')).toBe('false');

    // Next: the click, then its check straight away (no second Next), then it waits before the next click. The click
    // first shows its ring for 700 ms (every run since 2026-12-18), so the wait allows for it.
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(records).toEqual([0, 1, 2]), { timeout: 3000 });
    await waitFor(() => expect(screen.getByText(/Look at the page, then press Next/)).toBeTruthy());
    await new Promise((r) => setTimeout(r, 120));
    expect(records).toEqual([0, 1, 2]);

    // Autoplay back on: it carries on by itself and remembers the choice.
    fireEvent.click(screen.getByRole('switch', { name: 'Autoplay' }));
    await waitFor(() => expect(screen.getByText(/Passed\. It now counts as the developer pass/)).toBeTruthy(), { timeout: 5000 });
    expect(records).toEqual([0, 1, 2, 3]);
    expect(window.localStorage.getItem('qa-walk:autoplay')).toBe('on');
  });

  it('with autoplay on (the default), never waits', async () => {
    const { adapter, records } = harness();
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    // Every action settles the page before the next step (plan walk-sync-journal 04a): a quiet beat each.
    await waitFor(() => expect(screen.getByText(/Passed\. It now counts as the developer pass/)).toBeTruthy(), { timeout: 5000 });
    expect(records).toEqual([0, 1, 2, 3]);
    expect(screen.queryByRole('button', { name: 'Next' })).toBeNull();
  });
});
