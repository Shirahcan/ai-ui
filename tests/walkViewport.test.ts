import { describe, expect, it } from 'vitest';
import { currentViewport, stepViewports, takenHere } from '../src/qa/walk/viewport';
import type { WalkStep } from '../src/qa/walk/types';

/** `[on xs,sm]` (qa-kit 0.54.0, owner 2026-12-08): a step taken only on some screen sizes, skipped on the rest. */
const step = (viewports?: string[]): WalkStep =>
  ({ line: 1, verb: 'click', args: { target: ['button', 'Menu'], ...(viewports ? { viewports } : {}) }, engine: 'tab', raw: 'click button "Menu"' }) as unknown as WalkStep;

describe('screen sizes', () => {
  it('names the size by width, on the same breakpoints as qa-kit', () => {
    expect(currentViewport(390)).toBe('xs');
    expect(currentViewport(640)).toBe('sm');
    expect(currentViewport(800)).toBe('md');
    expect(currentViewport(1100)).toBe('lg');
    expect(currentViewport(2560)).toBe('xl');
  });

  it('takes an untagged step everywhere and a tagged one only on its sizes', () => {
    expect(takenHere(step(), 390)).toBe(true);
    expect(stepViewports(step())).toBeNull();
    expect(takenHere(step(['xs', 'sm']), 390)).toBe(true);
    expect(takenHere(step(['xs', 'sm']), 1280)).toBe(false);
  });
});
