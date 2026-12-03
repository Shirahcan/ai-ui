import { describe, expect, it } from 'vitest';
import { walkEnding } from '../src/qa/BehaviourCheck';

/** Owner 2026-12-03: a walk that failed mid-way left its check reading "Not tested yet". */
describe('walkEnding', () => {
  const last = (status: string) => ({ status, step: 16, steps: 23, at: null, why: 'No button "Send"' });

  it('names the step a walk failed, stopped or was blocked at when nothing passed yet', () => {
    expect(walkEnding(last('failed'), false)?.word).toBe('Failed at step 16 of 23');
    expect(walkEnding(last('stopped'), false)?.word).toBe('Stopped at step 16 of 23');
    expect(walkEnding(last('blocked'), false)?.word).toBe('Blocked at step 16 of 23');
    expect(walkEnding(last('failed'), false)?.why).toBe('No button "Send"');
  });

  it('adds nothing for a passing walk or a check never walked', () => {
    expect(walkEnding(last('passed'), true)).toBeNull();
    expect(walkEnding(null, false)).toBeNull();
  });

  it('says a check that passed before has failed since, and never hides a pass behind a stop', () => {
    expect(walkEnding(last('failed'), true)?.word).toBe('Passed before; last walk failed at step 16 of 23');
    expect(walkEnding(last('stopped'), true)).toBeNull();
  });
});
