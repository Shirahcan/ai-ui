import { useEffect, useId, useRef, useState } from 'react';
import { aiVar } from '../theme';
import { PauseBarsIcon, PlayTriangleIcon } from '../icons';

export type VoiceNoteTranscriptStatus = 'transcribing' | 'ready' | 'failed';

export interface VoiceNotePlayerLabels {
  play: string;
  pause: string;
  loading: string;
  loadFailed: string;
  showWords: string;
  hideWords: string;
  transcribing: string;
  failed: string;
  empty: string;
}

export const DEFAULT_VOICE_NOTE_PLAYER_LABELS: VoiceNotePlayerLabels = {
  play: 'Play voice note',
  pause: 'Pause voice note',
  loading: 'Loading the recording',
  loadFailed: 'The recording could not be loaded. Try again.',
  showWords: 'Show what was said',
  hideWords: 'Hide what was said',
  transcribing: 'Writing down what was said...',
  failed: 'What was said could not be written down. The recording still plays.',
  empty: 'No words were heard in this recording.',
};

const clock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));

  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export interface VoiceNotePlayerProps {
  /** Fetch the recording (an authenticated download); called once, on the first play. */
  load: () => Promise<Blob>;
  /** Known length, before the audio is loaded (from the transcript), or null. */
  durationMs?: number | null;
  /** null = this recording is not being written down (only the player shows). */
  transcriptStatus: VoiceNoteTranscriptStatus | null;
  transcript?: string | null;
  labels?: Partial<VoiceNotePlayerLabels>;
  onError?: (error: unknown) => void;
  className?: string;
}

/**
 * A voice note in a conversation (1.164, Portify plan self-hosted-stt 04b). Play / pause, a seekable track and the
 * time; under it the words, FOLDED by default and opened on request (owner 2026-12-19: "folded by default and
 * displayed on request").
 */
export function VoiceNotePlayer({ load, durationMs = null, transcriptStatus, transcript = null, labels: given, onError, className }: VoiceNotePlayerProps) {
  const labels = { ...DEFAULT_VOICE_NOTE_PLAYER_LABELS, ...given };
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [positionMs, setPositionMs] = useState(0);
  const [lengthMs, setLengthMs] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const wordsId = useId();

  useEffect(
    () => () => {
      audioRef.current?.pause();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  const total = lengthMs ?? durationMs ?? null;

  const ensureAudio = async (): Promise<HTMLAudioElement | null> => {
    if (audioRef.current) return audioRef.current;
    setLoading(true);
    setLoadFailed(false);
    try {
      const blob = await load();
      const url = URL.createObjectURL(blob);
      urlRef.current = url;
      const audio = new Audio(url);
      audio.preload = 'auto';
      audio.ontimeupdate = () => setPositionMs(audio.currentTime * 1000);
      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration)) setLengthMs(audio.duration * 1000);
      };
      audio.onended = () => {
        setPlaying(false);
        setPositionMs(0);
      };
      audio.onpause = () => setPlaying(false);
      audio.onplay = () => setPlaying(true);
      audioRef.current = audio;

      return audio;
    } catch (error) {
      setLoadFailed(true);
      onError?.(error);

      return null;
    } finally {
      setLoading(false);
    }
  };

  const toggle = async () => {
    if (playing) {
      audioRef.current?.pause();

      return;
    }
    const audio = await ensureAudio();
    if (!audio) return;
    try {
      await audio.play();
    } catch (error) {
      setLoadFailed(true);
      onError?.(error);
    }
  };

  const seek = (fraction: number) => {
    const audio = audioRef.current;
    if (!audio || total === null) return;
    audio.currentTime = (total / 1000) * Math.min(1, Math.max(0, fraction));
    setPositionMs(audio.currentTime * 1000);
  };

  const progress = total ? Math.min(1, positionMs / total) : 0;
  const words = (transcript ?? '').trim();

  return (
    <div className={className ?? 'w-full max-w-sm'} style={{ color: aiVar('--ai-fg') }}>
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => void toggle()}
          disabled={loading}
          aria-label={playing ? labels.pause : loading ? labels.loading : labels.play}
          title={playing ? labels.pause : labels.play}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-[var(--ai-accent)] disabled:opacity-60"
          style={{ backgroundColor: aiVar('--ai-accent'), color: aiVar('--ai-accent-fg') }}
        >
          {loading ? (
            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />
          ) : playing ? (
            <PauseBarsIcon />
          ) : (
            <PlayTriangleIcon />
          )}
        </button>
        <div
          role="slider"
          tabIndex={lengthMs !== null ? 0 : -1}
          aria-label="Position in the voice note"
          aria-valuemin={0}
          aria-valuemax={Math.round((total ?? 0) / 1000)}
          aria-valuenow={Math.round(positionMs / 1000)}
          onClick={(e) => {
            const box = e.currentTarget.getBoundingClientRect();
            seek((e.clientX - box.left) / box.width);
          }}
          onKeyDown={(e) => {
            if (!total) return;
            if (e.key === 'ArrowRight') seek((positionMs + 5000) / total);
            if (e.key === 'ArrowLeft') seek((positionMs - 5000) / total);
          }}
          className="relative h-1.5 flex-1 cursor-pointer rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[var(--ai-accent)]"
          style={{ backgroundColor: aiVar('--ai-border') }}
        >
          <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${progress * 100}%`, backgroundColor: aiVar('--ai-accent') }} />
        </div>
        <span className="shrink-0 text-xs tabular-nums" style={{ color: aiVar('--ai-muted') }}>
          {playing || positionMs > 0 ? clock(positionMs) : total !== null ? clock(total) : '0:00'}
        </span>
      </div>

      {loadFailed ? (
        <p role="alert" className="mt-1.5 text-xs" style={{ color: aiVar('--ai-danger') }}>
          {labels.loadFailed}
        </p>
      ) : null}

      {transcriptStatus === 'transcribing' ? (
        <p aria-live="polite" className="mt-1.5 text-xs" style={{ color: aiVar('--ai-muted') }}>
          {labels.transcribing}
        </p>
      ) : null}
      {transcriptStatus === 'failed' ? (
        <p className="mt-1.5 text-xs" style={{ color: aiVar('--ai-muted') }}>
          {labels.failed}
        </p>
      ) : null}
      {transcriptStatus === 'ready' ? (
        <div className="mt-1.5">
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-controls={wordsId}
            className="whitespace-nowrap rounded-full px-0 py-0.5 text-xs font-semibold outline-none hover:underline focus-visible:ring-2 focus-visible:ring-[var(--ai-accent)]"
            style={{ color: aiVar('--ai-accent') }}
          >
            {open ? labels.hideWords : labels.showWords}
          </button>
          {open ? (
            <p id={wordsId} className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">
              {words !== '' ? words : <span style={{ color: aiVar('--ai-muted') }}>{labels.empty}</span>}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
