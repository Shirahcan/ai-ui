/** Logos and pictures on a document's pages, as plain values: the same shapes ai-client's `Pictures` checks and keeps (1.153). */
import { moved, SMALLEST, type Corner } from './geometry';
import type { FillablePage, FoundPicture, PictureFile, PictureOn, PlacedPicture, Rect, RemovedPicture } from './types';

export type Pictures = { pictures: PlacedPicture[]; removed: RemovedPicture[] };

/** Under this many dots an inch a printed picture looks soft. */
export const SHARP = 150;

/** Half an inch in from the top left, where a letterhead logo usually stands. */
const MARGIN = 36;
const FIRST_WIDTH = 150;
const FIRST_HEIGHT = 72;

const tidy = (rect: Rect): Rect => rect.map((v) => Math.round(v * 100) / 100) as Rect;

/** Which pages show it. `page` is where it was put, and only `this` follows it. */
export function pagesOf(picture: Pick<PlacedPicture, 'on' | 'page'>, count: number): number[] {
  const all = Array.from({ length: count }, (_, n) => n);
  return picture.on === 'every' ? all : picture.on === 'first' ? all.slice(0, 1) : picture.on === 'rest' ? all.slice(1) : [picture.page].filter((n) => n < count);
}

/** The same size, as far from the same edge, on a page of another shape: exactly how the server prints it. */
export function samePlace(rect: Rect, was: FillablePage, now: FillablePage): Rect {
  const along = (a: number, b: number, before: number, after: number): [number, number] => {
    if (Math.abs(before - after) < 1) return [a, b];
    const size = Math.min(b - a, after);
    const middle = (a + b) / 2 / before;
    const from = middle < 1 / 3 ? a : middle > 2 / 3 ? after - (before - b) - size : middle * after - size / 2;
    const start = Math.max(0, Math.min(from, after - size));
    return [start, start + size];
  };
  const [l, r] = along(rect[0], rect[2], was.width, now.width);
  const [t, b] = along(rect[1], rect[3], was.height, now.height);
  return [l, t, r, b];
}

/** Where it stands on page `n`. */
export function rectOn(picture: PlacedPicture, n: number, pages: FillablePage[]): Rect {
  const [home, here] = [pages[picture.page], pages[n]];
  return !home || !here || n === picture.page ? picture.rect : samePlace(picture.rect, home, here);
}

/** Made this wide, from its own corner, in its own proportions, and never past the page. */
export function widened([l, t, r, b]: Rect, width: number, page: FillablePage): Rect {
  const shape = (r - l) / (b - t);
  const w = Math.max(SMALLEST * Math.max(1, shape), Math.min(width, page.width, page.height * shape));
  return moved([l, t, l + w, t + w / shape], 0, 0, page);
}

/** One corner pulled: the opposite one stays and it never stretches. The larger pull decides. */
export function scaled(rect: Rect, corner: Corner, dx: number, dy: number, page: FillablePage): Rect {
  const [l, t, r, b] = rect;
  const [w, h] = [r - l, b - t];
  const [west, north] = [corner.endsWith('w'), corner.startsWith('n')];
  const [wide, tall] = [(w + (west ? -dx : dx)) / w, (h + (north ? -dy : dy)) / h];
  const pull = Math.abs(wide - 1) > Math.abs(tall - 1) ? wide : tall;
  const [roomX, roomY] = [west ? r : page.width - l, north ? b : page.height - t];
  const by = Math.max(SMALLEST / Math.min(w, h), Math.min(pull, roomX / w, roomY / h));
  const [nw, nh] = [w * by, h * by];
  return tidy([west ? r - nw : l, north ? b - nh : t, west ? r : l + nw, north ? b : t + nh]);
}

export type Align = 'left' | 'centre' | 'right';

/** Left and right keep the margin a letter has; one already nearer the edge than that stays inside the page. */
export function aligned(rect: Rect, to: Align, page: FillablePage): Rect {
  const width = rect[2] - rect[0];
  const margin = Math.min(MARGIN, Math.max(0, (page.width - width) / 2));
  const x = to === 'left' ? margin : to === 'right' ? page.width - margin - width : (page.width - width) / 2;
  return tidy([x, rect[1], x + width, rect[3]]);
}

/** Which of the three it stands at now, to show the pressed one. */
export function alignment(rect: Rect, page: FillablePage): Align | null {
  return (['left', 'centre', 'right'] as const).find((to) => Math.abs(aligned(rect, to, page)[0] - rect[0]) < 1) ?? null;
}

/** A sensible first box for a picture nobody has placed yet. */
export function firstBox(file: Pick<PictureFile, 'width' | 'height'>, page: FillablePage): Rect {
  const shape = file.width > 0 && file.height > 0 ? file.width / file.height : 1;
  const width = Math.min(FIRST_WIDTH, FIRST_HEIGHT * shape, page.width - 2 * MARGIN);
  return moved([MARGIN, MARGIN, MARGIN + width, MARGIN + width / shape], 0, 0, page);
}

/** Another picture in the same box: as large as fits, on the same corner. */
export function inBox([l, t, r, b]: Rect, file: Pick<PictureFile, 'width' | 'height'>): Rect {
  if (!(file.width > 0 && file.height > 0)) return [l, t, r, b];
  const by = Math.min((r - l) / file.width, (b - t) / file.height);
  return tidy([l, t, l + file.width * by, t + file.height * by]);
}

/** Dots an inch when printed at this size; null when its own size is not known. */
export function dotsPerInch(picture: Pick<PlacedPicture, 'rect' | 'width'>): number | null {
  return picture.width ? Math.round(picture.width / ((picture.rect[2] - picture.rect[0]) / 72)) : null;
}

export const looksSoft = (picture: Pick<PlacedPicture, 'rect' | 'width'>): boolean => (dotsPerInch(picture) ?? SHARP) < SHARP;

/** From which pages a found picture stands on to the rule that says so. */
export function onLike(found: Pick<FoundPicture, 'pages'>, count: number): PictureOn {
  if (count > 1 && found.pages.length === count) return 'every';
  if (count > 2 && found.pages.length === count - 1 && !found.pages.includes(0)) return 'rest';
  return found.pages.length === 1 && found.pages[0] === 0 ? 'first' : 'this';
}
