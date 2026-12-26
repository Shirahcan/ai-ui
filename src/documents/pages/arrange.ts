/** What a person has arranged: documents to be made, each a list of pages from the files they brought. No drawing here. */

export type Turn = 0 | 90 | 180 | 270;

export interface PageItem {
  key: string;
  /** The key of the file it is from. */
  file: string;
  /** From 1. */
  page: number;
  rotate: Turn;
  /** Nothing on it, as far as somebody who looked could tell (1.208). */
  blank?: boolean;
}

export interface Doc {
  key: string;
  name: string;
  pages: PageItem[];
  /** Found in a scan rather than arranged by the person (1.208). `match`: which paper the product waits for it is. */
  sorted?: { sure: boolean; match: string | null };
}

let made = 0;
export const newKey = () => `k${++made}`;

export const pagesOf = (docs: Doc[]): PageItem[] => docs.flatMap((d) => d.pages);
const kept = (docs: Doc[]) => docs.filter((d) => d.pages.length > 0);

/** "Passport", then "Passport 2": two documents never have one name, or one download would hide the other. */
export function freeName(docs: Doc[], wanted: string): string {
  const base = wanted.trim() || 'Document';
  const taken = new Set(docs.map((d) => d.name.trim().toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  const stem = base.replace(/ \d+$/, '');
  let n = 2;
  while (taken.has(`${stem} ${n}`.toLowerCase())) n += 1;
  return `${stem} ${n}`;
}

/** The pages of one more file, at the end of the last document. */
export function added(docs: Doc[], file: string, count: number, name: string): Doc[] {
  const pages = Array.from({ length: count }, (_, i): PageItem => ({ key: newKey(), file, page: i + 1, rotate: 0 }));
  const last = docs[docs.length - 1];
  if (!last) return [{ key: newKey(), name: freeName([], name), pages }];
  return docs.map((d) => (d === last ? { ...d, pages: [...d.pages, ...pages] } : d));
}

export function turned(docs: Doc[], keys: ReadonlySet<string>, by: 90 | 270 = 90): Doc[] {
  return docs.map((d) => ({ ...d, pages: d.pages.map((p) => (keys.has(p.key) ? { ...p, rotate: ((p.rotate + by) % 360) as Turn } : p)) }));
}

export function removed(docs: Doc[], keys: ReadonlySet<string>): Doc[] {
  return kept(docs.map((d) => ({ ...d, pages: d.pages.filter((p) => !keys.has(p.key)) })));
}

/** These pages, in the order they stand in, put before that page (null: at the end of that document). */
export function moved(docs: Doc[], keys: ReadonlySet<string>, to: { doc: string; before: string | null }): Doc[] {
  const taken = pagesOf(docs).filter((p) => keys.has(p.key));
  if (taken.length === 0) return docs;
  // Dropped on one of themselves: the next page that stays is the place.
  const into = docs.find((d) => d.key === to.doc);
  if (!into) return docs;
  let at = to.before === null ? into.pages.length : into.pages.findIndex((p) => p.key === to.before);
  if (at < 0) return docs;
  while (at < into.pages.length && keys.has(into.pages[at]!.key)) at += 1;
  const before = into.pages[at]?.key ?? null;
  const next = docs.map((d) => {
    const stay = d.pages.filter((p) => !keys.has(p.key));
    if (d.key !== to.doc) return { ...d, pages: stay };
    const place = before === null ? stay.length : stay.findIndex((p) => p.key === before);
    return { ...d, pages: [...stay.slice(0, place), ...taken, ...stay.slice(place)] };
  });
  return kept(next);
}

/** One place earlier or later; past the edge of a document it goes into the next one. */
export function nudged(docs: Doc[], keys: ReadonlySet<string>, by: -1 | 1): Doc[] {
  const taken = pagesOf(docs).filter((p) => keys.has(p.key));
  const edge = by === -1 ? taken[0] : taken[taken.length - 1];
  const at = docs.findIndex((d) => d.pages.some((p) => p === edge));
  const doc = docs[at];
  if (!edge || !doc) return docs;
  const i = doc.pages.indexOf(edge);
  if (by === -1) {
    if (i > 0) return moved(docs, keys, { doc: doc.key, before: doc.pages[i - 1]!.key });
    const earlier = docs[at - 1];
    return earlier ? moved(docs, keys, { doc: earlier.key, before: null }) : docs;
  }
  if (i < doc.pages.length - 1) return moved(docs, keys, { doc: doc.key, before: doc.pages[i + 2]?.key ?? null });
  const later = docs[at + 1];
  return later ? moved(docs, keys, { doc: later.key, before: later.pages[0]!.key }) : docs;
}

/** A new document starts at this page. */
export function splitAt(docs: Doc[], key: string): Doc[] {
  return docs.flatMap((d) => {
    const i = d.pages.findIndex((p) => p.key === key);
    return i < 1 ? [d] : [{ ...d, pages: d.pages.slice(0, i) }, { key: newKey(), name: freeName(docs, d.name), pages: d.pages.slice(i) }];
  });
}

/** These pages, taken out into a document of their own at the end. */
export function takenOut(docs: Doc[], keys: ReadonlySet<string>): Doc[] {
  const pages = pagesOf(docs).filter((p) => keys.has(p.key));
  if (pages.length === 0) return docs;
  const from = docs.find((d) => d.pages.includes(pages[0]!));
  return [...removed(docs, keys), { key: newKey(), name: freeName(docs, from?.name ?? ''), pages }];
}

export function renamed(docs: Doc[], key: string, name: string): Doc[] {
  return docs.map((d) => (d.key === key ? { ...d, name } : d));
}

export interface PagesAsked {
  name: string;
  pages: { file: number; page: number; rotate: Turn }[];
}

/** What to send: only the files still used, in the order first used, and each page by its file's place in that list. */
export function asked(docs: Doc[]): { files: string[]; outputs: PagesAsked[] } {
  const files = [...new Set(pagesOf(docs).map((p) => p.file))];
  const names: Doc[] = [];
  return {
    files,
    outputs: docs.map((d) => {
      const name = freeName(names, d.name);
      names.push({ ...d, name });
      return { name, pages: d.pages.map((p) => ({ file: files.indexOf(p.file), page: p.page, rotate: p.rotate })) };
    }),
  };
}
