import { useEffect, useRef, useState, type PointerEvent } from 'react';

export interface DropPlace {
  /** The page it lands beside. */
  tile: string;
  side: 'before' | 'after';
}

/** How far a mouse goes before a press is a drag. */
const SLOP = 6;

/**
 * Dragging pages with a mouse or a pen. A finger scrolls instead: on a phone pages are moved with the buttons, or a page
 * would be picked up each time somebody scrolls past it.
 */
export function usePageDrag(onDrop: (key: string, at: DropPlace) => void) {
  const [drag, setDrag] = useState<{ key: string; at: DropPlace | null } | null>(null);
  const from = useRef<{ key: string; x: number; y: number } | null>(null);
  const live = useRef({ drag, onDrop });
  useEffect(() => {
    live.current = { drag, onDrop };
  });
  /** The click that ends a drag must not also choose the page. */
  const justDragged = useRef(false);

  useEffect(() => {
    const move = (e: globalThis.PointerEvent) => {
      const start = from.current;
      if (!start) return;
      if (!live.current.drag && Math.hypot(e.clientX - start.x, e.clientY - start.y) < SLOP) return;
      e.preventDefault();
      const tile = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-tile]');
      let at: DropPlace | null = live.current.drag?.at ?? null; // between two pages: the last place still holds
      if (tile) {
        const box = tile.getBoundingClientRect();
        at = { tile: tile.dataset.tile!, side: e.clientX < box.left + box.width / 2 ? 'before' : 'after' };
      }
      const next = { key: start.key, at };
      live.current.drag = next;
      setDrag(next);
    };
    const end = (drop: boolean) => {
      const { drag: now } = live.current;
      from.current = null;
      if (!now) return;
      live.current.drag = null;
      setDrag(null);
      justDragged.current = true;
      setTimeout(() => {
        justDragged.current = false;
      }, 0);
      if (drop && now.at && now.at.tile !== now.key) live.current.onDrop(now.key, now.at);
    };
    const up = () => end(true);
    const cancel = () => end(false);
    const escape = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') end(false);
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', escape);
    };
  }, []);

  return {
    drag,
    wasDrag: () => justDragged.current,
    start: (key: string) => (e: PointerEvent) => {
      if (e.pointerType !== 'touch' && e.button === 0) from.current = { key, x: e.clientX, y: e.clientY };
    },
  };
}
