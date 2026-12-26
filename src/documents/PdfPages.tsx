import { useEffect, useRef, useState, type ReactNode } from 'react';
import { placesOf, type MarkedPlace } from './marks';
import { FormSheet } from './FormSheet';
import { needsAdobe, pageText, type FormPages, type PdfFile, type PdfLibrary, type PdfPage } from './pdf';
import { Spinner } from './parts';
import { bytesOf } from './saveFile';
import { useDocumentWords } from './words';

/** Safari on a phone draws nothing at all on a canvas larger than this. */
const MOST_PIXELS = 16_000_000;

export type WhyNot = 'adobe' | 'password' | 'damaged';

interface PdfPagesProps {
  bytes: Blob;
  name: string;
  library: () => Promise<PdfLibrary>;
  /** 1 is the width of the box. */
  zoom: number;
  /** Each page's size in points, when the caller knows them: then a page far down stands where it will stay. */
  sizes?: { width: number; height: number }[];
  /** Drawn over a page (counted from 0) once it is there. Place it in percentages, and any zoom lines up. */
  over?: (page: number) => ReactNode;
  /** Open at this page, counted from 1, with these words marked on it. */
  open?: { page: number; words: string[] };
  /** Draw a form only Adobe Reader shows, where the library can ({@link PdfLibrary.forms}). */
  drawForms?: boolean;
  onPages?: (count: number) => void;
  /** It is such a form, and it is being drawn. */
  onForm?: () => void;
  onCannot: (why: WhyNot, error?: unknown) => void;
}

/** Every page, drawn by us: the same on a phone, and whatever the browser is set to do with a PDF. */
export function PdfPages({ bytes, name, library, zoom, sizes, over, open, drawForms = false, onPages, onForm, onCannot }: PdfPagesProps) {
  const { words: said } = useDocumentWords();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [file, setFile] = useState<{ of: Blob; pdf: PdfFile; forms?: FormPages } | null>(null);
  const say = useRef({ onPages, onForm, onCannot });
  useEffect(() => {
    say.current = { onPages, onForm, onCannot };
  });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  useEffect(() => {
    let gone = false;
    let opening: ReturnType<PdfLibrary['open']> | null = null;
    void (async () => {
      try {
        const [pdfjs, data] = await Promise.all([library(), bytesOf(bytes)]);
        if (gone) return;
        opening = pdfjs.open(data);
        const pdf = await opening.promise;
        const first = await pdf.getPage(1);
        const words = await pageText(first).catch(() => '');
        if (gone) return;
        if (await needsAdobe(pdf, words)) {
          const forms = drawForms ? pdfjs.forms : undefined;
          if (!forms) {
            say.current.onCannot('adobe');
            return;
          }
          const again = await bytesOf(bytes);   // the first opening took its bytes with it
          if (gone) return;
          void opening.destroy().catch(() => {});
          opening = forms.open(again);
          // A form that cannot be drawn is still a form: open it in Adobe, never "damaged".
          const form = await opening.promise.catch(() => null);
          if (gone) return;
          if (!form) {
            say.current.onCannot('adobe');
            return;
          }
          setFile({ of: bytes, pdf: form, forms });
          say.current.onPages?.(form.numPages);
          say.current.onForm?.();
          return;
        }
        setFile({ of: bytes, pdf });
        say.current.onPages?.(pdf.numPages);
      } catch (error) {
        if (!gone) say.current.onCannot((error as Error | null)?.name === 'PasswordException' ? 'password' : 'damaged', error);
      }
    })();
    return () => {
      gone = true;
      void opening?.destroy().catch(() => {});
    };
  }, [bytes, library, drawForms]);

  const pdf = file?.of === bytes ? file.pdf : null;
  const found = useOpenedAt(pdf, open);
  const ready = pdf !== null && width > 0;
  useEffect(() => {
    if (!ready || !found) return;
    const sheet = box.current?.querySelector(`[data-page="${found.page}"]`);
    const mark = sheet?.querySelector('[data-marked]');
    (mark ?? sheet)?.scrollIntoView?.({ block: mark ? 'center' : 'start', inline: 'nearest' });
  }, [ready, found]);

  return (
    <div ref={box} className="w-full">
      {pdf && width > 0
        ? Array.from({ length: pdf.numPages }, (_, i) => <Page key={i} pdf={pdf} forms={file?.forms} number={i + 1} name={name} width={Math.floor(width * zoom)} size={sizes?.[i] ?? found?.sizes[i]} marks={found?.page === i + 1 ? found.marks : undefined} over={over?.(i)} />)
        : <div role="status" aria-label={said.openingDocument} className="flex min-h-[320px] items-center justify-center text-slate-500"><Spinner /></div>}
    </div>
  );
}

interface OpenedAt {
  page: number;
  /** Of the pages up to it: a wide page above it, not drawn yet, would otherwise push it away once it is. */
  sizes: { width: number; height: number }[];
  marks: MarkedPlace[];
}

