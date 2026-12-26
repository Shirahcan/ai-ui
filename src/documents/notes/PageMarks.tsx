import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { DocumentNote, DocumentNotePlace } from './api';
import type { DocumentNoteWords } from './words';

const inside = (n: number, least = 0, most = 1) => Math.min(most, Math.max(least, n));
const pc = (n: number) => `${n * 100}%`;
/** Under this much of the page, a drag was a press with a shaky hand. */
const SMALLEST = 0.012;

/** Two corners, any way round, as a place; too small to be a box is a point. */
function between(page: number, a: { x: number; y: number }, b: { x: number; y: number }): DocumentNotePlace {
  const [w, h] = [Math.abs(a.x - b.x), Math.abs(a.y - b.y)];
  return w < SMALLEST && h < SMALLEST
    ? { page, ...a, w: null, h: null }
    : { page, x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.max(w, SMALLEST), h: Math.max(h, SMALLEST) };
}

export interface PageMarksProps {
  page: number;
  /** With the number each carries in the list. */
  notes: { note: DocumentNote; number: number; status: string }[];
  selected: string | null;
  placing: boolean;
  draft: DocumentNotePlace | null;
  words: DocumentNoteWords;
  onSelect: (id: string) => void;
  onPlace: (place: DocumentNotePlace) => void;
}

/** The notes over one page, and the hand that places a new one. Everything is a fraction of the page. */
export function PageMarks({ page, notes, selected, placing, draft, words, onSelect, onPlace }: PageMarksProps) {
  // Asked of the press itself: Safari's click does not say it came from a finger.
  const finger = useRef(false);
  const [from, setFrom] = useState<{ x: number; y: number } | null>(null);
  const [drawn, setDrawn] = useState<DocumentNotePlace | null>(null);

  const at = (e: { clientX: number; clientY: number }, el: Element) => {
    const box = el.getBoundingClientRect();
    return { x: inside((e.clientX - box.left) / (box.width || 1)), y: inside((e.clientY - box.top) / (box.height || 1)) };
  };
  // A finger that drags is scrolling the page: it places with a press, and sizes with the corner of the mark.
  const draws = (e: PointerEvent) => e.pointerType !== 'touch' && e.button === 0;

  return (
    <>
      {notes.map(({ note, number, status }) => (
        <Mark key={note.id} note={note} number={number} label={words.mark(number, status, note.text)} on={selected === note.id} onPress={() => onSelect(note.id)} />
      ))}
      {placing && (
        <button
          type="button"
          aria-label={words.placeOnPage(page)}
          className="absolute inset-0 z-10 cursor-crosshair outline-none ring-inset focus-visible:ring-4"
          onPointerDown={(e) => {
            finger.current = e.pointerType === 'touch';
            if (!draws(e)) return;
            follow(e);
            setFrom(at(e, e.currentTarget));
          }}
          onPointerMove={(e) => from && setDrawn(between(page, from, at(e, e.currentTarget)))}
          onPointerCancel={() => { setFrom(null); setDrawn(null); }}
          onPointerUp={(e) => {
            if (!from) return;
            onPlace(between(page, from, at(e, e.currentTarget)));
            setFrom(null);
            setDrawn(null);
          }}
          onClick={(e) => {
            // From the keyboard: the middle of the page, to be moved from there. From a finger: where it pressed.
            if (e.detail === 0) onPlace({ page, x: 0.5, y: 0.5, w: null, h: null });
            else if (finger.current) onPlace({ page, ...at(e, e.currentTarget), w: null, h: null });
          }}
        />
      )}
      {drawn && <div aria-hidden="true" className="pointer-events-none absolute z-10 rounded border-2 border-dashed border-amber-600 bg-amber-300/25" style={boxOf(drawn)} />}
      {!drawn && draft?.page === page && <Draft place={draft} words={words} at={at} onPlace={onPlace} />}
    </>
  );
}

const boxOf = (p: DocumentNotePlace) => ({ left: pc(p.x), top: pc(p.y), width: pc(p.w ?? 0), height: pc(p.h ?? 0) });

