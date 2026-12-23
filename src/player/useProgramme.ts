import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { clamp } from './format';
import type { Playback } from './usePlayback';

/** What a scene is told as it plays, so it can keep to the player's clock (`useSceneTimeline`). */
export interface PlayerSceneClock {
  /** Seconds from the scene's start. */
  time: number;
  playing: boolean;
  rate: number;
  /** It is over and fading out over what comes next. */
  leaving: boolean;
}

/**
 * An opening or an ending the PRODUCT draws, live, before or after the video: never part of the file. It fills the
 * player at any size, so one scene serves every recording, and changing its words re-records nothing.
 */
export interface PlayerScene {
  /** Its length in seconds when nothing is read aloud, or until the narration's own length is known. */
  duration: number;
  /** Its narration. Without it (or if it will not load) the scene plays silently for `duration`. */
  audioSrc?: string | null;
  render: (clock: PlayerSceneClock) => ReactNode;
}

export type ProgrammePart = 'opening' | 'video' | 'ending';

export interface Programme extends Playback {
  part: ProgrammePart;
  /** Seconds into the opening or ending; 0 during the video. */
  sceneTime: number;
}

/** The breath after the last word, before what comes next. */
const TAIL = 1;
const TICK_MS = 100;

/** How long an audio file is, read without playing it; null until known, or when it will not load. */
function useAudioLength(src: string | null | undefined): number | null {
  const [known, setKnown] = useState<{ src: string; seconds: number } | null>(null);
  useEffect(() => {
    if (!src || typeof Audio === 'undefined') return undefined;
    const probe = new Audio();
    probe.preload = 'metadata';
    const read = () => {
      if (Number.isFinite(probe.duration) && probe.duration > 0) setKnown({ src, seconds: probe.duration });
    };
    probe.addEventListener('loadedmetadata', read);
    probe.src = src;
    return () => {
      probe.removeEventListener('loadedmetadata', read);
      probe.removeAttribute('src');
    };
  }, [src]);
  return known !== null && known.src === src ? known.seconds : null;
}

/**
 * The opening, the video and the ending as ONE thing to watch: one length, one seek bar, one Play. It answers with the
 * same shape as {@link Playback}, so the player's controls do not know there are parts.
 *
 * With neither scene it is the video's own playback, unchanged.
 *
 * ⚠ PHONES PLAY ONLY WHAT A TAP STARTED. The tap that starts the opening also readies the video and the narration
 * (`load()` inside the press), because both begin later with nobody touching anything.
 */
