import { useState } from 'react';
import { Note } from '../parts';
import { Choice, Field, TextBox } from '../translator/bits';
import type { BulkPart } from './api';
import { SavedText } from './bits';
import type { BulkStepProps } from './BulkPeople';
import { BULK_LETTER_LABELS, type BulkLetterLabels } from './words';

/** Who signs, how the sender signs, and what everybody is told (1.220.0). */
export function BulkSigning({ letter, work, labels }: BulkStepProps) {
  const say = { ...BULK_LETTER_LABELS, ...labels };
  // The server says who each part is; only what it could not tell, or what was changed, needs an answer.
  const mine = letter.parts.find((p) => p.is === 'me');
  return (
    <div className="space-y-5">
      {letter.parts.length === 0 && <Note>{say.nobodySigns}</Note>}
      {letter.parts.map((part) => <Who key={part.key} part={part} taken={letter.parts.filter((p) => p.key !== part.key)} work={work} say={say} />)}
      {mine?.signs && (letter.may_sign ? (
        <fieldset className="space-y-2">
          <legend className="mb-1.5 text-sm font-medium text-slate-800">{say.mySignature}</legend>
          <Choice type="radio" name="bulk-sign" checked={letter.sign} onChange={() => void work.keep({ sign: true })}>
            <span className="block font-medium">{say.signOnce}</span><span className="block text-xs text-slate-600">{letter.sign_words}</span>
          </Choice>
          <Choice type="radio" name="bulk-sign" checked={!letter.sign} onChange={() => void work.keep({ sign: false })}><span className="block font-medium">{say.signEach}</span><span className="block text-xs text-slate-600">{say.firstMe}</span></Choice>
        </fieldset>
      ) : <Note>{say.noMark}</Note>)}
      <Field label={say.message}>{(f) => <SavedText {...f} long maxLength={1000} value={letter.message ?? ''} onSave={(message) => void work.keep({ message: message || null })} />}</Field>
      {letter.parts.length > 0 && (
        <div className="max-w-xs">
          <Field label={say.lastDay}>{(f) => <TextBox {...f} key={letter.last_day ?? ''} type="date" defaultValue={letter.last_day ?? ''} onBlur={(e) => { if ((e.target.value || null) !== letter.last_day) void work.keep({ last_day: e.target.value || null }); }} />}</Field>
        </div>
      )}
      {work.wrong && <Note tone="bad" role="alert">{work.wrong}</Note>}
    </div>
  );
}

function Who({ part, taken, work, say }: { part: BulkPart; taken: BulkPart[]; work: BulkStepProps['work']; say: BulkLetterLabels }) {
  const [is, setIs] = useState<BulkPart['is'] | undefined>(undefined);
  const now = is ?? part.is;
  const other = part.other ?? { name: '', email: '' };
  const set = (to: NonNullable<BulkPart['is']>, who = other) => {
    setIs(to);
    void work.keep({ roles: { [part.key]: to === 'other' ? { is: to, ...who } : { is: to } } });
  };
  const free = (to: 'me' | 'each') => !taken.some((p) => p.is === to);
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1.5 text-sm font-medium text-slate-800">{say.who(part.name)}</legend>
      <div className="grid gap-2 md:grid-cols-3">
        <Choice type="radio" name={`who-${part.key}`} disabled={!free('each')} checked={now === 'each'} onChange={() => set('each')}>{say.eachPerson}</Choice>
        <Choice type="radio" name={`who-${part.key}`} disabled={!free('me')} checked={now === 'me'} onChange={() => set('me')}>{say.me}</Choice>
        <Choice type="radio" name={`who-${part.key}`} checked={now === 'other'} onChange={() => set('other')}>{say.other}</Choice>
      </div>
      {now === 'other' && (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={say.otherName}>{(f) => <SavedText {...f} maxLength={120} autoComplete="off" value={other.name} onSave={(name) => set('other', { ...other, name })} />}</Field>
          <Field label={say.otherEmail}>{(f) => <SavedText {...f} type="email" maxLength={254} autoComplete="off" value={other.email} onSave={(email) => set('other', { ...other, email })} />}</Field>
        </div>
      )}
    </fieldset>
  );
}
