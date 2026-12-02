import React, { useState } from 'react';
import { fill } from './types';
import type { GuidedVerdict, Walk, WalkAdapter } from './types';

/**
 * The tester's card for a guided run ("Run it myself", owner 2026-12-02): the setup is done and they are on the start
 * page, as the right person. The card stays on every page until they give a verdict: what to do, what to look for (a
 * tick-list), the test documents the check uses, and Passed / Failed / Blocked with their own words, or Abandon.
 *
 * Bounded to the viewport with its own scroller, so Finish is reachable on a short screen.
 */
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
  if (!guide) return null;

  const needsWords = verdict === 'failed' || verdict === 'blocked';
  const canFinish = verdict !== null && (!needsWords || comment.trim().length > 0) && !busy;

  const download = async (document: string, label: string) => {
    setNote(null);
    try {
      const file = await adapter.specimen(walk.id, document, null);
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

  const finish = async (v: GuidedVerdict) => {
    if (!adapter.finishGuided) return;
    setBusy(true);
    setNote(null);
    try {
      const done = await adapter.finishGuided(walk.id, v, comment.trim(), ticked);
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
                <li key={f.document} className="flex items-center justify-between gap-2 text-xs text-slate-700">
                  <span>{f.label}</span>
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
        </section>
        {note ? <p className="text-xs text-red-700">{note}</p> : null}
      </div>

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
