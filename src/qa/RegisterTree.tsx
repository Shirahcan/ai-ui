import React, { useCallback, useState } from 'react';

import { AtomicStrip } from './AtomicStrip';
import { GeneratedBadge } from '../work/GeneratedBadge';
import { CurationBadge } from './CurationBadge';
import { isAtomicChild, opensFurther, shareFor, type Curation, type RegisterLevel, type RegisterNode, type RegisterPhase, type RegisterSuite } from './types';

export interface RegisterTreeProps {
  suites: RegisterSuite[];
  /** Loads an area's features or a feature's parts (the product's register API); `offset` reads the next page (1.133.0). */
  fetchNode: (key: string, offset?: number) => Promise<RegisterNode>;
  /** A part (or any row) was chosen: the product shows its panel. */
  onOpen: (key: string) => void;
  selectedKey?: string | null;
  /** Which testing the rows show: developer testing (every check) or UI/UX testing (what a person sees). */
  phase?: RegisterPhase;
  /** 1.102.0: hide draft and paused features (an area always shows), so a tester sees only what they can claim. */
  curatedOnly?: boolean;
}

type Row = { key: string; title: string; atomics: number; tested: number; excluded: string | null; description?: string | null; level?: RegisterLevel; source?: string | null; review_state?: RegisterNode['children'][number]['review_state']; curation?: Curation; curation_note?: string | null; curated_below?: boolean };

/**
 * The test register as a tree: areas, then their features (and sub-features, at any depth), then their parts, each
 * loaded when it is opened. Areas and features say in one line what they are. Every row carries its progress in `phase`
 * as a strip of checks. Choosing a part hands it to `onOpen`; its checks live in the panel.
 */
export function RegisterTree({ suites, fetchNode, onOpen, selectedKey = null, phase = 'dev', curatedOnly = false }: RegisterTreeProps): React.JSX.Element {
  if (suites.length === 0) {
    return (
      <p className="px-3 py-6 text-sm text-slate-500">
        {phase === 'ux'
          ? 'Nothing is ready for you to try yet. It shows here once the developers have tested it.'
          : phase === 'overseer'
            ? 'Nothing is ready for you to review yet. It shows here once the UI/UX testers have tried it.'
            : 'The register is empty. A developer fills it from the code; then come back.'}
      </p>
    );
  }

  return (
    <ul className="space-y-1" role="tree" aria-label="Test register">
      {suites.map((s) => (
        <Branch key={s.key} row={{ key: s.key, title: s.title, ...shareFor(s, phase), excluded: null, description: s.description, level: 'suite', curation: s.curation, curation_note: s.curation_note }} depth={0} fetchNode={fetchNode} onOpen={onOpen} selectedKey={selectedKey} phase={phase} curatedOnly={curatedOnly} />
      ))}
    </ul>
  );
}

