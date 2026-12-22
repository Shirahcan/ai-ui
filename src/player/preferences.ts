import { useCallback, useSyncExternalStore } from 'react';
import { clamp } from './format';

export type CaptionSize = 'small' | 'medium' | 'large';

/** What a viewer chose, kept for their next video. Mute is NOT here: a video that opens silent looks broken. */
export interface PlayerPreferences {
  /** null: never chosen, so the player's own default applies. */
  captions: boolean | null;
  captionSize: CaptionSize;
  rate: number;
  volume: number;
}

export const RATES = [0.75, 1, 1.25, 1.5, 2] as const;
export const CAPTION_SIZES: CaptionSize[] = ['small', 'medium', 'large'];
const DEFAULTS: PlayerPreferences = { captions: null, captionSize: 'medium', rate: 1, volume: 1 };

const listeners = new Set<() => void>();
/** The parsed value per key, so a snapshot keeps its identity until the stored text changes. */
const parsed = new Map<string, { raw: string | null; value: PlayerPreferences }>();
/** Where storage is refused (private mode), the choice still holds for this page. */
const inMemory = new Map<string, string>();

function parse(raw: string | null): PlayerPreferences {
  let v: Partial<PlayerPreferences> = {};
  try {
    const got: unknown = JSON.parse(raw ?? '{}');
    if (got && typeof got === 'object') v = got as Partial<PlayerPreferences>;
  } catch {
    // Not ours, or cut short: the defaults apply and the next choice writes it afresh.
  }
  return {
    captions: typeof v.captions === 'boolean' ? v.captions : DEFAULTS.captions,
    captionSize: CAPTION_SIZES.includes(v.captionSize as CaptionSize) ? (v.captionSize as CaptionSize) : DEFAULTS.captionSize,
    rate: (RATES as readonly number[]).includes(v.rate as number) ? (v.rate as number) : DEFAULTS.rate,
    volume: typeof v.volume === 'number' && Number.isFinite(v.volume) ? clamp(v.volume, 0.05, 1) : DEFAULTS.volume,
  };
}

function read(key: string): PlayerPreferences {
  let raw: string | null = inMemory.get(key) ?? null;
  if (raw === null) {
    try {
      raw = window.localStorage.getItem(key);
    } catch {
      raw = null;
    }
  }
  const seen = parsed.get(key);
  if (seen && seen.raw === raw) return seen.value;
  const value = parse(raw);
  parsed.set(key, { raw, value });
  return value;
}

function write(key: string, change: Partial<PlayerPreferences>): void {
  const raw = JSON.stringify({ ...read(key), ...change });
  try {
    window.localStorage.setItem(key, raw);
    inMemory.delete(key);
  } catch {
    inMemory.set(key, raw);
  }
  listeners.forEach((l) => l());
}

function subscribe(onChange: () => void): () => void {
  listeners.add(onChange);
  window.addEventListener('storage', onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener('storage', onChange);
  };
}

/** The viewer's saved choices, shared by every player on the page and safe to render on a server. */
export function usePlayerPreferences(key: string): [PlayerPreferences, (change: Partial<PlayerPreferences>) => void] {
  const value = useSyncExternalStore(subscribe, () => read(key), () => DEFAULTS);
  const set = useCallback((change: Partial<PlayerPreferences>) => write(key, change), [key]);
  return [value, set];
}
