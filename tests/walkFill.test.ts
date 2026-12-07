import { evaluateExpression } from '@shirahcan/pml';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { fill, setWalkEvaluator, WalkExpressionError } from '../src/qa/walk/types';
import { walkFill } from '../src/qa';
import shared from './fixtures/bwl-fill-cases.json';

/** What Portify hands the runtime (qa-kit 0.47.0): pml-ui's evaluator, the same rules as the server's pml-kit. */
const pmlEvaluator = (program: unknown, saved: Record<string, string>) =>
  evaluateExpression(program as Parameters<typeof evaluateExpression>[0], saved, '2026-12-07');

/**
 * The tab's half of the fill contract: a byte-identical copy of qa-kit's resources/bwl/fill-cases.json (the server runs
 * the original with Bwl::fill; Portify's bwlFillConformance runs walkFill over the original, so the copies cannot drift).
 */
describe('walkFill matches the shared cases', () => {
  beforeAll(() => setWalkEvaluator(pmlEvaluator));
  afterAll(() => setWalkEvaluator(null));
  for (const c of shared.cases) {
    it(c.why, () => {
      const exprs = (c as { exprs?: Record<string, unknown> }).exprs;
      expect(walkFill(c.value, c.saved as Record<string, string>, exprs)).toBe(c.filled);
    });
  }
});

describe('a walk expression in the tab', () => {
  it('fails in words, never types the raw {= } text, when the host gave no evaluator', () => {
    setWalkEvaluator(null);
    expect(() => fill('{= 1 + 1 }', {}, { '1 + 1': {} })).toThrow(WalkExpressionError);
    expect(() => fill('{= 1 + 1 }', {}, { '1 + 1': {} })).toThrow('this page has no way to do that');
  });

  it('names the expression when it cannot be worked out', () => {
    setWalkEvaluator(pmlEvaluator);
    const program = shared.cases.find((c) => c.value === 'Pay {= total - first }') as { exprs: Record<string, unknown> };
    expect(() => fill('Pay {= total - first }', { total: '1' }, program.exprs)).toThrow('{= total - first } could not be worked out: "first" is not defined.');
    setWalkEvaluator(null);
  });

  it('never fills the compiled programs or the expression expect value works out itself', () => {
    setWalkEvaluator(null);
    const args = { what: 'value', expression: '{= {a} }', exprs: { x: { name: '{a}' } } };
    expect(fill(args, { a: 'A' })).toEqual(args);
  });
});

/**
 * Portify 2026-12-05: a walk could not type the placeholder an admin types ("Police Clearance - {country}"), because
 * every {word} was read as a saved value. `\{` and `\}` are literal braces (qa-kit Bwl::fill, the same rule).
 */
describe('fill', () => {
  it('fills an unescaped {name} from what the walk saved', () => {
    expect(fill('for {case}', { case: 'C-1' })).toBe('for C-1');
  });

  it('types an escaped brace literally and never reads it as a saved value', () => {
    expect(fill('Police Clearance - \\{country\\}', { country: 'WRONG' })).toBe('Police Clearance - {country}');
  });

  it('leaves a name nobody saved as written', () => {
    expect(fill('{nothing}', {})).toBe('{nothing}');
  });

  it('fills a dotted {name.path} by its whole key, as a fetched record or list is saved (qa-kit 0.35.0)', () => {
    const saved = { 'applicants.count': '2', 'applicants.1.given_name': 'Ada', 'inv.amount': '150.00' };
    expect(fill('{applicants.1.given_name} of {applicants.count}, {inv.amount}', saved)).toBe('Ada of 2, 150.00');
    expect(fill('{applicants.9.id}', saved)).toBe('{applicants.9.id}');
  });

  it('fills inside nested values', () => {
    expect(fill({ title: '\\{x\\} {case}', list: ['{case}'] }, { case: 'C-2' })).toEqual({ title: '{x} C-2', list: ['C-2'] });
  });
});
