/** What ai-client's `TranslatedViews` returns (1.107.0); a product's route passes it through unchanged. */

export interface DocumentLanguageOption {
  /** ISO 639-1. */
  code: string;
  name: string;
  own_name: string;
  /** One of this reader's own languages. The likeliest is first in the list. */
  likely?: boolean;
}

export interface TranslatedDocumentState {
  /** check: nobody has looked at its language yet. checking: a look is under way. */
  offer: 'none' | 'view' | 'check' | 'checking';
  language: string | null;
  language_name: string | null;
  /** A person set it, over what was detected. */
  language_corrected: boolean;
  /** What the reader may view it in. The document's own language is never among them. */
  languages: DocumentLanguageOption[];
  /** Every language a document may be said to be in. */
  document_languages: DocumentLanguageOption[];
  target: string | null;
  translation: {
    status: 'queued' | 'working' | 'ready' | 'failed';
    /** Changes whenever the file does. */
    version: string;
    needs_review: boolean;
    corrections: number;
    corrections_unplaced: number;
    error: string | null;
  } | null;
}

export interface TranslatedPassage {
  original: string;
  text: string;
  /** The machine's own wording: what an undo returns to. */
  first_text: string;
  corrected: boolean;
}

/** The product's own routes. Each rejects with the real reason; the viewer hands that to `onError`. */
export interface TranslatedDocumentApi {
  state(target: string | null): Promise<TranslatedDocumentState>;
  /** Look at the document's language now. */
  check(): Promise<TranslatedDocumentState>;
  /** View it in this language: starts the translation, or finds the one already made. */
  choose(target: string): Promise<TranslatedDocumentState>;
  correctLanguage(code: string, target: string | null): Promise<TranslatedDocumentState>;
  /**
   * Leave out `passages` and `correctPassage` for a reader who may not change the words everyone else reads: they still
   * read, set the document's language right and report a problem.
   */
  passages?(target: string): Promise<TranslatedPassage[]>;
  /** `text` null: back to the first wording. */
  correctPassage?(target: string, original: string, text: string | null): Promise<TranslatedDocumentState>;
  report(target: string, note: string): Promise<void>;
  file(target: string): Promise<Blob>;
  /** The original, to look at: a product may answer a Word file as PDF pages. */
  original(): Promise<Blob>;
  /** The original exactly as it was uploaded, for Download, where `original` may answer something else. */
  originalFile?(): Promise<Blob>;
}
