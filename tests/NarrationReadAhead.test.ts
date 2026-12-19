import { describe, expect, it, vi } from 'vitest';
import { bufferReady, createClipSource, KEEP, NOT_YET_RETRY_MS } from '../src/qa/narration/clipSource';

describe('read-ahead clip source', () => {
  it('fetches the next two captions while one is read, and never asks twice', async () => {
    const asked: string[] = [];
    const src = createClipSource(async (t) => (asked.push(t), `u:${t}`));
    src.setOrder(['a', 'b', 'c', 'd']);
    expect(await src.clip('a')).toBe('u:a');
    await Promise.resolve();
    expect(asked.sort()).toEqual(['a', 'b', 'c']);
    expect(await src.clip('b')).toBe('u:b');
    expect(asked.filter((t) => t === 'b')).toHaveLength(1);
  });

  it('a "not yet" answer reads in the browser voice and is asked again later', async () => {
    vi.useFakeTimers();
    let made = false;
    const src = createClipSource(async () => (made ? 'u:x' : null));
    expect(await src.clip('x')).toBeNull();
    made = true;
    expect(await src.clip('x')).toBeNull();
    vi.advanceTimersByTime(NOT_YET_RETRY_MS + 1);
    expect(await src.clip('x')).toBe('u:x');
    vi.useRealTimers();
  });

  it('keeps only the most recent clips, so the oldest is fetched again', async () => {
    const asked: string[] = [];
    const src = createClipSource(async (t) => (asked.push(t), `u:${t}`));
    for (let i = 0; i <= KEEP; i++) await src.clip(String(i));
    await src.clip(String(KEEP));
    expect(asked.filter((t) => t === String(KEEP))).toHaveLength(1);
    await src.clip('0');
    expect(asked.filter((t) => t === '0')).toHaveLength(2);
  });
});

describe('the getting-ready buffer', () => {
  const c = (ready: boolean, ms = 5000) => ({ text: 'x', ready, duration_ms: ms });

  it('waits for the floor', () => {
    expect(bufferReady([c(true), c(false)], 0.1, 2)).toBe(false);
    expect(bufferReady([c(true), c(true), c(false)], 0.1, 2)).toBe(true);
  });

  it('starts only when every missing caption is made before it is reached', () => {
    // Two ready (5 s each) buy ~11.8 s; a missing 5 s caption at 2.5x takes 12.5 s: not yet.
    expect(bufferReady([c(true), c(true), c(false)], 2.5, 2)).toBe(false);
    // With three ready ahead (~17.7 s) it holds.
    expect(bufferReady([c(true), c(true), c(true), c(false)], 2.5, 2)).toBe(true);
    // Missing captions queue up: the second one waits for the first to be made.
    expect(bufferReady([c(true), c(true), c(true), c(false), c(false)], 2.5, 2)).toBe(false);
  });

  it('an all-ready demo starts at once', () => {
    expect(bufferReady([c(true), c(true)], 2.5, 2)).toBe(true);
    expect(bufferReady([], 2.5, 2)).toBe(true);
  });
});
