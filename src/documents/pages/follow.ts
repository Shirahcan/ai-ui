import type { PageToolsHttp } from './api';

/** A run a model works on a few pages at a time, as ai-client's page routes describe it. */
export interface SteppedRun {
  id: string;
  status: 'queued' | 'working' | 'ready' | 'failed';
  step: number;
  steps: number;
  error: string | null;
}

/** 150 pages, looked at a few at a time. */
const LONGEST_MS = 15 * 60_000;
const POLL_MS = 2500;
/** A dropped connection is not a failed run: only this many in a row are said. */
const TRIES = 4;

const statusOf = (why: unknown) => {
  const e = why as { status?: number; response?: { status?: number } } | null;
  return e?.status ?? e?.response?.status ?? 0;
};

/** Asks until the run has ended. `onProgress` is called with the share done, 0 to 1. `late` is said when it never does. */
export async function followed<R extends SteppedRun>(http: Pick<PageToolsHttp, 'get'>, path: string, begun: R, late: string, onProgress: (done: number) => void, signal: AbortSignal): Promise<R> {
  let run = begun;
  const until = Date.now() + LONGEST_MS;
  let missed = 0;
  while (run.status === 'queued' || run.status === 'working') {
    if (Date.now() > until) throw new Error(late);
    await new Promise((done) => setTimeout(done, POLL_MS * (missed + 1)));
    signal.throwIfAborted();
    try {
      run = (await http.get(`${path}/${encodeURIComponent(run.id)}`)) as R;
      missed = 0;
    } catch (why) {
      const status = statusOf(why);
      if ((status >= 400 && status < 500 && status !== 429) || ++missed >= TRIES) throw why;
    }
    onProgress(run.steps > 0 ? run.step / run.steps : 0);
  }
  return run;
}
