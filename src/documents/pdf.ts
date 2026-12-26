/**
 * The little of PDF.js the viewer uses. The product hands the library over ({@link providePdfLibrary}): it is large, its
 * worker and fonts are files the product serves, and only a page that shows a document should load it.
 */
export interface PdfViewport {
  width: number;
  height: number;
  /** From points on the page to the page as shown. Without it no words can be marked. */
  transform?: number[];
}

export interface PdfPage {
  getViewport(options: { scale: number }): PdfViewport;
  render(options: { canvas: HTMLCanvasElement; viewport: PdfViewport; transform?: number[] }): { promise: Promise<void>; cancel(): void };
  getTextContent(): Promise<{ items: { str?: string; hasEOL?: boolean; transform?: number[]; width?: number; height?: number }[] }>;
}

export interface PdfFile {
  numPages: number;
  getPage(number: number): Promise<PdfPage>;
  getMetadata(): Promise<{ info?: unknown }>;
}

export interface PdfLibrary {
  open(bytes: ArrayBuffer): { promise: Promise<PdfFile>; destroy(): Promise<void> };
  /** Opens and draws a form only Adobe Reader shows (dynamic XFA). Without it the viewer says to open it in Adobe. */
  forms?: FormPages;
}

export interface FormPages {
  /** As `open`, with the form's own pages in place of the one that says "Please wait". */
  open(bytes: ArrayBuffer): { promise: Promise<PdfFile>; destroy(): Promise<void> };
  /** Puts one page in `box` at its natural size. ⚠ Never run the form's scripts. */
  draw(page: PdfPage, box: HTMLElement): Promise<void>;
}

let load: (() => Promise<PdfLibrary>) | null = null;

/** Said once by the product, before a document is shown. Without it a PDF is left to the browser's own viewer. */
export function providePdfLibrary(loader: (() => Promise<PdfLibrary>) | null): void {
  load = loader;
}

export function pdfLibrary(): (() => Promise<PdfLibrary>) | null {
  return load;
}

/** The words of a page, in reading order, for a screen reader and for find-in-page. */
export async function pageText(page: PdfPage): Promise<string> {
  const { items } = await page.getTextContent();
  return items.map((i) => (i.str ?? '') + (i.hasEOL ? '\n' : ' ')).join('').replace(/ +/g, ' ').trim();
}

/**
 * A government form whose fields only Adobe Reader draws (dynamic XFA): every other reader gets one page saying "Please
 * wait... If this message is not eventually replaced", or that the document "requires Adobe Reader 8 or higher". A
 * flattened or static copy of the same form has real pages.
 */
export async function needsAdobe(file: PdfFile, first: string): Promise<boolean> {
  if (!/adobe/i.test(first) || !/please wait|requires adobe|pdf_forms_configure/i.test(first)) return false;
  const { info } = await file.getMetadata().catch(() => ({ info: undefined }));
  return file.numPages === 1 || (info as { IsXFAPresent?: boolean } | undefined)?.IsXFAPresent === true;
}
