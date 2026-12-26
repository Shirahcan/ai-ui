import type { Answer, Blank } from '../../fillable/types';

/** What a translator can say they are. The rule says which of them it takes, and which need an affidavit. */
export type TranslatorStanding = 'certified_here' | 'certified_elsewhere' | 'not_certified';

/** The product's own rule, as ai-client's `TranslationRule` holds it, with where it was read and when. */
export interface TranslationRuleShown {
  authority: string;
  country: string;
  source_url: string;
  read_on: string;
  barred: { key: string; label: string }[];
  affidavit: Record<TranslatorStanding, 'required' | 'not_needed' | 'refused'>;
  certified_means: string;
  affidavit_means: string;
  notes: string[];
}

export type TranslationPackStatus = 'preparing' | 'waiting' | 'joining' | 'returned' | 'accepted' | 'cancelled' | 'declined';
export type TranslationPackFile = 'original' | 'draft' | 'translation' | 'affidavit' | 'result';

export interface TranslationPackShown {
  status: TranslationPackStatus;
  translator: string;
  email: string;
  from: string | null;
  to: string;
  draft: 'making' | 'ready' | 'none';
  standing: TranslatorStanding | null;
  association: string | null;
  member_number: string | null;
  contact: string | null;
  signed_at: string | null;
  expires_at: string | null;
  events: { what: string; at: string; note?: string; reason?: string }[];
  /** Which files there are, and what each is called. */
  files: Partial<Record<TranslationPackFile, string>>;
}

export interface GetTranslatedState {
  may_ask: boolean;
  /** Null: nobody has set one that can be used, so nothing can be sent. */
  rule: (TranslationRuleShown & { languages: { code: string; name: string }[] }) | null;
  /** The newest for this document. */
  pack: TranslationPackShown | null;
}

export interface TranslatorAsked { name: string; email: string; to: string; message: string; not_barred: boolean }

export interface GetTranslatedApi {
  state(): Promise<GetTranslatedState>;
  ask(asked: TranslatorAsked): Promise<GetTranslatedState>;
  remind(): Promise<GetTranslatedState>;
  again(note: string): Promise<GetTranslatedState>;
  accept(): Promise<GetTranslatedState>;
  cancel(): Promise<GetTranslatedState>;
  file(which: TranslationPackFile): Promise<Blob>;
}

/** How the product talks to its API: `json` gives the answer's `data`. Both reject with the real reason, in words. */
export interface GetTranslatedRequests {
  json(method: 'GET' | 'POST', url: string, body?: Record<string, unknown>): Promise<unknown>;
  blob(url: string): Promise<Blob>;
}

/** The requests, on a product that mounts ai-client's `TranslationPackRoutes::mount`. ⚠ Memoise it: a new one asks again. */
export function getTranslatedApi(url: string, { json, blob }: GetTranslatedRequests): GetTranslatedApi {
  const post = (end: string, body: Record<string, unknown> = {}) => json('POST', `${url}${end}`, body) as Promise<GetTranslatedState>;
  return {
    state: () => json('GET', url) as Promise<GetTranslatedState>,
    ask: (asked) => post('', { ...asked }),
    remind: () => post('/remind'),
    again: (note) => post('/again', { note }),
    accept: () => post('/accept'),
    cancel: () => post('/cancel'),
    file: (which) => blob(`${url}/files/${which}`),
  };
}

export type TranslatorFile = 'original' | 'draft' | 'statement' | 'translation' | 'affidavit';

export type TranslatorState =
  | { open: false; asked_by: string; sent_to: string }
  | {
    open: true;
    status: TranslationPackStatus;
    title: string;
    asked_by: string;
    name: string;
    message: string | null;
    /** What has to change, when it was sent back. */
    note: string | null;
    from: string | null;
    to: string;
    expires_at: string | null;
    standing: TranslatorStanding | null;
    accepted: TranslatorStanding[];
    needs_affidavit: boolean;
    rule: TranslationRuleShown;
    statement: { paragraphs: string[]; blanks: Pick<Blank, 'id' | 'label' | 'type' | 'required'>[] } | null;
    answers: Record<string, Answer>;
    /** What still stands between them and finishing: a blank's id, or `standing`, `translation`, `affidavit`. */
    missing: Record<string, string>;
    files: Partial<Record<TranslatorFile, string>>;
  };

export class TranslatorRefused extends Error {
  constructor(message: string, readonly status: number) { super(message); this.name = 'TranslatorRefused'; }
}

export interface TranslatorApi {
  state(): Promise<TranslatorState>;
  sendCode(): Promise<{ sent_to: string; minutes: number }>;
  enter(code: string): Promise<void>;
  standing(standing: TranslatorStanding, independent: boolean): Promise<TranslatorState>;
  give(which: 'translation' | 'affidavit', file: File): Promise<TranslatorState>;
  file(which: TranslatorFile): Promise<Blob>;
  answer(answers: Record<string, Answer>): Promise<TranslatorState>;
  finish(agreedTo: string): Promise<TranslatorState>;
  decline(reason: string): Promise<TranslatorState>;
}

const VISIT_HEADER = 'X-Translation-Visit';

/**
 * The requests behind the link in a translator's email: no account, so no product code. `url` is where the product mounted
 * `TranslationPackRoutes::mountDoor`, token included. The code they entered is good in this tab until it is closed.
 */
export function translatorApi(url: string, offline = 'This did not reach us. Check your connection and try again.'): TranslatorApi {
  const key = `translator:${url}`;
  const visit = { get: () => read(key), set: (v: string) => write(key, v) };
  const send = async (method: string, end: string, body?: Record<string, unknown> | FormData): Promise<Response> => {
    const known = visit.get();
    let said: Response;
    try {
      said = await fetch(`${url}${end}`, {
        method,
        headers: { Accept: 'application/json', ...(known ? { [VISIT_HEADER]: known } : {}), ...(body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) },
        body: body instanceof FormData ? body : body && JSON.stringify(body),
      });
    } catch {
      throw new TranslatorRefused(offline, 0);
    }
    if (!said.ok) {
      const why = (await said.json().catch(() => null)) as { message?: string; errors?: Record<string, string[]> } | null;
      throw new TranslatorRefused(Object.values(why?.errors ?? {})[0]?.[0] ?? why?.message ?? offline, said.status);
    }
    return said;
  };
  const data = async <T,>(...request: Parameters<typeof send>) => ((await (await send(...request)).json()) as { data: T }).data;
  return {
    state: () => data('GET', ''),
    sendCode: () => data('POST', '/code', {}),
    enter: async (code) => visit.set((await data<{ visit: string }>('POST', '/enter', { code })).visit),
    standing: (standing, independent) => data('POST', '/standing', { standing, independent }),
    give: (which, file) => {
      const form = new FormData();
      form.append('file', file, file.name);
      return data('POST', `/files/${which}`, form);
    },
    file: async (which) => (await send('GET', `/files/${which}`)).blob(),
    answer: (answers) => data('PUT', '/answers', { answers }),
    finish: (agreed_to) => data('POST', '/finish', { agreed_to }),
    decline: (reason) => data('POST', '/decline', { reason }),
  };
}

/** Kept for a reload of this tab; a browser that refuses storage asks for the code again after one. */
const memory = new Map<string, string>();
function read(key: string): string | null {
  try { return memory.get(key) ?? window.sessionStorage.getItem(key); } catch { return memory.get(key) ?? null; }
}
function write(key: string, value: string) {
  memory.set(key, value);
  try { window.sessionStorage.setItem(key, value); } catch { /* the tab remembers it until a reload */ }
}
