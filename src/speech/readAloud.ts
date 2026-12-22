/**
 * Read an answer aloud with the browser's own speech (1.34.0, owner 2026-11-06: "more useful features
 * for the shared chat panel"). `speechSynthesis` speaks on the device: free, nothing leaves the
 * browser, no vendor. Where it is missing (some embedded webviews) the button is simply not offered.
 *
 * ⚠ MARKDOWN IS NOT SPEECH. Read raw, an answer says "asterisk asterisk 1,800 asterisk asterisk" and
 * reads a table's pipes. `plainForSpeech` keeps the words and drops the marks.
 */

import { pickBrowserVoice, withBrowserVoices, type VoiceGender } from './browserVoice';
import { readWithStudioVoice, studioSpeaks, type Reading, type StudioVoice } from './studioVoice';

export type { StudioVoice, StudioVoiceChoice, StudioVoiceList } from './studioVoice';

export function canReadAloud(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';
}

/** The words of a Markdown answer, as a person would read them out. */
export function plainForSpeech(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\|?\s*:?-{3,}.*$/gm, '')
    .replace(/\|/g, ', ')
    .replace(/(\*\*|__|\*|_|~~)/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

export interface SpeakOptions {
  /** BCP 47, e.g. `en-CA` or `fr-CA`; the browser picks a matching voice. Defaults to the page's. */
  lang?: string;
  onEnd?: () => void;
  /**
   * 1.159: the platform's own voice (Kokoro on the server), sentence by sentence, with the browser voice as the
   * per-sentence floor. Used only for its languages; any other language is read by the browser as before.
   */
  studio?: StudioVoice;
  /** 1.162: the studio voice the person picked (a voice profile id); omitted = the assistant's own. */
  voice?: string;
  /** 1.162: what that voice sounds like, so the browser fallback keeps the same gender and accent where it can. */
  gender?: VoiceGender | null;
  accent?: string | null;
  /** 1.163: how long to wait for the studio voice's first clip (the product's per-box setting); omitted = the default. */
  firstClipWaitMs?: number;
}

let reading: Reading | null = null;
/** Ends an utterance still waiting for the device's voices, so a stopped reading never starts late. */
let stopWaiting: (() => void) | null = null;

/** Speak `markdown`, stopping whatever was being read. Returns false when the browser cannot. */
export function speak(markdown: string, options: SpeakOptions = {}): boolean {
  if (!canReadAloud()) return false;
  const text = plainForSpeech(markdown);
  if (text === '') return false;

  stopSpeaking();
  const say = (sentence: string, onEnd?: () => void) => browserUtterance(sentence, options, onEnd);
  if (studioSpeaks(options.studio, options.lang)) {
    reading = readWithStudioVoice(text, options.studio, {
      lang: options.lang,
      voice: options.voice,
      firstClipWaitMs: options.firstClipWaitMs,
      onEnd: options.onEnd,
      browserSay: (sentence) => new Promise<void>((resolve) => {
        say(sentence, resolve);
      }),
    });

    return true;
  }

  say(text, options.onEnd);

  return true;
}

/** One utterance in the browser's own voice, matching the wished gender and accent where the device can; `onEnd` once. */
function browserUtterance(text: string, options: SpeakOptions, onEnd?: () => void): void {
  const synth = window.speechSynthesis;
  const utterance = new window.SpeechSynthesisUtterance(text);
  utterance.lang = options.lang ?? (typeof document !== 'undefined' ? document.documentElement.lang : '') ?? '';
  let ended = false;
  const finish = () => {
    if (ended) return;
    ended = true;
    onEnd?.();
  };
  utterance.onend = finish;
  utterance.onerror = finish;
  let begun = false;
  const cancel = withBrowserVoices((voices) => {
    begun = true;
    stopWaiting = null;
    const voice = pickBrowserVoice(voices, { lang: utterance.lang, gender: options.gender, accent: options.accent });
    if (voice) utterance.voice = voice;
    synth.speak(utterance);
  });
  if (!begun) {
    stopWaiting = () => {
      cancel();
      finish();
    };
  }
}

export function stopSpeaking(): void {
  const current = reading;
  reading = null;
  current?.stop();
  const waiting = stopWaiting;
  stopWaiting = null;
  waiting?.();
  if (canReadAloud()) window.speechSynthesis.cancel();
}
