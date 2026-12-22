import { useEffect, useState, type RefObject } from 'react';

function plain(cue: TextTrackCue): string {
  const c = cue as VTTCue;
  try {
    const html = c.getCueAsHTML?.();
    if (html?.textContent) return html.textContent;
  } catch {
    // An engine that cannot build the fragment still has the text.
  }
  return String(c.text ?? '').replace(/<[^>]*>/g, '');
}

/**
 * The words on screen now, read from a <track> the browser parses but does not draw.
 *
 * ⚠ WHY WE DRAW THEM OURSELVES. The browser puts its captions at the very bottom of the picture, under our controls, at a
 * size nobody can change. `mode = 'hidden'` keeps it reading the cues and firing `cuechange` and leaves the drawing to
 * us. The one place it must draw them is an iPhone's full screen, which is Apple's own player and shows nothing of ours:
 * the track is `showing` there, when the viewer has captions on.
 *
 * `src` is the file on show: each has a <track> of its own, so a change of file reads the new one.
 */
export function useCaptionLines(video: RefObject<HTMLVideoElement | null>, track: RefObject<HTMLTrackElement | null>, on: boolean, src: string): string[] {
  const [lines, setLines] = useState<string[]>([]);

  useEffect(() => {
    const el = video.current;
    const text = track.current?.track;
    if (!el || !text) return undefined;
    let native = false;
    const mode = () => {
      const wanted: TextTrackMode = native && on ? 'showing' : 'hidden';
      if (text.mode !== wanted) text.mode = wanted;
    };
    // Chrome keeps a cue that ended exactly where the next begins in `activeCues` after a seek, with no later event to
    // drop it, so two captions stood on screen together: the clock decides, and is read again as the video moves.
    const cues = () => {
      const now = el.currentTime;
      const next = Array.from(text.activeCues ?? [])
        .filter((c) => c.startTime <= now + 0.25 && c.endTime > now)
        .flatMap((c) => plain(c).split('\n'))
        .filter((l) => l.trim() !== '');
      setLines((was) => (was.length === next.length && was.every((l, i) => l === next[i]) ? was : next));
    };
    const enter = () => {
      native = true;
      mode();
    };
    const leave = () => {
      native = false;
      mode();
    };
    mode();
    // The last file's words do not stand over the next one while it loads.
    cues();
    text.addEventListener('cuechange', cues);
    el.addEventListener('timeupdate', cues);
    // A browser set to "always show captions" turns the track on by itself as the video loads: take it back.
    el.addEventListener('loadedmetadata', mode);
    el.addEventListener('webkitbeginfullscreen', enter);
    el.addEventListener('webkitendfullscreen', leave);
    return () => {
      text.removeEventListener('cuechange', cues);
      el.removeEventListener('timeupdate', cues);
      el.removeEventListener('loadedmetadata', mode);
      el.removeEventListener('webkitbeginfullscreen', enter);
      el.removeEventListener('webkitendfullscreen', leave);
    };
  }, [video, track, on, src]);

  return on ? lines : [];
}
