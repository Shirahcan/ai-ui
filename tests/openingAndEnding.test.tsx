import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VideoPlayer, type PlayerSceneClock } from '../src/player';
import { WalkRuntime } from '../src/qa/walk/WalkRuntime';
import type { Walk, WalkAdapter, WalkOutcome, WalkStep } from '../src/qa/walk/types';

/**
 * A demo's opening and ending (owner 2026-12-22): animated scenes the PRODUCT draws, round a video and in a live run.
 * "The recorder shouldn't film them - the video player render them on-demand".
 */

const button = (name: string) => screen.getByRole('button', { name });

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('round a video', () => {
  const clocks = {} as Record<'Before' | 'After', PlayerSceneClock>;
  const scene = (name: 'Before' | 'After', duration: number) => ({ duration, render: (c: PlayerSceneClock) => { clocks[name] = c; return <p>{name}</p>; } });
  const OPENING = scene('Before', 4);
  const ENDING = scene('After', 6);

  function open(props: Partial<React.ComponentProps<typeof VideoPlayer>> = {}) {
    const { container } = render(<VideoPlayer src="/v.webm" label="The demo video" opening={OPENING} ending={ENDING} {...props} />);
    const el = container.querySelector('video')!;
    let paused = true;
    Object.defineProperty(el, 'paused', { configurable: true, get: () => paused });
    Object.defineProperty(el, 'duration', { configurable: true, value: 90 });
    el.play = vi.fn(async () => { paused = false; fireEvent.play(el); });
    el.pause = vi.fn(() => { if (!paused) { paused = true; fireEvent.pause(el); } });
    el.load = vi.fn();
    for (const a of container.querySelectorAll('audio')) { a.play = vi.fn(async () => undefined); a.pause = vi.fn(); a.load = vi.fn(); }
    fireEvent.loadedMetadata(el);
    return { container, el };
  }
  const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  const seekTo = (t: number) => {
    const bar = screen.getByRole('slider', { name: 'Seek' }) as HTMLInputElement;
    fireEvent.input(bar, { target: { value: String(t) } });
    act(() => { bar.dispatchEvent(new Event('change', { bubbles: true })); });
  };

  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance'] }));

  it('plays the opening, the video, then the ending, as one length', async () => {
    const { el } = open();
    expect(screen.getByText('0:00 / 1:40')).toBeTruthy();
    fireEvent.click(button('Play'));
    expect(screen.getByText('Before')).toBeTruthy();
    expect(el.play).not.toHaveBeenCalled();
    await wait(2000);
    expect(clocks.Before.time).toBeCloseTo(2, 0);
    await wait(2200);
    expect(el.play).toHaveBeenCalledOnce();
    // It fades over the first frames, then it is gone.
    expect(clocks.Before.leaving).toBe(true);
    await wait(1000);
    expect(screen.queryByText('Before')).toBeNull();

    el.currentTime = 90;
    fireEvent.pause(el);
    fireEvent.ended(el);
    expect(screen.getByText('After')).toBeTruthy();
    expect(button('Pause')).toBeTruthy();
    await wait(6200);
    expect(button('Replay')).toBeTruthy();
    fireEvent.click(button('Replay'));
    expect(screen.getByText('Before')).toBeTruthy();
    expect(el.currentTime).toBe(0);
  });

  it('fetches the video while the opening plays, and does not make it start over at the handover', async () => {
    const { el } = open();
    expect(el.preload).toBe('metadata');
    const seeks = vi.fn();
    Object.defineProperty(el, 'currentTime', { configurable: true, get: () => 0, set: seeks });
    fireEvent.click(button('Play'));
    expect(el.preload).toBe('auto');
    expect(el.load).toHaveBeenCalledOnce();
    await wait(4200);
    expect(el.play).toHaveBeenCalledOnce();
    expect(seeks).not.toHaveBeenCalled();
  });

  it('pauses in the opening and holds its place', async () => {
    open();
    fireEvent.click(button('Play'));
    await wait(1500);
    fireEvent.click(button('Pause'));
    const held = clocks.Before.time;
    await wait(5000);
    expect(clocks.Before.time).toBe(held);
    expect(clocks.Before.playing).toBe(false);
  });

  it('seeks into any part, and back to the opening from the end', async () => {
    const { el } = open();
    seekTo(50);
    expect(el.currentTime).toBe(46);
    await wait(1000);
    expect(screen.queryByText('Before')).toBeNull();
    seekTo(97);
    expect(clocks.After.time).toBeCloseTo(3);
    fireEvent.ended(el);
    seekTo(1);
    fireEvent.click(button('Play'));
    await wait(3500);
    // The video starts, rather than the ending following at once because the file was left at its end.
    expect(screen.queryByText('Before')).toBeTruthy();
    expect(clocks.Before.leaving).toBe(true);
    expect(el.currentTime).toBe(0);
    await wait(1000);
    expect(screen.queryByText('After')).toBeNull();
  });

  it('shows the poster until Play, and the opening already drawn when there is none', () => {
    open({ poster: '/p.png' });
    expect(screen.queryByText('Before')).toBeNull();
    cleanup();
    open();
    expect(clocks.Before).toMatchObject({ time: 4, playing: false });
  });

  it('is the plain player without them', () => {
    const { container, el } = open({ opening: null, ending: null });
    expect(container.querySelector('audio')).toBeNull();
    fireEvent.click(button('Play'));
    expect(el.play).toHaveBeenCalled();
    expect(screen.getByText('0:00 / 1:30')).toBeTruthy();
  });
});

