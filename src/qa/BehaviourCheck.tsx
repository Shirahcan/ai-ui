import React, { useId, useState } from 'react';

import { EXPECT_LABEL, checkState, isPersonPhase, type BehaviourSpec, type LastWalk, type RegisterPhase } from './types';

export interface BehaviourCheckProps {
  title: string;
  spec: BehaviourSpec;
  buildsOn?: Array<{ key: string | null; title: string }>;
  dev: boolean;
  /**
   * Its walk is VERIFIED (written from the code, or a run of it passed): shown as a badge, so a tester knows which walks
   * are known to work (owner 2026-12-02: testers see every walk, verified ones clearly marked). Undefined: no badge.
   */
  walkVerified?: boolean;
  /**
   * How its last walk ENDED (owner 2026-12-03: a walk that failed mid-way left the check reading "Not tested yet").
   * Null or undefined: never walked.
   */
  lastWalk?: LastWalk | null;
  ux: boolean | null;
  /** The overseer's review (1.85.0): null when nobody sees it, absent from an older product. */
  overseer?: boolean | null;
  phase: RegisterPhase;
  /** The product's menu for this one check (claim, run with Porter, walk it in my browser, ask, copy). */
  actions?: React.ReactNode;
  /** Opens a check it builds on (only when its key is shown). */
  onOpen?: (key: string) => void;
  /** Starts open (a panel showing ONE check). */
  defaultOpen?: boolean;
}

const VARIANT: Record<string, string> = { mkt: 'Marketplace', byo: 'BYO', combo: 'Combo' };

function List({ items, ordered }: { items: string[]; ordered?: boolean }): React.JSX.Element {
  const Tag = ordered ? 'ol' : 'ul';

  return (
    <Tag className={`mt-1 space-y-1 pl-5 text-sm leading-relaxed text-slate-700 ${ordered ? 'list-decimal' : 'list-disc'}`}>
      {items.map((s, i) => (
        <li key={i}>{s}</li>
      ))}
    </Tag>
  );
}

/**
 * A behaviour check reads as a test anybody can follow: where it starts, where it happens, what is done, what to
 * expect and what it builds on. Closed it is one line with its state; open it is the whole test. It never writes.
 */
