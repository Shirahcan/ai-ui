/**
 * A flow's story in the walk card (Portify plan flow-tester-passes-2026-12-09, 05c). While it runs, FlowSceneHeader says
 * which scene the tester is in, what they should see there and who the story just handed over to. When it ends,
 * FlowVerdict asks for each scene's verdict (pre-filled from how the run went), the scene's UX questions and the story's
 * verdict. A failed scene files a finding naming its checks on the product's side.
 */
import * as React from 'react';

import type { FlowVerdictBody, Walk, WalkAdapter, WalkFlow } from './types';

const input = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 outline-none focus:border-[#4361EE] focus:ring-2 focus:ring-[#4361EE]/20';

/**
 * The id of the scene each step belongs to (null before the first scene line), read from each `scene <id>` line: a
 * story started part way (Start here) begins at a later scene, so counting scene lines named the wrong one.
 */
export function sceneIds(walk: Walk): (string | null)[] {
  let at: string | null = null;

  return walk.steps.map((s) => {
    if (s.verb === 'scene') at = String((s.args as Record<string, unknown>)?.id ?? '');
    return at;
  });
}

/** How each scene went in this run: failed if a step in it failed, passed if every step in it was taken, else not reached. */
export function sceneOutcomes(walk: Walk, flow: WalkFlow): ('passed' | 'failed' | 'not_reached')[] {
  const of = sceneIds(walk);
  const byIdx = new Map(walk.results.map((r) => [r.idx, r.status]));

  return flow.scenes.map((scene) => {
    const idxs = of.map((s, idx) => (s === scene.id ? idx : -1)).filter((idx) => idx >= 0);
    const statuses = idxs.map((idx) => byIdx.get(idx));
    if (statuses.includes('failed')) return 'failed';
    if (idxs.length > 0 && statuses.every((s) => s === 'passed' || s === 'skipped')) return 'passed';
    return 'not_reached';
  });
}

export function FlowSceneHeader({ walk, flow }: { walk: Walk; flow: WalkFlow }): React.JSX.Element | null {
  const id = sceneIds(walk)[Math.min(walk.cursor, walk.steps.length - 1)] ?? null;
  const at = id === null ? -1 : flow.scenes.findIndex((s) => s.id === id);
  const scene = at >= 0 ? flow.scenes[at] : null;
  // The most recent hand-over at or before the cursor: "Now Maya, the consultant, takes it from here."
  const handover = [...walk.steps.slice(0, walk.cursor + 1)].reverse().find((s) => (s.args as Record<string, unknown>)?.handover);
  const line = handover ? String((handover.args as Record<string, unknown>).line ?? '') : '';
  if (!scene) {
    return <p className="mt-1 text-xs text-slate-500">Setting the story up…</p>;
  }

  return (
    <div className="mt-2 rounded-xl bg-[#4361EE]/5 px-3 py-2">
      <p className="text-xs font-semibold text-[#4361EE]">
        Scene {at + 1} of {flow.scenes.length}: {scene.title}
      </p>
      {line ? <p className="mt-1 text-xs italic text-slate-600">{line}</p> : null}
      {scene.see.length > 0 ? (
        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs text-slate-600">
          {scene.see.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ul>
      ) : null}
      {/* Who and what this scene made (Portify owner 2026-12-09): the tester knows whose screens these are. */}
      {(scene.people?.length ?? 0) > 0 ? (
        <p className="mt-1 text-xs text-slate-600">
          In this scene: {scene.people!.map((p) => `${p.name} (${p.email})`).join(', ')}
        </p>
      ) : null}
      {(scene.files?.length ?? 0) > 0 ? (
        <p className="mt-1 text-xs text-slate-600">Files: {scene.files!.map((f) => f.label).join(', ')}</p>
      ) : null}
    </div>
  );
}

const YES_NO = ['Yes', 'No', 'Not sure'] as const;

/**
 * Whether a scene's question is answered yes or no ("Did you know...", "Was it clear..."): it gets Yes / No / Not sure
 * buttons and an optional line, not a blank box to type "yes" into (Portify owner 2026-12-10). Anything else ("What
 * did you expect...") keeps a text box.
 */
export function isYesNo(question: string): boolean {
  return /^(did|do|does|was|were|is|are|could|can|would|will|should|have|has|had)\b/i.test(question.trim());
}

/** The walk card's verdict: how each scene went in this run comes from the walk's own step results. */
export function FlowVerdict({ walk, flow, adapter }: { walk: Walk; flow: WalkFlow; adapter: WalkAdapter }): React.JSX.Element {
  if (!adapter.flowVerdict) {
    return <p className="mt-2 text-xs text-slate-500">The story ended.</p>;
  }
  const send = adapter.flowVerdict.bind(adapter);

  return <FlowVerdictForm scenes={flow.scenes} ran={sceneOutcomes(walk, flow)} onSend={async (body) => (await send(flow.key, walk.id, body)).finding_ids.length} />;
}

export interface FlowVerdictFormProps {
  scenes: { id: string; title: string; ux: string[] }[];
  /** How each scene went in the run, in order; a failed one starts marked as not working. */
  ran: ('passed' | 'failed' | 'not_reached' | string)[];
  /** Saves it; resolves to the number of findings it filed. */
  onSend(body: FlowVerdictBody): Promise<number>;
}

/**
 * The tester's verdict on a flow run: per scene, its UX questions and the story. Used by the walk card when the story
 * ends in place, and by the flow's page when the run ended in a reload (the tab left the test person it had become).
 */
export function FlowVerdictForm({ scenes: flowScenes, ran, onSend }: FlowVerdictFormProps): React.JSX.Element {
  const flow = { scenes: flowScenes };
  const [scenes, setScenes] = React.useState(() => flowScenes.map((s, i) => ({ id: s.id, status: (ran[i] === 'failed' ? 'failed' : 'passed') as 'passed' | 'failed', note: '' })));
  // Yes / No / Not sure answers, and the optional words beside them, kept apart and joined when sent.
  const [choice, setChoice] = React.useState<Record<string, string>>({});
  const [ux, setUx] = React.useState<Record<string, string>>({});
  const [note, setNote] = React.useState('');
  const [sending, setSending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [filed, setFiled] = React.useState<number | null>(null);
  /*
   * A scene the run never reached has nothing to judge: it used to be offered pre-marked "Worked" with its questions,
   * so a run that failed in scene 2 could be saved as scene 3 working (Portify owner 2026-12-10). It is left out of the
   * verdict, and the server keeps what the run recorded for it.
   */
  const reached = (i: number) => ran[i] !== 'not_reached';
  const judged = scenes.filter((_, i) => reached(i));
  const failedWithoutNote = judged.some((s) => s.status === 'failed' && s.note.trim() === '');

  if (filed !== null) {
    return (
      <p className="mt-2 text-xs text-emerald-700">
        Thank you: your verdict is saved{filed > 0 ? ` and ${filed === 1 ? 'one finding was' : `${filed} findings were`} filed for the team` : ''}.
      </p>
    );
  }
  const send = async () => {
    setSending(true);
    setError(null);
    try {
      const answers: Record<string, string> = {};
      for (const key of new Set([...Object.keys(choice), ...Object.keys(ux)])) {
        const said = [choice[key], (ux[key] ?? '').trim()].filter(Boolean).join(': ');
        if (said) answers[key] = said;
      }
      const body: FlowVerdictBody = {
        verdict: judged.some((s) => s.status === 'failed') ? 'failed' : 'passed',
        note: note.trim() || null,
        scenes: judged.map((s) => ({ id: s.id, status: s.status, note: s.note.trim() || null })),
        ux: answers,
      };
      setFiled(await onSend(body));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Your verdict could not be saved.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mt-2 space-y-3">
      <p className="text-xs text-slate-600">How did each part feel? A scene you mark as failed is filed for the team with your note.</p>
      <ol className="space-y-3">
        {flow.scenes.map((scene, i) => {
          const mine = scenes[i] ?? { id: scene.id, status: 'passed' as const, note: '' };

          return (
          <li key={scene.id} className="rounded-xl border border-slate-100 bg-white/70 p-3">
            <p className="text-xs font-semibold text-slate-800">
              {i + 1}. {scene.title}
              {ran[i] === 'failed' ? <span className="ml-1 font-normal text-red-700">(a step failed)</span> : null}
            </p>
            {!reached(i) ? (
              <p className="mt-1 text-xs text-slate-500">This run stopped before this scene, so there is nothing to judge here yet.</p>
            ) : (
            <>
            <div className="mt-2 flex gap-1.5" role="radiogroup" aria-label={`Verdict for ${scene.title}`}>
              {(['passed', 'failed'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={mine.status === v}
                  onClick={() => setScenes((all) => all.map((s, j) => (j === i ? { ...s, status: v } : s)))}
                  className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]/40 ${
                    mine.status === v ? (v === 'passed' ? 'bg-emerald-600 text-white' : 'bg-red-600 text-white') : 'bg-slate-900/5 text-slate-700'
                  }`}
                >
                  {v === 'passed' ? 'Worked' : 'Did not work'}
                </button>
              ))}
            </div>
            {mine.status === 'failed' ? (
              <textarea
                aria-label={`What went wrong in ${scene.title}`}
                value={mine.note}
                onChange={(e) => setScenes((all) => all.map((s, j) => (j === i ? { ...s, note: e.target.value } : s)))}
                placeholder="What went wrong, in your words"
                rows={2}
                className={`mt-2 ${input}`}
              />
            ) : null}
            {scene.ux.map((q) => {
              const key = `${scene.id}: ${q}`;
              if (!isYesNo(q)) {
                return (
                  <label key={q} className="mt-2 block text-xs text-slate-700">
                    {q}
                    <input value={ux[key] ?? ''} onChange={(e) => setUx((all) => ({ ...all, [key]: e.target.value }))} className={`mt-1 ${input}`} />
                  </label>
                );
              }

              return (
                <div key={q} className="mt-2 text-xs text-slate-700">
                  <p>{q}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5" role="radiogroup" aria-label={q}>
                    {YES_NO.map((a) => (
                      <button
                        key={a}
                        type="button"
                        role="radio"
                        aria-checked={choice[key] === a}
                        onClick={() => setChoice((all) => ({ ...all, [key]: all[key] === a ? '' : a }))}
                        className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]/40 ${
                          choice[key] === a ? 'bg-[#4361EE] text-white' : 'bg-slate-900/5 text-slate-700'
                        }`}
                      >
                        {a}
                      </button>
                    ))}
                  </div>
                  {choice[key] ? (
                    <input
                      aria-label={`Anything to add: ${q}`}
                      placeholder="Anything to add? (optional)"
                      value={ux[key] ?? ''}
                      onChange={(e) => setUx((all) => ({ ...all, [key]: e.target.value }))}
                      className={`mt-1.5 ${input}`}
                    />
                  ) : null}
                </div>
              );
            })}
            </>
            )}
          </li>
          );
        })}
      </ol>
      <label className="block text-xs text-slate-700">
        Anything else about the whole story?
        <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className={`mt-1 ${input}`} />
      </label>
      {error ? <p className="text-xs text-red-700">{error}</p> : null}
      <button
        type="button"
        disabled={sending || failedWithoutNote}
        onClick={() => void send()}
        className="whitespace-nowrap rounded-full bg-[#4361EE] px-4 py-1.5 text-xs font-semibold text-white outline-none hover:bg-[#3651d4] focus-visible:ring-2 focus-visible:ring-[#4361EE] disabled:opacity-50"
      >
        {sending ? 'Saving…' : 'Send my verdict'}
      </button>
      {failedWithoutNote ? <p className="text-xs text-slate-500">Say what went wrong in each scene you marked as not working.</p> : null}
    </div>
  );
}
