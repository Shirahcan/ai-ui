import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WalkRuntime } from '../src/qa/walk/WalkRuntime';
import { demoBarShows } from '../src/qa/walk/DemoBar';
import { writeAutoplay } from '../src/qa/walk/autoplay';
import type { Walk, WalkAdapter, WalkStep } from '../src/qa/walk/types';

const step = (line: number, verb: string, args: Record<string, unknown> = {}): WalkStep => ({ line, verb, args, engine: 'tab', raw: `${verb} ${line}` });

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.restoreAllMocks();
});

// Owner 2026-12-21: "making the walk card hidden by default when walks (register, validation, flow, demo, etc) are
// launched". A product opts in with walkCardStartsHidden; without it nothing changes.
describe('walkCardStartsHidden', () => {
  let n = 0;
  function harness(startsHidden: boolean | undefined) {
    document.body.innerHTML = '<main><button id="pay">Pay now</button></main>';
    // Each test its own walk: a step left in flight by an earlier test must not hold this one.
    n += 1;
    const walk: Walk = {
      id: `wh${n}`, unit_key: 'check:1', engine: 'tab', status: 'running', cursor: 0,
      steps: [step(1, 'goto', { path: '/' }), step(2, 'click', { target: ['button', 'Pay now'] })],
      acting_as: null, error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
    };
    const adapter: WalkAdapter = {
      live: vi.fn(async () => ({ walk, writing: null })),
      // Never answers: the walk stays on its first step, so the card's state at launch is what is seen.
      record: vi.fn(() => new Promise<Walk>(() => {})),
      stop: vi.fn(async () => ({ ...walk, status: 'stopped' as const })),
      specimen: vi.fn(), navigate: vi.fn(), whoAmI: () => null, actAs: vi.fn(),
      titleOf: () => 'A client pays',
      repair: vi.fn(async () => false),
      ...(startsHidden === undefined ? {} : { walkCardStartsHidden: () => startsHidden }),
    };
    return adapter;
  }

  it('starts a self-playing walk hidden behind a pill, and the pill shows the card', async () => {
    writeAutoplay(true);
    const adapter = harness(true);
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(document.querySelector('[data-walk-card-pill]')).not.toBeNull(), { timeout: 3000 });
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
    expect(document.querySelector('[data-walk-card-hidden]')).not.toBeNull();

    fireEvent.click(document.querySelector('[data-walk-card-pill]')!);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy());
  });

  it('keeps the card shown for a walk waiting on Next (autoplay off)', async () => {
    writeAutoplay(false);
    const adapter = harness(true);
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Stop' })).toBeTruthy(), { timeout: 3000 });
    expect(document.querySelector('[data-walk-card-pill]')).toBeNull();
  });

  it('changes nothing for a product that does not opt in', async () => {
    writeAutoplay(true);
    const adapter = harness(undefined);
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(document.body.textContent).toContain('Porter is walking: A client pays'), { timeout: 3000 });
    expect(document.querySelector('[data-walk-card-hidden]')).toBeNull();
    expect(document.querySelector('[data-walk-card-pill]')).toBeNull();
  });

  it('hides a playing demo card at the start, shows it on Escape, and always on a missed step', () => {
    expect(demoBarShows({ phase: 'acting', startsHidden: true })).toBe(false);
    expect(demoBarShows({ phase: 'acting', startsHidden: true, toggled: true })).toBe(true);
    expect(demoBarShows({ phase: 'missing', startsHidden: true })).toBe(true);
    expect(demoBarShows({ phase: 'ended', startsHidden: true })).toBe(true);
    expect(demoBarShows({ phase: 'acting' })).toBe(true);
    expect(demoBarShows({ phase: 'acting', recording: true })).toBe(false);
  });
});
