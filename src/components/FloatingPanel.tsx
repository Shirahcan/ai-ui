/**
 * A floating card that can MOVE and FOLD (owner 2026-12-08: "make the cards (work, walk, especially the manual run)
 * fully collapsible e.g. into a strip to allow for users to easily expose hidden surfaces and/or make them
 * draggable/movable similar to the chat panel").
 *
 * One primitive for every card that floats over the product's pages (the walk card and its guided run, the work card,
 * the assist bar, the demo bar), so they move and fold the same way instead of each growing its own copy:
 *
 *  - MOVE: drag the grip (or press it and use the arrow keys). The spot is kept per card on this device and clamped to
 *    the window, so a smaller window never strands a card off screen. Double-click the grip to put it back.
 *  - FOLD: the fold button turns the card into a slim strip that still says what is happening; the strip moves the same
 *    way and opens with one click. Folded is kept for this tab (sessionStorage), so a reload mid-walk keeps it folded
 *    and a new tab starts with every card open: a folded card is never a surface someone cannot find.
 *
 * The grip and fold controls are chrome (`data-porter-chrome`): a walk never acts on them and a recording leaves them out.
 */
import * as React from 'react';
import { useWorksOverDialogs } from './useWorksOverDialogs';

export type FloatingAnchor = 'bottom-left' | 'bottom-center';

/** Where a moved card sits: its left edge and its distance from the bottom (cards grow upwards from the bottom). */
export interface FloatingSpot {
  left: number;
  bottom: number;
}

export interface FloatingPanelProps {
  /** The card's own key: its spot and fold are kept under it (`porter.float.<id>`). */
  id: string;
  /** What the card is, for its region, its grip and its strip ("Porter's work", "The walk"). */
  label: string;
  /** Where it sits until someone moves it. */
  anchor?: FloatingAnchor;
  /** The card's look, WITHOUT a position: FloatingPanel places it. */
  className: string;
  /** Classes for the grip-and-fold row, to sit inside the card's own padding. */
  headerClassName?: string;
  /** What the folded strip says (a few words and the state, e.g. "Generating tests: Working"). */
  strip: React.ReactNode;
  /** Something that pulses on the strip while work is happening. */
  busy?: boolean;
  /** Controlled fold, for a card that also folds itself (the work card folds while the walk holds its corner). */
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  /** data-* attributes the product's walk runner and recorder look for on the card (`data-walk-overlay`, ...). */
  attrs?: Record<string, string>;
  /** The region's role: `region` for a labelled card (default), or none for a card that is a live area. */
  role?: 'region' | null;
  ariaLive?: 'polite';
  children: React.ReactNode;
}

const EDGE = 8;
const ARROW_STEP = 24;
/*
 * Above a product's bottom bar (a phone's dock publishes `--floating-dock-offset`, as AssistantDock already reads): on a
 * phone the walk card sat over the dock (owner 2026-12-08).
 */
const ANCHOR_CLASS: Record<FloatingAnchor, string> = {
  'bottom-left': 'bottom-[calc(1rem+var(--floating-dock-offset,0px))] left-4',
  'bottom-center': 'bottom-[calc(1.25rem+var(--floating-dock-offset,0px))] left-1/2 -translate-x-1/2',
};

const spotKey = (id: string) => `porter.float.${id}.spot`;
const foldKey = (id: string) => `porter.float.${id}.folded`;

function readSpot(id: string): FloatingSpot | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(spotKey(id));
    const v = raw ? (JSON.parse(raw) as Partial<FloatingSpot>) : null;
    return v && typeof v.left === 'number' && typeof v.bottom === 'number' ? { left: v.left, bottom: v.bottom } : null;
  } catch {
    return null;
  }
}

function writeSpot(id: string, spot: FloatingSpot | null): void {
  try {
    if (spot) window.localStorage.setItem(spotKey(id), JSON.stringify(spot));
    else window.localStorage.removeItem(spotKey(id));
  } catch {
    // Storage refused (private mode, quota): the card still moves, it just forgets on reload.
  }
}

function readFolded(id: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(foldKey(id)) === '1';
  } catch {
    return false;
  }
}

