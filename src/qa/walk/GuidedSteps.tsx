import React, { useEffect, useState } from 'react';
import * as act from './actions';
import { find } from './targets';
import { copyText, labelOf, nextItem, onPage, samePerson } from './guided';
import type { GuideItem, GuideLine, GuidePerson } from './types';

/**
 * The guided run's checklist (owner 2026-12-07): one item per person and page, from the walk's own steps. The item
 * right after the last completed one offers "Jump to" (it switches person first when the tab is someone else), and
 * says whether the tab is on its page. A value to enter has Copy and Use (Use fills it into its field on the page,
 * the same way a walk does); an upload has Use with the run's test file.
 */
export function GuidedSteps({ items, people, me, done, files, canJump, onToggle, onJump, onNote }: {
  items: GuideItem[];
  people: GuidePerson[];
  me: string | null;
  done: number[];
  /** The run's test files, fetched once, by document. */
  files: Record<string, { file: File }>;
  canJump: boolean;
  onToggle(index: number, isDone: boolean): void;
  onJump(index: number): void;
  onNote(text: string | null): void;
}) {
  // The address changes without a React render here (the product's router), so look at it every second.
  const [path, setPath] = useState(() => (typeof window === 'undefined' ? '' : window.location.pathname));
  useEffect(() => {
    const t = window.setInterval(() => setPath(window.location.pathname), 1000);
    return () => window.clearInterval(t);
  }, []);

  if (items.length === 0) return null;
  const next = nextItem(items, done);
  const nameOf = (email: string | null) => {
    const p = people.find((x) => samePerson(x.email, email));
    return p ? labelOf(p) : email;
  };

  const use = async (line: GuideLine) => {
    onNote(null);
    if (!line.target) return;
    // Not on this page: say so at once rather than wait for the field the way a walk step does.
    if (!find(line.target[0], line.target[1])) {
      onNote(`“${line.target[1]}” is not on this page yet. Jump to this item's page first, or copy the value.`);
      return;
    }
    try {
      let outcome;
      if (line.document) {
        const held = files[line.document];
        if (!held) throw new Error('The test file is still loading. Try again in a moment.');
        outcome = await act.upload(line.target, held.file);
      } else if (line.target[0] === 'combobox' || line.target[0] === 'listbox') {
        outcome = await act.choose(line.target, line.value ?? '');
      } else {
        outcome = await act.type(line.target, line.value ?? '');
      }
      if (outcome.status !== 'passed') {
        throw new Error(outcome.error ?? `“${line.target[1]}” could not be filled. Copy the value and enter it yourself.`);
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

  return (
    <section aria-label="Your checklist">
      <p className="text-xs font-semibold text-slate-800">Your checklist</p>
      <ol className="mt-1 space-y-2">
        {items.map((item, i) => {
          const isDone = done.includes(i);
          const isNext = i === next;
          const switchFirst = item.person !== null && !samePerson(item.person, me);
          const here = item.path !== null && onPage(item.path) && path !== '';
          return (
            <li key={i} className={`rounded-xl border px-3 py-2 ${isNext ? 'border-[#4361EE]/40 bg-[#4361EE]/5' : 'border-slate-200 bg-white/70'} ${isDone ? 'opacity-70' : ''}`}>
              <div className="flex items-start gap-2">
                <input
                  type="checkbox"
                  aria-label={`Part ${i + 1} done`}
                  checked={isDone}
                  onChange={(e) => onToggle(i, e.target.checked)}
                  className="mt-0.5 outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-slate-900">
                    {i + 1}. {item.person ? `As ${nameOf(item.person)}` : 'As the same person'}
                    {item.path ? <span className="font-normal text-slate-500">, on {item.path}</span> : null}
                  </p>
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
                  <ul className="mt-1 space-y-1">
                    {item.lines.map((line, j) => (
                      <li key={j} className={`flex flex-wrap items-start gap-x-2 gap-y-1 text-xs ${line.kind === 'note' ? 'italic text-slate-500' : 'text-slate-700'}`}>
                        <span className="shrink-0 text-slate-400">{line.kind === 'see' ? 'See' : line.kind === 'do' ? 'Do' : 'Note'}</span>
                        <span className="min-w-0 flex-1">{line.text}</span>
                        {line.value !== undefined ? (
                          <button type="button" onClick={() => void copy(line.value ?? '')} className={`${small} bg-slate-900/5 text-slate-700 hover:bg-slate-900/10`}>
                            Copy
                          </button>
                        ) : null}
                        {line.target && (line.value !== undefined || line.document) ? (
                          <button
                            type="button"
                            onClick={() => void use(line)}
                            title="Fill it into its field on this page"
                            className={`${small} bg-[#4361EE]/10 text-[#4361EE] hover:bg-[#4361EE]/20`}
                          >
                            Use
                          </button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
