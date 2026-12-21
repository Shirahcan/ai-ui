import React from 'react';

/**
 * What is left on screen while the walk card is hidden (owner 2026-12-21: the card starts hidden when any walk is
 * launched). A small pill, so the tester can see a walk is running and bring the card back (Pause, Stop, the verdict)
 * with one click or Escape. Never drawn while a demo records: only the hidden marker stays, for the recorder to read.
 */
export function WalkCardHiddenPill(p: { kind: 'walk' | 'demo'; phase: string; recording?: boolean; onShow(): void }) {
  const marker = p.kind === 'demo'
    ? <span data-demo-bar-hidden="" data-demo-phase={p.phase} hidden />
    : <span data-walk-card-hidden="" hidden />;
  if (p.recording) return marker;

  return (
    <>
      {marker}
      <button
        type="button"
        data-porter-chrome=""
        data-walk-card-pill=""
        onClick={p.onShow}
        aria-keyshortcuts="Escape"
        title="Keys: Escape shows or hides the card, Escape twice stops"
        className="fixed bottom-4 left-4 z-[2147483000] inline-flex items-center gap-2 whitespace-nowrap rounded-full border border-white bg-white/85 px-3 py-1.5 text-xs font-medium text-slate-700 shadow-lg outline-none backdrop-blur-xl hover:bg-white focus-visible:ring-2 focus-visible:ring-[#4361EE]"
      >
        <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-[#4361EE]" />
        {p.kind === 'demo' ? 'Demo playing: show the card' : 'Walk running: show the card'}
      </button>
    </>
  );
}
