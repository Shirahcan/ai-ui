import { needsAdobe, pageText, pdfLibrary, type PdfFile } from '../pdf';
import { bytesOf } from '../saveFile';

/** What ai-service takes in one go. */
export const MOST_FILES = 20;
export const MOST_EACH = 15 * 1024 * 1024;
export const MOST_TOGETHER = 40 * 1024 * 1024;
export const MOST_PAGES = 400;

const THUMB = 640;

/** One opened copy of a file: its pages as pictures, drawn once each and kept. */
export interface Source {
  file: File;
  pages: number;
  /** A picture of the page, or null when a browser cannot draw it (an iPhone photo, before it is tidied). */
  picture(page: number): Promise<string | null>;
  close(): void;
}

export interface BroughtFile {
  key: string;
  name: string;
  /** As it was brought. */
  original: Source;
  /** A photo made a clean page; null until it is, and when it could not be. */
  clean: Source | null;
  tidying: boolean;
  /** The person's choice for a photo that has both. */
  useClean: boolean;
}

export const inUse = (f: BroughtFile): Source => (f.clean && f.useClean ? f.clean : f.original);

/** What to say when a file cannot be used. Thrown by {@link openFile}. */
export class CannotUse extends Error {}

const isPdf = (head: string) => head.includes('%PDF-');
const PHOTO = /\.(jpe?g|png|webp|heic|heif)$/i;

/** What a product takes in one go, when that is less than ai-service does (1.231). */
export interface PageToolsMost { files: number; mb: number }

/** Never more than ai-service takes, whatever a product says. */
export const mostOf = (most?: PageToolsMost): PageToolsMost => ({
  files: Math.max(1, Math.min(MOST_FILES, most?.files ?? MOST_FILES)),
  mb: Math.max(1, Math.min(MOST_EACH / 1024 / 1024, most?.mb ?? MOST_EACH / 1024 / 1024)),
});

export async function openFile(file: File, mb = MOST_EACH / 1024 / 1024): Promise<{ source: Source; photo: boolean }> {
  if (file.size > mb * 1024 * 1024) throw new CannotUse(`${file.name} is over ${mb} MB. Make it smaller first, or bring its pages in two files.`);
  const head = new TextDecoder('latin1').decode(new Uint8Array(await bytesOf(file.slice(0, 1024)).catch(() => new ArrayBuffer(0))));
  if (isPdf(head)) return { source: await openPdf(file), photo: false };
  if (/^image\/(jpeg|png|webp|hei[cf])$/.test(file.type) || PHOTO.test(file.name)) return { source: openPhoto(file), photo: true };
  throw new CannotUse(`${file.name} is not a PDF or a photo. Turn it into a PDF first, then bring it here.`);
}

function openPhoto(file: File): Source {
  const url = URL.createObjectURL(file);
  let drawn: Promise<string | null> | null = null;
  return {
    file,
    pages: 1,
    picture: () => (drawn ??= new Promise((done) => {
      const img = new Image();
      img.onload = () => done(url);
      img.onerror = () => done(null);
      img.src = url;
    })),
    close: () => URL.revokeObjectURL(url),
  };
}

export async function openPdf(file: File): Promise<Source> {
  const library = pdfLibrary();
  if (!library) throw new CannotUse('PDFs cannot be shown on this page.');
  const opening = (await library()).open(await bytesOf(file));
  let pdf: PdfFile;
  try {
    pdf = await opening.promise;
    if (await needsAdobe(pdf, await pageText(await pdf.getPage(1)).catch(() => ''))) {
      throw new CannotUse(`${file.name} is a fillable government form that only Adobe Reader can open. Print it to a PDF there, then bring that copy.`);
    }
  } catch (error) {
    void opening.destroy().catch(() => {});
    if (error instanceof CannotUse) throw error;
    throw new CannotUse((error as Error | null)?.name === 'PasswordException'
      ? `${file.name} is locked with a password. Open it, save a copy without the password, and bring that.`
      : `${file.name} could not be opened; it may be damaged.`);
  }
  const drawn = new Map<number, Promise<string | null>>();
  return {
    file,
    pages: pdf.numPages,
    picture(page) {
      let picture = drawn.get(page);
      if (!picture) drawn.set(page, (picture = draw(pdf, page).catch(() => null)));
      return picture;
    },
    close: () => void opening.destroy().catch(() => {}),
  };
}

async function draw(pdf: PdfFile, number: number): Promise<string | null> {
  const page = await pdf.getPage(number);
  const natural = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: THUMB / Math.max(natural.width, natural.height) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return canvas.toDataURL('image/jpeg', 0.8);
}

export function sizeSaid(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
