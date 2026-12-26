import type { PdfPage } from './pdf';

/** A place on a page, in fractions of it from the top left. */
export interface MarkedPlace {
  left: number;
  top: number;
  width: number;
  height: number;
}

const LETTER = /[\p{L}\p{N}]/u;
const plain = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/** Marked at most: a page of one repeated word is not painted over. */
const MOST = 60;

/**
 * Where these words stand on a page of a PDF. Capitals, accents and spacing do not matter, whole words only. Empty for a
 * scan, whose words are part of the picture: nothing is marked rather than something wrong.
 */
export async function placesOf(page: PdfPage, wanted: string[]): Promise<MarkedPlace[]> {
  const view = page.getViewport({ scale: 1 });
  const { items } = await page.getTextContent();
  if (!view.transform || wanted.length === 0) return [];

  // Every letter in a row, without the spaces: a line break or a kerned word must not hide one.
  let text = '';
  const from: { item: number; at: number }[] = [];
  items.forEach(({ str = '' }, item) => {
    let at = 0;
    for (const letter of str) {
      const folded = /\s/.test(letter) ? '' : plain(letter);
      text += folded;
      for (let i = 0; i < folded.length; i++) from.push({ item, at });
      at += letter.length;
    }
  });
  const joins = (i: number, by: number) => {
    const here = from[i];
    const beside = here && (items[here.item]?.str ?? '')[here.at + by];
    return beside !== undefined && LETTER.test(beside) && LETTER.test(text[i] ?? '');
  };

  const places: MarkedPlace[] = [];
  for (const word of new Set(wanted.map((w) => plain(w).replace(/\s+/g, '')))) {
    for (let at = word ? text.indexOf(word) : -1; at >= 0 && places.length < MOST; at = text.indexOf(word, at + word.length)) {
      const end = at + word.length - 1;
      if (joins(at, -1) || joins(end, 1)) continue;
      const parts = new Map<number, [number, number]>();
      for (const { item, at: letter } of from.slice(at, end + 1)) {
        const part = parts.get(item);
        parts.set(item, [part?.[0] ?? letter, letter + 1]);
      }
      for (const [item, [a, b]] of parts) {
        const place = placed(items[item]!, a, b, view.transform, view);
        if (place) places.push(place);
      }
    }
  }
  return places;
}

type Item = Awaited<ReturnType<PdfPage['getTextContent']>>['items'][number];

/**
 * How wide a letter is beside an ordinary one, as most typefaces draw it. The file says how wide a whole run is, not each
 * letter: counted all alike, a mark stopped a letter short of a word that follows an "i" or an "l".
 */
function wide(letter: string): number {
  if (/[iljI|.,:;'’!]/.test(letter)) return 0.47;
  if (/[ftr\s()[\]/-]/.test(letter)) return 0.6;
  if (/[mMW@%]/.test(letter)) return 1.5;
  if (/[w\p{Lu}]/u.test(letter)) return 1.25;
  return /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(letter) ? 1.8 : 1;
}

/** How far along a run its first `n` letters reach, from 0 to 1. */
function reach(str: string, n: number): number {
  const sum = (s: string) => Array.from(s).reduce((all, letter) => all + wide(letter), 0);
  return sum(str.slice(0, n)) / sum(str);
}

/** Letters `a` to `b` of one run of text, as a box on the page as it is shown, turned pages included. */
function placed(item: Item, a: number, b: number, view: number[], size: { width: number; height: number }): MarkedPlace | null {
  const t = item.transform;
  const str = item.str ?? '';
  if (!t || !item.width || str === '') return null;
  const [along, up] = [Math.hypot(t[0]!, t[1]!) || 1, Math.hypot(t[2]!, t[3]!) || 1];
  const [ux, uy, vx, vy] = [t[0]! / along, t[1]! / along, t[2]! / up, t[3]! / up];
  const tall = item.height || up;
  const corners = [a, b].map((n) => item.width! * reach(str, n)).flatMap((far) => [-0.22, 0.85].map((h) => {
    const [x, y] = [t[4]! + ux * far + vx * tall * h, t[5]! + uy * far + vy * tall * h];
    return [view[0]! * x + view[2]! * y + view[4]!, view[1]! * x + view[3]! * y + view[5]!] as const;
  }));
  const [xs, ys] = [corners.map((c) => c[0]), corners.map((c) => c[1])];
  const [left, top] = [Math.min(...xs) / size.width, Math.min(...ys) / size.height];
  return { left, top, width: Math.max(...xs) / size.width - left, height: Math.max(...ys) / size.height - top };
}
