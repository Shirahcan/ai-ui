/**
 * `@shirahcan/ai-ui/documents`: a document in the reader's own language, for every product (Portify's case documents
 * first). Pairs with ai-client's `TranslatedViews`. Its own entry, so a page that shows a document does not load the
 * assistant.
 */
export { TranslatedDocument } from './TranslatedDocument';
export type { TranslatedDocumentProps } from './TranslatedDocument';
export type { DocumentLanguageOption, TranslatedDocumentApi, TranslatedDocumentState, TranslatedPassage } from './types';
