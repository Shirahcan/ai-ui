/**
 * Screen sizes a walk step may be tagged for (qa-kit 0.54.0, owner 2026-12-08: "tag steps to viewports e.g.
 * viewport=xs,sm"): `click button "Menu" [on xs,sm]` is taken only on a phone-sized screen and skipped on the others.
 * The lowest width of each, on Tailwind's breakpoints so the sizes match how the pages change. ⚠ Keep in step with
 * qa-kit's `BwlParser::VIEWPORTS`.
 */
import type { WalkStep } from './types';

export const VIEWPORTS: ReadonlyArray<readonly [string, number]> = [
  ['xs', 0],
  ['sm', 640],
  ['md', 768],
  ['lg', 1024],
  ['xl', 1280],
];

/** The size this screen is, by the browser's width. */
export function currentViewport(width: number = typeof window === 'undefined' ? 1280 : window.innerWidth): string {
  let size = 'xs';
  for (const [name, min] of VIEWPORTS) if (width >= min) size = name;
  return size;
}

/** The sizes a step is for, or null when it is for every size. */
export function stepViewports(step: WalkStep): string[] | null {
  const on = (step.args as Record<string, unknown>)?.viewports;
  return Array.isArray(on) && on.length > 0 ? on.map(String) : null;
}

/** Whether this screen takes the step: always, unless it is tagged for other sizes. */
export function takenHere(step: WalkStep, width?: number): boolean {
  const on = stepViewports(step);
  return on === null || on.includes(currentViewport(width));
}
