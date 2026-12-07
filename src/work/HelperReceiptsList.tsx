'use client';

import * as React from 'react';

/**
 * The helpers support made for one person, and what each one did (Portify disposable helpers 06c, "receipts on the
 * profile"). Staff open a person and read "what did we change for them?" here instead of asking around: each
 * helper's state, who made it, the platform report it filed, and every live run's plain steps, including a run that
 * went part of the way and how it was resolved. The product loads the rows (never the page, program or token) and
 * gives its card class; renders nothing when there are none, since an empty card on every profile reads as broken.
 */
export type HelperReceiptState = 'draft' | 'active' | 'used' | 'retired' | 'expired';

export interface HelperReceiptRun {
  ran_at: string | null;
  ok: boolean;
  steps: string[];
  stranded: boolean;
  resolved: boolean;
  resolution_note: string | null;
}

export interface HelperReceipt {
  id: string;
  title: string;
  purpose: string | null;
  state: HelperReceiptState;
  sent_by: string | null;
  created_at: string | null;
  expires_at: string | null;
  retired_reason: string | null;
  platform_report: string | null;
  runs: HelperReceiptRun[];
}

export interface HelperReceiptsListProps {
  helpers: HelperReceipt[];
  /** The product's card surface (its glass card, border and radius). */
  className?: string;
}

const STATE_LABEL: Record<HelperReceiptState, string> = {
  draft: 'Draft, not sent',
  active: 'Sent, not used yet',
  used: 'Used',
  retired: 'Stopped',
  expired: 'Expired unused',
};

const STATE_TONE: Record<HelperReceiptState, string> = {
  draft: 'bg-slate-100 text-slate-600',
  active: 'bg-blue-50 text-[#4361EE]',
  used: 'bg-emerald-50 text-emerald-700',
  retired: 'bg-amber-50 text-amber-700',
  expired: 'bg-slate-100 text-slate-500',
};

function day(iso: string | null): string {
  return iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '';
}

function runLine(run: HelperReceiptRun): string {
  const base = `${run.ok ? 'Ran' : 'Tried'} ${day(run.ran_at)}`.trim();
  if (!run.stranded) return base;
  return `${base}, went part of the way${run.resolved ? ' (resolved)' : ': needs an admin'}`;
}

export function HelperReceiptsList({ helpers, className = '' }: HelperReceiptsListProps): React.JSX.Element | null {
  if (helpers.length === 0) {
    return null;
  }

  return (
    <section className={`${className} p-6`} aria-labelledby="helper-receipts-heading">
      <h2 id="helper-receipts-heading" className="mb-4 text-base font-bold text-slate-900">Helpers made for them</h2>
      <ul className="space-y-4">
        {helpers.map((h) => {
          const meta = [
            h.sent_by ? `Made by ${h.sent_by}` : null,
            h.created_at ? day(h.created_at) : null,
            h.state === 'active' && h.expires_at ? `open until ${day(h.expires_at)}` : null,
            h.platform_report ? `platform report ${h.platform_report}` : null,
          ].filter(Boolean).join(', ');
          return (
            <li key={h.id} className="rounded-2xl border border-slate-200/70 bg-white/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-slate-900">{h.title}</p>
                <span className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${STATE_TONE[h.state]}`}>{STATE_LABEL[h.state]}</span>
              </div>
              {h.purpose && <p className="mt-1 text-sm text-slate-600">{h.purpose}</p>}
              {meta && <p className="mt-1 text-xs text-slate-500">{meta}</p>}
              {h.state === 'retired' && h.retired_reason && <p className="mt-1 text-xs text-amber-700">{h.retired_reason}</p>}
              {h.runs.map((run, i) => (
                <div key={i} className="mt-3 rounded-xl bg-slate-50/80 px-3 py-2">
                  <p className={`text-xs font-semibold ${run.ok && !(run.stranded && !run.resolved) ? 'text-slate-600' : 'text-amber-700'}`}>{runLine(run)}</p>
                  {run.steps.length > 0 && (
                    <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-700">
                      {run.steps.map((s, j) => <li key={j}>{s}</li>)}
                    </ul>
                  )}
                  {run.resolution_note && <p className="mt-1 text-xs text-slate-500">Resolved: {run.resolution_note}</p>}
                </div>
              ))}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
