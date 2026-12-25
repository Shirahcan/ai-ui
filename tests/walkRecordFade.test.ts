import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FADE_MS, fadingTrack } from '../src/qa/walk/recordFade';

/**
 * The recorder's fade between pages (Portify owner 2026-12-25), with the browser's frame APIs mocked. What a browser
 * really draws was checked in a real Chromium recording: red to blue in eight steps over a third of a second.
 */
describe('fadingTrack', () => {
  let shown: (frame: unknown) => void;
  let written: { page?: string; alphas?: number[] }[];
  let alphas: number[];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['performance', 'setInterval', 'clearInterval'] });
    written = [];
    alphas = [];
    const waiting: ((v: { value: unknown; done: boolean }) => void)[] = [];
    shown = (value) => waiting.shift()?.({ value, done: false });
    vi.stubGlobal('Worker', undefined);
    vi.stubGlobal('MediaStreamTrackProcessor', class {
      readable = { getReader: () => ({ read: () => new Promise((ok) => waiting.push(ok)), cancel: async () => undefined }) };
    });
    vi.stubGlobal('MediaStreamTrackGenerator', class {
      writable = { getWriter: () => ({ write: async (f: { page?: string }) => void written.push(f), close: async () => undefined }) };
    });
    vi.stubGlobal('VideoFrame', class {
      alphas = alphas.splice(0);
      close = () => undefined;
    });
    vi.stubGlobal('OffscreenCanvas', class {
      width = 2;
      height = 2;
      getContext = () => ({ globalAlpha: 1, drawImage(this: { globalAlpha: number }) { alphas.push(this.globalAlpha); } });
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const page = (name: string) => {
    const f = { page: name, displayWidth: 640, displayHeight: 400, timestamp: 0, close: () => undefined, clone: () => f };
    return f;
  };
  const show = async (name: string) => {
    shown(page(name));
    for (let i = 0; i < 5; i++) await Promise.resolve();
  };

  it('fades from the page that was pressed into the ready one, though the ready page stands still', async () => {
    const t = fadingTrack({} as MediaStreamTrack)!;
    await show('pressed');
    t.held();
    await show('ready');
    written.length = 0;
    t.released();
    await vi.advanceTimersByTimeAsync(FADE_MS + 100);

    const old = written.map((f) => f.alphas?.[1] ?? 0);
    expect(old[0]).toBe(1);
    expect(old.at(-1), 'only the ready page is left').toBe(0);
    expect(old).toEqual([...old].sort((a, b) => b - a));
    const drawn = written.length;
    await vi.advanceTimersByTimeAsync(500);
    expect(written.length, 'nothing more is drawn once it is over').toBe(drawn);
    t.stop();
  });

  it('with no fade, puts the ready page in the video at once', async () => {
    const t = fadingTrack({} as MediaStreamTrack, 0)!;
    await show('pressed');
    t.held();
    await show('ready');
    written.length = 0;
    t.released();
    expect(written.map((f) => f.alphas)).toEqual([[1]]);
    t.stop();
  });

  it('is not offered where the browser cannot', () => {
    vi.stubGlobal('MediaStreamTrackGenerator', undefined);
    expect(fadingTrack({} as MediaStreamTrack)).toBeNull();
  });
});