/** Where to open, once everything needed to stay there is known. */
function useOpenedAt(pdf: PdfFile | null, open?: { page: number; words: string[] }): OpenedAt | null {
  const [at, setAt] = useState<{ of: PdfFile; asked: string; is: OpenedAt } | null>(null);
  const asked = open ? JSON.stringify([open.page, open.words]) : null;
  useEffect(() => {
    if (!pdf || asked === null) return;
    let gone = false;
    const [wanted, words] = JSON.parse(asked) as [number, string[]];
    const page = Math.min(Math.max(1, Math.round(wanted)), pdf.numPages);
    void (async () => {
      const before = await Promise.all(Array.from({ length: page }, (_, i) => pdf.getPage(i + 1)));
      const sizes = before.map((p) => p.getViewport({ scale: 1 })).map(({ width, height }) => ({ width, height }));
      const marks = await placesOf(before[page - 1]!, words).catch(() => []);
      if (!gone) setAt({ of: pdf, asked, is: { page, sizes, marks } });
    })().catch(() => {});   // it opens at the first page, as it would have
    return () => {
      gone = true;
    };
  }, [pdf, asked]);
  return at && at.of === pdf && at.asked === asked ? at.is : null;
}

/** One page, drawn when it comes near the screen: a 200 page file opens as fast as a letter. */
function Page({ pdf, forms, number, name, width, size, marks, over }: { pdf: PdfFile; forms?: FormPages; number: number; name: string; width: number; size?: { width: number; height: number }; marks?: MarkedPlace[]; over?: ReactNode }) {
  const { words: said } = useDocumentWords();
  const holder = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(number === 1);
  const [page, setPage] = useState<PdfPage | null>(null);
  const [words, setWords] = useState('');

  useEffect(() => {
    const el = holder.current;
    if (near || !el) return;
    if (typeof IntersectionObserver === 'undefined') {
      const soon = setTimeout(() => setNear(true), 0);
      return () => clearTimeout(soon);
    }
    const watch = new IntersectionObserver((seen) => {
      if (seen.some((s) => s.isIntersecting)) setNear(true);
    }, { rootMargin: '1200px 0px' });
    watch.observe(el);
    return () => watch.disconnect();
  }, [near]);

  useEffect(() => {
    if (!near) return;
    let gone = false;
    void pdf.getPage(number).then(async (p) => {
      if (gone) return;
      setPage(p);
      if (forms) return;   // its words are on the page itself, not in a picture
      const text = await pageText(p).catch(() => '');
      if (!gone) setWords(text);
    }, () => {});
    return () => {
      gone = true;
    };
  }, [near, pdf, forms, number]);

  const natural = page?.getViewport({ scale: 1 });
  const scale = natural ? width / natural.width : 1;
  // A letter page until this one is known, so the scroll bar barely moves.
  const height = natural ? Math.round(natural.height * scale) : Math.round(width * (size ? size.height / size.width : 1.294));

  useEffect(() => {
    const el = canvas.current;
    if (!page || !el || width < 1) return;
    const size = page.getViewport({ scale });
    const sharp = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(MOST_PIXELS / (size.width * size.height)));
    // Drawn aside and copied over whole: PDF.js refuses two draws on one canvas, and a zoom never flashes white.
    const aside = document.createElement('canvas');
    aside.width = Math.floor(size.width * sharp);
    aside.height = Math.floor(size.height * sharp);
    const drawing = page.render({ canvas: aside, viewport: size, transform: sharp === 1 ? undefined : [sharp, 0, 0, sharp, 0, 0] });
    let gone = false;
    drawing.promise.then(() => {
      if (gone) return;
      el.width = aside.width;
      el.height = aside.height;
      el.getContext('2d')?.drawImage(aside, 0, 0);
    }, () => {});   // cancelled by the next draw
    return () => {
      gone = true;
      drawing.cancel();
    };
  }, [page, scale, width]);

  return (
    <div ref={holder} data-page={number} className="relative mx-auto mb-3 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm last:mb-0" style={{ width, height }}>
      {forms
        ? <div role="group" aria-label={said.pageOf(name, number, pdf.numPages)}>{page && <FormSheet page={page} form={forms} scale={scale} />}</div>
        : <canvas ref={canvas} role="img" aria-label={said.pageOf(name, number, pdf.numPages)} className="block h-full w-full" />}
      {marks?.map((m, i) => (
        <span key={i} data-marked aria-hidden="true" className="pointer-events-none absolute rounded-sm bg-yellow-300/50 outline outline-1 outline-yellow-600" style={{ left: `${m.left * 100}%`, top: `${m.top * 100}%`, width: `${m.width * 100}%`, height: `${m.height * 100}%`, mixBlendMode: 'multiply' }} />
      ))}
      {page && over}
      {words !== '' && <p className="sr-only">{words}</p>}
    </div>
  );
}
