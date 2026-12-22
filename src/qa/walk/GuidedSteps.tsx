import React, { useEffect, useState } from 'react';
import * as act from './actions';
import { find } from './targets';
import { copyText, labelOf, learnLanding, nextItem, onPage, samePerson } from './guided';
import { GuidedServerItem } from './GuidedServerItem';
import type { GuideItem, GuideLine, GuidePerson, GuideServerResult } from './types';

/**
 * The guided run's checklist (owner 2026-12-07): one part per person and page, from the walk's own steps. Each part
 * folds (only the one to do now is open; ticking it folds it and opens the next) and holds what to DO and what to
 * EXPECT once it is done; the check's own "What you should see" list is the last part's expectation, ticked as the
 * tester sees each one. The part right after the last completed one offers "Jump to" (it switches person first when the
 * tab is someone else) and says whether the tab is on its page.
 * A value to enter has Copy and Use on a row of their own (Use fills it into its field on the page, as a walk does); an
 * upload has Use with the run's test file.
 */
export function GuidedSteps({ items, people, me, done, files, canJump, outcome, seen, onToggle, onSeen, onJump, onNote,
  serverResults = {}, serverRunning = null, onRunServer = null, preparing = false }: {
  /** How each `server` item went, by index (Portify owner 2026-12-10). */
  serverResults?: Record<number, GuideServerResult>;
  /** The `server` item the platform is taking right now. */
  serverRunning?: number | null;
  /** Take a `server` item now; null when the product cannot. */
  onRunServer?: ((index: number) => void) | null;
  /** Porter is still putting the checklist in plain words. */
  preparing?: boolean;
  items: GuideItem[];
  people: GuidePerson[];
  me: string | null;
  done: number[];
  /** The run's test files, fetched once, by document. */
  files: Record<string, { file: File }>;
  canJump: boolean;
  /** The check's own expectations: what the last part should end in. */
  outcome: string[];
  /** Which of `outcome` the tester saw. */
  seen: number[];
  onToggle(index: number, isDone: boolean): void;
  onSeen(index: number, isSeen: boolean): void;
  onJump(index: number): void;
  onNote(text: string | null): void;
}) {
  // The address changes without a React render here (the product's router), so look at it every second.
  const [path, setPath] = useState(() => (typeof window === 'undefined' ? '' : window.location.pathname));
  // The part to do now is open by itself and every other is folded (owner 2026-12-22); a part the tester opened or
  // folded keeps their choice until a part is ticked.
  const [chosen, setChosen] = useState<Record<number, boolean>>({});
  useEffect(() => {
    const t = window.setInterval(() => {
      learnLanding();
      setPath(window.location.pathname + window.location.search);
    }, 1000);
    return () => window.clearInterval(t);
  }, []);

  if (items.length === 0) return null;
  const next = nextItem(items, done);
  const last = items.length - 1;
  const nameOf = (email: string | null) => {
    const p = people.find((x) => samePerson(x.email, email));
    return p ? labelOf(p) : email;
  };

  const use = async (line: GuideLine) => {
    onNote(null);
    if (!line.target) return;
    // Not on this page: say so at once rather than wait for the field the way a walk step does.
    if (!find(line.target[0], line.target[1])) {
      onNote(`“${line.target[1]}” is not on this page yet. Jump to this part's page first, or copy the value.`);
      return;
    }
    try {
      let result;
      if (line.document) {
        const held = files[line.document];
        if (!held) throw new Error('The test file is still loading. Try again in a moment.');
        result = await act.upload(line.target, held.file);
      } else if (line.target[0] === 'combobox' || line.target[0] === 'listbox') {
        result = await act.choose(line.target, line.value ?? '');
      } else {
        result = await act.type(line.target, line.value ?? '');
      }
      if (result.status !== 'passed') {
        throw new Error(result.error ?? `“${line.target[1]}” could not be filled. Copy the value and enter it yourself.`);
      }
    } catch (e) {
      onNote(e instanceof Error ? e.message : String(e));
    }
  };

  const copy = async (text: string) => {
    onNote(null);
    try {
      await copyText(text);
    } catch (e) {
      onNote(e instanceof Error ? e.message : String(e));
    }
  };

  const small = 'whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]';
  // A page shown without its query string: the ids in it mean nothing to a tester.
  const shown = (p: string) => p.split('?')[0];

  return (
    <section aria-label="Your checklist">
      <p className="text-xs font-semibold text-slate-800">Your checklist</p>
      {preparing ? (
        <p role="status" className="mt-1 text-[11px] text-slate-500">I am putting this checklist in plain words. You can start now; the steps stay the same.</p>
      ) : null}
      <ol className="mt-1 space-y-2">
        {items.map((item, i) => {
          if (item.kind === 'server') {
            return (
              <GuidedServerItem
                key={i}
                index={i}
                item={item}
                result={serverResults[i] ?? item.server ?? null}
                running={serverRunning === i}
                isNext={i === next}
                onRun={onRunServer}
              />
            );
          }
          const isDone = done.includes(i);
          const isNext = i === next;
          const isOpen = chosen[i] ?? isNext;
          const switchFirst = item.person !== null && !samePerson(item.person, me);
          const here = item.path !== null && onPage(item.path) && path !== '';
          const doLines = item.lines.filter((l) => l.kind !== 'see');
          const seeLines = item.lines.filter((l) => l.kind === 'see');
          const ends = i === last ? outcome : [];
          const bodyId = `guided-part-${i}`;
          return (
            <li key={i} className={`rounded-xl border px-3 py-2 ${isNext ? 'border-[#4361EE]/40 bg-[#4361EE]/5' : 'border-slate-200 bg-white/70'} ${isDone ? 'opacity-70' : ''}`}>
              <div className="flex items-start gap-2">
                <input
                  type="checkbox"
                  aria-label={`Part ${i + 1} done`}
                  checked={isDone}
                  onChange={(e) => {
                    setChosen({});
                    onToggle(i, e.target.checked);
                  }}
                  className="mt-0.5 outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]"
                />
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={bodyId}
                    onClick={() => setChosen((c) => ({ ...c, [i]: !isOpen }))}
                    className="flex w-full items-start gap-1 text-left text-xs font-medium text-slate-900 outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]"
                  >
                    <span aria-hidden="true" className={`mt-px inline-block text-slate-400 transition-transform ${isOpen ? 'rotate-90' : ''}`}>›</span>
                    <span className="min-w-0 flex-1">
                      {i + 1}. {item.person ? `As ${nameOf(item.person)}` : 'As the same person'}
                      {item.path ? <span className="font-normal text-slate-500">, on {shown(item.path)}</span> : null}
                    </span>
                  </button>
                  {isNext && !isDone ? (
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      {item.person || item.path ? (
                        <button
                          type="button"
                          disabled={!canJump || (!switchFirst && (here || !item.path))}
                          onClick={() => onJump(i)}
                          className={`${small} bg-[#4361EE] px-3 py-1 text-white hover:bg-[#3651d4] disabled:opacity-50`}
                        >
                          {switchFirst ? `Jump to (as ${nameOf(item.person)?.split(' (')[0]})` : 'Jump to'}
                        </button>
                      ) : null}
                      {item.path ? (
                        <span className={`text-[11px] ${here && !switchFirst ? 'text-emerald-700' : 'text-amber-700'}`}>
                          {switchFirst ? 'This part is done as someone else' : here ? 'You are on this page' : 'Not on this page yet'}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                  {isOpen ? (
                    <div id={bodyId} className="mt-2 space-y-2">
                      {item.intro ? <p className="text-xs text-slate-600">{item.intro}</p> : null}
                      {doLines.length > 0 ? (
                        <ul className="space-y-1.5">
                          {doLines.map((line, j) => (
                            <li key={j} className={`text-xs ${line.kind === 'note' ? 'italic text-slate-500' : 'text-slate-700'}`}>
                              <p>{line.tip ? <span className="not-italic font-semibold text-slate-600">Tip: </span> : null}{line.text}</p>
                              {line.value !== undefined || (line.target && line.document) ? (
                                <div className="mt-1 flex justify-end gap-1.5">
                                  {line.value !== undefined ? (
                                    <button type="button" onClick={() => void copy(line.value ?? '')} className={`${small} bg-slate-900/5 text-slate-700 hover:bg-slate-900/10`}>
                                      Copy
                                    </button>
                                  ) : null}
                                  {line.target ? (
                                    <button
                                      type="button"
                                      onClick={() => void use(line)}
                                      title="Fill it into its field on this page"
                                      className={`${small} bg-[#4361EE]/10 text-[#4361EE] hover:bg-[#4361EE]/20`}
                                    >
                                      Use
                                    </button>
                                  ) : null}
                                </div>
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      ) : null}
                      {seeLines.length > 0 || ends.length > 0 ? (
                        <div>
                          <p className="text-[11px] font-semibold text-slate-600">{ends.length > 0 ? 'Then you should see (tick what you saw)' : 'Then you should see'}</p>
                          <ul className="mt-1 space-y-1">
                            {seeLines.map((line, j) => (
                              <li key={`s${j}`} className="text-xs text-slate-700">{line.text}</li>
                            ))}
                            {ends.map((e, k) => (
                              <li key={`e${k}`}>
                                <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-700">
                                  <input
                                    type="checkbox"
                                    className="mt-0.5 outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]"
                                    checked={seen.includes(k)}
                                    onChange={(ev) => onSeen(k, ev.target.checked)}
                                  />
                                  <span>{e}</span>
                                </label>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
