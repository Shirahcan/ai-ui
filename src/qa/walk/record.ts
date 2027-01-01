/**
 * Recording a demo as a video (Portify plan porter-walkthrough-demos 06d), in the admin's own browser.
 *
 * ⚠ THE RECORDER RUNS IN ITS OWN WINDOW, NOT IN THE DEMO TAB. A demo switches person through the product's
 * impersonation, which RELOADS the tab, and a MediaRecorder dies with its page. So a small recorder window asks to share
 * the demo tab (or the whole screen), records it, and lives through every reload of the tab it records. The demo tab
 * talks to it over a BroadcastChannel ({@link RECORDER_CHANNEL}): "say this" (the recorder plays the studio clip into the
 * recording and the speakers, then answers "said"), and "ended".
 *
 * - `studio`: shares a TAB (video only); the narration is mixed in through Web Audio, so it is in the file whatever the
 *   tab's own audio does.
 * - `browser`: shares the ENTIRE SCREEN with system audio, because a tab capture does not carry the browser's own speech.
 *   A stream with no audio track is refused with the reason (the admin did not tick "Share system audio").
 */
import { FADE_MS, fadingTrack } from './recordFade';

export type VoiceKind = 'studio' | 'browser';

export const RECORDER_CHANNEL = 'qa-demo-recorder';

export type RecorderMessage =
  | { type: 'say'; id: string; text: string }
  | { type: 'said'; id: string }
  | { type: 'ended'; runId: string; stopped: boolean }
  | { type: 'ready'; runId: string }
  /** The demo waits for the page from now on (a click or a `goto` sent it off), until `settled`. Sent whether or not
   *  anybody records: a recorder asked to leave loading out uses them, any other ignores them. `still`: nothing was
   *  pressed, the step only waits for something on the page, so there is no press to show first. `away`: the demo leaves
   *  the page it has been talking about, so a sentence still being spoken is held on it, never on the next one. */
  | { type: 'waiting'; runId: string; still?: boolean; away?: boolean }
  | { type: 'settled'; runId: string }
  /** The recorder started a run: the demo tab plays it by itself, narrated as chosen. */
  | { type: 'start'; runId: string; kind: VoiceKind; voice: string | null };

export interface Recording {
  /** Play a narration clip into the recording (studio) and out of the speakers; resolves when it ends. */
  playClip(url: string): Promise<void>;
  /** Stop and keep: the WebM file. */
  stop(): Promise<Blob>;
  /** Stop and throw the file away (Stop during a recording). */
  cancel(): void;
  /** Leave loading out: hold the recording while the demo waits for a page. A caption being read is never cut: the
   *  recording is held only while nothing is playing. */
  hold(waiting: boolean): void;
  durationMs(): number;
}

export class RecordingRefused extends Error {}

const MIME_CANDIDATES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];

function mimeType(): string {
  const MR = (globalThis as { MediaRecorder?: typeof MediaRecorder }).MediaRecorder;
  return MIME_CANDIDATES.find((m) => MR?.isTypeSupported?.(m)) ?? 'video/webm';
}

