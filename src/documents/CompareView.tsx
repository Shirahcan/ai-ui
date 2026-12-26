import { useContext, useEffect, useRef, useState } from 'react';
import { aiVar } from '../theme';
import type { CompareApi, CompareChange, CompareSide, CompareState, Comparison } from './compare';
import { useCompareLabels, type CompareLabels } from './compareLabels';
import { Cautions, ChangeText, ComparePane, Switch } from './compareParts';
import { Note, Pill, Spinner, TextButton } from './parts';
import { pdfLibrary } from './pdf';
import { useComparison } from './useComparison';
import { DocumentLocaleContext, useDocumentWords, type DocumentLocale } from './words';

export interface CompareViewProps {
  /** ⚠ Keep its identity between renders: a new one is another comparison. */
  api: CompareApi;
  onError?: (error: unknown) => void;
  locale?: DocumentLocale;
  labels?: Partial<CompareLabels>;
}

/** Below this there is no room for two pages beside each other. */
const WIDE = 860;
const ZOOMS = [1, 1.25, 1.5, 2, 3];

/**
 * What changed between two versions of a document (1.203): the two side by side with every change marked, next and
 * previous, and the same changes as a list, which is what a phone opens with. Follows the comparison until it is ready.
 *
 * ⚠ "Nothing changed" is only said when the service says `same`: with pages nobody could read, it says which.
 */
export function CompareView({ locale, ...props }: CompareViewProps) {
  const around = useContext(DocumentLocaleContext);
  return <DocumentLocaleContext.Provider value={locale ?? around}><Followed {...props} /></DocumentLocaleContext.Provider>;
}

function Followed({ api, onError, labels }: Omit<CompareViewProps, 'locale'>) {
  const says = useCompareLabels(labels);
  const { state, lost, again } = useComparison(api);
  const say = useRef(onError);
  useEffect(() => {
    say.current = onError;
  });
  useEffect(() => {
    if (lost) say.current?.(lost);
  }, [lost]);

  if (lost) {
    const why = (lost as { message?: string }).message;
    return <Note tone="bad" role="alert"><p className="m-0">{says.lost}{why ? ` ${why}` : ''}</p><TextButton onClick={again}>{says.retry}</TextButton></Note>;
  }
  if (state?.status === 'failed') return <Note tone="bad" role="alert">{state.error || says.failed}</Note>;
  if (!state?.comparison) return <Working state={state} says={says} />;
  return <Found api={api} state={state} found={state.comparison} says={says} onError={onError} />;
}

function Working({ state, says }: { state: CompareState | null; says: CompareLabels }) {
  return (
    <div role="status" aria-busy="true" className="flex min-h-[240px] flex-col items-center justify-center gap-2 text-center text-sm text-slate-600">
      <Spinner />
      <p className="m-0 font-medium text-slate-900">{says.comparing}</p>
      {state && state.steps > 0 && <p className="m-0">{says.step(Math.min(state.step + 1, state.steps), state.steps)}</p>}
      <p className="m-0 max-w-sm">{says.comparingNote}</p>
    </div>
  );
}

function headline(found: Comparison, says: CompareLabels): string {
  const all = found.changes.length + found.left_out;
  if (all > 0) return says.count(all);
  if (found.same) return says.same;
  return found.unread.before.length + found.unread.after.length > 0 ? says.noneRead : says.onlyNumbers;
}

