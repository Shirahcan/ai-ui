/**
 * Porter's question on the work card (plan porter-work-sessions 09b): choices, free text, or a picker for a case, a
 * person or a page. Any number of rounds; each answer goes back through `onAnswer` and the session carries on.
 * Pickers search through the product's own `search` callback (ai-ui never fetches).
 */
import * as React from 'react';

export type WorkQuestionKind = 'choices' | 'text' | 'pick_case' | 'pick_person' | 'pick_page';

export interface WorkQuestionData {
  question: string;
  kind: WorkQuestionKind;
  choices?: string[];
}

export interface WorkPickOption {
  id: string;
  label: string;
  hint?: string;
}

export type WorkAnswer = { choice: string } | { text: string } | { picked: WorkPickOption };

export interface WorkQuestionProps {
  question: WorkQuestionData;
  onAnswer: (answer: WorkAnswer) => Promise<void>;
  /** For the pickers: the product's search (its own API client, so errors reach its own error surface). */
  search?: (kind: 'case' | 'person' | 'page', words: string) => Promise<WorkPickOption[]>;
  /** Choices also take an answer in the person's own words (default). Off where only a choice makes sense (the budget). */
  allowText?: boolean;
}

const PICK: Record<string, 'case' | 'person' | 'page'> = { pick_case: 'case', pick_person: 'person', pick_page: 'page' };

const field = 'w-full rounded-xl border border-slate-200 bg-white/80 px-3 py-2 text-sm text-slate-800 outline-none focus:border-[#4361EE] focus:ring-2 focus:ring-[#4361EE]/20';
const primary = 'whitespace-nowrap rounded-full bg-[#4361EE] px-4 py-1.5 text-xs font-semibold text-white outline-none hover:bg-[#3651d4] focus-visible:ring-2 focus-visible:ring-[#4361EE] disabled:opacity-60';
// A choice is often a whole sentence: it WRAPS inside the card (the usual nowrap would push it past the card's edge).
const choice = 'max-w-full whitespace-normal break-words text-left rounded-2xl border border-slate-200 bg-white/80 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none hover:border-[#4361EE] hover:text-[#4361EE] focus-visible:ring-2 focus-visible:ring-[#4361EE] disabled:opacity-60';

export function WorkQuestion({ question, onAnswer, search, allowText = true }: WorkQuestionProps): React.JSX.Element {
  const [busy, setBusy] = React.useState(false);
  const [text, setText] = React.useState('');
  const [words, setWords] = React.useState('');
  const [found, setFound] = React.useState<WorkPickOption[] | null>(null);
  const pick = PICK[question.kind];

  const send = async (answer: WorkAnswer) => {
    setBusy(true);
    try {
      await onAnswer(answer);
      setText('');
    } finally {
      setBusy(false);
    }
  };

  const find = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pick || !search || words.trim() === '') return;
    setBusy(true);
    try {
      setFound(await search(pick, words.trim()));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div aria-label="Porter's question" role="group">
      <p className="text-xs font-medium text-[#4361EE]">Porter asks</p>
      <p className="mt-1 break-words text-sm text-slate-900">{question.question}</p>

      {question.kind === 'choices' && (question.choices ?? []).length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {(question.choices ?? []).map((c) => (
            <button key={c} type="button" disabled={busy} onClick={() => void send({ choice: c })} className={choice}>
              {c}
            </button>
          ))}
        </div>
      ) : null}

      {question.kind === 'text' || (question.kind === 'choices' && ((question.choices ?? []).length === 0 || allowText)) ? (
        <form
          className="mt-3 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim() !== '') void send({ text: text.trim() });
          }}
        >
          <label className={question.kind === 'choices' && (question.choices ?? []).length > 0 ? 'text-xs text-slate-600' : 'sr-only'} htmlFor="work-answer">
            {question.kind === 'choices' && (question.choices ?? []).length > 0 ? 'Or say something else' : 'Your answer'}
          </label>
          <textarea id="work-answer" rows={question.kind === 'choices' ? 2 : 3} value={text} onChange={(e) => setText(e.target.value)} className={field} placeholder="Your answer" />
          <button type="submit" disabled={busy || text.trim() === ''} className={primary}>{busy ? 'Sending…' : 'Answer'}</button>
        </form>
      ) : null}

      {pick ? (
        search ? (
          <div className="mt-3 space-y-2">
            <form onSubmit={(e) => void find(e)} className="flex gap-2">
              <label className="sr-only" htmlFor="work-pick">Find a {pick}</label>
              <input id="work-pick" value={words} onChange={(e) => setWords(e.target.value)} className={field} placeholder={`Find a ${pick}`} />
              <button type="submit" disabled={busy || words.trim() === ''} className={primary}>Find</button>
            </form>
            {found !== null && found.length === 0 ? <p className="text-xs text-slate-500">Nothing matches “{words}”.</p> : null}
            {found && found.length > 0 ? (
              <ul className="space-y-1">
                {found.map((o) => (
                  <li key={o.id}>
                    <button type="button" disabled={busy} onClick={() => void send({ picked: o })} className="w-full rounded-xl px-3 py-2 text-left text-xs text-slate-800 outline-none hover:bg-[#4361EE]/5 focus-visible:ring-2 focus-visible:ring-[#4361EE]">
                      <span className="font-medium">{o.label}</span>
                      {o.hint ? <span className="block text-slate-500">{o.hint}</span> : null}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : (
          <p className="mt-3 text-xs text-slate-500">This screen cannot search for a {pick}; answer in words instead.</p>
        )
      ) : null}
    </div>
  );
}
