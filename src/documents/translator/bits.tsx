import { useId, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { aiVar } from '../../theme';
import type { TranslationRuleShown } from './api';
import { useTranslationPackWords } from './words';

const BOX = 'w-full rounded-2xl border bg-white px-4 py-2.5 text-base outline-none focus-visible:ring-2 disabled:opacity-60 sm:text-sm';
const line = { borderColor: aiVar('--ai-border'), color: aiVar('--ai-fg') };

/** A star after what cannot be left empty. Drawn by the style and hidden from readers, who hear `required` from the control itself. */
export const Needed = () => <span data-required="" aria-hidden="true" className="ml-0.5 text-red-600 after:content-['*']" />;

/** "* Required", at the top of a form with a star in it. */
export function NeededLine() {
  const { words } = useTranslationPackWords();
  return <p className="text-sm text-slate-600"><span aria-hidden="true" className="text-red-600">*</span> {words.needed}</p>;
}

export function Field({ label, help, wrong, needed = false, children }: { label: string; needed?: boolean; help?: string; wrong?: string; children: (props: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true }) => ReactNode }) {
  const id = useId();
  const about = wrong ?? help;
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-slate-800">{label}{needed && <Needed />}</label>
      {children({ id, ...(about ? { 'aria-describedby': `${id}-about` } : {}), ...(wrong ? { 'aria-invalid': true as const } : {}) })}
      {about && <p id={`${id}-about`} className={`text-xs ${wrong ? 'text-red-700' : 'text-slate-600'}`}>{about}</p>}
    </div>
  );
}

export const TextBox = (props: InputHTMLAttributes<HTMLInputElement>) => <input {...props} className={BOX} style={line} />;
export const LongBox = (props: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={3} {...props} className={BOX} style={line} />;

/** A tick or a choice with its words, the whole line pressable. */
export function Choice({ type, children, ...rest }: InputHTMLAttributes<HTMLInputElement> & { type: 'checkbox' | 'radio'; children: ReactNode }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-2xl border bg-white px-4 py-3 text-sm text-slate-800 has-[:checked]:bg-slate-50 has-[:focus-visible]:ring-2" style={line}>
      <input {...rest} type={type} className="mt-0.5 h-4 w-4 shrink-0" style={{ accentColor: aiVar('--ai-accent') }} />
      <span className="min-w-0">{children}{type === 'checkbox' && rest.required && <Needed />}</span>
    </label>
  );
}

export function Barred({ rule }: { rule: TranslationRuleShown }) {
  return <ul className="list-disc space-y-0.5 pl-5 text-sm text-slate-700">{rule.barred.map((b) => <li key={b.key}>{b.label}</li>)}</ul>;
}

export function RuleSource({ rule }: { rule: TranslationRuleShown }) {
  const { words, plainDay } = useTranslationPackWords();
  return (
    <p className="text-xs text-slate-600">
      {words.ruleFrom(rule.authority, plainDay(rule.read_on))}{' '}
      <a href={rule.source_url} target="_blank" rel="noopener noreferrer" className="font-medium underline underline-offset-2">{words.readRule}</a>
    </p>
  );
}
