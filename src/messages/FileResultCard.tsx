import { useEffect, useRef, useState } from 'react';
import { FileIcon } from '../icons';
import { CARD, CARD_BODY, CARD_TITLE, PRIMARY, SECONDARY } from './blocks';
import { readString, type AssistantMeta } from './kinds';

/**
 * A file the assistant made (1.172.0; plan document-tools-2026-12-21, 05b): an anonymized copy, a translation, an
 * edited document or a letter. ai-service starts the job and the message arrives at once; this card follows the job
 * until the file is ready, then offers it.
 *
 * ⚠ THE PRODUCT OWNS THE REQUESTS. ai-service is loopback-only, so `poll` and `download` are the product's own proxy
 * calls; without both handlers the card shows the job's name and nothing that does nothing.
 * ⚠ The note is what the person must know before using the file ("Working translation, not certified", "1 change
 * not found"); the product writes it from the job's report, never this package.
 */

export type FileJobKind = 'anonymize' | 'translate' | 'edit' | 'generate';

export interface FileJob {
  job: FileJobKind;
  id: string;
  filename: string;
  /** The assistant's own line, first person ("I am translating acte.pdf."). */
  message?: string;
}

export interface FileJobState {
  status: 'queued' | 'working' | 'ready' | 'failed';
  /** What the person must know about the result. */
  note?: string;
  /** Why it failed, in words the person can act on. */
  error?: string;
  /** The result's name, when it differs (a Word file converted to PDF). */
  filename?: string;
}

export interface FileResultHandlers {
  poll: (job: FileJob) => Promise<FileJobState>;
  download: (job: FileJob) => void | Promise<void>;
}

/** How often a running job is asked about, and for how long before the card says it is taking a while. */
export const FILE_POLL_MS = 4000;

const WORKING: Record<FileJobKind, string> = {
  anonymize: 'Making an anonymized copy',
  translate: 'Translating',
  edit: 'Making the changes',
  generate: 'Laying out the letter',
};

/** The job a `file_result` message carries, or null when its meta is not one. */
export function readFileJob(meta: AssistantMeta): FileJob | null {
  const job = readString(meta.job);
  const id = readString(meta.id);
  const filename = readString(meta.filename);
  if (!job || !id || !filename || !(job in WORKING)) return null;

  return { job: job as FileJobKind, id, filename, ...(readString(meta.message) ? { message: readString(meta.message) as string } : {}) };
}

export function FileResultCard({ job, handlers }: { job: FileJob; handlers?: FileResultHandlers }) {
  const [state, setState] = useState<FileJobState>({ status: 'queued' });
  const [busy, setBusy] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  // The job object is rebuilt from meta on every render: polling keys on its id, never on the object.
  const handlersRef = useRef(handlers);
  const jobRef = useRef(job);
  useEffect(() => {
    handlersRef.current = handlers;
    jobRef.current = job;
  }, [handlers, job]);

  const settled = state.status === 'ready' || state.status === 'failed';
  const canPoll = Boolean(handlers);

  useEffect(() => {
    if (!canPoll || settled) return undefined;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = () => {
      const poll = handlersRef.current?.poll;
      if (!poll) return;
      poll(jobRef.current)
        .then((next) => {
          if (stopped) return;
          setState(next);
          if (next.status !== 'ready' && next.status !== 'failed') timer = setTimeout(ask, FILE_POLL_MS);
        })
        .catch((err: unknown) => {
          if (stopped) return;
          setState({ status: 'failed', error: err instanceof Error && err.message ? err.message : 'I could not check on this file.' });
        });
    };
    ask();

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [canPoll, settled, job.job, job.id]);

  const download = () => {
    if (!handlers) return;
    setBusy(true);
    setDownloadError(null);
    Promise.resolve(handlers.download(job))
      .catch((err: unknown) => setDownloadError(err instanceof Error && err.message ? err.message : 'The file could not be downloaded.'))
      .finally(() => setBusy(false));
  };

  const name = state.filename ?? job.filename;

  return (
    <div className={CARD} data-ai-file-result={state.status} aria-live="polite">
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5 shrink-0 text-[var(--ai-muted)]"><FileIcon /></span>
        <div className="min-w-0 flex-1">
          <p className={`${CARD_TITLE} break-words`}>{name}</p>
          {state.status === 'ready' ? null : state.status === 'failed' ? (
            <p className={CARD_BODY} role="alert">{state.error ?? 'This file could not be made.'}</p>
          ) : (
            <p className={CARD_BODY}>{WORKING[job.job]}…</p>
          )}
          {state.note ? <p className={CARD_BODY}>{state.note}</p> : null}
          {downloadError ? <p className={CARD_BODY} role="alert">{downloadError}</p> : null}
        </div>
      </div>
      {state.status === 'ready' && handlers ? (
        <div className="mt-2.5 flex gap-2">
          <button type="button" className={PRIMARY} onClick={download} disabled={busy}>
            {busy ? 'Downloading…' : 'Download'}
          </button>
        </div>
      ) : null}
      {state.status === 'failed' && handlers ? (
        <div className="mt-2.5 flex gap-2">
          <button type="button" className={SECONDARY} onClick={() => setState({ status: 'queued' })}>
            Check again
          </button>
        </div>
      ) : null}
    </div>
  );
}
