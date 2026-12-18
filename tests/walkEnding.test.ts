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

  it('adds nothing for a counted passing walk or a check never walked', () => {
    expect(walkEnding(last('passed'), true)).toBeNull();
    expect(walkEnding(null, false)).toBeNull();
  });

  // Owner 2026-12-18: "the register should match the last walk".
  it('reads a failure as a failure, since a failed walk withdraws the pass', () => {
    expect(walkEnding(last('failed'), true)?.word).toBe('Failed at step 16 of 23');
  });

  it('shows a stop or block beside an earlier pass instead of hiding it', () => {
    expect(walkEnding(last('stopped'), true)?.word).toBe('Stopped at step 16 of 23; passed before');
    expect(walkEnding(last('blocked'), true)?.word).toBe('Blocked at step 16 of 23; passed before');
  });

  it('never says "Not tested yet" under a walk that passed, and says why the pass does not count', () => {
    expect(walkEnding({ ...last('passed'), stale_pass: true }, false)?.word).toBe('Passed an older version: run it again');
    expect(walkEnding({ ...last('passed'), stale_pass: false }, false)?.word).toBe('Passed, but not counted: run it again');
    expect(walkEnding(last('passed'), false)?.word).toBe('Passed, but not counted: run it again');
  });
});
