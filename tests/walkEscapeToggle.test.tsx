import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CARD_TOGGLED_KEY, WalkRuntime } from '../src/qa/walk/WalkRuntime';
import { writeAutoplay } from '../src/qa/walk/autoplay';
import type { Walk, WalkAdapter, WalkOutcome, WalkStep } from '../src/qa/walk/types';

const step = (line: number, verb: string, args: Record<string, unknown> = {}): WalkStep => ({ line, verb, args, engine: 'tab', raw: `${verb} ${line}` });

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.restoreAllMocks();
});

// Owner 2026-12-21: Escape "should toggle visibility and apply to all walk types". A TEST walk (not a demo), one step
// at a time, waiting for Next.
describe('Escape on a test walk', () => {
  function harness() {
    document.body.innerHTML = '<main><button id="pay">Pay now</button><div role="dialog"><input id="field" /></div></main>';
    let walk: Walk = {
      id: 'wt', unit_key: 'check:1', engine: 'tab', status: 'running', cursor: 0,
      steps: [step(1, 'goto', { path: '/' }), step(2, 'click', { target: ['button', 'Pay now'] })],
      acting_as: null, error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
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
      titleOf: () => 'A client pays',
      repair: vi.fn(async () => false),
    };
    return adapter;
  }

  it('hides and shows the walk card, stops on a double press, and leaves a page dialog its Escape', async () => {
    writeAutoplay(false);
    const adapter = harness();
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy(), { timeout: 3000 });

    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(2_000_000);
    // In a page dialog, Escape is the dialog's: the walk does nothing.
    fireEvent.keyDown(document.getElementById('field')!, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();

    nowSpy.mockReturnValue(2_010_000);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
    expect(document.querySelector('[data-walk-card-hidden]')).not.toBeNull();

    nowSpy.mockReturnValue(2_020_000);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy();

    nowSpy.mockReturnValue(2_020_500);
    fireEvent.keyDown(window, { key: 'Escape' });
    await waitFor(() => expect(adapter.stop).toHaveBeenCalledWith('wt'));
  });

  it('remembers a hidden card across a page load of the same walk, and forgets it for a new walk', async () => {
    writeAutoplay(false);
    const adapter = harness();
    const first = render(<WalkRuntime adapter={adapter} pollMs={30} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy(), { timeout: 3000 });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(window.sessionStorage.getItem(CARD_TOGGLED_KEY)).toBe('wt');
    first.unmount();

    // A demo switching person is a full page load: the runtime mounts again on the same walk.
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(document.querySelector('[data-walk-card-hidden]')).not.toBeNull(), { timeout: 3000 });
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();

    window.sessionStorage.setItem(CARD_TOGGLED_KEY, 'another-walk');
    cleanup();
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy(), { timeout: 3000 });
  });
});
