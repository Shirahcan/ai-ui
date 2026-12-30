/** Positions in points, drawn as percentages of the page, so any zoom and any picture size line up with no arithmetic. */
import type { CSSProperties } from 'react';
import type { Blank, BlankType, FillablePage, Rect } from './types';

export const SMALLEST = 6;

/** What a blank is when somebody drops one with a click instead of drawing it, in points. */
export const SIZES: Record<BlankType, [width: number, height: number]> = {
  text: [180, 16], long_text: [260, 60], date: [90, 16], number: [80, 16], checkbox: [12, 12],
  choice: [140, 16], initials: [50, 22], signature: [180, 32], file: [180, 16], photo: [99, 128],
};

export type Corner = 'nw' | 'ne' | 'sw' | 'se';

const between = (value: number, low: number, high: number) => Math.min(Math.max(value, low), Math.max(low, high));
const tidy = (rect: Rect): Rect => rect.map((v) => Math.round(v * 100) / 100) as Rect;

export function placed(blank: Pick<Blank, 'rect'>, page: FillablePage): CSSProperties {
  const [l, t, r, b] = blank.rect;
  const pct = (part: number, whole: number) => `${(part / whole) * 100}%`;
  return { position: 'absolute', left: pct(l, page.width), top: pct(t, page.height), width: pct(r - l, page.width), height: pct(b - t, page.height) };
}

/** Moved whole; it stops at the edge of the page and keeps its size. */
export function moved([l, t, r, b]: Rect, dx: number, dy: number, page: FillablePage): Rect {
  const x = between(l + dx, 0, page.width - (r - l));
  const y = between(t + dy, 0, page.height - (b - t));
  return tidy([x, y, x + (r - l), y + (b - t)]);
}

/** One corner pulled; the opposite one stays, and it never turns inside out. */
export function resized([l, t, r, b]: Rect, corner: Corner, dx: number, dy: number, page: FillablePage): Rect {
  return tidy([
    corner.endsWith('w') ? between(l + dx, 0, r - SMALLEST) : l,
    corner.startsWith('n') ? between(t + dy, 0, b - SMALLEST) : t,
    corner.endsWith('e') ? between(r + dx, l + SMALLEST, page.width) : r,
    corner.startsWith('s') ? between(b + dy, t + SMALLEST, page.height) : b,
  ]);
}

/** From where somebody pressed to where they let go; a plain click gives the type's usual size there. */
export function drawn(from: [number, number], to: [number, number], type: BlankType, page: FillablePage): Rect {
  const [w, h] = SIZES[type];
  if (Math.abs(to[0] - from[0]) < SMALLEST && Math.abs(to[1] - from[1]) < SMALLEST) {
    return moved([0, 0, Math.min(w, page.width), Math.min(h, page.height)], from[0], from[1] - h / 2, page);
  }
  const rect: Rect = [Math.min(from[0], to[0]), Math.min(from[1], to[1]), Math.max(from[0], to[0]), Math.max(from[1], to[1])];
  rect[2] = Math.max(rect[2], rect[0] + SMALLEST);
  rect[3] = Math.max(rect[3], rect[1] + SMALLEST);
  return moved(rect, 0, 0, page);
}