export function BehaviourCheck({ title, spec, buildsOn = [], dev, ux, overseer = null, phase, actions, onOpen, defaultOpen = false, walkVerified, lastWalk }: BehaviourCheckProps): React.JSX.Element {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  const person = isPersonPhase(phase);
  const state = checkState(phase, dev, ux, overseer);
  const mine = state.mine;
  // Every view shows how the last walk ended (owner 2026-12-18): a person's view used to keep "Ready to try" under a
  // walk that had just failed. A counted pass leaves each view its own word.
  const ended = walkEnding(lastWalk, dev);
  // Held on purpose (testers, 2026-12-23): it has no walk and nothing can run it, so "Not tested yet" read as work the
  // tester had missed. Its written reason shows on the row. A walk or a pass that exists after all wins.
  const held = !ended && !dev && walkVerified !== true ? (spec.walk_held ?? '').trim() : '';
  const word = held !== '' ? 'Nothing to run' : ended?.word ?? (person ? state.word : dev ? 'Passed' : 'Not tested yet');

  return (
    <div className="w-full">
      <div className="flex items-start gap-3">
        <span aria-hidden className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${ended?.dot ?? (mine ? 'bg-[#4361EE]' : 'border border-slate-300 bg-white')}`} />
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((o) => !o)}
          className="min-w-0 flex-1 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]/40"
        >
          <span className="block text-sm font-medium text-slate-800">
            {title}
            {walkVerified !== undefined && held === '' && (
              <span
                className={`ml-2 inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 align-middle text-[11px] font-medium ${walkVerified ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200' : 'bg-amber-50 text-amber-700 ring-1 ring-amber-200'}`}
                title={walkVerified ? 'Its walk is known to work: written from the code or passed' : 'Its walk is not verified yet: a stop on a step may not be a fault of the product'}
              >
                {walkVerified ? 'Verified walk' : 'Walk not verified'}
              </span>
            )}
          </span>
          <span className="mt-0.5 block text-xs text-slate-500">
            {spec.variant ? `${VARIANT[spec.variant] ?? spec.variant} · ` : ''}
            {spec.expect.length} thing{spec.expect.length === 1 ? '' : 's'} to expect{buildsOn.length > 0 ? ' · builds on another check' : ''}
          </span>
          {held !== '' && <span className="mt-0.5 block text-xs leading-relaxed text-slate-600">You can leave this one out. {held}</span>}
        </button>
        <span className={`mt-0.5 shrink-0 whitespace-nowrap text-xs ${ended?.tone ?? 'text-slate-500'}`} title={ended?.why ?? undefined}>{word}</span>
        {actions}
      </div>

      {open && (
        <div id={id} className="mt-3 space-y-3 rounded-2xl bg-slate-50/80 px-4 py-3">
          {buildsOn.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-500">Builds on</p>
              <ul className="mt-1 space-y-0.5">
                {buildsOn.map((b) => (
                  <li key={b.key ?? b.title} className="text-sm text-slate-700">
                    {b.key && onOpen ? (
                      <button type="button" onClick={() => onOpen(b.key as string)} className="rounded text-left text-[#4361EE] underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-[#4361EE]/40">
                        {b.title}
                      </button>
                    ) : (
                      b.title
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <p className="text-xs font-semibold text-slate-500">Start with</p>
            <List items={spec.start} />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500">Where</p>
            <List items={spec.where} />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500">Do</p>
            <List items={spec.do} ordered />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-500">Expect</p>
            <ul className="mt-1 space-y-1.5">
              {spec.expect.map((e, i) => (
                <li key={i} className="flex items-start gap-2 text-sm leading-relaxed text-slate-700">
                  {/* A fixed-width label column: the badge keeps its own height (never stretched by a long line) and
                      every expectation's text starts at the same x. */}
                  <span className="flex w-24 shrink-0 pt-0.5">
                    <span className="whitespace-nowrap rounded-full bg-white px-2 py-0.5 text-xs leading-4 text-slate-600 ring-1 ring-slate-200">
                      {EXPECT_LABEL[e.kind] ?? e.kind}
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">{e.text}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * What the last walk says, so a row always matches the last walk (owner 2026-12-18: "the register should match the
 * last walk"), in every tester's view. A counted pass adds nothing (the pass already shows). A failure is always news:
 * a failed walk withdraws the pass (WalkVerdictRecorder), so it never reads "Passed". A stop, a block or a partial run
 * proves nothing either way, so it shows beside an earlier pass. A pass that does not count says why (the check changed
 * since, or the pass was never recorded), instead of "Not tested yet" under a walk that passed.
 */
export function walkEnding(last: LastWalk | null | undefined, passed: boolean): { word: string; tone: string; dot: string; why: string | null } | null {
  if (!last) {
    return null;
  }
  if (last.status === 'passed') {
    if (passed) {
      return null;
    }
    const word = last.stale_pass === true ? 'Passed an older version: run it again' : 'Passed, but not counted: run it again';

    return { word, tone: 'text-slate-600', dot: 'border border-[#4361EE] bg-white', why: null };
  }
  const at = `step ${last.step} of ${last.steps}`;
  const how: Record<string, { word: string; tone: string; dot: string }> = {
    failed: { word: `Failed at ${at}`, tone: 'text-rose-600', dot: 'bg-rose-500' },
    blocked: { word: `Blocked at ${at}`, tone: 'text-amber-700', dot: 'bg-amber-400' },
    stopped: { word: `Stopped at ${at}`, tone: 'text-slate-600', dot: 'border border-slate-400 bg-slate-200' },
    partial: { word: 'Partly checked', tone: 'text-amber-700', dot: 'bg-amber-400' },
  };
  const h = how[last.status];
  if (!h) {
    return null;
  }
  // A failure withdrew the pass, so it reads as the failure alone. A stop, block or partial run beside an earlier pass
  // says both: the last walk ended there, and the check had passed.
  const word = passed && last.status !== 'failed' ? `${h.word}; passed before` : h.word;

  return { ...h, word, why: last.why };
}
