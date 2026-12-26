import { useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { DocumentView } from './DocumentView';
import { saveFile } from './saveFile';
import { LanguageLine } from './LanguageLine';
import { Mistakes } from './Mistakes';
import { Note, Pill, Spinner } from './parts';
import type { TranslatedDocumentApi } from './types';
import { useFile, useTranslatedDocument } from './useTranslatedDocument';
import { ViewIn } from './ViewIn';
import { DocumentLocaleContext, useDocumentWords, type DocumentLocale } from './words';

export interface TranslatedDocumentProps {
  /** ⚠ Memoise it: a new object each render asks the server again. */
  api: TranslatedDocumentApi;
  fileName: string;
  /** Said beside every translation, after "Working translation from French.": what it may not be used for. */
  notice?: ReactNode;
  /** The real reason a request failed. ⚠ Keep its identity between renders. */
  onError?: (error: unknown) => void;
  /** The language the viewer's own words are in. English, or what is around it. */
  locale?: DocumentLocale;
  /**
   * Open it in this language, with no press: for a product whose readers expect their own language first. The original
   * shows meanwhile. Opening the document is then what asks for the translation, so give it only where that is wanted.
   */
  openIn?: string;
}

const quiet = () => {};

/**
 * "This document is in French. View in English...": one document in the reader's own language, with the original one
 * press away, and ways to set right what was detected or translated. For every product; a product brings its routes
 * and the box this sits in.
 *
 * ⚠ A WORKING TRANSLATION, never a certified one, and the page always says so.
 * ⚠ AI runs only on a press, or on opening it where the product sets `openIn`.
 */
export function TranslatedDocument({ locale, ...props }: TranslatedDocumentProps) {
  const around = useContext(DocumentLocaleContext);
  return <DocumentLocaleContext.Provider value={locale ?? around}><Translated {...props} /></DocumentLocaleContext.Provider>;
}

function Translated({ api, fileName, notice, onError = quiet, openIn }: Omit<TranslatedDocumentProps, 'locale'>) {
  const { words, languageName } = useDocumentWords();
  const { state, failed, busy, pending, ask } = useTranslatedDocument(api, onError, openIn ?? null);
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
  const save = (shown: { blob: Blob; version: string }) => {
    if (shown.version !== 'original') return saveFile(shown.blob, `${fileName.replace(/\.[a-z0-9]{2,5}$/i, '')} (${language}).pdf`);
    // The pages on screen may be a Word file laid out as a PDF: what is saved is the file itself, under its own name.
    if (!api.originalFile) return saveFile(shown.blob, fileName);
    void api.originalFile().then((blob) => saveFile(blob, fileName), onError);
  };

  if (state === null) {
    return failed
      ? <Note tone="bad" role="alert">{words.couldNotOpen}</Note>
      : <Note role="status"><span className="flex items-center gap-2"><Spinner /> {words.openingDocument}...</span></Note>;
  }

  const language = target === null ? '' : languageName(target, state.languages.find((l) => l.code === target)?.name ?? '');
  const from = state.language === null ? '' : languageName(state.language, state.language_name ?? '');

  return (
    <div className="space-y-4">
      {state.offer === 'check' && (
        <Note>
          <p className="m-0 mb-3">{words.notChecked}</p>
          <Pill filled busy={busy} onClick={() => void ask(() => api.check())}>{words.check}</Pill>
        </Note>
      )}
      {state.offer === 'checking' && (
        <Note role="status"><span className="flex items-center gap-2"><Spinner /> {words.checking}</span></Note>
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
          <span className="flex items-center gap-2"><Spinner /> <span>{again ? words.updating : words.writing(language)}</span></span>
        </Note>
      )}
      {translation?.status === 'failed' && target !== null && (
        <Note tone="bad" role="alert">
          <p className="m-0 mb-3">{words.didNotFinish(translation.error)}</p>
          <Pill busy={busy} onClick={() => void ask(() => api.choose(target))}>{words.tryAgain}</Pill>
        </Note>
      )}

      {ready && target !== null && (
        <>
          <Note tone="warn" role="note">
            <p className="m-0"><strong>{words.working(from)}</strong> {notice ?? words.notCertified}</p>
            {translation.needs_review && <p className="m-0 mt-1">{words.hardToRead}</p>}
            {translation.corrections_unplaced > 0 && (
              <p className="m-0 mt-1">{words.unplaced(translation.corrections_unplaced)}</p>
            )}
          </Note>
          <div role="group" aria-label={words.whichVersion} className="inline-flex max-w-full rounded-full bg-slate-100 p-1">
            {(['translation', 'original'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={showing === v}
                onClick={() => setShowing(v)}
                className={`min-h-9 rounded-full px-4 text-sm outline-none focus-visible:ring-2 ${showing === v ? 'bg-white font-medium text-slate-900 shadow-sm' : 'text-slate-600'}`}
              >
                {v === 'translation' ? words.version(language) : words.original(from)}
              </button>
            ))}
          </div>
        </>
      )}

      <div className="relative flex h-[65vh] min-h-[320px] flex-col">
        {(loading || (again && view === 'translation')) && (
          <div className="absolute inset-0 z-10 flex items-center justify-center rounded-2xl bg-white/70 text-slate-500" role="status" aria-label={words.loadingPages}><Spinner /></div>
        )}
        {file && (
          <DocumentView
            file={file.blob}
            name={file.version === 'original' ? fileName : words.nameIn(fileName, language)}
            onDownload={() => save(file)}
          />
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
