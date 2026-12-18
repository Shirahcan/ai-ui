/**
 * A flow walked by hand, scene by scene (Portify owner 2026-12-18: "Walk it myself ... is supposed to mirror the register
 * walks where the tester is told what to do; with ready data to use; should properly support the scenes in flow i.e.
 * the tester is presented scene by scene").
 *
 * The run sets a scene up and waits; the guided card shows that scene's checklist (its own `do`, `expect`, people and
 * files), and these two pieces replace the card's single verdict:
 *  - GuidedSceneHeader: which scene of how many, its title, and the hand-over line that starts it.
 *  - GuidedSceneVerdict: how THIS scene went (with words when it did not), its UX questions, and "Next scene". On the
 *    last scene it also asks for the story's verdict, and "Finish the story" ends it. Abandon stops it at any scene.
 */
import * as React from 'react';

import { isYesNo } from './FlowVerdict';
import { WALK_NUDGE_EVENT } from './WalkRuntime';
import type { GuideScene, GuidedSceneBody, Walk, WalkAdapter } from './types';

const pillOff = 'bg-slate-900/5 text-slate-700 hover:bg-slate-900/10';
const pillBase = 'whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]';
const field = 'mt-1 w-full rounded-xl border border-slate-200 bg-white/80 px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#4361EE]';

export function GuidedSceneHeader({ scenes, at, actingAs }: { scenes: GuideScene[]; at: number; actingAs: string | null }): React.JSX.Element | null {
  const scene = scenes[at];
  if (!scene) return null;

  return (
    <div className="mt-2 rounded-xl bg-[#4361EE]/5 px-3 py-2">
      <p className="text-xs font-semibold text-[#4361EE]">
        Scene {at + 1} of {scenes.length}: {scene.title}
      </p>
      {scene.handover ? <p className="mt-1 text-xs italic text-slate-600">{scene.handover}</p> : null}
      <p className="mt-1 text-xs text-slate-500">
        Set up for you{actingAs ? `, you are ${actingAs}` : ''}. Walk this scene, then say how it went.
      </p>
    </div>
  );
}

type SceneVerdict = GuidedSceneBody['verdict'];

