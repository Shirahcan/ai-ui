/**
 * The fade between two pages of a recording that leaves loading out (Portify owner 2026-12-25). The recorder films live,
 * so nothing can be faded afterwards: the picture passes through here on its way into the file, and for a moment after
 * each held wait the page that was pressed is drawn over the page that is ready, less and less.
 *
 * Chrome and Edge only (the browsers the recorder already asks for). Anywhere else the recording has straight cuts.
 */
export const FADE_MS = 300;

const STEP_MS = 40;

type FrameReader = { readable: ReadableStream<VideoFrame> };
type FrameWriter = MediaStreamTrack & { writable: WritableStream<VideoFrame> };
interface FrameApis {
  MediaStreamTrackProcessor?: new (o: { track: MediaStreamTrack }) => FrameReader;
  MediaStreamTrackGenerator?: new (o: { kind: 'video' }) => FrameWriter;
}

export function canFade(): boolean {
  const g = globalThis as FrameApis;
  return !!g.MediaStreamTrackProcessor && !!g.MediaStreamTrackGenerator && typeof VideoFrame !== 'undefined' && typeof OffscreenCanvas !== 'undefined';
}

export interface FadingTrack {
  /** The picture to record in place of the shared one. */
  track: MediaStreamTrack;
  /** The recording is being held: remember the page as it is now. */
  held(): void;
  /** The recording goes on: fade from the remembered page into the one shown now. */
  released(): void;
  stop(): void;
}

/**
 * A steady tick that a window behind the demo still gets: browsers slow a hidden window's own timers to one a second,
 * which would leave the old page standing for that long. A worker's timer is not slowed.
 */
function ticker(): { every(fn: () => void): void; stop(): void } {
  let run: () => void = () => undefined;
  try {
    const url = URL.createObjectURL(new Blob([`let t;onmessage=(e)=>{clearInterval(t);if(e.data)t=setInterval(()=>postMessage(0),${STEP_MS})}`], { type: 'text/javascript' }));
    const worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage = () => run();
    return {
      every(fn) {
        run = fn;
        worker.postMessage(true);
      },
      stop() {
        run = () => undefined;
        worker.postMessage(false);
      },
    };
  } catch {
    let timer: ReturnType<typeof setInterval> | undefined;
    return {
      every(fn) {
        clearInterval(timer);
        timer = setInterval(fn, STEP_MS);
      },
      stop: () => clearInterval(timer),
    };
  }
}

/**
 * The shared picture with fades of `ms` in it, or null where this browser cannot. With 0 the ready page is drawn at
 * once: a page that stands still sends no new picture, so without this the page before would stay in the video.
 */
export function fadingTrack(shared: MediaStreamTrack, ms = FADE_MS): FadingTrack | null {
  if (!canFade()) return null;
  const g = globalThis as FrameApis;
  const reader = new g.MediaStreamTrackProcessor!({ track: shared }).readable.getReader();
  const out = new g.MediaStreamTrackGenerator!({ kind: 'video' });
  const writer = out.writable.getWriter();
  const canvas = new OffscreenCanvas(2, 2);
  const pen = canvas.getContext('2d');
  const tick = ticker();
  let now: VideoFrame | null = null;
  let seenAt = 0;
  let before: VideoFrame | null = null;
  let fading = false;
  let ended = false;

  const write = (frame: VideoFrame) => void writer.write(frame).catch(() => frame.close());
  const drop = () => {
    before?.close();
    before = null;
    fading = false;
    tick.stop();
  };

  const stop = () => {
    if (ended) return;
    ended = true;
    drop();
    now?.close();
    now = null;
    void reader.cancel().catch(() => undefined);
    void writer.close().catch(() => undefined);
  };

  void (async () => {
    for (;;) {
      const { value: frame, done } = await reader.read();
      if (done || !frame) break;
      if (ended) {
        frame.close();
        break;
      }
      now?.close();
      now = frame.clone();
      seenAt = performance.now();
      // While a fade is drawn, the page as it is now goes in through the drawing.
      if (fading) frame.close();
      else write(frame);
    }
    stop();
  })().catch(stop);

  return {
    track: out,
    held() {
      if (ended) return;
      drop();
      before = now?.clone() ?? null;
    },
    released() {
      if (ended || !before || !now || !pen) {
        drop();
        return;
      }
      const from = performance.now();
      fading = true;
      const draw = () => {
        if (!fading || !before || !now) return;
        const gone = ms > 0 ? Math.min(1, (performance.now() - from) / ms) : 1;
        const [w, h] = [now.displayWidth, now.displayHeight];
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        pen.globalAlpha = 1;
        pen.drawImage(now, 0, 0, w, h);
        pen.globalAlpha = 1 - gone;
        if (gone < 1) pen.drawImage(before, 0, 0, w, h);
        // Its place in time follows on from the shared picture's own frames.
        write(new VideoFrame(canvas, { timestamp: Math.round(now.timestamp + (performance.now() - seenAt) * 1000) }));
        if (gone === 1) drop();
      };
      draw();
      if (fading) tick.every(draw);
    },
    stop,
  };
}
