import { useContext, useMemo, useRef, useState, type DragEvent } from 'react';
import { aiVar } from '../theme';
import type { CompareSide, CompareState } from './compare';
import { useCompareLabels, type CompareLabels } from './compareLabels';
import { comparisonApi, type CompareRequests } from './comparisonApi';
import { CompareView } from './CompareView';
import { Note, Pill } from './parts';
import { DocumentLocaleContext, type DocumentLocale } from './words';

export interface CompareToolProps {
  /** Where ai-client's `CompareRoutes` are mounted. */
  path: string;
  /** ⚠ Keep its identity between renders. */
  requests: CompareRequests;
  /** The comparison being read. Keep it in the address, and a person can leave and come back. */
  current: string | null;
  onCurrent: (id: string | null) => void;
  /** The language of the screen, and of the explanations. */
  locale?: DocumentLocale;
  labels?: Partial<CompareLabels>;
  onError?: (error: unknown) => void;
}

const MOST = 15 * 1024 * 1024;
const TAKES = '.pdf,.doc,.docx,.odt,.rtf,.txt,image/jpeg,image/png,image/webp';

/** Two files a person brings, and what changed between them (1.203). */
export function CompareTool({ locale, ...props }: CompareToolProps) {
  const around = useContext(DocumentLocaleContext);
  return <DocumentLocaleContext.Provider value={locale ?? around}><Tool {...props} /></DocumentLocaleContext.Provider>;
}

function Tool({ path, requests, current, onCurrent, labels, onError }: Omit<CompareToolProps, 'locale'>) {
  const says = useCompareLabels(labels);
  const api = useMemo(() => (current ? comparisonApi(path, current, requests) : null), [path, current, requests]);
  if (!api) return <TwoFiles path={path} requests={requests} onCurrent={onCurrent} says={says} onError={onError} />;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div><Pill onClick={() => onCurrent(null)}>{says.startOver}</Pill></div>
      <CompareView key={current} api={api} labels={labels} onError={onError} />
    </div>
  );
}

function TwoFiles({ path, requests, onCurrent, says, onError }: Pick<CompareToolProps, 'path' | 'requests' | 'onCurrent' | 'onError'> & { says: CompareLabels }) {
  const locale = useContext(DocumentLocaleContext);
  const [files, setFiles] = useState<Record<CompareSide, File | null>>({ before: null, after: null });
  const [wrong, setWrong] = useState<Partial<Record<CompareSide, string>>>({});
  const [sending, setSending] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const take = (side: CompareSide, file: File | undefined) => {
    if (!file) return;
    const big = file.size > MOST;
    setWrong((w) => ({ ...w, [side]: big ? says.tooBig : undefined }));
    setFiles((f) => ({ ...f, [side]: big ? null : file }));
    setRefused(null);
  };
  const send = async () => {
    if (!files.before || !files.after) return;
    setSending(true);
    setRefused(null);
    const form = new FormData();
    form.append('before', files.before);
    form.append('after', files.after);
    form.append('language', locale === 'fr' ? 'French' : 'English');
    try {
      onCurrent(((await requests.upload(path, form)) as CompareState).id);
    } catch (e) {
      setRefused((e as { message?: string }).message || says.notSent);
      onError?.(e);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {(['before', 'after'] as const).map((side) => (
          <FileSpot key={side} title={says[side]} file={files[side]} wrong={wrong[side]} disabled={sending} says={says} onFile={(f) => take(side, f)} />
        ))}
      </div>
      <p className="m-0 text-xs text-slate-500">{says.kinds}</p>
      {refused && <Note tone="bad" role="alert">{refused}</Note>}
      <div className="flex flex-wrap items-center gap-2">
        <Pill filled busy={sending} disabled={!files.before || !files.after} onClick={() => void send()}>{sending ? says.sending : says.compare}</Pill>
        {(files.before || files.after) && (
          <Pill disabled={sending} onClick={() => { setFiles((f) => ({ before: f.after, after: f.before })); setWrong({}); }}>{says.swap}</Pill>
        )}
      </div>
    </div>
  );
}

function FileSpot({ title, file, wrong, disabled, says, onFile }: { title: string; file: File | null; wrong?: string; disabled: boolean; says: CompareLabels; onFile: (file: File | undefined) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const drop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (!disabled) onFile(e.dataTransfer.files[0]);
  };
  return (
    <div
      role="group"
      aria-label={title}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={drop}
      className={`flex min-h-[148px] min-w-0 flex-col items-start justify-center gap-2 rounded-2xl border-2 border-dashed p-4 ${over ? 'bg-slate-100' : 'bg-white'}`}
      style={{ borderColor: over ? aiVar('--ai-accent') : aiVar('--ai-border') }}
    >
      <p className="m-0 text-sm font-semibold text-slate-900">{title}</p>
      {file && <p className="m-0 w-full truncate text-sm text-slate-700" title={file.name}>{file.name}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <Pill disabled={disabled} aria-label={`${title}: ${file ? says.chooseAnother : says.choose}`} onClick={() => input.current?.click()}>{file ? says.chooseAnother : says.choose}</Pill>
        {!file && <span className="hidden text-xs text-slate-500 sm:inline">{says.drop}</span>}
      </div>
      {wrong && <p role="alert" className="m-0 text-sm text-red-700">{wrong}</p>}
      {/* Emptied after each choice, so the same file can be chosen again. */}
      <input ref={input} type="file" accept={TAKES} hidden aria-label={title} onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}
