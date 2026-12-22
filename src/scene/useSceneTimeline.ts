import { useEffect, type RefObject } from 'react';

/** Further out than this and the picture is put right; closer, the browser's own clock is smoother than ours. */
const DRIFT_MS = 300;

/**
 * Plays a scene's CSS animations to somebody else's clock: paused when it pauses, faster when it is faster, and moved to
 * any moment when the viewer seeks. The scene is written as ordinary CSS (`animation`, with delays) and needs no code.
 *
 * `time` is in seconds from the scene's start; leave it out where nothing seeks (a demo playing live).
 */
export function useSceneTimeline(root: RefObject<HTMLElement | null>, { time, playing, rate = 1 }: { time?: number; playing: boolean; rate?: number }): void {
  useEffect(() => {
    const el = root.current;
    // jsdom and old browsers: the scene simply plays by itself.
    if (!el || typeof el.getAnimations !== 'function') return;
    for (const a of el.getAnimations({ subtree: true })) {
      if (a.playbackRate !== rate) a.updatePlaybackRate(rate);
      if (time !== undefined) {
        const at = time * 1000;
        if (Math.abs(Number(a.currentTime ?? 0) - at) > DRIFT_MS) a.currentTime = at;
      }
      const over = a.playState === 'finished';
      if (playing && a.playState === 'paused') a.play();
      else if (!playing && !over) a.pause();
    }
  }, [root, time, playing, rate]);
}
