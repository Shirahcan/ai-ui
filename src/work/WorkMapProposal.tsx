/**
 * The sub-feature map Porter proposes (plan porter-work-sessions 09c), as an editable tree: rename, describe, move
 * under another node, add a child, drop (with undo). Gaps (a sub-feature with no units yet) are marked. Approving
 * returns exactly the edited tree; sending back needs a note.
 */
import * as React from 'react';

export interface WorkMapNode {
  key?: string;
  title: string;
  description?: string;
  audiences?: string[];
  units?: (string | { key: string; title?: string })[];
  gap?: boolean;
  children?: WorkMapNode[];
}

export type WorkMapDecision = { decision: 'approve' | 'edit'; tree: WorkMapNode[] } | { decision: 'send_back'; note: string };

export interface WorkMapProposalProps {
  tree: WorkMapNode[];
  summary?: string;
  onDecide: (decision: WorkMapDecision) => Promise<void>;
}

type Path = number[];

const at = (tree: WorkMapNode[], path: Path): WorkMapNode | undefined =>
  path.reduce<WorkMapNode | undefined>((node, i, d) => (d === 0 ? tree[i] : node?.children?.[i]), undefined);

/** A copy of the tree with the node at `path` replaced by `fn(node)` (null drops it). */
function update(tree: WorkMapNode[], path: Path, fn: (n: WorkMapNode) => WorkMapNode | null): WorkMapNode[] {
  const [i, ...rest] = path;
  const out: WorkMapNode[] = [];
  tree.forEach((n, j) => {
    if (j !== i) return out.push(n);
    if (rest.length === 0) {
      const next = fn(n);
      if (next) out.push(next);
      return;
    }
    out.push({ ...n, children: update(n.children ?? [], rest, fn) });
  });
  return out;
}


/** Every node as [path, title], for "Move to". */
function flatten(tree: WorkMapNode[], base: Path = []): [Path, string][] {
  return tree.flatMap((n, i) => [[[...base, i], n.title] as [Path, string], ...flatten(n.children ?? [], [...base, i])]);
}

const same = (a: Path, b: Path) => a.length === b.length && a.every((x, i) => x === b[i]);
const under = (a: Path, b: Path) => a.length >= b.length && b.every((x, i) => x === a[i]);

const field = 'w-full rounded-xl border border-slate-200 bg-white/80 px-3 py-2 text-sm text-slate-800 outline-none focus:border-[#4361EE] focus:ring-2 focus:ring-[#4361EE]/20';
const small = 'whitespace-nowrap rounded-full px-2 py-1 text-[11px] text-slate-600 outline-none hover:bg-slate-900/5 focus-visible:ring-2 focus-visible:ring-[#4361EE]';
const primary = 'whitespace-nowrap rounded-full bg-[#4361EE] px-4 py-1.5 text-xs font-semibold text-white outline-none hover:bg-[#3651d4] focus-visible:ring-2 focus-visible:ring-[#4361EE] disabled:opacity-60';
const quiet = 'whitespace-nowrap rounded-full bg-slate-900/5 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none hover:bg-slate-900/10 focus-visible:ring-2 focus-visible:ring-[#4361EE] disabled:opacity-60';

