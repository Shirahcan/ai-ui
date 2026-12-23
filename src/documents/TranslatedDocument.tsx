import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { aiVar } from '../theme';
import { LanguageLine } from './LanguageLine';
import { Mistakes } from './Mistakes';
import { Note, Pill, Spinner } from './parts';
import type { TranslatedDocumentApi } from './types';
import { useFile, useTranslatedDocument } from './useTranslatedDocument';
import { ViewIn } from './ViewIn';

export interface TranslatedDocumentProps {
  /** ⚠ Memoise it: a new object each render asks the server again. */
  api: TranslatedDocumentApi;
  fileName: string;
  /** Said beside every translation, after "Working translation from French.": what it may not be used for. */
  notice?: ReactNode;
  /** The real reason a request failed. ⚠ Keep its identity between renders. */
  onError?: (error: unknown) => void;
}

const quiet = () => {};

/**
 * "This document is in French. View in English...": one document in the reader's own language, with the original one
 * press away, and ways to set right what was detected or translated. For every product; a product brings its routes
 * and the box this sits in.
 *
 * ⚠ A WORKING TRANSLATION, never a certified one, and the page always says so.
 * ⚠ AI runs only on a press.
 */
export function TranslatedDocument({ api, fileName, notice, onError = quiet }: TranslatedDocumentProps) {
  const { state, failed, busy, pending, ask } = useTranslatedDocument(api, onError);
  const [showing, setShowing] = useState<'translation' | 'original'>('translation');

  const translation = state?.offer === 'view' ? state.translation : null;
  const target = state?.target ?? null;
  const ready = translation?.status === 'ready';
  const updating = translation !== null && pending;
  // The language whose pages were ready last: after a correction they are laid out again, and the old ones stay on
  // screen (and the passages stay open) until the new ones come.
  const [readyIn, setReadyIn] = useState<string | null>(null);
  if (ready && readyIn !== target) setReadyIn(target);
  const again = updating && readyIn === target;
  const view = showing === 'translation' && (ready || again) ? 'translation' : 'original';

  const opened = state !== null;
  const load = useMemo(() => {
    if (!opened || (view === 'translation' && !ready)) return null;
    return view === 'translation' && target !== null ? () => api.file(target) : () => api.original();
  }, [api, opened, ready, view, target]);
  const version = view === 'translation' ? `${target}:${translation?.version}` : 'original';
  const { file, loading } = useFile(load, version, onError);

  const passages = useCallback(() => (target === null || !api.passages ? Promise.resolve([]) : api.passages(target)), [api, target]);
  const correct = api.passages && api.correctPassage;

  if (state === null) {
    return failed
      ? <Note tone="bad" role="alert">This document could not be opened. Close this and try again.</Note>
      : <Note role="status"><span className="flex items-center gap-2"><Spinner /> Opening the document...</span></Note>;
  }

  const language = state.languages.find((l) => l.code === target)?.name ?? '';
  const from = state.language_name;

  return (
    <div className="space-y-4">
      {state.offer === 'check' && (
        <Note>
          <p className="m-0 mb-3">Nobody has looked at which language this document is in yet. It takes a few seconds.</p>
          <Pill filled busy={busy} onClick={() => void ask(() => api.check())}>Check the language</Pill>
        </Note>
      )}
      {state.offer === 'checking' && (
        <Note role="status"><span className="flex items-center gap-2"><Spinner /> Checking which language this document is in...</span></Note>
      )}
      {state.offer === 'view' && (
        <>
          <LanguageLine state={state} busy={busy} onCorrect={(code) => ask(() => api.correctLanguage(code, target))} />
          <ViewIn
            state={state}
            shown={translation === null ? null : target}
            busy={busy}
            onChoose={(code) => {
              setShowing('translation');
              void ask(() => api.choose(code));
            }}
          />
        </>
      )}

      {updating && (
        <Note role="status">
          <span className="flex items-center gap-2"><Spinner /> <span>{again ? 'Updating the pages with your change.' : `Writing it in ${language}. This usually takes under a minute, and carries on if you close this.`}</span></span>
        </Note>
      )}
      {translation?.status === 'failed' && target !== null && (
        <Note tone="bad" role="alert">
          <p className="m-0 mb-3">The translation did not finish: {translation.error ?? 'it stopped before the end.'}</p>
          <Pill busy={busy} onClick={() => void ask(() => api.choose(target))}>Try again</Pill>
        </Note>
      )}

      {ready && target !== null && (
        <>
          <Note tone="warn" role="note">
            <p className="m-0"><strong>Working translation{from ? ` from ${from}` : ''}.</strong> {notice ?? 'It is not a certified translation.'}</p>
            {translation.needs_review && <p className="m-0 mt-1">Parts of this document were hard to read. Check names, dates and numbers against the original.</p>}
            {translation.corrections_unplaced > 0 && (
              <p className="m-0 mt-1">{translation.corrections_unplaced === 1 ? '1 earlier correction no longer matches' : `${translation.corrections_unplaced} earlier corrections no longer match`} this document and could not be used.</p>
            )}
          </Note>
          <div role="group" aria-label="Which version to show" className="inline-flex max-w-full rounded-full bg-slate-100 p-1">
            {(['translation', 'original'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={showing === v}
                onClick={() => setShowing(v)}
                className={`min-h-9 rounded-full px-4 text-sm outline-none focus-visible:ring-2 ${showing === v ? 'bg-white font-medium text-slate-900 shadow-sm' : 'text-slate-600'}`}
              >
                {v === 'translation' ? language : `Original${from ? ` (${from})` : ''}`}
              </button>
            ))}
          </div>
        </>
      )}

      <div className={`relative ${file && navigator.pdfViewerEnabled === false ? '' : 'min-h-[320px]'}`}>
        {(loading || (again && view === 'translation')) && (
          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-white/70 text-slate-500" role="status" aria-label="Loading the pages"><Spinner /></div>
        )}
        {file && (file.type.startsWith('image/')
          ? <img src={file.url} alt={fileName} className="mx-auto max-w-full rounded-2xl" />
          : navigator.pdfViewerEnabled === false
            // Phones on Android draw no PDF inside a page: the frame would be an empty box.
            ? <Note>This browser does not show a PDF inside a page. Open it in a new tab to read it.</Note>
            : <iframe src={file.url} title={view === 'translation' ? `${fileName} in ${language}` : fileName} className="h-[65vh] min-h-[320px] w-full rounded-2xl border border-slate-100" />)}
        {/* Always: an iPhone shows only the first page of a PDF in a frame. */}
        {file && (
          <a href={file.url} target="_blank" rel="noopener" className="mt-2 inline-flex min-h-9 items-center rounded px-1 text-sm font-medium underline underline-offset-2 outline-none hover:no-underline focus-visible:ring-2" style={{ color: aiVar('--ai-accent') }}>
            Open in a new tab
          </a>
        )}
      </div>

      {(ready || again) && target !== null && (
        <Mistakes
          key={target}
          language={language}
          load={passages}
          onError={onError}
          onCorrect={correct ? (original, text) => ask(() => correct(target, original, text)) : undefined}
          onReport={(note) => api.report(target, note).then(() => true, (e) => { onError(e); return false; })}
        />
      )}
    </div>
  );
}
