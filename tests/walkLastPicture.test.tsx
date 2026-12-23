import React from 'react';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

vi.mock('../src/qa/walk/shot', () => ({ shoot: vi.fn(async () => new Blob(['jpeg-bytes'], { type: 'image/jpeg' })) }));

import { WalkRuntime } from '../src/qa/walk/WalkRuntime';
import type { Walk, WalkAdapter } from '../src/qa/walk/types';

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  document.body.innerHTML = '';
});

const run = async (screenshot: WalkAdapter['screenshot'], said: string[]) => {
  document.body.innerHTML = '<main><h2>Payment</h2></main>';
  let walk: Walk = {
    id: `w-${said.length}-${Math.random()}`, unit_key: 'behaviour:x', engine: 'tab', status: 'running', cursor: 0,
    steps: [{ line: 1, verb: 'expect', args: { what: 'text', words: 'Payment' }, engine: 'tab', raw: 'expect text "Payment"' }],
    acting_as: 'maria@example.com', error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
  };
  const adapter: WalkAdapter = {
    live: vi.fn(async () => ({ walk: walk.status === 'running' ? walk : null, writing: null })),
    record: vi.fn(async (_id, idx) => (walk = { ...walk, cursor: idx + 1, status: 'failed' })),
    stop: vi.fn(), specimen: vi.fn(), navigate: vi.fn(), whoAmI: () => 'maria@example.com', actAs: vi.fn(), screenshot,
    leave: vi.fn(async () => void said.push('left')),
  };
  await act(async () => {
    render(<WalkRuntime adapter={adapter} pollMs={30} />);
  });
};

// Portify 2026-12-23: the tab left the test person first, so the picture of the step that failed was refused.
it('sends the last step\'s picture before the tab leaves the person', async () => {
  const said: string[] = [];
  await run(async () => {
    await new Promise((r) => setTimeout(r, 300));
    said.push('picture kept');
  }, said);
  await waitFor(() => expect(said).toEqual(['picture kept', 'left']), { timeout: 3000 });
});

it('leaves all the same when the picture never goes', async () => {
  const said: string[] = [];
  await run(() => new Promise(() => undefined), said);
  await waitFor(() => expect(said).toEqual(['left']), { timeout: 6000 });
}, 10000);
