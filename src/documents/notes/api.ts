/** Where on a page, in fractions of it (0 to 1) from the top left. No width and height: a point. */
export interface DocumentNotePlace {
  /** Counted from 1. */
  page: number;
  x: number;
  y: number;
  w: number | null;
  h: number | null;
}

interface Said {
  id: string;
  text: string;
  /** Who, as the product names them; null when it does not say. */
  by: string | null;
  mine: boolean;
  by_team: boolean;
  at: string | null;
}

export interface DocumentNoteAnswer extends Said {
  /** Said among the team before the note was sent: the other side never sees it. */
  team_only: boolean;
}

/** One note, as ai-client's `DocumentNoteAnswers` (1.121.0) gives it. */
export interface DocumentNote extends Said, DocumentNotePlace {
  /** Null: only the team sees it. */
  sent_at: string | null;
  done_at: string | null;
  answers: DocumentNoteAnswer[];
}

export interface DocumentNotesState {
  /** Whether this person is one of the people working on the document. */
  team: boolean;
  may_write: boolean;
  /** Whom the team can send notes to; null when there is nobody. */
  sent_to: string | null;
  /** A copy with the notes printed on it can be asked for (ai-client 1.126.0). */
  copy?: boolean;
  /** A note about a place can be drafted for this person (ai-client 1.128.0). */
  drafts?: boolean;
  notes: DocumentNote[];
}

/** How the product talks to its API: the answer's `data`. It rejects with the real reason, in words. */
export interface DocumentNoteRequests {
  json(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: Record<string, unknown>): Promise<unknown>;
}

export interface DocumentNotesApi {
  state(): Promise<DocumentNotesState>;
  add(place: DocumentNotePlace, text: string): Promise<DocumentNotesState>;
  reword(id: string, text: string): Promise<DocumentNotesState>;
  remove(id: string): Promise<DocumentNotesState>;
  /** These, or every open private one. */
  send(ids?: string[]): Promise<DocumentNotesState>;
  answer(id: string, text: string): Promise<DocumentNotesState>;
  done(id: string, done: boolean): Promise<DocumentNotesState>;
  /** The document with these notes on it, as this person sees them (1.209.0). Without it, none is offered. */
  copy?(locale: string): Promise<{ name: string; file: Blob }>;
  /** A note about this place, proposed (1.216.0): null when nothing there is plainly to be done. `said`: a few words they wrote. */
  draft?(place: DocumentNotePlace, said: string, locale: string, stop: AbortSignal): Promise<string | null>;
}

const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** The requests, on a product that mounts ai-client's `DocumentNoteRoutes`. ⚠ Memoise it: a new one asks again. */
export function documentNotesApi(url: string, { json }: DocumentNoteRequests): DocumentNotesApi {
  const ask = (...request: Parameters<DocumentNoteRequests['json']>) => json(...request) as Promise<DocumentNotesState>;
  return {
    state: () => ask('GET', url),
    add: (place, text) => ask('POST', url, { ...place, text }),
    reword: (id, text) => ask('PUT', `${url}/${id}`, { text }),
    remove: (id) => ask('DELETE', `${url}/${id}`),
    send: (ids) => ask('POST', `${url}/send`, ids ? { ids } : {}),
    answer: (id, text) => ask('POST', `${url}/${id}/answers`, { text }),
    done: (id, done) => ask('PUT', `${url}/${id}/done`, { done }),
    draft: async (place, text, locale, stop) => {
      type Draft = { draft: string; ready: boolean; text: string | null };
      let made = (await json('POST', `${url}/draft`, { ...place, text, locale })) as Draft;
      while (!made.ready && !stop.aborted) {
        await wait(1500);
        if (!stop.aborted) made = (await json('GET', `${url}/draft?draft=${encodeURIComponent(made.draft)}`)) as Draft;
      }
      return made.text;
    },
    copy: async (locale) => {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC';
      const { name, pdf } = (await json('GET', `${url}/copy?locale=${locale}&tz=${encodeURIComponent(tz)}`)) as { name: string; pdf: string };
      return { name, file: new Blob([Uint8Array.from(atob(pdf), (c) => c.charCodeAt(0))], { type: 'application/pdf' }) };
    },
  };
}
