/** What ai-client's `Comparisons` returns (1.119.0); a product's route passes it through unchanged. */

export type CompareSide = 'before' | 'after';

/** [left, top, right, bottom], in points on the page. */
export interface ComparePlace {
  /** Counted from 0. */
  page: number;
  rect: [number, number, number, number];
}

export interface CompareChange {
  id: string;
  kind: 'changed' | 'added' | 'removed' | 'moved';
  /** It also stands somewhere else now. */
  moved: boolean;
  /** For something added or removed: the page of the other version where it would stand. */
  near?: number | null;
  page_before: number | null;
  page_after: number | null;
  before: string;
  after: string;
  /** A figure, a date or an amount is among the words that differ. */
  figures?: boolean;
  /** Read off a picture, so a small difference may be a misread letter. */
  scan: boolean;
  /** What it means, in a sentence. Null when nobody said. */
  says: string | null;
  rects_before: ComparePlace[];
  rects_after: ComparePlace[];
}

export interface Comparison {
  summary: string | null;
  /** Nothing differs AND every page of both was read. The only time "nothing changed" may be said. */
  same: boolean;
  changes: CompareChange[];
  /** More than were listed. */
  left_out: number;
  /** Clause numbers that shifted, kept apart from what was reworded. */
  renumbered: { words_before: string; words_after: string }[];
  /** Pages nobody could read, counted from 0. */
  unread: Record<CompareSide, number[]>;
  /** Pages with a picture on them: only words are compared. */
  pictures: Record<CompareSide, number[]>;
  pages: Record<CompareSide, { width: number; height: number }[]>;
}

export interface CompareState {
  id: string;
  status: 'queued' | 'working' | 'ready' | 'failed';
  step: number;
  /** 0 until it is known. */
  steps: number;
  error: string | null;
  names: Record<CompareSide, string>;
  comparison: Comparison | null;
}

/** The product's own routes. Each rejects with the real reason. */
export interface CompareApi {
  state(): Promise<CompareState>;
  /** The PDF the marks are drawn on. */
  file(side: CompareSide): Promise<Blob>;
}

export interface Piece {
  text: string;
  /** Not in the other version. */
  differs: boolean;
}

const same = (word: string) => word.toLowerCase().replace(/^[\s.,;:!?()[\]"'“”‘’]+|[\s.,;:!?()[\]"'“”‘’]+$/g, '');

/** Both sides of a change with the words only one of them has marked, so an eye finds "14" and "40" in a paragraph. */
export function wordsThatDiffer(before: string, after: string): Record<CompareSide, Piece[]> {
  const a = before.split(/(?<=\s)/), b = after.split(/(?<=\s)/);
  if (a.length * b.length > 250_000) return { before: [{ text: before, differs: false }], after: [{ text: after, differs: false }] };
  const x = a.map(same), y = b.map(same);
  // The longest run of words both have, from each pair of places to the end.
  const kept = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) kept[i]![j] = x[i] === y[j] ? kept[i + 1]![j + 1]! + 1 : Math.max(kept[i + 1]![j]!, kept[i]![j + 1]!);
  }
  const out: Record<CompareSide, Piece[]> = { before: [], after: [] };
  const put = (side: CompareSide, text: string, differs: boolean) => {
    const last = out[side][out[side].length - 1];
    if (last?.differs === differs) last.text += text;
    else out[side].push({ text, differs });
  };
  let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && x[i] === y[j]) {
      put('before', a[i++]!, false);
      put('after', b[j++]!, false);
    } else if (j >= b.length || (i < a.length && kept[i + 1]![j]! >= kept[i]![j + 1]!)) put('before', a[i++]!, true);
    else put('after', b[j++]!, true);
  }
  return out;
}

/** "2", "2 and 5", "2, 3 and 5": pages as a person counts them. */
export function pageList(pages: number[], and = 'and'): string {
  const n = pages.map((p) => String(p + 1));
  return n.length < 2 ? (n[0] ?? '') : `${n.slice(0, -1).join(', ')} ${and} ${n[n.length - 1]}`;
}
