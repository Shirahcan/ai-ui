import React from 'react';

import { AtomicStrip } from './AtomicStrip';
import { isAtomicChild, type RegisterNode } from './types';

export interface RegisterNodePanelProps {
  node: RegisterNode;
  /** The product's row menu for this node (claim, release, start a run, copy the key). One kebab: the product's own. */
  renderActions?: (node: RegisterNode) => React.ReactNode;
  /** A tester's display name from their id. */
  nameOf?: (testerId: string) => string;
  onOpenScenario?: (key: string) => void;
  /** Opens another node (a child that is not an atomic unit). */
  onOpen?: (key: string) => void;
}

const LEVEL: Record<string, string> = { suite: 'Suite', feature: 'Feature', unit: 'Unit', atomic: 'Atomic unit' };

const VERDICT: Record<string, string> = {
  passed: 'bg-emerald-50 text-emerald-700',
  failed: 'bg-red-50 text-red-700',
  abandoned: 'bg-slate-100 text-slate-600',
  open: 'bg-[#4361EE]/10 text-[#4361EE]',
};

/**
 * One node of the test register: what it is, how much of it is tested, who holds it, its children (for a unit, each
 * atomic unit with its state), the scenarios that cover it and its last runs. It never writes: actions come from the
 * product (`renderActions`), which hands them to Porter's confirm cards.
 */
export function RegisterNodePanel({ node, renderActions, nameOf = (id) => id, onOpenScenario, onOpen }: RegisterNodePanelProps): React.JSX.Element {
  const { unit, coverage } = node;
  const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');

  return (
    <section className="space-y-5" aria-label={unit.title}>
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-slate-500">{LEVEL[unit.level] ?? unit.level}, {unit.kind.replace('_', ' ')}</p>
          <h3 className="mt-0.5 text-lg font-semibold leading-snug text-slate-800">{unit.title}</h3>
          <p className="mt-1 break-all text-xs text-slate-400">{unit.key}</p>
        </div>
        {renderActions?.(node)}
      </header>

      {unit.excluded ? (
        <p className="rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-600">Not tested here: {unit.excluded}</p>
      ) : (
        <div className="space-y-2">
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-semibold tabular-nums text-slate-800">{coverage.percent}%</span>
            <span className="text-sm text-slate-500">tested, {coverage.tested} of {coverage.atomics} atomic units</span>
          </div>
          <AtomicStrip atomics={coverage.atomics} tested={coverage.tested} max={80} />
        </div>
      )}

      {node.holders.length > 0 && (
        <p className="text-sm text-slate-600">
          {node.holders.map((h) => `${nameOf(h.tester)} holds ${h.unit_key === unit.key ? 'this' : h.unit_key} until ${when(h.expires_at)}`).join('; ')}.
        </p>
      )}

      <div>
        <h4 className="text-sm font-semibold text-slate-700">{unit.level === 'unit' ? 'Atomic units' : 'Inside it'}</h4>
        {node.children.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">Nothing inside this yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100">
            {node.children.map((c) => (
              <li key={c.key} className="flex items-center gap-3 py-2">
                {isAtomicChild(c) ? (
                  <>
                    <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${c.excluded ? 'bg-slate-300' : c.tested ? 'bg-[#4361EE]' : 'border border-slate-300 bg-white'}`} />
                    <span className="min-w-0 flex-1 text-sm text-slate-700">{c.title}</span>
                    <span className="shrink-0 text-xs text-slate-500">{c.excluded ? 'Not tested here' : c.tested ? 'Tested' : 'Untested'}</span>
                  </>
                ) : (
                  <button type="button" onClick={() => onOpen?.(c.key)} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]/40">
                    <span className="min-w-0 flex-1 truncate text-sm text-slate-700">{c.title}</span>
                    <AtomicStrip atomics={c.atomics ?? 0} tested={typeof c.tested === 'number' ? c.tested : 0} max={10} wrap={false} className="shrink-0" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-1 text-xs text-slate-400">Showing {node.children_shown}.</p>
      </div>

      <div>
        <h4 className="text-sm font-semibold text-slate-700">Scenarios</h4>
        {node.scenarios.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No scenario covers this yet. Claim it and one is drafted for you to check.</p>
        ) : (
          <ul className="mt-2 space-y-1">
            {node.scenarios.map((s) => (
              <li key={s.key}>
                <button type="button" onClick={() => onOpenScenario?.(s.key)} className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left outline-none hover:bg-white/80 focus-visible:ring-2 focus-visible:ring-[#4361EE]/40">
                  <span className="shrink-0 text-xs font-medium text-slate-500">{s.key}</span>
                  <span className="min-w-0 flex-1 truncate text-sm text-slate-700">{s.title}</span>
                  <span className="shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                    {s.drafting ? 'Drafting' : s.drafting_error ? 'Draft failed' : s.status === 'approved' ? `v${s.version ?? 1}` : s.status}
                  </span>
                </button>
                {s.drafting_error && <p className="px-2 text-xs text-red-600">The draft failed: {s.drafting_error}. Claim it again to retry.</p>}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h4 className="text-sm font-semibold text-slate-700">Last runs</h4>
        {node.last_runs.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">Nobody has run a scenario on this yet.</p>
        ) : (
          <ul className="mt-2 space-y-1">
            {node.last_runs.map((r, i) => (
              <li key={`${r.scenario}-${r.started_at}-${i}`} className="flex items-center gap-2 text-sm">
                <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${VERDICT[r.verdict] ?? VERDICT.abandoned}`}>{r.verdict}</span>
                <span className="min-w-0 flex-1 truncate text-slate-700">{r.scenario} by {nameOf(r.tester)}</span>
                <span className="shrink-0 text-xs text-slate-400">{when(r.started_at)}</span>
                {r.finding_id && <span className="shrink-0 text-xs text-red-600">Finding filed</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
