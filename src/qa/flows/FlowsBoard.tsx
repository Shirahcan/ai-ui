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

/** Flows whose checks name no suite yet, last on the board (the register's own "Not yet sorted"). */
const UNSORTED = { key: 'suite:unsorted', title: 'Not yet sorted' };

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
  // By the register's suites when the host says them (owner 2026-12-16: "flows and demos should use similar register's
  // suites/groups on the left panel"), A to Z with "Not yet sorted" last; an older host groups by audience as before.
  const bySuite = flows.some((f) => f.suite);
  const groupOf = (f: FlowSummary): { key: string; title: string } =>
    bySuite ? f.suite ?? UNSORTED : { key: f.audience, title: AUDIENCE_LABEL[f.audience] ?? f.audience };
  const groups = Array.from(new Map(ordered.map((f) => [groupOf(f).key, groupOf(f)])).values())
    .sort((a, b) => (bySuite ? Number(a.key === UNSORTED.key) - Number(b.key === UNSORTED.key) || a.title.localeCompare(b.title) : 0))
    .map((g) => ({ ...g, flows: ordered.filter((f) => groupOf(f).key === g.key) }));
  // Folded like the register's suites; one group (or a search for "mine") opens by itself.
  const [opened, setOpened] = React.useState<Set<string>>(() => new Set());
  const isOpen = (key: string) => groups.length === 1 || filter === 'mine' || opened.has(key);
  const toggle = (key: string) =>
    setOpened((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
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
        <section key={g.key} aria-label={g.title}>
          <h2>
            <button
              type="button"
              aria-expanded={isOpen(g.key)}
              onClick={() => toggle(g.key)}
              className="flex w-full items-center gap-2 rounded-2xl px-3 py-2 text-left outline-none hover:bg-white/80 focus-visible:ring-2 focus-visible:ring-[#4361EE]/40"
            >
              <span aria-hidden className={`w-3 shrink-0 text-xs text-slate-400 transition-transform ${isOpen(g.key) ? 'rotate-90' : ''}`}>▸</span>
              <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">{g.title}</span>
              <span className="shrink-0 text-xs tabular-nums text-slate-500">
                {g.flows.length} {g.flows.length === 1 ? 'flow' : 'flows'}
              </span>
            </button>
          </h2>
          {isOpen(g.key) ? (
          <ul className="ml-5 divide-y divide-slate-100">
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
                      {/* Grouped by suite, a row says whose story it is (the audience grouping said it in its heading). */}
                      {bySuite ? <span className={`${pill} bg-slate-900/5 text-slate-600`}>For {(AUDIENCE_LABEL[f.audience] ?? f.audience).toLowerCase()}</span> : null}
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
          ) : null}
        </section>
      ))}
    </div>
  );
}
