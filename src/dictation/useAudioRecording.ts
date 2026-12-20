import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

export type AudioRecordingState = 'idle' | 'recording' | 'error';

export interface AudioRecording {
  state: AudioRecordingState;
  /** Seconds recorded so far. */
  seconds: number;
  maxSeconds: number;
  supported: boolean;
  /** Why the microphone could not start, for the person, or null. */
  message: string | null;
  /** Call from the click: iOS only starts audio inside the gesture. */
  start: () => void;
  /** Stop and hand the recording to `onRecorded`. */
  stop: () => void;
  /** Stop and throw the recording away. */
  cancel: () => void;
}

const supportedNow = () =>
  typeof window !== 'undefined' && typeof window.MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

/** Opus in WebM where the browser has it (Chrome, Firefox, Edge), MP4/AAC on Safari: both are small. */
export const pickRecordingMime = (): string | undefined =>
  ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((m) => window.MediaRecorder.isTypeSupported?.(m));

/** The file extension a recording's type is uploaded with, so the server knows its format. */
export const recordingExtension = (mime: string): string => (mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm');

/**
 * Record the microphone into ONE audio blob (1.164, Portify plan self-hosted-stt 04b): the voice note a person
 * SENDS as a message, as opposed to {@link useVoiceNote}, which turns a note into words in the text box. Stops by
 * itself at `maxSeconds`. Nothing leaves the browser here: the product decides what to do with the blob.
 */
export function useAudioRecording(
  onRecorded: (audio: Blob, seconds: number) => void,
  options: { maxSeconds?: number; onError?: (error: unknown) => void } = {},
): AudioRecording {
  const maxSeconds = options.maxSeconds ?? 300;
  const [state, setState] = useState<AudioRecordingState>('idle');
  const [seconds, setSeconds] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [supported] = useState(supportedNow);

  const latest = useRef({ onRecorded, options, maxSeconds });
  useLayoutEffect(() => {
    latest.current = { onRecorded, options, maxSeconds };
  });

  const recorderRef = useRef<MediaRecorder | null>(null);
  const keepRef = useRef(true);
  const secondsRef = useRef(0);
  const clockRef = useRef<number | null>(null);
  const aliveRef = useRef(true);

  const stopClock = () => {
    if (clockRef.current !== null) window.clearInterval(clockRef.current);
    clockRef.current = null;
  };

  useEffect(() => {
    aliveRef.current = true;

    return () => {
      aliveRef.current = false;
      stopClock();
      const recorder = recorderRef.current;
      keepRef.current = false;
      if (recorder && recorder.state !== 'inactive') recorder.stop();
      recorder?.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const start = useCallback(async () => {
    if (recorderRef.current) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const mime = pickRecordingMime();
      const recorder = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined);
      const chunks: Blob[] = [];
      keepRef.current = true;
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = () => {
        stopClock();
        stream.getTracks().forEach((t) => t.stop());
        recorderRef.current = null;
        if (!aliveRef.current) return;
        setState('idle');
        const blob = new Blob(chunks, { type: recorder.mimeType || mime || 'audio/webm' });
        if (keepRef.current && blob.size > 0) latest.current.onRecorded(blob, secondsRef.current);
      };
      recorderRef.current = recorder;
      recorder.start(1000);
      secondsRef.current = 0;
      setSeconds(0);
      setState('recording');
      setMessage(null);
      clockRef.current = window.setInterval(() => {
        secondsRef.current += 1;
        setSeconds(secondsRef.current);
        if (secondsRef.current >= latest.current.maxSeconds && recorder.state === 'recording') recorder.stop();
      }, 1000);
    } catch (error) {
      const name = (error as { name?: string })?.name;
      setState('error');
      setMessage(
        name === 'NotAllowedError' || name === 'SecurityError'
          ? 'The microphone is blocked. Allow it in your browser’s site settings, then try again.'
          : 'No microphone was found. Connect one and try again.',
      );
      if (name !== 'NotAllowedError' && name !== 'NotFoundError' && name !== 'SecurityError') latest.current.options.onError?.(error);
    }
  }, []);

  const stop = useCallback(() => {
    const recorder = recorderRef.current;
    if (recorder && recorder.state === 'recording') recorder.stop();
  }, []);

  const cancel = useCallback(() => {
    keepRef.current = false;
    const recorder = recorderRef.current;
    if (recorder && recorder.state === 'recording') recorder.stop();
    else {
      setState('idle');
      setMessage(null);
    }
  }, []);

  return { state, seconds, maxSeconds, supported, message, start: () => void start(), stop, cancel };
}
