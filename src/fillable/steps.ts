/** Something with undo. A whole drag is one step back, not one per pixel. No React, so it is tested as plain values. */
export type Steps<T> = {
  now: T;
  past: T[];
  future: T[];
  /** What it was when the drag under way began. */
  held: T | null;
};

export type Step = { do: 'hold' } | { do: 'drop' } | { do: 'undo' } | { do: 'redo' };

const DEPTH = 100;

export const started = <T>(now: T): Steps<T> => ({ now, past: [], future: [], held: null });

export function stepped<T>(h: Steps<T>, c: Step): Steps<T> {
  switch (c.do) {
    case 'hold': return h.held ? h : { ...h, held: h.now };
    case 'drop': return h.held === null ? h : h.held === h.now ? { ...h, held: null }
      : { now: h.now, past: [...h.past, h.held].slice(-DEPTH), future: [], held: null };
    case 'undo': {
      const last = h.past[h.past.length - 1];
      return !last || h.held ? h : { now: last, past: h.past.slice(0, -1), future: [h.now, ...h.future], held: null };
    }
    case 'redo': {
      const [next, ...rest] = h.future;
      return !next || h.held ? h : { now: next, past: [...h.past, h.now], future: rest, held: null };
    }
  }
}

/** The next state of it. The very same object means nothing changed, so there is nothing to undo. */
export function became<T>(h: Steps<T>, now: T): Steps<T> {
  if (now === h.now) return h;
  return h.held ? { ...h, now } : { now, past: [...h.past, h.now].slice(-DEPTH), future: [], held: null };
}
