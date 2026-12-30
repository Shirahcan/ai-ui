import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { aiVar } from '../../theme';
import { Note, Pill, Spinner, TextButton } from '../parts';
import type { MadePdf, PageToolsApi } from './api';
import { moved, nudged, pagesOf, removed, splitAt, takenOut, turned } from './arrange';
import { mostOf, type PageToolsMost } from './files';
import { MadeFiles } from './MadeFiles';
import { ORDER_PAGES_LABELS, OrderNote, useOrderPages, type OrderPagesLabels } from './OrderPages';
import type { PageOrderApi } from './pageOrder';
import { PageTile } from './PageTile';
import { PDF_PLACES_LABELS, type PdfPlaces, type PdfPlacesLabels } from './places';
import { SORT_SCAN_LABELS, SortScan, type SortScanLabels } from './SortScan';
import type { ScanSortApi } from './scanSort';
import { usePageDrag } from './usePageDrag';
import { usePageTools } from './usePageTools';

export interface PageToolsProps {
  api: PageToolsApi;
  /** Sizes to offer, e.g. what a government portal takes. "As it is" is always the first. */
  sizes?: { label: string; bytes: number }[];
  /** What a product can do with a finished PDF besides saving it. */
  actionsFor?: (made: MadePdf) => ReactNode;
  /** Every failure, for the product's own log or assistant. The screen has already said it. */
  onError?: (error: unknown) => void;
  /** Offers to find the documents in one scan of several papers (1.208; pairs with ai-client's `ScanSortingRoutes`). */
  sort?: ScanSortApi;
  sortLabels?: SortScanLabels;
  /** Offers to put loose pages in reading order (1.217; pairs with ai-client's `PageOrderingRoutes`). */
  order?: PageOrderApi;
  orderLabels?: OrderPagesLabels;
  /** Files already on the table when it opens: a scan the product holds (1.208). Read once; give another `key` for others. */
  start?: File[];
  /** What the document made of `start` is called, when the product already knows (1.213). Else its first file's name. */
  startName?: string;
  /** Where a finished PDF can go in the product. A document sorted to one of them by name starts there (1.212). */
  places?: PdfPlaces;
  placesLabels?: PdfPlacesLabels;
  /** Fewer or smaller files than ai-service takes, when the product says so (1.231). Its own server has to refuse more too. */
  most?: PageToolsMost;
}

const TAKES = '.pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,application/pdf,image/*';
const nothing = () => {};

/**
 * Bring PDFs and photos, see every page, and put them in order: join, split, turn, leave out, make smaller. A photo of a
 * paper is cut to the paper and straightened on the way in, and can always be used as it is. Nothing a person brought is
 * changed: new PDFs are made. (1.202, Portify plan shared-document-tools-2-2026-12-26; pairs with ai-client's
 * `PageToolRoutes`.) Needs `providePdfLibrary`.
 */
