/**
 * "What I know" (plan porter-resource-memory 11, owner 2026-12-05): Porter's working memory in a work session, every
 * fact with the words it quotes and where they are, how each turn changed it, and what it read (in full, or how far).
 * A citation opens the resource read only, at the cited line, so the person can check a fact against its source.
 * Presentational: the product loads the data (Portify: /api/v1/admin/qa/work-sessions/{id}/memory).
 */
import * as React from 'react';

export interface WorkCite { handle: string; line?: number | null; quote: string }
export interface WorkFact { id: string; text: string; cites: WorkCite[] }

export interface WorkMemoryView {
  enabled: boolean;
  version: number;
  memory: {
    plan?: string[];
    decisions?: string[];
    questions?: { id: string; text: string }[];
    facts?: WorkFact[];
  } | null;
  turns: { version: number; at?: string | null; added: string[]; replaced: string[]; removed: { id: string; why: string }[]; refused: string[] }[];
  reads: { number: number; handle: string; kind: string; locator: string; read: number; of: number; full: boolean }[];
}

export interface WorkResourceView {
  handle: string;
  kind: string;
  locator: string;
  audience?: string | null;
  lines: { line: number; section: string | null; text: string }[];
}

export interface WorkMemoryPanelProps {
  load: () => Promise<WorkMemoryView>;
  loadResource: (number: number) => Promise<WorkResourceView>;
  /** A failed load: the product reports it (Portify: Porter). The panel also says so inline. */
  onError?: (error: unknown) => void;
}

const quiet = 'whitespace-nowrap rounded-full bg-slate-900/5 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none hover:bg-slate-900/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]';
const heading = 'mb-2 text-xs font-semibold text-slate-900';

function numberOf(handle: string): number | null {
  const m = /#\s*(\d+)/.exec(handle);
  return m ? Number(m[1]) : null;
}

