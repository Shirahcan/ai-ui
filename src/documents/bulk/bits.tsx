import { useState, type ReactNode, type SelectHTMLAttributes } from 'react';
import { fault } from '../../fillable/rules';
import type { Answer, Blank } from '../../fillable/types';
import { aiVar } from '../../theme';
import { LongBox, TextBox } from '../translator/bits';
import type { BulkLetterLabels } from './words';

export const line = { borderColor: aiVar('--ai-border'), color: aiVar('--ai-fg') };
export const CARD = 'rounded-2xl border bg-white px-4 py-3';

export function Pick(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className="min-h-11 w-full rounded-2xl border bg-white py-2 pl-4 pr-8 text-base outline-none focus-visible:ring-2 disabled:opacity-60 sm:text-sm" style={line} />;
}

type FieldProps = { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true };

/** Words that are saved when the person leaves the box, not at every key. */
export function SavedText({ value, onSave, long = false, ...rest }: { value: string; onSave: (value: string) => void; long?: boolean; type?: string; maxLength?: number; autoComplete?: string; inputMode?: 'decimal'; placeholder?: string } & Partial<FieldProps>) {
  const [typed, setTyped] = useState<{ over: string; text: string } | null>(null);
  // What the server says now wins once it has changed: typing is kept only over the value it began from.
  const text = typed && typed.over === value ? typed.text : value;
  const save = () => {
    if (typed && typed.over === value && typed.text.trim() !== value) onSave(typed.text.trim());
  };
  const shared = { ...rest, value: text, onBlur: save };
  return long
    ? <LongBox {...shared} onChange={(e) => setTyped({ over: value, text: e.target.value })} />
    : <TextBox {...shared} onChange={(e) => setTyped({ over: value, text: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); save(); } }} />;
}

/** One blank, answered the way its kind is answered. */
export function OneBlank({ blank, value, onSave, labels, ...rest }: { blank: Pick<Blank, 'type' | 'options' | 'label'>; value: Answer; onSave: (value: Answer) => void; labels: BulkLetterLabels } & FieldProps) {
  if (blank.type === 'checkbox') {
    return (
      <Pick {...rest} value={value === true ? 'yes' : value === false ? 'no' : ''} onChange={(e) => onSave(e.target.value === '' ? null : e.target.value === 'yes')}>
        <option value="">{labels.chooseOne}</option><option value="yes">{labels.yes}</option><option value="no">{labels.no}</option>
      </Pick>
    );
  }
  const text = typeof value === 'string' ? value : '';
  if (blank.type === 'choice') {
    const options = (blank.options ?? []).filter((o) => o.trim());
    return (
      <Pick {...rest} value={options.includes(text) ? text : ''} onChange={(e) => onSave(e.target.value)}>
        <option value="">{labels.chooseOne}</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </Pick>
    );
  }
  // A date that could not be read ("soon") would show as an empty box in a date picker: it is shown as it was written.
  const date = blank.type === 'date' && fault({ ...blank, type: 'date' } as Blank, text) === null;
  return <SavedText {...rest} value={text} onSave={onSave} long={blank.type === 'long_text'} type={date ? 'date' : 'text'} inputMode={blank.type === 'number' ? 'decimal' : undefined} placeholder={blank.type === 'date' && !date ? 'YYYY-MM-DD' : undefined} />;
}

export function Card({ children, bad = false }: { children: ReactNode; bad?: boolean }) {
  return <div className={`${CARD} ${bad ? 'bg-amber-50' : ''}`} style={line}>{children}</div>;
}

export const words = (value: Answer | undefined, labels: BulkLetterLabels): string =>
  (value === true ? labels.yes : value === false ? labels.no : typeof value === 'string' ? value : '');

export const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
