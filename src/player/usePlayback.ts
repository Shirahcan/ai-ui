import { useCallback, useMemo, useRef, useState, type RefObject, type VideoHTMLAttributes } from 'react';
import { clamp } from './format';
import type { PlayerPreferences } from './preferences';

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
  /** Spread on the <video>: every state above is read from its own events, never assumed from a press. */
  events: VideoHTMLAttributes<HTMLVideoElement>;
}

/**
 * One <video>'s state and commands.
 *
 * ⚠ THE LENGTH IS OFTEN UNKNOWN. A WebM made by the browser's MediaRecorder carries no duration, so the element says
 * `Infinity` until it has played to the end, and a seek bar drawn from that is stuck at nought. `durationHint` (what the
 * product recorded beside the video) fills in until the element knows better.
 */
export function usePlayback(
  video: RefObject<HTMLVideoElement | null>,
  { durationHint, preferences, setPreferences, onError }: {
    durationHint?: number | null;
    preferences: PlayerPreferences;
    setPreferences: (change: Partial<PlayerPreferences>) => void;
    onError?: (code: number) => void;
  },
): Playback {
  const [state, setState] = useState<PlaybackState>({
    playing: false, started: false, ended: false, waiting: false, time: 0, length: null, buffered: 0,
    volume: preferences.volume, muted: false, error: null,
  });
  const patch = useCallback((change: Partial<PlaybackState>) => setState((s) => ({ ...s, ...change })), []);
  /** Where "Try again" picks up. */
  const resumeAt = useRef(0);
  const duration = state.length ?? (durationHint && durationHint > 0 ? durationHint : 0);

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

  const events = useMemo<VideoHTMLAttributes<HTMLVideoElement>>(() => {
    const known = (el: HTMLVideoElement) => (Number.isFinite(el.duration) && el.duration > 0 ? el.duration : null);
    return {
      onLoadedMetadata: (e) => {
        const el = e.currentTarget;
        el.volume = preferences.volume;
        el.defaultPlaybackRate = preferences.rate;
        el.playbackRate = preferences.rate;
        if (resumeAt.current > 0) {
          el.currentTime = resumeAt.current;
          resumeAt.current = 0;
        }
        patch({ length: known(el), error: null });
      },
      onDurationChange: (e) => patch({ length: known(e.currentTarget) }),
      onPlay: () => patch({ playing: true, started: true, ended: false }),
      onPause: () => patch({ playing: false, waiting: false }),
      onEnded: () => patch({ playing: false, ended: true, waiting: false }),
      onWaiting: () => patch({ waiting: true }),
      onPlaying: () => patch({ waiting: false }),
      onCanPlay: () => patch({ waiting: false }),
      onTimeUpdate: (e) => patch({ time: e.currentTarget.currentTime }),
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
  }, [patch, onError, preferences.volume, preferences.rate]);

  return { ...state, duration, play, pause, toggle, seek, skip, setVolume, toggleMute, setRate, retry, events };
}
