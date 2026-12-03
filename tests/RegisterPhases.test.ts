import { describe, expect, it } from 'vitest';

import { checkState, isPersonPhase, PHASE_LABEL, previousPhase, shareFor } from '../src/qa/types';

// The overseer is a third testing phase (1.85.0, testing meeting 2026-12-02): developers, then UI/UX, then the overseer.
describe('register phases', () => {
  it('orders the three phases and treats both later ones as people', () => {
    expect(previousPhase('dev')).toBeNull();
    expect(previousPhase('ux')).toBe('dev');
    expect(previousPhase('overseer')).toBe('ux');
    expect(isPersonPhase('dev')).toBe(false);
    expect(isPersonPhase('ux')).toBe(true);
    expect(isPersonPhase('overseer')).toBe(true);
    expect(PHASE_LABEL.overseer).toBe('Overseer review');
  });

  it("opens a check to the overseer only once UI/UX tried it", () => {
    expect(checkState('overseer', false, false, false)).toEqual({ mine: false, word: 'Waiting for the developers' });
    expect(checkState('overseer', true, false, false)).toEqual({ mine: false, word: 'Waiting for UI/UX testing' });
    expect(checkState('overseer', true, true, false)).toEqual({ mine: false, word: 'Ready to review' });
    expect(checkState('overseer', true, true, true)).toEqual({ mine: true, word: 'Reviewed' });
  });

  it('keeps the developer and UI/UX words, and tells a developer the overseer reviewed it', () => {
    expect(checkState('ux', true, false, null).word).toBe('Ready to try');
    expect(checkState('dev', true, null, null).word).toBe('Passed');
    expect(checkState('dev', true, true, false).word).toBe('Passed, tried by UI/UX');
    expect(checkState('dev', true, true, true).word).toBe('Passed, reviewed by the overseer');
    expect(checkState('dev', false, false, false)).toEqual({ mine: false, word: 'Not tested yet' });
  });

  it("reads the overseer's own numbers, and nothing from an older API", () => {
    const s = { atomics: 9, tested: 9, percent: 100, ux: { atomics: 4, tested: 4, percent: 100 }, overseer: { atomics: 4, tested: 1, percent: 25 } };
    expect(shareFor(s, 'overseer')).toEqual({ atomics: 4, tested: 1 });
    expect(shareFor({ atomics: 9, tested: 9, percent: 100 }, 'overseer')).toEqual({ atomics: 0, tested: 0 });
  });
});
