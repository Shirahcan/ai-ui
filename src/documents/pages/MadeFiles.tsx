import { useEffect, useRef, useState, type ReactNode } from 'react';
import { DocumentView } from '../DocumentView';
import { Note, Pill, Spinner, TextButton } from '../parts';
import { saveFile } from '../saveFile';
import type { MadePdf, PageToolsApi } from './api';
import { sizeSaid } from './files';
import { PutPdf, usePdfPlaces, type PdfPlaces, type PdfPlacesLabels } from './places';

interface MadeFilesProps {
  made: MadePdf[];
  api: PageToolsApi;
  actionsFor?: (made: MadePdf) => ReactNode;
  places?: PdfPlaces;
  placesLabels: PdfPlacesLabels;
  /** The places already given a file from this screen; it outlives going back to the pages. */
  given: Set<string>;
  onBack: () => void;
  onError: (error: unknown) => void;
}

/** The finished PDFs: look at each, save it, or go back and change the pages, which are still as they were. */
export function MadeFiles({ made, api, actionsFor, places, placesLabels, given, onBack, onError }: MadeFilesProps) {
  const going = usePdfPlaces(made, places, given, onError, placesLabels);
  const [open, setOpen] = useState(0);
  const [files, setFiles] = useState<Record<number, Blob | 'failed'>>({});
  const heading = useRef<HTMLHeadingElement>(null);
  const asked = useRef(new Set<number>());
  const now = useRef({ api, onError });
  useEffect(() => {
    now.current = { api, onError };
  });
  useEffect(() => heading.current?.focus(), []);

  const fetch = useRef(async (which: MadePdf) => {
    try {
      const file = await now.current.api.open(which);
      setFiles((f) => ({ ...f, [which.output]: file }));
      return file;
    } catch (error) {
      asked.current.delete(which.output);
      setFiles((f) => ({ ...f, [which.output]: 'failed' }));
      now.current.onError(error);
      return null;
    }
  });
  const shown = made[open];
  useEffect(() => {
    if (!shown || asked.current.has(shown.output)) return;
    asked.current.add(shown.output);
    void fetch.current(shown);
  }, [shown]);

  const save = async (which: MadePdf) => {
    const there = files[which.output];
    const file = there instanceof Blob ? there : await fetch.current(which);
    if (file) saveFile(file, `${which.name || 'document'}.pdf`);
  };
  const file = shown ? files[shown.output] : undefined;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h3 ref={heading} tabIndex={-1} className="m-0 mr-auto text-base font-semibold text-slate-900 outline-none">{made.length === 1 ? 'Your PDF is ready' : `Your ${made.length} PDFs are ready`}</h3>
        <Pill onClick={onBack}>Change the pages</Pill>
        {made.length > 1 && <Pill filled={!places} onClick={() => void made.reduce((before, m) => before.then(() => save(m)), Promise.resolve())}>Download all</Pill>}
        {going.ready.length > 1 && <Pill filled busy={going.adding} onClick={() => void going.putAll()}>{placesLabels.addAll(going.ready.length)}</Pill>}
      </div>
      <ul className="m-0 list-none divide-y divide-slate-100 rounded-[1.5rem] border border-slate-200 bg-white/70 p-0">
        {made.map((m, i) => (
          <li key={m.output} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-5">
            <div className="min-w-0 flex-1 basis-full sm:basis-56">
              <p className="m-0 truncate text-sm font-semibold text-slate-900">{m.name || 'document'}.pdf</p>
              <p className="m-0 text-sm text-slate-600">{m.pages === 1 ? '1 page' : `${m.pages} pages`}, {sizeSaid(m.bytes)}</p>
              {!m.fits && <p className="m-0 text-sm font-medium text-amber-800">Still over the size you chose. Any smaller and it could not be read: split it into two instead.</p>}
            </div>
            {made.length > 1 && <Pill aria-pressed={i === open} onClick={() => setOpen(i)}>Look</Pill>}
            {actionsFor?.(m)}
            <Pill filled={made.length === 1 && !places} onClick={() => void save(m)}>Download</Pill>
            {places && <PutPdf made={m} places={places} state={going} labels={placesLabels} />}
          </li>
        ))}
      </ul>
      {shown && (
        <section aria-label={`${shown.name}.pdf`} className="flex h-[70vh] min-h-[320px] flex-col rounded-[2rem] border border-slate-200 bg-white/70 p-4">
          {file instanceof Blob
            ? <DocumentView key={shown.output} file={file} name={`${shown.name}.pdf`} />
            : file === 'failed'
              ? <Note tone="bad" role="alert">This PDF could not be opened just now. <TextButton onClick={() => void fetch.current(shown)}>Try again</TextButton></Note>
              : <div role="status" aria-label="Opening the PDF" className="flex flex-1 items-center justify-center text-slate-500"><Spinner /></div>}
        </section>
      )}
    </div>
  );
}
