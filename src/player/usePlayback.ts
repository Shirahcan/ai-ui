import { useCallback, useMemo, useRef, useState, type RefObject, type VideoHTMLAttributes } from 'react';
import { clamp } from './format';
import type { PlayerPreferences } from './preferences';

/** Where the next file picks up, when it is another version of the same video. */
interface Carry {
  /** How far through, 0 to 1. Two recordings of one flow differ in length, so the share is kept, not the second. */
  share: number;
  play: boolean;
}

export interface PlaybackState {
  playing: boolean;
  /** It has played at least once, so the opening Play button has done its job. */
  started: boolean;
  ended: boolean;
  /** Playing, but the picture has not arrived yet. */
  waiting: boolean;
  time: number;
  /** The element's own length once it is known and finite; null until then. */
  length: number | null;
  /** How far ahead the browser has read, in seconds. */
  buffered: number;
  volume: number;
  muted: boolean;
  /** The media error's code (1 to 4), or null. */
  error: number | null;
  carry: Carry | null;
}

export interface Playback extends PlaybackState {
  /** The length to draw: the element's, else the hint, else 0. */
  duration: number;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  seek: (to: number) => void;
  skip: (by: number) => void;
  setVolume: (to: number) => void;
  toggleMute: () => void;
  setRate: (to: number) => void;
  retry: () => void;
  /** Call before changing `src` to another version of the same video: it goes on from here, playing if it was. */
  keepPlace: () => void;
  /** Spread on the <video>: every state above is read from its own events, never assumed from a press. */
  events: VideoHTMLAttributes<HTMLVideoElement>;
}

const FRESH = { playing: false, started: false, ended: false, waiting: false, time: 0, length: null, buffered: 0, error: null, carry: null };

/**
 * One <video>'s state and commands.
 *
 * ⚠ THE LENGTH IS OFTEN UNKNOWN. A WebM made by the browser's MediaRecorder carries no duration, so the element says
 * `Infinity` until it has played to the end, and a seek bar drawn from that is stuck at nought. `durationHint` (what the
 * product recorded beside the video) fills in until the element knows better.
 *
 * ⚠ THE ELEMENT OUTLIVES ITS FILE. A new `src` starts the state afresh and keeps the element: a new player would drop the
 * viewer out of full screen, and an iPhone would refuse to play a new element without another tap.
 */
