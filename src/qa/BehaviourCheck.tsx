import React, { useId, useState } from 'react';

import { EXPECT_LABEL, type BehaviourSpec, type RegisterPhase } from './types';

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
  ux: boolean | null;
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
export function BehaviourCheck({ title, spec, buildsOn = [], dev, ux, phase, actions, onOpen, defaultOpen = false, walkVerified }: BehaviourCheckProps): React.JSX.Element {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  const mine = phase === 'ux' ? ux === true : dev;
  const word = phase === 'ux' ? (ux ? 'Tried' : dev ? 'Ready to try' : 'Waiting for the developers') : dev ? 'Passed' : 'Not tested yet';

  return (
    <div className="w-full">
      <div className="flex items-start gap-3">
        <span aria-hidden className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${mine ? 'bg-[#4361EE]' : 'border border-slate-300 bg-white'}`} />
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((o) => !o)}
          className="min-w-0 flex-1 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]/40"
        >
          <span className="block text-sm font-medium text-slate-800">
            {title}
            {walkVerified !== undefined && (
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
        </button>
        <span className="mt-0.5 shrink-0 whitespace-nowrap text-xs text-slate-500">{word}</span>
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
                <li key={i} className="flex gap-2 text-sm leading-relaxed text-slate-700">
                  <span className="mt-0.5 shrink-0 whitespace-nowrap rounded-full bg-white px-2 py-0.5 text-xs text-slate-600 ring-1 ring-slate-200">
                    {EXPECT_LABEL[e.kind] ?? e.kind}
                  </span>
                  <span>{e.text}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
