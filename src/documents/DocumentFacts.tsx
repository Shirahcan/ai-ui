import { useCallback, useContext, useEffect, useId, useState } from 'react';
import { aiVar } from '../theme';
import { Note, Pill, Spinner, TextButton } from './parts';
import type { DocumentRequests } from './translatedDocumentApi';
import { DocumentLocaleContext, useDocumentWords, type DocumentLocale, type DocumentWords } from './words';

type FactValue = string | number | boolean | unknown[] | null;

/** One fact, as ai-client's `DocumentFactAnswers` (1.118.0) gives it. */
export interface DocumentFact {
  key: string;
  kind: 'date' | 'text';
  /** What counts now: a person's answer over what was read. Null: there is none, or it was not found. */
  value: FactValue;
  /** What the page was read as; null when it was not found there. */
  read: { value: FactValue; page: number | null; words: string; or: string | null; printed: FactValue } | null;
  to_check: boolean;
  decision: 'confirmed' | 'corrected' | null;
}

export interface DocumentFactsState {
  may_decide: boolean;
  facts: DocumentFact[];
}

export interface DocumentFactsApi {
  state(): Promise<DocumentFactsState>;
  /** The value they saw and agree with, or what it should be; null: the document has none. */
  decide(key: string, value: FactValue): Promise<DocumentFactsState>;
}

/** The two requests, on a product that mounts ai-client's `DocumentFactRoutes`. ⚠ Memoise it: a new one asks again. */
export function documentFactsApi(url: string, requests: Pick<DocumentRequests, 'json'>): DocumentFactsApi {
  return {
    state: () => requests.json('GET', url) as Promise<DocumentFactsState>,
    decide: (key, value) => requests.json('PUT', url, { key, value }) as Promise<DocumentFactsState>,
  };
}

export interface DocumentFactsProps {
  api: DocumentFactsApi;
  /** The product's own names for facts, over the ones built in. */
  labels?: Record<string, string>;
  /** Shows that page of the document, where the product has it open beside this. */
  onShowPage?: (page: number) => void;
  /** After a person confirmed or changed something. */
  onChanged?: (state: DocumentFactsState) => void;
  onError?: (error: unknown) => void;
  locale?: DocumentLocale;
}

const ignore = () => undefined;

/**
 * What was read out of a document: each fact with the page and the words it came from, "Check this" on the ones to hold
 * against the document, and one press to say it is right or give the right one. Opening it runs no AI.
 *
 * ⚠ A fact that was not found is shown as not found. It never means that all is well.
 */
export function DocumentFacts({ locale, ...props }: DocumentFactsProps) {
  const around = useContext(DocumentLocaleContext);
  return <DocumentLocaleContext.Provider value={locale ?? around}><Facts {...props} /></DocumentLocaleContext.Provider>;
}

function Facts({ api, labels = {}, onShowPage, onChanged, onError = ignore }: Omit<DocumentFactsProps, 'locale'>) {
  const { words } = useDocumentWords();
  const [known, setKnown] = useState<{ of: DocumentFactsApi; state: DocumentFactsState | null } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => api.state().then(
    (state) => setKnown({ of: api, state }),
    (e) => { setKnown({ of: api, state: null }); onError(e); },
  ), [api, onError]);
  useEffect(() => { void load(); }, [load]);

  const decide = async (key: string, value: FactValue) => {
    setBusy(key);
    try {
      const state = await api.decide(key, value);
      setKnown({ of: api, state });
      onChanged?.(state);
      return true;
    } catch (e) {
      onError(e);
      return false;
    } finally {
      setBusy(null);
    }
  };

  if (known === null || known.of !== api) {
    return <div role="status" aria-busy="true" className="flex items-center gap-2 py-4 text-sm text-slate-600"><Spinner />{words.openingFacts}</div>;
  }
  if (known.state === null) {
    return <Note tone="bad" role="alert"><p>{words.factsFailed}</p><TextButton onClick={() => void load()}>{words.tryAgain}</TextButton></Note>;
  }
  const { facts, may_decide } = known.state;
  if (facts.length === 0) return <Note>{words.nothingRead}</Note>;
  // Those that wait for a person come first; the order is the document's otherwise.
  const ordered = [...facts].sort((a, b) => Number(b.to_check) - Number(a.to_check));

  return (
    <ul className="divide-y divide-slate-200">
      {ordered.map((fact) => (
        <Fact
          key={fact.key}
          fact={fact}
          label={labels[fact.key] ?? words.factNames[fact.key] ?? asWords(fact.key)}
          mayDecide={may_decide}
          busy={busy === fact.key}
          held={busy !== null}
          onShowPage={onShowPage}
          onDecide={(value) => decide(fact.key, value)}
        />
      ))}
    </ul>
  );
}

