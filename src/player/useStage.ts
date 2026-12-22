import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';

/** How long the controls stay after the last sign of life while the video plays. */
const IDLE_MS = 2500;
/** Below this width the row has no room for every control: play and skip move to the middle of the picture. */
const COMPACT_PX = 480;

type AppleVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void };
type TurningScreen = ScreenOrientation & { lock?: (to: string) => Promise<void> };

const never = () => () => undefined;
const canFullscreen = () => document.fullscreenEnabled === true || 'webkitEnterFullscreen' in HTMLVideoElement.prototype;

/** The frame round the video: its width class, whether it fills the screen, and when its controls step aside. */
export function useStage(root: RefObject<HTMLDivElement | null>, video: RefObject<HTMLVideoElement | null>) {
  const [compact, setCompact] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [awake, setAwake] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const fullscreenOffered = useSyncExternalStore(never, canFullscreen, () => false);

  useEffect(() => {
    const el = root.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(([entry]) => {
      if (entry) setCompact(entry.contentRect.width < COMPACT_PX);
    });
    watch.observe(el);
    return () => watch.disconnect();
  }, [root]);

  useEffect(() => {
    const changed = () => setFullscreen(root.current !== null && document.fullscreenElement === root.current);
    document.addEventListener('fullscreenchange', changed);
    return () => document.removeEventListener('fullscreenchange', changed);
  }, [root]);

  // A phone held upright shows a wide video as a strip across the middle: full screen turns it on its side, as a phone's
  // own video app does. Read again when the picture changes shape (another resolution). Refused on a computer, harmlessly.
  useEffect(() => {
    const el = video.current;
    const screen: TurningScreen | undefined = window.screen?.orientation;
    if (!fullscreen || !el || !screen?.lock) return undefined;
    const release = () => {
      try { screen.unlock(); } catch { /* nothing was held */ }
    };
    const turn = () => {
      if (el.videoWidth > el.videoHeight) void screen.lock?.('landscape').catch(() => undefined);
      else release();
    };
    turn();
    el.addEventListener('loadedmetadata', turn);
    return () => {
      el.removeEventListener('loadedmetadata', turn);
      release();
    };
  }, [fullscreen, video]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const wake = useCallback(() => {
    clearTimeout(timer.current);
    setAwake(true);
    timer.current = setTimeout(() => setAwake(false), IDLE_MS);
  }, []);
  const rest = useCallback(() => {
    clearTimeout(timer.current);
    setAwake(false);
  }, []);

  const toggleFullscreen = useCallback(() => {
    const el = root.current;
    if (!el) return;
    if (document.fullscreenElement === el) {
      void document.exitFullscreen().catch(() => undefined);
    } else if (document.fullscreenEnabled) {
      // The whole player, not the bare video, so our controls and captions come along. Refused: it stays as it is.
      void el.requestFullscreen().catch(() => undefined);
    } else {
      // An iPhone lets only the video itself fill the screen, in Apple's player.
      (video.current as AppleVideo | null)?.webkitEnterFullscreen?.();
    }
  }, [root, video]);

  return { compact, fullscreen, fullscreenOffered, toggleFullscreen, awake, wake, rest };
}
