import { useCallback, useReducer, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { drawn, moved, placed, resized, type Corner } from './geometry';
import { begin, change, freshId } from './layoutHistory';
import type { Blank, BlankType, FillableLayout, FillableRole, Proposal, Rect } from './types';

type Drag =
  | { kind: 'move' | Corner; id: string; from: [number, number]; rect: Rect; page: number }
  | { kind: 'draw'; type: BlankType; from: [number, number]; page: number };

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/**
 * Checking a document's blanks: move, resize, draw, name, assign and remove them, with undo. It draws nothing.
 *
 * Spread `pageProps(n)` on the box that holds page n's picture (it must be `position: relative`), and `blankProps(id)`
 * and `handleProps(id, corner)` on whatever stands for a blank and its corners. Mouse, touch and keyboard all work:
 * arrows move by a point (ten with Shift), Alt with arrows resizes, Delete removes, Escape lets go.
 *
 * `reading` is used once. Give the component a `key` (the document's id) to start again with another document.
 */
export function useLayoutEditor(reading: FillableLayout) {
  const [history, send] = useReducer(change, reading, begin);
  const [selected, setSelected] = useState<string | null>(null);
  const [tool, setTool] = useState<BlankType | null>(null);
  const [sketch, setSketch] = useState<{ page: number; rect: Rect } | null>(null);
  const drag = useRef<Drag | null>(null);
  const boxes = useRef(new Map<number, HTMLElement>());
  const { pages, roles, blanks } = history.now;
  const byId = (id: string) => blanks.find((b) => b.id === id);

  /** The pointer in the page's own points, whatever the zoom. */
  const at = (n: number, e: PointerEvent): [number, number] | null => {
    const box = boxes.current.get(n)?.getBoundingClientRect();
    const page = pages[n];
    return !box?.width || !box.height || !page ? null
      : [((e.clientX - box.left) / box.width) * page.width, ((e.clientY - box.top) / box.height) * page.height];
  };

  const grab = (e: PointerEvent<HTMLElement>, id: string, kind: 'move' | Corner) => {
    const blank = byId(id);
    const from = blank && at(blank.page, e);
    if (!blank || !from || e.button !== 0 || tool) return;  // with a tool in hand, the press belongs to the page
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setSelected(id);
    send({ do: 'hold' });
    drag.current = { kind, id, from, rect: blank.rect, page: blank.page };
  };

  const follow = (e: PointerEvent) => {
    const d = drag.current;
    const to = d && at(d.page, e);
    const page = d && pages[d.page];
    if (!d || !to || !page) return;
    if (d.kind === 'draw') {
      setSketch({ page: d.page, rect: drawn(d.from, to, d.type, page) });
      return;
    }
    const [dx, dy] = [to[0] - d.from[0], to[1] - d.from[1]];
    const rect = d.kind === 'move' ? moved(d.rect, dx, dy, page) : resized(d.rect, d.kind, dx, dy, page);
    // Moving it is a person saying where it goes, so it no longer needs checking.
    if (rect.some((v, i) => v !== byId(d.id)?.rect[i])) send({ do: 'set', ids: [d.id], with: { rect, place: 'measured' } });
  };

  const release = (e: PointerEvent, cancelled = false) => {
    const d = drag.current;
    drag.current = null;
    if (d?.kind !== 'draw') {
      if (d) send({ do: 'drop' });
      return;
    }
    const to = at(d.page, e);
    const page = pages[d.page];
    setSketch(null);
    if (cancelled || !to || !page) return;
    add(d.type, d.page, drawn(d.from, to, d.type, page));
    setTool(null);
  };

  const add = (type: BlankType, page: number, rect: Rect, more: Partial<Blank> = {}) => {
    const near = selected ? byId(selected) : undefined;
    const blank: Blank = { label: '', role: near?.role ?? roles[0]?.key ?? null, required: type !== 'checkbox', ...more, id: freshId(blanks), page, rect, type };
    send({ do: 'add', blank });
    setSelected(blank.id);
    return blank.id;
  };

  const remove = (id: string) => {
    send({ do: 'remove', ids: [id] });
    setSelected((s) => (s === id ? null : s));
  };

  const keys = (e: KeyboardEvent, id: string) => {
    const blank = byId(id);
    const page = blank && pages[blank.page];
    const way = ARROWS[e.key];
    if (!blank || !page || e.target !== e.currentTarget) return;
    if (way) {
      const step = e.shiftKey ? 10 : 1;
      const [dx, dy] = [way[0] * step, way[1] * step];
      send({ do: 'set', ids: [id], with: { rect: e.altKey ? resized(blank.rect, 'se', dx, dy, page) : moved(blank.rect, dx, dy, page), place: 'measured' } });
    } else if (e.key === 'Delete' || e.key === 'Backspace') remove(id);
    else if (e.key === 'Escape') setSelected(null);
    else return;
    e.preventDefault();
  };

  const pageRef = useCallback((n: number) => (el: HTMLElement | null) => {
    if (el) boxes.current.set(n, el);
    else boxes.current.delete(n);
  }, []);

  const moves = { onPointerMove: follow, onPointerUp: (e: PointerEvent) => release(e), onPointerCancel: (e: PointerEvent) => release(e, true) };

  return {
    layout: history.now,
    selected: selected ? byId(selected) ?? null : null,
    select: setSelected,
    /** The kind of blank the next press on a page draws; null to go back to picking and moving. */
    tool,
    setTool,
    /** What is being drawn right now, to show as it grows. */
    sketch: sketch && pages[sketch.page] ? { page: sketch.page, style: placed(sketch, pages[sketch.page]!) } : null,
    add,
    remove,
    update: (id: string, more: Partial<Omit<Blank, 'id'>>) => send({ do: 'set', ids: [id], with: more }),
    /** The same thing for several at once, one step to undo ("these six are the client's"). */
    updateMany: (ids: string[], more: Partial<Omit<Blank, 'id'>>) => send({ do: 'set', ids, with: more }),
    setRoles: (next: FillableRole[]) => send({ do: 'roles', roles: next }),
    /** The AI's suggestions a person said yes to, one step to undo. `people` are the new people it suggested. */
    accept: (proposals: Proposal[], people: FillableRole[] = []) => send({ do: 'accept', proposals, people }),
    undo: () => send({ do: 'undo' }),
    redo: () => send({ do: 'redo' }),
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    /** Blanks only the AI saw: a person says yes to where each is, or moves it. */
    toPlace: blanks.filter((b) => b.place === 'check'),
    confirmPlace: (id: string) => send({ do: 'set', ids: [id], with: { place: 'measured' } }),
    unnamed: blanks.filter((b) => b.label.trim() === ''),

    pageProps: (n: number) => ({
      ref: pageRef(n),
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (e.button !== 0) return;
        if (!tool) {
          setSelected(null);
          return;
        }
        const from = at(n, e);
        if (!from) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drag.current = { kind: 'draw', type: tool, from, page: n };
      },
      ...moves,
    }),
    blankProps: (id: string) => {
      const blank = byId(id);
      const page = blank && pages[blank.page];
      return {
        role: 'button' as const,
        tabIndex: 0,
        'aria-pressed': selected === id,
        'aria-label': blank?.label || 'A blank with no name yet',
        style: { ...(blank && page ? placed(blank, page) : {}), touchAction: 'none' as const },
        onPointerDown: (e: PointerEvent<HTMLElement>) => grab(e, id, 'move'),
        onFocus: () => setSelected(id),
        onKeyDown: (e: KeyboardEvent) => keys(e, id),
      };
    },
    handleProps: (id: string, corner: Corner) => ({
      'aria-hidden': true,
      style: { touchAction: 'none' as const, cursor: corner === 'nw' || corner === 'se' ? 'nwse-resize' : 'nesw-resize' },
      onPointerDown: (e: PointerEvent<HTMLElement>) => grab(e, id, corner),
    }),
  };
}

export type LayoutEditor = ReturnType<typeof useLayoutEditor>;
