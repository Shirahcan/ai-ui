import { describe, expect, it } from 'vitest';
import { sceneIds, sceneOutcomes } from '../src/qa/walk/FlowVerdict';
import type { Walk, WalkFlow } from '../src/qa/walk/types';

const flow: WalkFlow = {
  key: 'flow:x', title: 'X', mode: 'play', viewport: 'xl', kind: 'author',
  scenes: [{ id: 'upload', title: 'Upload', see: [], ux: [] }, { id: 'approve', title: 'Approve', see: [], ux: [] }],
};

const walk = (steps: { verb: string; args?: Record<string, unknown> }[], results: { idx: number; status: string }[]): Walk =>
  ({ id: 'w', unit_key: 'flow:x', engine: 'tab', status: 'passed', cursor: steps.length - 1, acting_as: null, error: null,
    saved: {}, finding_id: null, started_at: null, ended_at: null,
    steps: steps.map((s, i) => ({ line: i + 1, verb: s.verb, args: s.args ?? {}, raw: s.verb })),
    results: results.map((r) => ({ ...r, evidence: {}, error: null })) }) as unknown as Walk;

describe('a flow story started part way (Start here)', () => {
  it('names each step by its scene id, so scene 2 is never read as scene 1', () => {
    const w = walk([{ verb: 'server' }, { verb: 'scene', args: { id: 'approve' } }, { verb: 'click' }], []);
    expect(sceneIds(w)).toEqual([null, 'approve', 'approve']);
  });

  it('marks the scene it skipped as not reached and judges the one it ran', () => {
    const w = walk([{ verb: 'server' }, { verb: 'scene', args: { id: 'approve' } }, { verb: 'click' }],
      [{ idx: 0, status: 'passed' }, { idx: 1, status: 'passed' }, { idx: 2, status: 'passed' }]);
    expect(sceneOutcomes(w, flow)).toEqual(['not_reached', 'passed']);
  });
});
