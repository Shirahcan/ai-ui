import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DocumentView } from '../DocumentView';
import { Note, Pill, Spinner, TextButton } from '../parts';
import { saveFile } from '../saveFile';
import { DocumentLocaleContext, type DocumentLocale } from '../words';
import type { DocumentNotePlace, DocumentNotesApi, DocumentNotesState } from './api';
import { NoteCard, Writing } from './NoteCard';
import { PageMarks } from './PageMarks';
import { NOTE_WORDS, type DocumentNoteWords } from './words';

export interface DocumentNotesProps {
  /** ⚠ Keep its identity between renders: a new Blob is a new document. An Office file is laid out as a PDF first. */
  file: Blob;
  name: string;
  api: DocumentNotesApi;
  onDownload?: () => void;
  /** The product's own words, over the ones built in. */
  labels?: Partial<DocumentNoteWords>;
  /** After any change, with everything there is now. */
  onChanged?: (state: DocumentNotesState) => void;
  onError?: (error: unknown) => void;
  locale?: DocumentLocale;
}

const ignore = () => undefined;

/**
 * A document with notes on its pages, and the notes beside it (1.207.0). Press a spot or draw a box, say what should be done
 * there, send it, answer it, mark it done. By mouse, by finger and by keyboard. The file itself is never changed.
 *
 * A note is the team's until it is sent, and says so on the page (dashed) and in the list. Whoever it was sent to sees the
 * sent ones only, answers them and marks them done; ai-client's `DocumentNoteAnswers` is what enforces it.
 *
 * Fills the height it is given: the pages and the list each scroll on a wide screen, one above the other on a narrow one.
 */
export function DocumentNotes({ locale, ...props }: DocumentNotesProps) {
  const around = useContext(DocumentLocaleContext);
  return <DocumentLocaleContext.Provider value={locale ?? around}><Notes {...props} /></DocumentLocaleContext.Provider>;
}

