import React, { useState } from 'react';

import { AtomicStrip } from './AtomicStrip';
import { GeneratedBadge } from '../work/GeneratedBadge';
import { BehaviourCheck, walkEnding } from './BehaviourCheck';
import { checkState, isAtomicChild, isPersonPhase, shareFor, type RegisterNode, type RegisterPhase } from './types';

type Child = RegisterNode['children'][number];

export interface PanelChecksProps {
  node: RegisterNode;
  phase: RegisterPhase;
  onOpen?: (key: string) => void;
  renderCheckActions?: (check: Child, node: RegisterNode) => React.ReactNode;
  /** 1.133.0: reads the next page of this node's children; without it the list stops at its first page, as before. */
  fetchNode?: (key: string, offset?: number) => Promise<RegisterNode>;
}

/**
 * What is inside a node, in the order a tester needs it: what it must DO (behaviour checks, each a test to follow),
 * then the other checks the code yields, then who may reach it (the generated access checks, folded away because
 * Porter runs them with no AI). For a code part, the behaviour checks elsewhere that exercise it come first.
 */
export function PanelChecks({ node, phase, onOpen, renderCheckActions, fetchNode }: PanelChecksProps): React.JSX.Element {
  const { unit } = node;
  // The pages read after the first (owner 2026-12-07: "X of Y" with no way to advance). The panel is keyed by its node,
  // so another node starts from its first page again.
  const [extra, setExtra] = useState<{ children: Child[]; last: RegisterNode } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const seen = new Set(node.children.map((c) => c.key));
  const children = extra ? [...node.children, ...extra.children.filter((c) => !seen.has(c.key))] : node.children;
  const last = extra?.last ?? node;
  const nextOffset = (last.children_offset ?? 0) + (last.children_page ?? last.children.length);
  const canMore = fetchNode !== undefined && last.children_more === true;
  const left = Math.max(1, (last.children_total ?? nextOffset) - nextOffset);
  const showMore = () => {
    if (!fetchNode || loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    fetchNode(unit.key, nextOffset)
      .then((page) => setExtra((prev) => ({ children: [...(prev?.children ?? []), ...page.children], last: page })))
      .catch((e: unknown) => setMoreError(e instanceof Error ? e.message : 'The rest of the list could not be read.'))
      .finally(() => setLoadingMore(false));
  };

  const parts = children.filter((c) => !isAtomicChild(c));
  const behaviour = children.filter((c) => isAtomicChild(c) && c.group === 'behaviour' && c.spec);
  // Checks nobody can run yet sit apart, folded, and say so (owner 2026-12-22: testers read "Porter cannot run this
  // yet" beside a row with no way to test it as something that had not passed, and reported it as a fault).
  const waiting = children.filter((c) => isAtomicChild(c) && !behaviour.includes(c) && awaitsItsTest(c, phase));
  const access = children.filter((c) => isAtomicChild(c) && c.group === 'access' && !waiting.includes(c));
  const other = children.filter((c) => isAtomicChild(c) && !behaviour.includes(c) && !access.includes(c) && !waiting.includes(c));
  const exercised = node.exercised_by ?? [];

  return (
    <div className="space-y-5">
      {exercised.length > 0 && (
        <div>
          <h4 className="text-sm font-semibold text-slate-700">What it must do</h4>
          <p className="mt-0.5 text-xs text-slate-500">The feature&apos;s behaviour checks that go through this.</p>
          <ul className="mt-2 divide-y divide-slate-100">
            {exercised.map((e) => {
              // 2026-12-14: the walk state rides along, so a proven check is badged, a stopped or failed walk says so
              // (never "Not tested yet"), and the actions offer its walk exactly as on the check itself.
              const ending = walkEnding(e.last_walk, e.tested);
              return (
                <li key={e.key ?? e.title} className="flex items-center gap-3 py-2">
                  <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${ending ? ending.dot : e.tested ? 'bg-[#4361EE]' : 'border border-slate-300 bg-white'}`} />
                  <span className="min-w-0 flex-1">
                    {e.key && onOpen ? (
                      <button type="button" onClick={() => onOpen(e.key as string)} className="rounded-lg text-left text-sm text-slate-700 outline-none hover:text-[#4361EE] focus-visible:ring-2 focus-visible:ring-[#4361EE]/40">
                        {e.title}
                      </button>
                    ) : (
                      <span className="text-sm text-slate-700">{e.title}</span>
                    )}
                    {e.walk_proven !== undefined && (
                      <span
                        className={`ml-2 inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 align-middle text-[11px] font-medium ${e.walk_proven ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'}`}
                      >
                        {e.walk_proven ? 'Verified walk' : 'Walk not verified'}
                      </span>
                    )}
                  </span>
                  <span className={`shrink-0 text-xs ${ending ? ending.tone : 'text-slate-500'}`} title={ending?.why ?? undefined}>
                    {ending ? ending.word : e.tested ? 'Passed' : 'Not tested yet'}
                  </span>
                  {/* The same actions as the check itself (run, walk, claim), so it can be acted on from the code part it runs through. */}
                  {e.key
                    ? renderCheckActions?.({ key: e.key, title: e.title, level: 'atomic', group: 'behaviour', tested: e.tested,
                        walk_proven: e.walk_proven, last_walk: e.last_walk } as Child, node)
                    : null}
                </li>
              );
            })}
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

      {(parts.length > 0 || other.length > 0 || (behaviour.length === 0 && access.length === 0 && waiting.length === 0)) && (
        <div>
          <h4 className="text-sm font-semibold text-slate-700">{unit.level === 'unit' ? 'Checks' : 'Inside it'}</h4>
          {children.length === 0 ? (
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

      {waiting.length > 0 && (
        <details className="group rounded-2xl bg-slate-50/60 px-4 py-2">
          <summary className="cursor-pointer list-none rounded-lg py-1 text-sm font-semibold text-slate-700 outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]/40">
            Not ready to test yet <span className="font-normal text-slate-500">({waiting.length})</span>
          </summary>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">
            The test for {waiting.length === 1 ? 'this one is' : 'these is'} still being written, so there is nothing for you to do here. It is not a fault, and you can leave {waiting.length === 1 ? 'it' : 'them'} out.
          </p>
          <ul className="mt-1 divide-y divide-slate-100">
            {waiting.map((c) => (
              <li key={c.key} className="flex items-center gap-3 py-2">
                <CheckRow check={c} phase={phase} />
                {renderCheckActions?.(c, node)}
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs text-slate-400">Showing {last.children_shown}.</p>
        {canMore && (
          <button
            type="button"
            onClick={showMore}
            disabled={loadingMore}
            className="whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium text-[#4361EE] outline-none hover:bg-[#4361EE]/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]/40 disabled:opacity-50"
          >
            {loadingMore ? 'Loading…' : left > (last.children_page ?? left) ? `Show ${last.children_page} more (${left} left)` : `Show the other ${left}`}
          </button>
        )}
        {moreError && <p role="alert" className="text-xs text-red-600">{moreError}</p>}
      </div>
    </div>
  );
}

/** A check with no test written for it: nobody has passed it, no walk of it ever ended, and nothing can run it. */
function awaitsItsTest(check: Child, phase: RegisterPhase): boolean {
  return phase === 'dev' && !check.excluded && check.runnable === false && check.tested !== true && !check.last_walk;
}

/** One plain check: its developer state, and its UI/UX state when a person sees it. The viewer's phase reads first. */
export function CheckRow({ check, phase }: { check: Child; phase: RegisterPhase }): React.JSX.Element {
  const dev = check.tested === true;
  const state = checkState(phase, dev, check.ux_tested ?? null, check.overseer_tested ?? null);
  const mine = state.mine;
  // A walked page check (role, loading, empty, error) says how its last walk ENDED, as a behaviour check does
  // (2026-12-17, tester Lanre: "after doing them... rather than pass or fail it still says not tested yet"). This row
  // read only the pass, so a failed or stopped page walk left it at "Not tested yet".
  // Every view, as BehaviourCheck (owner 2026-12-18: the register matches the last walk).
  const ended = check.excluded ? null : walkEnding(check.last_walk, dev);
  const word = check.excluded
    ? 'Not tested here'
    : ended
      ? ended.word
      : awaitsItsTest(check, phase)
        ? 'Not ready to test yet'
        : state.word;

  return (
    <>
      <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${check.excluded ? 'bg-slate-300' : ended ? ended.dot : mine ? 'bg-[#4361EE]' : 'border border-slate-300 bg-white'}`} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-slate-700">{check.title}</span>
        {check.source === 'generated' ? <span className="mt-0.5 block"><GeneratedBadge state={check.review_state} /></span> : null}
        {check.description && <span className="block text-xs leading-relaxed text-slate-500">{check.description}</span>}
      </span>
      <span className={`shrink-0 text-xs ${ended ? ended.tone : 'text-slate-500'}`} title={ended?.why ?? undefined}>{word}</span>
    </>
  );
}