export function GuidedSceneVerdict({ walk, adapter, scenes, at, onEnded, onNote }: {
  walk: Walk;
  adapter: WalkAdapter;
  scenes: GuideScene[];
  at: number;
  onEnded: (walk: Walk, findingId: string | null) => void;
  onNote: (note: string | null) => void;
}): React.JSX.Element | null {
  const [verdict, setVerdict] = React.useState<SceneVerdict | null>(null);
  const [note, setNote] = React.useState('');
  const [choice, setChoice] = React.useState<Record<string, string>>({});
  const [words, setWords] = React.useState<Record<string, string>>({});
  const [story, setStory] = React.useState<'passed' | 'failed' | null>(null);
  const [storyNote, setStoryNote] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [confirmStop, setConfirmStop] = React.useState(false);
  const scene = scenes[at];
  if (!scene) return null;
  const last = at >= scenes.length - 1;
  const needsWords = verdict === 'failed' || verdict === 'blocked';
  const sceneReady = verdict !== null && (!needsWords || note.trim() !== '');
  const storyReady = !last || (story !== null && (story === 'passed' || storyNote.trim() !== ''));
  const ready = sceneReady && storyReady && !busy;

  // A yes / no question's answer is its choice, with any words after it ("No: the button was hidden").
  const answers = (): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const q of scene.ux) {
      const said = [choice[q], words[q]?.trim()].filter(Boolean).join(': ');
      if (said) out[q] = said;
    }
    return out;
  };

  const go = async () => {
    if (!verdict) return;
    setBusy(true);
    onNote(null);
    const body: GuidedSceneBody = { verdict, note: note.trim() || null, ux: answers() };
    try {
      if (last) {
        if (!adapter.finishGuidedFlow || !story) return;
        const done = await adapter.finishGuidedFlow(walk.id, { story, story_note: storyNote.trim() || null, ...body });
        onEnded(done.walk, done.finding_ids[0] ?? null);
        return;
      }
      if (!adapter.guidedNextScene) return;
      await adapter.guidedNextScene(walk.id, body);
      // The next scene's set-up runs now: the walk loop picks it up at once.
      window.dispatchEvent(new Event(WALK_NUDGE_EVENT));
    } catch (e) {
      onNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    if (!adapter.finishGuidedFlow) return;
    setBusy(true);
    onNote(null);
    try {
      const done = await adapter.finishGuidedFlow(walk.id, { story: 'abandon' });
      onEnded(done.walk, null);
    } catch (e) {
      onNote(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  const pill = (v: SceneVerdict, label: string, on: string) => (
    <button type="button" aria-pressed={verdict === v} onClick={() => setVerdict(v)} className={`${pillBase} ${verdict === v ? on : pillOff}`}>
      {label}
    </button>
  );

  return (
    <>
      <section aria-label="How this scene went" className="space-y-2">
        <p className="text-xs font-semibold text-slate-800">How did this scene go?</p>
        <div className="flex flex-wrap gap-2">
          {pill('passed', 'It worked', 'bg-emerald-600 text-white')}
          {pill('failed', 'Something was wrong', 'bg-red-600 text-white')}
          {pill('blocked', 'I could not do it', 'bg-amber-500 text-white')}
        </div>
        <label htmlFor={`scene-note-${walk.id}-${at}`} className="block text-xs text-slate-600">
          {needsWords ? 'What happened (needed)' : 'Comments (optional)'}
        </label>
        <textarea id={`scene-note-${walk.id}-${at}`} value={note} onChange={(e) => setNote(e.target.value)} rows={2} className={field} />
        {scene.ux.map((q, i) => (
          <div key={q}>
            <p className="text-xs text-slate-700">{q}</p>
            {isYesNo(q) ? (
              <div className="mt-1 flex flex-wrap gap-1.5">
                {['Yes', 'No', 'Not sure'].map((a) => (
                  <button
                    key={a}
                    type="button"
                    aria-pressed={choice[q] === a}
                    onClick={() => setChoice((c) => ({ ...c, [q]: c[q] === a ? '' : a }))}
                    className={`${pillBase} px-2.5 py-1 ${choice[q] === a ? 'bg-[#4361EE] text-white' : pillOff}`}
                  >
                    {a}
                  </button>
                ))}
              </div>
            ) : null}
            <input
              aria-label={isYesNo(q) ? `More on: ${q}` : q}
              id={`scene-ux-${walk.id}-${at}-${i}`}
              value={words[q] ?? ''}
              placeholder={isYesNo(q) ? 'Anything to add (optional)' : 'Your answer (optional)'}
              onChange={(e) => setWords((w) => ({ ...w, [q]: e.target.value }))}
              className={field}
            />
          </div>
        ))}
      </section>

      {last ? (
        <section aria-label="The whole story" className="space-y-2">
          <p className="text-xs font-semibold text-slate-800">And the story as a whole?</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" aria-pressed={story === 'passed'} onClick={() => setStory('passed')} className={`${pillBase} ${story === 'passed' ? 'bg-emerald-600 text-white' : pillOff}`}>
              It made sense end to end
            </button>
            <button type="button" aria-pressed={story === 'failed'} onClick={() => setStory('failed')} className={`${pillBase} ${story === 'failed' ? 'bg-red-600 text-white' : pillOff}`}>
              It did not hold together
            </button>
          </div>
          {story ? (
            <>
              <label htmlFor={`story-note-${walk.id}`} className="block text-xs text-slate-600">
                {story === 'failed' ? 'What did not hold together (needed)' : 'Anything about the whole story (optional)'}
              </label>
              <textarea id={`story-note-${walk.id}`} value={storyNote} onChange={(e) => setStoryNote(e.target.value)} rows={2} className={field} />
            </>
          ) : null}
        </section>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!ready}
          onClick={() => void go()}
          className="whitespace-nowrap rounded-full bg-[#4361EE] px-4 py-1.5 text-xs font-semibold text-white outline-none hover:bg-[#3651d4] focus-visible:ring-2 focus-visible:ring-[#4361EE] disabled:opacity-50"
        >
          {busy ? 'Saving…' : last ? 'Finish the story' : 'Next scene'}
        </button>
        {confirmStop ? (
          <>
            <button type="button" disabled={busy} onClick={() => void stop()} className="whitespace-nowrap rounded-full bg-red-600 px-3 py-1.5 text-xs font-medium text-white outline-none focus-visible:ring-2 focus-visible:ring-red-400">
              Yes, stop and clean up
            </button>
            <button type="button" onClick={() => setConfirmStop(false)} className="whitespace-nowrap rounded-full bg-slate-900/5 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none">
              Keep walking
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirmStop(true)} className="whitespace-nowrap rounded-full bg-slate-900/5 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none hover:bg-slate-900/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]">
            Stop the story
          </button>
        )}
      </div>
    </>
  );
}
