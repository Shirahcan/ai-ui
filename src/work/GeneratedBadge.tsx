/**
 * The badges a generated register row carries (Porter work sessions): it was generated, and what its audit said.
 * Shared by the work card's draft review and the register, so both read the same.
 */
import * as React from 'react';

export type GeneratedState = 'draft' | 'approved' | 'sent_back' | 'retired';

const pill = 'inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium';

export function GeneratedBadge({ state, audit }: { state?: GeneratedState | null; audit?: 'audited' | 'needs_review' | null }): React.JSX.Element {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span className={`${pill} bg-violet-50 text-violet-700`} title="Porter generated this">Generated</span>
      {state === 'draft' ? <span className={`${pill} bg-slate-900/5 text-slate-600`}>Draft</span> : null}
      {state === 'sent_back' ? <span className={`${pill} bg-amber-50 text-amber-700`}>Sent back</span> : null}
      {state === 'retired' ? <span className={`${pill} bg-slate-900/5 text-slate-500`}>Retired</span> : null}
      {audit === 'audited' ? <span className={`${pill} bg-emerald-50 text-emerald-700`}>Audited</span> : null}
      {audit === 'needs_review' ? <span className={`${pill} bg-red-50 text-red-700`}>Needs a person</span> : null}
    </span>
  );
}
