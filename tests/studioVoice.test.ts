import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readWithStudioVoice, sentencesFor, studioSpeaks, FIRST_CLIP_WAIT_MS, type StudioVoice } from '../src/speech/studioVoice';

/** An Audio that "plays" instantly and records what it played. */
const played: string[] = [];
class FakeAudio {
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public src: string) {}
  play() {
    played.push(this.src);
    queueMicrotask(() => this.onended?.());
    return Promise.resolve();
  }
  pause() {}
}

/** A server reading: `made` decides which clips exist; `failed` which never will. */
function server(sentences: string[], made: () => number[], failed: () => number[] = () => []) {
  const voice = {
    start: vi.fn(async () => ({ id: 'r1', sentences })),
    poll: vi.fn(async () => ({ status: 'making' as const, ready: made(), failed: failed() })),
    fetchClip: vi.fn(async (_id: string, i: number) => new Blob([sentences[i] ?? ''])),
    stop: vi.fn(),
  };
  return voice satisfies StudioVoice;
}

describe('reading aloud in the studio voice, streamed by polling (owner 2026-12-19)', () => {
  beforeEach(() => {
    played.length = 0;
    vi.stubGlobal('Audio', FakeAudio);
    let n = 0;
    // jsdom has no object URLs.
    Object.assign(URL, { createObjectURL: () => `blob:${++n}`, revokeObjectURL: () => {} });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('splits into sentences and breaks a long one at a comma', () => {
    expect(sentencesFor('Your permit is ready. Bring your passport! Any questions?')).toEqual([
      'Your permit is ready.', 'Bring your passport!', 'Any questions?',
    ]);
    // A line break ends a sentence, without doubling a mark (the server's Readings::sentencesFor, same words).
    expect(sentencesFor('Due on the 15th!\nAsk me\nanything')).toEqual(['Due on the 15th!', 'Ask me.', 'anything']);
    const long = `${'word '.repeat(40)}, ${'more '.repeat(40)}end.`;
    expect(sentencesFor(long).every((s) => s.length <= 240)).toBe(true);
  });

  it('speaks only its languages', () => {
    const voice = server(['x'], () => []);
    expect(studioSpeaks(voice, 'en-CA')).toBe(true);
    expect(studioSpeaks(voice, 'fr-CA')).toBe(false);
    expect(studioSpeaks({ ...voice, languages: ['en', 'fr'] }, 'fr-CA')).toBe(true);
    expect(studioSpeaks(undefined, 'en')).toBe(false);
  });

  it('sends the whole answer ONCE and plays every clip in the studio voice', async () => {
    const voice = server(['One here.', 'Two here.', 'Three here.'], () => [0, 1, 2]);
    const browserSaid: string[] = [];
    const onEnd = vi.fn();
    readWithStudioVoice('One here. Two here. Three here.', voice, { onEnd, browserSay: async (s) => { browserSaid.push(s); } });

    await vi.waitFor(() => expect(onEnd).toHaveBeenCalledTimes(1));
    expect(voice.start).toHaveBeenCalledTimes(1);
    expect(played).toHaveLength(3);
    expect(browserSaid).toEqual([]);
  });

  it('one voice per answer: a first clip not ready in time means the browser reads ALL of it, and the server stops', async () => {
    vi.useFakeTimers();
    const voice = server(['First sentence.', 'Second one.'], () => []);
    const browserSaid: string[] = [];
    const onEnd = vi.fn();
    readWithStudioVoice('First sentence. Second one.', voice, { onEnd, browserSay: async (s) => { browserSaid.push(s); } });

    await vi.advanceTimersByTimeAsync(FIRST_CLIP_WAIT_MS + 1000);
    await vi.waitFor(() => expect(onEnd).toHaveBeenCalled());
    expect(browserSaid).toEqual(['First sentence.', 'Second one.']);
    expect(played).toHaveLength(0);
    expect(voice.stop).toHaveBeenCalledWith('r1');
  });

  it("waits the product's longer allowance before the browser takes over (1.163: the test box waits 15 s)", async () => {
    vi.useFakeTimers();
    let ready: number[] = [];
    const voice = server(['Slow box.'], () => ready);
    const browserSaid: string[] = [];
    const onEnd = vi.fn();
    readWithStudioVoice('Slow box.', voice, { firstClipWaitMs: 15000, onEnd, browserSay: async (s) => { browserSaid.push(s); } });

    // Past the default 10 s the studio voice is still awaited; the clip lands at 13 s and plays.
    await vi.advanceTimersByTimeAsync(13000);
    expect(voice.stop).not.toHaveBeenCalled();
    ready = [0];
    await vi.advanceTimersByTimeAsync(1500);
    await vi.waitFor(() => expect(onEnd).toHaveBeenCalled());
    expect(browserSaid).toEqual([]);
    expect(played).toHaveLength(1);
  });

  it('a later clip that fails hands the REST to the browser, switching voice once only', async () => {
    const voice = server(['A one.', 'B two.', 'C three.'], () => [0], () => [1]);
    const browserSaid: string[] = [];
    const onEnd = vi.fn();
    readWithStudioVoice('A one. B two. C three.', voice, { onEnd, browserSay: async (s) => { browserSaid.push(s); } });

    await vi.waitFor(() => expect(onEnd).toHaveBeenCalledTimes(1));
    expect(played).toHaveLength(1);
    expect(browserSaid).toEqual(['B two.', 'C three.']);
  });

  it('a server that never answers: the browser reads it', async () => {
    vi.useFakeTimers();
    const voice: StudioVoice = { start: () => new Promise(() => {}), poll: vi.fn(), fetchClip: vi.fn() };
    const browserSaid: string[] = [];
    const onEnd = vi.fn();
    readWithStudioVoice('Only this.', voice, { onEnd, browserSay: async (s) => { browserSaid.push(s); } });
    await vi.advanceTimersByTimeAsync(FIRST_CLIP_WAIT_MS + 10);
    await vi.waitFor(() => expect(onEnd).toHaveBeenCalled());
    expect(browserSaid).toEqual(['Only this.']);
  });

  it('stops at once and ends once', async () => {
    const onEnd = vi.fn();
    const reading = readWithStudioVoice('A. B. C.', server(['A.'], () => []), { onEnd, browserSay: async () => {} });
    reading.stop();
    reading.stop();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});