export function WorkMapProposal({ tree: proposed, summary, onDecide }: WorkMapProposalProps): React.JSX.Element {
  const [tree, setTree] = React.useState<WorkMapNode[]>(proposed);
  const [editing, setEditing] = React.useState<string | null>(null);
  const [moving, setMoving] = React.useState<string | null>(null);
  const [dropped, setDropped] = React.useState<WorkMapNode[] | null>(null);
  const [note, setNote] = React.useState('');
  const [sendingBack, setSendingBack] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const changed = JSON.stringify(tree) !== JSON.stringify(proposed);

  const decide = async (d: WorkMapDecision) => {
    setBusy(true);
    try {
      await onDecide(d);
    } finally {
      setBusy(false);
    }
  };

  const drop = (path: Path) => {
    setDropped(tree);
    setTree((t) => update(t, path, () => null));
  };

  const move = (from: Path, to: Path | null) => {
    const node = at(tree, from);
    if (!node) return;
    let next = update(tree, from, () => null);
    if (to === null) {
      next = [...next, node];
    } else {
      // Removing `from` shifts a later sibling (or anything under one) up by one at that depth.
      const d = from.length - 1;
      const dest = [...to];
      if (dest.length > d && from.slice(0, d).every((x, i) => x === dest[i]) && dest[d]! > from[d]!) dest[d] = dest[d]! - 1;
      next = update(next, dest, (x) => ({ ...x, children: [...(x.children ?? []), node] }));
    }
    setTree(next);
    setMoving(null);
  };

  const render = (nodes: WorkMapNode[], base: Path): React.ReactNode => (
    <ul className={base.length ? 'ml-4 mt-1 space-y-1 border-l border-slate-900/10 pl-3' : 'space-y-1'}>
      {nodes.map((n, i) => {
        const path = [...base, i];
        const id = path.join('.');
        const units = n.units ?? [];
        const gap = n.gap === true || units.length === 0;
        return (
          <li key={id} className="rounded-xl px-2 py-1.5 hover:bg-slate-900/[0.03]">
            {editing === id ? (
              <div className="space-y-2">
                <label className="sr-only" htmlFor={`t-${id}`}>Name</label>
                <input id={`t-${id}`} className={field} value={n.title} onChange={(e) => setTree((t) => update(t, path, (x) => ({ ...x, title: e.target.value })))} />
                <label className="sr-only" htmlFor={`d-${id}`}>Description</label>
                <textarea id={`d-${id}`} rows={2} className={field} value={n.description ?? ''} onChange={(e) => setTree((t) => update(t, path, (x) => ({ ...x, description: e.target.value })))} />
                <button type="button" className={quiet} onClick={() => setEditing(null)}>Done</button>
              </div>
            ) : (
              <>
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-xs font-semibold text-slate-900">{n.title}</p>
                    {n.description ? <p className="break-words text-xs text-slate-600">{n.description}</p> : null}
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      {(n.audiences ?? []).join(', ')}
                      {gap ? <span className="ml-1 rounded-full bg-amber-50 px-1.5 py-0.5 text-amber-700">No units yet</span> : <span className="ml-1">{units.length} units</span>}
                    </p>
                  </div>
                </div>
                <div className="mt-1 flex flex-wrap gap-1">
                  <button type="button" className={small} onClick={() => setEditing(id)}>Edit</button>
                  <button type="button" className={small} onClick={() => setMoving(moving === id ? null : id)}>Move to…</button>
                  <button type="button" className={small} onClick={() => setTree((t) => update(t, path, (x) => ({ ...x, children: [...(x.children ?? []), { title: 'New sub-feature', description: '', audiences: x.audiences ?? [], units: [] }] })))}>Add under</button>
                  <button type="button" className={`${small} text-red-600`} onClick={() => drop(path)}>Drop</button>
                </div>
                {moving === id ? (
                  <div className="mt-1">
                    <label className="sr-only" htmlFor={`m-${id}`}>Move {n.title} to</label>
                    <select
                      id={`m-${id}`}
                      className={field}
                      defaultValue=""
                      onChange={(e) => move(path, e.target.value === 'top' ? null : e.target.value.split('.').map(Number))}
                    >
                      <option value="" disabled>Move under…</option>
                      <option value="top">The top level</option>
                      {flatten(tree)
                        .filter(([p]) => !under(p, path) && !same(p, path))
                        .map(([p, t]) => <option key={p.join('.')} value={p.join('.')}>{t}</option>)}
                    </select>
                  </div>
                ) : null}
              </>
            )}
            {n.children && n.children.length > 0 ? render(n.children, path) : null}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div role="group" aria-label="Proposed map">
      <p className="text-xs font-medium text-[#4361EE]">Porter proposes a map</p>
      {summary ? <p className="mt-1 break-words text-sm text-slate-900">{summary}</p> : null}
      <div className="mt-2">{tree.length ? render(tree, []) : <p className="text-xs text-slate-500">Every sub-feature was dropped.</p>}</div>
      {dropped ? (
        <p className="mt-2 text-xs text-slate-600">
          Dropped. <button type="button" className={small} onClick={() => { setTree(dropped); setDropped(null); }}>Undo</button>
        </p>
      ) : null}
      {sendingBack ? (
        <form
          className="mt-3 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (note.trim() !== '') void decide({ decision: 'send_back', note: note.trim() });
          }}
        >
          <label className="text-xs text-slate-600" htmlFor="map-note">What should Porter change?</label>
          <textarea id="map-note" rows={2} className={field} value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex gap-2">
            <button type="submit" className={primary} disabled={busy || note.trim() === ''}>Send back</button>
            <button type="button" className={quiet} onClick={() => setSendingBack(false)}>Cancel</button>
          </div>
        </form>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" className={primary} disabled={busy || tree.length === 0} onClick={() => void decide({ decision: changed ? 'edit' : 'approve', tree })}>
            {changed ? 'Approve my changes' : 'Approve map'}
          </button>
          <button type="button" className={quiet} disabled={busy} onClick={() => setSendingBack(true)}>Send back</button>
        </div>
      )}
    </div>
  );
}
