import React from 'react';
import type { DemoCaption } from './demo';
import { FloatingPanel } from '../../components/FloatingPanel';
import { WalkCardHiddenPill } from './WalkCardHiddenPill';

export interface DemoBarProps {
  title: string;
  /** The caption on screen (the current one, or an earlier one while looking back). */
  caption: DemoCaption | null;
  /** The scenario that caption belongs to, when the demo shows several (null otherwise). */
  scenario?: DemoCaption | null;
  /** 1-based position of that caption among the demo's captions, and how many there are. */
  position: number;
  total: number;
  /** True while Back is showing an earlier caption. */
  lookingBack: boolean;
  phase: 'waiting' | 'acting' | 'server' | 'switching' | 'paused' | 'missing' | 'ended';
  /** Why the run stopped on a step ("I could not find ..."), with Skip and Stop. */
  missing: string | null;
  endedText: string | null;
  canBack: boolean;
  onBack(): void;
  onNext(): void;
  onPause(): void;
  onStop(): void;
  onSkip(): void;
  onClose(): void;
  /** Extra controls (the emails panel toggle, narration) from the product. */
  extra?: React.ReactNode;
  /**
   * The run is being recorded as a video (owner 2026-12-21: "the walk card should be completely hidden"). The card is
   * not drawn, so the video shows only the product, EXCEPT on a step it could not take ("missing"), where it comes back
   * with Skip and Stop so the run can still be ended. Escape flips it ({@link DemoBarProps.toggled}).
   */
  recording?: boolean;
  /** The viewer pressed Escape (an odd number of times), or the hidden card's pill: the card is shown. */
  toggled?: boolean;
  /** The hidden card's pill was pressed: flip the card (the same as Escape). */
  onShow?(): void;
  /** The product starts the card hidden (`WalkAdapter.walkCardStartsHidden`): hidden like a recording, Escape shows it. */
  startsHidden?: boolean;
}

/**
 * Whether the card is drawn. Shown, unless the run is recorded or the product starts the card hidden (owner
 * 2026-12-21: "making the walk card hidden by default when walks are launched"); Escape or the pill flips it. A step
 * the demo could not take always shows it, so Skip and Stop are never out of reach, and so does the end (outside a
 * recording).
 */
export function demoBarShows(p: Pick<DemoBarProps, 'recording' | 'toggled' | 'phase' | 'startsHidden'>): boolean {
  if (p.phase === 'missing') return true;
  // The end says what happened ("The demo was stopped"), so it shows even when the card was hidden; only a recording
  // keeps it out of the video unless the viewer asked for it.
  if (p.phase === 'ended') return p.recording !== true || p.toggled === true;
  const hiddenAtStart = p.recording === true || p.startsHidden === true;
  return hiddenAtStart === (p.toggled === true);
}

const pill = 'whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]';

/**
 * The demo's step card (plan porter-walkthrough-demos 06a): the caption large, its detail beneath. The caption sits on
 * the page so a recording keeps it; the controls are walk chrome (`data-porter-chrome`), left out of a recording.
 * Bounded to the viewport: a long detail scrolls inside the card, the controls stay reachable.
 */
