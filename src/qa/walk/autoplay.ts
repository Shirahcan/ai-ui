/**
 * Autoplay for a walk in the tester's tab (owner 2026-12-02): ON (the default) Porter takes every step by itself; OFF it
 * takes one step, keeps its picture, and waits for the tester's Next. Some steps never wait, because stopping before
 * them either means nothing to a person or loses what the step is there to see:
 *
 * - the server's own steps (making test data, paying, checking an email), and the walk's leading setup;
 * - `save` lines (bookkeeping);
 * - time-sensitive checks: `wait_for`, `expect toast|request|not console_errors`, and any `expect` that follows an
 *   action straight away (or follows another such check). A flash after a click is gone by the time a person reads
 *   the card and presses Next.
 *
 * Clean-up happens on the server after the walk ends, so it never waits either.
 */
import { effectiveWhat } from './expect';
import { onServer } from './types';
import type { WalkStep } from './types';

/** Lines that set the stage before the first thing a person would do. */
const SETUP = ['server', 'save', 'as', 'goto'];

/** Steps that act on the page: what follows one straight away is its immediate result. */
const ACTIONS = ['click', 'type', 'choose', 'check', 'uncheck', 'upload', 'sign', 'drag', 'press'];

/** Checks that are about a moment, not a state: always taken at once. */
const MOMENTARY = ['toast', 'request', 'not_console_errors'];

const KEY = 'qa-walk:autoplay';

/** Steps that only read, wait or keep a value: the page does nothing because of them. */
const READS = ['expect', 'if', 'wait_for', 'save', 'look', 'watch', 'console', 'say'];

/**
 * Whether this step starts a new "since" window for `expect request|toast|...` (Portify 2026-12-05). Only a step that
 * acts does: `click "Save" -> wait_for "the note" -> expect request POST /notes` checks the request the click sent.
 * Before this every non-expect step reset the window, so the wait between them hid the save, and a note that WAS saved
 * read "The page sent no POST .../notes".
 */
export function startsWindow(step: WalkStep): boolean {
  return !READS.includes(step.verb);
}

/** Whether this step is taken without waiting for Next. */
export function flows(steps: WalkStep[], idx: number): boolean {
  const step = steps[idx];
  if (!step) return true;
  if (onServer(step) || step.verb === 'save') return true;
  // The opening stretch: the server making the test data (a `call` included) and the start page. Mirrors the guided
  // run's setup (Portify GuidedRun::setupOf).
  if (steps.slice(0, idx + 1).every((s) => SETUP.includes(s.verb) || onServer(s))) return true;
  // An `if` (qa-kit 0.60.0) only decides which steps come next: nothing for a person to watch.
  if (step.verb === 'wait_for' || step.verb === 'if') return true;
  if (step.verb !== 'expect') return false;
  // By the check it really runs: `expect not console_errors` is `not_console_errors` (a bare `what` missed it once
  // walks moved to the one negation, so with autoplay off the console check waited for Next).
  if (MOMENTARY.includes(effectiveWhat(step.args as Record<string, unknown>))) return true;
  // Straight after an action, or after a check that itself followed one: the action's immediate result.
  for (let i = idx - 1; i >= 0; i--) {
    const before = steps[i];
    if (!before || onServer(before) || before.verb === 'save') continue;
    if (ACTIONS.includes(before.verb)) return true;
    if (before.verb === 'expect' || before.verb === 'wait_for') {
      if (!flows(steps, i)) return false;
      continue;
    }
    return false;
  }
  return false;
}

/** The tester's choice in this browser; ON when never chosen or when storage is unavailable. */
export function readAutoplay(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function writeAutoplay(on: boolean): void {
  try {
    window.localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // Not remembered: the choice still holds for this page.
  }
}
