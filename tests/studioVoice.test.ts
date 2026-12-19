import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readWithStudioVoice, sentencesFor, studioSpeaks, FIRST_CLIP_WAIT_MS } from '../src/speech/studioVoice';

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

describe('reading aloud in the studio voice', () => {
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
    const long = `${'word '.repeat(40)}, ${'more '.repeat(40)}end.`;
    expect(sentencesFor(long).every((s) => s.length <= 240)).toBe(true);
  });

  it('speaks only its languages', () => {
    const voice = { fetchClip: async () => new Blob(['x']) };
    expect(studioSpeaks(voice, 'en-CA')).toBe(true);
    expect(studioSpeaks(voice, 'fr-CA')).toBe(false);
    expect(studioSpeaks({ ...voice, languages: ['en', 'fr'] }, 'fr-CA')).toBe(true);
    expect(studioSpeaks(undefined, 'en')).toBe(false);
  });

  it('plays each clip in order, and a failed clip is read by the browser instead', async () => {
    const fetchClip = vi.fn(async (s: string) => {
      if (s.startsWith('Two')) throw new Error('voice server down');
      return new Blob([s]);
    });
    const browserSaid: string[] = [];
    const onEnd = vi.fn();
    readWithStudioVoice('One here. Two here. Three here.', { fetchClip }, {
      onEnd, browserSay: async (s) => { browserSaid.push(s); },
    });

    await vi.waitFor(() => expect(onEnd).toHaveBeenCalledTimes(1));
    expect(played).toHaveLength(2);
    expect(browserSaid).toEqual(['Two here.']);
  });

  it('does not wait on a slow server: a late first clip is read by the browser', async () => {
    vi.useFakeTimers();
    const fetchClip = vi.fn((s: string) => (s.startsWith('First') ? new Promise<Blob>(() => {}) : Promise.resolve(new Blob([s]))));
    const browserSaid: string[] = [];
    const onEnd = vi.fn();
    readWithStudioVoice('First sentence. Second one.', { fetchClip }, { onEnd, browserSay: async (s) => { browserSaid.push(s); } });

    await vi.advanceTimersByTimeAsync(FIRST_CLIP_WAIT_MS + 10);
    await vi.waitFor(() => expect(onEnd).toHaveBeenCalled());
    expect(browserSaid).toEqual(['First sentence.']);
    expect(played).toHaveLength(1);
  });

  it('stops at once and ends once', async () => {
    const onEnd = vi.fn();
    const reading = readWithStudioVoice('A. B. C.', { fetchClip: () => new Promise<Blob>(() => {}) }, { onEnd, browserSay: async () => {} });
    reading.stop();
    reading.stop();
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});
