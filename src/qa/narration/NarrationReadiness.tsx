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
 *
 * ONE screen, not two (owner 2026-12-19: "there are 2 'getting ready' screens for demos - narration and people & ...;
 * the two should be folded into a single screen"): given `setup`, it also shows the demo's people and data being set
 * up, and starts only once that is done too. The walk runtime mounts it so, while the run sets itself up underneath.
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
  /**
   * Asks the product to make what is missing and says where it stands. Called now, then every {@link POLL_MS}. `null`
   * means this demo has no studio voice to prepare (the browser reads it): the voice is ready at once. A rejection is a
   * check that FAILED: asked again for {@link FAILED_CHECK_GRACE_MS} before giving up.
   */
  load: () => Promise<NarrationReadinessStatus | null>;
  /** Start the demo. `captions` is the play order (for read-ahead), empty when the status never came. */
  onStart: (captions: string[]) => void;
  onCancel?: () => void;
  /** What is about to play, shown under the heading. */
  title?: string;
  /**
   * The demo's people and data, set up while this screen shows: `done` once the run reached its first caption, and
   * what it is doing meanwhile. Without it the screen is about the narration alone.
   */
  setup?: { done: boolean; status?: string | null };
  /** Lifts the screen above the demo's own page shield (the walk runtime's overlay). */
  zIndex?: number;
}

export const POLL_MS = 2000;
/**
 * A check that fails is asked again for this long before the screen gives up and lets the browser voice read it all
 * (Portify 2026-12-19: one failed ask, made while the product's switches were still loading after a sign-in, started
 * the demo with no voice ready at all).
 */
export const FAILED_CHECK_GRACE_MS = 15000;

/** Start now is offered after this long, so a viewer never stares at a screen with nothing to press. */
export const START_NOW_AFTER_MS = 2000;

const DOT = 'mt-1.5 h-2 w-2 shrink-0 rounded-full';

function Row({ label, done, children }: { label: string; done: boolean; children: React.ReactNode }): React.JSX.Element {
  return (
    <li className="flex gap-3">
      <span aria-hidden="true" className={`${DOT} ${done ? 'bg-emerald-500' : 'bg-[#4361EE] motion-safe:animate-pulse'}`} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-900">
          {label}
          <span className={`ml-2 text-xs font-normal ${done ? 'text-emerald-700' : 'text-slate-500'}`}>{done ? 'Ready' : 'Getting ready'}</span>
        </p>
        {children}
      </div>
    </li>
  );
}

export function NarrationReadiness({ load, onStart, onCancel, title, setup, zIndex }: NarrationReadinessProps): React.JSX.Element | null {
  const [status, setStatus] = useState<NarrationReadinessStatus | null>(null);
  // The voice can keep up (or nothing can be made, or waited long enough, or the viewer pressed Start now).
  const [voiceReady, setVoiceReady] = useState(false);
  const [skipped, setSkipped] = useState(false);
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
    const skipTimer = setTimeout(() => alive && setCanSkip(true), START_NOW_AFTER_MS);
    const poll = async () => {
      try {
        const s = await load();
        if (!alive) return;
        if (s === null) {
          setVoiceReady(true);
          return;
        }
        order.current = s.captions.map((c) => c.text);
        setStatus(s);
        const waited = (Date.now() - t0) / 1000;
        // No studio voice, nothing to read, a buffer that will hold, or waited long enough: the voice is ready.
        if (s.voice === null || s.total === 0 || bufferReady(s.captions, s.rate, s.ready_captions) || waited >= s.max_wait_seconds) {
          setVoiceReady(true);
          return;
        }
      } catch {
        if (!alive) return;
        // Asked again for a while (a check can fail while the page is still loading); then nothing works, and the
        // browser voice reads the whole demo, which is never a reason not to play it.
        if (Date.now() - t0 >= FAILED_CHECK_GRACE_MS) {
          setVoiceReady(true);
          return;
        }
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

  const setupDone = setup ? setup.done : true;
  const voiceDone = voiceReady || skipped;
  // Both ready: play. Start now never skips the setup: the demo's first screen needs its people.
  useEffect(() => {
    if (!voiceDone || !setupDone || started.current) return;
    started.current = true;
    startRef.current(order.current);
  }, [voiceDone, setupDone]);

  const captions = status?.captions ?? [];
  const longest = Math.max(1, ...captions.map((c) => c.text.length));
  const bars = (
    // One bar per caption, in play order, as tall as the caption is long: it fills as each gets its voice.
    <div className={`${setup ? 'mt-3 h-10' : 'mt-6 h-16'} flex items-end gap-[3px]`} aria-hidden="true">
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
  );
  const voiceText =
    status === null
      ? voiceReady
        ? 'Read in your browser\u2019s own voice.'
        : 'Checking which captions already have their voice.'
      : status.voice === null
        ? 'Read in your browser\u2019s own voice.'
        : `${status.ready} of ${status.total} captions have their voice.`;

  return (
    <div
      data-porter-chrome=""
      className="fixed inset-0 flex items-center justify-center overflow-y-auto bg-slate-900/30 p-4 backdrop-blur-sm"
      style={{ zIndex: zIndex ?? 2147483000 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="narration-readiness-title"
    >
      <div className="my-auto w-[min(460px,100%)] rounded-[2rem] border border-white bg-white/85 p-6 text-slate-700 shadow-2xl backdrop-blur-xl sm:p-8">
        <p id="narration-readiness-title" className="text-lg font-semibold text-slate-900">
          {setup ? 'Getting the demo ready' : 'Getting the narration ready'}
        </p>
        {title ? <p className="mt-1 text-sm text-slate-500">{title}</p> : null}

        {setup ? (
          <ul className="mt-6 space-y-5" role="status" aria-live="polite">
            <Row label="People and data" done={setupDone}>
              <p className="mt-0.5 text-xs text-slate-500">
                {setupDone ? 'Everyone in the demo is signed up, with their test data in place.' : setup.status ?? 'Setting up the people and data this demo shows.'}
              </p>
            </Row>
            <Row label="Narration" done={voiceDone}>
              <p className="mt-0.5 text-xs text-slate-500">{skipped && !voiceReady ? 'Captions without their voice yet are read in your browser\u2019s own voice.' : voiceText}</p>
              {bars}
            </Row>
          </ul>
        ) : (
          <>
            {bars}
            <p className="mt-4 text-sm" role="status" aria-live="polite">
              {status === null ? voiceText : `${voiceText} The demo starts as soon as the rest can keep up.`}
            </p>
          </>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
          {onCancel ? (
            <button type="button" onClick={onCancel} className="whitespace-nowrap rounded-full bg-slate-900/5 px-4 py-2 text-sm font-medium text-slate-700 outline-none hover:bg-slate-900/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]/40">
              {setup ? 'Stop' : 'Cancel'}
            </button>
          ) : null}
          {canSkip && !voiceDone ? (
            <button type="button" onClick={() => setSkipped(true)} className="whitespace-nowrap rounded-full bg-[#4361EE] px-4 py-2 text-sm font-medium text-white outline-none hover:bg-[#3651d4] focus-visible:ring-2 focus-visible:ring-[#4361EE]/40">
              {setup && !setupDone ? 'Start as soon as it is set up' : 'Start now'}
            </button>
          ) : null}
        </div>
        {canSkip && !voiceDone ? <p className="mt-3 text-xs text-slate-500">Starting now reads any caption that is not ready in your browser&apos;s own voice.</p> : null}
      </div>
    </div>
  );
}
