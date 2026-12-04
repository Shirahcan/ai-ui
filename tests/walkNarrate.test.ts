import { afterEach, describe, expect, it, vi } from 'vitest';
import { narrate, readingMs, soundBlocked, spokenText, voices } from '../src/qa/walk/narrate';

/** Narration of a demo (Portify plan porter-walkthrough-demos 06c): it resolves when the voice ends and never hangs. */
describe('narrate', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function fakeSpeech(behave: 'end' | 'error' | 'blocked') {
    const spoken: string[] = [];
    class Utterance {
      text: string;
      rate = 1;
      voice: unknown = null;
      onend: (() => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      constructor(t: string) {
        this.text = t;
      }
    }
    const synth = {
      speak: (u: Utterance) => {
        spoken.push(u.text);
        setTimeout(() => (behave === 'end' ? u.onend?.() : u.onerror?.({ error: behave === 'blocked' ? 'not-allowed' : 'synthesis-failed' })), 5);
      },
      getVoices: () => [{ name: 'Daniel' }],
      cancel: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
    vi.stubGlobal('speechSynthesis', synth);
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    return spoken;
  }

  it('speaks the caption then its detail in the browser voice and resolves at the end', async () => {
    const spoken = fakeSpeech('end');
    await narrate(spokenText('The client pays by card', 'It runs on a hosted page.'), { kind: 'browser', voice: 'Daniel' });
    expect(spoken).toEqual(['The client pays by card. It runs on a hosted page.']);
  });

  it('a voice error resolves and is reported, never hangs the demo', async () => {
    fakeSpeech('error');
    const onError = vi.fn();
    await narrate('Hello', { kind: 'browser' }, onError);
    expect(onError).toHaveBeenCalled();
  });

  it('off resolves at once and a studio clip plays and resolves on ended', async () => {
    await expect(narrate('Hello', { kind: 'off' })).resolves.toBe(false);
    const played: string[] = [];
    vi.stubGlobal('Audio', class {
      src = '';
      crossOrigin = '';
      onended: (() => void) | null = null;
      onerror: (() => void) | null = null;
      play() {
        played.push(this.src);
        setTimeout(() => this.onended?.(), 5);
        return Promise.resolve();
      }
      pause() {}
    });
    const route = vi.fn();
    await expect(narrate('Hello', { kind: 'studio', clip: async () => 'blob:clip-1', route })).resolves.toBe(true);
    expect(played).toEqual(['blob:clip-1']);
    expect(route).toHaveBeenCalled();
  });

  it('a studio clip the product cannot make falls back to the browser voice (2026-12-04)', async () => {
    const spoken = fakeSpeech('end');
    await expect(narrate('Hello there', { kind: 'studio', clip: async () => null })).resolves.toBe(true);
    await expect(narrate('Again', { kind: 'studio', clip: async () => { throw new Error('No voice set up'); } })).resolves.toBe(true);
    expect(spoken).toEqual(['Hello there', 'Again']);
  });

  it('a browser that blocks sound until a press is told apart from a broken voice', async () => {
    fakeSpeech('blocked');
    const onError = vi.fn();
    await expect(narrate('Hello', { kind: 'browser' }, onError)).resolves.toBe(false);
    expect(soundBlocked(onError.mock.calls[0]?.[0])).toBe(true);
    expect(soundBlocked(new Error('The browser voice failed: synthesis-failed'))).toBe(false);
  });

  it('gives a silent caption time to be read: at least 3.5 seconds, longer for more words, never over 15', () => {
    expect(readingMs('Hi')).toBe(3500);
    expect(readingMs('The client asks to split the fee and Portify approves it for them today')).toBeGreaterThan(3500);
    expect(readingMs('word '.repeat(200))).toBe(15000);
  });

  it('lists the machine voices', async () => {
    fakeSpeech('end');
    expect((await voices()).map((v) => v.name)).toEqual(['Daniel']);
  });
});
