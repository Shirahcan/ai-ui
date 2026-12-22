import React, { useCallback, useEffect, useRef, useState } from 'react';
import { highlight } from './demo';
import { FloatingPanel } from '../../components/FloatingPanel';
import { runTabStep } from './runner';
import { keepOutOf } from './targets';
import type { Walk, WalkAdapter, WalkTarget } from './types';
import { ASSIST_OPEN, type AssistAdapter, type AssistRun, type AssistStep, type AssistSummary } from './assist';

export interface AssistRuntimeProps {
  adapter: AssistAdapter;
  /** How often the tab asks for its open run while nothing is happening. */
  pollMs?: number;
  /** How long requests stay marked after a step acts (a click's request may start a moment later). */
  settleMs?: number;
  /** The host's own assistant panels (a CSS selector): never acted in while a run is open. */
  keepOut?: string;
}

/** Drawn by this package: its bars, cards and the assistant's floating parts. */
const OWN_PARTS = '[data-assist-bar], [data-porter-chrome]';

type Phase = 'idle' | 'acting' | 'asking' | 'yours' | 'upload' | 'expired' | 'paused' | 'ended';

const pill = 'whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]';

/** `**bold**` in a says line, drawn as bold (nothing else is parsed). */
function Says({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
        part.startsWith('**') && part.endsWith('**') ? <strong key={i} className="font-semibold text-slate-900">{part.slice(2, -2)}</strong> : <React.Fragment key={i}>{part}</React.Fragment>,
      )}
    </>
  );
}

/**
 * Runs a Porter assist in this tab (plan porter-assist 05a). Reads (goto, look, typing into a field) run straight on;
 * a step that may change something waits on the bar for **Do it** (a click: no key ever confirms a write); a step the
 * person presses themselves is ringed and the run ends there; a button the page does not draw stops the run. Every end
 * shows what was done and what was not.
 */
