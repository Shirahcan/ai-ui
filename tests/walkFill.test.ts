import { describe, expect, it } from 'vitest';
import { fill } from '../src/qa/walk/types';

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

  it('fills inside nested values', () => {
    expect(fill({ title: '\\{x\\} {case}', list: ['{case}'] }, { case: 'C-2' })).toEqual({ title: '{x} C-2', list: ['C-2'] });
  });
});
