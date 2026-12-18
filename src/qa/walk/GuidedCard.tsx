import React, { useEffect, useRef, useState } from 'react';
import { shoot } from './shot';
import { NoteComposer } from './NoteComposer';
import { GuidedPeople } from './GuidedPeople';
import { GuidedSteps } from './GuidedSteps';
import { GuidedExtras } from './GuidedExtras';
import { GuidedSceneHeader, GuidedSceneVerdict } from './GuidedScene';
import { useGuidedServerItems } from './useGuidedServerItems';
import { noteJump, samePerson } from './guided';
import { fill } from './types';
import type { GuidedVerdict, Walk, WalkAdapter } from './types';

/** The guide with this run's values; a `{= expr }` it cannot work out here is shown as written, never a crash. */
function fillOrAsWritten<T>(guide: T, saved: Record<string, string>): T {
  try {
    return fill(guide, saved);
  } catch {
    return guide;
  }
}

/**
 * The tester's card for a guided run ("Run it myself", owner 2026-12-02): the setup is done and they are on the start
 * page, as the right person. The card stays on every page until they give a verdict: what to do, what to look for (a
 * tick-list), the test documents the check uses, and Passed / Failed / Blocked with their own words, or Abandon.
 *
 * Bounded to the viewport with ONE scroller (its body; the overlay around it does not scroll), so Finish is reachable on
 * a short screen.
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
  const guide = walk.guided ? fillOrAsWritten(walk.guided, walk.saved ?? {}) : null;
  // The tester's place, from the server (owner 2026-12-07): a person switch reloads the page, and the card picks up here.
  const [ticked, setTicked] = useState<number[]>(() => walk.guided?.progress?.seen ?? []);
  const [done, setDone] = useState<number[]>(() => walk.guided?.progress?.done ?? []);
  const [switching, setSwitching] = useState<string | null>(null);
  const resumed = useRef(false);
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

  // A "Jump to" that had to switch person first: the page reloaded as them, so open the item's page now (once).
  useEffect(() => {
    if (resumed.current) return;
    resumed.current = true;
    const jump = walk.guided?.progress?.jump;
    if (!jump) return;
    const item = (walk.guided?.items ?? []).find((it) => it.path === jump);
    // Still not them: the runtime is switching the tab, and this card opens again after that reload.
    if (item?.person && !samePerson(item.person, adapter.whoAmI())) return;
    noteJump(jump);
    adapter.navigate(jump);
    void adapter.guidedProgress?.(walk.id, { done, seen: ticked, jump: null }).catch(() => undefined);
  }, [adapter, walk, done, ticked]);

  // What no tester can do, the platform does when the tester reaches it (Portify owner 2026-12-10). A passed item is
  // ticked done for them; `toggleDone` is defined below and only ever called after this render.
  const server = useGuidedServerItems({
    walkId: walk.id, adapter, items: guide?.items ?? [], done, prepared: guide?.prepared,
    onDone: (i) => toggleDone(i, true), onNote: setNote,
  });

  if (!guide) return null;

  const people = guide.people ?? [];
  const items = guide.items ?? [];
  const me = adapter.whoAmI();
  // A flow walked by hand (Portify owner 2026-12-18): the card is the current scene's, with a verdict per scene.
  const scenes = guide.scenes ?? [];
  const story = scenes.length > 0;
  const at = guide.scene_index ?? 0;

  // Every change to the tester's place is kept on the run, so a reload (a person switch) does not lose it.
  const persist = async (nextDone: number[], nextSeen: number[], jump: string | null) => {
    if (!adapter.guidedProgress) return;
    try {
      await adapter.guidedProgress(walk.id, { done: nextDone, seen: nextSeen, jump });
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    }
  };

  const become = async (email: string, jump: string | null) => {
    if (!adapter.guidedAs) return;
    setSwitching(email);
    setNote(null);
    try {
      await persist(done, ticked, jump);
      // The run now acts as them; the runtime's next look switches the tab (a reload) and the card opens again as
      // them. "Switching…" stays until then.
      await adapter.guidedAs(walk.id, email);
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
      setSwitching(null);
    }
  };

  const jumpTo = (i: number) => {
    const item = items[i];
    if (!item) return;
    if (item.person && !samePerson(item.person, me)) {
      void become(item.person, item.path);
      return;
    }
    if (item.path) {
      noteJump(item.path);
      adapter.navigate(item.path);
    }
  };

  const toggleDone = (i: number, isDone: boolean) => {
    const next = isDone ? [...done.filter((x) => x !== i), i] : done.filter((x) => x !== i);
    setDone(next);
    void persist(next, ticked, null);
  };

  const toggleSeen = (i: number, isSeen: boolean) => {
    const next = isSeen ? [...ticked.filter((x) => x !== i), i] : ticked.filter((x) => x !== i);
    setTicked(next);
    void persist(done, next, null);
  };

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
    // Fills the overlay, which is bounded and does not scroll for this card: the body below is the ONE scroller.
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="shrink-0">
        <p className="font-semibold text-slate-900">{story ? 'Your story' : 'Your test'}: {story ? guide.title : title}</p>
        {story ? (
          <GuidedSceneHeader scenes={scenes} at={at} actingAs={walk.acting_as} />
        ) : (
          <p className="mt-1 text-xs text-slate-500">
            Set up and ready{walk.acting_as ? `, you are ${walk.acting_as}` : ''}. Test it, then say how it went.
          </p>
        )}
      </div>

      <div className="mt-3 min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
        <GuidedPeople people={people} me={me} busy={switching} canSwitch={!!adapter.guidedAs} onBecome={(email) => void become(email, null)} />

        <GuidedSteps
          items={items}
          people={people}
          me={me}
          done={done}
          files={files}
          canJump={switching === null}
          outcome={guide.expect}
          seen={ticked}
          onToggle={toggleDone}
          serverResults={server.results}
          serverRunning={server.running}
          onRunServer={adapter.guidedServerItem ? (i) => void server.run(i) : null}
          preparing={guide.prepared === 'pending'}
          onSeen={toggleSeen}
          onJump={jumpTo}
          onNote={setNote}
        />

        {/* The check's own words, for a run started before the card had a checklist. */}
        {items.length === 0 && guide.do.length > 0 ? (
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

        {/* With parts, these are the last part's expectations; on their own only for a run without a checklist. */}
        {items.length === 0 && guide.expect.length > 0 ? (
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
                      onChange={(ev) => toggleSeen(i, ev.target.checked)}
                    />
                    <span>{e}</span>
                  </label>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <GuidedExtras walkId={walk.id} adapter={adapter} records={guide.records ?? []} onNote={setNote} />

        {story ? <GuidedSceneVerdict walk={walk} adapter={adapter} scenes={scenes} at={at} onEnded={onEnded} onNote={setNote} /> : null}

        {story ? null : <section aria-label="Your verdict">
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
        </section>}
        {note ? <p className="text-xs text-red-700">{note}</p> : null}
      </div>

      {adapter.addNote ? <NoteComposer walkId={walk.id} onSave={adapter.addNote.bind(adapter)} /> : null}
      {story ? null : <div className="mt-3 flex shrink-0 flex-wrap gap-2">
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
      </div>}
    </div>
  );
}
