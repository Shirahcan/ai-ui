import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  DEFAULT_VOICE_NOTE_LABELS,
  VOICE_NOTE_GIVE_UP_MS,
  VOICE_NOTE_POLL_MS,
  type VoiceNoteConfig,
  type VoiceNoteLabels,
} from './voiceNote';

export type VoiceNoteState = 'idle' | 'recording' | 'uploading' | 'writing' | 'error';

export interface VoiceNote {
  state: VoiceNoteState;
  /** Seconds recorded so far. */
  seconds: number;
  maxSeconds: number;
  /** One line for the person, or null. */
  message: string | null;
  supported: boolean;
  /** Call from the click: iOS only starts audio inside the gesture. */
  toggle: () => void;
  labels: VoiceNoteLabels;
}

const supportedNow = () =>
  typeof window !== 'undefined' && typeof window.MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

/** Opus in WebM where the browser has it (Chrome, Firefox, Edge), MP4/AAC on Safari: both are small. */
const pickMime = (): string | undefined =>
  ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => window.MediaRecorder.isTypeSupported?.(m));

/**
 * A voice note recorded into a text box when live dictation is used up (1.159, self-hosted-stt 03b). Record,
 * stop, and the words arrive a little later through `onText`, into the box and UNSENT: the person reads them
 * first, exactly as with dictation.
 */
export function useVoiceNote(
  config: VoiceNoteConfig | undefined,
  onText: (text: string) => void,
  options: { language?: string; onError?: (error: unknown) => void; labels?: Partial<VoiceNoteLabels> } = {},
): VoiceNote {
  const labels = { ...DEFAULT_VOICE_NOTE_LABELS, ...options.labels };
  const maxSeconds = config?.maxSeconds ?? 300;
  const [state, setState] = useState<VoiceNoteState>('idle');
  const [seconds, setSeconds] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [supported] = useState(supportedNow);

  const latest = useRef({ config, onText, options });
  useLayoutEffect(() => {
    latest.current = { config, onText, options };
  });

  const recorderRef = useRef<MediaRecorder | null>(null);
  const timersRef = useRef<number[]>([]);
  const aliveRef = useRef(true);
  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearInterval(id));
    timersRef.current = [];
  };

  useEffect(() => {
    aliveRef.current = true;

    return () => {
      aliveRef.current = false;
      clearTimers();
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      recorder?.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const fail = useCallback(
    (line: string, error?: unknown) => {
      if (!aliveRef.current) return;
      setState('error');
      setMessage(line);
      if (error !== undefined) latest.current.options.onError?.(error);
    },
    [],
  );

  const waitForWords = useCallback(
    (id: string) => {
      const began = Date.now();
      const tick = window.setInterval(() => {
        const poll = latest.current.config?.poll;
        if (!poll || !aliveRef.current) return;
        if (Date.now() - began > VOICE_NOTE_GIVE_UP_MS) {
          clearTimers();
          fail(labels.failed);
          return;
        }
        poll(id)
          .then((draft) => {
            if (!aliveRef.current || draft.status === 'transcribing') return;
            clearTimers();
            if (draft.status === 'ready' && (draft.text ?? '').trim() !== '') {
              latest.current.onText((draft.text ?? '').trim());
              setState('idle');
              setMessage(null);
            } else if (draft.status === 'ready') {
              // 1.165.1: written down fine, but nothing was said. That is not a failure, and saying it was sends
              // the person to retry something that worked (seen on the test box 2026-12-20).
              fail(labels.silent);
            } else {
              fail(labels.failed);
            }
          })
          .catch(() => {
            // A dropped poll is retried on the next tick; the give-up time still bounds it.
          });
      }, VOICE_NOTE_POLL_MS);
      timersRef.current.push(tick);
    },
    [fail, labels.failed, labels.silent],
  );

  const send = useCallback(
    (blob: Blob) => {
      const upload = latest.current.config?.upload;
      if (!upload) return;
      setState('uploading');
      setMessage(labels.uploading);
      upload(blob, { language: latest.current.options.language })
        .then((id) => {
          if (!aliveRef.current) return;
          setState('writing');
          setMessage(labels.writing);
          waitForWords(id);
        })
        .catch((error) => fail(labels.failed, error));
    },
    [fail, labels.failed, labels.uploading, labels.writing, waitForWords],
  );

  const start = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const mime = pickMime();
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        clearTimers();
        stream.getTracks().forEach((t) => t.stop());
        recorderRef.current = null;
        if (!aliveRef.current) return;
        const blob = new Blob(chunks, { type: recorder.mimeType || mime || 'audio/webm' });
        if (blob.size === 0) {
          setState('idle');
          setMessage(null);
          return;
        }
        send(blob);
      };
      recorderRef.current = recorder;
      recorder.start(1000);
      setSeconds(0);
      setState('recording');
      setMessage(null);
      const limit = latest.current.config?.maxSeconds ?? 300;
      const clock = window.setInterval(() => {
        setSeconds((s) => {
          if (s + 1 >= limit && recorder.state === 'recording') recorder.stop();
          return s + 1;
        });
      }, 1000);
      timersRef.current.push(clock);
    } catch (error) {
      const name = (error as { name?: string })?.name;
      fail(
        name === 'NotAllowedError' || name === 'SecurityError'
          ? 'The microphone is blocked. Allow it in your browser’s site settings, then try again.'
          : 'No microphone was found. Connect one and try again.',
        name === 'NotAllowedError' || name === 'NotFoundError' ? undefined : error,
      );
    }
  }, [fail, send]);

  const toggle = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state === 'recording') {
      recorder.stop();
      return;
    }
    if (state === 'uploading' || state === 'writing') return;
    void start();
  }, [start, state]);

  return { state, seconds, maxSeconds, message, supported, toggle, labels };
}
