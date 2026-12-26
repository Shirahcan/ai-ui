import { useEffect, useId, useRef, useState } from 'react';
import { aiVar } from '../../theme';
import { ActionsMenu, type MenuAction } from '../ActionsMenu';
import { Pill, TextButton } from '../parts';
import type { DocumentNote, DocumentNoteAnswer, DocumentNotesState } from './api';
import type { DocumentNoteWords } from './words';

export interface NoteCardProps {
  note: DocumentNote;
  number: number;
  state: DocumentNotesState;
  selected: boolean;
  busy: boolean;
  words: DocumentNoteWords;
  when: (at: string | null) => string;
  onShow: () => void;
  onAnswer: (text: string) => Promise<boolean>;
  onReword: (text: string) => Promise<boolean>;
  onDone: (done: boolean) => void;
  onSend: () => void;
  onRemove: () => void;
}

/** One note in the list: where it is, who sees it, what was said, and what this person may do about it. */
export function NoteCard({ note, number, state, selected, busy, words, when, onShow, onAnswer, onReword, onDone, onSend, onRemove }: NoteCardProps) {
  const [open, setOpen] = useState<'answer' | 'change' | 'remove' | null>(null);
  const { team, may_write: mayWrite, sent_to: to } = state;
  const close = () => setOpen(null);
  const closing = { label: note.done_at ? words.openAgain : words.markDone, onPick: () => onDone(note.done_at === null) };
  // The team keeps the list, so what they may do is behind one kebab. For the person it was sent to, answering IS the page.
  const actions: MenuAction[] = !team ? [] : [
    ...(note.sent_at === null && to !== null ? [{ label: words.sendOne, onPick: onSend }] : []),
    { label: words.answer, onPick: () => setOpen('answer') },
    ...(note.sent_at === null ? [{ label: words.change, onPick: () => setOpen('change') }] : []),
    closing,
    { label: words.remove, onPick: () => setOpen('remove'), danger: true },
  ];

  return (
    <li data-card={note.id} className={`rounded-2xl border bg-white p-3 text-sm ${selected ? 'ring-2 ring-blue-500' : ''}`} style={{ borderColor: aiVar('--ai-border') }}>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={onShow} aria-label={words.show(number)} className="inline-flex min-h-9 items-center gap-2 rounded-full pr-2 font-semibold text-slate-900 outline-none hover:underline focus-visible:ring-2">
          <span aria-hidden="true" className="flex h-7 min-w-7 items-center justify-center rounded-full bg-slate-800 px-1 text-xs font-bold text-white">{number}</span>
          {words.page(note.page)}
        </button>
        {team && <Status note={note} text={note.sent_at === null ? words.onlyTeam : to ? words.sentTo(to) : words.sent} />}
        {note.done_at && <Chip look="bg-emerald-100 text-emerald-900">{words.isDone}</Chip>}
        {mayWrite && team && open === null && <span className="ml-auto"><ActionsMenu label={words.actions(number)} actions={actions} disabled={busy} /></span>}
      </div>
      {open === 'change'
        ? <Writing label={words.writeNote} first={note.text} busy={busy} save={words.save} cancel={words.cancel} onClose={close} onSave={async (t) => { if (await onReword(t)) close(); }} />
        : <Words said={note} words={words} when={when} />}
      {note.answers.length > 0 && (
        <ul className="mt-2 space-y-2 border-l-2 border-slate-200 pl-3">
          {note.answers.map((a) => <li key={a.id}><Words said={a} words={words} when={when} aside={team && a.team_only ? words.teamAnswer : undefined} /></li>)}
        </ul>
      )}
      {mayWrite && open === 'answer' && (
        <Writing label={words.yourAnswer} busy={busy} save={words.sendAnswer} cancel={words.cancel} onClose={close}
          about={!team ? undefined : note.sent_at === null ? words.answerIsPrivate : to ? words.answerIsRead(to) : undefined}
          onSave={async (t) => { if (await onAnswer(t)) close(); }} />
      )}
      {mayWrite && open === 'remove' && (
        <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-red-50 px-3 py-2 text-red-900">
          <span className="min-w-0 flex-1">{note.sent_at !== null && to ? words.removeSent(to) : words.removeSure}</span>
          <Pill busy={busy} onClick={onRemove}>{words.remove}</Pill>
          <TextButton onClick={close}>{words.keep}</TextButton>
        </div>
      )}
      {mayWrite && !team && open === null && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Pill filled={note.done_at === null} disabled={busy} onClick={() => setOpen('answer')}>{words.answer}</Pill>
          <Pill disabled={busy} onClick={closing.onPick}>{closing.label}</Pill>
        </div>
      )}
    </li>
  );
}

