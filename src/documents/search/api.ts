/** What ai-client's `DocumentSearchAnswers` returns; a product's route passes it through unchanged. */

export interface DocumentSearchPage {
  /** Counted from 1. */
  page: number;
  /** What stands around it, the words that were found marked. */
  pieces: { text: string; hit: boolean }[];
  /** Those words as they are written on the page: give them to `DocumentView`'s `mark`. */
  words: string[];
  /** Read from a picture of the page, so a letter may be misread and nothing can be marked. */
  picture: boolean;
}

export interface DocumentSearchResult {
  ref: string;
  name: string;
  /** The file's own name has it. */
  named: boolean;
  pages: DocumentSearchPage[];
  /** Pages of it that have it too, and are not listed. */
  more: number;
}

export interface DocumentSearchState {
  results: DocumentSearchResult[];
  /** No page has everything that was typed; these have some of it. */
  partly: boolean;
  /** Being read for the first time. Ask again until there are none. */
  reading: string[];
  /** Pages nobody could read (null: none of the file could be). `file`: the file itself is damaged or locked. */
  unread: { ref: string; name: string; pages: number | null; file: boolean }[];
  /** How many files were looked through. */
  files: number;
  /** False when what was typed holds nothing to look for. */
  asked: boolean;
}

export interface DocumentSearchApi {
  search(words: string): Promise<DocumentSearchState>;
}

/** How the product talks to its API: the answer's `data`. It rejects with the real reason, in words. */
export interface DocumentSearchRequests {
  json(method: 'POST', url: string, body: { words: string }): Promise<unknown>;
}

/** One collection of documents, on a product that answers `path` with ai-client's `DocumentSearchAnswers`. */
export function documentSearchApi(path: string, requests: DocumentSearchRequests): DocumentSearchApi {
  return { search: (words) => requests.json('POST', path, { words }) as Promise<DocumentSearchState> };
}
