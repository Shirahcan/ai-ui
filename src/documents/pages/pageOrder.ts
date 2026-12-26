import type { PageToolsHttp } from './api';
import type { Doc, PageItem, Turn } from './arrange';
import { followed, type SteppedRun } from './follow';

/** The pages in reading order. `page` is the place in the pages that were sent, from 1; `turn` is on top of what was sent. */
export interface PageOrder {
  sure: 'high' | 'medium' | 'low';
  pages: { page: number; turn: Turn; blank: boolean; seen: boolean }[];
}

export interface PageOrderApi {
  /** Rejects with words for the person. `onProgress` is called with the share done, 0 to 1. */
  order(files: File[], pages: { file: number; page: number; rotate: Turn }[], onProgress: (done: number) => void, signal: AbortSignal): Promise<PageOrder>;
}

interface Run extends SteppedRun {
  sure: PageOrder['sure'] | null;
  pages: PageOrder['pages'] | null;
}

/** The calls ai-client's `PageOrderingRoutes::mount()` answers. */
export function pageOrderApi(http: Pick<PageToolsHttp, 'post' | 'get'>, path = 'ai/order-pages'): PageOrderApi {
  return {
    async order(files, pages, onProgress, signal) {
      const form = new FormData();
      files.forEach((f) => form.append('files[]', f, f.name));
      form.append('pages', JSON.stringify(pages));
      const run = await followed(http, path, (await http.post(path, form)) as Run, 'This is taking much longer than it should. Your pages are as you left them; try again, or move them yourself.', onProgress, signal);
      if (run.status !== 'ready' || !run.pages) throw new Error(run.error || 'The pages could not be put in order. They are as you left them.');
      return { sure: run.sure ?? 'low', pages: run.pages };
    },
  };
}

/**
 * The pages in the order answered, each inside the document the person has it in: this never joins or cuts one. What they
 * did meanwhile stands: a page left out stays out, one they turned stays as they turned it, and one they added stays
 * behind the page it stands after. The same `docs` back when nothing changes.
 */
export function orderedInto(docs: Doc[], sent: PageItem[], answer: PageOrder): Doc[] {
  const found = new Map(answer.pages.flatMap(({ page, turn, blank }, rank) => {
    const was = sent[page - 1];
    return was ? [[was.key, { rank, turn, blank, rotate: was.rotate }] as const] : [];
  }));
  let changed = false;
  const next = docs.map((doc) => {
    let rank = -1;
    const pages = doc.pages.map((item) => {
      const told = found.get(item.key);
      if (!told) return { item, rank };
      rank = told.rank;
      const rotate = item.rotate === told.rotate ? (((item.rotate + told.turn) % 360) as Turn) : item.rotate;
      return { item: rotate === item.rotate && told.blank === !!item.blank ? item : { ...item, rotate, blank: told.blank }, rank };
    }).sort((a, b) => a.rank - b.rank).map((p) => p.item);
    if (pages.every((p, i) => p.key === doc.pages[i]!.key && p.rotate === doc.pages[i]!.rotate)) return doc;
    changed = true;
    return { ...doc, pages };
  });
  return changed ? next : docs;
}
