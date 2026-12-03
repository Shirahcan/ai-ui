/**
 * The floating work card (plan porter-work-sessions 09a): Porter's work session over the page, like the walk card and
 * styled like it, never docked in the console (owner 2026-12-03). Data and callbacks only; the product fetches.
 *
 * Height-bounded for short screens: the card is a flex column capped at 90vh, the step list scrolls (`flex-1 min-h-0`),
 * and the header and footer stay pinned.
 */
import * as React from 'react';
import { NoteComposer } from '../qa/walk/NoteComposer';
import type { WalkNote } from '../qa/walk/types';
import { WorkSteps } from './WorkSteps';
import { KIND_LABEL, STATUS_LABEL } from './types';
import type { WorkSession, WorkStep } from './types';

export interface WorkCardProps {
  session: WorkSession;
  steps: WorkStep[];
  onStop: () => Promise<void>;
  /** Optional: a note on the session (the walk card's composer). */
  onNote?: (sessionId: string, note: WalkNote) => Promise<void>;
  /** What the session waits on, drawn by the product's panels (questions, proposals, drafts). */
  children?: React.ReactNode;
  /**
   * Fold to the pill while something else holds this corner (the product's chat panel): it folds each time this turns
   * true and opens again when it turns false (unless the person folded it themselves); the pill still opens it.
   */
  collapse?: boolean;
}

export function WorkCard({ session, steps, onStop, onNote, children, collapse = false }: WorkCardProps): React.JSX.Element {
  const [small, setSmall] = React.useState(collapse);
  const [wasCollapsed, setWasCollapsed] = React.useState(collapse);
  const [foldedForCorner, setFoldedForCorner] = React.useState(collapse);
  if (collapse !== wasCollapsed) {
    setWasCollapsed(collapse);
    if (collapse && !small) {
      setSmall(true);
      setFoldedForCorner(true);
    } else if (!collapse && foldedForCorner) {
      setSmall(false);
      setFoldedForCorner(false);
    }
  }
  const [stopping, setStopping] = React.useState(false);
  const listRef = React.useRef<HTMLDivElement>(null);
  const working = session.status === 'running' || session.status === 'waiting_for_tab';

  // Follow the newest step while the list is already at its end.
  React.useEffect(() => {
    const el = listRef.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight < 80) el.scrollTop = el.scrollHeight;
  }, [steps.length]);

  const stop = async () => {
    setStopping(true);
    try {
      await onStop();
    } finally {
      setStopping(false);
    }
  };

  if (small) {
    return (
      <button
        type="button"
        onClick={() => setSmall(false)}
        data-porter-chrome=""
        className="fixed bottom-4 right-4 z-[2147483000] flex items-center gap-2 whitespace-nowrap rounded-full border border-white bg-white/85 px-4 py-2 text-xs font-medium text-slate-800 shadow-xl outline-none backdrop-blur-xl focus-visible:ring-2 focus-visible:ring-[#4361EE]"
      >
        {working ? <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-[#4361EE]" /> : null}
        {KIND_LABEL[session.kind] ?? 'Porter'}: {STATUS_LABEL[session.status]}
      </button>
    );
  }

  return (
    <section
      aria-label="Porter's work"
      data-porter-chrome=""
        className="fixed bottom-4 right-4 z-[2147483000] flex max-h-[90vh] w-[min(420px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-white bg-white/85 text-sm text-slate-700 shadow-xl backdrop-blur-xl"
    >
      <header className="shrink-0 border-b border-slate-900/5 px-4 pb-3 pt-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#4361EE]">{KIND_LABEL[session.kind] ?? session.kind}</p>
            <p className="break-words font-semibold text-slate-900">{session.goal}</p>
          </div>
          <button
            type="button"
            onClick={() => { setSmall(true); setFoldedForCorner(false); }}
            aria-label="Make the card small"
            className="shrink-0 whitespace-nowrap rounded-full px-2 py-1 text-xs text-slate-500 outline-none hover:bg-slate-900/5 focus-visible:ring-2 focus-visible:ring-[#4361EE]"
          >
            —
          </button>
        </div>
        <p className="mt-1 flex items-center gap-2 text-xs text-slate-500" role="status">
          {working ? <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-[#4361EE]" /> : null}
          {STATUS_LABEL[session.status]}
          {session.spent ? <span className="text-slate-400">· {session.spent.calls} model calls</span> : null}
        </p>
      </header>

      <div ref={listRef} className="min-h-0 flex-1 overflow-y-auto px-2 py-2" data-testid="work-steps">
        <WorkSteps steps={steps} working={working} />
      </div>

      {children ? <div className="max-h-[45vh] shrink-0 overflow-y-auto border-t border-slate-900/5 px-4 py-3">{children}</div> : null}

      <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-slate-900/5 px-4 py-3">
        {session.open ? (
          <button
            type="button"
            onClick={() => void stop()}
            disabled={stopping}
            className="whitespace-nowrap rounded-full bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 outline-none hover:bg-red-100 focus-visible:ring-2 focus-visible:ring-red-400 disabled:opacity-60"
          >
            {stopping ? 'Stopping…' : 'Stop'}
          </button>
        ) : null}
        {onNote ? <NoteComposer walkId={session.id} onSave={onNote} /> : null}
      </footer>
    </section>
  );
}