function Notes({ file, name, api, onDownload, labels, onChanged, onError = ignore }: Omit<DocumentNotesProps, 'locale'>) {
  const locale = useContext(DocumentLocaleContext);
  const words = useMemo(() => ({ ...NOTE_WORDS[locale], ...labels }), [locale, labels]);
  const [known, setKnown] = useState<{ of: DocumentNotesApi; state: DocumentNotesState | null } | null>(null);
  const [placing, setPlacing] = useState(false);
  const [draft, setDraft] = useState<DocumentNotePlace | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copying, setCopying] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const load = useCallback(() => api.state().then(
    (state) => setKnown({ of: api, state }),
    (e) => { setKnown({ of: api, state: null }); onError(e); },
  ), [api, onError]);
  useEffect(() => { void load(); }, [load]);

  // Placed from the keyboard, a note lands mid-page, which a short window may not be showing. Sizing it moves nothing.
  useEffect(() => {
    box.current?.querySelector('[data-draft]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [draft?.page, draft?.x, draft?.y]);

  const act = async (what: () => Promise<DocumentNotesState>) => {
    setBusy(true);
    try {
      const state = await what();
      setKnown({ of: api, state });
      onChanged?.(state);
      return true;
    } catch (e) {
      onError(e);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    setCopying(true);
    try {
      const made = await api.copy!(locale);
      saveFile(made.file, made.name);
    } catch (e) {
      onError(e);
    } finally {
      setCopying(false);
    }
  };

  const opening = known === null || known.of !== api;
  const state = opening ? null : known.state;
  const notes = state?.notes ?? [];
  const numbered = notes.map((note, i) => ({ note, number: i + 1, status: note.done_at ? words.isDone : note.sent_at || !state?.team ? words.sent : words.onlyTeam }));
  const mayAdd = state !== null && state.team && state.may_write;
  const waiting = notes.filter((n) => n.sent_at === null && n.done_at === null).length;
  const when = (at: string | null) => (at ? new Intl.DateTimeFormat(locale === 'fr' ? 'fr-CA' : 'en-CA', { dateStyle: 'medium', timeStyle: 'short' }).format(asUtc(at)) : '');

  /** The page first: a page far down is drawn only once it is near, and its marks with it. */
  const show = (id: string, page: number) => {
    setSelected(id);
    const sheet = box.current?.querySelector(`[data-page="${page}"]`);
    (box.current?.querySelector(`[data-note="${CSS.escape(id)}"]`) ?? sheet)?.scrollIntoView?.({ block: 'center', inline: 'nearest' });
  };
  const stop = () => { setPlacing(false); setDraft(null); };

  return (
    <div ref={box} className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
      <div className="flex min-h-[50vh] min-w-0 flex-col gap-2 lg:min-h-0 lg:flex-[3]">
        {placing && !draft && <p role="status" className="shrink-0 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{words.howToPlace}</p>}
        <DocumentView
          file={file}
          name={name}
          onDownload={onDownload}
          over={(page) => (
            <PageMarks
              page={page + 1}
              notes={numbered.filter(({ note }) => note.page === page + 1)}
              selected={selected}
              placing={placing}
              draft={draft}
              words={words}
              onSelect={(id) => {
                setSelected(id);
                box.current?.querySelector(`[data-card="${CSS.escape(id)}"]`)?.scrollIntoView?.({ block: 'nearest' });
              }}
              onPlace={setDraft}
            />
          )}
        >
          {mayAdd && <Pill filled={!placing} aria-pressed={placing} onClick={() => (placing ? stop() : setPlacing(true))}>{placing ? words.stopAdding : words.addNote}</Pill>}
        </DocumentView>
      </div>
      <section aria-label={words.notes} className="flex min-w-0 flex-col gap-3 lg:min-h-0 lg:max-w-sm lg:flex-[2] lg:overflow-y-auto lg:p-1">
        {draft && (
          <div className="rounded-2xl border border-dashed border-amber-700 bg-amber-50 p-3">
            <p className="text-sm font-semibold text-slate-900">{words.page(draft.page)}</p>
            <Writing label={words.writeNote} busy={busy} save={words.save} cancel={words.cancel} onClose={stop}
              about={state?.sent_to ? words.notSentYet(state.sent_to) : undefined}
              drafts={state?.drafts && api.draft ? {
                words,
                ask: (said, stopped) => api.draft!(draft, said, locale, stopped).catch((e: unknown) => {
                  if (!stopped.aborted) onError(e);
                  throw e;
                }),
              } : undefined}
              onSave={async (text) => { if (await act(() => api.add(draft, text))) stop(); }} />
          </div>
        )}
        {opening && <div role="status" aria-busy="true" className="flex items-center gap-2 py-4 text-sm text-slate-600"><Spinner />{words.opening}</div>}
        {!opening && state === null && <Note tone="bad" role="alert"><p>{words.failed}</p><TextButton onClick={() => void load()}>{words.tryAgain}</TextButton></Note>}
        {state !== null && notes.length === 0 && !draft && <Note>{state.team ? words.none : words.noneForYou}</Note>}
        {state !== null && notes.length > 0 && (
          <ol className="space-y-3">
            {numbered.map(({ note, number }) => (
              <NoteCard
                key={note.id}
                note={note}
                number={number}
                state={state}
                selected={selected === note.id}
                busy={busy}
                words={words}
                when={when}
                onShow={() => show(note.id, note.page)}
                onAnswer={(text) => act(() => api.answer(note.id, text))}
                onReword={(text) => act(() => api.reword(note.id, text))}
                onDone={(done) => void act(() => api.done(note.id, done))}
                onSend={() => void act(() => api.send([note.id]))}
                onRemove={() => void act(() => api.remove(note.id))}
              />
            ))}
          </ol>
        )}
        {mayAdd && state.sent_to !== null && waiting > 0 && (
          <Pill filled busy={busy} onClick={() => void act(() => api.send())}>{words.sendAll(waiting, state.sent_to)}</Pill>
        )}
        {state?.copy && api.copy && notes.length > 0 && (
          <div className="space-y-1">
            <Pill busy={copying} onClick={() => void copy()}>{words.copy}</Pill>
            {state.team && state.sent_to !== null && notes.some((n) => n.sent_at === null || n.answers.some((a) => a.team_only)) && <p className="text-xs text-slate-600">{words.copyHasPrivate}</p>}
          </div>
        )}
      </section>
    </div>
  );
}

/** A server's "2026-12-26 05:40:00" is UTC, whatever clock this screen has. */
const asUtc = (at: string) => new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(at) ? at : `${at.replace(' ', 'T')}Z`);