export function useProgramme(
  p: Playback,
  video: RefObject<HTMLVideoElement | null>,
  audio: RefObject<HTMLAudioElement | null>,
  { src, opening, ending, rate }: { src: string; opening?: PlayerScene | null; ending?: PlayerScene | null; rate: number },
): Programme {
  const first: ProgrammePart = opening ? 'opening' : 'video';
  const [part, setPart] = useState<ProgrammePart>(first);
  const [scene, setScene] = useState({ time: 0, playing: false });
  const [begun, setBegun] = useState(false);
  const [over, setOver] = useState(false);
  /** Another recording of the same video was asked for: the viewer stays where they are. */
  const [keeping, setKeeping] = useState(false);
  const readied = useRef(false);

  const spokenOpening = useAudioLength(opening?.audioSrc);
  const spokenEnding = useAudioLength(ending?.audioSrc);
  const lengthOf = (s: PlayerScene | null | undefined, spoken: number | null) => (s ? (spoken !== null ? spoken + TAIL : s.duration) : 0);
  const openingLength = lengthOf(opening, spokenOpening);
  const endingLength = lengthOf(ending, spokenEnding);

  const [shown, setShown] = useState(src);
  if (shown !== src) {
    setShown(src);
    setKeeping(false);
    if (!keeping) {
      setPart(first);
      setScene({ time: 0, playing: false });
      setBegun(false);
      setOver(false);
    }
  }
  // A scene that arrived late (or was taken away) before anything played: begin at the right end.
  if (!begun && !p.started && part !== first) setPart(first);

  const current = part === 'opening' ? opening : part === 'ending' ? ending : null;
  const length = part === 'opening' ? openingLength : endingLength;
  const stopped = p.error !== null;
  const running = current != null && scene.playing && !stopped;

  // The scene's clock. Its own, not the narration's: a clip that stalls or is refused never holds the picture.
  useEffect(() => {
    if (!running) return undefined;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const by = ((now - last) / 1000) * rate;
      last = now;
      setScene((s) => ({ ...s, time: Math.min(s.time + by, length) }));
    }, TICK_MS);
    return () => clearInterval(timer);
  }, [running, rate, length]);

  const { play: playVideo, pause: pauseVideo, seek: seekVideo } = p;
  const done = running && length > 0 && scene.time >= length;
  useEffect(() => {
    if (!done) return;
    if (part === 'opening') {
      setPart('video');
      setScene({ time: 0, playing: false });
      // Always its start: a viewer who came back to the opening from the end left it standing there. ⚠ Only when it is
      // not there already: a seek to where it stands makes the browser drop what it had fetched and ask again.
      if ((video.current?.currentTime ?? 0) > 0) seekVideo(0);
      playVideo();
    } else {
      setScene((s) => ({ ...s, playing: false }));
      setOver(true);
    }
  }, [done, part, playVideo, seekVideo, video]);

  // The video reached its end: the ending takes over. An iPhone's own full screen shows only the video, so it closes.
  const videoEnded = part === 'video' && p.ended && ending != null;
  useEffect(() => {
    if (!videoEnded) return;
    const el = video.current as (HTMLVideoElement & { webkitDisplayingFullscreen?: boolean; webkitExitFullscreen?: () => void }) | null;
    if (el?.webkitDisplayingFullscreen) el.webkitExitFullscreen?.();
    setPart('ending');
    setScene({ time: 0, playing: true });
  }, [videoEnded, video]);

  // The narration follows the scene: its file, its place, its speed, the viewer's volume.
  const clip = current?.audioSrc ?? null;
  const at = useRef(0);
  useEffect(() => {
    at.current = scene.time;
  }, [scene.time]);
  const [jump, setJump] = useState(0);
  useEffect(() => {
    const el = audio.current;
    if (!el) return;
    if (!clip) {
      el.pause();
      return;
    }
    if (el.getAttribute('src') !== clip) el.src = clip;
    el.defaultPlaybackRate = rate;
    el.playbackRate = rate;
    if (!running) {
      el.pause();
      return;
    }
    if (Math.abs(el.currentTime - at.current) > 0.3) el.currentTime = at.current;
    if (!Number.isFinite(el.duration) || at.current < el.duration) void Promise.resolve(el.play()).catch(() => undefined);
  }, [audio, clip, running, rate, jump]);
  useEffect(() => {
    const el = audio.current;
    if (!el) return;
    el.volume = p.volume;
    el.muted = p.muted;
  }, [audio, p.volume, p.muted]);

  const play = useCallback(() => {
    if (!opening && !ending) {
      playVideo();
      return;
    }
    if (!readied.current) {
      readied.current = true;
      if (opening && video.current) {
        // The viewer has asked for it, so it arrives while the opening plays instead of after (test box: a still
        // picture for up to two seconds between the two).
        video.current.preload = 'auto';
        video.current.load();
      }
      audio.current?.load();
    }
    setBegun(true);
    if (over || (part === 'video' && p.ended)) {
      setOver(false);
      setPart(first);
      setScene({ time: 0, playing: first === 'opening' });
      setJump((n) => n + 1);
      seekVideo(0);
      if (first === 'video') playVideo();
      return;
    }
    if (part === 'video') playVideo();
    else setScene((s) => ({ ...s, playing: true }));
  }, [opening, ending, over, part, p.ended, first, playVideo, seekVideo, video, audio]);

  const pause = useCallback(() => {
    if (part === 'video') pauseVideo();
    else setScene((s) => ({ ...s, playing: false }));
  }, [part, pauseVideo]);

  const playing = part === 'video' ? p.playing : running;
  const videoLength = p.duration;
  const time = part === 'opening' ? scene.time : openingLength + (part === 'video' ? p.time : videoLength + scene.time);
  // Until the video says how long it is, the whole is unknown too, whatever the scenes add.
  const duration = videoLength > 0 ? openingLength + videoLength + endingLength : 0;

  const seek = useCallback((to: number) => {
    if (!opening && !ending) {
      seekVideo(to);
      return;
    }
    const t = clamp(to, 0, duration || Number.MAX_SAFE_INTEGER);
    setOver(false);
    setBegun(true);
    if (opening && t < openingLength) {
      pauseVideo();
      setPart('opening');
      setScene({ time: t, playing });
      setJump((n) => n + 1);
    } else if (ending && videoLength > 0 && t >= openingLength + videoLength) {
      pauseVideo();
      setPart('ending');
      setScene({ time: t - openingLength - videoLength, playing });
      setJump((n) => n + 1);
    } else {
      setPart('video');
      setScene({ time: 0, playing: false });
      seekVideo(t - openingLength);
      if (playing) playVideo();
    }
  }, [opening, ending, openingLength, videoLength, duration, playing, seekVideo, playVideo, pauseVideo]);

  const { skip: skipVideo, retry: retryVideo, keepPlace: keepVideoPlace, toggle: toggleVideo } = p;
  const skip = useCallback((by: number) => (opening || ending ? seek(time + by) : skipVideo(by)), [opening, ending, seek, time, skipVideo]);
  const toggle = useCallback(() => {
    if (!opening && !ending) toggleVideo();
    else if (playing) pause();
    else play();
  }, [opening, ending, toggleVideo, playing, pause, play]);
  const retry = useCallback(() => {
    // The press asked for the video, and a scene has nothing to retry.
    setPart('video');
    setScene({ time: 0, playing: false });
    retryVideo();
  }, [retryVideo]);
  const keepPlace = useCallback(() => {
    setKeeping(true);
    keepVideoPlace();
  }, [keepVideoPlace]);

  return {
    ...p,
    part,
    sceneTime: part === 'video' ? 0 : scene.time,
    playing,
    started: p.started || begun,
    ended: ending ? over : p.ended,
    waiting: part === 'video' && p.waiting,
    time,
    duration,
    buffered: openingLength + p.buffered,
    play,
    pause,
    toggle,
    seek,
    skip,
    retry,
    keepPlace,
  };
}
