import React, { useEffect, useRef, useState } from 'react';
import { voices as browserVoices } from './narrate';
import { AFTER_PRESS_MS, RECORDER_CHANNEL, RecordingRefused, startRecording, type Recording, type RecorderMessage, type VoiceKind } from './record';
import { canFade } from './recordFade';

export interface StudioVoice {
  id: string;
  label: string;
}

export interface DemoRecorderProps {
  title: string;
  /** The studio voices ai-service offers; empty means studio voice is not set up (the option says so). */
  studioVoices: StudioVoice[];
  /** Why studio voice cannot be used, when it cannot (e.g. no speech credential); shown on the option. */
  studioUnavailable?: string | null;
  /** Start the demo run (the product's play endpoint); resolves the run id. */
  startRun(): Promise<string>;
  /** The run's status, asked every couple of seconds: the recording ends with it. */
  runStatus(runId: string): Promise<{ live: boolean; stopped: boolean }>;
  /** Stop the run (Stop during a recording). */
  stopRun(runId: string): Promise<void>;
  /** A studio clip for a caption, in that voice (the product caches clips by text); null to stay silent. */
  clipFor(text: string, voice: string): Promise<string | null>;
  /** Keep the finished video. */
  upload(file: Blob, meta: { durationMs: number; voiceKind: VoiceKind }): Promise<void>;
  onError?(e: unknown): void;
}

const LAST = 'qa-demo:record-choice';
const pill = 'whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]';

function readLast(): { kind: VoiceKind; studio: string | null; browser: string | null } {
  try {
    const v = JSON.parse(window.localStorage.getItem(LAST) ?? 'null');
    if (v && (v.kind === 'studio' || v.kind === 'browser')) return v;
  } catch {
    // A convenience only.
  }
  return { kind: 'studio', studio: null, browser: null };
}

/**
 * The recorder window (plan porter-walkthrough-demos 06d): choose the voice, share the demo tab (or the screen), and
 * the demo plays itself, narrated, while this window records it. It lives through every reload of the demo tab.
 * Bounded to the viewport; the body scrolls and the actions stay reachable on a short screen.
 */
