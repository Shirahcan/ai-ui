/**
 * Read-ahead for a demo's studio voice (Portify plan free-voice-narration 04, 2026-12-19, owner: "use the read-ahead to
 * prepare upcoming speech so the user may only have to listen to a few browser-generated ones").
 *
 * A demo's captions are known in play order before it starts. While caption N is read, N+1 and N+2 are fetched, so the
 * next one is usually already in memory. Each caption checks, in order: already fetched here -> kept on the server ->
 * not ready (the server answers 202 and makes it in the background) -> the browser voice reads it.
 *
 * `fetch` resolves an object URL for a kept clip, or null when the server has none yet. It never makes speech: the
 * product's endpoint only reads, and queues what is missing.
 */
export interface ClipSource {
  /** The clip for one caption: a URL, or null and the browser voice reads it. Reading starts the read-ahead. */
  clip(text: string): Promise<string | null>;
  /** The captions in play order (from the product's narration status), so read-ahead knows what comes next. */
  setOrder(texts: string[]): void;
  /** Fetch these now (the getting-ready screen); resolves when each has a clip or has been answered "not yet". */
  prefetch(texts: string[]): Promise<void>;
  /** Forget a "not yet" answer so the next read asks again (the server may have made it since). */
  retry(text: string): void;
  /** Free every object URL (the demo ended). */
  dispose(): void;
}

/** How many captions ahead are fetched while one is read. */
export const READ_AHEAD = 2;

/** How many fetched clips are kept in memory; older ones are released (a long demo never holds all of its audio). */
export const KEEP = 12;

/** A caption answered "not yet" is asked again after this long (the server is making it meanwhile). */
export const NOT_YET_RETRY_MS = 4000;

export function createClipSource(fetchClip: (text: string) => Promise<string | null>): ClipSource {
  const ready = new Map<string, string>();
  const inFlight = new Map<string, Promise<string | null>>();
  const notYet = new Map<string, number>();
  let order: string[] = [];
  let disposed = false;

  const remember = (text: string, url: string) => {
    ready.delete(text);
    ready.set(text, url);
    while (ready.size > KEEP) {
      const [oldest, oldUrl] = ready.entries().next().value as [string, string];
      ready.delete(oldest);
      revoke(oldUrl);
    }
  };

  const get = (text: string): Promise<string | null> => {
    const have = ready.get(text);
    if (have) {
      // Touch it: the most recently used stays.
      remember(text, have);
      return Promise.resolve(have);
    }
    const asked = notYet.get(text);
    if (asked !== undefined && Date.now() - asked < NOT_YET_RETRY_MS) return Promise.resolve(null);
    const running = inFlight.get(text);
    if (running) return running;
    const p = fetchClip(text)
      .catch(() => null)
      .then((url) => {
        inFlight.delete(text);
        if (disposed) {
          if (url) revoke(url);
          return null;
        }
        if (url) {
          notYet.delete(text);
          remember(text, url);
        } else {
          notYet.set(text, Date.now());
        }
        return url;
      });
    inFlight.set(text, p);
    return p;
  };

  const readAhead = (text: string) => {
    const at = order.indexOf(text);
    if (at < 0) return;
    for (const next of order.slice(at + 1, at + 1 + READ_AHEAD)) void get(next);
  };

  return {
    clip(text) {
      readAhead(text);
      return get(text);
    },
    setOrder(texts) {
      order = texts.slice();
    },
    async prefetch(texts) {
      await Promise.all(texts.map((t) => get(t)));
    },
    retry(text) {
      notYet.delete(text);
    },
    dispose() {
      disposed = true;
      for (const url of ready.values()) revoke(url);
      ready.clear();
      notYet.clear();
    },
  };
}

function revoke(url: string): void {
  try {
    if (url.startsWith('blob:')) URL.revokeObjectURL(url);
  } catch {
    // Nothing to free.
  }
}

/** One caption as the product's narration status reports it. */
export interface CaptionReadiness {
  text: string;
  ready: boolean;
  /** The kept clip's real length, when ready. */
  duration_ms?: number | null;
  chars?: number;
}

/**
 * Whether enough narration is ready to start (plan 04b, owner: "a sufficient buffer should be prepared/pre-loaded").
 *
 * A caption that is not ready must be finished by the time the demo reaches it. The demo reaches caption i after every
 * earlier caption has been read, so it is safe when its time-to-make is no more than the time until it is reached. The
 * server makes captions one at a time in play order, so caption i is finished after making every missing caption up to
 * and including it. Time-to-make = audio length x `rate` (seconds of making per second of audio, measured by the
 * server). `floor` captions must be ready regardless.
 */
export function bufferReady(captions: CaptionReadiness[], rate: number, floor: number): boolean {
  const lengthMs = (c: CaptionReadiness) => c.duration_ms ?? estimateMs(c.text);
  const head = Math.min(floor, captions.length);
  if (captions.slice(0, head).some((c) => !c.ready)) return false;
  let reachedAt = 0;
  let makeQueue = 0;
  for (const c of captions) {
    if (!c.ready) {
      makeQueue += lengthMs(c) * rate;
      if (makeQueue > reachedAt) return false;
    }
    reachedAt += lengthMs(c) + 900;
  }
  return true;
}

/** About 14 characters a second, what a narrator reads at; a caption with no clip yet is estimated from its text. */
export function estimateMs(text: string): number {
  return Math.max(1500, Math.round((text.trim().length / 14) * 1000));
}
