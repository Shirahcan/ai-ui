/**
 * How ready a register node is to be tested (Portify plan testing-meeting 19c; qa-kit 0.22 curation). Curated work
 * shows nothing: it is the normal state. A first draft reads "Draft"; set-aside work reads "Paused", its reason on
 * hover. Neither can be claimed, so the badge also says why a Claim action is missing.
 */
import * as React from 'react';

import type { Curation } from './types';

const pill = 'inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium';

export function curationReason(curation?: Curation | null, note?: string | null): string | null {
  if (curation === 'draft') {
    return note ? `A first draft: its checks are not curated yet. ${note}` : 'A first draft: its checks are not curated yet, so it cannot be claimed.';
  }
  if (curation === 'paused') {
    return note ? `Paused: ${note}` : 'Paused: it cannot be claimed for now.';
  }

  return null;
}

export function CurationBadge({ curation, note }: { curation?: Curation | null; note?: string | null }): React.JSX.Element | null {
  const reason = curationReason(curation, note);
  if (reason === null) {
    return null;
  }

  return curation === 'paused'
    ? <span className={`${pill} bg-amber-50 text-amber-700`} title={reason}>Paused</span>
    : <span className={`${pill} bg-slate-900/5 text-slate-600`} title={reason}>Draft</span>;
}
