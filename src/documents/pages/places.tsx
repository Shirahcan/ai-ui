import { useState } from 'react';
import { aiVar } from '../../theme';
import { Pill } from '../parts';
import type { MadePdf } from './api';

/** Somewhere a finished PDF can go: one paper a case waits for, one folder, one person's file. */
export interface PdfPlace {
  id: string;
  /** Said to the person, and what a sorted document's `match` is compared with: no two alike. */
  name: string;
  /** False: something is there already. Listed after those that still wait. */
  waiting?: boolean;
}

export interface PdfPlaces {
  list: PdfPlace[];
  /** Rejects with words for the person. */
  put(made: MadePdf, place: PdfPlace): Promise<unknown>;
}

export interface PdfPlacesLabels {
  choose: (file: string) => string;
  nowhere: string;
  waiting: string;
  filled: string;
  add: string;
  addAll: (files: number) => string;
  added: (place: string) => string;
  failed: string;
}

export const PDF_PLACES_LABELS: { en: PdfPlacesLabels; fr: PdfPlacesLabels } = {
  en: {
    choose: (file) => `Where ${file} goes`,
    nowhere: 'Choose where it goes',
    waiting: 'Still needed',
    filled: 'Already has a file',
    add: 'Add',
    addAll: (n) => `Add all ${n}`,
    added: (place) => `Added to ${place}`,
    failed: 'This could not be added. Try again.',
  },
  fr: {
    choose: (file) => `Où va ${file}`,
    nowhere: 'Choisissez où il va',
    waiting: 'Encore attendus',
    filled: 'Contient déjà un fichier',
    add: 'Ajouter',
    addAll: (n) => `Tout ajouter (${n})`,
    added: (place) => `Ajouté à ${place}`,
    failed: "L'ajout n'a pas fonctionné. Réessayez.",
  },
};

type Now = { is: 'adding' } | { is: 'added'; to: string } | { is: 'failed'; why: string };

/**
 * Which place each PDF goes to. One matched to a place starts there, once: a place that was given a file from this screen is
 * not proposed again, so going back to change a page and pressing "Add all" does not put the others there twice.
 */
export function usePdfPlaces(made: MadePdf[], places: PdfPlaces | undefined, given: Set<string>, onError: (error: unknown) => void, labels: PdfPlacesLabels) {
  const [chosen, setChosen] = useState<Record<number, string>>(() => {
    const free = new Map((places?.list ?? []).filter((p) => !given.has(p.id)).map((p) => [p.name, p.id]));
    return Object.fromEntries(made.flatMap((m) => {
      const id = m.match === undefined ? undefined : free.get(m.match);
      return id === undefined ? [] : [[m.output, id]];
    }));
  });
  const [now, setNow] = useState<Record<number, Now>>({});
  const placeOf = (m: MadePdf) => places?.list.find((p) => p.id === chosen[m.output]);
  const ready = made.filter((m) => placeOf(m) && now[m.output]?.is !== 'added');

  const put = async (m: MadePdf) => {
    const place = placeOf(m);
    if (!places || !place) return;
    setNow((n) => ({ ...n, [m.output]: { is: 'adding' } }));
    try {
      await places.put(m, place);
      given.add(place.id);
      setNow((n) => ({ ...n, [m.output]: { is: 'added', to: place.name } }));
    } catch (error) {
      setNow((n) => ({ ...n, [m.output]: { is: 'failed', why: error instanceof Error && error.message ? error.message : labels.failed } }));
      onError(error);
    }
  };
  return {
    chosen, now, ready, put,
    adding: Object.values(now).some((n) => n.is === 'adding'),
    choose: (m: MadePdf, id: string) => setChosen((c) => ({ ...c, [m.output]: id })),
    // One after the other: a place that takes one file must not be raced by two.
    putAll: () => ready.reduce((before, m) => before.then(() => put(m)), Promise.resolve()),
  };
}

/** The place one PDF goes to, with its button, or where it went. */
export function PutPdf({ made, places, state, labels }: { made: MadePdf; places: PdfPlaces; state: ReturnType<typeof usePdfPlaces>; labels: PdfPlacesLabels }) {
  const now = state.now[made.output];
  if (now?.is === 'added') return <p role="status" className="m-0 basis-full text-sm font-medium text-emerald-800">{labels.added(now.to)}</p>;
  const id = state.chosen[made.output] ?? '';
  const groups = [[labels.waiting, places.list.filter((p) => p.waiting !== false)], [labels.filled, places.list.filter((p) => p.waiting === false)]] as const;
  return (
    <div className="flex basis-full flex-wrap items-center gap-2">
      <select
        aria-label={labels.choose(`${made.name || 'document'}.pdf`)}
        value={id}
        disabled={now?.is === 'adding'}
        onChange={(e) => state.choose(made, e.target.value)}
        className="min-h-9 min-w-0 flex-1 basis-56 rounded-full border bg-white py-1 pl-4 pr-8 text-sm outline-none focus-visible:ring-2 sm:max-w-md"
        style={{ borderColor: aiVar('--ai-border'), color: aiVar('--ai-fg') }}
      >
        <option value="">{labels.nowhere}</option>
        {groups.map(([name, list]) => list.length > 0 && (
          <optgroup key={name} label={name}>{list.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup>
        ))}
      </select>
      <Pill busy={now?.is === 'adding'} disabled={!id || state.adding} onClick={() => void state.put(made)}>{labels.add}</Pill>
      {now?.is === 'failed' && <p role="alert" className="m-0 basis-full text-sm font-medium text-red-800">{now.why}</p>}
    </div>
  );
}
