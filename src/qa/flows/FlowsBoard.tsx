/**
 * The tester's home (Portify plan flow-tester-passes-2026-12-09, 05b): every flow, grouped by whose story it is, with its
 * state, length and a kebab per row. Minis first (owner 2026-12-09: "we'll start with them"), journeys behind a filter.
 * Shared UI: the host passes the flows and an adapter, and opens a flow's panel itself.
 */
import * as React from 'react';

import { AUDIENCE_LABEL } from '../types';
import { flowStateLabel, type FlowRunnerKind, type FlowsAdapter, type FlowSummary } from './types';

const pill = 'inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium';

const TONE: Record<string, string> = {
  open: 'bg-emerald-50 text-emerald-700',
  waiting: 'bg-slate-900/5 text-slate-600',
  sizes: 'bg-sky-50 text-sky-700',
  paused: 'bg-amber-50 text-amber-700',
};

export interface FlowsBoardProps {
  flows: FlowSummary[];
  kind: FlowRunnerKind;
  adapter: FlowsAdapter;
  onOpen(key: string): void;
  /** The host's kebab (Portify: its dropdown-menu primitives), drawn for each row with that row's actions. */
  renderMenu(flow: FlowSummary, items: FlowMenuItem[]): React.ReactNode;
}

export interface FlowMenuItem {
  label: string;
  disabled?: boolean;
  /** Why it is disabled, said beside it. */
  reason?: string;
  onSelect(): void;
}

type Filter = 'mini' | 'journey' | 'mine';

export function flowMenuItems(flow: FlowSummary, kind: FlowRunnerKind, adapter: FlowsAdapter, onOpen: (key: string) => void): FlowMenuItem[] {
  const closed = kind === 'tester' && !flow.state.open;
  const why = flow.state.paused ? 'Paused' : closed ? flowStateLabel(flow.state).label : undefined;

  return [
    { label: 'Open', onSelect: () => onOpen(flow.key) },
    ...(kind === 'tester'
      ? [{ label: flow.claim?.mine ? 'Claimed by you' : 'Claim', disabled: closed || flow.claim?.mine === true || (flow.claim !== null && !flow.claim.mine), reason: flow.claim && !flow.claim.mine ? 'Another tester has it' : why, onSelect: () => void adapter.claim(flow.key) }]
      : []),
    { label: 'Play the flow', disabled: closed || flow.state.paused, reason: why, onSelect: () => void adapter.start(flow.key, 'play') },
    { label: 'Walk it myself', disabled: closed || flow.state.paused, reason: why, onSelect: () => void adapter.start(flow.key, 'walk') },
    { label: 'Copy the key', onSelect: () => void adapter.copy(flow.key) },
  ];
}

export function FlowsBoard({ flows, kind, adapter, onOpen, renderMenu }: FlowsBoardProps): React.JSX.Element {
  const [filter, setFilter] = React.useState<Filter>('mini');
  const shown = flows.filter((f) => (filter === 'mine' ? f.claim?.mine === true : filter === 'journey' ? f.kind === 'journey' : f.kind !== 'journey'));
  // A tester sees their audiences first; everything else stays reachable below.
  const ordered = [...shown].sort((a, b) => Number(b.for_me) - Number(a.for_me));
  const groups = Array.from(new Set(ordered.map((f) => f.audience))).map((audience) => ({ audience, flows: ordered.filter((f) => f.audience === audience) }));
  const filters: { key: Filter; label: string }[] = [
    { key: 'mini', label: 'Mini flows' },
    { key: 'journey', label: 'Journeys' },
    { key: 'mine', label: 'Claimed by me' },
  ];

  return (
    <div className="space-y-6">
      <div role="tablist" aria-label="Which flows" className="flex w-fit flex-wrap gap-1.5 rounded-full border border-white bg-white/70 p-1.5">
        {filters.map((f) => (
          <button
            key={f.key}
            type="button"
            role="tab"
            aria-selected={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={`whitespace-nowrap rounded-full px-4 py-1.5 text-xs font-bold outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]/40 ${
              filter === f.key ? 'bg-[#4361EE] text-white shadow-sm' : 'text-slate-600 hover:text-[#4361EE]'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {groups.length === 0 ? (
        <p className="px-2 text-sm text-slate-500">
          {filter === 'mine' ? 'You have not claimed a flow yet. Claim an open one to make it yours for a week.' : 'No flows here yet. They appear as their stories are written.'}
        </p>
      ) : null}

      {groups.map((g) => (
        <section key={g.audience} aria-label={AUDIENCE_LABEL[g.audience] ?? g.audience}>
          <h2 className="px-2 text-xs font-bold text-slate-500">
            {AUDIENCE_LABEL[g.audience] ?? g.audience} <span className="font-normal">({g.flows.length})</span>
          </h2>
          <ul className="divide-y divide-slate-100">
            {g.flows.map((f) => {
              const state = flowStateLabel(f.state);

              return (
                <li key={f.key} className="flex items-start gap-3 px-2 py-4">
                  <button type="button" onClick={() => onOpen(f.key)} className="min-w-0 flex-1 rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]/40">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-slate-900">{f.title}</span>
                      <span className={`${pill} ${TONE[state.tone]}`}>{state.label}</span>
                      {f.claim?.mine ? <span className={`${pill} bg-[#4361EE]/10 text-[#4361EE]`}>Yours</span> : null}
                      {f.claim && !f.claim.mine ? <span className={`${pill} bg-slate-900/5 text-slate-600`}>Claimed</span> : null}
                    </span>
                    {f.story ? <span className="mt-0.5 block text-sm text-slate-500">{f.story}</span> : null}
                    <span className="mt-1 block text-xs text-slate-500">
                      {f.persona ? `As ${f.persona}` : null}
                      {f.persona && f.minutes ? '; ' : null}
                      {f.minutes ? `about ${f.minutes} minutes` : null}
                    </span>
                  </button>
                  {renderMenu(f, flowMenuItems(f, kind, adapter, onOpen))}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