function Branch({ row, depth, fetchNode, onOpen, selectedKey, phase = 'dev', curatedOnly = false }: { row: Row; depth: number } & Omit<RegisterTreeProps, 'suites'>): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const [children, setChildren] = useState<Row[] | null>(null);
  const [shown, setShown] = useState('');
  // The next page's offset and how many are left, when the product pages (1.133.0); null: nothing more.
  const [more, setMore] = useState<{ offset: number; left: number; page: number } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const leaf = !opensFurther(row.level, depth);

  const toRows = useCallback(
    (node: RegisterNode): Row[] => node.children.filter((c) => !isAtomicChild(c)).map((c) => ({ key: c.key, title: c.title, ...shareFor(c, phase), excluded: c.excluded, description: c.description, level: c.level, source: c.source, review_state: c.review_state, curation: c.curation, curation_note: c.curation_note, curated_below: c.curated_below })),
    [phase],
  );
  const pageOf = useCallback((node: RegisterNode) => {
    setShown(node.children_shown);
    const page = node.children_page ?? node.children.length;
    const next = (node.children_offset ?? 0) + page;
    setMore(node.children_more === true ? { offset: next, left: Math.max(1, (node.children_total ?? next) - next), page } : null);
  }, []);

  const toggle = useCallback(() => {
    if (leaf) {
      onOpen(row.key);
      return;
    }
    const next = !open;
    setOpen(next);
    if (next && children === null) {
      setError(null);
      fetchNode(row.key)
        .then((node) => {
          setChildren(toRows(node));
          pageOf(node);
        })
        .catch((e: unknown) => setError(e instanceof Error ? e.message : 'This part of the register could not be read.'));
    }
  }, [leaf, open, children, fetchNode, onOpen, row.key, toRows, pageOf]);

  const showMore = () => {
    if (more === null || loadingMore) return;
    setLoadingMore(true);
    setError(null);
    fetchNode(row.key, more.offset)
      .then((node) => {
        setChildren((prev) => [...(prev ?? []), ...toRows(node).filter((r) => !(prev ?? []).some((p) => p.key === r.key))]);
        pageOf(node);
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'The rest of this part of the register could not be read.'))
      .finally(() => setLoadingMore(false));
  };

  const selected = selectedKey === row.key;

  return (
    <li role="treeitem" aria-expanded={leaf ? undefined : open} aria-selected={selected}>
      <div className={`flex items-center gap-2 rounded-2xl ${selected ? 'bg-[#4361EE]/10' : 'hover:bg-white/80'}`} style={{ paddingLeft: depth * 16 }}>
        <button type="button" onClick={toggle} className="flex min-w-0 flex-1 items-center gap-2 rounded-2xl px-3 py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE]/40">
          <span aria-hidden className={`w-3 shrink-0 text-xs text-slate-400 transition-transform ${leaf ? 'opacity-0' : open ? 'rotate-90' : ''}`}>▸</span>
          <span className="min-w-0 flex-1">
            <span title={row.title} className={`block truncate text-sm ${depth === 0 ? 'font-semibold text-slate-800' : 'text-slate-700'}`}>{row.title}</span>
            {row.source === 'generated' ? <span className="mt-0.5 block"><GeneratedBadge state={row.review_state} /></span> : null}
            {/* An area's own state is the sum of its features: it is only badged when the whole area is paused. */}
            {(row.level !== 'suite' || row.curation === 'paused') && row.curation && row.curation !== 'curated' ? (
              <span className="mt-0.5 block"><CurationBadge curation={row.curation} note={row.curation_note} /></span>
            ) : null}
            {/* Areas and features say what they are; a part's words live in its panel. */}
            {!leaf && row.description && (
              <span title={row.description} className="block truncate text-xs text-slate-500">
                {row.description}
              </span>
            )}
          </span>
          {row.excluded ? (
            <span className="shrink-0 text-xs text-slate-400" title={row.excluded}>Not tested here</span>
          ) : (
            <>
              <AtomicStrip atomics={row.atomics} tested={row.tested} max={10} wrap={false} className="hidden shrink-0 sm:inline-flex" />
              <span className="w-10 shrink-0 text-right text-xs tabular-nums text-slate-500">{row.atomics > 0 ? `${Math.round((100 * row.tested) / row.atomics)}%` : ''}</span>
            </>
          )}
        </button>
        {/* A part opens on its row; the spacer keeps its percentage in line with the rows that have Details. */}
        {leaf && <span aria-hidden className="mr-2 w-[3.75rem] shrink-0" />}
        {!leaf && (
          <button type="button" onClick={() => onOpen(row.key)} className="mr-2 shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-xs text-[#4361EE] outline-none hover:bg-[#4361EE]/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]/40">
            Details
          </button>
        )}
      </div>
      {open && !leaf && (
        <ul role="group" className="space-y-1">
          {error && <li className="px-3 py-2 text-xs text-red-600" style={{ paddingLeft: (depth + 1) * 16 + 12 }}>{error}</li>}
          {children === null && !error && <li className="px-3 py-2 text-xs text-slate-400" style={{ paddingLeft: (depth + 1) * 16 + 12 }}>Loading…</li>}
          {children?.length === 0 && <li className="px-3 py-2 text-xs text-slate-400" style={{ paddingLeft: (depth + 1) * 16 + 12 }}>Nothing under this yet.</li>}
          {children
            ?.filter((c) => !curatedOnly || c.level !== 'feature' || c.curation === undefined || c.curation === 'curated' || c.curated_below === true)
            .map((c) => <Branch key={c.key} row={c} depth={depth + 1} fetchNode={fetchNode} onOpen={onOpen} selectedKey={selectedKey} phase={phase} curatedOnly={curatedOnly} />)}
          {children && more !== null ? (
            <li className="flex items-center gap-2 px-3 py-1" style={{ paddingLeft: (depth + 1) * 16 + 12 }}>
              <span className="text-xs text-slate-400">Showing {shown}.</span>
              <button
                type="button"
                onClick={showMore}
                disabled={loadingMore}
                className="whitespace-nowrap rounded-full px-3 py-1 text-xs font-medium text-[#4361EE] outline-none hover:bg-[#4361EE]/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]/40 disabled:opacity-50"
              >
                {loadingMore ? 'Loading…' : more.left > more.page ? `Show ${more.page} more (${more.left} left)` : `Show the other ${more.left}`}
              </button>
            </li>
          ) : children && shown && !/^(\d+) of \1$/.test(shown) ? (
            // A product that does not page yet: say so, as before.
            <li className="px-3 py-1 text-xs text-slate-400" style={{ paddingLeft: (depth + 1) * 16 + 12 }}>Showing {shown}. Ask Porter for the rest by name.</li>
          ) : null}
        </ul>
      )}
    </li>
  );
}
