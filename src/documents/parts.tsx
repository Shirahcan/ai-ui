import type { ButtonHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';
import { aiVar } from '../theme';
import type { DocumentLanguageOption } from './types';
import { useDocumentWords } from './words';

const PILL = 'inline-flex min-h-9 items-center justify-center gap-2 rounded-full px-4 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60';

/** One button shape for the whole viewer: filled for the step that matters, outlined for the others. */
export function Pill({ filled = false, busy = false, children, disabled, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { filled?: boolean; busy?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || busy}
      className={`${PILL} ${filled ? '' : 'border bg-white hover:bg-slate-50'}`}
      style={filled
        ? { background: aiVar('--ai-accent'), color: aiVar('--ai-accent-fg') }
        : { borderColor: aiVar('--ai-border'), color: aiVar('--ai-fg') }}
    >
      {busy && <Spinner />}
      {children}
    </button>
  );
}

export function TextButton(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      {...props}
      className="min-h-9 rounded px-1 text-sm font-medium underline underline-offset-2 outline-none hover:no-underline focus-visible:ring-2 disabled:opacity-60"
      style={{ color: aiVar('--ai-accent') }}
    />
  );
}

export function Spinner() {
  return <span aria-hidden="true" className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none" />;
}

export function Note({ tone = 'plain', role, children }: { tone?: 'plain' | 'warn' | 'bad'; role?: 'note' | 'status' | 'alert'; children: ReactNode }) {
  const look = { plain: 'bg-slate-50 text-slate-700', warn: 'border border-amber-200 bg-amber-50 text-amber-900', bad: 'bg-red-50 text-red-800' }[tone];
  return <div role={role} className={`rounded-2xl px-4 py-3 text-sm ${look}`}>{children}</div>;
}

/** The phone's own list: long, searchable by typing, and reachable with any keyboard. */
export function LanguageSelect({ options, empty, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { options: DocumentLanguageOption[]; empty: string }) {
  const { languageName } = useDocumentWords();
  return (
    <select
      {...rest}
      className="min-h-9 max-w-full rounded-full border bg-white py-1 pl-4 pr-8 text-sm outline-none focus-visible:ring-2"
      style={{ borderColor: aiVar('--ai-border'), color: aiVar('--ai-fg') }}
    >
      <option value="">{empty}</option>
      {options.map((o) => (
        <option key={o.code} value={o.code}>{optionName(languageName(o.code, o.name), o.own_name)}</option>
      ))}
    </select>
  );
}

/** "French (Français)", and only once when both read the same. */
function optionName(name: string, own: string): string {
  return name.toLowerCase() === own.toLowerCase() ? own : `${name} (${own})`;
}