/** `fade`: each held wait fades from the page before into the page after, instead of cutting straight to it. */
export async function startRecording(kind: VoiceKind, { fade = false }: { fade?: boolean } = {}): Promise<Recording> {
  const media = navigator.mediaDevices as MediaDevices & { getDisplayMedia(o: unknown): Promise<MediaStream> };
  if (!media?.getDisplayMedia) throw new RecordingRefused('This browser cannot record a tab. Use Chrome or Edge on a computer.');

  const display = kind === 'studio'
    ? await media.getDisplayMedia({ video: { displaySurface: 'browser', frameRate: 30 }, audio: false, selfBrowserSurface: 'exclude', surfaceSwitching: 'exclude' })
    : await media.getDisplayMedia({ video: { displaySurface: 'monitor', frameRate: 30 }, audio: true, systemAudio: 'include' });

  if (kind === 'browser' && display.getAudioTracks().length === 0) {
    display.getTracks().forEach((t) => t.stop());
    throw new RecordingRefused('The recording has no sound, so the browser voice would not be in it. Start again, share your entire screen, and tick "Share system audio".');
  }

  let ctx: AudioContext | null = null;
  let dest: MediaStreamAudioDestinationNode | null = null;
  const [shared] = display.getVideoTracks();
  const fading = kind === 'studio' && shared ? fadingTrack(shared, fade ? FADE_MS : 0) : null;
  const tracks: MediaStreamTrack[] = fading ? [fading.track] : [...display.getVideoTracks()];
  if (kind === 'studio') {
    ctx = new AudioContext();
    dest = ctx.createMediaStreamDestination();
    // Silence from the first moment: with no sound at all, Chrome writes nothing, and a demo no clip was made for gave
    // an empty file (2026-12-25).
    const silence = ctx.createConstantSource();
    silence.offset.value = 0;
    silence.connect(dest);
    silence.start();
    tracks.push(...dest.stream.getAudioTracks());
  } else {
    tracks.push(...display.getAudioTracks());
  }

  const recorder = new MediaRecorder(new MediaStream(tracks), { mimeType: mimeType() });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };
  const started = Date.now();
  recorder.start(1000);

  // Held only while the demo waits for a page AND no caption plays: the voice goes into this same recording, so holding
  // it mid-sentence would cut the sentence.
  let waiting = false;
  let playing = 0;
  let heldSince: number | null = null;
  let heldMs = 0;
  const apply = () => {
    const hold = waiting && playing === 0;
    if (hold && heldSince === null && recorder.state === 'recording') {
      recorder.pause();
      fading?.held();
      heldSince = Date.now();
    } else if (!hold && heldSince !== null) {
      if (recorder.state === 'paused') recorder.resume();
      fading?.released();
      heldMs += Date.now() - heldSince;
      heldSince = null;
    }
  };

  const release = () => {
    fading?.stop();
    display.getTracks().forEach((t) => t.stop());
    void ctx?.close().catch(() => undefined);
  };

  return {
    hold(now: boolean) {
      waiting = now;
      apply();
    },
    playClip(url: string) {
      playing += 1;
      apply();
      return new Promise<void>((resolve, reject) => {
        const audio = new Audio();
        audio.crossOrigin = 'anonymous';
        audio.src = url;
        if (ctx && dest) {
          const source = ctx.createMediaElementSource(audio);
          source.connect(dest);
          source.connect(ctx.destination);
        }
        audio.onended = () => resolve();
        audio.onerror = () => reject(new Error('The narration clip could not be played.'));
        audio.play().catch(reject);
      }).finally(() => {
        playing -= 1;
        apply();
      });
    },
    stop() {
      return new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          release();
          resolve(new Blob(chunks, { type: 'video/webm' }));
        };
        recorder.stop();
      });
    },
    cancel() {
      recorder.onstop = () => release();
      try {
        recorder.stop();
      } catch {
        release();
      }
      chunks.length = 0;
    },
    durationMs: () => Date.now() - started - heldMs - (heldSince === null ? 0 : Date.now() - heldSince),
  };
}

/** The demo tab's side: hear the recorder start a run. Returns the unsubscribe. */
export function onRecorderStart(cb: (m: { runId: string; kind: VoiceKind; voice: string | null }) => void): () => void {
  if (typeof BroadcastChannel === 'undefined') return () => undefined;
  const channel = new BroadcastChannel(RECORDER_CHANNEL);
  channel.onmessage = (e: MessageEvent<RecorderMessage>) => {
    if (e.data?.type === 'start') cb({ runId: e.data.runId, kind: e.data.kind, voice: e.data.voice });
  };
  return () => channel.close();
}

/**
 * The demo tab's side: the run's last step has been taken (or it was stopped), said BEFORE the tab is handed back. A
 * recorder ends its picture at this moment (Portify 2026-12-21: videos ran on into "Stop impersonating" and the admin's
 * Demos page while the recorder guessed the end from polling). Sent for every walk; a recorder keeps only its own run.
 */
export function announceRecorderEnded(runId: string, stopped: boolean): void {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel(RECORDER_CHANNEL);
  channel.postMessage({ type: 'ended', runId, stopped } satisfies RecorderMessage);
  channel.close();
}

/** How long a video goes on after a press before the loading is left out, so the viewer sees the press land. */
export const AFTER_PRESS_MS = 400;

/**
 * The demo tab's side: a wait for the page began, or the page has settled (Portify owner 2026-12-25: "pause recording
 * immediately after clicking or goto until the page settles"). The recorder lives in another window, so a page that
 * unloads mid-wait is answered by the next page's own `settled`; one that no wait came before means nothing.
 */
export function announceWait(runId: string, state: 'waiting' | 'settled', still = false, away = false): void {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel(RECORDER_CHANNEL);
  // `away`: the demo leaves the page it has been talking about. A sentence still being spoken belongs to that page.
  channel.postMessage({ type: state, runId, ...(still ? { still } : {}), ...(away ? { away } : {}) } as RecorderMessage);
  channel.close();
}

/**
 * The demo tab's side: ask the recorder window to read a caption, and wait until it has. Resolves on its own after
 * `limitMs` so a closed recorder never hangs the demo.
 */
export function sayThroughRecorder(text: string, limitMs = 60000): Promise<void> {
  return new Promise((resolve) => {
    if (typeof BroadcastChannel === 'undefined') {
      resolve();
      return;
    }
    const channel = new BroadcastChannel(RECORDER_CHANNEL);
    const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const done = () => {
      clearTimeout(timer);
      channel.close();
      resolve();
    };
    const timer = setTimeout(done, limitMs);
    channel.onmessage = (e: MessageEvent<RecorderMessage>) => {
      if (e.data?.type === 'said' && e.data.id === id) done();
    };
    channel.postMessage({ type: 'say', id, text } satisfies RecorderMessage);
  });
}
