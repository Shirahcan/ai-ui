import { useEffect, useId, useState } from 'react';
import { aiVar } from '../theme';
import { Note, Pill, Spinner, TextButton } from './parts';
import type { TranslatedPassage } from './types';
import { useDocumentWords } from './words';

const FIELD = 'block w-full rounded-2xl border bg-white px-3 py-2 text-sm text-slate-900 outline-none focus-visible:ring-2';

/** Something in the translation is wrong: set a passage right (a reader who may), or tell the team. */
export function Mistakes({ language, load, onCorrect, onReport, onError }: {
  language: string;
  load: () => Promise<TranslatedPassage[]>;
  onCorrect?: (original: string, text: string | null) => Promise<boolean>;
  onReport: (note: string) => Promise<boolean>;
  onError: (error: unknown) => void;
}) {
  const { words } = useDocumentWords();
  const [open, setOpen] = useState<'correct' | 'report' | null>(null);

  return (
    <section aria-label={words.mistakes} className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-3 text-sm text-slate-700">
        <span>{words.somethingWrong(language)}</span>
        {onCorrect && <TextButton aria-expanded={open === 'correct'} onClick={() => setOpen(open === 'correct' ? null : 'correct')}>{words.correctPassage}</TextButton>}
        <TextButton aria-expanded={open === 'report'} onClick={() => setOpen(open === 'report' ? null : 'report')}>{words.reportProblem}</TextButton>
      </div>
      {onCorrect && open === 'correct' && <Passages load={load} onCorrect={onCorrect} onError={onError} />}
      {open === 'report' && <Report onReport={onReport} />}
    </section>
  );
}

function Passages({ load, onCorrect, onError }: Required<Pick<Parameters<typeof Mistakes>[0], 'load' | 'onCorrect' | 'onError'>>) {
  const { words } = useDocumentWords();
  const [passages, setPassages] = useState<TranslatedPassage[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [find, setFind] = useState('');

  useEffect(() => {
    let gone = false;
    load().then(
      (p) => { if (!gone) setPassages(p); },
      (e) => { if (!gone) { setFailed(true); onError(e); } },
    );
    return () => { gone = true; };
  }, [load, onError]);

  if (failed) return <Note tone="bad" role="alert">{words.passagesFailed}</Note>;
  if (passages === null) return <Note role="status"><span className="flex items-center gap-2"><Spinner /> {words.openingPassages}</span></Note>;

  const wanted = find.trim().toLowerCase();
  const found = passages
    .map((p, index) => ({ ...p, index }))
    .filter((p) => wanted === '' || `${p.original}\n${p.text}`.toLowerCase().includes(wanted));

  const save = async (original: string, text: string | null) => {
    if (!(await onCorrect(original, text))) return false;
    // The same words elsewhere in the document are corrected with it.
    setPassages(passages.map((p) => (p.original === original ? { ...p, text: text ?? p.first_text, corrected: text !== null } : p)));
    return true;
  };

  return (
    <div className="space-y-2 rounded-2xl border p-3" style={{ borderColor: aiVar('--ai-border') }}>
      <p className="text-sm text-slate-600">{words.changedForAll}</p>
      <input type="search" aria-label={words.findPassage} placeholder={words.findPassage} value={find} onChange={(e) => setFind(e.target.value)} className={FIELD} style={{ borderColor: aiVar('--ai-border') }} />
      {found.length === 0
        ? <p className="px-1 py-3 text-sm text-slate-600">{words.noPassage}</p>
        : (
          <ul tabIndex={0} aria-label={words.passages} className="m-0 max-h-80 list-none divide-y divide-slate-100 overflow-y-auto p-0 outline-none focus-visible:ring-2">
            {found.map((p) => <Passage key={p.index} passage={p} onSave={(text) => save(p.original, text)} />)}
          </ul>
        )}
    </div>
  );
}

function Passage({ passage, onSave }: { passage: TranslatedPassage; onSave: (text: string | null) => Promise<boolean> }) {
  const { words } = useDocumentWords();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field = useId();

  const send = async (text: string | null) => {
    setBusy(true);
    const saved = await onSave(text).catch(() => false);
    setBusy(false);
    if (saved) setDraft(null);
  };

  return (
    <li className="grid gap-2 px-1 py-3 text-sm sm:grid-cols-2 sm:gap-4">
      <p dir="auto" className="m-0 whitespace-pre-line break-words text-slate-500">{passage.original}</p>
      {draft === null ? (
        <div className="space-y-1">
          <p dir="auto" className="m-0 whitespace-pre-line break-words text-slate-900">{passage.text}</p>
          <p className="m-0 flex flex-wrap items-center gap-x-3">
            {passage.corrected && <span className="text-xs font-medium text-emerald-700">{words.isCorrected}</span>}
            <TextButton disabled={busy} aria-label={words.correctThis(passage.text.slice(0, 60))} onClick={() => setDraft(passage.text)}>{words.correct}</TextButton>
            {passage.corrected && <TextButton disabled={busy} aria-label={words.undoThis(passage.text.slice(0, 60))} onClick={() => void send(null)}>{words.undo}</TextButton>}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          <label htmlFor={field} className="sr-only">{words.shouldSay}</label>
          <textarea id={field} autoFocus dir="auto" rows={3} value={draft} onChange={(e) => setDraft(e.target.value)} className={FIELD} style={{ borderColor: aiVar('--ai-border') }} />
          <div className="flex flex-wrap items-center gap-2">
            <Pill filled busy={busy} disabled={draft.trim() === '' || draft.trim() === passage.text} onClick={() => void send(draft.trim())}>{words.saveCorrection}</Pill>
            <TextButton onClick={() => setDraft(null)}>{words.cancel}</TextButton>
          </div>
        </div>
      )}
    </li>
  );
}

function Report({ onReport }: { onReport: (note: string) => Promise<boolean> }) {
  const { words } = useDocumentWords();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const field = useId();

  if (sent) return <Note role="status">{words.reportSent}</Note>;

  return (
    <div className="space-y-2 rounded-2xl border p-3" style={{ borderColor: aiVar('--ai-border') }}>
      <label htmlFor={field} className="block text-sm text-slate-700">{words.whatIsWrong}</label>
      <textarea id={field} rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} className={FIELD} style={{ borderColor: aiVar('--ai-border') }} />
      <Pill
        filled
        busy={busy}
        disabled={note.trim() === ''}
        onClick={() => {
          setBusy(true);
          void onReport(note.trim()).then((done) => { setBusy(false); setSent(done); });
        }}
      >
        {words.sendReport}
      </Pill>
    </div>
  );
}
