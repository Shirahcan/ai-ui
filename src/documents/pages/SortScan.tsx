import { useEffect, useRef, useState } from 'react';
import { Note, Pill, Spinner, TextButton } from '../parts';
import { pagesOf, removed } from './arrange';
import { inUse } from './files';
import { blankPages, sortedInto, type ScanSortApi } from './scanSort';
import type { PageToolsState } from './usePageTools';

export interface SortScanLabels {
  offer: string;
  start: string;
  working: string;
  /** Under a scan that has just been sent. */
  wait: string;
  stop: string;
  done: (documents: number) => string;
  one: string;
  unsure: string;
  leaveOutBlank: (pages: number) => string;
  close: string;
  failed: string;
}

export const SORT_SCAN_LABELS: { en: SortScanLabels; fr: SortScanLabels } = {
  en: {
    offer: 'Several papers in one scan? Have each one found and named. You check them before anything is made.',
    start: 'Sort into documents',
    working: 'Looking at the pages',
    wait: 'This takes from a few seconds to a few minutes. Keep this page open.',
    stop: 'Stop',
    done: (n) => `${n} documents found. Check where each one starts and what it is called.`,
    one: 'This looks like one document. If it is not, choose the page where the next one starts and split there.',
    unsure: 'Please check this one',
    leaveOutBlank: (n) => (n === 1 ? 'Leave out the blank page' : `Leave out ${n} blank pages`),
    close: 'Close',
    failed: 'This scan could not be sorted. It is unchanged; you can still split it yourself.',
  },
  fr: {
    offer: 'Plusieurs documents dans un seul fichier numérisé? Chacun peut être repéré et nommé. Vous les vérifiez avant que rien ne soit créé.',
    start: 'Trier par document',
    working: 'Examen des pages',
    wait: 'Cela prend de quelques secondes à quelques minutes. Gardez cette page ouverte.',
    stop: 'Arrêter',
    done: (n) => `${n} documents trouvés. Vérifiez où chacun commence et comment il s'appelle.`,
    one: "Il semble n'y avoir qu'un seul document. Sinon, choisissez la page où commence le suivant et séparez à cet endroit.",
    unsure: 'Vérifiez celui-ci',
    leaveOutBlank: (n) => (n === 1 ? 'Retirer la page vierge' : `Retirer ${n} pages vierges`),
    close: 'Fermer',
    failed: "Ce fichier n'a pas pu être trié. Il est inchangé; vous pouvez toujours le séparer vous-même.",
  },
};

interface SortScanProps {
  api: ScanSortApi;
  t: PageToolsState;
  labels: SortScanLabels;
  onError: (error: unknown) => void;
}

/** Offered over one PDF of several pages. What comes back fills in the arrangement, as one step to undo. */
export function SortScan({ api, t, labels, onError }: SortScanProps) {
  const [now, setNow] = useState<{ is: 'offer' | 'sorted' | 'closed' } | { is: 'working'; done: number } | { is: 'failed'; why: string }>({ is: 'offer' });
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);

  const pages = pagesOf(t.docs);
  const only = pages.length > 1 && t.docs.length === 1 && pages.every((p) => p.file === pages[0]!.file) ? t.byKey.get(pages[0]!.file) : undefined;
  const scan = only && inUse(only).pages > 1 ? only : undefined;

  const sort = async () => {
    if (!scan) return;
    const mine = new AbortController();
    stop.current = mine;
    setNow({ is: 'working', done: 0 });
    try {
      const found = await api.sort(inUse(scan).file, (done) => !mine.signal.aborted && setNow({ is: 'working', done }), mine.signal);
      if (mine.signal.aborted) return;
      t.change((d) => sortedInto(d, scan.key, found), new Set());
      setNow({ is: 'sorted' });
    } catch (error) {
      if (mine.signal.aborted) return;
      setNow({ is: 'failed', why: error instanceof Error && error.message ? error.message : labels.failed });
      onError(error);
    }
  };

  if (now.is === 'working') {
    return (
      <Note role="status">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Spinner />
          <span className="font-semibold">{labels.working}{now.done > 0 ? ` (${Math.round(now.done * 100)}%)` : ''}</span>
          <span className="min-w-0 flex-1 basis-56">{labels.wait}</span>
          <TextButton onClick={() => {
            stop.current?.abort();
            setNow({ is: 'offer' });
          }}>{labels.stop}</TextButton>
        </div>
      </Note>
    );
  }
  // Undone: the scan is whole again, so it is offered again.
  if (now.is === 'sorted' && t.docs.some((d) => d.sorted)) {
    const blank = blankPages(t.docs);
    return (
      <Note role="status">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="min-w-0 flex-1 basis-56">{t.docs.length > 1 ? labels.done(t.docs.length) : labels.one}</span>
          {blank.size > 0 && blank.size < pages.length && <TextButton onClick={() => t.change((d) => removed(d, blank), new Set())}>{labels.leaveOutBlank(blank.size)}</TextButton>}
          <TextButton onClick={() => setNow({ is: 'closed' })}>{labels.close}</TextButton>
        </div>
      </Note>
    );
  }
  if (!scan || (now.is === 'closed' && t.docs.some((d) => d.sorted))) return null;
  return (
    <div className="space-y-2">
      {now.is === 'failed' && <Note tone="bad" role="alert">{now.why}</Note>}
      <Note>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="min-w-0 flex-1 basis-56">{labels.offer}</span>
          <Pill onClick={() => void sort()}>{labels.start}</Pill>
        </div>
      </Note>
    </div>
  );
}
