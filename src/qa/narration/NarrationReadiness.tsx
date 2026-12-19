import React, { useEffect, useRef, useState } from 'react';
import { bufferReady, type CaptionReadiness } from './clipSource';

/**
 * The getting-ready screen before a demo plays (Portify plan free-voice-narration 04b, owner 2026-12-19: "a 'preparing
 * the demo' or 'getting started' animation while the read-ahead is launched; the demo starts when a sufficient number of
 * captions have been prepared; and it falls back to the browser if nothing works").
 *
 * Normally a demo's narration was processed already and this screen passes straight through. It exists for the demo
 * whose captions changed, or that was never processed: it asks the product to make the missing captions, and starts
 * the demo once the voice is far enough ahead never to fall behind ({@link bufferReady}), after `max_wait_seconds`, or
 * when the viewer presses Start now. A caption still not ready by then is read in the browser voice.
 */
export interface NarrationReadinessStatus {
  voice: string | null;
  total: number;
  ready: number;
  captions: CaptionReadiness[];
  /** Seconds of making per second of audio, as the server last measured. */
  rate: number;
  /** At least this many captions are ready before the demo starts. */
  ready_captions: number;
  max_wait_seconds: number;
}

export interface NarrationReadinessProps {
  /** Asks the product to make what is missing and says where it stands. Called now, then every {@link POLL_MS}. */
  load: () => Promise<NarrationReadinessStatus>;
  /** Start the demo. `captions` is the play order (for read-ahead), empty when the status never came. */
  onStart: (captions: string[]) => void;
  onCancel?: () => void;
  /** What is about to play, shown under the heading. */
  title?: string;
}

export const POLL_MS = 2000;

/** Start now is offered after this long, so a viewer never stares at a screen with nothing to press. */
export const START_NOW_AFTER_MS = 2000;

export function NarrationReadiness({ load, onStart, onCancel, title }: NarrationReadinessProps): React.JSX.Element | null {
  const [status, setStatus] = useState<NarrationReadinessStatus | null>(null);
  const [canSkip, setCanSkip] = useState(false);
  const started = useRef(false);
  const order = useRef<string[]>([]);
  const startRef = useRef(onStart);
  useEffect(() => {
    startRef.current = onStart;
  });

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const t0 = Date.now();
    const go = () => {
      if (started.current) return;
      started.current = true;
      startRef.current(order.current);
    };
    const skipTimer = setTimeout(() => alive && setCanSkip(true), START_NOW_AFTER_MS);
    const poll = async () => {
      try {
        const s = await load();
        if (!alive) return;
        order.current = s.captions.map((c) => c.text);
        setStatus(s);
        const waited = (Date.now() - t0) / 1000;
        // No studio voice, nothing to read, a buffer that will hold, or waited long enough: play.
        if (s.voice === null || s.total === 0 || bufferReady(s.captions, s.rate, s.ready_captions) || waited >= s.max_wait_seconds) {
          go();
          return;
        }
      } catch {
        // Nothing works: the browser voice reads the whole demo, which is never a reason not to play it.
        if (alive) go();
        return;
      }
      timer = setTimeout(() => void poll(), POLL_MS);
    };
    void poll();
    return () => {
      alive = false;
      clearTimeout(skipTimer);
      if (timer) clearTimeout(timer);
    };
  }, [load]);

  const startNow = () => {
    if (started.current) return;
    started.current = true;
    onStart(order.current);
  };

  const captions = status?.captions ?? [];
  const longest = Math.max(1, ...captions.map((c) => c.text.length));

  return (
    <div className="fixed inset-0 z-[2147483000] flex items-center justify-center overflow-y-auto bg-slate-900/30 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="narration-readiness-title">
      <div className="my-auto w-[min(460px,100%)] rounded-[2rem] border border-white bg-white/85 p-6 text-slate-700 shadow-2xl backdrop-blur-xl sm:p-8">
        <p id="narration-readiness-title" className="text-lg font-semibold text-slate-900">Getting the narration ready</p>
        {title ? <p className="mt-1 text-sm text-slate-500">{title}</p> : null}

        {/* One bar per caption, in play order, as tall as the caption is long: it fills as each gets its voice. */}
        <div className="mt-6 flex h-16 items-end gap-[3px]" aria-hidden="true">
          {captions.length === 0
            ? Array.from({ length: 18 }, (_, i) => (
                <span key={i} className="flex-1 rounded-full bg-[#4361EE]/15 motion-safe:animate-pulse" style={{ height: `${30 + ((i * 37) % 60)}%`, animationDelay: `${(i % 6) * 120}ms` }} />
              ))
            : captions.map((c, i) => (
                <span
                  key={i}
                  className={`flex-1 rounded-full transition-colors duration-500 ${c.ready ? 'bg-[#4361EE]' : 'bg-[#4361EE]/15 motion-safe:animate-pulse'}`}
                  style={{ height: `${Math.round(25 + (c.text.length / longest) * 75)}%` }}
                />
              ))}
        </div>

        <p className="mt-4 text-sm" role="status" aria-live="polite">
          {status === null
            ? 'Checking which captions already have their voice.'
            : `${status.ready} of ${status.total} captions have their voice. The demo starts as soon as the rest can keep up.`}
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
          {onCancel ? (
            <button type="button" onClick={onCancel} className="whitespace-nowrap rounded-full bg-slate-900/5 px-4 py-2 text-sm font-medium text-slate-700 outline-none hover:bg-slate-900/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]/40">
              Cancel
            </button>
          ) : null}
          {canSkip ? (
            <button type="button" onClick={startNow} className="whitespace-nowrap rounded-full bg-[#4361EE] px-4 py-2 text-sm font-medium text-white outline-none hover:bg-[#3651d4] focus-visible:ring-2 focus-visible:ring-[#4361EE]/40">
              Start now
            </button>
          ) : null}
        </div>
        {canSkip ? <p className="mt-3 text-xs text-slate-500">Starting now reads any caption that is not ready in your browser&apos;s own voice.</p> : null}
      </div>
    </div>
  );
}
