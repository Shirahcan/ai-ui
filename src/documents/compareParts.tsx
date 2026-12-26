import { useEffect, useMemo, useRef, useState } from 'react';
import { aiVar } from '../theme';
import { Note, Spinner, TextButton } from './parts';
import { pageList, wordsThatDiffer, type CompareApi, type CompareChange, type CompareSide, type Comparison, type Piece } from './compare';
import type { PdfLibrary } from './pdf';
import { PdfPages, type WhyNot } from './PdfPages';

/** Every word the screen says, so a product can say it its own way or in another language. */
export const COMPARE_LABELS = {
  before: 'Earlier version',
  after: 'Later version',
  changed: 'Changed',
  added: 'Added',
  removed: 'Removed',
  moved: 'Moved',
  alsoMoved: 'and moved',
  comparing: 'Comparing the two versions',
  comparingNote: 'Scanned pages take longer. You can leave this page and come back.',
  step: (done: number, of: number) => `Step ${done} of ${of}`,
  same: 'Nothing changed',
  sameNote: 'Every page of both versions was read, and the words are the same.',
  noneRead: 'No changes found in the pages that could be read',
  onlyNumbers: 'Only clause numbers changed',
  count: (n: number) => (n === 1 ? '1 change' : `${n} changes`),
  leftOut: (shown: number, all: number) => `The first ${shown} of ${all} are shown.`,
  unread: (side: string, pages: string, one: boolean) => `${side}: page${one ? '' : 's'} ${pages} could not be read. Check ${one ? 'it' : 'them'} yourself.`,
  pictures: (side: string, pages: string, one: boolean) => `${side}: page${one ? '' : 's'} ${pages} ${one ? 'has' : 'have'} a picture on ${one ? 'it' : 'them'}. Only words are compared, not pictures.`,
  renumbered: (from: string, to: string, more: number) => `Clause numbers shifted, for example ${from} is now ${to}${more > 0 ? `, and ${more} more` : ''}.`,
  explained: 'The changes were found by comparing the words. The explanations are written by AI, so check them against the text.',
  scan: 'Read off a scan. A small difference may be a reading mistake.',
  page: (n: number) => `page ${n}`,
  pageTo: (from: number, to: number) => (from === to ? `page ${from}` : `page ${from}, now page ${to}`),
  pages: 'Side by side',
  /** The same view where there is only room for one version at a time. */
  onePage: 'On the page',
  list: 'List',
  show: 'Show on the page',
  previous: 'Previous change',
  next: 'Next change',
  at: (n: number, of: number) => `${n} of ${of}`,
  failed: 'The two versions could not be compared.',
  lost: 'This comparison could not be opened.',
  retry: 'Try again',
  noPages: 'The pages could not be shown here. The list has every change.',
  opening: 'Opening the document',
};
export type CompareLabels = typeof COMPARE_LABELS;

const LOOK = {
  before: { mark: 'bg-red-500/20 outline-red-600', word: 'bg-red-100 text-red-900 line-through decoration-red-400' },
  after: { mark: 'bg-emerald-500/20 outline-emerald-700', word: 'bg-emerald-100 text-emerald-900 underline decoration-emerald-500 underline-offset-2' },
};
const KIND = { changed: 'bg-amber-100 text-amber-900', added: 'bg-emerald-100 text-emerald-900', removed: 'bg-red-100 text-red-900', moved: 'bg-sky-100 text-sky-900' };

