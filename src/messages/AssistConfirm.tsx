import { useState } from 'react';
import { ActionConfirm, type AssistantActionOutcome, type AssistantActionResult } from './ActionConfirm';

/** A saved task the assistant offers to do in the reader's own tab (`assist_confirm`), as the service sends it. */
export interface AssistantAssist {
  assistId: string;
  title: string;
  description: string | null;
  /** "I am about to press **Save**." lines: each change waits for the reader's yes in the tab. */
  changes: string[];
  /** Steps the reader presses themselves (a payment, a signature): the run ends there. */
  yours: string[];
  inputs: Array<{ name: string; label: string; value: string | null }>;
  /** Set when there is no saved task yet and the card offers to MAKE one for this goal (assistId is then ''). */
  craftGoal?: string | null;
  /**
   * Set when an admin is AUTHORING the task for other people (not asking for it to be done for them): who it is for.
   * Empty when the task is made for the reader themselves.
   */
  craftAudiences?: string[];
}

const FIELD =
  'mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none'
  + ' focus:border-[var(--ai-accent)] focus:ring-2 focus:ring-[var(--ai-accent)]/20';

/** `**bold**` only; nothing else in a line is parsed. */
function Line({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
        part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : <span key={i}>{part}</span>,
      )}
    </>
  );
}

/**
 * "Do it for me" (Portify plan porter-assist 06): what the task will do, what the reader presses themselves, and the
 * details it still needs, asked for here. Confirming STARTS the run; the product's tab runtime carries it out and
 * asks before every change, so this card never claims the task is done.
 */
export function AssistConfirm({
  assist,
  settled,
  settledSummary,
  onStart,
  onCancel,
  onNavigate,
}: {
  assist: AssistantAssist;
  settled?: AssistantActionOutcome;
  settledSummary?: string;
  /** For a "Make it" card, called with no inputs: the goal and audiences come from the card itself. */
  onStart: (inputs: Record<string, string>) => Promise<AssistantActionResult | void>;
  onCancel?: () => void;
  onNavigate?: (url: string) => void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(assist.inputs.map((i) => [i.name, i.value ?? ''])),
  );
  const missing = assist.inputs.filter((i) => (values[i.name] ?? '').trim() === '');

  if (assist.craftGoal) {
    const forOthers = (assist.craftAudiences ?? []).length > 0;
    return (
      <ActionConfirm
        title={assist.title}
        detail={
          <p className="text-sm text-slate-700">
            {forOthers
              ? `I read the screens ${(assist.craftAudiences ?? []).map((a) => `${a}s`).join(', ')} see and write the steps in a card you can follow. It stays a draft you review; nobody else sees it until you make it live.`
              : 'I read the screens this takes and write the steps in a card you can follow. Then you use it, or send it back with what to change. It runs in your tab and asks before every change.'}
          </p>
        }
        confirmLabel={forOthers ? 'Write it' : 'Make it'}
        cancelLabel="Not now"
        settled={settled}
        settledSummary={settledSummary}
        onConfirm={async () => {
          const result = await onStart({});
          return { summary: 'I have started making it. Follow along in the card at the bottom of your screen.', ...(result ?? {}) };
        }}
        onCancel={onCancel}
        onNavigate={onNavigate}
      />
    );
  }

  const start = async (): Promise<AssistantActionResult | void> => {
    if (missing.length > 0) throw new Error(`I still need: ${missing.map((i) => i.label).join(', ')}.`);
    const result = await onStart(values);
    return { summary: 'Started. I am doing it in this tab and will ask before every change.', ...(result ?? {}) };
  };

  const detail = (
    <div className="space-y-3 text-sm text-slate-700">
      {assist.description ? <p>{assist.description}</p> : null}
      {assist.changes.length > 0 ? (
        <div>
          <p className="font-medium text-slate-800">I ask before each of these:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {assist.changes.map((c, i) => <li key={i}><Line text={c} /></li>)}
          </ul>
        </div>
      ) : null}
      {assist.yours.length > 0 ? (
        <div>
          <p className="font-medium text-slate-800">You press this yourself:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5">
            {assist.yours.map((c, i) => <li key={i}><Line text={c} /></li>)}
          </ul>
        </div>
      ) : null}
      {assist.inputs.length > 0 && settled !== 'done' && settled !== 'started' ? (
        <div className="space-y-2">
          {assist.inputs.map((i) => (
            <label key={i.name} className="block text-xs font-medium text-slate-600">
              {i.label}
              <input
                className={FIELD}
                value={values[i.name] ?? ''}
                onChange={(e) => setValues((v) => ({ ...v, [i.name]: e.target.value }))}
              />
            </label>
          ))}
        </div>
      ) : null}
    </div>
  );

  return (
    <ActionConfirm
      title={assist.title}
      detail={detail}
      confirmLabel="Do it for me"
      cancelLabel="Not now"
      settled={settled}
      settledSummary={settledSummary}
      onConfirm={start}
      onCancel={onCancel}
      onNavigate={onNavigate}
    />
  );
}