function writeFolded(id: string, folded: boolean): void {
  try {
    if (folded) window.sessionStorage.setItem(foldKey(id), '1');
    else window.sessionStorage.removeItem(foldKey(id));
  } catch {
    // As above: folding still works for this page.
  }
}

/** The window's size, re-read on resize, so a kept spot is clamped to the window it is drawn in. */
function subscribeResize(onChange: () => void): () => void {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
}
const viewportSnapshot = () => `${window.innerWidth}x${window.innerHeight}`;
const serverSnapshot = () => '0x0';

/** Keep at least a grip's worth of the card on screen whatever the window does. */
export function clampSpot(spot: FloatingSpot, viewport: { width: number; height: number }, size?: { width: number; height: number }): FloatingSpot {
  if (viewport.width <= 0 || viewport.height <= 0) return spot;
  const maxLeft = Math.max(EDGE, viewport.width - (size ? Math.min(size.width, viewport.width - 2 * EDGE) : 160) - EDGE);
  const maxBottom = Math.max(EDGE, viewport.height - (size ? Math.min(size.height, viewport.height - 2 * EDGE) : 48) - EDGE);
  return {
    left: Math.round(Math.min(Math.max(spot.left, EDGE), maxLeft)),
    bottom: Math.round(Math.min(Math.max(spot.bottom, EDGE), maxBottom)),
  };
}

