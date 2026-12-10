/**
 * One flow, opened (Portify plan flow-tester-passes-2026-12-09, 05b): its story, its scenes with every check each one
 * proves (owner: "all units contained in a flow can be viewed"), the author's run at each screen size, the history, and
 * the actions. A tester can start from any scene ("Start here"), so a long journey never has to be replayed from the top.
 */
import * as React from 'react';

import { AUDIENCE_LABEL } from '../types';
import { FlowVerdictForm } from '../walk/FlowVerdict';
import { FLOW_SIZE_LABEL, FLOW_SIZES, flowStateLabel, type FlowDetail, type FlowRunnerKind, type FlowsAdapter } from './types';

const pill = 'inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium';
/** A pill that holds a sentence (a check's title): it wraps, and never runs wider than its card. */
const checkPill = 'inline-block max-w-full break-words rounded-xl px-2 py-0.5 text-[11px] font-medium';
const button = 'whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]/40 disabled:cursor-not-allowed disabled:opacity-50';

export interface FlowPanelProps {
  flow: FlowDetail;
  kind: FlowRunnerKind;
  adapter: FlowsAdapter;
}

export function FlowPanel({ flow, kind, adapter }: FlowPanelProps): React.JSX.Element {
  const state = flowStateLabel(flow.state);
  const closed = flow.state.paused || (kind === 'tester' && !flow.state.open);
  const [busy, setBusy] = React.useState(false);
  // The person's newest finished run they have not judged yet: a run that ended in a reload (the tab left the test
  // person it had become) lost the walk card, so its verdict is asked for here.
  const waiting = flow.runs.find((r) => r.mine && r.status !== 'running' && r.judged === false) ?? null;
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`${pill} bg-slate-900/5 text-slate-600`}>{flow.kind === 'journey' ? 'Journey' : 'Mini flow'}</span>
          <span className={`${pill} bg-slate-900/5 text-slate-600`}>{AUDIENCE_LABEL[flow.audience] ?? flow.audience}</span>
          <span className={`${pill} ${flow.state.open ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-900/5 text-slate-600'}`}>{state.label}</span>
          {flow.minutes ? <span className="text-xs text-slate-500">about {flow.minutes} minutes</span> : null}
        </div>
        {flow.story ? <p className="text-sm text-slate-700">{flow.story}</p> : null}
        {flow.persona ? <p className="text-xs text-slate-500">You play {flow.persona}.</p> : null}
      </header>

      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={closed || busy} onClick={() => void run(() => adapter.start(flow.key, 'play'))} className={`${button} bg-[#4361EE] text-white hover:bg-[#3651d4]`}>
          Play the flow
        </button>
        <button type="button" disabled={closed || busy} onClick={() => void run(() => adapter.start(flow.key, 'walk'))} className={`${button} border border-slate-200 bg-white text-slate-700 hover:border-[#4361EE] hover:text-[#4361EE]`}>
          Walk it myself
        </button>
        {kind === 'tester' && !flow.claim ? (
          <button type="button" disabled={closed || busy} onClick={() => void run(() => adapter.claim(flow.key))} className={`${button} border border-slate-200 bg-white text-slate-700 hover:border-[#4361EE] hover:text-[#4361EE]`}>
            Claim
          </button>
        ) : null}
      </div>
      {waiting ? (
        <section aria-label="Your verdict" className="rounded-2xl border border-[#4361EE]/20 bg-[#4361EE]/5 p-4">
          <h3 className="text-sm font-semibold text-slate-900">Your run is waiting for your verdict</h3>
          <p className="mt-0.5 text-xs text-slate-600">
            {FLOW_SIZE_LABEL[waiting.viewport] ?? waiting.viewport}, {waiting.status === 'passed' ? 'every step went through' : 'a step did not go through'}.
          </p>
          <FlowVerdictForm
            key={waiting.id}
            scenes={flow.scenes}
            ran={flow.scenes.map((s) => waiting.scenes?.find((r) => r.id === s.id)?.status ?? 'not_reached')}
            onSend={(body) => adapter.verdict(flow.key, waiting.id, body)}
          />
        </section>
      ) : null}
      {closed && !flow.state.paused && flow.state.waiting.length > 0 ? (
        <p className="text-sm text-slate-600">
          It opens once these checks pass: {flow.state.waiting.slice(0, 5).map((w) => w.title).join('; ')}
          {flow.state.waiting.length > 5 ? ` and ${flow.state.waiting.length - 5} more` : ''}. You will get an email when it does.
        </p>
      ) : null}

      <section aria-label="Screen sizes">
        <h3 className="text-xs font-bold text-slate-500">Its author&apos;s run at each screen size</h3>
        <ul className="mt-2 flex flex-wrap gap-2">
          {FLOW_SIZES.map((size) => {
            const s = flow.state.sizes?.[size] ?? 'missing';

            return (
              <li key={size} className={`${pill} ${s === 'passed' ? 'bg-emerald-50 text-emerald-700' : s === 'failed' ? 'bg-red-50 text-red-700' : 'bg-slate-900/5 text-slate-500'}`}>
                {FLOW_SIZE_LABEL[size]}: {s === 'missing' ? 'not run' : s}
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-label="Scenes">
        <h3 className="text-xs font-bold text-slate-500">Scenes</h3>
        <ol className="mt-2 space-y-3">
          {flow.scenes.map((scene, i) => (
            <li key={scene.id} className="rounded-2xl border border-slate-100 bg-white/60 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="font-medium text-slate-900">
                  {i + 1}. {scene.title}
                </p>
                {i > 0 ? (
                  <button type="button" disabled={closed || busy} onClick={() => void run(() => adapter.start(flow.key, 'play', scene.id))} className="whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold text-[#4361EE] outline-none hover:bg-[#4361EE]/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]/40 disabled:opacity-50">
                    Start here
                  </button>
                ) : null}
              </div>
              {scene.see.length > 0 ? (
                <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm text-slate-600">
                  {scene.see.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              ) : null}
              <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Checks this scene proves">
                {scene.checks.map((c) => (
                  // A check's title is a sentence: it wraps inside the card (a nowrap pill ran off a phone, owner 2026-12-10).
                  <li key={c.unit_key} className={`${checkPill} ${c.passed ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-900/5 text-slate-600'}`} title={c.unit_key}>
                    {c.passed ? 'Passed: ' : 'Waiting: '}
                    {c.title}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </section>

      <section aria-label="Runs">
        <h3 className="text-xs font-bold text-slate-500">Runs</h3>
        {flow.runs.length === 0 ? <p className="mt-2 text-sm text-slate-500">Nobody has run it yet.</p> : null}
        <ul className="mt-2 divide-y divide-slate-100">
          {flow.runs.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <span className={`${pill} ${r.status === 'passed' ? 'bg-emerald-50 text-emerald-700' : r.status === 'failed' ? 'bg-red-50 text-red-700' : 'bg-slate-900/5 text-slate-600'}`}>{r.status}</span>
              <span className="text-slate-700">{FLOW_SIZE_LABEL[r.viewport] ?? r.viewport}</span>
              <span className="text-slate-500">{r.kind === 'author' ? 'author run' : r.mine ? 'your run' : 'a tester'}</span>
              {r.at ? <span className="text-xs text-slate-400">{new Date(r.at).toLocaleString()}</span> : null}
              {r.scenes?.find((s) => s.status === 'failed') ? (
                <span className="w-full text-xs text-red-700">Stopped at: {r.scenes.find((s) => s.status === 'failed')?.step ?? r.scenes.find((s) => s.status === 'failed')?.id}</span>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <button type="button" onClick={() => void adapter.copy(flow.key)} className="text-xs font-semibold text-slate-500 outline-none hover:text-[#4361EE] focus-visible:ring-2 focus-visible:ring-[#4361EE]/40">
        Copy the key
      </button>
    </div>
  );
}
