/**
 * Read an answer aloud in the platform's own voice (Kokoro on the server), sentence by sentence (1.159, Portify
 * plan self-hosted-stt 04d; owner 2026-12-19: "Porter's live dictation (TTS) should use the new Kokoro infra").
 *
 * ⚠ THE BROWSER VOICE IS THE FLOOR, PER SENTENCE. A small box's CPU can take seconds per clip, so each sentence is
 * fetched ahead (the next two while one plays), and a sentence whose clip fails or is late is spoken by the
 * browser instead; the next sentence tries the studio voice again. Reading never stalls on the server.
 */

export interface StudioVoice {
  /** The product's route that turns one sentence into audio (Portify: POST ai/speech/say). */
  fetchClip: (sentence: string, lang?: string) => Promise<Blob>;
  /** Two-letter languages the studio voice speaks; any other language uses the browser voice. Default ['en']. */
  languages?: string[];
}

/** How long to wait for a clip before the browser says that sentence instead. The first is shortest: silence after a click reads as broken. */
export const FIRST_CLIP_WAIT_MS = 4000;
export const NEXT_CLIP_WAIT_MS = 8000;
const PREFETCH = 2;
const MAX_SENTENCE = 240;

/** Sentences of at most ~240 characters, so the first clip is quick and none is too long for a voice server. */
export function sentencesFor(text: string): string[] {
  const rough = text.replace(/\n+/g, '. ').match(/[^.!?]+[.!?]*["')\]]*\s*/g) ?? [text];
  const out: string[] = [];
  for (const piece of rough.map((s) => s.trim()).filter((s) => s.replace(/[.!?,;:\s]/g, '') !== '')) {
    if (piece.length <= MAX_SENTENCE) {
      out.push(piece);
      continue;
    }
    // A long sentence breaks at commas, then at spaces.
    let rest = piece;
    while (rest.length > MAX_SENTENCE) {
      const cut = Math.max(rest.lastIndexOf(', ', MAX_SENTENCE), rest.lastIndexOf(' ', MAX_SENTENCE));
      const at = cut > 40 ? cut + 1 : MAX_SENTENCE;
      out.push(rest.slice(0, at).trim());
      rest = rest.slice(at).trim();
    }
    if (rest !== '') out.push(rest);
  }

  return out;
}

export function studioSpeaks(voice: StudioVoice | undefined, lang: string | undefined): voice is StudioVoice {
  if (!voice || typeof window === 'undefined' || typeof window.Audio !== 'function') return false;
  const two = (lang || (typeof document !== 'undefined' ? document.documentElement.lang : '') || 'en').slice(0, 2).toLowerCase();

  return (voice.languages ?? ['en']).includes(two);
}

const within = <T,>(promise: Promise<T>, ms: number): Promise<T | null> =>
  new Promise((resolve) => {
    const id = window.setTimeout(() => resolve(null), ms);
    promise.then(
      (v) => {
        window.clearTimeout(id);
        resolve(v);
      },
      () => {
        window.clearTimeout(id);
        resolve(null);
      },
    );
  });

export interface Reading {
  stop: () => void;
}

/**
 * Speak `text` (already plain) in the studio voice, falling back per sentence to `browserSay`. Calls `onEnd` once,
 * when the last sentence finishes or the reading is stopped.
 */
export function readWithStudioVoice(
  text: string,
  voice: StudioVoice,
  options: { lang?: string; onEnd?: () => void; browserSay: (sentence: string) => Promise<void> },
): Reading {
  const sentences = sentencesFor(text);
  const clips: Array<Promise<Blob> | undefined> = [];
  let stopped = false;
  let audio: HTMLAudioElement | null = null;
  let url: string | null = null;
  let ended = false;
  const finish = () => {
    if (ended) return;
    ended = true;
    options.onEnd?.();
  };
  const clipFor = (i: number) => {
    const sentence = sentences[i];
    if (sentence !== undefined && clips[i] === undefined) clips[i] = voice.fetchClip(sentence, options.lang);
    return clips[i];
  };
  const release = () => {
    if (url) URL.revokeObjectURL(url);
    url = null;
  };

  const play = (blob: Blob) =>
    new Promise<void>((resolve) => {
      release();
      url = URL.createObjectURL(blob);
      audio = new window.Audio(url);
      audio.onended = () => resolve();
      audio.onerror = () => resolve();
      audio.play().catch(() => resolve());
    });

  void (async () => {
    for (let i = 0; i < sentences.length && !stopped; i++) {
      for (let k = 0; k <= PREFETCH; k++) clipFor(i + k);
      const blob = await within(clipFor(i) as Promise<Blob>, i === 0 ? FIRST_CLIP_WAIT_MS : NEXT_CLIP_WAIT_MS);
      if (stopped) break;
      if (blob && blob.size > 0) {
        await play(blob);
      } else {
        await options.browserSay(sentences[i] ?? '');
      }
    }
    release();
    finish();
  })();

  return {
    stop: () => {
      stopped = true;
      audio?.pause();
      release();
      finish();
    },
  };
}
