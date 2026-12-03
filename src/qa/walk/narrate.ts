/**
 * Narration of a demo's captions (Portify plan porter-walkthrough-demos 06c). Three ways:
 *
 * - `off`: nothing is spoken.
 * - `browser`: the browser's own speech (`speechSynthesis`), free and immediate, no AI. The voice depends on the machine.
 * - `studio`: an audio clip the product made (ai-service text to speech), the same voice everywhere. `route` lets a
 *   recorder send the clip into its recording as well as the speakers.
 *
 * `narrate` resolves when the narration ENDS (so a recording paces itself by it) and never rejects: a speech error
 * resolves and is reported through `onError`, so a demo never hangs on its voice.
 */
export type Narration =
  | { kind: 'off' }
  | { kind: 'browser'; voice?: string | null; rate?: number }
  | { kind: 'studio'; clip: (text: string) => Promise<string | null>; route?: (audio: HTMLAudioElement) => void }
  /** Someone else speaks (the recorder window, which mixes the clip into the recording); resolves when it has. */
  | { kind: 'custom'; say: (text: string) => Promise<void> };

/** What one caption says aloud: the caption, then its detail. */
export function spokenText(caption: string, detail: string | null | undefined): string {
  const c = caption.trim();
  const d = (detail ?? '').trim();
  if (!d) return c;
  return /[.!?]$/.test(c) ? `${c} ${d}` : `${c}. ${d}`;
}

/** The longest a narration may take before the demo moves on anyway (a stuck voice never holds a recording). */
const LIMIT_MS = 60000;

export async function narrate(text: string, how: Narration, onError?: (e: unknown) => void): Promise<void> {
  if (how.kind === 'off' || text.trim() === '') return;
  const guard = <T,>(p: Promise<T>) => Promise.race([p, new Promise<void>((r) => setTimeout(r, LIMIT_MS))]);
  try {
    if (how.kind === 'browser') {
      await guard(speak(text, how.voice ?? null, how.rate ?? 1));
      return;
    }
    if (how.kind === 'custom') {
      await guard(how.say(text));
      return;
    }
    const url = await how.clip(text);
    if (!url) return;
    await guard(play(url, how.route));
  } catch (e) {
    onError?.(e);
  }
}

/** Stops whatever is being spoken (Stop, Pause, leaving the demo). */
export function hush(): void {
  try {
    window.speechSynthesis?.cancel();
  } catch {
    // Nothing speaking.
  }
  current?.pause();
  current = null;
}

let current: HTMLAudioElement | null = null;

function speak(text: string, voiceName: string | null, rate: number): Promise<void> {
  return new Promise((resolve, reject) => {
    const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined') {
      reject(new Error('This browser cannot read text aloud.'));
      return;
    }
    const u = new SpeechSynthesisUtterance(text);
    u.rate = rate;
    if (voiceName) {
      const v = synth.getVoices().find((x) => x.name === voiceName);
      if (v) u.voice = v;
    }
    u.onend = () => resolve();
    u.onerror = (e) => reject(new Error(`The browser voice failed: ${(e as SpeechSynthesisErrorEvent).error ?? 'unknown'}`));
    synth.speak(u);
  });
}

function play(url: string, route?: (audio: HTMLAudioElement) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const audio = new Audio();
    audio.crossOrigin = 'anonymous';
    audio.src = url;
    current = audio;
    route?.(audio);
    audio.onended = () => resolve();
    audio.onerror = () => reject(new Error('The narration clip could not be played.'));
    audio.play().catch(reject);
  });
}

/**
 * The machine's voices. Chrome fills the list a moment after load (`voiceschanged`), so this waits briefly for it and
 * resolves an empty list when there are none (the Record dialog then says the browser voice cannot be used).
 */
export function voices(waitMs = 1500): Promise<SpeechSynthesisVoice[]> {
  const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  if (!synth) return Promise.resolve([]);
  const now = synth.getVoices();
  if (now.length > 0) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => {
      synth.removeEventListener?.('voiceschanged', done);
      resolve(synth.getVoices());
    };
    synth.addEventListener?.('voiceschanged', done);
    setTimeout(done, waitMs);
  });
}
