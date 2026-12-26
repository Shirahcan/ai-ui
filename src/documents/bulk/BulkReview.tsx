import { useState, type ReactNode } from 'react';
import { ActionsMenu } from '../ActionsMenu';
import { Note, Pill, Spinner, TextButton } from '../parts';
import { bulkGoing, type BulkGone, type BulkLetterRow, type BulkSent } from './api';
import { CARD, day, line } from './bits';
import type { BulkStepProps } from './BulkPeople';
import type { BulkLetterWork } from './useBulkLetter';
import { BULK_LETTER_LABELS, type BulkLetterLabels } from './words';

const NAMES = 12;

/** What Send will do, before it is pressed (1.220.0): who gets one, who does not and why. */
export function BulkReview({ letter, work, labels, aMinute = 30 }: BulkStepProps & { aMinute?: number }) {
  const say = { ...BULK_LETTER_LABELS, ...labels };
  const going = bulkGoing(letter);
  const not = letter.people.filter((p) => !going.includes(p));
  const again = going.filter((p) => p.twice !== null || p.before !== null);
  const me = letter.parts.some((p) => p.is === 'me') && !letter.sign;
  return (
    <div className="space-y-4">
      <div className={CARD} style={line}>
        <p className="text-base font-semibold text-slate-900">{say.goes(going.length)}</p>
        <p className="mt-1 break-words text-sm text-slate-700">{going.slice(0, NAMES).map((p) => p.name).join(', ')}{going.length > NAMES ? ` ${say.andMore(going.length - NAMES)}` : ''}</p>
        {going.length > aMinute && <p className="mt-2 text-sm text-slate-600">{say.minutes(Math.ceil(going.length / aMinute))}</p>}
        {me && <p className="mt-2 text-sm text-slate-600">{say.firstMe}</p>}
        {letter.parts.length === 0 && <p className="mt-2 text-sm text-slate-600">{say.nobodySigns}</p>}
      </div>
      {again.length > 0 && <Note tone="warn"><ul className="space-y-1">{again.slice(0, NAMES).map((p) => <li key={p.id}><span className="font-medium">{p.name}</span>: {p.twice !== null ? say.twice(p.twice) : say.before(day(p.before as string))}</li>)}{again.length > NAMES && <li>{say.andMore(again.length - NAMES)}</li>}</ul></Note>}
      {not.length > 0 && (
        <Note tone="warn">
          <p className="font-medium">{say.stays(not.length)}</p>
          <ul className="mt-1 max-h-40 list-disc space-y-0.5 overflow-y-auto pl-5">{not.map((p) => <li key={p.id}>{p.name || say.unnamed(p.position)}: {p.included ? Object.values(p.lacks).join(' ') : say.takenOff}</li>)}</ul>
        </Note>
      )}
      {work.wrong && <Note tone="bad" role="alert">{work.wrong}</Note>}
    </div>
  );
}

export interface BulkResultsProps {
  letter: BulkSent;
  work: BulkLetterWork;
  /** Opens somebody's document on the product's own page. */
  onOpen?: (person: BulkGone) => void;
  labels?: Partial<BulkLetterLabels>;
}

/** What became of each (1.220.0): while they go out, and afterwards. */
export function BulkResults({ letter, work, onOpen, labels }: BulkResultsProps) {
  const say = { ...BULK_LETTER_LABELS, ...labels };
  const [sure, setSure] = useState(false);
  const of = (status: string) => letter.people.filter((p) => p.status === status).length;
  const all = letter.people.length - of('left_out');
  const failed = of('failed');
  return (
    <div className="space-y-4">
      <p role="status" className="flex items-center gap-2 text-base font-semibold text-slate-900">
        {letter.status === 'sending' && <Spinner />}
        {letter.status === 'sending' ? say.sending(all - of('waiting'), all) : letter.status === 'cancelled' ? say.stopped(of('sent')) : say.sentAll(of('sent'))}
      </p>
      {letter.status === 'sending' && (sure ? (
        <Note tone="warn"><p>{say.sureStop}</p><div className="mt-2 flex flex-wrap gap-3"><Pill busy={work.busy} onClick={() => void work.cancel().then(() => setSure(false))}>{say.yesStop}</Pill><TextButton onClick={() => setSure(false)}>{say.goOn}</TextButton></div></Note>
      ) : <TextButton onClick={() => setSure(true)}>{say.stop}</TextButton>)}
      {letter.status === 'sent' && failed > 0 && <Note tone="bad"><p>{say.failedOnes(failed)}</p><div className="mt-2"><Pill busy={work.busy} onClick={() => void work.retry()}>{say.again}</Pill></div></Note>}
      {work.wrong && <Note tone="bad" role="alert">{work.wrong}</Note>}
      <ul className="divide-y rounded-2xl border bg-white" style={line}>
        {letter.people.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5" style={line}>
            <div className="min-w-0 flex-1 basis-48"><p className="break-words text-sm font-medium text-slate-900">{p.name || p.email}</p><p className="break-words text-xs text-slate-600">{p.problem ?? p.email}</p></div>
            <span className={`text-xs font-medium ${p.status === 'failed' ? 'text-red-700' : p.document_status === 'completed' ? 'text-emerald-800' : 'text-slate-600'}`}>
              {(p.status === 'sent' && p.document_status && say.documents[p.document_status]) || say.statuses[p.status]}
            </span>
            {p.document && onOpen && <TextButton aria-label={say.open(p.name)} onClick={() => onOpen(p)}>{say.openIt}</TextButton>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The letters made here, newest first (1.220.0). Draws nothing when there are none, unless told what to say. */
export function BulkLetterList({ letters, onOpen, onDrop, empty = null, labels }: { letters: BulkLetterRow[]; onOpen: (letter: BulkLetterRow) => void; onDrop?: (letter: BulkLetterRow) => void; empty?: ReactNode; labels?: Partial<BulkLetterLabels> }) {
  const say = { ...BULK_LETTER_LABELS, ...labels };
  if (letters.length === 0) return <>{empty}</>;
  return (
    <ul className="space-y-2">
      {letters.map((l) => {
        const draft = l.status === 'draft';
        const when = l.sent_at ?? l.created_at;
        return (
          <li key={l.id} className={`${CARD} flex items-center gap-3`} style={line}>
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm font-medium text-slate-900">{l.title}</p>
              <p className="text-xs text-slate-600">{[draft ? say.draft : l.status === 'sending' ? say.sending(l.people - l.waiting, l.people) : say.progress(l.finished, l.sent), l.failed > 0 && say.failedOnes(l.failed), when && day(when)].filter(Boolean).join(', ')}</p>
            </div>
            {draft && onDrop
              ? <ActionsMenu label={l.title} actions={[{ label: say.carryOn, onPick: () => onOpen(l) }, { label: say.delete, onPick: () => onDrop(l), danger: true }]} />
              : <Pill aria-label={`${say.results}: ${l.title}`} onClick={() => onOpen(l)}>{draft ? say.carryOn : say.openIt}</Pill>}
          </li>
        );
      })}
    </ul>
  );
}