export function DemoRecorder(p: DemoRecorderProps) {
  const [choice, setChoice] = useState(readLast);
  const [machine, setMachine] = useState<SpeechSynthesisVoice[] | null>(null);
  const [stage, setStage] = useState<'choose' | 'recording' | 'saving' | 'done' | 'discarded'>('choose');
  const [error, setError] = useState<string | null>(null);
  // Both on each time it is opened, never remembered (Portify owner 2026-12-25: "the 2 toggles should be ON by default").
  const [skipLoading, setSkipLoading] = useState(true);
  const [fade, setFade] = useState(true);
  const [fadeOk] = useState(canFade);
  const rec = useRef<Recording | null>(null);
  const runId = useRef<string | null>(null);

  useEffect(() => {
    let alive = true;
    void browserVoices().then((v) => alive && setMachine(v));
    return () => {
      alive = false;
    };
  }, []);

  const studioVoice = choice.studio ?? p.studioVoices[0]?.id ?? null;
  const browserVoice = choice.browser ?? machine?.[0]?.name ?? null;
  const studioOk = p.studioVoices.length > 0 && !p.studioUnavailable;
  const browserOk = (machine?.length ?? 0) > 0;
  const canStart = choice.kind === 'studio' ? studioOk && !!studioVoice : browserOk;

  const remember = (next: typeof choice) => {
    setChoice(next);
    try {
      window.localStorage.setItem(LAST, JSON.stringify(next));
    } catch {
      // A convenience only.
    }
  };

  // While recording: read captions the demo tab asks for (studio), and end with the run.
  useEffect(() => {
    if (stage !== 'recording') return undefined;
    const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(RECORDER_CHANNEL) : null;
    let press: ReturnType<typeof setTimeout> | undefined;
    if (channel) {
      channel.onmessage = async (e: MessageEvent<RecorderMessage>) => {
        // Leave loading out: hold the recording from just after a press until the page has settled (at once when the
        // step only waits: there is no press to show).
        if ((e.data?.type === 'waiting' || e.data?.type === 'settled') && e.data.runId === runId.current) {
          clearTimeout(press);
          if (skipLoading && choice.kind === 'studio' && e.data.type === 'waiting') press = setTimeout(() => rec.current?.hold(true), e.data.still === true ? 0 : AFTER_PRESS_MS);
          else rec.current?.hold(false);
          return;
        }
        if (e.data?.type !== 'say') return;
        try {
          const url = choice.kind === 'studio' && studioVoice ? await p.clipFor(e.data.text, studioVoice) : null;
          if (url && rec.current) await rec.current.playClip(url);
        } catch (err) {
          p.onError?.(err);
        }
        channel.postMessage({ type: 'said', id: e.data.id } satisfies RecorderMessage);
      };
    }
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const watch = async () => {
      try {
        const s = runId.current ? await p.runStatus(runId.current) : null;
        if (s && !s.live) {
          if (s.stopped) {
            rec.current?.cancel();
            setStage('discarded');
          } else if (rec.current) {
            setStage('saving');
            const file = await rec.current.stop();
            await p.upload(file, { durationMs: rec.current.durationMs(), voiceKind: choice.kind });
            setStage('done');
          }
          return;
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
        p.onError?.(err);
      }
      if (alive) timer = setTimeout(watch, 2000);
    };
    timer = setTimeout(watch, 2000);
    return () => {
      alive = false;
      clearTimeout(timer);
      clearTimeout(press);
      channel?.close();
    };
    // The run, the voice and the product's callbacks are fixed once recording starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  const start = async () => {
    setError(null);
    try {
      rec.current = await startRecording(choice.kind, { fade: fade && skipLoading && choice.kind === 'studio' });
    } catch (e) {
      setError(e instanceof RecordingRefused ? e.message : e instanceof Error && e.name === 'NotAllowedError' ? 'Sharing was cancelled, so nothing is recording.' : e instanceof Error ? e.message : String(e));
      if (!(e instanceof RecordingRefused)) p.onError?.(e);
      return;
    }
    try {
      runId.current = await p.startRun();
      if (typeof BroadcastChannel !== 'undefined') {
        const c = new BroadcastChannel(RECORDER_CHANNEL);
        c.postMessage({ type: 'start', runId: runId.current, kind: choice.kind, voice: choice.kind === 'browser' ? browserVoice : studioVoice } satisfies RecorderMessage);
        c.close();
      }
      setStage('recording');
    } catch (e) {
      rec.current?.cancel();
      rec.current = null;
      setError(e instanceof Error ? e.message : String(e));
      p.onError?.(e);
    }
  };

  const stop = async () => {
    rec.current?.cancel();
    setStage('discarded');
    try {
      if (runId.current) await p.stopRun(runId.current);
    } catch (e) {
      p.onError?.(e);
    }
  };

  return (
    <div className="flex h-full max-h-screen min-h-0 flex-col bg-[#eef1fb] text-slate-700">
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-5">
        <p className="text-xs text-slate-500">Record a video</p>
        <h1 className="mt-0.5 text-lg font-semibold text-slate-900">{p.title}</h1>
        {stage === 'choose' ? (
          <fieldset className="mt-4 space-y-3">
            <legend className="text-sm font-medium text-slate-800">Who reads the captions?</legend>
            <label className={`block rounded-2xl border bg-white/80 p-4 ${choice.kind === 'studio' ? 'border-[#4361EE]' : 'border-white'} ${studioOk ? 'cursor-pointer' : 'opacity-60'}`}>
              <span className="flex items-center gap-2">
                <input type="radio" name="voice-kind" checked={choice.kind === 'studio'} disabled={!studioOk} onChange={() => remember({ ...choice, kind: 'studio' })} className="outline-none" />
                <span className="font-medium text-slate-900">Studio voice</span>
              </span>
              <span className="mt-1 block text-xs text-slate-600">The same clear voice on every computer. You share this demo&apos;s tab only.</span>
              {!studioOk ? <span className="mt-1 block text-xs text-amber-800">{p.studioUnavailable ?? 'No studio voice is set up yet.'}</span> : null}
              {studioOk && choice.kind === 'studio' ? (
                <select value={studioVoice ?? ''} onChange={(e) => remember({ ...choice, studio: e.target.value })} aria-label="Studio voice" className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none">
                  {p.studioVoices.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                </select>
              ) : null}
            </label>
            <label className={`block rounded-2xl border bg-white/80 p-4 ${choice.kind === 'browser' ? 'border-[#4361EE]' : 'border-white'} ${browserOk ? 'cursor-pointer' : 'opacity-60'}`}>
              <span className="flex items-center gap-2">
                <input type="radio" name="voice-kind" checked={choice.kind === 'browser'} disabled={!browserOk} onChange={() => remember({ ...choice, kind: 'browser' })} className="outline-none" />
                <span className="font-medium text-slate-900">This computer&apos;s voice</span>
              </span>
              <span className="mt-1 block text-xs text-slate-600">Free, and no AI. You share your entire screen with &ldquo;Share system audio&rdquo; ticked, so the whole screen is in the video.</span>
              {machine !== null && !browserOk ? <span className="mt-1 block text-xs text-amber-800">This browser has no voices to read with.</span> : null}
              {browserOk && choice.kind === 'browser' ? (
                <select value={browserVoice ?? ''} onChange={(e) => remember({ ...choice, browser: e.target.value })} aria-label="Computer voice" className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none">
                  {machine!.map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}
                </select>
              ) : null}
            </label>
            {choice.kind === 'studio' ? (
              <label className="flex cursor-pointer items-start gap-2 rounded-2xl border border-white bg-white/80 p-4">
                <input type="checkbox" checked={skipLoading} onChange={(e) => setSkipLoading(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#4361EE]" />
                <span>
                  <span className="block font-medium text-slate-900">Leave out loading</span>
                  <span className="mt-1 block text-xs text-slate-600">The recording pauses after each click or page change until the page is ready. A caption being read is never cut.</span>
                </span>
              </label>
            ) : null}
            {choice.kind === 'studio' ? (
              <label className={`flex items-start gap-2 rounded-2xl border border-white bg-white/80 p-4 ${skipLoading && fadeOk ? 'cursor-pointer' : 'opacity-60'}`}>
                <input type="checkbox" checked={fade && skipLoading && fadeOk} disabled={!skipLoading || !fadeOk} onChange={(e) => setFade(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#4361EE]" />
                <span>
                  <span className="block font-medium text-slate-900">Fade between pages</span>
                  <span className="mt-1 block text-xs text-slate-600">
                    {!fadeOk ? 'This browser cannot fade. Use Chrome or Edge on a computer.'
                      : skipLoading ? 'Where loading is left out, one page fades into the next instead of jumping to it.'
                      : 'Only where loading is left out.'}
                  </span>
                </span>
              </label>
            ) : null}
            <p className="text-xs text-slate-500">When you start, your browser asks what to share: pick the tab with the demo{choice.kind === 'browser' ? ' (or your whole screen)' : ''}. The demo then plays by itself; keep that tab open.</p>
          </fieldset>
        ) : (
          <p className="mt-4 text-sm text-slate-700" aria-live="polite">
            {stage === 'recording' ? 'Recording. The demo is playing in the other tab; this window stops by itself when it ends.'
              : stage === 'saving' ? 'Saving the video…'
              : stage === 'done' ? 'Saved. The video is on the demo in the Demos tab; you can close this window.'
              : 'Stopped. Nothing was kept, and the demo’s test data is being removed.'}
          </p>
        )}
        {error ? <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{error}</p> : null}
      </div>
      <div className="flex shrink-0 justify-end gap-2 px-5 pb-5 pt-3">
        {stage === 'choose' ? (
          <button type="button" onClick={() => void start()} disabled={!canStart} className={`${pill} bg-[#4361EE] text-white hover:bg-[#3651d4] disabled:opacity-40`}>Start recording</button>
        ) : stage === 'recording' ? (
          <button type="button" onClick={() => void stop()} className={`${pill} bg-red-50 text-red-700 hover:bg-red-100`}>Stop and discard</button>
        ) : (
          <button type="button" onClick={() => window.close()} className={`${pill} bg-slate-900/5 text-slate-700 hover:bg-slate-900/10`}>Close</button>
        )}
      </div>
    </div>
  );
}