export function usePlayback(
  video: RefObject<HTMLVideoElement | null>,
  { src, durationHint, preferences, setPreferences, onError }: {
    src: string;
    durationHint?: number | null;
    preferences: PlayerPreferences;
    setPreferences: (change: Partial<PlayerPreferences>) => void;
    onError?: (code: number) => void;
  },
): Playback {
  const hint = durationHint && durationHint > 0 ? durationHint : 0;
  const [state, setState] = useState<PlaybackState>({ ...FRESH, volume: preferences.volume, muted: false });
  const patch = useCallback((change: Partial<PlaybackState>) => setState((s) => ({ ...s, ...change })), []);
  /** Where "Try again" picks up. */
  const resumeAt = useRef(0);
  const duration = state.length ?? hint;

  const [shown, setShown] = useState(src);
  if (shown !== src) {
    setShown(src);
    setState((s) => ({
      ...FRESH, volume: s.volume, muted: s.muted,
      ...(s.carry ? { carry: s.carry, started: true, waiting: s.carry.play, time: s.carry.share * hint } : {}),
    }));
  }

  const play = useCallback(() => {
    const el = video.current;
    if (!el) return;
    // Refused (no gesture) or cut off by a pause: the element fires `pause`, and the state follows that.
    void Promise.resolve(el.play()).catch(() => undefined);
  }, [video]);
  const pause = useCallback(() => video.current?.pause(), [video]);
  const toggle = useCallback(() => (video.current?.paused === false ? pause() : play()), [video, play, pause]);

  const seek = useCallback((to: number) => {
    const el = video.current;
    if (!el) return;
    const t = clamp(to, 0, duration || Number.MAX_SAFE_INTEGER);
    el.currentTime = t;
    patch({ time: t, ended: false });
  }, [video, duration, patch]);
  const skip = useCallback((by: number) => seek((video.current?.currentTime ?? 0) + by), [video, seek]);

  const setVolume = useCallback((to: number) => {
    const el = video.current;
    if (!el) return;
    const v = clamp(Math.round(to * 100) / 100, 0, 1);
    el.volume = v;
    el.muted = v === 0;
    if (v > 0) setPreferences({ volume: v });
  }, [video, setPreferences]);
  const toggleMute = useCallback(() => {
    const el = video.current;
    if (!el) return;
    const silent = el.muted || el.volume === 0;
    // Dragged to nought, then unmuted: back to the last level that made a sound.
    if (silent && el.volume === 0) el.volume = preferences.volume;
    el.muted = !silent;
  }, [video, preferences.volume]);

  const setRate = useCallback((to: number) => {
    const el = video.current;
    if (el) {
      el.defaultPlaybackRate = to;
      el.playbackRate = to;
    }
    setPreferences({ rate: to });
  }, [video, setPreferences]);

  const retry = useCallback(() => {
    const el = video.current;
    if (!el) return;
    resumeAt.current = el.currentTime || state.time;
    patch({ error: null, waiting: false });
    el.load();
    play();
  }, [video, state.time, patch, play]);

  const keepPlace = useCallback(() => {
    setState((s) => {
      const length = s.length ?? hint;
      // Not begun, or finished: the other version opens at its start, as a new video does.
      if (!s.started || s.ended || length <= 0) return { ...s, carry: null };
      // Changed again before the last change arrived: `playing` is false by then, and what it was meant to do stands.
      return { ...s, carry: { share: clamp(s.time / length, 0, 1), play: s.carry?.play ?? s.playing } };
    });
  }, [hint]);

  const { carry } = state;
  const events = useMemo<VideoHTMLAttributes<HTMLVideoElement>>(() => {
    const known = (el: HTMLVideoElement) => (Number.isFinite(el.duration) && el.duration > 0 ? el.duration : null);
    return {
      onLoadedMetadata: (e) => {
        const el = e.currentTarget;
        el.volume = preferences.volume;
        el.defaultPlaybackRate = preferences.rate;
        el.playbackRate = preferences.rate;
        const length = known(el);
        const again = resumeAt.current;
        resumeAt.current = 0;
        if (carry) {
          const time = carry.share * (length ?? hint);
          el.currentTime = time;
          patch({ length, error: null, carry: null, time });
          if (carry.play) play();
          return;
        }
        if (again > 0) el.currentTime = again;
        patch({ length, error: null });
      },
      onDurationChange: (e) => patch({ length: known(e.currentTarget) }),
      onPlay: () => patch({ playing: true, started: true, ended: false }),
      onPause: () => patch({ playing: false, waiting: false }),
      onEnded: () => patch({ playing: false, ended: true, waiting: false }),
      onWaiting: () => patch({ waiting: true }),
      onPlaying: () => patch({ waiting: false }),
      onCanPlay: () => patch({ waiting: false }),
      // The element says 0 as one file leaves for the next: the bar keeps the place it is about to return to.
      onTimeUpdate: (e) => { if (!carry) patch({ time: e.currentTarget.currentTime }); },
      onSeeked: (e) => patch({ time: e.currentTarget.currentTime }),
      onProgress: (e) => {
        const { buffered, currentTime } = e.currentTarget;
        for (let i = 0; i < buffered.length; i++) {
          if (buffered.start(i) <= currentTime + 0.5 && buffered.end(i) >= currentTime) patch({ buffered: buffered.end(i) });
        }
      },
      onVolumeChange: (e) => patch({ volume: e.currentTarget.volume, muted: e.currentTarget.muted }),
      onError: (e) => {
        const code = e.currentTarget.error?.code ?? 4;
        patch({ error: code, playing: false, waiting: false });
        onError?.(code);
      },
    };
  }, [patch, play, onError, carry, hint, preferences.volume, preferences.rate]);

  return { ...state, duration, play, pause, toggle, seek, skip, setVolume, toggleMute, setRate, retry, keepPlace, events };
}
