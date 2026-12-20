/**
 * Read an answer aloud in the platform's own voice (Kokoro on the server), streamed by polling (1.160, Portify plan
 * self-hosted-stt 04d).
 *
 * Owner 2026-12-19: "The entirety of what Porter still speak should be sent to a background job for processing, which
 * 'streams' back the audio that is being polled on." So the WHOLE answer is sent once (`start`); one server job makes
 * its sentences' clips in order; this polls (`poll`) and plays clip N the moment it exists.
 *
 * ⚠ ONE VOICE PER ANSWER. Two voices in one answer sound broken. If the first clip is not ready within
 * {@link FIRST_CLIP_WAIT_MS}, the browser reads the WHOLE answer and the server reading is stopped. Once the studio voice
 * has begun, it keeps the answer; only a clip that is still missing after {@link NEXT_CLIP_WAIT_MS} hands the REST to the
 * browser (one switch at most, never back and forth).
 */

export interface StudioReadingStatus {
  status: 'making' | 'done' | 'failed' | 'stopped';
  /** Sentence indexes whose clip is made. */
  ready: number[];
  /** Sentence indexes whose clip could not be made. */
  failed: number[];
}

/** One voice a person may pick (1.162, assistant-voices 03b): a voice profile and what it sounds like. */
export interface StudioVoiceChoice {
  id: string;
  label: string;
  gender?: 'female' | 'male' | 'neutral' | null;
  accent?: string | null;
  language?: string | null;
  description?: string | null;
}

/** The assistant's own voice and the others a person may pick (Portify: GET ai/speech/voices). */
export interface StudioVoiceList {
  default: string;
  voices: StudioVoiceChoice[];
  /** 1.163: how long to wait for the first clip, set per box by the product (null = {@link FIRST_CLIP_WAIT_MS}). */
  waitSeconds?: number | null;
}

export interface StudioVoice {
  /**
   * Sends the whole answer; returns the reading's id and the sentences the server will voice (Portify: POST
   * ai/speech/reading). `voice` (1.162): the voice the person picked; omitted = the assistant's own.
   */
  start: (text: string, lang?: string, voice?: string) => Promise<{ id: string; sentences: string[] }>;
  /** 1.162: the voices a person may pick in the chat's side panel. Absent = no picker. */
  voices?: () => Promise<StudioVoiceList>;
  /** 1.162: whose voice this is (the assistant's key), so a pick is remembered per assistant. Default 'assistant'. */
  owner?: string;
  /** Where the reading stands (Portify: GET ai/speech/reading/{id}). */
  poll: (id: string) => Promise<StudioReadingStatus>;
  /** One made clip (Portify: GET ai/speech/reading/{id}/clip/{index}). */
  fetchClip: (id: string, index: number) => Promise<Blob>;
  /** Stop making clips (Portify: DELETE ai/speech/reading/{id}). Best effort. */
  stop?: (id: string) => Promise<void> | void;
  /** Two-letter languages the studio voice speaks; any other language uses the browser voice. Default ['en']. */
  languages?: string[];
}

/**
 * How long the first clip may take, from the click, before the browser reads the whole answer (owner 2026-12-19: "Make
 * the allowance 10s"; 3 s missed every time locally: a worker picks the job up, then the voice box makes sentence one).
 */
export const FIRST_CLIP_WAIT_MS = 10000;
/** How long a later clip may take before the browser reads the rest. */
export const NEXT_CLIP_WAIT_MS = 12000;
export const READING_POLL_MS = 500;
const MAX_SENTENCE = 240;

/** Sentences of at most ~240 characters (the server's Readings::sentencesFor; used when the server never answered). */
export function sentencesFor(text: string): string[] {
  // A line break ends a sentence; one already ending in . ! ? keeps its own mark (never "15th!.").
  const rough = text.replace(/([^.!?\s])[ \t]*\n+/g, '$1. ').replace(/\s*\n+/g, ' ').match(/[^.!?]+[.!?]*["')\]]*\s*/g) ?? [text];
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

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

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
 * Speak `text` (already plain) in the studio voice, or wholly in the browser voice when the studio voice is not there
 * in time. Calls `onEnd` once, when the last sentence finishes or the reading is stopped.
 */
export function readWithStudioVoice(
  text: string,
  voice: StudioVoice,
  options: { lang?: string; voice?: string; firstClipWaitMs?: number; onEnd?: () => void; browserSay: (sentence: string) => Promise<void> },
): Reading {
  // 1.163 (owner 2026-12-20: "on the test box the grace should be 15s"): the product's wait, else the default.
  const firstWait = options.firstClipWaitMs && options.firstClipWaitMs > 0 ? options.firstClipWaitMs : FIRST_CLIP_WAIT_MS;
  let stopped = false;
  let readingId: string | null = null;
  let audio: HTMLAudioElement | null = null;
  let url: string | null = null;
  let ended = false;
  const finish = () => {
    if (ended) return;
    ended = true;
    options.onEnd?.();
  };
  const release = () => {
    if (url) URL.revokeObjectURL(url);
    url = null;
  };
  const stopServer = () => {
    if (readingId === null) return;
    try {
      void Promise.resolve(voice.stop?.(readingId)).catch(() => undefined);
    } catch {
      // Best effort: the server's clips expire on their own.
    }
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
  const browserReads = async (sentences: string[]) => {
    for (const s of sentences) {
      if (stopped) return;
      await options.browserSay(s);
    }
  };

  /** Polls until clip `index` is made (true), cannot be (false), or `ms` passes (false). */
  const waitForClip = async (index: number, ms: number): Promise<boolean> => {
    const deadline = Date.now() + ms;
    while (!stopped && Date.now() < deadline) {
      const s = await within(voice.poll(readingId as string), READING_POLL_MS * 4);
      if (s) {
        if (s.ready.includes(index)) return true;
        if (s.failed.includes(index) || s.status === 'failed' || s.status === 'stopped') return false;
      }
      await sleep(READING_POLL_MS);
    }
    return false;
  };

  void (async () => {
    const t0 = Date.now();
    const started = await within(options.voice ? voice.start(text, options.lang, options.voice) : voice.start(text, options.lang), firstWait);
    if (stopped) return;
    if (!started || started.sentences.length === 0) {
      // The server never answered in time: one voice for the whole answer, the browser's.
      await browserReads(sentencesFor(text));
      finish();
      return;
    }
    readingId = started.id;
    const sentences = started.sentences;
    const firstReady = await waitForClip(0, Math.max(0, firstWait - (Date.now() - t0)));
    if (stopped) return;
    if (!firstReady) {
      stopServer();
      await browserReads(sentences);
      finish();
      return;
    }
    let next: Promise<Blob | null> = within(voice.fetchClip(readingId, 0), NEXT_CLIP_WAIT_MS);
    for (let i = 0; i < sentences.length && !stopped; i++) {
      const blob = await next;
      if (stopped) break;
      if (!blob || blob.size === 0) {
        // The studio voice lost this sentence: the browser reads the rest, so the answer switches voice once only.
        stopServer();
        await browserReads(sentences.slice(i));
        break;
      }
      // Read ahead: ask for the next clip while this one plays.
      const after = i + 1;
      next =
        after < sentences.length
          ? waitForClip(after, NEXT_CLIP_WAIT_MS).then((ok) => (ok && readingId ? within(voice.fetchClip(readingId, after), NEXT_CLIP_WAIT_MS) : null))
          : Promise.resolve(null);
      await play(blob);
    }
    release();
    finish();
  })();

  return {
    stop: () => {
      stopped = true;
      stopServer();
      audio?.pause();
      release();
      finish();
    },
  };
}