export function AssistRuntime({ adapter, pollMs = 1500, settleMs = 1500, keepOut }: AssistRuntimeProps) {
  const [run, setRun] = useState<AssistRun | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [summary, setSummary] = useState<AssistSummary | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [target, setTarget] = useState<WalkTarget | null>(null);
  const busy = useRef(false);
  const paused = useRef(false);
  const alive = useRef(true);

  const end = useCallback((ended: { run: AssistRun; summary: AssistSummary | null }) => {
    setRun(ended.run);
    setSummary(ended.summary);
    setPhase('ended');
    keepOutOf(null);
  }, []);

  const tick = useCallback(async () => {
    if (busy.current || paused.current) return;
    busy.current = true;
    try {
      let current = await adapter.live();
      const open = current !== null && ASSIST_OPEN.includes(current.status);
      keepOutOf(open ? (keepOut ? `${OWN_PARTS}, ${keepOut}` : OWN_PARTS) : null);
      if (!current || !open) {
        setPhase((p) => (p === 'ended' ? p : 'idle'));
        return;
      }
      setRun(current);
      if (current.inputs_needed.length > 0) {
        setPhase('expired');
        return;
      }
      while (alive.current && !paused.current && current && ASSIST_OPEN.includes(current.status)) {
        const step: AssistStep | undefined = current.steps[current.cursor];
        if (!step) return;
        const aimed = Array.isArray(step.args.target) && step.args.target.length === 2 ? (step.args.target as WalkTarget) : null;
        setTarget(aimed);
        if (step.never) {
          // Taken there, shown what it does, and left: the person presses it themselves after the run ends.
          setPhase('yours');
          end(await adapter.record(current.id, step.idx, 'stopped_for_user'));
          return;
        }
        if (step.verb === 'upload') {
          setPhase('upload');
          return; // the person chooses the file; Continue records it
        }
        if (step.write && !step.yes) {
          if (current.status !== 'waiting_for_yes') current = (await adapter.record(current.id, step.idx, 'waiting_for_yes')).run;
          setRun(current);
          setPhase('asking');
          return; // Do it (a click) carries on
        }
        setPhase('acting');
        adapter.marking(current.id, step.idx);
        const walk = { id: current.id, saved: {} } as unknown as Walk;
        const shim = { navigate: adapter.navigate, specimen: () => Promise.reject(new Error('An assist uploads only the file you choose.')) } as unknown as WalkAdapter;
        const ran = await runTabStep(step, { adapter: shim, walk, since: Date.now() });
        if (step.write) await new Promise((r) => setTimeout(r, settleMs));
        adapter.marking(null, null);
        if (ran.status === 'failed') {
          const missing = ran.evidence?.looked_for !== undefined;
          end(await adapter.record(current.id, step.idx, missing ? 'missing' : 'failed', ran.error ?? null));
          return;
        }
        const next = await adapter.record(current.id, step.idx, 'done', step.verb === 'goto' ? String(step.args.path ?? '') : null);
        if (next.summary) {
          end(next);
          return;
        }
        current = next.run;
        setRun(current);
        if (step.verb === 'goto') return; // the page changes; the next tick carries on there
      }
    } catch (e) {
      adapter.marking(null, null);
      setProblem(e instanceof Error ? e.message : String(e));
    } finally {
      busy.current = false;
    }
  }, [adapter, end, settleMs, keepOut]);

  useEffect(() => () => keepOutOf(null), []);

  useEffect(() => {
    alive.current = true;
    void tick();
    const t = setInterval(() => void tick(), pollMs);
    return () => {
      alive.current = false;
      clearInterval(t);
    };
  }, [tick, pollMs]);

  useEffect(() => (phase === 'ended' ? undefined : highlight(target)), [target, phase]);

  const step = run ? run.steps[run.cursor] : undefined;

  const doIt = async () => {
    if (!run || !step) return;
    setProblem(null);
    try {
      setRun(await adapter.yes(run.id, step.idx));
      setPhase('acting');
      void tick();
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    }
  };
  const uploaded = async () => {
    if (!run || !step) return;
    try {
      await adapter.yes(run.id, step.idx);
      const next = await adapter.record(run.id, step.idx, 'done', 'the file you chose');
      if (next.summary) end(next);
      else {
        setRun(next.run);
        void tick();
      }
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    }
  };
  const stop = async () => {
    if (!run) return;
    paused.current = false;
    try {
      end(await adapter.stop(run.id));
    } catch (e) {
      setProblem(e instanceof Error ? e.message : String(e));
    }
  };
  const pause = () => {
    paused.current = !paused.current;
    setPhase(paused.current ? 'paused' : 'acting');
    if (!paused.current) void tick();
  };

  if (!run || phase === 'idle') return null;

  const line =
    phase === 'ended' ? summary?.text ?? 'I have finished.'
    : phase === 'asking' ? step?.says ?? 'I am about to change something.'
    : phase === 'yours' ? `${step?.says ?? ''} Press it yourself when you are ready.`
    : phase === 'upload' ? `Choose your file in **${(step?.args.target as WalkTarget | undefined)?.[1] ?? 'the upload'}**, then press Continue.`
    : phase === 'expired' ? 'I no longer have the details you gave me. Ask me to start this again.'
    : phase === 'paused' ? 'Paused.'
    : 'I am doing this step…';

  return (
    // Moves and folds into a strip like every floating card (FloatingPanel, owner 2026-12-08).
    <FloatingPanel
      id="assist"
      label="Doing it for you"
      anchor="bottom-center"
      attrs={{ 'data-demo-bar': '', 'data-assist-bar': '' }}
      role={null}
      ariaLive="polite"
      className="flex max-h-[min(70dvh,calc(100dvh-2.5rem-var(--floating-dock-offset,0px)))] w-[min(560px,calc(100vw-2rem))] flex-col rounded-[1.5rem] border border-white bg-white/90 text-slate-700 shadow-2xl backdrop-blur-xl"
      headerClassName="-mb-3 px-2 pt-2"
      busy={phase === 'acting'}
      strip={`${run.title ?? 'Doing it for you'}${phase === 'asking' || phase === 'yours' || phase === 'upload' ? ' · waiting for you' : phase === 'paused' ? ' · paused' : ''}`}
    >
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4">
        <p className="text-xs text-slate-500">{run.title ?? 'Doing it for you'}{run.steps.length ? ` · step ${Math.min(run.cursor + 1, run.steps.length)} of ${run.steps.length}` : ''}</p>
        <p className="mt-1 whitespace-pre-line text-base leading-snug text-slate-800"><Says text={line} /></p>
        {problem ? <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{problem}</p> : null}
      </div>
      <div data-porter-chrome="" className="flex shrink-0 flex-wrap items-center gap-2 px-5 pb-4 pt-3">
        {phase === 'ended' || phase === 'expired' ? (
          <button type="button" onClick={() => (phase === 'expired' ? void stop() : (setRun(null), setPhase('idle')))} className={`${pill} bg-slate-900/5 text-slate-700 hover:bg-slate-900/10`}>Close</button>
        ) : (
          <>
            {phase === 'asking' ? <button type="button" onClick={() => void doIt()} className={`${pill} bg-[#4361EE] px-4 font-semibold text-white hover:bg-[#3651d4]`}>Do it</button> : null}
            {phase === 'upload' ? <button type="button" onClick={() => void uploaded()} className={`${pill} bg-[#4361EE] px-4 font-semibold text-white hover:bg-[#3651d4]`}>Continue</button> : null}
            {phase === 'acting' || phase === 'paused' ? <button type="button" onClick={pause} className={`${pill} bg-slate-900/5 text-slate-700 hover:bg-slate-900/10`}>{phase === 'paused' ? 'Resume' : 'Pause'}</button> : null}
            <button type="button" onClick={() => void stop()} className={`${pill} bg-red-50 text-red-700 hover:bg-red-100 focus-visible:ring-red-400`}>Stop</button>
          </>
        )}
      </div>
    </FloatingPanel>
  );
}