function Fact({ fact, label, mayDecide, busy, held, onShowPage, onDecide }: {
  fact: DocumentFact;
  label: string;
  mayDecide: boolean;
  busy: boolean;
  held: boolean;
  onShowPage?: (page: number) => void;
  onDecide: (value: FactValue) => Promise<boolean>;
}) {
  const { words } = useDocumentWords();
  const locale = useContext(DocumentLocaleContext);
  const [editing, setEditing] = useState(false);
  const show = (value: FactValue) => said(value, fact.kind, locale, words);
  const { read, decision } = fact;
  const seen = read?.value ?? null;

  return (
    <li className="space-y-2 py-3 text-sm">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="w-40 shrink-0 text-slate-600">{label}</span>
        <span className={`min-w-0 flex-1 break-words font-semibold ${fact.value === null ? 'text-slate-500' : 'text-slate-900'}`}>
          {fact.value !== null ? show(fact.value) : decision ? words.hasNone : words.notFound}
        </span>
        <Mark fact={fact} />
      </div>
      {read && (
        <p className="text-slate-600">
          {read.page !== null && (onShowPage
            ? <TextButton onClick={() => onShowPage(read.page!)}>{words.onPage(read.page)}</TextButton>
            : <span>{words.onPage(read.page)}</span>)}
          {read.words !== '' && <span>{read.page !== null ? ': ' : ''}<q className="break-words">{read.words}</q></span>}
        </p>
      )}
      {decision === 'corrected' && read && <p className="text-slate-600">{words.wasReadAs(show(seen))}</p>}
      {decision === null && read?.or && <p className="text-amber-800">{words.couldAlsoBe(show(read.or))}</p>}
      {decision === null && read && read.printed !== null && <p className="text-amber-800">{words.pageSays(show(read.printed))}</p>}
      {mayDecide && (editing
        ? <Edit label={label} fact={fact} busy={busy} onClose={() => setEditing(false)} onSave={async (v) => { if (await onDecide(v)) setEditing(false); }} />
        : (
          <div className="flex flex-wrap items-center gap-2">
            {fact.to_check && seen !== null && (
              <Pill filled busy={busy} disabled={held} aria-label={words.isRightOf(label)} onClick={() => void onDecide(seen)}>{words.isRight}</Pill>
            )}
            {fact.to_check && read?.or && (
              <Pill disabled={held} onClick={() => void onDecide(read.or)}>{words.useInstead(show(read.or))}</Pill>
            )}
            {!Array.isArray(seen) && (
              <TextButton disabled={held} aria-label={words.changeOf(label, fact.value === null)} onClick={() => setEditing(true)}>
                {fact.value === null ? words.addIt : words.change}
              </TextButton>
            )}
          </div>
        ))}
    </li>
  );
}

function Mark({ fact }: { fact: DocumentFact }) {
  const { words } = useDocumentWords();
  if (fact.to_check) return <Chip look="bg-amber-100 text-amber-900">{words.checkThis}</Chip>;
  if (fact.decision === 'confirmed') return <Chip look="bg-emerald-100 text-emerald-900">{words.isChecked}</Chip>;
  return fact.decision === 'corrected' ? <Chip look="bg-slate-100 text-slate-800">{words.setByPerson}</Chip> : null;
}

const Chip = ({ look, children }: { look: string; children: string }) => (
  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${look}`}>{children}</span>
);

function Edit({ label, fact, busy, onSave, onClose }: {
  label: string;
  fact: DocumentFact;
  busy: boolean;
  onSave: (value: FactValue) => Promise<void>;
  onClose: () => void;
}) {
  const { words } = useDocumentWords();
  const id = useId();
  const [value, setValue] = useState(fact.value === null ? '' : String(fact.value));
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim() !== '') void onSave(value.trim());
      }}
    >
      <label htmlFor={id} className="sr-only">{label}</label>
      <input
        id={id}
        autoFocus
        type={fact.kind === 'date' ? 'date' : 'text'}
        maxLength={500}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="min-h-9 min-w-0 max-w-full rounded-full border bg-white px-4 text-sm outline-none focus-visible:ring-2"
        style={{ borderColor: aiVar('--ai-border'), color: aiVar('--ai-fg') }}
      />
      <Pill filled type="submit" busy={busy} disabled={value.trim() === ''}>{words.saveFact}</Pill>
      {(fact.value !== null || fact.decision === null) && <Pill disabled={busy} onClick={() => void onSave(null)}>{words.hasNoneButton}</Pill>}
      <TextButton onClick={onClose}>{words.cancel}</TextButton>
    </form>
  );
}

/** A value as a person reads it: a whole date in words, a list with commas. */
function said(value: FactValue, kind: DocumentFact['kind'], locale: DocumentLocale, words: DocumentWords): string {
  if (value === null) return words.notFound;
  if (typeof value === 'boolean') return value ? words.yes : words.no;
  if (Array.isArray(value)) return value.map((v) => (v !== null && typeof v === 'object' ? Object.values(v).join(' ') : String(v))).join(', ');
  const day = kind === 'date' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value)) : null;
  return day
    ? new Intl.DateTimeFormat(locale === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${day[0]}T00:00:00Z`))
    : String(value);
}

const asWords = (key: string) => {
  const s = key.replace(/_/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};
