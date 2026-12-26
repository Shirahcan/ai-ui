import type { Answer, Blank } from '../../fillable/types';

/** Where one blank's answer comes from. Null: what the product knows, if anything. */
export type BulkFrom = { columns: number[]; sure?: string } | { same: Answer } | { each: true } | null;

export interface BulkColumn {
  title: string;
  kind: 'text' | 'date' | 'number';
  /** The first cell that says something. */
  example: string;
  /** Its dates are written in numbers and nothing in it tells which number is the month. */
  ask_order: boolean;
}

export interface BulkSheet {
  file: string;
  status: 'reading' | 'ready' | 'failed';
  problem: string | null;
  left_out: number;
  columns: BulkColumn[];
}

export interface BulkPart {
  key: string;
  name: string;
  signs: boolean;
  is: 'me' | 'each' | 'other' | null;
  /** When it is somebody else: who, the same on every copy. */
  other?: { name: string; email: string } | null;
}

export interface BulkBlank extends Pick<Blank, 'id' | 'type' | 'label' | 'options' | 'role' | 'group' | 'group_label'> {
  required: boolean;
  from: BulkFrom;
  /** What the product fills in for everybody unless told otherwise. */
  known: Answer;
}

export interface BulkPerson {
  id: string;
  ref: string | null;
  position: number;
  included: boolean;
  name: string;
  email: string;
  answers: Record<string, Answer>;
  /** What was written for this person by hand: blank ids, `@name`, `@email`. */
  typed: string[];
  /** What is still wrong or missing: the same keys => what to do. */
  lacks: Record<string, string>;
  /** The position of an earlier person with the same address. */
  twice: number | null;
  /** When this address was last sent this document here. */
  before: string | null;
}

export interface BulkOffered { ref: string; name: string; email: string | null; about?: string | null }

export interface BulkDraft {
  id: string;
  title: string;
  status: 'draft';
  message: string | null;
  last_day: string | null;
  parts: BulkPart[];
  source: 'people' | 'sheet' | null;
  may_sign: boolean;
  sign: boolean;
  /** What putting the saved signature on every copy means, in the words that are kept. */
  sign_words: string;
  most: number;
  offered: BulkOffered[];
  sheet: BulkSheet | null;
  name: { columns: number[] } | null;
  email: { columns: number[] } | null;
  dates: Record<string, 'dmy' | 'mdy'>;
  blanks: BulkBlank[];
  people: BulkPerson[];
}

export interface BulkGone {
  id: string;
  name: string;
  email: string;
  status: 'waiting' | 'sent' | 'failed' | 'cancelled' | 'left_out';
  problem: string | null;
  /** The document that was made for them, by the product's own id. */
  document: string | null;
  document_status: string | null;
}

export interface BulkSent {
  id: string;
  title: string;
  status: 'sending' | 'sent' | 'cancelled';
  sent_at: string | null;
  message: string | null;
  last_day: string | null;
  parts: BulkPart[];
  people: BulkGone[];
}

export type BulkLetterShown = BulkDraft | BulkSent;

export interface BulkLetterRow {
  id: string;
  title: string;
  status: BulkLetterShown['status'];
  sent_at: string | null;
  created_at: string | null;
  people: number;
  sent: number;
  waiting: number;
  failed: number;
  finished: number;
}

export interface BulkChanges {
  title?: string;
  /** Who it goes to, by `ref`. */
  choose?: string[];
  from?: Record<string, BulkFrom>;
  name?: { columns: number[] } | null;
  email?: { columns: number[] } | null;
  dates?: Record<string, 'dmy' | 'mdy'>;
  roles?: Record<string, { is: BulkPart['is']; name?: string; email?: string }>;
  sign?: boolean;
  message?: string | null;
  last_day?: string | null;
  /** `typed`: null puts an answer back to where it came from, an empty text leaves it empty. */
  people?: Record<string, { included?: boolean; typed?: Record<string, Answer> }>;
}

export interface BulkLetterApi {
  list(): Promise<BulkLetterRow[]>;
  offered(): Promise<{ templates: { id: string; name: string; about?: string | null }[]; people: number }>;
  start(template: string): Promise<BulkLetterShown>;
  show(id: string): Promise<BulkLetterShown>;
  keep(id: string, changes: BulkChanges): Promise<BulkLetterShown>;
  sheet(id: string, file: File): Promise<BulkLetterShown>;
  look(id: string, person: string): Promise<Blob>;
  send(id: string, people: number): Promise<BulkLetterShown>;
  cancel(id: string): Promise<BulkLetterShown>;
  again(id: string): Promise<BulkLetterShown>;
  drop(id: string): Promise<void>;
}

/** How the product talks to its API: `json` gives the answer's `data`. All reject with the real reason, in words. */
export interface BulkLetterRequests {
  json(method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown): Promise<unknown>;
  form(url: string, form: FormData): Promise<unknown>;
  blob(url: string): Promise<Blob>;
}

/** The requests, on a product that mounts ai-client's `BulkLetterRoutes::mount`. ⚠ Memoise it: a new one asks again. */
export function bulkLetterApi(url: string, { json, form, blob }: BulkLetterRequests): BulkLetterApi {
  const letter = async (asked: Promise<unknown>) => (await asked as { letter: BulkLetterShown }).letter;
  return {
    list: async () => (await json('GET', url) as { letters: BulkLetterRow[] }).letters,
    offered: () => json('GET', `${url}/offered`) as ReturnType<BulkLetterApi['offered']>,
    start: (template) => letter(json('POST', url, { template })),
    show: (id) => letter(json('GET', `${url}/${id}`)),
    keep: (id, changes) => letter(json('PUT', `${url}/${id}`, changes)),
    sheet: (id, file) => {
      const body = new FormData();
      body.append('file', file, file.name);
      return letter(form(`${url}/${id}/sheet`, body));
    },
    look: (id, person) => blob(`${url}/${id}/look/${person}`),
    send: (id, people) => letter(json('POST', `${url}/${id}/send`, { people })),
    cancel: (id) => letter(json('POST', `${url}/${id}/cancel`)),
    again: (id) => letter(json('POST', `${url}/${id}/again`)),
    drop: async (id) => { await json('DELETE', `${url}/${id}`); },
  };
}

export const isBulkDraft = (letter: BulkLetterShown | null | undefined): letter is BulkDraft => letter?.status === 'draft';

/** Who it would go to now: chosen, and nothing missing. */
export const bulkGoing = (letter: BulkDraft): BulkPerson[] => letter.people.filter((p) => p.included && Object.keys(p.lacks).length === 0);
