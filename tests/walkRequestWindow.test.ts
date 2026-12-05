import { describe, expect, it } from 'vitest';
import { startsWindow } from '../src/qa/walk/autoplay';
import type { WalkStep } from '../src/qa/walk/types';

const step = (verb: string): WalkStep => ({ line: 1, verb, args: {}, engine: 'tab', raw: verb });

/**
 * Portify 2026-12-05: `click "Add note" -> wait_for "the note" -> expect request POST /notes` failed with "The page
 * sent no POST .../notes" although the note was saved, because the wait reset the window the check reads.
 */
describe('startsWindow (which steps begin the window an expect request|toast reads)', () => {
  it('starts a window on every step that acts on the page', () => {
    for (const verb of ['goto', 'click', 'type', 'choose', 'check', 'uncheck', 'upload', 'sign', 'drag', 'press', 'reload', 'as', 'scenario']) {
      expect(startsWindow(step(verb)), verb).toBe(true);
    }
  });

  it('keeps the window open across steps that only read, wait or keep a value', () => {
    for (const verb of ['expect', 'wait_for', 'save', 'look', 'watch', 'console', 'say']) {
      expect(startsWindow(step(verb)), verb).toBe(false);
    }
  });
});
