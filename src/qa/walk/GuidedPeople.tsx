import React from 'react';
import { labelOf, samePerson, whoAmong } from './guided';
import type { GuidePerson } from './types';

/**
 * The walk's people on the guided card (owner 2026-12-07): each one a card the tester presses to become them, and a
 * warning whenever the tab is signed in as someone who is NOT part of the test (the tester's own portal included).
 */
export function GuidedPeople({ people, me, busy, canSwitch, onBecome }: {
  people: GuidePerson[];
  /** Who the tab is now (its email, or "guest"). */
  me: string | null;
  /** The email being switched to, while it happens. */
  busy: string | null;
  canSwitch: boolean;
  onBecome(email: string): void;
}) {
  if (people.length === 0) return null;
  const current = whoAmong(people, me);

  return (
    <section aria-label="People in this test">
      {current === null ? (
        <p role="alert" className="mb-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          You are signed in as {me ?? 'nobody'}, who is not part of this test. Become one of the people below before you test.
        </p>
      ) : null}
      <p className="text-xs font-semibold text-slate-800">People in this test</p>
      <ul className="mt-1 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {people.map((p) => {
          const here = samePerson(p.email, me);
          return (
            <li key={p.email}>
              <button
                type="button"
                disabled={here || !canSwitch || busy !== null}
                onClick={() => onBecome(p.email)}
                title={here ? 'This tab is this person now' : `Act as ${p.name}`}
                aria-pressed={here}
                className={`w-full rounded-xl border px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE] disabled:cursor-default ${here ? 'border-[#4361EE]/40 bg-[#4361EE]/10' : 'border-slate-200 bg-white/80 hover:bg-white'}`}
              >
                <span className="block truncate text-xs font-medium text-slate-900">{labelOf(p)}</span>
                <span className="block truncate text-[11px] text-slate-500">{p.is_guest ? 'signed out' : p.email}</span>
                <span className="mt-0.5 block text-[11px] font-medium text-[#4361EE]">
                  {here ? 'You are this person' : busy === p.email ? 'Switching…' : `Act as ${p.is_me ? 'yourself' : p.name.split(' ')[0]}`}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
