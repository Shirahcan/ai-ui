/**
 * The live list of what Porter did in a work session (plan porter-work-sessions 09a): first-person summaries, each
 * expandable to its evidence, the step in progress pinned with a spinner.
 */
import * as React from 'react';
import type { WorkStep } from './types';

const MARK: Record<string, string> = {
  need: '→', result: '✓', refused: '!', say: '“', question: '?', answer: '↩', proposal: '◆', decision: '✔', error: '✕',
};

const TONE: Record<string, string> = {
  refused: 'text-amber-700', error: 'text-red-700', question: 'text-[#4361EE]', proposal: 'text-[#4361EE]', decision: 'text-emerald-700',
};

/** Evidence as readable text, cut so one huge capture cannot swamp the card. */
function evidence(data: Record<string, unknown>): string {
  const text = JSON.stringify(data, null, 2);
  return text.length > 4000 ? `${text.slice(0, 4000)}\n…` : text;
}

export function WorkSteps({ steps, working }: { steps: WorkStep[]; working: boolean }): React.JSX.Element {
  const [open, setOpen] = React.useState<number | null>(null);
  const last = steps[steps.length - 1];
  // The step in progress: Porter asked for a tool and its result is not back yet.
  const pending = working && last?.type === 'need' ? last.seq : null;

  if (steps.length === 0) {
    return <p className="px-1 py-2 text-xs text-slate-500">{working ? 'Starting…' : 'Nothing yet.'}</p>;
  }

  return (
    <ol className="space-y-1" aria-label="What Porter did">
      {steps.map((s) => {
        const hasData = s.data !== null && Object.keys(s.data).length > 0;
        const expanded = open === s.seq;
        return (
          <li key={s.seq} className="rounded-xl px-2 py-1.5 hover:bg-slate-900/[0.03]">
            <div className="flex items-start gap-2">
              <span aria-hidden className={`mt-0.5 w-4 shrink-0 text-center text-xs ${TONE[s.type] ?? 'text-slate-400'}`}>
                {pending === s.seq ? <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-[#4361EE] border-t-transparent" /> : MARK[s.type] ?? '·'}
              </span>
              <div className="min-w-0 flex-1">
                <p className={`break-words text-xs leading-relaxed ${s.type === 'say' ? 'italic text-slate-700' : 'text-slate-800'}`}>{s.summary}</p>
                {s.tool ? <p className="text-[11px] text-slate-400">{s.tool}</p> : null}
              </div>
              {hasData ? (
                <button
                  type="button"
                  onClick={() => setOpen(expanded ? null : s.seq)}
                  aria-expanded={expanded}
                  className="shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] text-slate-500 outline-none hover:bg-slate-900/5 focus-visible:ring-2 focus-visible:ring-[#4361EE]"
                >
                  {expanded ? 'Hide' : 'Details'}
                </button>
              ) : null}
            </div>
            {expanded && s.data ? (
              <pre className="mt-1 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-900/5 px-2 py-1 text-[11px] text-slate-700">{evidence(s.data)}</pre>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
