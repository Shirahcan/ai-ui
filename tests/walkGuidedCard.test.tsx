import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/qa/walk/shot', () => ({
  shoot: vi.fn(async () => new Blob(['jpeg-bytes'], { type: 'image/jpeg' })),
}));

import { GuidedCard } from '../src/qa/walk/GuidedCard';
import type { Walk, WalkAdapter } from '../src/qa/walk/types';

const walk: Walk = {
  id: 'w-card', unit_key: 'k', engine: 'tab', status: 'guided', cursor: 1,
  steps: [{ line: 1, verb: 'goto', args: { path: '/' }, engine: 'tab', raw: 'goto /' }],
  acting_as: 'maria@example.com', error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
  guided: { title: 'Upload a passport', where: [], do: ['Upload the passport'], expect: ['It is listed'], files: [{ document: 'test:passport', label: 'Test passport' }] },
};

beforeEach(() => {
  Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:test-passport'), revokeObjectURL: vi.fn() });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function adapterWith(finishGuided: WalkAdapter['finishGuided']): WalkAdapter {
  return {
    live: vi.fn(), record: vi.fn(), stop: vi.fn(), navigate: vi.fn(), whoAmI: () => null, actAs: vi.fn(),
    specimen: vi.fn(async () => new File(['%PDF'], 'Test passport.pdf', { type: 'application/pdf' })),
    finishGuided,
  };
}

describe('GuidedCard', () => {
  it('makes each test file draggable onto the page, carrying the file itself', async () => {
    const adapter = adapterWith(vi.fn());
    await act(async () => {
      render(<GuidedCard walk={walk} adapter={adapter} title="Upload a passport" onEnded={vi.fn()} />);
    });
    const row = await waitFor(() => {
      const li = screen.getByText(/drag onto the page/).closest('li');
      expect(li?.getAttribute('draggable')).toBe('true');
      return li!;
    });
    expect(adapter.specimen).toHaveBeenCalledTimes(1);

    const added: File[] = [];
    const data: Record<string, string> = {};
    const dataTransfer = { effectAllowed: '', items: { add: (f: File) => added.push(f) }, setData: (k: string, v: string) => { data[k] = v; } };
    fireEvent.dragStart(row, { dataTransfer });
    expect(added.map((f) => f.name)).toEqual(['Test passport.pdf']);
    expect(data.DownloadURL).toBe('application/pdf:Test passport.pdf:blob:test-passport');
  });

  it('sends the attached picture with a failure, and never with a pass', async () => {
    const finishGuided = vi.fn(async () => ({ walk: { ...walk, status: 'failed' as const }, finding_id: 'f-9' }));
    const onEnded = vi.fn();
    await act(async () => {
      render(<GuidedCard walk={walk} adapter={adapterWith(finishGuided)} title="Upload a passport" onEnded={onEnded} />);
    });

    expect(screen.queryByRole('button', { name: 'Attach a screenshot' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Failed' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Attach a screenshot' }));
    });
    await waitFor(() => expect(screen.getByAltText('Your picture of the page')).toBeTruthy());
    fireEvent.change(screen.getByLabelText('What happened (needed)'), { target: { value: 'The upload spun forever.' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    });

    await waitFor(() => expect(finishGuided).toHaveBeenCalled());
    const args = finishGuided.mock.calls[0] as unknown[];
    expect(args.slice(0, 4)).toEqual(['w-card', 'failed', 'The upload spun forever.', []]);
    expect(String(args[4])).toMatch(/^data:image\/jpeg;base64,/);
    expect(onEnded).toHaveBeenCalledWith(expect.objectContaining({ status: 'failed' }), 'f-9');
  });
});
