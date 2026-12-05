/**
 * The work card (plan porter-work-sessions 09a; compact since owner 2026-12-03): Porter's work session in the
 * bottom-left corner, placed and styled like the walk card. Compact: it shows only the CURRENT step, labelled by what it
 * is (thinking, reading, found, decided) with its reason (owner 2026-12-03: "showing the user their steps and
 * reasoning", "it remains compact, showing only the current step"). "See all that has happened" opens the full log in a modal; a proposal
 * too big for the card (the map, the drafts) opens in a modal from its Review button. Pause, Resume and Stop as on the
 * walk card. Data and callbacks only; the product fetches.
 */
import * as React from 'react';
import { NoteComposer } from '../qa/walk/NoteComposer';
import type { WalkNote } from '../qa/walk/types';
import { WorkModal } from './WorkModal';
import { WorkSteps } from './WorkSteps';
import { KIND_LABEL, STATUS_LABEL } from './types';
import type { WorkSession, WorkStep } from './types';

export interface WorkReview {
  /** The button on the card, e.g. "Review the map". */
  label: string;
  /** The modal's title. */
  title: string;
  content: React.ReactNode;
}

export interface WorkCardProps {
  session: WorkSession;
  steps: WorkStep[];
  onStop: () => Promise<void>;
  /** "Instruct": more instructions from the person at any time; without it the card shows no Instruct button. */
  onInstruct?: (text: string) => Promise<void>;
  /** Pause (true) or resume (false); without it the card shows no Pause button. */
  onPause?: (pause: boolean) => Promise<void>;
  /** Optional: a note on the session (the walk card's composer). */
  onNote?: (sessionId: string, note: WalkNote) => Promise<void>;
  /** A small thing Porter waits on, drawn on the card (a question). */
  children?: React.ReactNode;
  /** A big thing Porter waits on (the map, the drafts), opened in a modal from the card. */
  review?: WorkReview | null;
  /** "What I know": Porter's working memory and what it read, in a modal (plan porter-resource-memory 11). */
  knows?: WorkReview | null;
  /**
   * Fold to the pill while something else holds this corner: it folds each time this turns true and opens again when
   * it turns false (unless the person folded it themselves); the pill still opens it.
   */
  collapse?: boolean;
  /**
   * The other open sessions, as tabs like a terminal's (owner 2026-12-04): each with its name and state, the shown one
   * included; a click switches. Drawn only when there is more than one.
   */
  tabs?: WorkTab[];
  onSwitch?: (id: string) => void;
}

export interface WorkTab {
  id: string;
  /** Its short name (the session's title, else its goal). */
  label: string;
  status: WorkSession['status'];
  paused?: boolean;
}

/** A tab's dot: amber when it waits on the person, pulsing blue while it works, grey when paused. */
function tabDot(t: WorkTab): { cls: string; says: string } {
  if (t.paused) return { cls: 'bg-slate-400', says: 'paused' };
  if (t.status === 'waiting_for_you') return { cls: 'bg-amber-500', says: 'waiting for you' };
  if (t.status === 'running' || t.status === 'waiting_for_tab') return { cls: 'animate-pulse bg-[#4361EE]', says: 'working' };
  return { cls: 'bg-slate-300', says: 'ended' };
}

function Tabs({ tabs, current, onSwitch }: { tabs: WorkTab[]; current: string; onSwitch: (id: string) => void }): React.JSX.Element {
  return (
    <div role="tablist" aria-label="Porter's sessions" className="-mx-1 mb-3 flex gap-1 overflow-x-auto border-b border-slate-900/5 px-1 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {tabs.map((t) => {
        const dot = tabDot(t);
        const active = t.id === current;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={active}
            title={`${t.label} (${dot.says})`}
            onClick={() => { if (!active) onSwitch(t.id); }}
            className={`flex max-w-[11rem] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE] ${active ? 'bg-[#4361EE]/10 font-semibold text-[#4361EE]' : 'text-slate-600 hover:bg-slate-900/5'}`}
          >
            <span aria-hidden className={`h-1.5 w-1.5 shrink-0 rounded-full ${dot.cls}`} />
            <span className="truncate">{t.label}</span>
            <span className="sr-only">, {dot.says}</span>
          </button>
        );
      })}
    </div>
  );
}

const quiet = 'whitespace-nowrap rounded-full bg-slate-900/5 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none hover:bg-slate-900/10 focus-visible:ring-2 focus-visible:ring-[#4361EE] disabled:opacity-60';
const primary = 'whitespace-nowrap rounded-full bg-[#4361EE] px-4 py-1.5 text-xs font-semibold text-white outline-none hover:bg-[#3651d4] focus-visible:ring-2 focus-visible:ring-[#4361EE] disabled:opacity-60';
// A step that is not "in progress": a question or a proposal already asked is not what the session is doing now.
const DONE = new Set(['result', 'refused', 'answer', 'decision', 'error', 'question', 'proposal']);