export function DemoBar(p: DemoBarProps) {
  const status =
    // Before the first caption the server makes the demo's people; after it, a server step readies the next part
    // (owner 2026-12-04: "Setting up the people" mid-demo read as starting over).
    p.phase === 'server' ? (p.caption ? 'Getting the next part ready…' : 'Setting up the people and data for this demo…')
    : p.phase === 'switching' ? 'Switching person…'
    : p.phase === 'acting' ? 'I am doing this step…'
    : p.phase === 'paused' ? 'Paused.'
    : null;

  // Hidden (the default, and always for a recording): a marker stays, so the product (and a headless recorder) can read
  // the phase, and outside a recording a small pill brings the card back.
  if (!demoBarShows(p)) return <WalkCardHiddenPill kind="demo" phase={p.phase} recording={p.recording} onShow={() => p.onShow?.()} />;

  return (
    // Moves and folds into a strip like every floating card (FloatingPanel, owner 2026-12-08).
    <FloatingPanel
      id="demo"
      label="The demo"
      anchor="bottom-center"
      attrs={{ 'data-demo-bar': '', 'data-demo-phase': p.phase }}
      role={null}
      ariaLive="polite"
      className="flex max-h-[min(70dvh,calc(100dvh-2.5rem-var(--floating-dock-offset,0px)))] w-[min(600px,calc(100vw-2rem))] flex-col rounded-[1.5rem] border border-white bg-white/90 text-slate-700 shadow-2xl backdrop-blur-xl"
      headerClassName="-mb-3 px-2 pt-2"
      busy={p.phase === 'acting' || p.phase === 'server' || p.phase === 'switching'}
      strip={`${p.title}${p.total > 0 && p.caption ? ` · step ${p.position} of ${p.total}` : ''}${p.phase === 'paused' ? ' · paused' : ''}`}
    >
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-4">
        <p className="text-xs text-slate-500">
          {p.title}
          {p.total > 0 && p.caption ? ` · ${p.lookingBack ? 'earlier, ' : ''}step ${p.position} of ${p.total}` : ''}
        </p>
        {p.phase === 'ended' ? (
          <p className="mt-2 text-base font-semibold text-slate-900">{p.endedText ?? 'The demo has ended.'}</p>
        ) : p.caption?.scenario ? (
          <>
            <p className="mt-1 text-xs font-semibold text-[#4361EE]">Scenario {p.caption.scenario.index} of {p.caption.scenario.total}</p>
            <p className="mt-0.5 text-xl font-semibold leading-snug text-slate-900">{p.caption.caption}</p>
            {p.caption.detail ? <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{p.caption.detail}</p> : null}
          </>
        ) : p.caption ? (
          <>
            {p.scenario?.scenario ? (
              <p className="mt-1 text-xs font-medium text-[#4361EE]">Scenario {p.scenario.scenario.index} of {p.scenario.scenario.total}: {p.scenario.caption}</p>
            ) : null}
            <p className="mt-1 text-lg font-semibold leading-snug text-slate-900">{p.caption.caption}</p>
            {p.caption.detail ? <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{p.caption.detail}</p> : null}
          </>
        ) : (
          <p className="mt-1 text-base font-medium text-slate-800">{status ?? 'Getting ready…'}</p>
        )}
        {p.missing ? <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{p.missing}</p> : null}
        {p.caption && status && !p.missing ? <p className="mt-2 text-xs text-slate-500">{status}</p> : null}
      </div>
      <div data-porter-chrome="" className="flex shrink-0 flex-wrap items-center gap-2 px-5 pb-4 pt-3">
        {p.phase === 'ended' ? (
          <button type="button" onClick={p.onClose} className={`${pill} bg-slate-900/5 text-slate-700 hover:bg-slate-900/10`}>Close</button>
        ) : (
          <>
            <button type="button" onClick={p.onBack} disabled={!p.canBack} className={`${pill} bg-slate-900/5 text-slate-700 hover:bg-slate-900/10 disabled:opacity-40`}>Back</button>
            {p.phase === 'missing' ? (
              <button type="button" onClick={p.onSkip} className={`${pill} bg-[#4361EE] text-white hover:bg-[#3651d4]`}>Skip this step</button>
            ) : (
              <button type="button" onClick={p.onNext} disabled={!(p.phase === 'waiting' || p.lookingBack)} className={`${pill} bg-[#4361EE] px-4 font-semibold text-white hover:bg-[#3651d4] disabled:opacity-40`}>
                Next
              </button>
            )}
            {p.phase !== 'missing' ? (
              <button type="button" onClick={p.onPause} className={`${pill} bg-slate-900/5 text-slate-700 hover:bg-slate-900/10`}>{p.phase === 'paused' ? 'Resume' : 'Pause'}</button>
            ) : null}
            <button type="button" onClick={p.onStop} title="Keys: Escape hides or shows this card, Escape twice stops" aria-keyshortcuts="Escape Escape" className={`${pill} bg-red-50 text-red-700 hover:bg-red-100 focus-visible:ring-red-400`}>Stop</button>
            {p.extra ? <span className="ml-auto flex items-center gap-2">{p.extra}</span> : null}
          </>
        )}
      </div>
    </FloatingPanel>
  );
}
