import { afterEach, describe, expect, it, vi } from 'vitest';
import { narrate, spokenText, voices } from '../src/qa/walk/narrate';

/** Narration of a demo (Portify plan porter-walkthrough-demos 06c): it resolves when the voice ends and never hangs. */
describe('narrate', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function fakeSpeech(behave: 'end' | 'error') {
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
        setTimeout(() => (behave === 'end' ? u.onend?.() : u.onerror?.({ error: 'synthesis-failed' })), 5);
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
    await expect(narrate('Hello', { kind: 'off' })).resolves.toBeUndefined();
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
    await narrate('Hello', { kind: 'studio', clip: async () => 'blob:clip-1', route });
    expect(played).toEqual(['blob:clip-1']);
    expect(route).toHaveBeenCalled();
  });

  it('lists the machine voices', async () => {
    fakeSpeech('end');
    expect((await voices()).map((v) => v.name)).toEqual(['Daniel']);
  });
});
