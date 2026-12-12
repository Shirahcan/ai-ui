import { describe, expect, it } from 'vitest';
import { onServer, type WalkStep } from '../src/qa/walk/types';

const step = (engine: WalkStep['engine'], args: Record<string, unknown>): WalkStep =>
  ({ verb: 'save', engine, args, line: 1, raw: 'save' }) as unknown as WalkStep;

/**
 * Which `save` the server takes in a tab walk (mirrors Portify ApiWalkEngine::onServer). A save read off the page
 * (`save x = amount "Label"`) has no value and is the tab's: sent to the server it failed the walk (2026-12-12).
 */
describe('onServer for save', () => {
  it('gives the server a save of a value', () => {
    expect(onServer(step('both', { name: 'x', value: 'response:data.id' }))).toBe(true);
  });

  it('keeps a save read off the page in the tab', () => {
    expect(onServer(step('tab', { name: 'collected', amount: 'Collected through Portify' }))).toBe(false);
    expect(onServer(step('both', { name: 'collected', amount: 'Collected through Portify' }))).toBe(false);
  });

  it('keeps a save of the page path in the tab', () => {
    expect(onServer(step('both', { name: 'id', value: 'path:3' }))).toBe(false);
  });
});
