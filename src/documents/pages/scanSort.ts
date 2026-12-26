import type { PageToolsHttp } from './api';
import { freeName, newKey, pagesOf, type Doc, type PageItem, type Turn } from './arrange';

/** One document found in a scan. A proposal: the person sees every page of it before a PDF is made. */
export interface SortedDocument {
  /** "Passport", "Payslip, March 2026". Empty when nobody could tell. */
  what: string;
  whose: string | null;
  /** Which of the papers the product waits for, in the product's own words. */
  match: string | null;
  sure: 'high' | 'medium' | 'low';
  /** `page` from 1. `seen` false: nobody could look at it, so it stays with the page before it. */
  pages: { page: number; turn: Turn; blank: boolean; seen: boolean }[];
}

export interface ScanSortApi {
  /** Rejects with words for the person. `onProgress` is called with the share done, 0 to 1. */
  sort(scan: File, onProgress: (done: number) => void, signal: AbortSignal): Promise<SortedDocument[]>;
}

interface Run {
  id: string;
  status: 'queued' | 'working' | 'ready' | 'failed';
  step: number;
  steps: number;
  error: string | null;
  documents: SortedDocument[] | null;
}

/** 150 pages, looked at a few at a time. */
const LONGEST_MS = 15 * 60_000;
const POLL_MS = 2500;
/** A dropped connection is not a failed scan: only this many in a row are said. */
const TRIES = 4;

const statusOf = (why: unknown) => {
  const e = why as { status?: number; response?: { status?: number } } | null;
  return e?.status ?? e?.response?.status ?? 0;
};

/**
 * The calls ai-client's `ScanSortingRoutes::mount()` answers. A product with a route of its own to start one, which knows
 * the papers it waits for, names it as `start`; the scan is then still followed at `path`.
 */
export function scanSortApi(http: Pick<PageToolsHttp, 'post' | 'get'>, path = 'ai/sort-scan', start = path): ScanSortApi {
  return {
    async sort(scan, onProgress, signal) {
      const form = new FormData();
      form.append('file', scan, scan.name);
      let run = (await http.post(start, form)) as Run;
      const until = Date.now() + LONGEST_MS;
      let missed = 0;
      while (run.status === 'queued' || run.status === 'working') {
        if (Date.now() > until) throw new Error('Sorting this scan is taking much longer than it should. It is unchanged; try again, or split it yourself.');
        await new Promise((done) => setTimeout(done, POLL_MS * (missed + 1)));
        signal.throwIfAborted();
        try {
          run = (await http.get(`${path}/${encodeURIComponent(run.id)}`)) as Run;
          missed = 0;
        } catch (why) {
          const status = statusOf(why);
          if ((status >= 400 && status < 500 && status !== 429) || ++missed >= TRIES) throw why;
        }
        onProgress(run.steps > 0 ? run.step / run.steps : 0);
      }
      if (run.status !== 'ready' || !run.documents) throw new Error(run.error || 'This scan could not be sorted. It is unchanged; you can still split it yourself.');
      return run.documents;
    },
  };
}

const nameOf = (d: SortedDocument) => (d.match ?? [d.what, d.whose].filter(Boolean).join(', ')).slice(0, 120);

/**
 * The pages of one file put into the documents found in it. What the person did meanwhile stands: a page they left out stays
 * out, one they turned stays as they turned it, and no page is ever lost, even one the answer does not name.
 */
export function sortedInto(docs: Doc[], file: string, found: SortedDocument[]): Doc[] {
  const left = new Map(pagesOf(docs).filter((p) => p.file === file).map((p) => [p.page, p]));
  if (left.size === 0) return docs;
  const others = docs.map((d) => ({ ...d, pages: d.pages.filter((p) => p.file !== file) })).filter((d) => d.pages.length > 0);
  const made: Doc[] = [];
  const add = (name: string, pages: PageItem[], sure: boolean, match: string | null) => {
    if (pages.length > 0) made.push({ key: newKey(), name: freeName([...others, ...made], name), pages, sorted: { sure, match } });
  };
  for (const d of found) {
    const pages = d.pages.flatMap(({ page, turn, blank }) => {
      const item = left.get(page);
      left.delete(page);
      return item ? [{ ...item, rotate: item.rotate || turn, blank }] : [];
    });
    add(nameOf(d), pages, d.sure === 'high' && d.pages.every((p) => p.seen), d.match);
  }
  add('', [...left.values()], false, null);
  return [...made, ...others];
}

export const blankPages = (docs: Doc[]): ReadonlySet<string> => new Set(pagesOf(docs).filter((p) => p.blank).map((p) => p.key));
