import type { TranslatedDocumentApi, TranslatedDocumentState, TranslatedPassage } from './types';

/** Where one document's translation and its original live, in the product's own API. */
export interface DocumentTranslationPaths {
  /** `.../translation`: every request of the viewer hangs under it (ai-client's `TranslatedViewRoutes`). */
  translation: string;
  /** The original file, from the document's own route. */
  original: string;
}

/** How the product talks to its API. Each rejects with the real reason, in words. */
export interface DocumentRequests {
  /** The answer's `data`. */
  json(method: 'GET' | 'POST' | 'PUT', url: string, body?: Record<string, unknown>): Promise<unknown>;
  /** `toLookAt`: ask for the original as pages where the server can (ai-client's `ViewAsPdf`: `X-View-As: pdf`). */
  file(url: string, toLookAt?: boolean): Promise<Blob>;
}

/**
 * The viewer's requests on a product that mounts ai-client's `TranslatedViewRoutes`. Without `mayReword` the viewer
 * offers no "Correct a passage". ⚠ Memoise the result: a new one makes the viewer ask again.
 */
export function translatedDocumentApi({ translation, original }: DocumentTranslationPaths, requests: DocumentRequests, mayReword = false): TranslatedDocumentApi {
  const state = (answer: Promise<unknown>) => answer as Promise<TranslatedDocumentState>;
  const at = (under: string, language: string | null) => `${translation}${under}${language === null ? '' : `?language=${encodeURIComponent(language)}`}`;

  return {
    state: (language) => state(requests.json('GET', at('', language))),
    check: () => state(requests.json('POST', translation, {})),
    choose: (language) => state(requests.json('POST', translation, { language })),
    correctLanguage: (language, view) => state(requests.json('PUT', `${translation}/language`, { language, view })),
    ...(mayReword && {
      passages: (language: string) => requests.json('GET', at('/passages', language)) as Promise<TranslatedPassage[]>,
      correctPassage: (language: string, passage: string, text: string | null) =>
        state(requests.json('PUT', `${translation}/passages`, { language, original: passage, text })),
    }),
    report: async (language, note) => {
      await requests.json('POST', `${translation}/report`, { language, note });
    },
    file: (language) => requests.file(at('/file', language)),
    original: () => requests.file(original, true),
    originalFile: () => requests.file(original),
  };
}