function Mark({ note, number, label, on, onPress }: { note: DocumentNote; number: number; label: string; on: boolean; onPress: () => void }) {
  const look = note.done_at
    ? { box: 'border-emerald-700 bg-emerald-200/15', pin: 'bg-emerald-700' }
    : note.sent_at
      ? { box: 'border-blue-700 bg-blue-300/15', pin: 'bg-blue-700' }
      // Dashed as well as amber: not everybody tells the colours apart.
      : { box: 'border-dashed border-amber-700 bg-amber-300/20', pin: 'bg-amber-700' };
  const box = note.w !== null && note.h !== null;
  return (
    <button
      type="button"
      data-note={note.id}
      aria-label={label}
      aria-pressed={on}
      title={note.text}
      onClick={onPress}
      className={`absolute z-[5] outline-none focus-visible:ring-4 ${box ? `rounded border-2 ${look.box}` : 'h-0 w-0'} ${on ? 'z-[6] ring-4 ring-blue-400/60' : ''}`}
      style={boxOf(note)}
    >
      <span className={`absolute flex h-7 min-w-7 items-center justify-center rounded-full border-2 border-white px-1 text-xs font-bold text-white shadow ${look.pin} ${box ? '-left-3.5 -top-3.5' : '-translate-x-1/2 -translate-y-1/2'}`}>
        {note.done_at ? '✓' : number}
      </span>
    </button>
  );
}

/** The place being chosen: dragged by its corner into a box, or moved from the keyboard. */
function Draft({ place, words, at, onPlace }: {
  place: DocumentNotePlace;
  words: DocumentNoteWords;
  at: (e: { clientX: number; clientY: number }, el: Element) => { x: number; y: number };
  onPlace: (place: DocumentNotePlace) => void;
}) {
  const [sizing, setSizing] = useState(false);
  const pageOf = (el: Element) => el.closest('[data-page]') ?? el;
  const key = (e: KeyboardEvent) => {
    const by = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }[e.key];
    if (!by) return;
    e.preventDefault();
    const [dx, dy] = by as [number, number];
    const [w, h] = [place.w ?? 0, place.h ?? 0];
    if (e.shiftKey) {
      const [wide, high] = [inside((place.w ?? SMALLEST) + dx, SMALLEST, 1 - place.x), inside((place.h ?? SMALLEST) + dy, SMALLEST, 1 - place.y)];
      onPlace({ ...place, w: wide, h: high });
    } else {
      onPlace({ ...place, x: inside(place.x + dx, 0, 1 - w), y: inside(place.y + dy, 0, 1 - h) });
    }
  };
  return (
    <div className="absolute z-20 rounded border-2 border-dashed border-amber-700 bg-amber-300/25" style={boxOf(place)}>
      <button
        type="button"
        data-draft
        aria-label={words.thePlace(place.page)}
        onKeyDown={key}
        className="absolute -left-3.5 -top-3.5 flex h-7 w-7 scroll-m-12 items-center justify-center rounded-full border-2 border-white bg-amber-700 text-sm font-bold text-white shadow outline-none focus-visible:ring-4"
      >+</button>
      <span
        aria-hidden="true"
        title={words.sizeIt}
        className="absolute -bottom-3 -right-3 h-6 w-6 cursor-nwse-resize touch-none rounded-full border-2 border-white bg-amber-700 shadow"
        style={place.w === null ? { bottom: -30, right: -30 } : undefined}
        onPointerDown={(e) => {
          follow(e);
          setSizing(true);
        }}
        onPointerMove={(e) => {
          if (!sizing) return;
          const to = at(e, pageOf(e.currentTarget));
          onPlace({ ...place, w: inside(to.x - place.x, SMALLEST, 1 - place.x), h: inside(to.y - place.y, SMALLEST, 1 - place.y) });
        }}
        onPointerUp={() => setSizing(false)}
        onPointerCancel={() => setSizing(false)}
      />
    </div>
  );
}

/** Keep hearing the pointer when it leaves the element. A press that is not a live pointer (a test, a script) cannot be held. */
function follow(e: PointerEvent) {
  try {
    e.currentTarget.setPointerCapture?.(e.pointerId);
  } catch {
    // The press still places the note.
  }
}
