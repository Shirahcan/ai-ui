/**
 * Reviewing one sub-feature's drafts on the work card (plan porter-work-sessions 09d): each check with its
 * expectations, its walk (collapsed), its badges and audit findings. Approve one or all, edit a walk (the product
 * saves it), or send back with a note (required).
 */
import * as React from 'react';
import { GeneratedBadge } from './GeneratedBadge';
import { WorkAuditFlags, type WorkAuditFlag } from './WorkAuditFlags';

export interface WorkDraft {
  key: string;
  title: string;
  description?: string;
  expectations?: { kind: string; text: string }[];
  walk?: { id: string; engine: string; script: string } | null;
  /** `flags`: the judge's findings and what became of each (the flag loop); `findings` are the older plain list. */
  audit?: { passed: boolean; needs_review?: boolean; findings?: string[]; flags?: WorkAuditFlag[] } | null;
}

export type WorkDraftAction = 'approve' | 'edit' | 'send_back';

export interface WorkDraftDecision {
  draft_ids: string[];
  action: WorkDraftAction;
  note?: string;
  /** For edit: walk id => the edited BWL text. */
  edits?: Record<string, string>;
}

export interface WorkDraftReviewProps {
  drafts: WorkDraft[];
  /** What a draft is, e.g. "demo" for a walkthrough session (default "test"); "s" makes the plural. */
  noun?: string;
  summary?: string;
  onDecide: (d: WorkDraftDecision) => Promise<void>;
}

const field = 'w-full rounded-xl border border-slate-200 bg-white/80 px-3 py-2 text-sm text-slate-800 outline-none focus:border-[#4361EE] focus:ring-2 focus:ring-[#4361EE]/20';
const small = 'whitespace-nowrap rounded-full px-2 py-1 text-[11px] text-slate-600 outline-none hover:bg-slate-900/5 focus-visible:ring-2 focus-visible:ring-[#4361EE] disabled:opacity-60';
const primary = 'whitespace-nowrap rounded-full bg-[#4361EE] px-4 py-1.5 text-xs font-semibold text-white outline-none hover:bg-[#3651d4] focus-visible:ring-2 focus-visible:ring-[#4361EE] disabled:opacity-60';
const quiet = 'whitespace-nowrap rounded-full bg-slate-900/5 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none hover:bg-slate-900/10 focus-visible:ring-2 focus-visible:ring-[#4361EE] disabled:opacity-60';

export function WorkDraftReview({ drafts, summary, onDecide, noun = 'test' }: WorkDraftReviewProps): React.JSX.Element {
  const [open, setOpen] = React.useState<string | null>(null);
  const [editing, setEditing] = React.useState<string | null>(null);
  const [text, setText] = React.useState('');
  const [sendBack, setSendBack] = React.useState<string[] | null>(null);
  const [note, setNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const decide = async (d: WorkDraftDecision) => {
    setBusy(true);
    try {
      await onDecide(d);
      setEditing(null);
      setSendBack(null);
      setNote('');
    } finally {
      setBusy(false);
    }
  };

  const all = drafts.map((d) => d.key);

  return (
    <div role="group" aria-label="Drafts to review">
      <p className="text-xs font-medium text-[#4361EE]">Porter drafted {drafts.length} {drafts.length === 1 ? noun : `${noun}s`}</p>
      {summary ? <p className="mt-1 break-words text-sm text-slate-900">{summary}</p> : null}
      <ul className="mt-2 space-y-2">
        {drafts.map((d) => {
          const audit = d.audit ? (d.audit.passed ? 'audited' : d.audit.needs_review ? 'needs_review' : null) : null;
          return (
            <li key={d.key} className="rounded-xl border border-slate-900/5 bg-white/60 px-3 py-2">
              <div className="flex flex-wrap items-center gap-2">
                <p className="min-w-0 flex-1 break-words text-xs font-semibold text-slate-900">{d.title}</p>
                <GeneratedBadge state="draft" audit={audit} />
              </div>
              {d.description ? <p className="mt-1 text-xs text-slate-600">{d.description}</p> : null}
              {d.expectations && d.expectations.length ? (
                <ul className="mt-1 list-disc pl-4 text-xs text-slate-700">
                  {d.expectations.map((e, i) => <li key={i}><span className="text-slate-400">{e.kind}:</span> {e.text}</li>)}
                </ul>
              ) : null}
              {d.audit?.flags && d.audit.flags.length ? <WorkAuditFlags flags={d.audit.flags} /> : null}
              {!d.audit?.flags?.length && d.audit?.findings && d.audit.findings.length && !d.audit.passed ? (
                <ul className="mt-1 space-y-0.5 text-[11px] text-red-700">
                  {d.audit.findings.map((f, i) => <li key={i}>{f}</li>)}
                </ul>
              ) : null}
              {d.walk ? (
                editing === d.key ? (
                  <div className="mt-2 space-y-2">
                    <label className="sr-only" htmlFor={`w-${d.key}`}>Walk for {d.title}</label>
                    <textarea id={`w-${d.key}`} rows={8} className={`${field} font-mono text-xs`} value={text} onChange={(e) => setText(e.target.value)} />
                    <div className="flex gap-2">
                      <button type="button" className={primary} disabled={busy || text.trim() === ''} onClick={() => void decide({ draft_ids: [d.key], action: 'edit', edits: { [d.walk!.id]: text } })}>Save walk</button>
                      <button type="button" className={quiet} onClick={() => setEditing(null)}>Cancel</button>
                    </div>
                  </div>
                ) : open === d.key ? (
                  <pre className="mt-2 max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-900/5 px-2 py-1 font-mono text-[11px] text-slate-800">{d.walk.script}</pre>
                ) : null
              ) : null}
              <div className="mt-2 flex flex-wrap gap-1">
                <button type="button" className={small} disabled={busy} onClick={() => void decide({ draft_ids: [d.key], action: 'approve' })}>Approve</button>
                {d.walk ? <button type="button" className={small} onClick={() => setOpen(open === d.key ? null : d.key)}>{open === d.key ? 'Hide walk' : 'Show walk'}</button> : null}
                {d.walk ? <button type="button" className={small} onClick={() => { setEditing(d.key); setText(d.walk!.script); }}>Edit walk</button> : null}
                <button type="button" className={small} onClick={() => setSendBack([d.key])}>Send back</button>
              </div>
            </li>
          );
        })}
      </ul>
      {sendBack ? (
        <form
          className="mt-3 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (note.trim() !== '') void decide({ draft_ids: sendBack, action: 'send_back', note: note.trim() });
          }}
        >
          <label className="text-xs text-slate-600" htmlFor="drafts-note">What should Porter change{sendBack.length === 1 ? '' : ' in these'}?</label>
          <textarea id="drafts-note" rows={2} className={field} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex gap-2">
            <button type="submit" className={primary} disabled={busy || note.trim() === ''}>Send back</button>
            <button type="button" className={quiet} onClick={() => setSendBack(null)}>Cancel</button>
          </div>
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={primary} disabled={busy || drafts.length === 0} onClick={() => void decide({ draft_ids: all, action: 'approve' })}>Approve all</button>
          <button type="button" className={quiet} disabled={busy} onClick={() => setSendBack(all)}>Send all back</button>
        </div>
      )}
    </div>
  );
}
