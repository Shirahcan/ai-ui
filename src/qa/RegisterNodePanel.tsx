import React from 'react';

import { AtomicStrip } from './AtomicStrip';
import { AUDIENCE_LABEL, isAtomicChild, KIND_LABEL, PHASE_LABEL, shareFor, type RegisterNode, type RegisterPhase } from './types';

export interface RegisterNodePanelProps {
  node: RegisterNode;
  /** The product's row menu for this node (claim, release, start a run, copy). One kebab: the product's own. */
  renderActions?: (node: RegisterNode) => React.ReactNode;
  /** A tester's display name from their id. */
  nameOf?: (testerId: string) => string;
  onOpenScenario?: (key: string) => void;
  /** Opens another node (a child that is not a check). */
  onOpen?: (key: string) => void;
  /** The viewer's testing: developer testing (every check) or UI/UX testing (what a person sees). */
  phase?: RegisterPhase;
  /** Show keys and scenario codes. Off for non-technical testers, who never see them. */
  showKeys?: boolean;
}

const VERDICT: Record<string, string> = {
  passed: 'bg-emerald-50 text-emerald-700',
  failed: 'bg-red-50 text-red-700',
  abandoned: 'bg-slate-100 text-slate-600',
  open: 'bg-[#4361EE]/10 text-[#4361EE]',
};

const VERDICT_WORD: Record<string, string> = { passed: 'Passed', failed: 'Failed', abandoned: 'Stopped', open: 'In progress' };

function Progress({ label, atomics, tested, strong }: { label: string; atomics: number; tested: number; strong: boolean }): React.JSX.Element {
  const percent = atomics > 0 ? Math.round((100 * tested) / atomics) : 0;

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline gap-2">
        <span className={`tabular-nums ${strong ? 'text-2xl font-semibold text-slate-800' : 'text-base font-semibold text-slate-600'}`}>{percent}%</span>
        <span className="text-sm text-slate-500">{label}: {tested} of {atomics} check{atomics === 1 ? '' : 's'} passed</span>
      </div>
      <AtomicStrip atomics={atomics} tested={tested} max={80} />
    </div>
  );
}

/**
 * One node of the test register: what it is, how far both testing phases have got, who holds it, its checks (for a
 * part, each check with its state), the scenarios that cover it and its last runs. It never writes: actions come from
 * the product (`renderActions`), which hands them to Porter's confirm cards.
 */
