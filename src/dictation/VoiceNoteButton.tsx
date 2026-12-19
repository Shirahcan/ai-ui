import { aiVar } from '../theme';
import { StopSquareIcon, VoiceNoteIcon } from '../icons';
import type { VoiceNote } from './useVoiceNote';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * The voice-note button that takes the microphone's place when live dictation is used up (1.159). Shows the
 * running time while recording; busy while the note is sent and written down.
 */
export function VoiceNoteButton({ note, disabled = false }: { note: VoiceNote; disabled?: boolean }) {
  if (!note.supported) return null;

  const recording = note.state === 'recording';
  const busy = note.state === 'uploading' || note.state === 'writing';
  const label = recording ? note.labels.stop : note.labels.start;

  return (
    <button
      type="button"
      onClick={note.toggle}
      disabled={disabled || busy}
      aria-pressed={recording}
      aria-label={label}
      title={label}
      className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-semibold outline-none transition-colors hover:bg-[var(--ai-accent-soft)] focus-visible:ring-2 focus-visible:ring-[var(--ai-accent)] disabled:opacity-40"
      style={{
        color: recording ? aiVar('--ai-accent-fg') : aiVar('--ai-muted'),
        backgroundColor: recording ? aiVar('--ai-accent') : undefined,
      }}
    >
      {recording ? <StopSquareIcon /> : <VoiceNoteIcon />}
      {recording ? <span className="tabular-nums">{clock(note.seconds)}</span> : null}
    </button>
  );
}

/** The line under the box for a voice note: why live is resting, the recording's limit, or where the words are. */
export function VoiceNoteStatus({ note, className }: { note: VoiceNote; className?: string }) {
  const text =
    note.message ??
    (note.state === 'recording'
      ? `${note.labels.recording}. Up to ${Math.round(note.maxSeconds / 60)} minutes.`
      : note.labels.liveUsedUp);

  return (
    <div aria-live="polite" className={className ?? 'px-3 text-xs'} style={{ color: note.state === 'error' ? aiVar('--ai-danger') : aiVar('--ai-muted') }}>
      <span>{text}</span>
    </div>
  );
}
