import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import type { Crop } from './types';

const CLOSEST = 4;

/** The part of a photo a frame shows, as shares of its sides. `shape` is the frame's width over its height. */
export function cropOf(photo: { width: number; height: number }, shape: number, closer: number, [x, y]: [number, number]): Crop {
  const wide = photo.width / photo.height;
  const [w, h] = [Math.min(1, shape / wide) / closer, Math.min(1, wide / shape) / closer];
  const keep = (middle: number, size: number) => Math.min(Math.max(middle - size / 2, 0), 1 - size);
  const [l, t] = [keep(x, w), keep(y, h)];
  return [l, t, l + w, t + h];
}

/**
 * Somebody fitting their photo to the box it goes in (1.234): dragged, brought closer, never stretched and never leaving
 * part of the box empty. It draws nothing. `shape` is the blank's width over its height; for `fit: 'whole'` there is nothing to fit.
 *
 * Put `frameProps` on a box of that shape with `overflow: hidden; position: relative`, and `photoStyle` on the image in it.
 * `crop` goes with the answer: `{ ref, name, sha256, crop }`.
 */
export function usePhotoFrame(photo: { width: number; height: number }, shape: number, start?: Crop) {
  const first = start ? [(start[0] + start[2]) / 2, (start[1] + start[3]) / 2] as [number, number] : [0.5, 0.5] as [number, number];
  const whole = cropOf(photo, shape, 1, [0.5, 0.5]);
  const [middle, setMiddle] = useState(first);
  const [closer, setCloserTo] = useState(start ? Math.min(CLOSEST, Math.max(1, (whole[2] - whole[0]) / (start[2] - start[0]))) : 1);
  const drag = useRef<{ x: number; y: number; middle: [number, number]; width: number; height: number } | null>(null);
  const crop = cropOf(photo, shape, closer, middle);
  const [w, h] = [crop[2] - crop[0], crop[3] - crop[1]];

  /** Kept where it really stands, so a pull past the edge does not have to be pulled all the way back. */
  const go = (to: [number, number], near = closer) => {
    const c = cropOf(photo, shape, near, to);
    setMiddle([(c[0] + c[2]) / 2, (c[1] + c[3]) / 2]);
  };

  return {
    crop,
    closer,
    /** 1 shows as much as fits; 4 is the closest. For a slider. */
    setCloser: (to: number) => {
      const near = Math.min(CLOSEST, Math.max(1, to));
      setCloserTo(near);
      go(middle, near);
    },
    closest: CLOSEST,
    photoStyle: { position: 'absolute', maxWidth: 'none', left: `${(-crop[0] / w) * 100}%`, top: `${(-crop[1] / h) * 100}%`, width: `${100 / w}%`, height: `${100 / h}%` } as CSSProperties,
    frameProps: {
      tabIndex: 0,
      role: 'group' as const,
      style: { touchAction: 'none', cursor: 'move' } as CSSProperties,
      onPointerDown: (e: PointerEvent<HTMLElement>) => {
        const box = e.currentTarget.getBoundingClientRect();
        if (e.button !== 0 || !box.width || !box.height) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        drag.current = { x: e.clientX, y: e.clientY, middle, width: box.width, height: box.height };
      },
      onPointerMove: (e: PointerEvent) => {
        const d = drag.current;
        if (d) go([d.middle[0] - ((e.clientX - d.x) / d.width) * w, d.middle[1] - ((e.clientY - d.y) / d.height) * h]);
      },
      onPointerUp: () => { drag.current = null; },
      onPointerCancel: () => { drag.current = null; },
      onKeyDown: (e: KeyboardEvent) => {
        const way = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
        if (!way) return;
        e.preventDefault();
        go([middle[0] + way[0] * w * 0.05, middle[1] + way[1] * h * 0.05]);
      },
    },
  };
}
