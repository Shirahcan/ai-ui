import { evaluateExpression } from '@shirahcan/pml';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { expectTab } from '../src/qa/walk/expect';
import { setWalkEvaluator } from '../src/qa/walk/types';
import shared from './fixtures/bwl-fill-cases.json';

/** `expect [not] value {= expr }` in the tab (qa-kit 0.47.0): the expression over what the walk saved is true. */
const sum = (shared.cases.find((c) => c.value === 'Pay {= total - first }') as { exprs: Record<string, unknown> }).exprs;
const args = (negated: boolean) => ({ what: 'value', expression: '{= total - first }', exprs: sum, ...(negated ? { negated: true } : {}) });
const ctx = (saved: Record<string, string>) => ({ walkId: 'w', since: 0, saved });

describe('expect value in the tab', () => {
  beforeAll(() => setWalkEvaluator((p, s) => evaluateExpression(p as Parameters<typeof evaluateExpression>[0], s, '2026-12-07')));
  afterAll(() => setWalkEvaluator(null));

  it('passes when the expression comes to something true, and says what it came to', async () => {
    const out = await expectTab(args(false), ctx({ total: '100.50', first: '40.25' }));
    expect(out).toEqual({ status: 'passed', evidence: { expression: '{= total - first }', came_to: '60.25' } });
  });

  it('fails in words when it comes to nothing true, and the negated form holds then', async () => {
    const saved = { total: '40', first: '40' };
    expect(await expectTab(args(false), ctx(saved))).toMatchObject({ status: 'failed', error: '{= total - first } is not true: it came to 0.' });
    expect(await expectTab(args(true), ctx(saved))).toMatchObject({ status: 'passed' });
  });

  it('fails naming the expression when a name was never saved', async () => {
    const out = await expectTab(args(false), ctx({ total: '1' }));
    expect(out).toMatchObject({ status: 'failed', error: '{= total - first } could not be worked out: "first" is not defined.' });
  });
});
