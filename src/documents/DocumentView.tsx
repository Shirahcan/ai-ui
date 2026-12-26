import { useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { aiVar } from '../theme';
import { Note, Spinner } from './parts';
import { pdfLibrary } from './pdf';
import { PdfPages, type WhyNot } from './PdfPages';
import { bytesOf } from './saveFile';
import { DocumentLocaleContext, useDocumentWords, type DocumentLocale } from './words';

export interface DocumentViewProps {
  /** ⚠ Keep its identity between renders: a new Blob is a new document. */
  file: Blob;
  name: string;
  /** Saves the file itself. Offered in the bar, and wherever the file cannot be shown. */
  onDownload?: () => void;
  /** More buttons for the bar, beside the zoom. */
  children?: ReactNode;
  /**
   * Drawn over each page of a PDF, and over a picture as its page 0 (1.207.0). Place it in percentages, and any zoom lines
   * up. Every page's box carries `data-page` (counted from 1). ⚠ Nothing is drawn over text, sound or video.
   */
  over?: (page: number) => ReactNode;
  /** Open a PDF at this page, counted from 1: where a search found something. */
  page?: number;
  /** Words to mark on that page. A scanned page has none to mark: its words are part of the picture. */
  mark?: string[];
  /**
   * Draw a government form that only Adobe Reader shows, with "Preview, not for filing" across it (1.227.0). Needs the
   * library's `forms`; off, or without it, the viewer says to open the form in Adobe.
   */
  drawForms?: boolean;
  /** The language the viewer's own buttons speak. English, or what is around it. */
  locale?: DocumentLocale;
}

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
/** The pictures every browser draws. A HEIC or TIFF photo is saved instead by most of them. */
const PICTURES = /^image\/(png|jpe?g|gif|webp|avif|bmp|svg\+xml)$/;

type Kind = 'pdf' | 'picture' | 'text' | 'media' | 'other';

/** What a file is, by its own first bytes where its type is vague or wrong. */
async function kindOf(file: Blob): Promise<Kind> {
  const type = file.type.toLowerCase().replace(/;.*/, '').trim();
  const bytes = new Uint8Array(await bytesOf(file.slice(0, 1024)).catch(() => new ArrayBuffer(0)));
  const head = new TextDecoder('latin1').decode(bytes);
  if (head.includes('%PDF-') || type === 'application/pdf') return 'pdf';
  if (PICTURES.test(type)) return 'picture';
  if (/^(audio|video)\//.test(type)) return 'media';
  if (type === 'text/plain' || type === 'text/csv' || type === 'text/markdown') return 'text';
  const starts = (...want: number[]) => want.every((b, i) => bytes[i] === b);
  if (starts(0x89, 0x50, 0x4e, 0x47) || starts(0xff, 0xd8, 0xff) || starts(0x47, 0x49, 0x46, 0x38)) return 'picture';
  return starts(0x52, 0x49, 0x46, 0x46) && head.slice(8, 12) === 'WEBP' ? 'picture' : 'other';
}

/**
 * Look at a file: a PDF (or an Office file already laid out as one), a picture, a text file, a recording. Drawn by us, so
 * it never depends on a browser's own PDF viewer: one that has none, or is set to download PDFs, SAVED every "preview"
 * (Portify, 2026-12-25). Anything that cannot be shown says so and offers the download; nothing is ever saved by itself.
 */
export function DocumentView({ locale, ...props }: DocumentViewProps) {
  const around = useContext(DocumentLocaleContext);
  return <DocumentLocaleContext.Provider value={locale ?? around}><Viewer {...props} /></DocumentLocaleContext.Provider>;
}

function Viewer({ file, name, onDownload, over, page, mark, drawForms, children }: Omit<DocumentViewProps, 'locale'>) {
  const { words } = useDocumentWords();
  const [known, setKnown] = useState<{ of: Blob; kind: Kind; text: string; url: string } | null>(null);
  const [cannot, setCannot] = useState<{ of: Blob; why: WhyNot } | null>(null);
  const [form, setForm] = useState<Blob | null>(null);
  const [pages, setPages] = useState(0);
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    let gone = false;
    const url = URL.createObjectURL(file);
    void kindOf(file).then(async (kind) => {
      const text = kind === 'text' ? new TextDecoder().decode(await bytesOf(file.slice(0, 500_000))) : '';
      if (!gone) setKnown({ of: file, kind, text, url });
    });
    return () => {
      gone = true;
      URL.revokeObjectURL(url);
    };
  }, [file]);

  const now = known?.of === file ? known : null;
  const why = cannot?.of === file ? cannot.why : null;
  const refuse = useCallback((w: WhyNot) => setCannot({ of: file, why: w }), [file]);
  const library = pdfLibrary();
  const zoomable = !why && now !== null && ((now.kind === 'pdf' && library !== null) || now.kind === 'picture');
  const step = (by: number) => setZoom((z) => ZOOMS[ZOOMS.indexOf(z) + by] ?? z);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex shrink-0 flex-wrap items-center gap-2 text-sm text-slate-600">
        {zoomable && (
          <div role="group" aria-label={words.zoom} className="inline-flex items-center rounded-full border border-slate-200 bg-white">
            <BarButton label={words.zoomOut} onClick={() => step(-1)} disabled={zoom === ZOOMS[0]}>−</BarButton>
            <button type="button" onClick={() => setZoom(1)} title={words.fitWidth} className="min-h-9 min-w-[3.25rem] text-center text-xs font-medium outline-none focus-visible:ring-2">{Math.round(zoom * 100)}%</button>
            <BarButton label={words.zoomIn} onClick={() => step(1)} disabled={zoom === ZOOMS[ZOOMS.length - 1]}>+</BarButton>
          </div>
        )}
        {zoomable && now.kind === 'pdf' && pages > 0 && <span className="whitespace-nowrap text-xs">{words.pages(pages)}</span>}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {children}
          {onDownload && <Save onClick={onDownload} />}
        </div>
      </div>
      {form === file && !why && <p role="note" className="m-0 shrink-0 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900">{words.formPreview}</p>}
      {/* The pages scroll here, both ways: the bar above stays in reach. */}
      <div tabIndex={0} role="region" aria-label={name} className="min-h-[240px] flex-1 overflow-auto rounded-2xl border border-slate-100 bg-slate-100 p-2 outline-none focus-visible:ring-2 sm:p-3">
        {why || now?.kind === 'other'
          ? <Cannot why={why} onDownload={onDownload} />
          : now === null
            ? <div role="status" aria-label={words.openingDocument} className="flex min-h-[320px] items-center justify-center text-slate-500"><Spinner /></div>
            : now.kind === 'pdf'
              ? library
                ? <PdfPages bytes={file} name={name} library={library} zoom={zoom} over={over} open={page ? { page, words: mark ?? [] } : undefined} drawForms={drawForms} onPages={setPages} onForm={() => setForm(file)} onCannot={refuse} />
                : <iframe src={now.url} title={name} className="h-full min-h-[60vh] w-full rounded-lg bg-white" />
              : now.kind === 'picture'
                ? (
                  <div data-page={1} className="relative mx-auto w-fit" style={{ width: zoom === 1 ? undefined : `${zoom * 100}%`, maxWidth: zoom === 1 ? '100%' : 'none' }}>
                    <img src={now.url} alt={name} onError={() => refuse('damaged')} className="block max-w-full rounded-lg" style={{ width: zoom === 1 ? undefined : '100%' }} />
                    {over?.(0)}
                  </div>
                )
                : now.kind === 'media'
                  ? file.type.startsWith('audio/') ? <audio controls src={now.url} className="w-full" /> : <video controls src={now.url} className="mx-auto max-h-full max-w-full rounded-lg" />
                  : <pre className="m-0 whitespace-pre-wrap break-words rounded-lg bg-white p-4 font-mono text-xs text-slate-800">{now.text}</pre>}
      </div>
    </div>
  );
}

function Cannot({ why, onDownload }: { why: WhyNot | null; onDownload?: () => void }) {
  const { words } = useDocumentWords();
  return (
    <Note>
      <p className="m-0 mb-3">{why ? words[why] : words.cannotShow}</p>
      {onDownload && <Save onClick={onDownload} />}
    </Note>
  );
}

function BarButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled: boolean; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled} className="h-9 w-9 rounded-full text-base outline-none hover:bg-slate-100 focus-visible:ring-2 disabled:opacity-40">{children}</button>
  );
}

function Save({ onClick }: { onClick: () => void }) {
  const { words } = useDocumentWords();
  return (
    <button type="button" onClick={onClick} className="inline-flex min-h-9 items-center whitespace-nowrap rounded-full border border-slate-200 bg-white px-4 text-xs font-semibold outline-none hover:bg-slate-50 focus-visible:ring-2" style={{ color: aiVar('--ai-accent') }}>{words.download}</button>
  );
}
