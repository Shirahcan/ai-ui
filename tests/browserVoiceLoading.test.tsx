import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssistantTheme } from '../src/theme';

/**
 * The device's voices arrive late (1.176). Chrome answers the first `getVoices()` with an empty list, so a female
 * assistant read in the device's default voice, a male one on Windows, the first time anybody pressed the speaker.
 */
const THEME: AssistantTheme = {
  surface: '#fff', fg: '#111', muted: '#666', border: '#ddd', accent: '#4361EE', accentFg: '#fff', accentSoft: '#eef',
};
const v = (name: string) => ({ name, lang: 'en-US', localService: true }) as SpeechSynthesisVoice;
const DAVID = v('Microsoft David - English (United States)');
const ZIRA = v('Microsoft Zira - English (United States)');
const rows = [{ id: 'a1', role: 'assistant' as const, text: 'Your interview is on Friday.' }];

let voices: SpeechSynthesisVoice[] = [];
const spoken: Array<{ voice: SpeechSynthesisVoice | null }> = [];
let synth: EventTarget & { getVoices: ReturnType<typeof vi.fn>; speak: ReturnType<typeof vi.fn>; cancel: ReturnType<typeof vi.fn> };

const arrive = (list: SpeechSynthesisVoice[]) => {
  voices = list;
  synth.dispatchEvent(new Event('voiceschanged'));
};

/** A fresh copy of the kit: whether a device has voices is remembered for the page. */
async function kit() {
  vi.resetModules();
  const [{ speak, stopSpeaking }, { BROWSER_VOICES_WAIT_MS }] = await Promise.all([
    import('../src/speech/readAloud'),
    import('../src/speech/browserVoice'),
  ]);

  return { speak, stopSpeaking, wait: BROWSER_VOICES_WAIT_MS };
}

beforeEach(() => {
  voices = [];
  spoken.length = 0;
  document.documentElement.lang = 'en';
  Object.defineProperty(Element.prototype, 'scrollTo', { value: vi.fn(), configurable: true });
  synth = Object.assign(new EventTarget(), {
    getVoices: vi.fn(() => voices),
    speak: vi.fn((u: { voice: SpeechSynthesisVoice | null }) => spoken.push(u)),
    cancel: vi.fn(),
  });
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  Object.defineProperty(window, 'SpeechSynthesisUtterance', {
    value: class { lang = ''; voice = null; onend = null; onerror = null; constructor(public text: string) {} },
    configurable: true,
  });
});
afterEach(() => {
  vi.useRealTimers();
  document.documentElement.lang = '';
  delete (window as { speechSynthesis?: unknown }).speechSynthesis;
  delete (window as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance;
});

describe('speak() and the device\'s voices', () => {
  it('waits for them when the browser has none yet, then reads in the right one, once', async () => {
    const { speak } = await kit();
    speak('Hello.', { gender: 'female' });
    expect(spoken).toHaveLength(0);

    arrive([DAVID, ZIRA]);
    arrive([DAVID, ZIRA]);
    expect(spoken.map((u) => u.voice)).toEqual([ZIRA]);
  });

  it('reads at once when they are already there', async () => {
    voices = [DAVID, ZIRA];
    const { speak } = await kit();
    speak('Hello.', { gender: 'female' });
    expect(spoken.map((u) => u.voice)).toEqual([ZIRA]);
  });

  it('reads anyway on a device that never lists any, and does not wait a second time', async () => {
    vi.useFakeTimers();
    const { speak, wait } = await kit();
    speak('Hello.');
    vi.advanceTimersByTime(wait);
    expect(spoken).toHaveLength(1);

    speak('Again.');
    expect(spoken).toHaveLength(2);
  });

  it('never starts a reading that was stopped while it waited', async () => {
    const { speak, stopSpeaking } = await kit();
    const onEnd = vi.fn();
    speak('Hello.', { onEnd });
    stopSpeaking();
    arrive([DAVID, ZIRA]);
    expect(spoken).toHaveLength(0);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });
});

describe('extras.browserVoice', () => {
  async function chat(extras: Record<string, unknown>) {
    vi.resetModules();
    const { AssistantChat } = await import('../src/components/AssistantChat');
    render(<AssistantChat theme={THEME} title="Mira" messages={rows} onSend={vi.fn()} extras={{ readAloud: true, ...extras }} />);
  }

  it('asks for the voices as the panel opens, and reads in the asked gender with no studio voice', async () => {
    await chat({ browserVoice: { gender: 'female' } });
    expect(synth.getVoices).toHaveBeenCalled();

    arrive([DAVID, ZIRA]);
    fireEvent.click(screen.getByLabelText('Read this answer aloud'));
    expect(spoken.map((u) => u.voice)).toEqual([ZIRA]);
  });

  it('gives way to the gender of the studio voice in use', async () => {
    voices = [DAVID, ZIRA];
    const never = () => Promise.reject(new Error('not spoken'));
    const list = Promise.resolve({ default: 'm', voices: [{ id: 'm', label: 'Michael', gender: 'male' as const }] });
    await chat({
      browserVoice: { gender: 'female' },
      studioVoice: { languages: [], start: never, poll: never, fetchClip: never, voices: () => list },
    });
    await act(async () => { await list; });

    fireEvent.click(screen.getByLabelText('Read this answer aloud'));
    expect(spoken.map((u) => u.voice)).toEqual([DAVID]);
  });
});