function GripIcon(): React.JSX.Element {
  return (
    <svg aria-hidden viewBox="0 0 12 12" className="h-3 w-3" fill="currentColor">
      {[2, 6, 10].map((y) => [3.5, 8.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.1" />))}
    </svg>
  );
}

function ChevronIcon({ up }: { up: boolean }): React.JSX.Element {
  return (
    <svg aria-hidden viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
      <path d={up ? 'M3 7.5 6 4.5 9 7.5' : 'M3 4.5 6 7.5 9 4.5'} />
    </svg>
  );
}

const control = 'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-slate-400 outline-none hover:bg-slate-900/5 hover:text-slate-700 focus-visible:ring-2 focus-visible:ring-[#4361EE]';

export function FloatingPanel({
  id, label, anchor = 'bottom-left', className, headerClassName = '', strip, busy = false,
  collapsed, onCollapsedChange, attrs, role = 'region', ariaLive, children,
}: FloatingPanelProps): React.JSX.Element {
  const [spot, setSpot] = React.useState<FloatingSpot | null>(() => readSpot(id));
  const [ownFolded, setOwnFolded] = React.useState<boolean>(() => readFolded(id));
  const folded = collapsed ?? ownFolded;
  const viewport = React.useSyncExternalStore(subscribeResize, viewportSnapshot, serverSnapshot);
  const [vw, vh] = viewport.split('x').map(Number) as [number, number];
  const boxRef = React.useRef<HTMLDivElement | null>(null);
  useWorksOverDialogs(boxRef);
  const drag = React.useRef<{ pointerId: number; dx: number; dyBottom: number; width: number; height: number; moved: boolean; startX: number; startY: number } | null>(null);
  const dragged = React.useRef<FloatingSpot | null>(null);
  const [dragging, setDragging] = React.useState(false);

  const setFolded = (next: boolean) => {
    if (collapsed === undefined) {
      setOwnFolded(next);
      writeFolded(id, next);
    }
    onCollapsedChange?.(next);
  };

  const place = (next: FloatingSpot | null) => {
    setSpot(next);
    writeSpot(id, next);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    const box = boxRef.current?.getBoundingClientRect();
    if (!box) return;
    drag.current = {
      pointerId: e.pointerId, dx: e.clientX - box.left, dyBottom: box.bottom - e.clientY,
      width: box.width, height: box.height, moved: false, startX: e.clientX, startY: e.clientY,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Not every environment supports capture; the drag still follows while the pointer is over the grip.
    }
  };
  const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 4) return;
    if (!d.moved) {
      d.moved = true;
      setDragging(true);
    }
    const next = clampSpot(
      { left: e.clientX - d.dx, bottom: window.innerHeight - (e.clientY + d.dyBottom) },
      { width: window.innerWidth, height: window.innerHeight },
      { width: d.width, height: d.height },
    );
    dragged.current = next;
    setSpot(next);
  };
  const onPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drag.current = null;
    if (d.moved) {
      setDragging(false);
      // The spot drawn during the drag is the one kept.
      if (dragged.current) writeSpot(id, dragged.current);
    }
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const moves: Record<string, [number, number]> = { ArrowLeft: [-ARROW_STEP, 0], ArrowRight: [ARROW_STEP, 0], ArrowUp: [0, ARROW_STEP], ArrowDown: [0, -ARROW_STEP] };
    const m = moves[e.key];
    if (!m) return;
    e.preventDefault();
    const box = boxRef.current?.getBoundingClientRect();
    const from = spot ?? (box ? { left: box.left, bottom: window.innerHeight - box.bottom } : { left: EDGE, bottom: EDGE });
    place(clampSpot({ left: from.left + m[0], bottom: from.bottom + m[1] }, { width: window.innerWidth, height: window.innerHeight }, box ? { width: box.width, height: box.height } : undefined));
  };

  // A kept spot is clamped to THIS window (it may be smaller than the one it was kept in).
  const shown = spot ? clampSpot(spot, { width: vw, height: vh }) : null;
  const where = shown ? '' : ANCHOR_CLASS[anchor];
  // `pointerEvents: auto` always: an open modal switches presses off for all of <body>, and one on the card fell through
  // it onto the modal's backdrop, closing the modal (see useWorksOverDialogs).
  const style: React.CSSProperties = shown
    ? // ⚠ dvh, never vh (owner 2026-12-08, a phone): 100vh is the screen with the browser's bars HIDDEN, so with them
      // showing a bottom-pinned card ran off the top and took its fold control with it. dvh is the screen as seen.
      { pointerEvents: 'auto', left: shown.left, bottom: shown.bottom, maxHeight: `calc(100dvh - ${shown.bottom}px - 1rem)` }
    : { pointerEvents: 'auto' };

  const grip = (
    <button
      type="button"
      aria-label={`Move ${label}`}
      title="Drag to move. Double-click to put it back. Arrow keys move it too."
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
      onDoubleClick={() => place(null)}
      className={`${control} touch-none select-none ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
    >
      <GripIcon />
    </button>
  );

  if (folded) {
    return (
      <div
        ref={boxRef}
        role="group"
        aria-label={label}
        data-porter-chrome=""
        data-floating-strip={id}
        {...attrs}
        style={style}
        className={`fixed ${where} z-[2147483000] flex max-w-[calc(100vw-1rem)] items-center gap-1 rounded-full border border-white bg-white/90 py-1 pl-1 pr-1 text-xs text-slate-800 shadow-xl backdrop-blur-xl`}
      >
        {grip}
        <button
          type="button"
          onClick={() => setFolded(false)}
          className="flex min-w-0 items-center gap-2 whitespace-nowrap rounded-full px-2 py-1 font-medium outline-none hover:bg-slate-900/5 focus-visible:ring-2 focus-visible:ring-[#4361EE]"
        >
          {busy ? <span aria-hidden className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-[#4361EE]" /> : null}
          <span className="max-w-[18rem] truncate">{strip}</span>
        </button>
        <button type="button" aria-label={`Open ${label}`} onClick={() => setFolded(false)} className={control}>
          <ChevronIcon up />
        </button>
      </div>
    );
  }

  return (
    <div
      ref={boxRef}
      role={role ?? undefined}
      aria-label={role ? label : undefined}
      aria-live={ariaLive}
      {...attrs}
      style={style}
      className={`fixed ${where} z-[2147483000] ${className}`}
    >
      <div data-porter-chrome="" className={`flex shrink-0 items-center justify-between ${headerClassName}`}>
        {grip}
        <button type="button" aria-label={`Fold ${label} into a strip`} title="Fold into a strip" onClick={() => setFolded(true)} className={control}>
          <ChevronIcon up={false} />
        </button>
      </div>
      {children}
    </div>
  );
}