/** What it is, where, what it means, and both wordings. */
export function ChangeText({ change, labels, short = false }: { change: CompareChange; labels: CompareLabels; short?: boolean }) {
  const pieces = useMemo(() => wordsThatDiffer(change.before, change.after), [change]);
  const { page_before: from, page_after: to } = change;
  const where = from !== null && to !== null ? labels.pageTo(from + 1, to + 1) : from !== null || to !== null ? labels.page((from ?? to ?? 0) + 1) : '';
  return (
    <div className="min-w-0 text-sm text-slate-800">
      <p className="m-0 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${KIND[change.kind]}`}>{labels[change.kind]}{change.moved && change.kind !== 'moved' ? ` ${labels.alsoMoved}` : ''}</span>
        <span className="text-xs text-slate-500">{where}</span>
      </p>
      {change.says && <p className="m-0 mt-2 font-medium text-slate-900">{change.says}</p>}
      {change.kind === 'moved'
        ? <Wording text={change.after || change.before} />
        : change.kind === 'changed'
          ? (
            <dl className={`m-0 mt-2 grid gap-2 ${short ? 'sm:grid-cols-2' : ''}`}>
              {(['before', 'after'] as const).map((side) => (
                <div key={side}>
                  <dt className="text-xs font-medium text-slate-500">{labels[side]}</dt>
                  <dd className="m-0 mt-0.5 whitespace-pre-line break-words leading-relaxed"><Pieces of={pieces[side]} side={side} /></dd>
                </div>
              ))}
            </dl>
          )
          : <Wording text={change.kind === 'added' ? change.after : change.before} />}
      {change.scan && <p className="m-0 mt-2 text-xs text-slate-500">{labels.scan}</p>}
    </div>
  );
}

/** "6." reads as the end of a sentence inside one. */
const bare = (number: string) => number.replace(/[.\s]+$/, '');

const Wording =({ text }: { text: string }) => <p className="m-0 mt-2 whitespace-pre-line break-words leading-relaxed">{text}</p>;

function Pieces({ of, side }: { of: Piece[]; side: CompareSide }) {
  const Tag = side === 'before' ? 'del' : 'ins';
  return <>{of.map((p, i) => (p.differs ? <span key={i}><Tag className={`rounded px-0.5 ${LOOK[side].word}`}>{p.text.trimEnd()}</Tag>{p.text.slice(p.text.trimEnd().length)}</span> :<span key={i}>{p.text}</span>))}</>;
}

/** What the reader must know before trusting the list. */
export function Cautions({ of, labels }: { of: Comparison; labels: CompareLabels }) {
  const said = (what: 'unread' | 'pictures') => (['before', 'after'] as const).filter((s) => of[what][s].length > 0)
    .map((s) => <p key={what + s} className="m-0">{labels[what](labels[s], pageList(of[what][s]), of[what][s].length === 1)}</p>);
  const [unread, pictures, first] = [said('unread'), said('pictures'), of.renumbered[0]];
  return (
    <>
      {unread.length > 0 && <Note tone="warn" role="note">{unread}</Note>}
      {(pictures.length > 0 || first) && (
        <Note role="note">
          {first && <p className="m-0">{labels.renumbered(bare(first.words_before), bare(first.words_after),of.renumbered.length - 1)}</p>}
          {pictures}
        </Note>
      )}
    </>
  );
}

interface PaneProps {
  side: CompareSide;
  name: string;
  api: CompareApi;
  library: () => Promise<PdfLibrary>;
  found: Comparison;
  at: CompareChange | null;
  onPick: (change: CompareChange) => void;
  zoom: number;
  labels: CompareLabels;
  onError?: (error: unknown) => void;
}

