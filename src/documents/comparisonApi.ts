import type { CompareApi, CompareState } from './compare';
import type { DocumentRequests } from './translatedDocumentApi';

/** How the product talks to its API. Each rejects with the real reason, in words. */
export interface CompareRequests extends Pick<DocumentRequests, 'json' | 'file'> {
  /** POST a form with files in it. The answer's `data`. */
  upload(url: string, form: FormData): Promise<unknown>;
}

/**
 * One comparison, on a product that mounts ai-client's `CompareRoutes` at `path`. ⚠ Memoise the result: a new one is
 * another comparison to `CompareView`.
 */
export function comparisonApi(path: string, id: string, requests: Pick<DocumentRequests, 'json' | 'file'>): CompareApi {
  const at = `${path}/${encodeURIComponent(id)}`;
  return {
    state: () => requests.json('GET', at) as Promise<CompareState>,
    file: (side) => requests.file(`${at}/file?side=${side}`),
  };
}
