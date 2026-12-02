import React, { useEffect, useState } from 'react';
import { shoot } from './shot';
import { NoteComposer } from './NoteComposer';
import { fill } from './types';
import type { GuidedVerdict, Walk, WalkAdapter } from './types';

/**
 * The tester's card for a guided run ("Run it myself", owner 2026-12-02): the setup is done and they are on the start
 * page, as the right person. The card stays on every page until they give a verdict: what to do, what to look for (a
 * tick-list), the test documents the check uses, and Passed / Failed / Blocked with their own words, or Abandon.
 *
 * Bounded to the viewport with its own scroller, so Finish is reachable on a short screen.
 *
 * The test files are fetched once when the card opens, so each can be DRAGGED straight onto the page's upload area (or
 * the desktop) as well as downloaded. With Failed or Blocked, the tester can attach a picture of the page (the card left
 * out); the finding keeps its own copy, so the run's clean-up never removes it.
 */

/** A Blob as a data URL, for the verdict's JSON body. */
function toDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('The picture could not be read.'));
    reader.readAsDataURL(blob);
  });
}
export function GuidedCard({ walk, adapter, title, onEnded }: {
  walk: Walk;
  adapter: WalkAdapter;
  title: string;
  onEnded: (walk: Walk, findingId: string | null) => void;
}) {
  // The check's words name what the setup made ({case}, {client}): show this run's own values.
  const guide = walk.guided ? fill(walk.guided, walk.saved ?? {}) : null;
  const [ticked, setTicked] = useState<number[]>([]);
  const [verdict, setVerdict] = useState<GuidedVerdict | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const [picture, setPicture] = useState<string | null>(null);
  const [taking, setTaking] = useState(false);
  // Each test file, fetched once (so it can be dragged: a drag cannot wait for a download).
  const [files, setFiles] = useState<Record<string, { file: File; url: string }>>({});
  const fileKeys = (walk.guided?.files ?? []).map((f) => f.document).join('|');

  useEffect(() => {
    const documents = fileKeys ? fileKeys.split('|') : [];
    let gone = false;
    const made: string[] = [];
    void Promise.all(documents.map(async (document) => {
      try {
        const file = await adapter.specimen(walk.id, document, null);
        const url = URL.createObjectURL(file);
        made.push(url);
        if (!gone) setFiles((f) => ({ ...f, [document]: { file, url } }));
      } catch {
        // Download still asks again, and says why if it fails.
      }
    }));
    return () => {
      gone = true;
      made.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [adapter, walk.id, fileKeys]);

  if (!guide) return null;

  const needsWords = verdict === 'failed' || verdict === 'blocked';
  const canFinish = verdict !== null && (!needsWords || comment.trim().length > 0) && !busy;

  const download = async (document: string, label: string) => {
    setNote(null);
    try {
      const file = files[document]?.file ?? (await adapter.specimen(walk.id, document, null));
      const url = URL.createObjectURL(file);
      const a = window.document.createElement('a');
      a.href = url;
      a.download = file.name || `${label}.pdf`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    }
  };

  // The file itself goes in the drag, so a drop zone on the page receives it; DownloadURL lets Chrome save it when
  // dropped on the desktop.
  const dragOut = (e: React.DragEvent, document: string) => {
    const held = files[document];
    if (!held) {
      e.preventDefault();
      return;
    }
    e.dataTransfer.effectAllowed = 'copy';
    try {
      e.dataTransfer.items.add(held.file);
    } catch {
      // A browser that cannot carry a file in a drag still offers Download.
    }
    try {
      e.dataTransfer.setData('DownloadURL', `${held.file.type || 'application/octet-stream'}:${held.file.name}:${held.url}`);
    } catch {
      // Not every browser knows DownloadURL.
    }
  };

  const takePicture = async () => {
    setTaking(true);
    setNote(null);
    try {
      const image = await shoot();
      if (!image) throw new Error('The page could not be pictured. Describe what you saw in the comment instead.');
      setPicture(await toDataUrl(image));
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setTaking(false);
    }
  };

  const finish = async (v: GuidedVerdict) => {
    if (!adapter.finishGuided) return;
    setBusy(true);
    setNote(null);
    try {
      const done = await adapter.finishGuided(walk.id, v, comment.trim(), ticked, needsWords ? picture : null);
      onEnded(done.walk, done.finding_id);
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const pill = (v: GuidedVerdict, label: string, on: string) => (
    <button
      type="button"
      aria-pressed={verdict === v}
      onClick={() => setVerdict(v)}
      className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE] ${verdict === v ? on : 'bg-slate-900/5 text-slate-700 hover:bg-slate-900/10'}`}
    >
      {label}
    </button>
  );

  return (
    <div className="flex max-h-[calc(100vh-4rem)] flex-col">
      <div className="shrink-0">
        <p className="font-semibold text-slate-900">Your test: {title}</p>
        <p className="mt-1 text-xs text-slate-500">
          Set up and ready{walk.acting_as ? `, you are ${walk.acting_as}` : ''}. Test it, then say how it went.
        </p>
      </div>

      <div className="mt-3 min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
        {guide.do.length > 0 ? (
          <section aria-label="What to do">
            <p className="text-xs font-semibold text-slate-800">What to do</p>
            <ol className="mt-1 list-decimal space-y-1 pl-4 text-xs text-slate-700">
              {guide.do.map((d, i) => <li key={i}>{d}</li>)}
            </ol>
          </section>
        ) : null}

        {guide.files.length > 0 ? (
          <section aria-label="Files for this test">
            <p className="text-xs font-semibold text-slate-800">Files for this test</p>
            <ul className="mt-1 space-y-1">
              {guide.files.map((f) => (
                <li
                  key={f.document}
                  draggable={files[f.document] !== undefined}
                  onDragStart={(e) => dragOut(e, f.document)}
                  title={files[f.document] ? 'Drag it onto the page, or download it' : undefined}
                  className={`flex items-center justify-between gap-2 rounded-lg px-1 text-xs text-slate-700 ${files[f.document] ? 'cursor-grab hover:bg-slate-900/5' : ''}`}
                >
                  <span>{f.label}{files[f.document] ? <span className="ml-1 text-slate-400">(drag onto the page)</span> : null}</span>
                  <button
                    type="button"
                    onClick={() => void download(f.document, f.label)}
                    className="whitespace-nowrap rounded-full bg-[#4361EE]/10 px-3 py-1 text-xs font-medium text-[#4361EE] outline-none hover:bg-[#4361EE]/20 focus-visible:ring-2 focus-visible:ring-[#4361EE]"
                  >
                    Download
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {guide.expect.length > 0 ? (
          <section aria-label="What you should see">
            <p className="text-xs font-semibold text-slate-800">What you should see (tick what you saw)</p>
            <ul className="mt-1 space-y-1.5">
              {guide.expect.map((e, i) => (
                <li key={i}>
                  <label className="flex cursor-pointer items-start gap-2 text-xs text-slate-700">
                    <input
                      type="checkbox"
                      className="mt-0.5 outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]"
                      checked={ticked.includes(i)}
                      onChange={(ev) => setTicked((t) => (ev.target.checked ? [...t, i] : t.filter((x) => x !== i)))}
                    />
                    <span>{e}</span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section aria-label="Your verdict">
          <p className="text-xs font-semibold text-slate-800">How did it go?</p>
          <div className="mt-1 flex flex-wrap gap-2">
            {pill('passed', 'Passed', 'bg-emerald-600 text-white')}
            {pill('failed', 'Failed', 'bg-red-600 text-white')}
            {pill('blocked', 'Blocked', 'bg-amber-500 text-white')}
          </div>
          <label htmlFor={`guided-comment-${walk.id}`} className="mt-2 block text-xs text-slate-600">
            {needsWords ? 'What happened (needed)' : 'Comments (optional)'}
          </label>
          <textarea
            id={`guided-comment-${walk.id}`}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={3}
            className="mt-1 w-full rounded-xl border border-slate-200 bg-white/80 px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#4361EE]"
          />
          {needsWords ? (
            picture ? (
              <div className="mt-2 flex items-center gap-2">
                <img src={picture} alt="Your picture of the page" className="h-14 w-24 rounded-lg border border-slate-200 object-cover object-top" />
                <span className="text-xs text-slate-600">Kept with the finding.</span>
                <button type="button" onClick={() => setPicture(null)} className="whitespace-nowrap rounded-full bg-slate-900/5 px-3 py-1 text-xs font-medium text-slate-700 outline-none hover:bg-slate-900/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]">
                  Remove
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={taking}
                onClick={() => void takePicture()}
                className="mt-2 whitespace-nowrap rounded-full bg-slate-900/5 px-3 py-1 text-xs font-medium text-slate-700 outline-none hover:bg-slate-900/10 focus-visible:ring-2 focus-visible:ring-[#4361EE] disabled:opacity-50"
              >
                {taking ? 'Taking it…' : 'Attach a screenshot'}
              </button>
            )
          ) : null}
        </section>
        {note ? <p className="text-xs text-red-700">{note}</p> : null}
      </div>

      {adapter.addNote ? <NoteComposer walkId={walk.id} onSave={adapter.addNote.bind(adapter)} /> : null}
      <div className="mt-3 flex shrink-0 flex-wrap gap-2">
        <button
          type="button"
          disabled={!canFinish}
          onClick={() => verdict && void finish(verdict)}
          className="whitespace-nowrap rounded-full bg-[#4361EE] px-4 py-1.5 text-xs font-semibold text-white outline-none hover:bg-[#3651d4] focus-visible:ring-2 focus-visible:ring-[#4361EE] disabled:opacity-50"
        >
          {busy ? 'Saving…' : 'Finish'}
        </button>
        {confirmAbandon ? (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => void finish('abandon')}
              className="whitespace-nowrap rounded-full bg-red-600 px-3 py-1.5 text-xs font-medium text-white outline-none focus-visible:ring-2 focus-visible:ring-red-400"
            >
              Yes, abandon and clean up
            </button>
            <button type="button" onClick={() => setConfirmAbandon(false)} className="whitespace-nowrap rounded-full bg-slate-900/5 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none">
              Keep testing
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmAbandon(true)}
            className="whitespace-nowrap rounded-full bg-slate-900/5 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none hover:bg-slate-900/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]"
          >
            Abandon
          </button>
        )}
      </div>
    </div>
  );
}
