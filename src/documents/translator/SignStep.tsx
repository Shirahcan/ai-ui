import { useState } from 'react';
import type { Answer } from '../../fillable/types';
import { Note, Pill, TextButton } from '../parts';
import type { TranslatorApi } from './api';
import { Choice, Field, LongBox, NeededLine, TextBox } from './bits';
import { SignatureBox } from './SignatureBox';
import type { Act, Work } from './TranslatorPage';
import { useTranslationPackWords } from './words';

/** The declaration, filled in and signed. What they typed is saved as they go; the signature goes with the last press. */
export function SignStep({ state, busy, act, api, onBack }: { state: Work; busy: string | null; act: Act; api: TranslatorApi; onBack: () => void }) {
  const { words } = useTranslationPackWords();
  const [answers, setAnswers] = useState<Record<string, Answer>>(state.answers);
  const [agreed, setAgreed] = useState(false);
  const [tried, setTried] = useState(false);
  if (state.statement === null) return null;
  const { blanks, paragraphs } = state.statement;
  const set = (id: string, value: Answer) => setAnswers((a) => ({ ...a, [id]: value }));
  const empty = (id: string) => answers[id] === undefined || answers[id] === null || answers[id] === '' || answers[id] === false;
  const missing = blanks.filter((b) => b.required && empty(b.id));
  // Only what this step owns, only when it changed, and only once a field is left: never a request a letter.
  const save = (id: string, value: Answer = answers[id] ?? null) => {
    if ((state.answers[id] ?? null) !== value) void act('answer', () => api.answer({ [id]: value }));
  };
  const finish = () => {
    setTried(true);
    if (missing.length > 0 || !agreed) return;
    void act('finish', async () => {
      await api.answer(Object.fromEntries(blanks.map((b) => [b.id, answers[b.id] ?? null])));
      return api.finish(words.agree);
    });
  };
  const sending = busy === 'finish';
  return (
    <div className="space-y-5">
      <Note><p className="font-medium">{words.declareAbout}</p>{paragraphs.map((p) => <p key={p} className="mt-2 text-slate-800">{p}</p>)}</Note>
      <NeededLine />
      {blanks.map((b) => {
        const wrong = tried && missing.includes(b) ? state.missing[b.id] ?? words.stillMissing : undefined;
        const value = answers[b.id];
        const text = typeof value === 'string' ? value : '';
        if (b.type === 'signature') return <SignatureBox key={b.id} label={b.label} needed={b.required} name={typeof answers.name === 'string' ? answers.name : state.name} value={value} disabled={sending} onChange={(m) => set(b.id, m)} />;
        if (b.type === 'checkbox') return <Choice key={b.id} type="checkbox" required={b.required} checked={value === true} disabled={sending} aria-invalid={wrong ? true : undefined} onChange={(e) => { set(b.id, e.target.checked); save(b.id, e.target.checked); }}>{b.label}</Choice>;
        return (
          <Field key={b.id} label={b.label} needed={b.required} wrong={wrong}>
            {(f) => (b.type === 'long_text'
              ? <LongBox {...f} required={b.required} value={text} disabled={sending} onChange={(e) => set(b.id, e.target.value)} onBlur={() => save(b.id)} />
              : <TextBox {...f} required={b.required} type={b.type === 'date' ? 'date' : 'text'} inputMode={b.type === 'number' ? 'decimal' : undefined} value={text} disabled={sending} onChange={(e) => set(b.id, e.target.value)} onBlur={() => save(b.id)} />)}
          </Field>
        );
      })}
      <Choice type="checkbox" required checked={agreed} disabled={sending} onChange={(e) => setAgreed(e.target.checked)}>{words.agree}</Choice>
      {tried && (missing.length > 0 || !agreed) && (
        <Note tone="warn" role="alert"><p className="font-medium">{words.stillMissing}</p><ul className="mt-1 list-disc pl-5">{missing.map((b) => <li key={b.id}>{b.label}</li>)}{!agreed && <li>{words.agree}</li>}</ul></Note>
      )}
      <div className="flex flex-wrap items-center gap-3"><Pill filled busy={sending} onClick={finish}>{words.finish}</Pill><TextButton disabled={sending} onClick={onBack}>{words.back}</TextButton></div>
    </div>
  );
}
