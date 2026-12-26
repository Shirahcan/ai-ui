import { useContext, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { aiVar } from '../../theme';
import { Note, Pill, Spinner, TextButton } from '../parts';
import { DocumentLocaleContext, type DocumentLocale } from '../words';
import type { DocumentSearchApi, DocumentSearchPage, DocumentSearchResult, DocumentSearchState } from './api';
import { DOCUMENT_SEARCH_WORDS, type DocumentSearchWords } from './words';

export interface DocumentSearchProps {
  /** ⚠ Memoise it: another one is another collection, and what was found is put away. */
  api: DocumentSearchApi;
  /** Show it: `DocumentView` with this `page` and its `words` as `mark`. No page: the file's name was what matched. */
  onOpen: (result: DocumentSearchResult, page: DocumentSearchPage | null) => void;
  /** Told the real reason when a search fails; the reason is not drawn here. */
  onError?: (error: unknown) => void;
  /** True while something is typed or shown, so a page can put its own list aside. */
  onActive?: (active: boolean) => void;
  labels?: Partial<DocumentSearchWords>;
  locale?: DocumentLocale;
  className?: string;
}

export const SEARCH_POLL_MS = 3000;
/** After this many looks it asks less often: a long scan takes minutes. */
const SOON = 10;
/** A dropped connection is not a failed search. */
const TRIES = 3;

/**
 * "Which document has the employer's address?" Names the document and the page, with the words around it. Documents
 * nobody searched before are read first, and it says how many are left; what could not be read is always said, so
 * "nothing found" is never said about a page that was not looked at.
 */
export function DocumentSearch({ api, onOpen, onError, onActive, labels, locale, className = '' }: DocumentSearchProps) {
  const around = useContext(DocumentLocaleContext);
  const words = useMemo(() => ({ ...DOCUMENT_SEARCH_WORDS[locale ?? around], ...labels }), [locale, around, labels]);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [typed, setTyped] = useState('');
  const [asked, setAsked] = useState<{ of: DocumentSearchApi; words: string; round: number } | null>(null);
  const { state, lost } = useSearch(api, asked?.of === api ? asked : null, onError);

  const say = (now: string, looking: boolean) => onActive?.(looking || now.trim() !== '');
  const go = (e?: FormEvent) => {
    e?.preventDefault();
    const wanted = typed.trim();
    if (wanted.length < 2) {
      input.current?.focus();
      return;
    }
    setAsked((was) => ({ of: api, words: wanted, round: (was?.round ?? 0) + 1 }));
    say(typed, true);
  };
  const clear = () => {
    setTyped('');
    setAsked(null);
    onActive?.(false);
    input.current?.focus();
  };
  const looking = asked?.of === api;

  return (
    <section aria-label={words.label} className={`min-w-0 ${className}`}>
      <form role="search" onSubmit={go} className="flex flex-wrap items-center gap-2">
        <label htmlFor={id} className="sr-only">{words.label}</label>
        <input
          ref={input}
          id={id}
          type="search"
          value={typed}
          maxLength={200}
          autoComplete="off"
          placeholder={words.placeholder}
          onChange={(e) => { setTyped(e.target.value); say(e.target.value, looking); }}
          className="min-h-10 min-w-0 flex-1 basis-52 rounded-full border bg-white px-4 text-sm outline-none focus-visible:ring-2 [&::-webkit-search-cancel-button]:hidden"
          style={{ borderColor: aiVar('--ai-border'), color: aiVar('--ai-fg') }}
        />
        <Pill type="submit" filled busy={looking && state === null && !lost} disabled={typed.trim().length < 2}>{words.search}</Pill>
        {(looking || typed !== '') && <TextButton onClick={clear}>{words.clear}</TextButton>}
      </form>
      {looking && (
        <div className="mt-4 space-y-3">
          {lost
            ? <Note tone="bad" role="alert"><p className="m-0 mb-2">{words.failed}</p><Pill onClick={() => go()}>{words.tryAgain}</Pill></Note>
            : state === null
              ? <p role="status" className="flex items-center gap-2 text-sm text-slate-600"><Spinner />{words.searching}</p>
              : null}
          {state && <Found state={state} words={words} onOpen={onOpen} stopped={lost} />}
        </div>
      )}
    </section>
  );
}

function Found({ state, words, onOpen, stopped }: { state: DocumentSearchState; words: DocumentSearchWords; onOpen: DocumentSearchProps['onOpen']; stopped: boolean }) {
  const { results, reading, unread, files } = state;
  const some = results.length > 0;
  const head = files === 0 ? words.noFiles
    : !state.asked ? words.nothingAsked
      : some ? words.found(results.length)
        : reading.length > 0 ? words.noneYet : words.none(files);
  return (
    <>
      <p role="status" className="text-sm font-medium text-slate-700">{head}</p>
      {reading.length > 0 && !stopped && (
        <Note>
          <span className="flex items-start gap-2.5"><span className="mt-0.5"><Spinner /></span><span>{words.reading(reading.length, files)}</span></span>
        </Note>
      )}
      {some && state.partly && <p className="text-sm text-slate-600">{words.partly}</p>}
      {some && (
        <ul className="m-0 list-none space-y-3 p-0">
          {results.map((r) => (
            <li key={r.ref} className="rounded-2xl border bg-white p-4" style={{ borderColor: aiVar('--ai-border') }}>
              <button type="button" onClick={() => onOpen(r, r.pages[0] ?? null)} aria-label={r.pages[0] ? words.openAt(r.name, r.pages[0].page) : words.open(r.name)} className="max-w-full break-words rounded text-left text-sm font-semibold outline-none hover:underline focus-visible:ring-2" style={{ color: aiVar('--ai-accent') }}>{r.name}</button>
              {r.named && r.pages.length === 0 && <p className="mt-1 text-xs text-slate-600">{words.inName}</p>}
              {r.pages.length > 0 && (
                <ul className="m-0 mt-2 list-none space-y-1 p-0">
                  {r.pages.map((p) => (
                    <li key={p.page}>
                      <button type="button" onClick={() => onOpen(r, p)} className="-mx-2 block w-[calc(100%+1rem)] rounded-xl px-2 py-1.5 text-left text-sm text-slate-700 outline-none hover:bg-slate-50 focus-visible:ring-2">
                        <span className="mr-2 text-xs font-semibold text-slate-600">{words.page(p.page)}</span>
                        <span className="break-words">{p.pieces.map((piece, i) => (piece.hit ? <mark key={i} className="rounded-sm bg-yellow-200 px-0.5 text-slate-900">{piece.text}</mark> : piece.text))}</span>
                        {p.picture && <span className="mt-0.5 block text-xs text-slate-600">{words.picture}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {r.more > 0 && <p className="mt-1 text-xs text-slate-600">{words.more(r.more)}</p>}
            </li>
          ))}
        </ul>
      )}
      {unread.length > 0 && (
        <details className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <summary className="cursor-pointer font-medium">{words.notAll} ({unread.length})</summary>
          <ul className="m-0 mt-2 list-disc space-y-1 pl-5">
            {unread.map((u) => <li key={u.ref} className="break-words">{u.pages !== null ? words.unreadPages(u.name, u.pages) : u.file ? words.unreadFile(u.name) : words.unreadAll(u.name)}</li>)}
          </ul>
        </details>
      )}
    </>
  );
}

/** One search, asked again while documents are still being read. */
function useSearch(api: DocumentSearchApi, asked: { words: string; round: number } | null, onError?: (error: unknown) => void): { state: DocumentSearchState | null; lost: boolean } {
  const [state, setState] = useState<{ of: typeof asked; is: DocumentSearchState } | null>(null);
  const [lost, setLost] = useState<typeof asked>(null);
  const tell = useRef(onError);
  useEffect(() => {
    tell.current = onError;
  });

  useEffect(() => {
    if (!asked) return;
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let [looks, missed] = [0, 0];
    const look = () => {
      api.search(asked.words).then((is) => {
        if (gone) return;
        missed = 0;
        setState({ of: asked, is });
        if (is.reading.length > 0) timer = setTimeout(look, ++looks < SOON ? SEARCH_POLL_MS : SEARCH_POLL_MS * 4);
      }, (why: unknown) => {
        if (gone) return;
        const status = (why as { status?: number } | null)?.status ?? (why as { response?: { status?: number } } | null)?.response?.status ?? 0;
        if (looks === 0 || (status >= 400 && status < 500 && status !== 429) || ++missed >= TRIES) {
          setLost(asked);
          tell.current?.(why);
        } else {
          timer = setTimeout(look, SEARCH_POLL_MS * 2 * missed);
        }
      });
    };
    look();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [api, asked]);

  return { state: asked && state?.of === asked ? state.is : null, lost: asked !== null && lost === asked };
}