function Words({ said, words, when, aside }: { said: DocumentNote | DocumentNoteAnswer; words: DocumentNoteWords; when: (at: string | null) => string; aside?: string }) {
  return (
    <>
      <p className="mt-1 whitespace-pre-wrap break-words text-slate-900">{said.text}</p>
      <p className="mt-0.5 text-xs text-slate-600">{[said.mine ? words.you : said.by, when(said.at), aside].filter(Boolean).join(' · ')}</p>
    </>
  );
}

const Status = ({ note, text }: { note: DocumentNote; text: string }) => (
  <Chip look={note.sent_at === null ? 'border border-dashed border-amber-700 bg-amber-50 text-amber-900' : 'bg-blue-100 text-blue-900'}>{text}</Chip>
);

const Chip = ({ look, children }: { look: string; children: string }) => <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${look}`}>{children}</span>;

/** Writing a note, or an answer to one. */
export function Writing({ label, first = '', about, busy, save, cancel, drafts, onSave, onClose }: {
  label: string;
  first?: string;
  about?: string;
  busy: boolean;
  save: string;
  cancel: string;
  /** Offers to draft it (1.216.0). `ask` rejects when it cannot; the product has shown why. */
  drafts?: { ask: (said: string, stop: AbortSignal) => Promise<string | null>; words: DocumentNoteWords };
  onSave: (text: string) => Promise<void> | void;
  onClose: () => void;
}) {
  const id = useId();
  const [text, setText] = useState(first);
  const [draft, setDraft] = useState<{ is: 'asked' } | { is: 'nothing' } | { is: 'made'; text: string; before: string } | null>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort(), []);

  const ask = async () => {
    const mine = new AbortController();
    stop.current = mine;
    setDraft({ is: 'asked' });
    const said = text.trim();
    let made: string | null;
    try {
      made = await drafts!.ask(said, mine.signal);
    } catch {
      if (!mine.signal.aborted) setDraft(null);
      return;
    }
    if (mine.signal.aborted) return;
    setDraft(made ? { is: 'made', text: made, before: said } : { is: 'nothing' });
    if (made) setText(made);
  };
  const asking = draft?.is === 'asked';
  return (
    <form className="mt-2 space-y-2" onSubmit={(e) => { e.preventDefault(); if (text.trim() !== '') void onSave(text.trim()); }}>
      <label htmlFor={id} className="block text-sm font-medium text-slate-800">{label}</label>
      <textarea id={id} autoFocus rows={3} maxLength={2000} value={text} readOnly={asking} aria-busy={asking || undefined} onChange={(e) => setText(e.target.value)}
        className="w-full rounded-xl border bg-white p-3 text-sm outline-none focus-visible:ring-2" style={{ borderColor: aiVar('--ai-border'), color: aiVar('--ai-fg') }} />
      {about && <p className="text-xs text-slate-600">{about}</p>}
      {drafts && draft && (
        <p role="status" className="text-xs text-slate-700">
          {asking ? drafts.words.drafting : draft.is === 'nothing' ? drafts.words.noDraft : drafts.words.drafted}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Pill filled type="submit" busy={busy} disabled={asking || text.trim() === ''}>{save}</Pill>
        {drafts && <Pill busy={asking} disabled={busy} onClick={() => void ask()}>{drafts.words.draft}</Pill>}
        {drafts && draft?.is === 'made' && draft.before !== '' && text === draft.text && (
          <TextButton onClick={() => { setText(draft.before); setDraft(null); }}>{drafts.words.yourWords}</TextButton>
        )}
        <TextButton onClick={onClose}>{cancel}</TextButton>
      </div>
    </form>
  );
}
