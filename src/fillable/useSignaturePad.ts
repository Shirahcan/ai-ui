import { useCallback, useRef, useState, type PointerEvent } from 'react';
import type { Mark } from './types';

type Point = [x: number, y: number];

const INK = '#101a3a';
const PEN = 2.4;
/** Drawn again at this many times the size it was written, so it prints sharp. */
const SHARP = 3;
const MARGIN = 6;

/** The box the ink fills, or null for nothing or a stray dot, which is not a signature. */
export function inkBox(strokes: Point[][]): { x: number; y: number; width: number; height: number } | null {
  const points = strokes.flat();
  if (points.length < 2) return null;
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const [x, y] = [Math.min(...xs), Math.min(...ys)];
  const [width, height] = [Math.max(...xs) - x, Math.max(...ys) - y];
  return width < 8 && height < 8 ? null : { x, y, width, height };
}

function ink(g: CanvasRenderingContext2D, strokes: Point[][]) {
  g.strokeStyle = INK;
  g.lineWidth = PEN;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  for (const stroke of strokes) {
    const [first] = stroke;
    if (!first) continue;
    g.beginPath();
    g.moveTo(...first);
    if (stroke.length === 1) g.lineTo(first[0] + 0.1, first[1]);
    // Through the middle of each pair of points: a hand's curve, not a chain of straight lines.
    stroke.forEach((p, i) => {
      const after = stroke[i + 1];
      if (i > 0) g.quadraticCurveTo(p[0], p[1], ...(after ? ([(p[0] + after[0]) / 2, (p[1] + after[1]) / 2] as Point) : p));
    });
    g.stroke();
  }
}

/**
 * Signing with a finger, pen or mouse. Spread `canvasProps` on a <canvas> of any size; it draws the ink and nothing
 * else. `take()` gives the finished mark, trimmed to the ink on a clear background.
 *
 * ⚠ Always offer a typed name beside it (`{ typed: name }`): somebody using a keyboard, a switch or a screen reader
 * cannot draw.
 */
export function useSignaturePad() {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const strokes = useRef<Point[][]>([]);
  const writing = useRef<number | null>(null);
  const [empty, setEmpty] = useState(true);

  const redraw = useCallback(() => {
    const el = canvas.current;
    const g = el?.getContext('2d');
    if (!el || !g) return;
    const ratio = window.devicePixelRatio || 1;
    const { clientWidth, clientHeight } = el;
    if (el.width !== Math.round(clientWidth * ratio) || el.height !== Math.round(clientHeight * ratio)) {
      el.width = Math.round(clientWidth * ratio);
      el.height = Math.round(clientHeight * ratio);
    }
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, clientWidth, clientHeight);
    ink(g, strokes.current);
  }, []);

  const attach = useCallback((el: HTMLCanvasElement | null) => {
    canvas.current = el;
    if (!el || typeof ResizeObserver === 'undefined') return;
    // Turning a phone resizes the canvas, which wipes it: the ink is kept as points and drawn again.
    const watch = new ResizeObserver(() => redraw());
    watch.observe(el);
    return () => watch.disconnect();
  }, [redraw]);

  const point = (e: PointerEvent): Point => {
    const box = canvas.current?.getBoundingClientRect();
    return [e.clientX - (box?.left ?? 0), e.clientY - (box?.top ?? 0)];
  };

  const settle = () => setEmpty(inkBox(strokes.current) === null);

  const lift = (e: PointerEvent) => {
    if (writing.current !== e.pointerId) return;
    writing.current = null;
    settle();
  };

  return {
    empty,
    clear: () => { strokes.current = []; redraw(); settle(); },
    undo: () => { strokes.current = strokes.current.slice(0, -1); redraw(); settle(); },
    take: (): Mark | null => {
      const box = inkBox(strokes.current);
      const out = document.createElement('canvas');
      const g = box && out.getContext('2d');
      if (!box || !g) return null;
      out.width = Math.ceil((box.width + MARGIN * 2) * SHARP);
      out.height = Math.ceil((box.height + MARGIN * 2) * SHARP);
      g.setTransform(SHARP, 0, 0, SHARP, (MARGIN - box.x) * SHARP, (MARGIN - box.y) * SHARP);
      ink(g, strokes.current);
      const image = out.toDataURL('image/png').split(',')[1];
      return image ? { image } : null;
    },
    canvasProps: {
      ref: attach,
      role: 'img' as const,
      style: { touchAction: 'none' as const },  // or a phone scrolls the page instead of drawing
      onPointerDown: (e: PointerEvent<HTMLCanvasElement>) => {
        if (writing.current !== null || e.button !== 0) return;  // a resting palm is a second pointer
        e.preventDefault();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        writing.current = e.pointerId;
        strokes.current = [...strokes.current, [point(e)]];
        redraw();
      },
      onPointerMove: (e: PointerEvent<HTMLCanvasElement>) => {
        if (writing.current !== e.pointerId) return;
        strokes.current[strokes.current.length - 1]?.push(point(e));
        redraw();
      },
      onPointerUp: lift,
      onPointerCancel: lift,
    },
  };
}