/** What each kind of step was, as the card labels it: the reasoning reads as "Thinking", a read as "Reading". */
const KIND: Record<string, { label: string; tone: string }> = {
  say: { label: 'Thinking', tone: 'text-[#4361EE]' },
  need: { label: 'Reading', tone: 'text-slate-500' },
  result: { label: 'Found', tone: 'text-emerald-700' },
  refused: { label: 'Could not', tone: 'text-amber-700' },
  question: { label: 'Asked', tone: 'text-slate-900' },
  proposal: { label: 'Proposed', tone: 'text-slate-900' },
  answer: { label: 'You', tone: 'text-slate-900' },
  decision: { label: 'Decided', tone: 'text-slate-900' },
  error: { label: 'Problem', tone: 'text-red-700' },
};

/** The ONE current step (owner 2026-12-03: compact, the current step only), labelled by what it is, with its reason. */
function CurrentStep({ step, working }: { step: WorkStep; working: boolean }): React.JSX.Element {
  const k = KIND[step.type] ?? { label: 'Step', tone: 'text-slate-500' };
  const inProgress = working && !DONE.has(step.type);
  return (
    <p className={`mt-2 break-words rounded-lg px-2 py-1 text-xs leading-relaxed ${inProgress ? 'bg-[#4361EE]/5 text-slate-800' : 'bg-slate-900/5 text-slate-700'}`}>
      <span className={`mr-1 font-semibold ${k.tone}`}>{k.label}{inProgress ? ' now' : ''}:</span>
      {step.summary}
    </p>
  );
}

