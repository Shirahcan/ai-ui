/**
 * `@shirahcan/ai-ui/documents`: a document in the reader's own language, for every product (Portify's case documents
 * first). Pairs with ai-client's `TranslatedViews`. Its own entry, so a page that shows a document does not load the
 * assistant.
 */
export { CompareView } from './CompareView';
export type { CompareViewProps } from './CompareView';
export { CompareTool } from './CompareTool';
export type { CompareToolProps } from './CompareTool';
export { CompareKept } from './CompareKept';
export type { CompareKeptProps, KeptDocument } from './CompareKept';
export { comparisonApi } from './comparisonApi';
export type { CompareRequests } from './comparisonApi';
export { COMPARE_LABELS } from './compareLabels';
export type { CompareLabels } from './compareLabels';
export type { CompareApi, CompareChange, ComparePlace, CompareSide, CompareState, Comparison } from './compare';
export { DocumentView } from './DocumentView';
export type { DocumentViewProps } from './DocumentView';
export { DocumentQualityNote, qualityLines } from './DocumentQualityNote';
export type { DocumentQuality } from './DocumentQualityNote';
export { PageTools } from './pages/PageTools';
export type { PageToolsProps } from './pages/PageTools';
export { SORT_SCAN_LABELS } from './pages/SortScan';
export type { SortScanLabels } from './pages/SortScan';
export { PDF_PLACES_LABELS } from './pages/places';
export type { PdfPlace, PdfPlaces, PdfPlacesLabels } from './pages/places';
export { scanSortApi } from './pages/scanSort';
export type { ScanSortApi, SortedDocument } from './pages/scanSort';
export { ORDER_PAGES_LABELS } from './pages/OrderPages';
export type { OrderPagesLabels } from './pages/OrderPages';
export { pageOrderApi } from './pages/pageOrder';
export type { PageOrder, PageOrderApi } from './pages/pageOrder';
export { pageToolsApi } from './pages/api';
export type { MadePdf, PageToolsApi, PageToolsHttp } from './pages/api';
export type { PagesAsked } from './pages/arrange';
export { providePdfLibrary } from './pdf';
export type { PdfFile, PdfLibrary, PdfPage, PdfViewport } from './pdf';
export { saveFile } from './saveFile';
export { TranslatedDocument } from './TranslatedDocument';
export type { TranslatedDocumentProps } from './TranslatedDocument';
export type { DocumentLanguageOption, TranslatedDocumentApi, TranslatedDocumentState, TranslatedPassage } from './types';
export { DocumentLocaleContext } from './words';
export type { DocumentLocale } from './words';
export { translatedDocumentApi } from './translatedDocumentApi';
export type { DocumentRequests, DocumentTranslationPaths } from './translatedDocumentApi';
export { DocumentFacts, documentFactsApi } from './DocumentFacts';
export type { DocumentFact, DocumentFactsApi, DocumentFactsProps, DocumentFactsState } from './DocumentFacts';
export { DocumentNotes } from './notes/DocumentNotes';
export type { DocumentNotesProps } from './notes/DocumentNotes';
export { documentNotesApi } from './notes/api';
export type { DocumentNote, DocumentNoteAnswer, DocumentNotePlace, DocumentNoteRequests, DocumentNotesApi, DocumentNotesState } from './notes/api';
export type { DocumentNoteWords } from './notes/words';
export { GetTranslated } from './translator/GetTranslated';
export type { GetTranslatedProps } from './translator/GetTranslated';
export { TranslatorPage } from './translator/TranslatorPage';
export type { TranslatorPageProps } from './translator/TranslatorPage';
export { getTranslatedApi, translatorApi } from './translator/api';
export type { GetTranslatedApi, GetTranslatedRequests, GetTranslatedState, TranslationPackShown, TranslationPackStatus, TranslationRuleShown, TranslatorApi, TranslatorState } from './translator/api';