export function RegisterNodePanel({ node, renderActions, nameOf = (id) => id, onOpenScenario, onOpen, phase = 'dev', showKeys = true }: RegisterNodePanelProps): React.JSX.Element {
  const { unit, coverage } = node;
  const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');
  const dev = shareFor(coverage, 'dev');
  const ux = shareFor(coverage, 'ux');
  const kind = unit.level === 'atomic' ? 'Check' : KIND_LABEL[unit.kind] ?? KIND_LABEL[unit.level] ?? unit.kind.replace(/_/g, ' ');
  const holderPhase = (p?: RegisterPhase) => (p === 'ux' ? ' for UI/UX testing' : ' for developer testing');

  return (
    <section className="space-y-5" aria-label={unit.title}>
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-slate-500">
            {unit.path && unit.path.length > 0 ? `${unit.path.map((p) => p.title).join(' › ')} · ${kind}` : kind}
          </p>
          <h3 className="mt-0.5 text-lg font-semibold leading-snug text-slate-800">{unit.title}</h3>
          {unit.description && <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{unit.description}</p>}
          {unit.audiences && unit.audiences.length > 0 && (
            <p className="mt-2 flex flex-wrap items-center gap-1.5" aria-label="Who it is for">
              <span className="text-xs text-slate-500">For</span>
              {unit.audiences.map((a) => (
                <span key={a} className="whitespace-nowrap rounded-full bg-[#4361EE]/10 px-2 py-0.5 text-xs text-[#4361EE]">
                  {AUDIENCE_LABEL[a] ?? a}
                </span>
              ))}
            </p>
          )}
          {showKeys && <p className="mt-1 break-all text-xs text-slate-400">{unit.key}</p>}
        </div>
        {renderActions?.(node)}
      </header>

      {unit.excluded ? (
        <p className="rounded-2xl bg-slate-50 px-4 py-3 text-sm text-slate-600">Not tested here: {unit.excluded}</p>
      ) : (
        <div className="space-y-3">
          {/* The viewer's own phase leads; the other is shown smaller, so everyone sees where it is in the two steps. */}
          {phase === 'ux' ? (
            <>
              <Progress label={PHASE_LABEL.ux} {...ux} strong />
              <Progress label={PHASE_LABEL.dev} {...dev} strong={false} />
            </>
          ) : (
            <>
              <Progress label={PHASE_LABEL.dev} {...dev} strong />
              {ux.atomics > 0 ? (
                <Progress label={PHASE_LABEL.ux} {...ux} strong={false} />
              ) : (
                <p className="text-xs text-slate-500">Nothing here is seen by a person, so it has no UI/UX testing.</p>
              )}
            </>
          )}
        </div>
      )}

      {node.holders.length > 0 && (
        <p className="text-sm text-slate-600">
          {node.holders.map((h) => `${nameOf(h.tester)} is testing ${h.unit_key === unit.key ? 'this' : showKeys ? h.unit_key : 'part of this'}${holderPhase(h.phase)} until ${when(h.expires_at)}`).join('; ')}.
        </p>
      )}

      <div>
        <h4 className="text-sm font-semibold text-slate-700">{unit.level === 'unit' ? 'Checks' : 'Inside it'}</h4>
        {node.children.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">Nothing inside this yet.</p>
        ) : (
          <ul className="mt-2 divide-y divide-slate-100">
            {node.children.map((c) => (
              <li key={c.key} className="flex items-center gap-3 py-2">
                {isAtomicChild(c) ? (
                  <CheckRow title={c.title} description={c.description ?? null} excluded={c.excluded} dev={c.tested === true} ux={c.ux_tested ?? null} phase={phase} />
                ) : (
                  <button type="button" onClick={() => onOpen?.(c.key)} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]/40">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-slate-700">{c.title}</span>
                      {c.description && (
                        <span title={c.description} className="block truncate text-xs text-slate-500">
                          {c.description}
                        </span>
                      )}
                    </span>
                    <AtomicStrip {...shareFor(c, phase)} max={10} wrap={false} className="shrink-0" />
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
                  {showKeys && <span className="shrink-0 text-xs font-medium text-slate-500">{s.key}</span>}
                  <span className="min-w-0 flex-1 truncate text-sm text-slate-700">{s.title}</span>
                  <span className="shrink-0 whitespace-nowrap rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                    {s.drafting ? 'Being written' : s.drafting_error ? 'Draft failed' : s.status === 'approved' ? (showKeys ? `v${s.version ?? 1}` : 'Ready') : s.status === 'draft' ? 'Draft' : s.status}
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
                <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs ${VERDICT[r.verdict] ?? VERDICT.abandoned}`}>{VERDICT_WORD[r.verdict] ?? r.verdict}</span>
                <span className="min-w-0 flex-1 truncate text-slate-700">
                  {showKeys && r.scenario ? `${r.scenario} by ` : 'By '}
                  {nameOf(r.tester)}
                  {r.phase === 'ux' ? ', UI/UX testing' : ''}
                </span>
                <span className="shrink-0 text-xs text-slate-400">{when(r.started_at)}</span>
                {r.finding_id && <span className="shrink-0 text-xs text-red-600">Problem reported</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** One check: its developer state, and its UI/UX state when a person sees it. The viewer's phase reads first. */
function CheckRow({ title, description, excluded, dev, ux, phase }: { title: string; description: string | null; excluded: string | null; dev: boolean; ux: boolean | null; phase: RegisterPhase }): React.JSX.Element {
  const mine = phase === 'ux' ? ux === true : dev;
  const word = excluded
    ? 'Not tested here'
    : phase === 'ux'
      ? ux
        ? 'Tried'
        : dev
          ? 'Ready to try'
          : 'Waiting for the developers'
      : dev
        ? ux === null
          ? 'Passed'
          : ux
            ? 'Passed, tried by UI/UX'
            : 'Passed, UI/UX next'
        : 'Not tested yet';

  return (
    <>
      <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${excluded ? 'bg-slate-300' : mine ? 'bg-[#4361EE]' : 'border border-slate-300 bg-white'}`} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-slate-700">{title}</span>
        {description && <span className="block text-xs leading-relaxed text-slate-500">{description}</span>}
      </span>
      <span className="shrink-0 text-xs text-slate-500">{word}</span>
    </>
  );
}