describe('in a live demo', () => {
  const step = (line: number, verb: string, args: Record<string, unknown>): WalkStep => ({ line, verb, args, engine: 'tab', raw: `${verb} ${line}` });

  function run(steps: WalkStep[], more: Partial<WalkAdapter>) {
    document.body.innerHTML = '<main><p>The page</p></main>';
    let walk: Walk = { id: 'ws', unit_key: 'demo:1', engine: 'tab', status: 'running', cursor: 0, steps, mode: 'demo', acting_as: null, error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null };
    const adapter: WalkAdapter = {
      live: vi.fn(async () => ({ walk: walk.status === 'running' ? walk : null, writing: null })),
      record: vi.fn(async (_id, idx, outcome: WalkOutcome) => (walk = { ...walk, cursor: idx + 1, status: idx + 1 >= steps.length ? 'passed' : 'running', results: [...walk.results, { idx, status: outcome.status, evidence: null, error: null }] })),
      stop: vi.fn(async () => (walk = { ...walk, status: 'stopped' })),
      specimen: vi.fn(), navigate: vi.fn(), whoAmI: () => null, actAs: vi.fn(), demoAutoplay: () => false, ...more,
    };
    return act(async () => { render(<WalkRuntime adapter={adapter} pollMs={30} />); });
  }
  const STEPS = [step(1, 'say', { caption: 'Why this matters', detail: null, scene: { kind: 'opening' } }), step(2, 'say', { caption: 'Open the page', detail: null })];

  it('draws the scene while the demo is at it, then clears it', async () => {
    const demoScene = vi.fn((c, s) => <div data-testid="scene">{`${String(c.scene?.kind)} ${s.leaving ? 'leaving' : 'here'}`}</div>);
    await run(STEPS, { demoScene });
    await waitFor(() => expect(screen.getByTestId('scene').textContent).toBe('opening here'), { timeout: 3000 });
    // The card keeps its controls; the words are there for a screen reader only.
    expect(screen.getByText('Why this matters').closest('.sr-only')).not.toBeNull();
    await waitFor(() => expect((button('Next') as HTMLButtonElement).disabled).toBe(false));
    await act(async () => { fireEvent.click(button('Next')); });
    await waitFor(() => expect(screen.getByText('Open the page')).toBeTruthy(), { timeout: 3000 });
    await waitFor(() => expect(screen.queryByTestId('scene')).toBeNull(), { timeout: 3000 });
    fireEvent.click(button('Back'));
    expect(screen.getByTestId('scene').textContent).toBe('opening here');
  });

  it('an email the step before opened gives way to the ending', async () => {
    const demoEmails = vi.fn(async () => []);
    const demoEmail = vi.fn(async () => ({ id: '9', subject: 'Approved', to: 'a@b.test', html: '<p>Hi</p>', at: null }));
    const steps = [step(1, 'show', {}), step(2, 'say', { caption: 'All done', detail: null, scene: { kind: 'ending' } })];
    const at = (cursor: number): Walk => ({ id: 'ws', unit_key: 'demo:1', engine: 'tab', status: 'running', cursor, steps, mode: 'demo', acting_as: null, error: null, saved: {}, finding_id: null, results: [{ idx: 0, status: 'passed', evidence: { email_id: '9' }, error: null }], started_at: null, ended_at: null });
    const live = { live: async () => ({ walk: at(1), writing: null }), demoEmails, demoEmail } as unknown as Partial<WalkAdapter>;
    await run(steps, live);
    await waitFor(() => expect(demoEmail).toHaveBeenCalledWith('9'), { timeout: 3000 });
    cleanup();
    demoEmail.mockClear();
    await run(steps, { ...live, demoScene: () => <p>The ending</p> });
    await waitFor(() => expect(screen.getByText('The ending')).toBeTruthy(), { timeout: 3000 });
    expect(demoEmail).not.toHaveBeenCalled();
  });

  it('keeps an email through the captions about it, and puts it away once the demo has moved past it', async () => {
    const demoEmail = vi.fn(async () => ({ id: '9', subject: 'Your code', to: 'a@b.test', html: '<p>Hi</p>', text: null, at: null }));
    const steps = [step(1, 'show', {}), step(2, 'say', { caption: 'Here is the email' }), step(3, 'type', {}), step(4, 'say', { caption: 'Signed in' })];
    const passed = (idx: number) => ({ idx, status: 'passed' as const, evidence: idx === 0 ? { email_id: '9' } : null, error: null });
    const at = (cursor: number): Walk => ({ id: 'ws', unit_key: 'demo:1', engine: 'tab', status: 'running', cursor, steps, mode: 'demo', acting_as: null, error: null, saved: {}, finding_id: null, results: steps.slice(0, cursor).map((_, i) => passed(i)), started_at: null, ended_at: null });
    const live = (cursor: number) => ({ live: async () => ({ walk: at(cursor), writing: null }), demoEmails: async () => [], demoEmail }) as unknown as Partial<WalkAdapter>;
    await run(steps, live(1));
    await waitFor(() => expect(screen.getByTitle('Your code')).toBeTruthy(), { timeout: 3000 });
    cleanup();
    demoEmail.mockClear();
    await run(steps, live(3));
    await waitFor(() => expect(screen.getByText('Signed in')).toBeTruthy(), { timeout: 3000 });
    expect(screen.queryByTitle('Your code')).toBeNull();
    expect(demoEmail).not.toHaveBeenCalled();
  });

  it('waits for the tab to become its person, which reloads the page', async () => {
    const actAs = vi.fn(async () => undefined);
    const demoScene = vi.fn(() => <p>The opening</p>);
    const walk: Walk = { id: 'wp', unit_key: 'demo:1', engine: 'tab', status: 'running', cursor: 0, steps: STEPS, mode: 'demo', acting_as: 'client@b.test', error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null };
    await run(STEPS, { live: async () => ({ walk, writing: null }), actAs, demoScene } as unknown as Partial<WalkAdapter>);
    await waitFor(() => expect(actAs).toHaveBeenCalledWith('client@b.test'), { timeout: 3000 });
    expect(demoScene).not.toHaveBeenCalled();
  });

  it('Stop gives the tab back to whoever pressed Play', async () => {
    const leave = vi.fn(async () => undefined);
    await run(STEPS, { leave });
    await waitFor(() => expect(button('Stop')).toBeTruthy(), { timeout: 3000 });
    await act(async () => { fireEvent.click(button('Stop')); });
    await waitFor(() => expect(leave).toHaveBeenCalledTimes(1), { timeout: 3000 });
  });

  it('is an ordinary caption for a product that draws no scenes', async () => {
    await run(STEPS, {});
    await waitFor(() => expect(screen.getByText('Why this matters')).toBeTruthy(), { timeout: 3000 });
    expect(screen.getByText('Why this matters').closest('.sr-only')).toBeNull();
  });
});