/** One version's pages, its changes marked, brought to the change being read. */
export function ComparePane({ side, name, api, library, found, at, onPick, zoom, labels, onError }: PaneProps) {
  const box = useRef<HTMLDivElement>(null);
  const [file, setFile] = useState<Blob | null>(null);
  const [cannot, setCannot] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const [round, setRound] = useState(0);
  const say = useRef(onError);
  useEffect(() => {
    say.current = onError;
  });

  useEffect(() => {
    let gone = false;
    api.file(side).then((f) => !gone && setFile(f), (e: unknown) => {
      if (gone) return;
      setCannot(true);
      say.current?.(e);
    });
    return () => {
      gone = true;
    };
  }, [api, side, round]);

  const sizes = found.pages[side];
  const places = at?.[`rects_${side}`] ?? [];
  const page = places[0]?.page ?? at?.[`page_${side}`] ?? at?.near ?? null;
  const down = page !== null && places[0] ? places[0].rect[1] / (sizes[page]?.height ?? 792) : 0;
  useEffect(() => {
    const el = box.current;
    const sheet = page === null ? null : el?.querySelector<HTMLElement>(`[data-page="${page + 1}"]`);
    if (!drawn || !el || !sheet || typeof el.scrollTo !== 'function') return;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // Measured, not offsetTop: that counts from whichever ancestor happens to be positioned.
    const top = sheet.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop;
    el.scrollTo({ top: Math.max(0, top + down * sheet.offsetHeight - el.clientHeight / 3), behavior: still ? 'auto' : 'smooth' });
  }, [drawn, page, down, at, zoom]);

  const marks = useMemo(() => {
    const byPage = new Map<number, { change: CompareChange; rect: number[] }[]>();
    for (const change of found.changes) {
      for (const p of change[`rects_${side}`]) byPage.set(p.page, [...(byPage.get(p.page) ?? []), { change, rect: p.rect }]);
    }
    return byPage;
  }, [found, side]);

  const over = (n: number) => {
    const size = sizes[n];
    return size && marks.get(n)?.map(({ change, rect: [l = 0, t = 0, r = 0, b = 0] }, i) => (
      // The list and the buttons above reach every change from the keyboard; hundreds of marks in the tab order would not help.
      <button
        key={i}
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onClick={() => onPick(change)}
        className={`absolute cursor-pointer rounded-sm border-0 p-0 ${LOOK[side].mark} ${at?.id === change.id ? 'outline outline-2 outline-offset-1' : 'hover:outline hover:outline-1'}`}
        style={{ left: `${(l / size.width) * 100}%`, top: `${(t / size.height) * 100}%`, width: `${((r - l) / size.width) * 100}%`, height: `${((b - t) / size.height) * 100}%` }}
      />
    ));
  };

  const title = `${labels[side]}: ${name}`;
  const refuse = (_why: WhyNot, error?: unknown) => {
    setCannot(true);
    if (error) onError?.(error);
  };
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-2" aria-label={title}>
      <p className="m-0 truncate text-xs text-slate-600" title={name}><b className="font-semibold text-slate-900">{labels[side]}</b> {name}</p>
      <div ref={box} tabIndex={0} role="region" aria-label={title} className="min-h-0 flex-1 overflow-auto rounded-2xl border border-slate-100 bg-slate-100 p-2 outline-none focus-visible:ring-2">
        {cannot
          ? <Note><p className="m-0 mb-2">{labels.noPages}</p><TextButton onClick={() => { setCannot(false); setFile(null); setRound((n) => n + 1); }}>{labels.retry}</TextButton></Note>
          : file
            ? <PdfPages bytes={file} name={title} library={library} zoom={zoom} sizes={sizes} over={over} onPages={() => setDrawn(true)} onCannot={refuse} />
            : <div role="status" aria-label={labels.opening} className="flex min-h-[240px] items-center justify-center text-slate-500"><Spinner /></div>}
      </div>
    </section>
  );
}

export function Switch<T extends string>({ value, options, label, onChange }: { value: T; options: [T, string][]; label: string; onChange: (to: T) => void }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-full border border-slate-200 bg-white p-0.5">
      {options.map(([key, text]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => onChange(key)}
          className="min-h-8 whitespace-nowrap rounded-full px-3 text-xs font-semibold outline-none focus-visible:ring-2"
          style={value === key ? { background: aiVar('--ai-accent'), color: aiVar('--ai-accent-fg') } : { color: aiVar('--ai-fg') }}
        >
          {text}
        </button>
      ))}
    </div>
  );
}
