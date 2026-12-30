import { useCallback, useReducer, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { moved, placed, type Corner } from './geometry';
import { aligned, alignment, dotsPerInch, firstBox, inBox, looksSoft, onLike, pagesOf, rectOn, scaled, widened, type Align, type Pictures } from './pictures';
import { became, started, stepped, type Step, type Steps } from './steps';
import type { FillablePage, FoundPicture, PictureFile, PlacedPicture, Rect, RemovedPicture } from './types';

type Change = Step | { do: 'change'; with: (now: Pictures) => Pictures };
type Drag = { kind: 'move' | Corner | 'box'; id: string; page: number; from: [number, number]; rect: Rect };

const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

const reduced = (h: Steps<Pictures>, c: Change) => (c.do === 'change' ? became(h, c.with(h.now)) : stepped(h, c));
const key = (r: RemovedPicture) => `${r.how}:${r.pages.join()}:${r.rect.join()}`;

/**
 * Putting a logo or a picture on a document's pages, and taking off one it came with (1.234). It draws nothing.
 *
 * Spread `pageProps(n)` on the box that holds page n's picture (`position: relative`), then for each of `on(n)` an element
 * with `pictureProps(id, n)`, the image inside it, and `handleProps(id, corner, n)` on its corners. One that goes on every
 * page is on every page here too, and can be moved from any of them. It is never stretched. Arrows move it by a point (ten
 * with Shift), Alt with arrows makes it larger or smaller, Delete takes it off, Escape lets go.
 *
 * `start` is read once: give the component a `key` to start again. Hand `pictures` and `removed` to the server as they are
 * (ai-client `FillableTemplates::check()` or `placePictures()`), always with the pages WITHOUT them.
 */
export function usePictureEditor(pages: FillablePage[], start: Partial<Pictures> = {}) {
  const [history, send] = useReducer(reduced, { pictures: start.pictures ?? [], removed: start.removed ?? [] }, started);
  const [selected, setSelected] = useState<string | null>(null);
  const [boxing, setBoxing] = useState(false);
  const [box, setBox] = useState<{ page: number; rect: Rect } | null>(null);
  const drag = useRef<Drag | null>(null);
  const boxes = useRef(new Map<number, HTMLElement>());
  const { pictures, removed } = history.now;
  const byId = (id: string) => pictures.find((p) => p.id === id);
  const change = (make: (now: Pictures) => Pictures) => send({ do: 'change', with: make });

  const at = (n: number, e: PointerEvent): [number, number] | null => {
    const seen = boxes.current.get(n)?.getBoundingClientRect();
    const page = pages[n];
    return !seen?.width || !seen.height || !page ? null
      : [((e.clientX - seen.left) / seen.width) * page.width, ((e.clientY - seen.top) / seen.height) * page.height];
  };

  const update = (id: string, more: Partial<Omit<PlacedPicture, 'id'>>) => change((now) => (now.pictures.some((p) => p.id === id)
    ? { ...now, pictures: now.pictures.map((p) => (p.id === id ? { ...p, ...more } : p)) } : now));

  const add = (file: PictureFile, where: Partial<Pick<PlacedPicture, 'page' | 'rect' | 'on' | 'behind' | 'opacity'>> = {}): string | null => {
    const home = where.page ?? 0;
    const page = pages[home];
    if (!page) return null;
    const [id = ''] = fresh(1);
    const rect = where.rect ? inBox(where.rect, file) : firstBox(file, page);
    const { ref, sha256, name, width, height } = file;
    change((now) => ({ ...now, pictures: [...now.pictures, { on: 'this', behind: false, opacity: 1, ...where, page: home, id, ref, sha256, name, width, height, rect }] }));
    setSelected(id);
    return id;
  };

  /** Ids nobody has yet. */
  const fresh = (many: number): string[] => {
    const ids: string[] = [];
    for (let n = pictures.length + 1; ids.length < many; n += 1) if (!byId(`picture-${n}`)) ids.push(`picture-${n}`);
    return ids;
  };

  const remove = (id: string) => {
    change((now) => ({ ...now, pictures: now.pictures.filter((p) => p.id !== id) }));
    setSelected((s) => (s === id ? null : s));
  };

  const grab = (e: PointerEvent<HTMLElement>, id: string, kind: 'move' | Corner, n: number) => {
    const picture = byId(id);
    const from = picture && at(n, e);
    if (!picture || !from || e.button !== 0 || boxing) return;  // while a box is drawn, the press belongs to the page
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setSelected(id);
    // Taken hold of on another page than its own: it is measured there from now on, so it stays under the finger.
    const rect = rectOn(picture, n, pages);
    send({ do: 'hold' });
    drag.current = { kind, id, from, rect, page: n };
  };

  const follow = (e: PointerEvent) => {
    const d = drag.current;
    const to = d && at(d.page, e);
    const page = d && pages[d.page];
    if (!d || !to || !page) return;
    if (d.kind === 'box') {
      setBox({ page: d.page, rect: between(d.from, to, page) });
      return;
    }
    const [dx, dy] = [to[0] - d.from[0], to[1] - d.from[1]];
    const rect = d.kind === 'move' ? moved(d.rect, dx, dy, page) : scaled(d.rect, d.kind, dx, dy, page);
    const now = byId(d.id);
    const last = now?.page === d.page ? now.rect : d.rect;
    if (rect.some((v, i) => v !== last[i])) update(d.id, { rect, page: d.page });
  };

  const release = () => {
    const d = drag.current;
    drag.current = null;
    if (d && d.kind !== 'box') send({ do: 'drop' });
  };

  const keys = (e: KeyboardEvent, id: string, n: number) => {
    const picture = byId(id);
    const page = pages[n];
    const way = ARROWS[e.key];
    if (!picture || !page || e.target !== e.currentTarget) return;
    if (way) {
      const step = e.shiftKey ? 10 : 1;
      const rect = rectOn(picture, n, pages);
      const larger = (way[0] || way[1]) * step;
      update(id, { page: n, rect: e.altKey ? widened(rect, rect[2] - rect[0] + larger, page) : moved(rect, way[0] * step, way[1] * step, page) });
    } else if (e.key === 'Delete' || e.key === 'Backspace') remove(id);
    else if (e.key === 'Escape') setSelected(null);
    else return;
    e.preventDefault();
  };

  const pageRef = useCallback((n: number) => (el: HTMLElement | null) => {
    if (el) boxes.current.set(n, el);
    else boxes.current.delete(n);
  }, []);

  const chosen = selected ? byId(selected) ?? null : null;
  const home = chosen ? pages[chosen.page] : undefined;

  return {
    pictures,
    /** Ones the file came with that go. */
    removed,
    selected: chosen,
    select: setSelected,
    add,
    update,
    remove,
    /** Another picture where this one stands, as large as fits there. */
    swap: (id: string, file: PictureFile) => {
      const was = byId(id);
      if (was) update(id, { ref: file.ref, sha256: file.sha256, name: file.name, width: file.width, height: file.height, rect: inBox(was.rect, file) });
    },
    /** One the file came with, exchanged for a better copy in the same places. One step to undo. */
    exchange: (found: FoundPicture, file: PictureFile): string => {
      const on = onLike(found, pages.length);
      // On some of the pages and no rule says which: one on each of them.
      const at = on === 'this' && found.pages.length > 0 ? found.pages : [found.pages[0] ?? found.page];
      const ids = fresh(at.length);
      const { ref, sha256, name, width, height } = file;
      change((now) => ({
        pictures: [...now.pictures, ...at.map((page, i) => (
          { id: ids[i]!, ref, sha256, name, width, height, page, rect: inBox(found.rect, file), on, behind: false, opacity: 1 }))],
        removed: [...now.removed.filter((r) => key(r) !== key(found)), { pages: found.pages, rect: found.rect, how: found.how }],
      }));
      setSelected(ids[0]!);
      return ids[0]!;
    },
    takeOff: (found: FoundPicture) => change((now) => (now.removed.some((r) => key(r) === key(found)) ? now
      : { ...now, removed: [...now.removed, { pages: found.pages, rect: found.rect, how: found.how }] })),
    putBack: (found: Pick<FoundPicture, 'pages' | 'rect' | 'how'>) => change((now) => ({ ...now, removed: now.removed.filter((r) => key(r) !== key(found)) })),
    isTakenOff: (found: Pick<FoundPicture, 'pages' | 'rect' | 'how'>) => removed.some((r) => key(r) === key(found)),

    /** In points: 72 to an inch, 28.35 to a centimetre. */
    setWidth: (id: string, width: number) => {
      const picture = byId(id);
      const page = picture && pages[picture.page];
      if (picture && page) update(id, { rect: widened(picture.rect, width, page) });
    },
    /** A slider's whole way is one step to undo: `hold` when it is taken, `letGo` when it is let go. */
    hold: () => send({ do: 'hold' }),
    letGo: () => send({ do: 'drop' }),
    align: (id: string, to: Align) => {
      const picture = byId(id);
      const page = picture && pages[picture.page];
      if (picture && page) update(id, { rect: aligned(picture.rect, to, page) });
    },
    /** Which of left, centre and right the chosen one stands at, or null. */
    alignment: chosen && home ? alignment(chosen.rect, home) : null,
    dotsPerInch,
    looksSoft,

    undo: () => send({ do: 'undo' }),
    redo: () => send({ do: 'redo' }),
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,

    /** What to draw on page `n`, those behind the words first. */
    on: (n: number) => pictures.filter((p) => pagesOf(p, pages.length).includes(n)).sort((a, b) => Number(b.behind ?? false) - Number(a.behind ?? false)),

    /** Drawing a box round a picture on the page, to take it out (ai-client `takePicture()`). */
    boxing,
    setBoxing: (on: boolean) => {
      setBoxing(on);
      setBox(null);
    },
    /** The box drawn so far, in points; null while there is none. */
    box,
    boxStyle: box && pages[box.page] ? placed(box, pages[box.page]!) : null,

    pageProps: (n: number) => ({
      ref: pageRef(n),
      ...(boxing ? { style: { touchAction: 'none' as const, cursor: 'crosshair' } } : {}),
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        if (e.button !== 0) return;
        if (!boxing) {
          setSelected(null);
          return;
        }
        const from = at(n, e);
        if (!from) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drag.current = { kind: 'box', id: '', from, page: n, rect: [0, 0, 0, 0] };
      },
      onPointerMove: follow,
      onPointerUp: release,
      onPointerCancel: release,
    }),
    pictureProps: (id: string, n: number) => {
      const picture = byId(id);
      const page = pages[n];
      return {
        role: 'button' as const,
        tabIndex: 0,
        'aria-pressed': selected === id,
        'aria-label': picture?.name || 'A picture',
        style: { ...(picture && page ? placed({ rect: rectOn(picture, n, pages) }, page) : {}), opacity: picture?.opacity ?? 1, touchAction: 'none' as const },
        onPointerDown: (e: PointerEvent<HTMLElement>) => grab(e, id, 'move', n),
        onFocus: () => setSelected(id),
        onKeyDown: (e: KeyboardEvent) => keys(e, id, n),
      };
    },
    handleProps: (id: string, corner: Corner, n: number) => ({
      'aria-hidden': true,
      style: { touchAction: 'none' as const, cursor: corner === 'nw' || corner === 'se' ? 'nwse-resize' : 'nesw-resize' },
      onPointerDown: (e: PointerEvent<HTMLElement>) => grab(e, id, corner, n),
    }),
  };
}

function between(from: [number, number], to: [number, number], page: FillablePage): Rect {
  const keep = (v: number, most: number) => Math.round(Math.min(Math.max(v, 0), most) * 100) / 100;
  return [keep(Math.min(from[0], to[0]), page.width), keep(Math.min(from[1], to[1]), page.height), keep(Math.max(from[0], to[0]), page.width), keep(Math.max(from[1], to[1]), page.height)];
}

export type PictureEditor = ReturnType<typeof usePictureEditor>;
