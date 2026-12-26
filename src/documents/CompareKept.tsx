import { useContext, useMemo, useState } from 'react';
import { aiVar } from '../theme';
import type { CompareSide, CompareState } from './compare';
import { useCompareLabels, type CompareLabels } from './compareLabels';
import { comparisonApi, type CompareRequests } from './comparisonApi';
import { CompareView } from './CompareView';
import { Note, Pill } from './parts';
import { DocumentLocaleContext, type DocumentLocale } from './words';

/** One document the product already holds. */
export interface KeptDocument {
  id: string;
  name: string;
  /** What tells two with the same name apart, in words: "Signed 3 March 2026". */
  about?: string;
}

export interface CompareKeptProps {
  /** Oldest first: the last two are offered to begin with. */
  documents: KeptDocument[];
  /** Your own route, which checks both and answers ai-client's `Comparisons::start()`. */
  start: (before: string, after: string, language: string) => Promise<CompareState>;
  /** Where ai-client's `CompareRoutes` are mounted. */
  path: string;
  /** ⚠ Keep its identity between renders. */
  requests: Pick<CompareRequests, 'json' | 'file'>;
  /** The comparison being read. Keep it in the address, and a person can leave and come back. */
  current: string | null;
  onCurrent: (id: string | null) => void;
  /** The language of the screen, and of the explanations. */
  locale?: DocumentLocale;
  labels?: Partial<CompareLabels>;
  onError?: (error: unknown) => void;
}

/** Two documents the product holds, and what changed between them (1.204). For two files a person brings: `CompareTool`. */
export function CompareKept({ locale, ...props }: CompareKeptProps) {
  const around = useContext(DocumentLocaleContext);
  return <DocumentLocaleContext.Provider value={locale ?? around}><Kept {...props} /></DocumentLocaleContext.Provider>;
}

function Kept({ path, requests, current, onCurrent, labels, onError, ...choosing }: Omit<CompareKeptProps, 'locale'>) {
  const says = useCompareLabels(labels);
  const api = useMemo(() => (current ? comparisonApi(path, current, requests) : null), [path, current, requests]);
  if (!api) return <TwoDocuments {...choosing} onCurrent={onCurrent} says={says} onError={onError} />;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div><Pill onClick={() => onCurrent(null)}>{says.startOverKept}</Pill></div>
      <CompareView key={current} api={api} labels={labels} onError={onError} />
    </div>
  );
}

function TwoDocuments({ documents, start, onCurrent, says, onError }: Pick<CompareKeptProps, 'documents' | 'start' | 'onCurrent' | 'onError'> & { says: CompareLabels }) {
  const locale = useContext(DocumentLocaleContext);
  // Nothing until the person chooses: the list can arrive, or grow, after the first draw.
  const [chosen, setChosen] = useState<Partial<Record<CompareSide, string>>>({});
  const [starting, setStarting] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  if (documents.length < 2) return <Note>{says.needTwo}</Note>;
  const before = chosen.before ?? documents[documents.length - 2]!.id;
  const after = chosen.after ?? documents[documents.length - 1]!.id;
  const same = before === after;
  const choose = (next: Partial<Record<CompareSide, string>>) => {
    setChosen({ before, after, ...next });
    setRefused(null);
  };
  const go = async () => {
    setStarting(true);
    setRefused(null);
    try {
      onCurrent((await start(before, after, locale === 'fr' ? 'French' : 'English')).id);
    } catch (e) {
      setRefused((e as { message?: string }).message || says.failed);
      onError?.(e);
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {([['before', before], ['after', after]] as const).map(([side, value]) => (
          <label key={side} className="flex min-w-0 flex-col gap-1.5 text-sm font-semibold text-slate-900">
            {says[side]}
            <select
              value={value}
              disabled={starting}
              onChange={(e) => choose({ [side]: e.target.value })}
              className="min-h-11 w-full min-w-0 truncate rounded-2xl border bg-white py-2 pl-4 pr-8 text-sm font-normal outline-none focus-visible:ring-2 disabled:opacity-60"
              style={{ borderColor: aiVar('--ai-border'), color: aiVar('--ai-fg') }}
            >
              {documents.map((d) => <option key={d.id} value={d.id}>{d.about ? `${d.name} (${d.about})` : d.name}</option>)}
            </select>
          </label>
        ))}
      </div>
      {same && <Note role="status">{says.twoDifferent}</Note>}
      {refused && <Note tone="bad" role="alert">{refused}</Note>}
      <div className="flex flex-wrap items-center gap-2">
        <Pill filled busy={starting} disabled={same} onClick={() => void go()}>{starting ? says.starting : says.compare}</Pill>
        <Pill disabled={starting || same} onClick={() => choose({ before: after, after: before })}>{says.swap}</Pill>
      </div>
    </div>
  );
}
