import React from 'react';

import { AtomicStrip } from './AtomicStrip';
import { GeneratedBadge } from '../work/GeneratedBadge';
import { BehaviourCheck } from './BehaviourCheck';
import { checkState, isAtomicChild, shareFor, type RegisterNode, type RegisterPhase } from './types';

type Child = RegisterNode['children'][number];

export interface PanelChecksProps {
  node: RegisterNode;
  phase: RegisterPhase;
  onOpen?: (key: string) => void;
  renderCheckActions?: (check: Child, node: RegisterNode) => React.ReactNode;
}

/**
 * What is inside a node, in the order a tester needs it: what it must DO (behaviour checks, each a test to follow),
 * then the other checks the code yields, then who may reach it (the generated access checks, folded away because
 * Porter runs them with no AI). For a code part, the behaviour checks elsewhere that exercise it come first.
 */
export function PanelChecks({ node, phase, onOpen, renderCheckActions }: PanelChecksProps): React.JSX.Element {
  const { unit } = node;
  const parts = node.children.filter((c) => !isAtomicChild(c));
  const behaviour = node.children.filter((c) => isAtomicChild(c) && c.group === 'behaviour' && c.spec);
  const access = node.children.filter((c) => isAtomicChild(c) && c.group === 'access');
  const other = node.children.filter((c) => isAtomicChild(c) && !behaviour.includes(c) && !access.includes(c));
  const exercised = node.exercised_by ?? [];

  return (
    <div className="space-y-5">
      {exercised.length > 0 && (
        <div>
          <h4 className="text-sm font-semibold text-slate-700">What it must do</h4>
          <p className="mt-0.5 text-xs text-slate-500">The feature&apos;s behaviour checks that go through this.</p>
          <ul className="mt-2 divide-y divide-slate-100">
            {exercised.map((e) => (
              <li key={e.key ?? e.title} className="flex items-center gap-3 py-2">
                <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${e.tested ? 'bg-[#4361EE]' : 'border border-slate-300 bg-white'}`} />
                {e.key && onOpen ? (
                  <button type="button" onClick={() => onOpen(e.key as string)} className="min-w-0 flex-1 rounded-lg text-left text-sm text-slate-700 outline-none hover:text-[#4361EE] focus-visible:ring-2 focus-visible:ring-[#4361EE]/40">
                    {e.title}
                  </button>
                ) : (
                  <span className="min-w-0 flex-1 text-sm text-slate-700">{e.title}</span>
                )}
                <span className="shrink-0 text-xs text-slate-500">{e.tested ? 'Passed' : 'Not tested yet'}</span>
                {/* The same actions as the check itself (run, walk, claim), so it can be acted on from the code part it runs through. */}
                {e.key ? renderCheckActions?.({ key: e.key, title: e.title, level: 'atomic', group: 'behaviour', tested: e.tested } as Child, node) : null}
              </li>
            ))}
          </ul>
        </div>
      )}

      {behaviour.length > 0 && (
        <div>
          <h4 className="text-sm font-semibold text-slate-700">What it must do</h4>
          <ul className="mt-2 divide-y divide-slate-100">
            {behaviour.map((c) => (
              <li key={c.key} className="py-2.5">
                <BehaviourCheck
                  title={c.title}
                  spec={c.spec!}
                  buildsOn={c.builds_on}
                  dev={c.tested === true}
                  ux={c.ux_tested ?? null}
                  overseer={c.overseer_tested ?? null}
                  walkVerified={c.walk_proven}
                  lastWalk={c.last_walk}
                  phase={phase}
                  onOpen={onOpen}
                  actions={renderCheckActions?.(c, node)}
                  defaultOpen={behaviour.length === 1}
                />
              </li>
            ))}
          </ul>
        </div>
      )}

      {(parts.length > 0 || other.length > 0 || (behaviour.length === 0 && access.length === 0)) && (
        <div>
          <h4 className="text-sm font-semibold text-slate-700">{unit.level === 'unit' ? 'Checks' : 'Inside it'}</h4>
          {node.children.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">Nothing inside this yet.</p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100">
              {parts.map((c) => (
                <li key={c.key} className="flex items-center gap-3 py-2">
                  <button type="button" onClick={() => onOpen?.(c.key)} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]/40">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-slate-700">{c.title}</span>
                      {c.source === 'generated' ? <span className="mt-0.5 block"><GeneratedBadge state={c.review_state} /></span> : null}
                      {c.description && (
                        <span title={c.description} className="block truncate text-xs text-slate-500">
                          {c.description}
                        </span>
                      )}
                    </span>
                    <AtomicStrip {...shareFor(c, phase)} max={10} wrap={false} className="shrink-0" />
                  </button>
                </li>
              ))}
              {other.map((c) => (
                <li key={c.key} className="flex items-center gap-3 py-2">
                  <CheckRow check={c} phase={phase} />
                  {renderCheckActions?.(c, node)}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {access.length > 0 && (
        <details className="group rounded-2xl bg-slate-50/60 px-4 py-2">
          <summary className="cursor-pointer list-none rounded-lg py-1 text-sm font-semibold text-slate-700 outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]/40">
            Access: who may reach it{' '}
            <span className="font-normal text-slate-500">
              ({access.filter((c) => c.tested === true).length} of {access.length} passed)
            </span>
          </summary>
          <ul className="mt-1 divide-y divide-slate-100">
            {access.map((c) => (
              <li key={c.key} className="flex items-center gap-3 py-2">
                <CheckRow check={c} phase={phase} />
                {renderCheckActions?.(c, node)}
              </li>
            ))}
          </ul>
        </details>
      )}

      <p className="text-xs text-slate-400">Showing {node.children_shown}.</p>
    </div>
  );
}

/** One plain check: its developer state, and its UI/UX state when a person sees it. The viewer's phase reads first. */
export function CheckRow({ check, phase }: { check: Child; phase: RegisterPhase }): React.JSX.Element {
  const dev = check.tested === true;
  const state = checkState(phase, dev, check.ux_tested ?? null, check.overseer_tested ?? null);
  const mine = state.mine;
  const word = check.excluded
    ? 'Not tested here'
    : phase === 'dev' && !dev && check.runnable === false
      ? 'Porter cannot run this yet'
      : state.word;

  return (
    <>
      <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${check.excluded ? 'bg-slate-300' : mine ? 'bg-[#4361EE]' : 'border border-slate-300 bg-white'}`} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-slate-700">{check.title}</span>
        {check.source === 'generated' ? <span className="mt-0.5 block"><GeneratedBadge state={check.review_state} /></span> : null}
        {check.description && <span className="block text-xs leading-relaxed text-slate-500">{check.description}</span>}
      </span>
      <span className="shrink-0 text-xs text-slate-500">{word}</span>
    </>
  );
}