export function WorkCard({ session, steps, onStop, onInstruct, onPause, onNote, children, review, knows, collapse = false, tabs, onSwitch }: WorkCardProps): React.JSX.Element {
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
  const [busy, setBusy] = React.useState<'stop' | 'pause' | 'instruct' | null>(null);
  const [instructing, setInstructing] = React.useState(false);
  const [instruction, setInstruction] = React.useState('');
  const [modal, setModal] = React.useState<'log' | 'review' | 'knows' | null>(null);
  // Decided: the proposal is gone, so its modal closes (and the next proposal waits for its own Review press).
  if (modal === 'review' && !review) setModal(null);
  const paused = session.paused === true;
  const working = !paused && (session.status === 'running' || session.status === 'waiting_for_tab');
  const label = KIND_LABEL[session.kind] ?? 'Porter';
  // A short name for the goal, like a chat's title (owner 2026-12-03); the goal itself until it is named.
  const heading = session.title?.trim() || (session.goal.length > 140 ? `${session.goal.slice(0, 140)}…` : session.goal);
  // Queued: running, but no worker has picked it up yet. Saying "Working" for minutes with nothing moving reads as
  // broken (owner 2026-12-05), so it says it is waiting its turn instead.
  const queued = !paused && session.status === 'running' && session.queued === true;
  const status = paused ? 'Paused' : queued ? 'Waiting to start: other Porter work is ahead of this' : STATUS_LABEL[session.status];
  const calls = session.spent?.calls ?? 0;


  const act = async (what: 'stop' | 'pause' | 'instruct', run: () => Promise<void>) => {
    setBusy(what);
    try {
      await run();
    } catch {
      // The product reports a failed call on its own error surface; the card keeps what was typed for another try.
    } finally {
      setBusy(null);
    }
  };

  if (small) {
    return (
      <button
        type="button"
        onClick={() => setSmall(false)}
        data-porter-chrome=""
        className="fixed bottom-4 left-4 z-[2147483000] flex items-center gap-2 whitespace-nowrap rounded-full border border-white bg-white/85 px-4 py-2 text-xs font-medium text-slate-800 shadow-xl outline-none backdrop-blur-xl focus-visible:ring-2 focus-visible:ring-[#4361EE]"
      >
        {working ? <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-[#4361EE]" /> : null}
        {label}: {status}
        {tabs && tabs.length > 1 ? <span className="text-slate-400">· {tabs.length} sessions</span> : null}
      </button>
    );
  }

  return (
    <section
      aria-label="Porter's work"
      data-porter-chrome=""
      className="fixed bottom-4 left-4 z-[2147483000] max-h-[calc(100vh-2rem)] w-[min(380px,calc(100vw-2rem))] overflow-y-auto rounded-2xl border border-white bg-white/85 p-4 text-sm text-slate-700 shadow-xl backdrop-blur-xl"
    >
      {tabs && tabs.length > 1 && onSwitch ? <Tabs tabs={tabs} current={session.id} onSwitch={onSwitch} /> : null}
      <div className="flex items-start justify-between gap-2">
        {/* A goal can be long (the Create dialog's specifics): two lines here, the whole of it on hover. */}
        <p className="line-clamp-2 min-w-0 break-words font-semibold text-slate-900" title={session.goal}>{label}: {heading}</p>
        <button
          type="button"
          onClick={() => { setSmall(true); setFoldedForCorner(false); }}
          aria-label="Make the card small"
          className="shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs text-slate-500 outline-none hover:bg-slate-900/5 focus-visible:ring-2 focus-visible:ring-[#4361EE]"
        >
          —
        </button>
      </div>
      <p className="mt-1 flex items-center gap-2 text-xs text-slate-500" role="status">
        {working ? <span aria-hidden className="h-2 w-2 animate-pulse rounded-full bg-[#4361EE]" /> : null}
        {status}
        {session.spent && calls > 0 ? <span className="text-slate-400">· {calls} Porter {calls === 1 ? 'call' : 'calls'}</span> : null}
      </p>

      {/* A question drawn below says itself; showing it here too would say it twice. */}
      {steps.length > 0 && !(children && session.status === 'waiting_for_you') ? (
        <CurrentStep step={steps[steps.length - 1]!} working={working} />
      ) : children && session.status === 'waiting_for_you' ? null : (
        <p className="mt-2 text-xs text-slate-500">{working ? 'Starting…' : 'Nothing yet.'}</p>
      )}

      {children ? <div className="mt-3 border-t border-slate-900/5 pt-3">{children}</div> : null}
      {review ? (
        <button type="button" className={`${primary} mt-3`} onClick={() => setModal('review')}>{review.label}</button>
      ) : null}

      {instructing && onInstruct ? (
        <form
          className="mt-3 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const text = instruction.trim();
            if (text === '') return;
            void act('instruct', async () => {
              await onInstruct(text);
              setInstruction('');
              setInstructing(false);
            });
          }}
        >
          <label className="text-xs text-slate-600" htmlFor={`instruct-${session.id}`}>Tell Porter what to do differently</label>
          <textarea
            id={`instruct-${session.id}`}
            rows={2}
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white/80 px-3 py-2 text-sm text-slate-800 outline-none focus:border-[#4361EE] focus:ring-2 focus:ring-[#4361EE]/20"
          />
          <div className="flex gap-2">
            <button type="submit" className={primary} disabled={busy !== null || instruction.trim() === ''}>{busy === 'instruct' ? 'Sending…' : 'Send'}</button>
            <button type="button" className={quiet} onClick={() => setInstructing(false)}>Cancel</button>
          </div>
        </form>
      ) : null}

      <div className="mt-3 flex flex-wrap gap-2">
        {session.open && onInstruct && !instructing ? (
          <button type="button" className={quiet} onClick={() => setInstructing(true)}>Instruct</button>
        ) : null}
        {session.open && onPause ? (
          <button type="button" className={quiet} disabled={busy !== null} onClick={() => void act('pause', () => onPause(!paused))}>
            {paused ? 'Resume' : 'Pause'}
          </button>
        ) : null}
        {session.open ? (
          <button
            type="button"
            onClick={() => void act('stop', onStop)}
            disabled={busy !== null}
            className="whitespace-nowrap rounded-full bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 outline-none hover:bg-red-100 focus-visible:ring-2 focus-visible:ring-red-400 disabled:opacity-60"
          >
            {busy === 'stop' ? 'Stopping…' : 'Stop'}
          </button>
        ) : null}
        <button type="button" className={quiet} onClick={() => setModal('log')}>See all that has happened</button>
        {knows ? <button type="button" className={quiet} onClick={() => setModal('knows')}>{knows.label}</button> : null}
      </div>
      {onNote ? <NoteComposer walkId={session.id} onSave={onNote} /> : null}

      {modal === 'log' ? (
        <WorkModal title={`${label}: ${heading}`} onClose={() => setModal(null)}>
          <WorkSteps steps={steps} working={working} />
        </WorkModal>
      ) : null}
      {modal === 'knows' && knows ? (
        <WorkModal title={knows.title} onClose={() => setModal(null)}>{knows.content}</WorkModal>
      ) : null}
      {modal === 'review' && review ? (
        <WorkModal title={review.title} onClose={() => setModal(null)}>{review.content}</WorkModal>
      ) : null}
    </section>
  );
}
