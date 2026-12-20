/**
 * Live dictation's availability and the voice note offered when it is used up (1.159, Portify plan
 * self-hosted-stt 03b). The product supplies both calls; the package never calls a service directly.
 *
 * ⚠ THE FALLBACK IS A VOICE NOTE, NEVER THE BROWSER'S CLOUD SPEECH. A browser's `SpeechRecognition` in its
 * default mode streams the person's voice to the browser vendor's servers, outside the platform's oversight and
 * consent. The note goes to the product, which transcribes it on its own server first.
 */

/** What the product's `GET ai/dictation/availability` says, in camel case. */
export interface LiveVoiceAvailability {
  liveAvailable: boolean;
  voiceNoteAvailable: boolean;
  /** When live dictation is expected back (ISO 8601), or null. */
  retryAt: string | null;
  /** daily_limit, personal_minutes, no_live_credential, paused, unreachable, or null. */
  reason: string | null;
  voiceNoteMaxSeconds?: number;
}

export type VoiceNoteDraftStatus = 'transcribing' | 'ready' | 'failed';

export interface VoiceNoteConfig {
  /** Keep the recording and start writing it down; resolves to its id (the product's POST ai/dictation/voice-note). */
  upload: (audio: Blob, context: { language?: string }) => Promise<string>;
  /** Where the words are (the product's GET ai/dictation/voice-note/{id}). */
  poll: (id: string) => Promise<{ status: VoiceNoteDraftStatus; text: string | null }>;
  /** The longest note, in seconds. Default 300. */
  maxSeconds?: number;
}

export interface VoiceNoteLabels {
  start: string;
  stop: string;
  recording: string;
  uploading: string;
  writing: string;
  failed: string;
  /** Written down, but no words were heard in it (1.165.1). */
  silent: string;
  liveUsedUp: string;
}

export const DEFAULT_VOICE_NOTE_LABELS: VoiceNoteLabels = {
  start: 'Record a voice note',
  stop: 'Stop and write it down',
  recording: 'Recording',
  uploading: 'Sending your voice note',
  writing: 'Writing down your voice note. The words appear here in a moment.',
  failed: 'Your voice note could not be written down. Type instead, or record it again.',
  silent: 'No words were heard in that voice note. Check the microphone and record it again, or type instead.',
  liveUsedUp: 'Live dictation is resting for now. Record a voice note instead: its words appear here.',
};

/** How long to wait for the words before giving up: a long note on a busy server can take minutes. */
export const VOICE_NOTE_POLL_MS = 2000;
export const VOICE_NOTE_GIVE_UP_MS = 15 * 60 * 1000;
