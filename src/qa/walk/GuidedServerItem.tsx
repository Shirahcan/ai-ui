import React, { useState } from 'react';
import type { GuideItem, GuideServerResult } from './types';

/**
 * One `server` item of a guided run's checklist (Portify owner 2026-12-10): what the platform does for the tester
 * because no person can (moving the test's clock, simulating an event, checking a record no page shows). It runs by
 * itself when the tester reaches it; each line then says how it went, in the server's own words.
 */
export function GuidedServerItem({ index, item, result, running, isNext, onRun }: {
  index: number;
  item: GuideItem;
  result: GuideServerResult | null;
  running: boolean;
  isNext: boolean;
  onRun: ((index: number) => void) | null;
}) {
  // Folds like every other part (Portify owner 2026-12-10): open by itself when it is the one to do now (2026-12-22),
  // while it runs, and when a line failed, so a failure is never hidden behind a fold.
  const [chosen, setChosen] = useState<boolean | null>(null);
  const failed = result?.state === 'failed';
  const isOpen = chosen ?? (running || failed || (isNext && !result));
  const bodyId = `guided-server-part-${index}`;
  const border = failed ? 'border-red-200 bg-red-50/70' : result ? 'border-emerald-200 bg-emerald-50/60' : isNext ? 'border-[#4361EE]/40 bg-[#4361EE]/5' : 'border-slate-200 bg-white/70';
  const mark = (status: string | undefined) => (status === 'passed' ? '✓' : status === 'failed' ? '✕' : status === 'not_run' ? '–' : '•');
  const tone = (status: string | undefined) => (status === 'passed' ? 'text-emerald-700' : status === 'failed' ? 'text-red-700' : 'text-slate-400');

  return (
    <li className={`rounded-xl border px-3 py-2 ${border}`}>
      <div className="flex items-start justify-between gap-2">
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={bodyId}
          onClick={() => setChosen(!isOpen)}
          className="flex min-w-0 flex-1 items-start gap-1 text-left text-xs font-medium text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]"
        >
          <span aria-hidden="true" className={`mt-px inline-block text-slate-400 transition-transform ${isOpen ? 'rotate-90' : ''}`}>›</span>
          <span className="min-w-0 flex-1">
            {index + 1}. The platform does this for you
            <span className="font-normal text-slate-500">
              {running ? ', working on it now…' : result ? (failed ? ', and something did not pass' : ', done') : ', when you reach it'}
            </span>
          </span>
        </button>
        {!result && !running && onRun ? (
          // Only once the part before it is ticked done (Portify owner 2026-12-10): it checks what that part did.
          <button
            type="button"
            disabled={!isNext}
            title={isNext ? undefined : 'Tick the part before this one as done first'}
            onClick={() => onRun(index)}
            className="whitespace-nowrap rounded-full bg-[#4361EE] px-3 py-1 text-[11px] font-medium text-white outline-none hover:bg-[#3651d4] focus-visible:ring-2 focus-visible:ring-[#4361EE] disabled:cursor-not-allowed disabled:opacity-50"
          >
            Run it
          </button>
        ) : null}
      </div>
      <div id={bodyId} hidden={!isOpen}>
      {item.intro ? <p className="mt-1 text-xs text-slate-600">{item.intro}</p> : null}
      <ul className="mt-1.5 space-y-1" aria-live="polite">
        {item.lines.map((line, j) => {
          const r = result?.lines[j];
          return (
            <li key={j} className="flex items-start gap-2 text-xs text-slate-700">
              <span aria-hidden="true" className={`w-3 shrink-0 font-semibold ${tone(r?.status)}`}>{running ? '…' : mark(r?.status)}</span>
              <span className="min-w-0">
                {line.tip ? <span className="font-semibold text-slate-600">Tip: </span> : null}
                {line.text}
                {r?.said ? <span className={`block ${r.status === 'failed' ? 'text-red-700' : 'text-slate-500'}`}>{r.said}</span> : null}
                <span className="sr-only">{r ? ` (${r.status.replace('_', ' ')})` : ''}</span>
              </span>
            </li>
          );
        })}
      </ul>
      </div>
    </li>
  );
}
