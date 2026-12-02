import React, { useState } from 'react';
import { shoot } from './shot';
import type { WalkNote, WalkNoteKind } from './types';

const KINDS: Array<{ value: WalkNoteKind; label: string }> = [
  { value: 'confusing', label: 'Hard to use' },
  { value: 'idea', label: 'Idea or automation' },
  { value: 'content', label: 'Wording' },
  { value: 'bug', label: 'Broken' },
];

/**
 * "Add note" on the walk card (testing meeting 2026-12-02; owner: "the testers are allowed to incrementally add notes
 * via an 'add note' CTA even while the walk is running"). A note is NOT tied to a check: it is what the tester noticed
 * at that moment, with an optional kind and picture. Writing one never pauses or stops the walk, and a tester can add
 * as many as they like. The product decides where notes live (`onSave`).
 */
export function NoteComposer({ walkId, onSave }: { walkId: string; onSave: (walkId: string, note: WalkNote) => Promise<void> }): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [kind, setKind] = useState<WalkNoteKind | null>(null);
  const [picture, setPicture] = useState<Blob | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setText('');
    setKind(null);
    setPicture(null);
    setFiles([]);
    setError(null);
  };

  const takePicture = async () => {
    setError(null);
    const image = await shoot();
    if (image) setPicture(image);
    else setError('The picture of the page could not be taken. Attach a file instead.');
  };

  const save = async () => {
    if (text.trim() === '') return;
    setBusy(true);
    setError(null);
    try {
      await onSave(walkId, { text: text.trim(), kind, page: typeof window === 'undefined' ? '' : window.location.pathname + window.location.search, picture, files });
      setSaved((n) => n + 1);
      reset();
      setOpen(false);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'The note was not saved.');
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <div className="mt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="whitespace-nowrap rounded-full bg-slate-900/5 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none hover:bg-slate-900/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]"
        >
          Add note
        </button>
        {saved > 0 ? <span className="text-xs text-emerald-700">{saved === 1 ? '1 note saved' : `${saved} notes saved`} on this walk</span> : null}
      </div>
    );
  }

  return (
    <div className="mt-2 space-y-2 rounded-xl border border-slate-200 bg-white/90 p-2">
      <textarea
        aria-label="Your note"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        placeholder="What did you notice? The walk keeps going while you write."
        className="w-full resize-y rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#4361EE]"
      />
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="What kind of note">
        {KINDS.map((k) => (
          <button
            key={k.value}
            type="button"
            aria-pressed={kind === k.value}
            onClick={() => setKind(kind === k.value ? null : k.value)}
            className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE] ${kind === k.value ? 'bg-[#4361EE] text-white' : 'bg-slate-900/5 text-slate-700 hover:bg-slate-900/10'}`}
          >
            {k.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <button
          type="button"
          onClick={() => void takePicture()}
          className="whitespace-nowrap rounded-full bg-slate-900/5 px-2.5 py-1 text-slate-700 outline-none hover:bg-slate-900/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]"
        >
          {picture ? 'Picture of the page taken' : 'Add a picture of the page'}
        </button>
        <label className="cursor-pointer whitespace-nowrap rounded-full bg-slate-900/5 px-2.5 py-1 text-slate-700 hover:bg-slate-900/10">
          {files.length > 0 ? `${files.length} file${files.length === 1 ? '' : 's'} attached` : 'Attach a file or sketch'}
          <input type="file" multiple className="sr-only" onChange={(e) => setFiles(Array.from(e.target.files ?? []))} />
        </label>
      </div>
      {error ? <p className="text-xs text-red-700">{error}</p> : null}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy || text.trim() === ''}
          onClick={() => void save()}
          className="whitespace-nowrap rounded-full bg-[#4361EE] px-3 py-1.5 text-xs font-semibold text-white outline-none hover:bg-[#3651d4] focus-visible:ring-2 focus-visible:ring-[#4361EE] disabled:opacity-50"
        >
          {busy ? 'Saving…' : 'Save note'}
        </button>
        <button
          type="button"
          onClick={() => {
            reset();
            setOpen(false);
          }}
          className="whitespace-nowrap rounded-full bg-slate-900/5 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none hover:bg-slate-900/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