function Found({ api, state, found, says, onError }: { api: CompareApi; state: CompareState; found: Comparison; says: CompareLabels; onError?: (error: unknown) => void }) {
  const { words } = useDocumentWords();
  const root = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [chosen, setChosen] = useState<'pages' | 'list' | null>(null);
  const [side, setSide] = useState<CompareSide>('after');
  const [index, setIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const library = pdfLibrary();
  const { changes } = found;

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  const wide = width >= WIDE;
  const view = library === null ? 'list' : chosen ?? (wide ? 'pages' : 'list');
  const at = changes[index] ?? null;
  const pick = (change: CompareChange) => {
    setIndex(changes.indexOf(change));
    // On one page at a time, turn to the version that has it.
    if (change[`rects_${side}`].length === 0) setSide(change.rects_after.length > 0 ? 'after' : 'before');
    setChosen('pages');
  };
  const step = (by: number) => {
    const to = changes[index + by];
    if (to) pick(to);
  };
  const zoomBy = (by: number) => setZoom((z) => ZOOMS[ZOOMS.indexOf(z) + by] ?? z);

  return (
    <div ref={root} className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-3">
        <div>
          <h3 className="m-0 text-lg font-semibold text-slate-900">{headline(found, says)}</h3>
          {found.same && <p className="m-0 mt-1 text-sm text-slate-600">{says.sameNote}</p>}
          {found.summary && <p className="m-0 mt-1 max-w-3xl text-sm leading-relaxed text-slate-700">{found.summary}</p>}
          {found.left_out > 0 && <p className="m-0 mt-1 text-sm text-slate-600">{says.leftOut(changes.length, changes.length + found.left_out)}</p>}
        </div>
        <Cautions of={found} labels={says} />
      </div>

      {library !== null && (
        <div className="flex flex-wrap items-center gap-2">
          <Switch label={`${says.pages}, ${says.list}`} value={view} options={[['pages', wide ? says.pages : says.onePage], ['list', says.list]]} onChange={setChosen} />
          {view === 'pages' && !wide && <Switch label={`${says.before}, ${says.after}`} value={side} options={[['before', says.before], ['after', says.after]]} onChange={setSide} />}
          {view === 'pages' && (
            <div role="group" aria-label={words.zoom} className="ml-auto inline-flex items-center rounded-full border border-slate-200 bg-white text-slate-700">
              <button type="button" aria-label={words.zoomOut} disabled={zoom === ZOOMS[0]} onClick={() => zoomBy(-1)} className="h-9 w-9 rounded-full outline-none hover:bg-slate-100 focus-visible:ring-2 disabled:opacity-40">−</button>
              <span className="min-w-[3rem] text-center text-xs font-medium">{Math.round(zoom * 100)}%</span>
              <button type="button" aria-label={words.zoomIn} disabled={zoom === ZOOMS[ZOOMS.length - 1]} onClick={() => zoomBy(1)} className="h-9 w-9 rounded-full outline-none hover:bg-slate-100 focus-visible:ring-2 disabled:opacity-40">+</button>
            </div>
          )}
        </div>
      )}

      {view === 'pages' && library !== null ? (
        <>
          {at && (
            <div className="flex flex-col gap-3 rounded-2xl border bg-white p-4" style={{ borderColor: aiVar('--ai-border') }}>
              <div className="flex items-center gap-2">
                <Pill aria-label={says.previous} title={says.previous} disabled={index === 0} onClick={() => step(-1)}>←</Pill>
                <span className="whitespace-nowrap text-sm font-medium text-slate-700">{says.at(index + 1, changes.length)}</span>
                <Pill aria-label={says.next} title={says.next} disabled={index === changes.length - 1} onClick={() => step(1)}>→</Pill>
              </div>
              <div role="status" className="max-h-44 overflow-y-auto"><ChangeText change={at} labels={says} short /></div>
            </div>
          )}
          <div className="flex min-h-[360px] gap-3" style={{ height: 'min(72vh, 960px)' }}>
            {(wide ? (['before', 'after'] as const) : [side]).map((s) => (
              <ComparePane key={s} side={s} name={state.names[s]} api={api} library={library} found={found} at={at} onPick={pick} zoom={zoom} labels={says} onError={onError} />
            ))}
          </div>
        </>
      ) : changes.length > 0 && (
        <ol className="m-0 flex list-none flex-col gap-3 p-0">
          {changes.map((change) => (
            <li key={change.id} className="rounded-2xl border bg-white p-4" style={{ borderColor: aiVar('--ai-border') }}>
              <ChangeText change={change} labels={says} short={wide} />
              {library !== null && <div className="mt-2"><TextButton onClick={() => pick(change)}>{says.show}</TextButton></div>}
            </li>
          ))}
        </ol>
      )}
      {changes.some((c) => c.says) && <p className="m-0 text-xs text-slate-500">{says.explained}</p>}
    </div>
  );
}
