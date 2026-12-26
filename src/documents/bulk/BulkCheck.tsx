import { useEffect, useRef, useState } from 'react';
import { DocumentView } from '../DocumentView';
import { Note, Pill, Spinner, TextButton } from '../parts';
import { Choice, Field } from '../translator/bits';
import type { BulkLetterApi, BulkPerson } from './api';
import type { Answer } from '../../fillable/types';
import { CARD, day, line, OneBlank, SavedText } from './bits';
import type { BulkStepProps } from './BulkPeople';
import { BULK_LETTER_LABELS, type BulkLetterLabels } from './words';

const PAGE = 20;

/** Everybody's own answers (1.220.0): what is missing is said beside whose it is, and put right there. */
export function BulkCheck({ letter, work, labels, api, onError }: BulkStepProps & { api: BulkLetterApi; onError?: (error: unknown) => void }) {
  const say = { ...BULK_LETTER_LABELS, ...labels };
  const [only, setOnly] = useState(false);
  const [from, setFrom] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [looking, setLooking] = useState<BulkPerson | null>(null);
  const needs = (p: BulkPerson) => p.included && Object.keys(p.lacks).length > 0;
  const wrong = letter.people.filter(needs).length;
  // Whoever is being put right stays in sight after the last fault is gone.
  const list = only ? letter.people.filter((p) => needs(p) || p.id === open) : letter.people;
  const at = from < list.length ? from : 0;

  if (looking) return <Look key={looking.id} person={looking} letterId={letter.id} api={api} say={say} onClose={() => setLooking(null)} onError={onError} settled={work.settled} />;
  return (
    <div className="space-y-3">
      {wrong === 0 ? <Note role="status">{say.allReady}</Note>
        : <Choice type="checkbox" checked={only} onChange={(e) => { setOnly(e.target.checked); setFrom(0); }}>{say.onlyProblems} ({wrong})</Choice>}
      <ul className="max-h-[55vh] space-y-2 overflow-y-auto p-1">
        {list.slice(at, at + PAGE).map((p) => {
          const called = p.name || say.unnamed(p.position);
          const faults = Object.values(p.lacks);
          return (
            <li key={p.id} className={`${CARD} ${needs(p) ? 'bg-amber-50' : ''}`} style={line}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <input type="checkbox" aria-label={say.include(called)} className="h-5 w-5 shrink-0" checked={p.included} onChange={(e) => void work.keep({ people: { [p.id]: { included: e.target.checked } } })} />
                <div className="min-w-0 flex-1 basis-40">
                  <p className="break-words text-sm font-medium text-slate-900">{called}</p>
                  <p className="break-words text-xs text-slate-600">{p.email}</p>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${!p.included ? 'bg-slate-100 text-slate-700' : faults.length ? 'bg-amber-100 text-amber-900' : 'bg-emerald-50 text-emerald-800'}`}>
                  {!p.included ? say.notGoing : faults.length ? say.needs(faults.length) : say.ready}
                </span>
                <span className="flex gap-3">
                  <TextButton aria-expanded={open === p.id} aria-label={say.fix(called)} onClick={() => setOpen(open === p.id ? null : p.id)}>{open === p.id ? say.close : say.change}</TextButton>
                  <TextButton aria-label={say.look(called)} onClick={() => setLooking(p)}>{say.see}</TextButton>
                </span>
              </div>
              {p.included && open !== p.id && faults.length > 0 && <p className="mt-1 text-xs text-amber-900">{faults.join(' ')}</p>}
              {p.included && p.twice !== null && <p className="mt-1 text-xs text-amber-900">{say.twice(p.twice)}</p>}
              {p.included && p.before && <p className="mt-1 text-xs text-amber-900">{say.before(day(p.before))}</p>}
              {open === p.id && <OnePerson person={p} letter={letter} work={work} say={say} />}
            </li>
          );
        })}
      </ul>
      {list.length > PAGE && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
          <span>{say.ofThem(at + 1, Math.min(at + PAGE, list.length), list.length)}</span>
          <span className="flex gap-2"><Pill disabled={at === 0} onClick={() => setFrom(at - PAGE)}>{say.previous}</Pill><Pill disabled={at + PAGE >= list.length} onClick={() => setFrom(at + PAGE)}>{say.next}</Pill></span>
        </div>
      )}
      {work.wrong && <Note tone="bad" role="alert">{work.wrong}</Note>}
    </div>
  );
}

function OnePerson({ person, letter, work, say }: { person: BulkPerson; letter: BulkStepProps['letter']; work: BulkStepProps['work']; say: BulkLetterLabels }) {
  const type = (key: string, value: Answer) => void work.keep({ people: { [person.id]: { typed: { [key]: value } } } });
  const back = (key: string) => person.typed.includes(key) && <TextButton onClick={() => type(key, null)}>{say.putBack}</TextButton>;
  return (
    <div className="mt-3 grid gap-3 border-t pt-3 sm:grid-cols-2" style={line}>
      <div><Field label={say.theirName} wrong={person.lacks['@name']}>{(f) => <SavedText {...f} value={person.name} maxLength={120} autoComplete="off" onSave={(v) => type('@name', v)} />}</Field>{back('@name')}</div>
      <div><Field label={say.theirEmail} wrong={person.lacks['@email']}>{(f) => <SavedText {...f} value={person.email} type="email" maxLength={254} autoComplete="off" onSave={(v) => type('@email', v)} />}</Field>{back('@email')}</div>
      {letter.blanks.map((b) => (
        <div key={b.id}>
          <Field label={b.required ? b.label : `${b.label} (${say.optional})`} wrong={person.lacks[b.id]}>
            {(f) => <OneBlank {...f} blank={b} labels={say} value={person.answers[b.id] ?? null} onSave={(v) => type(b.id, v)} />}
          </Field>
          {back(b.id)}
        </div>
      ))}
    </div>
  );
}

function Look({ person, letterId, api, say, onClose, onError, settled }: { person: BulkPerson; letterId: string; api: BulkLetterApi; say: BulkLetterLabels; onClose: () => void; onError?: (error: unknown) => void; settled: () => Promise<unknown> }) {
  const called = person.name || say.unnamed(person.position);
  const [file, setFile] = useState<Blob | null>(null);
  const [wrong, setWrong] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const tell = useRef(onError);
  useEffect(() => { tell.current = onError; });
  useEffect(() => {
    let gone = false;
    settled().then(() => api.look(letterId, person.id)).then((made) => { if (!gone) setFile(made); }, (e) => {
      if (!gone) setWrong(e instanceof Error ? e.message : String(e));
      tell.current?.(e);
    });
    return () => { gone = true; };
  }, [api, letterId, person.id, settled, tries]);
  return (
    <section aria-label={say.look(called)} className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="min-w-0 break-words text-sm font-semibold text-slate-900">{called}</h3>
        <Pill onClick={onClose}>{say.close}</Pill>
      </div>
      {wrong ? <Note tone="bad" role="alert"><p>{wrong}</p><TextButton onClick={() => { setWrong(null); setTries((n) => n + 1); }}>{say.tryAgain}</TextButton></Note>
        : file ? <div className="flex h-[60vh] flex-col"><DocumentView file={file} name={`${called}.pdf`} /></div>
          : <p role="status" aria-busy="true" className="flex items-center gap-2 py-8 text-sm text-slate-600"><Spinner />{say.opening}</p>}
    </section>
  );
}
