import { useEffect, useRef, useState } from 'react';
import { clamp, clock, spokenTime } from './format';

/**
 * Where the video is, and the way to move it.
 *
 * A real range input lies over a drawn bar, so touch, keyboard and screen readers work as they do on any slider. While it
 * is dragged only the bar moves; the video is asked to seek once, on release (the browser's own `change`), because each
 * seek is a new request to the server and a drag makes dozens.
 */
export function SeekBar({ time, duration, buffered, onSeek }: { time: number; duration: number; buffered: number; onSeek: (to: number) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const at = clamp(drag ?? time, 0, duration);
  const part = (t: number) => `${duration > 0 ? clamp(t / duration, 0, 1) * 100 : 0}%`;

  useEffect(() => {
    const el = input.current;
    if (!el) return undefined;
    const release = () => {
      onSeek(Number(el.value));
      setDrag(null);
    };
    // React's onChange is the browser's `input`; the native `change` is the only event that means "let go".
    el.addEventListener('change', release);
    return () => el.removeEventListener('change', release);
  }, [onSeek]);

  const shown = drag ?? (hover === null ? null : hover * duration);

  return (
    <div
      className="group/seek relative flex h-6 w-full items-center"
      onPointerMove={(e) => {
        if (e.pointerType === 'touch') return;
        const box = e.currentTarget.getBoundingClientRect();
        if (box.width > 0) setHover(clamp((e.clientX - box.left) / box.width, 0, 1));
      }}
      onPointerLeave={() => setHover(null)}
    >
      <input
        ref={input}
        type="range"
        min={0}
        max={duration || 1}
        step={0.1}
        value={at}
        disabled={duration <= 0}
        onChange={(e) => setDrag(Number(e.target.value))}
        aria-label="Seek"
        aria-valuetext={`${spokenTime(at)} of ${spokenTime(duration)}`}
        className="peer absolute inset-0 z-10 m-0 h-full w-full cursor-pointer touch-none opacity-0 disabled:cursor-default"
      />
      <div className="relative h-1 w-full overflow-hidden rounded-full bg-white/30 transition-[height] group-hover/seek:h-1.5 peer-focus-visible:h-1.5 peer-focus-visible:ring-2 peer-focus-visible:ring-white">
        <div className="absolute inset-y-0 left-0 bg-white/40" style={{ width: part(buffered) }} />
        <div className="absolute inset-y-0 left-0" style={{ width: part(at), background: 'var(--player-accent)' }} />
      </div>
      <div
        aria-hidden
        className="pointer-events-none absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow"
        style={{ left: part(at) }}
      />
      {shown !== null && duration > 0 ? (
        <span
          aria-hidden
          className="pointer-events-none absolute bottom-full -translate-x-1/2 whitespace-nowrap rounded-md bg-black/80 px-1.5 py-0.5 text-xs tabular-nums text-white"
          style={{ left: `clamp(1.25rem, ${part(shown)}, calc(100% - 1.25rem))` }}
        >
          {clock(shown)}
        </span>
      ) : null}
    </div>
  );
}
