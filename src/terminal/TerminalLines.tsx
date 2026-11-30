import React from 'react';

import { LEVEL_LABELS, operationResult, operationRows } from './transcript';
import { TerminalQuestionLog } from './TerminalQuestion';
import { ProposalHtml } from './ProposalHtml';
import { TerminalTableLinks } from './TerminalTableView';
import { tablesIn } from './terminalTables';
import type { TerminalChange, TerminalEffort, TerminalLevel, TerminalLine } from './types';

/**
 * The transcript, line by line, in the console's marks (design section 3): `❯` an ask, `●` a step,
 * `✻` the assistant's thinking, `⎿` a detail, `◆` the reply, `✓ ○ ✗` the outcome, `▸` a plan, `?` a
 * question, `—` a note. Every colour is a `--term-*` variable, so a theme is values only.
 *
 * ⚠ FOLDED, NEVER CUT (1.45.0, owner 2026-11-09). A long reply or detail shows its first lines and
 * "+N lines"; thinking folds to "Thought for 12s" once anything follows it; a rewound turn folds into its
 * ask line. Each opens with a click or Enter, and Ctrl+O opens everything.
 */

const MARK = 'w-4 shrink-0 select-none text-center';
const TOGGLE = 'whitespace-nowrap text-[11px] text-[var(--term-dim)] underline decoration-dotted underline-offset-2 outline-none hover:text-[var(--term-accent)] focus-visible:text-[var(--term-accent)]';

/** Lines shown of a folded entry. */
const FOLD_AT = { reply: 8, detail: 3 } as const;

/** About this many characters make one line of the panel at its usual width. */
const CHARS_PER_LINE = 90;

function seconds(ms: number | null): string | null {
  if (ms === null || ms <= 0) return null;

  return ms < 1000 ? '<1s' : `${Math.round(ms / 1000)}s`;
}

/** The first lines of a long text, cut at a word, and how many lines are folded away. */
export function foldText(text: string, lines: number): { head: string; hidden: number } {
  const rows = text.split('\n');
  const budget = lines * CHARS_PER_LINE;
  let head = '';
  let used = 0;

  for (const row of rows) {
    const cost = Math.max(1, Math.ceil(row.length / CHARS_PER_LINE));

    if (used + cost > lines) {
      const room = (lines - used) * CHARS_PER_LINE;

      if (room > 20) {
        const cut = row.slice(0, room);
        const space = cut.lastIndexOf(' ');

        head += `${head ? '\n' : ''}${(space > room * 0.5 ? cut.slice(0, space) : cut).trimEnd()}…`;
      }

      break;
    }

    head += `${head ? '\n' : ''}${row}`;
    used += cost;
  }

  const total = rows.reduce((n, row) => n + Math.max(1, Math.ceil(row.length / CHARS_PER_LINE)), 0);

  return text.length <= budget && rows.length <= lines ? { head: text, hidden: 0 } : { head, hidden: Math.max(1, total - lines) };
}

/** Bold runs written as **this** in a reply, and web addresses as links; nothing else of Markdown is drawn in a terminal. */
function emphasised(text: string): React.ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
      <strong key={i} className="font-semibold text-[var(--term-text)]">{part.slice(2, -2)}</strong>
    ) : (
      <React.Fragment key={i}>{linked(part)}</React.Fragment>
    ),
  );
}

const URL_PATTERN = /(https?:\/\/[^\s<>"')\]]+)/g;

const ACTION_PATTERN = /(\[[^\]\n]{1,40}\]\(https?:\/\/[^\s)]+\))/g;

/**
 * Web addresses in a line drawn as links that open in a new tab (2026-12-01: an operation that made a file returned
 * its download link as plain text the tester had to copy). `[Download](url)` is drawn as a button instead: an
 * operation offers what a person does next ("Download", "Preview") without showing anyone an address (owner
 * 2026-12-01: "a download (and maybe preview) button ... instead of the URL"). A trailing full stop stays text.
 */
