import { describe, expect, it } from 'vitest';
import { fill } from '../src/qa/walk/types';
import { walkFill } from '../src/qa';
import shared from './fixtures/bwl-fill-cases.json';

/**
 * The tab's half of the fill contract: a byte-identical copy of qa-kit's resources/bwl/fill-cases.json (the server runs
 * the original with Bwl::fill; Portify's bwlFillConformance runs walkFill over the original, so the copies cannot drift).
 */
describe('walkFill matches the shared cases', () => {
  for (const c of shared.cases) {
    it(c.why, () => {
      expect(walkFill(c.value, c.saved as Record<string, string>)).toBe(c.filled);
    });
  }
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
