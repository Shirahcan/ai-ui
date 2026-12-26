import { useEffect, useRef, useState } from 'react';
import { Note, Spinner, TextButton } from '../parts';
import { pagesOf, type Doc } from './arrange';
import { inUse } from './files';
import { orderedInto, type PageOrderApi } from './pageOrder';
import type { PageToolsState } from './usePageTools';

export interface OrderPagesLabels {
  start: string;
  working: string;
  /** Beside the spinner. */
  wait: string;
  stop: string;
  done: string;
  /** Put in order with little to go on. */
  unsure: string;
  already: string;
  tooMany: string;
  close: string;
  failed: string;
}

export const ORDER_PAGES_LABELS: { en: OrderPagesLabels; fr: OrderPagesLabels } = {
  en: {
    start: 'Put these in order',
    working: 'Reading the pages',
    wait: 'This takes from a few seconds to a minute or two. Keep this page open.',
    stop: 'Stop',
    done: 'Your pages are in reading order. Look them over; Undo puts them back.',
    unsure: 'Your pages were moved, but some had little to go by. Please check each one; Undo puts them back.',
    already: 'These pages already look in order. Nothing was moved.',
    tooMany: 'Up to 60 pages can be put in order at a time.',
    close: 'Close',
    failed: 'The pages could not be put in order. They are as you left them.',
  },
  fr: {
    start: 'Mettre en ordre',
    working: 'Lecture des pages',
    wait: 'Cela prend de quelques secondes à une ou deux minutes. Gardez cette page ouverte.',
    stop: 'Arrêter',
    done: "Vos pages sont dans l'ordre de lecture. Vérifiez-les; Undo les remet comme avant.",
    unsure: 'Vos pages ont été déplacées, mais certaines offraient peu d\'indices. Vérifiez chacune; Undo les remet comme avant.',
    already: "Ces pages semblent déjà en ordre. Rien n'a été déplacé.",
    tooMany: "Jusqu'à 60 pages peuvent être mises en ordre à la fois.",
    close: 'Fermer',
    failed: "Les pages n'ont pas pu être mises en ordre. Elles sont comme vous les avez laissées.",
  },
};

const MOST = 60;

type Now = { is: 'idle' } | { is: 'working'; done: number } | { is: 'failed'; why: string } | { is: 'done'; docs: Doc[]; says: string };

/** Loose pages put in reading order, on request, as one step to undo. The button and the words stand in two places. */
export function useOrderPages(api: PageOrderApi | undefined, t: PageToolsState, labels: OrderPagesLabels, onError: (error: unknown) => void) {
  const [now, setNow] = useState<Now>({ is: 'idle' });
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);

  const order = async () => {
    if (!api) return;
    const sent = pagesOf(t.docs);
    if (sent.length > MOST) {
      setNow({ is: 'failed', why: labels.tooMany });
      return;
    }
    const mine = new AbortController();
    stop.current = mine;
    setNow({ is: 'working', done: 0 });
    try {
      const keys = [...new Set(sent.map((p) => p.file))];
      const answer = await api.order(keys.map((k) => inUse(t.byKey.get(k)!).file), sent.map((p) => ({ file: keys.indexOf(p.file), page: p.page, rotate: p.rotate })),
        (done) => !mine.signal.aborted && setNow({ is: 'working', done }), mine.signal);
      if (mine.signal.aborted) return;
      t.change((docs) => {
        const next = orderedInto(docs, sent, answer);
        setNow({ is: 'done', docs: next, says: next === docs ? labels.already : answer.sure === 'high' ? labels.done : labels.unsure });
        return next;
      }, new Set());
    } catch (error) {
      if (mine.signal.aborted) return;
      setNow({ is: 'failed', why: error instanceof Error && error.message ? error.message : labels.failed });
      onError(error);
    }
  };

  return {
    now,
    offered: !!api && pagesOf(t.docs).length > 1,
    working: now.is === 'working',
    order,
    close: () => {
      stop.current?.abort();
      setNow({ is: 'idle' });
    },
  };
}

export function OrderNote({ o, docs, labels }: { o: ReturnType<typeof useOrderPages>; docs: Doc[]; labels: OrderPagesLabels }) {
  const { now } = o;
  if (now.is === 'failed') return <Note tone="bad" role="alert">{now.why} <TextButton onClick={o.close}>{labels.close}</TextButton></Note>;
  // Gone with the next change: once undone or moved again, it is no longer true.
  if (now.is === 'idle' || (now.is === 'done' && now.docs !== docs)) return null;
  return (
    <Note role="status">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {now.is === 'working' && <Spinner />}
        {now.is === 'working' && <span className="font-semibold">{labels.working}{now.done > 0 ? ` (${Math.round(now.done * 100)}%)` : ''}</span>}
        <span className="min-w-0 flex-1 basis-56">{now.is === 'working' ? labels.wait : now.says}</span>
        <TextButton onClick={o.close}>{now.is === 'working' ? labels.stop : labels.close}</TextButton>
      </div>
    </Note>
  );
}