export function linked(text: string): React.ReactNode[] {
  return text.split(ACTION_PATTERN).map((chunk, c) => {
    const action = c % 2 === 1 ? /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(chunk) : null;
    if (action) {
      return (
        <a
          key={`a${c}`}
          href={action[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="mx-0.5 inline-block whitespace-nowrap rounded-full border border-[var(--term-accent)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--term-accent)] no-underline outline-none hover:bg-[var(--term-accent)] hover:text-[var(--term-bg,#fff)] focus-visible:ring-1 focus-visible:ring-[var(--term-accent)]"
        >
          {action[1]}
        </a>
      );
    }

    return <React.Fragment key={`t${c}`}>{addresses(chunk)}</React.Fragment>;
  });
}

function addresses(text: string): React.ReactNode[] {
  return text.split(URL_PATTERN).map((part, i) => {
    if (i % 2 === 0) return <React.Fragment key={i}>{part}</React.Fragment>;
    const url = part.replace(/[.,;:]+$/, '');
    const tail = part.slice(url.length);

    return (
      <React.Fragment key={i}>
        <a href={url} target="_blank" rel="noopener noreferrer" className="break-all text-[var(--term-accent)] underline underline-offset-2">
          {url.length > 72 ? `${url.slice(0, 60)}…` : url}
        </a>
        {tail}
      </React.Fragment>
    );
  });
}

function FoldToggle({ open, hidden, onToggle }: { open: boolean; hidden: number; onToggle?: () => void }): React.JSX.Element | null {
  if (!onToggle) return null;

  return (
    <button type="button" aria-expanded={open} onClick={onToggle} className={`${TOGGLE} mt-0.5 block`}>
      {open ? 'Fold' : `+${hidden} ${hidden === 1 ? 'line' : 'lines'} (ctrl+o to open all)`}
    </button>
  );
}

const FINDING: Record<string, { mark: string; tone: string; label: string }> = {
  issue: { mark: '⚠', tone: 'text-[var(--term-warn)]', label: 'Issue' },
  error: { mark: '✗', tone: 'text-[var(--term-fail)]', label: 'Error' },
  gap: { mark: '◇', tone: 'text-[var(--term-warn)]', label: 'Gap' },
  suggestion: { mark: '✦', tone: 'text-[var(--term-accent)]', label: 'Suggestion' },
};

export interface TerminalLinesProps {
  lines: TerminalLine[];
  /** "Rewind to before this" on an outcome: the ask's turn id. */
  onRewind?: (turnId: string) => void;
  onBuildPlan?: () => void;
  onDismissPlan?: () => void;
  /** Words for the plan buttons ("Build this"). */
  buildLabel?: string;
  /** Open or fold one entry (thinking, a long reply or detail, a rewound turn), by its key. */
  onToggle?: (key: string) => void;
  /**
   * "Try again at Pro" on a failed answer: the ask's turn id and the level to try; "Think harder" (1.53.1):
   * the level it was asked at and the effort to try.
   */
  onRetry?: (turnId: string, level: TerminalLevel, effort?: TerminalEffort) => void;
  /**
   * The open questions the picker is asking right now (their line key), drawn over the composer by the
   * console (1.46.0). The transcript only says "answer below" for them.
   */
  asking?: string | null;
  /** "Answer them now" on open questions the person set aside to chat about: their line key. */
  onReopenQuestions?: (key: string) => void;
  /** "Do this" on a suggestion, and "Build this" on a brainstorm's recommendation: the next ask. */
  onSuggestion?: (text: string) => void;
  /** An element in an outcome's "what changed" list (1.53.0): the host shows it (selects it, scrolls to it). */
  onElement?: (uid: string) => void;
  /** "Compare with the picture" under a Build made from one (1.53.0). */
  onCompare?: () => void;
  /** Apply or dismiss the fields drafted for the page's record (1.55.0), by the assistant turn's id. */
  onProposal?: (turnId: string, action: 'apply' | 'dismiss') => void;
  /** The operation card the approval block is asking about right now (its line key): the transcript says "approve below". */
  approving?: string | null;
  /** "Approve it now" on a waiting card the person stepped away from: its assistant turn's id. */
  onReopenOperation?: (turnId: string) => void;
}

const CHANGE: Record<string, { mark: string; verb: string }> = {
  added: { mark: '+', verb: 'Added' },
  changed: { mark: '~', verb: 'Changed' },
  removed: { mark: '−', verb: 'Removed' },
};

/** "Added the heading “Pricing”": one element an ask changed, a button that shows it when it is still there. */
function ChangeLine({ change, onElement }: { change: TerminalChange; onElement?: (uid: string) => void }): React.JSX.Element {
  const look = CHANGE[change.how] ?? { mark: '·', verb: 'Changed' };
  const words = `${look.verb} the ${change.label}`;
  // A removed element is gone: nothing to show.
  const showable = onElement && change.how !== 'removed';

  return (
    <li className="flex gap-2">
      <span aria-hidden="true" className={`${MARK} text-[var(--term-dim)]`}>{look.mark}</span>
      {showable ? (
        <button type="button" onClick={() => onElement(change.uid)} title="Show it" className="min-w-0 break-words text-left text-[var(--term-text)] underline decoration-dotted underline-offset-2 outline-none hover:text-[var(--term-accent)] focus-visible:text-[var(--term-accent)]">
          {words}
        </button>
      ) : (
        <span className="min-w-0 break-words text-[var(--term-dim)]">{words}</span>
      )}
    </li>
  );
}

export function TerminalLines({ lines, onRewind, onBuildPlan, onDismissPlan, buildLabel = 'Build this', onToggle, onRetry, asking = null, onReopenQuestions, onSuggestion, onElement, onCompare, onProposal, approving = null, onReopenOperation }: TerminalLinesProps): React.JSX.Element {
  return (
    <>
      {lines.map((line, index) => {
        const muted = 'muted' in line && line.muted ? 'opacity-50' : '';
        const toggle = onToggle ? (key: string) => () => onToggle(key) : () => undefined;

        switch (line.kind) {
          case 'ask':
            return (
              <div key={line.key} className={`${index === 0 ? '' : 'mt-4'} flex gap-2 rounded-md border-l-2 border-[var(--term-accent)] bg-[var(--term-bar)] py-1.5 pl-2 pr-3 ${muted}`}>
                <span aria-hidden="true" className={`${MARK} font-bold text-[var(--term-accent)]`}>❯</span>
                <div className="min-w-0 flex-1">
                  <p className={`whitespace-pre-wrap break-words ${line.answering ? 'text-[var(--term-dim)]' : 'text-[var(--term-text)]'}`}>{line.text}</p>
                  {(line.answers ?? []).map((a) => (
                    <p key={a.question} className="mt-0.5 break-words text-[12px] text-[var(--term-dim)]">⎿ {a.question} <span className="text-[var(--term-text)]">{a.answer}</span></p>
                  ))}
                  {line.chips.length > 0 || line.muted === 'rewound' ? (
                    <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--term-dim)]">
                      {line.chips.map((chip) => (
                        <span key={chip} className="rounded border border-[var(--term-border)] px-1.5">{chip}</span>
                      ))}
                      {line.muted === 'rewound' ? <span className="rounded border border-[var(--term-border)] px-1.5">rewound</span> : null}
                      {line.foldKey && onToggle ? (
                        <button type="button" aria-expanded={line.folded === undefined} onClick={toggle(line.foldKey)} className={TOGGLE}>
                          {line.folded === undefined ? 'Fold' : `+${line.folded} ${line.folded === 1 ? 'line' : 'lines'}`}
                        </button>
                      ) : null}
                    </p>
                  ) : null}
                </div>
              </div>
            );

          case 'step':
            return (
              <div key={line.key} className={`mt-1 flex gap-2 ${muted}`}>
                <span aria-hidden="true" className={`${MARK} ${line.live ? 'text-[var(--term-accent)] motion-safe:animate-pulse' : 'text-[var(--term-ok)]'}`}>●</span>
                <span className="min-w-0 flex-1 break-words text-[var(--term-text)]">
                  {line.text}
                  {line.live ? <span aria-hidden="true" className="ml-1 inline-block h-[1em] w-[0.55em] translate-y-[2px] bg-[var(--term-accent)] motion-safe:animate-pulse" /> : null}
                </span>
                {seconds(line.ms) ? <span className="shrink-0 tabular-nums text-[11px] text-[var(--term-dim)]">{seconds(line.ms)}</span> : null}
              </div>
            );

          case 'thinking': {
            const took = seconds(line.ms);

            return (
              <div key={line.key} className={`mt-1 ${muted}`}>
                <button
                  type="button"
                  aria-expanded={line.open}
                  disabled={line.live || !onToggle || line.text === ''}
                  onClick={toggle(line.key)}
                  className="flex w-full gap-2 text-left italic text-[var(--term-dim)] outline-none hover:text-[var(--term-text)] focus-visible:text-[var(--term-text)] disabled:hover:text-[var(--term-dim)]"
                >
                  <span aria-hidden="true" className={`${MARK} not-italic ${line.live ? 'text-[var(--term-accent)] motion-safe:animate-pulse' : ''}`}>✻</span>
                  <span className="min-w-0 flex-1">
                    {line.live ? 'Thinking…' : took ? `Thought for ${took}` : 'Thought it through'}
                    {!line.live && line.text !== '' ? <span className="not-italic text-[11px]"> {line.open ? '(fold)' : '(open)'}</span> : null}
                  </span>
                </button>
                {line.open && line.text !== '' ? (
                  <p className="ml-6 mt-0.5 whitespace-pre-wrap break-words border-l border-[var(--term-border)] pl-3 italic text-[var(--term-dim)]">{line.text}</p>
                ) : null}
              </div>
            );
          }

          case 'detail': {
            const fold = foldText(line.text, FOLD_AT.detail);
            const shown = line.open || fold.hidden === 0 ? line.text : fold.head;

            return (
              <div key={line.key} className={`flex gap-2 text-[var(--term-dim)] ${muted}`}>
                <span aria-hidden="true" className="ml-4 w-4 shrink-0 select-none">⎿</span>
                <div className="min-w-0 flex-1">
                  <p className="whitespace-pre-wrap break-words">{shown}</p>
                  {fold.hidden > 0 ? <FoldToggle open={line.open} hidden={fold.hidden} onToggle={onToggle ? toggle(line.key) : undefined} /> : null}
                </div>
              </div>
            );
          }

          case 'reply': {
            const fold = foldText(line.text, FOLD_AT.reply);
            const shown = line.open || fold.hidden === 0 ? line.text : fold.head;

            return (
              <div key={line.key} className={`mt-2 flex gap-2 ${muted}`}>
                <span aria-hidden="true" className={`${MARK} text-[var(--term-accent)]`}>◆</span>
                <div className="min-w-0 flex-1">
                  <p className="whitespace-pre-wrap break-words text-[var(--term-text)]">{emphasised(shown)}</p>
                  {fold.hidden > 0 ? <FoldToggle open={line.open} hidden={fold.hidden} onToggle={onToggle ? toggle(line.key) : undefined} /> : null}
                  {/* Read from the whole answer, so a table folded out of view still opens. */}
                  <TerminalTableLinks tables={tablesIn(line.text)} />
                </div>
              </div>
            );
          }

          case 'proposal':
            return (
              <div key={line.key} className={`flex gap-2 ${muted}`}>
                <span aria-hidden="true" className={`ml-4 ${MARK} text-[var(--term-accent)]`}>◆</span>
                <div className="min-w-0 flex-1 break-words">
                  <p className="font-semibold text-[var(--term-text)]">{line.title}</p>
                  <dl className="mt-1 space-y-1">
                    {line.fields.map((field) => (
                      <div key={field.key}>
                        <dt className="text-[var(--term-dim)]">{field.label}</dt>
                        {field.format === 'html' ? (
                          <dd className="mt-1"><ProposalHtml html={field.value} label={field.label} /></dd>
                        ) : (
                          <dd className="whitespace-pre-line text-[var(--term-text)]">{field.value}</dd>
                        )}
                      </div>
                    ))}
                  </dl>
                  {line.state === 'open' && line.actionable && onProposal ? (
                    <div className="mt-2 flex gap-2">
                      <button type="button" onClick={() => onProposal(line.turnId, 'apply')} className="whitespace-nowrap rounded bg-[var(--term-accent)] px-3 py-1 text-[12px] font-semibold text-[var(--term-on-accent)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--term-text)]">
                        Apply
                      </button>
                      <button type="button" onClick={() => onProposal(line.turnId, 'dismiss')} className={TOGGLE}>
                        Dismiss
                      </button>
                    </div>
                  ) : line.state !== 'open' ? (
                    <p className="mt-1 text-[var(--term-dim)]">{line.state === 'applied' ? 'Applied.' : 'Dismissed.'}</p>
                  ) : null}
                </div>
              </div>
            );

          case 'operation': {
            // Console-native (1.73.0): the card's rows in the console's marks; approved over the composer.
            const tone = line.state === 'done' ? (line.partial ? 'text-[var(--term-warn)]' : 'text-[var(--term-ok)]') : line.state === 'cancelled' ? 'text-[var(--term-dim)]' : 'text-[var(--term-accent)]';
            const rows = operationRows(line.operation);
            const waiting = line.state === 'open';

            return (
              <div key={line.key} className={`flex gap-2 ${muted}`}>
                <span aria-hidden="true" className={`ml-4 ${MARK} ${tone}`}>◆</span>
                <div className="min-w-0 flex-1 break-words">
                  <p className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-semibold text-[var(--term-text)]">{line.operation.title}</span>
                    {line.operation.target.label && line.operation.target.label !== line.operation.title ? (
                      <span className="text-[12px] text-[var(--term-dim)]">{line.operation.target.label}</span>
                    ) : null}
                  </p>
                  {line.open ? (
                    <>
                      <ol className="mt-1 space-y-0.5">
                        {rows.map((row, i) => (
                          <li key={i} className="whitespace-pre-wrap text-[var(--term-text)]">{row}</li>
                        ))}
                      </ol>
                      {line.operation.notes.map((note, i) => (
                        <p key={i} className="mt-0.5 flex gap-2 text-[12px] text-[var(--term-dim)]"><span aria-hidden="true">·</span><span>{note}</span></p>
                      ))}
                    </>
                  ) : null}
                  <p className={`mt-1 ${tone}`}>
                    {waiting && approving === line.key ? 'Approve or decline below.' : linked(operationResult(line.state, line.summary, line.partial))}
                    {waiting && line.actionable && approving !== line.key && onReopenOperation ? (
                      <button type="button" onClick={() => onReopenOperation(line.turnId)} className={`${TOGGLE} ml-2`}>Approve it now</button>
                    ) : null}
                    {!waiting && line.state !== 'running' && onToggle ? (
                      <button type="button" aria-expanded={line.open} onClick={() => onToggle(line.key)} className={`${TOGGLE} ml-2`}>{line.open ? 'Hide' : 'Show what it was'}</button>
                    ) : null}
                  </p>
                </div>
              </div>
            );
          }

          case 'finding': {
            const look = FINDING[line.findingKind] ?? { mark: '•', tone: 'text-[var(--term-dim)]', label: 'Note' };

            return (
              <div key={line.key} className={`flex gap-2 ${muted}`}>
                <span aria-hidden="true" className={`ml-4 w-4 shrink-0 select-none text-center ${look.tone}`}>{look.mark}</span>
                <p className="min-w-0 flex-1 break-words text-[var(--term-text)]">
                  <span className={`font-semibold ${look.tone}`}>{look.label}:</span> {line.text}
                  {line.findingKind === 'suggestion' && line.actionable && onSuggestion ? (
                    <button type="button" onClick={() => onSuggestion(line.text)} className={`${TOGGLE} ml-2`}>Do this</button>
                  ) : null}
                </p>
              </div>
            );
          }

          case 'question':
            return (
              <div key={line.key} className={muted}>
                <TerminalQuestionLog
                  questions={line.questions}
                  answers={line.answers}
                  state={
                    line.answers.length > 0 ? 'answered'
                      : line.latest && !line.answerable ? 'sending'
                      : !line.answerable ? 'closed'
                      : asking === line.key ? 'asking'
                      : onReopenQuestions ? 'aside'
                      : 'closed'
                  }
                  onReopen={onReopenQuestions ? () => onReopenQuestions(line.key) : undefined}
                />
              </div>
            );

          case 'ideas':
            return (
              <div key={line.key} className={`mt-2 rounded-md border border-[var(--term-border)] px-3 py-2 ${muted}`}>
                {line.ideas.length > 0 ? (
                  <ul className="space-y-1">
                    {line.ideas.map((idea) => (
                      <li key={idea.title} className="flex gap-2">
                        <span aria-hidden="true" className={`${MARK} text-[var(--term-accent)]`}>◇</span>
                        <span className="min-w-0 flex-1 break-words">
                          <span className="text-[var(--term-text)]">{idea.title}</span>
                          {idea.why ? <span className="block whitespace-pre-wrap text-[12px] text-[var(--term-dim)]">{idea.why}</span> : null}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {line.recommendation ? (
                  <div className={`${line.ideas.length > 0 ? 'mt-2 border-t border-[var(--term-border)] pt-2' : ''} flex gap-2`}>
                    <span aria-hidden="true" className={`${MARK} text-[var(--term-ok)]`}>★</span>
                    <div className="min-w-0 flex-1">
                      <p className="whitespace-pre-wrap break-words text-[var(--term-text)]"><span className="font-semibold">Recommended:</span> {line.recommendation}</p>
                      {line.open && onSuggestion ? (
                        <button type="button" onClick={() => onSuggestion(line.recommendation as string)} className="mt-2 whitespace-nowrap rounded bg-[var(--term-accent)] px-3 py-1 text-[12px] font-semibold text-[var(--term-on-accent)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--term-text)]">
                          {buildLabel}
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
                {line.level ? <p className="mt-1 text-right text-[11px] text-[var(--term-dim)]">{line.level}</p> : null}
              </div>
            );

          case 'outcome': {
            const tone = line.tone === 'ok' ? 'text-[var(--term-ok)]' : line.tone === 'fail' ? 'text-[var(--term-fail)]' : 'text-[var(--term-dim)]';
            const changes = line.changes ?? [];

            return (
              <div key={line.key} className={`mt-1 flex flex-wrap items-baseline gap-x-2 ${muted}`}>
                <span aria-hidden="true" className={`${MARK} ${tone}`}>{line.tone === 'ok' ? '✓' : line.tone === 'fail' ? '✗' : '○'}</span>
                <span className={`min-w-0 flex-1 break-words ${tone}`}>
                  {changes.length > 0 && onToggle ? (
                    // What changed folds under the line (1.53.0): the line itself opens it.
                    <button type="button" aria-expanded={line.open === true} onClick={toggle(line.key)} className="text-left outline-none hover:underline focus-visible:underline">
                      {line.text} <span className="text-[var(--term-dim)]">{line.open ? '▾' : '▸'}</span>
                    </button>
                  ) : (
                    line.text
                  )}
                  {line.level ? <span className="text-[11px] text-[var(--term-dim)]"> · {line.level}</span> : null}
                </span>
                {/* A failed line's actions go on their own row below, right-aligned (owner 2026-11-25): beside a long
                    reason they squeezed it into a narrow column. A short success line keeps them on its row. */}
                <span className={line.tone === 'fail' ? 'flex w-full flex-wrap justify-end gap-x-2' : 'contents'}>
                  {line.retry && line.turnId && onRetry ? (
                    <button type="button" onClick={() => onRetry(line.turnId as string, line.retry as TerminalLevel)} className={TOGGLE}>
                      Try again at {LEVEL_LABELS[line.retry]}
                    </button>
                  ) : null}
                  {line.deeper && line.turnId && onRetry ? (
                    <button type="button" onClick={() => onRetry(line.turnId as string, line.askedLevel ?? 'normal', line.deeper as TerminalEffort)} title={`Try again, thinking at ${line.deeper} effort`} className={TOGGLE}>
                      Think harder
                    </button>
                  ) : null}
                  {line.compare && onCompare ? (
                    <button type="button" onClick={onCompare} className={TOGGLE}>
                      Compare with the picture
                    </button>
                  ) : null}
                  {line.canRewind && line.turnId && onRewind ? (
                    <button type="button" onClick={() => onRewind(line.turnId as string)} className={TOGGLE}>
                      Rewind to before this
                    </button>
                  ) : null}
                </span>
                {changes.length > 0 && line.open ? (
                  <ul aria-label="What changed" className="ml-6 mt-0.5 w-full space-y-0.5">
                    {changes.map((change, i) => (
                      <ChangeLine key={`${change.uid}:${i}`} change={change} onElement={onElement} />
                    ))}
                    {line.more ? <li className="ml-6 text-[var(--term-dim)]">and {line.more} more</li> : null}
                  </ul>
                ) : null}
              </div>
            );
          }

          case 'plan':
            return (
              <div key={line.key} className={`mt-2 rounded-md border border-[var(--term-border)] px-3 py-2 ${muted}`}>
                <p className="flex gap-2">
                  <span aria-hidden="true" className={`${MARK} text-[var(--term-accent)]`}>▸</span>
                  <span className="min-w-0 flex-1 font-semibold text-[var(--term-text)]">{line.summary}</span>
                  {line.level ? <span className="shrink-0 text-[11px] text-[var(--term-dim)]">{line.level}</span> : null}
                </p>
                <ol className="ml-6 mt-1 list-decimal space-y-0.5 pl-4 text-[var(--term-dim)]">
                  {line.steps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
                {line.open && (onBuildPlan || onDismissPlan) ? (
                  <div className="ml-6 mt-2 flex gap-2">
                    {onBuildPlan ? (
                      <button type="button" onClick={onBuildPlan} className="whitespace-nowrap rounded bg-[var(--term-accent)] px-3 py-1 text-[12px] font-semibold text-[var(--term-on-accent)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--term-text)]">
                        {buildLabel}
                      </button>
                    ) : null}
                    {onDismissPlan ? (
                      <button type="button" onClick={onDismissPlan} className="whitespace-nowrap rounded border border-[var(--term-border)] px-3 py-1 text-[12px] text-[var(--term-dim)] outline-none hover:text-[var(--term-text)] focus-visible:ring-2 focus-visible:ring-[var(--term-accent)]">
                        Dismiss
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );

          // One faint, italic paragraph after a `※ recap:` mark, as Claude Code draws it (1.68.0, owner 2026-11-23:
          // "a brief summary similar to Claude Code - italicised and faint color"). It used to be a dashed box headed
          // "Recap" with a line per point. A host's older recap that still holds several lines reads as one paragraph.
          case 'recap':
            return (
              <div key={line.key} role="note" aria-label="Recap" className="my-3 flex gap-2 text-[var(--term-dim)]">
                <span aria-hidden="true" className={MARK}>※</span>
                <p className={`min-w-0 break-words ${line.pending ? 'opacity-70' : ''}`.trim()}>
                  <span className="font-semibold">recap:</span> <em className="italic">{line.lines.join(' ')}</em>
                  {line.pending ? (
                    <span role="status" className="ml-2 whitespace-nowrap text-[11px]">
                      <span aria-hidden="true" className="motion-safe:animate-pulse">✻ </span>Writing the recap…
                    </span>
                  ) : null}
                </p>
              </div>
            );

          case 'system':
            return (
              <p key={line.key} className={`my-2 text-center text-[11px] ${line.tone === 'fail' ? 'text-[var(--term-fail)]' : line.tone === 'ok' ? 'text-[var(--term-ok)]' : 'text-[var(--term-dim)]'}`}>
                — {line.text} —
              </p>
            );

          case 'queued':
            return (
              <div key={line.key} className="mt-2 flex gap-2 italic text-[var(--term-dim)]">
                <span aria-hidden="true" className={MARK}>❯</span>
                <span className="min-w-0 flex-1 break-words">next: {line.text}</span>
              </div>
            );

          default:
            return null;
        }
      })}
    </>
  );
}
