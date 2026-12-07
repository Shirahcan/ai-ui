'use client';

import * as React from 'react';

/**
 * A helper the assistant made for one stuck person, waiting for an admin (Portify disposable helpers 05c, moved here
 * 2026-12-07 so every product reviews helpers the same way): the page as they will see it (the product renders it),
 * what each form would do as them (a dry run: nothing changed), any flag the independent judge still has, and Send
 * (open for N days) or Send back with what to change.
 */
export interface WorkHelperProposal {
  title: string;
  purpose: string;
  person?: { name: string; email: string };
  page_nodes?: unknown[];
  dry_run?: Record<string, { steps: string[] }>;
  flags?: string[];
  /** What is broken on the platform itself, when that is why the person was stuck; sending files a platform report. */
  platform_issue?: string | null;
}

export interface WorkHelperDecision {
  decision: 'approve' | 'send_back';
  note?: string;
  days?: number;
}

export interface WorkHelperReviewProps {
  proposal: WorkHelperProposal;
  onDecide: (d: WorkHelperDecision) => Promise<void>;
  /** The product draws the page as the person will see it (its PML renderer and theme). */
  renderPage: (nodes: unknown[]) => React.ReactNode;
  /** The days the admin may keep it open for; the product's own bounds. */
  dayChoices?: number[];
}

const DEFAULT_DAYS = [1, 3, 7, 14, 30];

export function WorkHelperReview({ proposal, onDecide, renderPage, dayChoices = DEFAULT_DAYS }: WorkHelperReviewProps): React.JSX.Element {
  const [days, setDays] = React.useState(dayChoices.includes(7) ? 7 : dayChoices[0]);
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const forms = Object.entries(proposal.dry_run ?? {});
  const flags = proposal.flags ?? [];

  const decide = async (d: WorkHelperDecision) => {
    setBusy(true);
    try {
      await onDecide(d);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5 text-sm text-slate-700">
      <div className="space-y-1">
        <p className="font-semibold text-slate-900">{proposal.title}</p>
        {proposal.person && <p className="text-slate-500">For {proposal.person.name} ({proposal.person.email})</p>}
        <p>{proposal.purpose}</p>
      </div>

      <section className="space-y-2">
        <h3 className="text-xs font-semibold text-slate-500">What they will see</h3>
        <div className="rounded-2xl border border-slate-200 bg-white p-4">
          {proposal.page_nodes && proposal.page_nodes.length > 0
            ? renderPage(proposal.page_nodes)
            : <p className="text-slate-500">The page has nothing to show.</p>}
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-semibold text-slate-500">What it would do as them (a dry run: nothing changed)</h3>
        {forms.length === 0 && <p className="text-slate-500">No form ran.</p>}
        {forms.map(([key, run]) => (
          <div key={key} className="rounded-2xl bg-slate-50 px-3 py-2">
            <p className="text-xs font-medium text-slate-500">Form &quot;{key}&quot;</p>
            {run.steps.length === 0
              ? <p>It changes nothing.</p>
              : <ul className="list-disc pl-5">{run.steps.map((s, i) => <li key={i}>{s}</li>)}</ul>}
          </div>
        ))}
      </section>

      {flags.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-xs font-semibold text-amber-700">The independent judge still flags</h3>
          <ul className="list-disc space-y-1 rounded-2xl bg-amber-50 py-2 pl-8 pr-3 text-amber-900">
            {flags.map((f, i) => <li key={i}>{f}</li>)}
          </ul>
        </section>
      )}

      {proposal.platform_issue && (
        <section className="space-y-1 rounded-2xl bg-slate-50 p-3">
          <h3 className="text-xs font-semibold text-slate-700">The platform is at fault, so sending this also files a platform report</h3>
          <p className="text-sm text-slate-700">{proposal.platform_issue}</p>
        </section>
      )}

      <section className="space-y-3 border-t border-slate-200 pt-4">
        <label className="flex flex-wrap items-center gap-2">
          <span>Keep it open for</span>
          <select
            className="rounded-full border border-slate-200 bg-white px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            {dayChoices.map((d) => <option key={d} value={d}>{d} {d === 1 ? 'day' : 'days'}</option>)}
          </select>
          <span className="text-slate-500">or until it is used once</span>
        </label>
        <button
          type="button"
          disabled={busy}
          className="whitespace-nowrap rounded-full bg-[#4361EE] px-4 py-2 font-medium text-white outline-none hover:bg-[#3651d4] focus-visible:ring-2 focus-visible:ring-[#4361EE] focus-visible:ring-offset-2 disabled:opacity-50"
          onClick={() => decide({ decision: 'approve', days })}
        >
          Send to {proposal.person?.name ?? 'them'}
        </button>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-slate-500">Or send it back with what to change</span>
          <textarea
            className="w-full rounded-2xl border border-slate-200 bg-white px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <button
          type="button"
          disabled={busy || note.trim() === ''}
          className="whitespace-nowrap rounded-full bg-slate-900/5 px-4 py-2 font-medium text-slate-700 outline-none hover:bg-slate-900/10 focus-visible:ring-2 focus-visible:ring-[#4361EE] disabled:opacity-50"
          onClick={() => decide({ decision: 'send_back', note: note.trim() })}
        >
          Send back
        </button>
      </section>
    </div>
  );
}
