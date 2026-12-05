/**
 * The judge's flags on one draft and what became of each (owner 2026-12-05, Portify plan porter-resource-memory 18d):
 * the claim, the worker's answer (what it changed, or why it cannot), and the replay verdict. The product sends them
 * with the flags a person must weigh first; this keeps that order.
 */
import * as React from 'react';

export type WorkAuditFlagStatus = 'open' | 'fix_claimed' | 'verified' | 'maintained';

export interface WorkAuditFlag {
  id: number;
  line: number | null;
  claim: string;
  status: WorkAuditFlagStatus;
  worker_note?: string | null;
  replay_note?: string | null;
  rounds?: number;
}

const LABEL: Record<WorkAuditFlagStatus, { text: string; tone: string }> = {
  maintained: { text: 'Stands: for you to weigh', tone: 'bg-amber-100 text-amber-800' },
  open: { text: 'Not answered yet', tone: 'bg-red-100 text-red-700' },
  fix_claimed: { text: 'Fixed, waiting for the auditor', tone: 'bg-slate-900/5 text-slate-700' },
  verified: { text: 'Fixed and confirmed', tone: 'bg-emerald-100 text-emerald-800' },
};

export function WorkAuditFlags({ flags }: { flags: WorkAuditFlag[] }): React.JSX.Element | null {
  if (flags.length === 0) {
    return null;
  }
  const settled = flags.filter((f) => f.status === 'verified').length;

  return (
    <details className="mt-1" open={flags.some((f) => f.status !== 'verified')}>
      <summary className="cursor-pointer text-[11px] font-medium text-slate-600 outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]">
        The auditor raised {flags.length} {flags.length === 1 ? 'flag' : 'flags'}; {settled} fixed and confirmed
      </summary>
      <ul className="mt-1 space-y-1.5" aria-label="Audit flags">
        {flags.map((f) => (
          <li key={f.id} className="rounded-lg bg-white/70 px-2 py-1.5 text-[11px] text-slate-700">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`whitespace-nowrap rounded-full px-2 py-0.5 font-medium ${LABEL[f.status].tone}`}>{LABEL[f.status].text}</span>
              <span className="text-slate-400">{f.line !== null ? `Line ${f.line}` : 'The whole walk'}</span>
            </div>
            <p className="mt-1 break-words text-slate-900">{f.claim}</p>
            {f.worker_note ? (
              <p className="mt-0.5 break-words">
                <span className="text-slate-400">{f.status === 'maintained' && !f.replay_note ? 'Why it could not be fixed: ' : 'What was changed: '}</span>
                {f.worker_note}
              </p>
            ) : null}
            {f.replay_note ? (
              <p className="mt-0.5 break-words">
                <span className="text-slate-400">The auditor's replay{f.rounds && f.rounds > 1 ? ` (round ${f.rounds})` : ''}: </span>
                {f.replay_note}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </details>
  );
}
