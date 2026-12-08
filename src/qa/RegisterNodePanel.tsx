import React from 'react';

import { CurationBadge, curationReason } from './CurationBadge';
import { AtomicStrip } from './AtomicStrip';
import { PanelChecks } from './PanelChecks';
import { AUDIENCE_LABEL, KIND_LABEL, PHASE_LABEL, shareFor, type RegisterNode, type RegisterPhase } from './types';

export interface RegisterNodePanelProps {
  node: RegisterNode;
  /** The product's row menu for this node (claim, release, start a run, copy). One kebab: the product's own. */
  renderActions?: (node: RegisterNode) => React.ReactNode;
  /** A tester's display name from their id. */
  nameOf?: (testerId: string) => string;
  /** Opens another node (a child that is not a check). */
  onOpen?: (key: string) => void;
  /** The viewer's testing: developer testing (every check) or UI/UX testing (what a person sees). */
  phase?: RegisterPhase;
  /** Show keys. Off for non-technical testers, who never see them. */
  showKeys?: boolean;
  /** The product's menu for ONE check (claim, run with Porter, walk it in my browser, ask, copy). */
  renderCheckActions?: (check: Child, node: RegisterNode) => React.ReactNode;
  /** 1.133.0: reads the next page of this node's children (the same loader the tree takes). */
  fetchNode?: (key: string, offset?: number) => Promise<RegisterNode>;
}

type Child = RegisterNode['children'][number];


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
 * part, each check with its state). The legacy scenarios and their runs are no longer shown (owner 2026-12-01). It never writes: actions come from
 * the product (`renderActions`), which hands them to Porter's confirm cards.
 */
export function RegisterNodePanel({ node, renderActions, nameOf = (id) => id, onOpen, phase = 'dev', showKeys = true, renderCheckActions, fetchNode }: RegisterNodePanelProps): React.JSX.Element {
  const { unit, coverage } = node;
  const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');
  const dev = shareFor(coverage, 'dev');
  const ux = shareFor(coverage, 'ux');
  const overseer = shareFor(coverage, 'overseer');
  const kind = unit.level === 'atomic' ? 'Check' : KIND_LABEL[unit.kind] ?? KIND_LABEL[unit.level] ?? unit.kind.replace(/_/g, ' ');
  const holderPhase = (p?: RegisterPhase) => (p === 'overseer' ? ' for the overseer review' : p === 'ux' ? ' for UI/UX testing' : ' for developer testing');
  // Up one level (owner 2026-12-02: "a back button at the top of the panel that goes to the parent feature/sub feature").
  // The path runs from the top area down, so the parent is its last entry.
  const parent = unit.path && unit.path.length > 0 ? unit.path[unit.path.length - 1] : null;

  return (
    <section className="space-y-5" aria-label={unit.title}>
      {parent && onOpen && (
        <button
          type="button"
          onClick={() => onOpen(parent.key)}
          className="-ml-2 inline-flex max-w-full items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-sm font-medium text-[#4361EE] outline-none hover:bg-[#4361EE]/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]/40"
        >
          <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth={2}>
            <path d="M12.5 15 7.5 10l5-5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span className="truncate">Back to {parent.title}</span>
        </button>
      )}
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-xs text-slate-500">
            {unit.path && unit.path.length > 0 ? `${unit.path.map((p) => p.title).join(' › ')} · ${kind}` : kind}
          </p>
          <h3 className="mt-0.5 text-lg font-semibold leading-snug text-slate-800">{unit.title}</h3>
          {unit.curation && unit.curation !== 'curated' && (
            <p className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-slate-600">
              <CurationBadge curation={unit.curation} note={unit.curation_note} />
              <span>{curationReason(unit.curation, unit.curation_note)}</span>
            </p>
          )}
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
          {/* The viewer's own phase leads; the others are shown smaller, so everyone sees where it is in the three steps. */}
          {phase === 'overseer' ? (
            <>
              <Progress label={PHASE_LABEL.overseer} {...overseer} strong />
              <Progress label={PHASE_LABEL.ux} {...ux} strong={false} />
              <Progress label={PHASE_LABEL.dev} {...dev} strong={false} />
            </>
          ) : phase === 'ux' ? (
            <>
              <Progress label={PHASE_LABEL.ux} {...ux} strong />
              <Progress label={PHASE_LABEL.dev} {...dev} strong={false} />
              {overseer.atomics > 0 && <Progress label={PHASE_LABEL.overseer} {...overseer} strong={false} />}
            </>
          ) : (
            <>
              <Progress label={PHASE_LABEL.dev} {...dev} strong />
              {(node.cannot_run ?? 0) > 0 && (
                <p className="text-xs text-slate-500">
                  {node.cannot_run} of these {node.cannot_run === 1 ? 'is a kind' : 'are kinds'} Porter cannot run yet: run {node.cannot_run === 1 ? 'it' : 'them'} yourself, or wait for Porter to learn {node.cannot_run === 1 ? 'it' : 'them'}.
                </p>
              )}
              {ux.atomics > 0 ? (
                <>
                  <Progress label={PHASE_LABEL.ux} {...ux} strong={false} />
                  {overseer.atomics > 0 && <Progress label={PHASE_LABEL.overseer} {...overseer} strong={false} />}
                </>
              ) : (
                <p className="text-xs text-slate-500">Nothing here is seen by a person, so it has no UI/UX testing.</p>
              )}
            </>
          )}
        </div>
      )}

      {/* One bullet per claim (Portify owner 2026-12-07): joined with semicolons, a busy area read as one long paragraph. */}
      {/* Collapsible (Portify owner 2026-12-08: "keeps growing indefinitely - it should be collapsible"): open while it
          is short, folded once it is long, the count always in its heading. Keyed by node, so each area starts fresh. */}
      {node.holders.length > 0 && (
        <details key={`holders-${node.unit.key}`} open={node.holders.length <= 3} className="group text-sm text-slate-600">
          <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium text-slate-700 outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE] [&::-webkit-details-marker]:hidden">
            <svg aria-hidden viewBox="0 0 12 12" className="h-3 w-3 shrink-0 transition-transform group-open:rotate-90" fill="currentColor">
              <path d="M4 2.5 8 6 4 9.5z" />
            </svg>
            Being tested
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-600">{node.holders.length}</span>
          </summary>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {node.holders.map((h, i) => (
              <li key={`${h.tester}-${h.unit_key}-${h.phase ?? ''}-${i}`} className="break-words">
                {/* Named by its title (1.130.1): a raw key read as noise; the key stays only when no title came. */}
                {`${nameOf(h.tester)} is testing ${h.unit_key === unit.key ? 'this' : h.unit_title ? `"${h.unit_title}"` : showKeys ? h.unit_key : 'part of this'}${holderPhase(h.phase)} until ${when(h.expires_at)}${h.fixer && h.fixer !== h.tester ? `, and ${nameOf(h.fixer)} fixes what it finds` : ''}.`}
              </li>
            ))}
          </ul>
        </details>
      )}

      <PanelChecks key={node.unit.key} node={node} phase={phase} onOpen={onOpen} renderCheckActions={renderCheckActions} fetchNode={fetchNode} />

    </section>
  );
}
