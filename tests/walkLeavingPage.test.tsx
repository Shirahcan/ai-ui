import React from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { WalkRuntime } from '../src/qa/walk/WalkRuntime';
import type { Walk, WalkAdapter } from '../src/qa/walk/types';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  document.body.innerHTML = '';
});

// Portify 2027-01-01: a slow site had not answered yet when the next step was taken on the page that was leaving, and a
// demo's video showed "I could not find ..." on it.
it('takes no step on a page that was told to load another address', async () => {
  const main = document.body.appendChild(document.createElement('main'));
  main.innerHTML = '<h2>The old page</h2><button>Next</button>';
  const pressed = vi.fn();
  main.querySelector('button')!.addEventListener('click', pressed);
  let walk: Walk = {
    id: 'w-leaving', unit_key: 'behaviour:x', engine: 'tab', status: 'running', cursor: 0,
    steps: [
      { line: 1, verb: 'goto', args: { path: `${window.location.pathname}?sub=documents` }, engine: 'tab', raw: 'goto' },
      { line: 2, verb: 'click', args: { target: ['button', 'Next'] }, engine: 'tab', raw: 'click button "Next"' },
    ],
    acting_as: 'maria@example.com', error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
  };
  const record = vi.fn(async (_id: string, idx: number) => (walk = { ...walk, cursor: idx + 1 }));
  const live = vi.fn(async () => ({ walk, writing: null }));
  const adapter = {
    live, record, stop: vi.fn(), specimen: vi.fn(), navigate: vi.fn(), whoAmI: () => 'maria@example.com', actAs: vi.fn(),
  } as unknown as WalkAdapter;
  await act(async () => {
    render(<WalkRuntime adapter={adapter} pollMs={30} />);
  });
  await waitFor(() => expect(record).toHaveBeenCalledTimes(1), { timeout: 5000 });
  const asked = live.mock.calls.length;
  // The browser of this test never makes the load, so the old page stays: many rounds pass and it is left alone.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 1500));
  });
  expect(pressed).not.toHaveBeenCalled();
  expect(record).toHaveBeenCalledTimes(1);
  expect(live.mock.calls.length).toBe(asked);
}, 15000);
