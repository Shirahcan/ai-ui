import { useEffect, useId, useRef, type ReactNode, type RefObject } from 'react';
import { CAPTION_SIZES, RATES, type CaptionSize } from './preferences';

const SIZE_NAME: Record<CaptionSize, string> = { small: 'Small', medium: 'Medium', large: 'Large' };

/** One version of a video: the same thing recorded on another device. */
export interface VideoResolution {
  value: string;
  /** The device: "Phone", "Tablet", "Desktop". */
  name: string;
  /** Its size, shown beside the name: "390 × 844". */
  detail?: string;
}

function Choices<T extends string | number>({ legend, options, value, name, onPick }: {
  legend: string;
  options: readonly T[];
  value: T;
  name: (o: T) => ReactNode;
  onPick: (o: T) => void;
}) {
  const group = useId();
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="mb-1.5 p-0 text-xs font-medium text-white/70">{legend}</legend>
      <div className="flex flex-wrap gap-1">
        {options.map((o) => (
          <label key={o} className="cursor-pointer">
            <input type="radio" name={group} checked={o === value} onChange={() => onPick(o)} className="peer sr-only" />
            <span className="flex min-h-8 items-center rounded-full px-2.5 text-sm text-white hover:bg-white/15 peer-checked:bg-white peer-checked:font-semibold peer-checked:text-slate-900 peer-focus-visible:ring-2 peer-focus-visible:ring-white peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-black">
              {name(o)}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Resolution, speed and caption size, drawn INSIDE the player: a menu portalled to the page body is invisible in full
 * screen, and counts as a press outside when the player sits in a dialog.
 */
export function SettingsPanel({ trigger, resolutions, resolution, onResolution, rate, onRate, captionSize, onCaptionSize, onClose }: {
  trigger: RefObject<HTMLButtonElement | null>;
  /** Fewer than two, and there is nothing to choose. */
  resolutions: VideoResolution[];
  resolution: string;
  onResolution: (to: string) => void;
  rate: number;
  onRate: (to: number) => void;
  /** null: the video has no captions, so there is no size to choose. */
  captionSize: CaptionSize | null;
  onCaptionSize: (to: CaptionSize) => void;
  onClose: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  const list = useId();

  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('select, input:checked')?.focus({ preventScroll: true });
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !trigger.current?.contains(t)) onClose();
    };
    // On `window`, before the page's own dialog hears it on `document`: Escape closes this panel, not the dialog round it.
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.preventDefault();
      onClose();
      trigger.current?.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', away, true);
    window.addEventListener('keydown', escape, true);
    return () => {
      document.removeEventListener('pointerdown', away, true);
      window.removeEventListener('keydown', escape, true);
    };
  }, [onClose, trigger]);

  return (
    <div
      ref={panel}
      role="group"
      aria-label="Video settings"
      data-player-settings=""
      className="absolute bottom-[4.75rem] right-2 z-30 max-h-[calc(100%-5.5rem)] w-72 max-w-[calc(100%-1rem)] space-y-3 overflow-y-auto rounded-2xl bg-black/85 p-3 text-white shadow-xl backdrop-blur"
    >
      {resolutions.length > 1 ? (
        <div>
          <label htmlFor={list} className="mb-1.5 block text-xs font-medium text-white/70">Resolution</label>
          {/* The browser's own list: it opens over a full screen video and is the phone's own picker on a phone. */}
          <span className="relative block">
            <select
              id={list}
              value={resolution}
              onChange={(e) => onResolution(e.target.value)}
              className="block min-h-10 w-full cursor-pointer appearance-none truncate rounded-xl border border-white/25 bg-white/10 pl-3 pr-9 text-base text-white outline-none hover:bg-white/15 focus-visible:ring-2 focus-visible:ring-white sm:text-sm"
            >
              {resolutions.map((r) => (
                <option key={r.value} value={r.value} className="bg-slate-900 text-white">{r.detail ? `${r.name} (${r.detail})` : r.name}</option>
              ))}
            </select>
            <svg aria-hidden="true" viewBox="0 0 20 20" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m5 8 5 5 5-5" /></svg>
          </span>
        </div>
      ) : null}
      <Choices legend="Speed" options={RATES} value={rate} name={(r) => `${r}x`} onPick={onRate} />
      {captionSize ? <Choices legend="Caption size" options={CAPTION_SIZES} value={captionSize} name={(s) => SIZE_NAME[s]} onPick={onCaptionSize} /> : null}
    </div>
  );
}