function Resource({ number, line, loadResource, onBack, onError }: { number: number; line: number | null; loadResource: WorkMemoryPanelProps['loadResource']; onBack: () => void; onError?: (e: unknown) => void }): React.JSX.Element {
  const [view, setView] = React.useState<WorkResourceView | null>(null);
  const [failed, setFailed] = React.useState(false);
  const target = React.useRef<HTMLLIElement | null>(null);

  React.useEffect(() => {
    let live = true;
    loadResource(number).then((v) => { if (live) setView(v); }).catch((e: unknown) => { if (live) { setFailed(true); onError?.(e); } });
    return () => { live = false; };
  }, [number, loadResource, onError]);

  React.useEffect(() => {
    target.current?.scrollIntoView({ block: 'center' });
  }, [view]);

  return (
    <div>
      <button type="button" className={quiet} onClick={onBack}>Back to what I know</button>
      {failed ? <p className="mt-3 text-xs text-red-700">I could not open this resource.</p> : null}
      {!view && !failed ? <p className="mt-3 text-xs text-slate-500">Opening…</p> : null}
      {view ? (
        <>
          <p className="mt-3 text-sm font-semibold text-slate-900">{view.handle}</p>
          <p className="break-all text-xs text-slate-500">{view.locator}{view.audience ? `, as ${view.audience}` : ''}</p>
          <ol className="mt-3 rounded-xl bg-slate-900/[0.03] py-2 text-xs leading-relaxed">
            {view.lines.map((l) => {
              const hit = line !== null && l.line >= line && l.line < line + 3;
              return (
                <li key={l.line} ref={l.line === line ? target : undefined} className={`flex gap-3 px-3 ${hit ? 'bg-amber-100/80' : ''}`}>
                  <span aria-hidden className="w-10 shrink-0 select-none text-right tabular-nums text-slate-400">{l.line}</span>
                  <span className={`min-w-0 whitespace-pre-wrap break-words ${l.text.startsWith('## ') ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>{l.text}</span>
                </li>
              );
            })}
          </ol>
        </>
      ) : null}
    </div>
  );
}

export function WorkMemoryPanel({ load, loadResource, onError }: WorkMemoryPanelProps): React.JSX.Element {
  const [view, setView] = React.useState<WorkMemoryView | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [open, setOpen] = React.useState<{ number: number; line: number | null } | null>(null);
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    let live = true;
    load().then((v) => { if (live) { setView(v); setFailed(false); } }).catch((e: unknown) => { if (live) { setFailed(true); onError?.(e); } });
    return () => { live = false; };
  }, [load, onError, attempt]);

  if (open) {
    return <Resource number={open.number} line={open.line} loadResource={loadResource} onBack={() => setOpen(null)} onError={onError} />;
  }
  if (failed) {
    return (
      <div className="text-xs">
        <p className="text-red-700">I could not load what I know.</p>
        <button type="button" className={`${quiet} mt-2`} onClick={() => setAttempt((a) => a + 1)}>Try again</button>
      </div>
    );
  }
  if (!view) return <p className="text-xs text-slate-500">Loading…</p>;
  if (!view.enabled) return <p className="text-xs text-slate-600">This session keeps no working memory: it started before I read pages and code in full.</p>;

  const m = view.memory ?? {};
  const facts = m.facts ?? [];
  return (
    <div className="space-y-5">
      {m.plan && m.plan.length > 0 ? (
        <section>
          <h3 className={heading}>My plan</h3>
          <ol className="list-decimal space-y-1 pl-5 text-xs text-slate-700">{m.plan.map((p, i) => <li key={i}>{p}</li>)}</ol>
        </section>
      ) : null}
      {m.questions && m.questions.length > 0 ? (
        <section>
          <h3 className={heading}>Still to find out</h3>
          <ul className="space-y-1 text-xs text-slate-700">{m.questions.map((q) => <li key={q.id}>{q.text}</li>)}</ul>
        </section>
      ) : null}
      <section>
        <h3 className={heading}>What I know ({facts.length})</h3>
        {facts.length === 0 ? <p className="text-xs text-slate-500">Nothing yet: I record facts as I read.</p> : null}
        <ul className="space-y-3">
          {facts.map((f) => (
            <li key={f.id} className="text-xs">
              <p className="text-slate-800">{f.text}</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {f.cites.map((c, i) => {
                  const n = numberOf(c.handle);
                  return (
                    <button
                      key={i}
                      type="button"
                      disabled={n === null}
                      title={`"${c.quote}"`}
                      onClick={() => { if (n !== null) setOpen({ number: n, line: c.line ?? null }); }}
                      className="max-w-full truncate whitespace-nowrap rounded-full bg-[#4361EE]/10 px-2.5 py-1 text-[11px] text-[#4361EE] outline-none hover:bg-[#4361EE]/15 focus-visible:ring-2 focus-visible:ring-[#4361EE]"
                    >
                      {c.handle}{c.line ? `, line ${c.line}` : ''}: “{c.quote.length > 60 ? `${c.quote.slice(0, 60)}…` : c.quote}”
                    </button>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      </section>
      {m.decisions && m.decisions.length > 0 ? (
        <section>
          <h3 className={heading}>What I decided</h3>
          <ul className="space-y-1 text-xs text-slate-700">{m.decisions.map((d, i) => <li key={i}>{d}</li>)}</ul>
        </section>
      ) : null}
      <section>
        <h3 className={heading}>What I read</h3>
        {view.reads.length === 0 ? <p className="text-xs text-slate-500">Nothing yet.</p> : null}
        <ul className="divide-y divide-slate-900/5">
          {view.reads.map((r, i) => (
            <li key={`${r.number}-${i}`} className="flex items-center gap-3 py-1.5 text-xs">
              <button type="button" onClick={() => setOpen({ number: r.number, line: null })} className="shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 font-medium text-[#4361EE] outline-none hover:bg-[#4361EE]/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]">{r.handle}</button>
              <span className="min-w-0 flex-1 truncate text-slate-600" title={r.locator}>{r.locator}</span>
              <span className={`shrink-0 whitespace-nowrap ${r.full ? 'text-emerald-700' : 'text-amber-700'}`}>{r.full ? 'Read in full' : `Part ${r.read} of ${r.of}`}</span>
            </li>
          ))}
        </ul>
      </section>
      {view.turns.length > 0 ? (
        <section>
          <h3 className={heading}>How it changed</h3>
          <ul className="space-y-2">
            {view.turns.map((t) => (
              <li key={t.version} className="rounded-xl bg-slate-900/[0.03] px-3 py-2 text-xs text-slate-700">
                <p className="font-medium text-slate-900">Version {t.version}</p>
                {t.added.map((a, i) => <p key={`a${i}`}><span className="text-emerald-700">Added:</span> {a}</p>)}
                {t.replaced.map((a, i) => <p key={`r${i}`}><span className="text-[#4361EE]">Changed:</span> {a}</p>)}
                {t.removed.map((a, i) => <p key={`d${i}`}><span className="text-slate-500">Removed {a.id}:</span> {a.why}</p>)}
                {t.refused.map((a, i) => <p key={`x${i}`}><span className="text-amber-700">Not kept:</span> {a}</p>)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