export function PageTools({ api, sizes = [], actionsFor, onError = nothing, sort, sortLabels = SORT_SCAN_LABELS.en, order, orderLabels = ORDER_PAGES_LABELS.en, start: begin, startName, places, placesLabels = PDF_PLACES_LABELS.en, most }: PageToolsProps) {
  const t = usePageTools(api, onError, most);
  const takes = mostOf(most);
  const ordering = useOrderPages(order, t, orderLabels, onError);
  const [given] = useState(() => new Set<string>());
  const begun = useRef(false);
  const { bring } = t;
  useEffect(() => {
    if (begun.current || !begin?.length) return;
    begun.current = true;
    void bring(begin, startName);
  }, [begin, bring, startName]);
  const { docs, chosen } = t;
  const input = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState(false);
  const [large, setLarge] = useState(false);
  const [size, setSize] = useState<number | null>(null);
  const [said, setSaid] = useState('');
  const [focused, setFocused] = useState<string | null>(null);
  const [last, setLast] = useState<string | null>(null);
  const all = pagesOf(docs);
  const first = all.find((p) => chosen.has(p.key));
  const splits = first && docs.some((d) => d.pages.indexOf(first) > 0);
  const count = (n: number) => (n === 1 ? '1 page' : `${n} pages`);

  const { drag, start, wasDrag } = usePageDrag((key, at) => {
    const keys = chosen.has(key) ? chosen : new Set([key]);
    const doc = docs.find((d) => d.pages.some((p) => p.key === at.tile));
    if (!doc) return;
    const i = doc.pages.findIndex((p) => p.key === at.tile);
    t.change((d) => moved(d, keys, { doc: doc.key, before: at.side === 'before' ? at.tile : doc.pages[i + 1]?.key ?? null }));
    setSaid(`${count(keys.size)} moved.`);
  });

  const choose = (key: string, range: boolean) => {
    if (wasDrag()) return;
    const next = new Set(chosen);
    if (range && last) {
      const [a, b] = [all.findIndex((p) => p.key === last), all.findIndex((p) => p.key === key)].sort((x, y) => x - y);
      all.slice(Math.max(0, a!), b! + 1).forEach((p) => next.add(p.key));
    } else if (!next.delete(key)) next.add(key);
    setLast(key);
    setFocused(key);
    t.setChosen(next);
  };

  const focus = (key: string | undefined) => {
    if (!key) return;
    setFocused(key);
    // After the page has moved, not before.
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-tile="${key}"] [role="checkbox"]`)?.focus());
  };

  const turn = (keys: ReadonlySet<string>) => {
    t.change((d) => turned(d, keys));
    setSaid(`${count(keys.size)} turned.`);
  };
  const leaveOut = (keys: ReadonlySet<string>) => {
    const i = all.findIndex((p) => keys.has(p.key));
    const next = all.slice(i).find((p) => !keys.has(p.key)) ?? all.slice(0, i).reverse().find((p) => !keys.has(p.key));
    t.change((d) => removed(d, keys), new Set());
    setSaid(`${count(keys.size)} left out. Undo brings ${keys.size === 1 ? 'it' : 'them'} back.`);
    focus(next?.key);
  };
  const nudge = (keys: ReadonlySet<string>, by: -1 | 1) => {
    t.change((d) => nudged(d, keys, by));
    setSaid(`${count(keys.size)} moved ${by === -1 ? 'earlier' : 'later'}.`);
  };

  /** Arrows go from page to page; with Alt they take the page along. */
  const keys = (key: string) => (e: KeyboardEvent) => {
    const these = chosen.has(key) ? chosen : new Set([key]);
    const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key] as -1 | 1 | undefined;
    if (by && e.altKey) nudge(these, by);
    else if (by) focus(all[all.findIndex((p) => p.key === key) + by]?.key);
    else if (e.key === 'Delete' || e.key === 'Backspace') leaveOut(these);
    else if (e.key.toLowerCase() === 'r' && !e.ctrlKey && !e.metaKey) turn(these);
    else if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey)) t.undo();
    else return;
    e.preventDefault();
    if (by && e.altKey) focus(key);
  };

  if (t.made) return <MadeFiles made={t.made} api={api} actionsFor={actionsFor} places={places} placesLabels={placesLabels} given={given} onBack={t.backToPages} onError={onError} />;

  const add = <Pill filled={all.length === 0} busy={t.opening} onClick={() => input.current?.click()}><span className="whitespace-nowrap">{all.length === 0 ? 'Choose files' : 'Add files'}</span></Pill>;
  return (
    <div
      ref={root}
      onDragOver={(e) => {
        if (![...e.dataTransfer.types].includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void t.bring(e.dataTransfer.files);
      }}
      className="space-y-4 rounded-[2rem]"
      style={{ color: aiVar('--ai-fg'), outline: over ? `3px dashed ${aiVar('--ai-accent')}` : undefined, outlineOffset: 6 }}
    >
      <input ref={input} type="file" multiple accept={TAKES} aria-label="Files to bring" tabIndex={-1} className="sr-only" onChange={(e) => {
        void t.bring(Array.from(e.target.files ?? []));
        e.target.value = '';
      }} />
      <p role="status" aria-live="polite" className="sr-only">{said}</p>
      {t.problems.length > 0 && (
        <Note tone="bad" role="alert">{t.problems.map((p) => <p key={p} className="m-0">{p}</p>)}<TextButton onClick={t.closeProblems}>Close</TextButton></Note>
      )}

      {all.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-[2rem] border-2 border-dashed border-slate-300 bg-white/70 px-6 py-12 text-center">
          <p className="m-0 text-base font-semibold text-slate-900">Bring your PDFs and photos</p>
          <p className="m-0 max-w-md text-sm text-slate-600">Drop them here, or choose them. You will see every page, and can put them in order, turn them, leave some out, or split them into several PDFs.</p>
          {add}
          <p className="m-0 text-xs text-slate-500">PDF, JPEG, PNG, WebP or iPhone photos. Up to {takes.files} {takes.files === 1 ? 'file' : 'files'}, {takes.mb} MB each.</p>
        </div>
      ) : (
        <>
          {/* Stays in reach however long the document is. One row on a phone, which slides, so it never covers the pages. */}
          <div className="sticky top-0 z-10 flex items-center gap-2 overflow-x-auto rounded-[1.5rem] sm:flex-wrap border border-slate-200 bg-white/95 p-2 shadow-sm backdrop-blur" role="toolbar" aria-label="Pages">
            {first ? (
              <>
                <span className="whitespace-nowrap px-2 text-sm font-semibold">{count(chosen.size)} chosen</span>
                <Tool onClick={() => turn(chosen)}>Turn</Tool>
                <Tool onClick={() => nudge(chosen, -1)}>Earlier</Tool>
                <Tool onClick={() => nudge(chosen, 1)}>Later</Tool>
                {splits && <Tool onClick={() => t.change((d) => splitAt(d, first.key), new Set())}>Split before this page</Tool>}
                {chosen.size < all.length && <Tool onClick={() => t.change((d) => takenOut(d, chosen), new Set())}>Move to a new document</Tool>}
                <Tool danger onClick={() => leaveOut(chosen)}>Leave out</Tool>
                <Tool onClick={() => t.setChosen(new Set())}>Clear</Tool>
              </>
            ) : (
              <>
                {add}
                {ordering.offered && <Tool disabled={ordering.working || t.tidying || t.opening} onClick={() => void ordering.order()}>{orderLabels.start}</Tool>}
                <Tool onClick={() => t.setChosen(new Set(all.map((p) => p.key)))}>Choose all</Tool>
                <span className="hidden px-2 text-sm text-slate-600 md:inline">Choose pages to turn, move or leave them out.</span>
              </>
            )}
            <span className="ml-auto flex gap-2">
              {t.canUndo && <Tool onClick={t.undo}>Undo</Tool>}
              <Tool pressed={large} onClick={() => setLarge(!large)}>Larger pages</Tool>
            </span>
          </div>

          <OrderNote o={ordering} docs={docs} labels={orderLabels} />
          {sort && <SortScan api={sort} t={t} labels={sortLabels} onError={onError} />}

          {docs.map((doc, n) => (
            <section key={doc.key} aria-label={doc.name || `Document ${n + 1}`} className="space-y-3 rounded-[2rem] border border-slate-200 bg-white/70 p-4 sm:p-5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <label className="flex min-w-0 flex-1 basis-full flex-wrap items-center gap-2 text-sm text-slate-600 sm:basis-56 sm:flex-nowrap">
                  <span className="shrink-0">{docs.length > 1 ? `Name of document ${n + 1}` : 'Name'}</span>
                  <input value={doc.name} maxLength={120} onChange={(e) => t.rename(doc.key, e.target.value)} className="min-h-9 w-full min-w-0 max-w-md rounded-full border bg-white px-4 text-sm font-semibold text-slate-900 outline-none focus-visible:ring-2" style={{ borderColor: aiVar('--ai-border') }} />
                </label>
                {doc.sorted && !doc.sorted.sure && <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">{sortLabels.unsure}</span>}
                <span className="text-sm text-slate-500">{count(doc.pages.length)}</span>
              </div>
              <ul className="m-0 grid list-none gap-x-4 gap-y-4 p-0" style={{ gridTemplateColumns: `repeat(auto-fill, minmax(min(${large ? 320 : 140}px, 100%), 1fr))` }}>
                {doc.pages.map((item, i) => (
                  <PageTile
                    key={item.key} item={item} file={t.byKey.get(item.file)!} place={`Page ${i + 1} of ${doc.pages.length}`}
                    chosen={chosen.has(item.key)}
                    dragged={drag !== null && (drag.key === item.key || (chosen.has(drag.key) && chosen.has(item.key)))}
                    mark={drag?.at?.tile === item.key ? drag.at.side : null}
                    reachable={focused && all.some((p) => p.key === focused) ? focused === item.key : item === all[0]}
                    onChoose={(range) => choose(item.key, range)} onKeyDown={keys(item.key)} onPointerDown={start(item.key)}
                    onUseClean={(clean) => t.useClean(item.file, clean)}
                  />
                ))}
              </ul>
            </section>
          ))}

          <div className="flex flex-wrap items-center justify-end gap-3">
            {t.tidying && <span role="status" className="mr-auto flex items-center gap-2 text-sm text-slate-600"><Spinner />Your photos are being cleaned up. This takes a few seconds.</span>}
            {sizes.length > 0 && (
              <label className="flex items-center gap-2 text-sm text-slate-600">
                Size
                <select value={size ?? ''} onChange={(e) => setSize(e.target.value === '' ? null : Number(e.target.value))} className="min-h-9 max-w-full rounded-full border bg-white py-1 pl-4 pr-8 text-sm outline-none focus-visible:ring-2" style={{ borderColor: aiVar('--ai-border'), color: aiVar('--ai-fg') }}>
                  <option value="">As it is</option>
                  {sizes.map((s) => <option key={s.bytes} value={s.bytes}>{s.label}</option>)}
                </select>
              </label>
            )}
            <Pill filled busy={t.making} disabled={t.tidying || t.opening} onClick={() => void t.make(size)}>
              {t.making ? 'Making' : 'Make'} {docs.length === 1 ? 'the PDF' : `${docs.length} PDFs`}
            </Pill>
          </div>
        </>
      )}
    </div>
  );
}

function Tool({ children, onClick, danger = false, pressed, disabled = false }: { children: ReactNode; onClick: () => void; danger?: boolean; pressed?: boolean; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-pressed={pressed} className={`min-h-9 disabled:opacity-50 whitespace-nowrap rounded-full border border-slate-200 px-3 text-sm font-medium outline-none hover:bg-slate-50 focus-visible:ring-2 ${danger ? 'text-red-600' : 'text-slate-700'} ${pressed ? 'bg-slate-200' : 'bg-white'}`}>{children}</button>
  );
}
