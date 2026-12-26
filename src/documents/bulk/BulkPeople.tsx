import { useRef, useState } from 'react';
import { Note, Pill, Spinner, TextButton } from '../parts';
import { Choice, TextBox } from '../translator/bits';
import type { BulkDraft } from './api';
import type { BulkLetterWork } from './useBulkLetter';
import { BULK_LETTER_LABELS, type BulkLetterLabels } from './words';

export interface BulkStepProps {
  letter: BulkDraft;
  work: BulkLetterWork;
  labels?: Partial<BulkLetterLabels>;
}

/** Who it goes to (1.220.0): ticked on the product's own list, or the rows of a spreadsheet. */
export function BulkPeople({ letter, work, labels }: BulkStepProps) {
  const say = { ...BULK_LETTER_LABELS, ...labels };
  const file = useRef<HTMLInputElement>(null);
  const [way, setWay] = useState<'people' | 'sheet' | null>(null);
  const [find, setFind] = useState('');
  const [held, setHeld] = useState<{ file: File } | null>(null);
  const now = way ?? letter.source ?? (letter.offered.length > 0 ? 'people' : 'sheet');
  const { sheet } = letter;

  const chosen = letter.source === 'people' ? letter.people.map((p) => p.ref as string) : [];
  const shown = letter.offered.filter((o) => `${o.name} ${o.about ?? ''} ${o.email ?? ''}`.toLowerCase().includes(find.trim().toLowerCase()));
  const choose = (refs: string[]) => {
    const on = new Set(refs);
    void work.keep({ choose: letter.offered.map((o) => o.ref).filter((ref) => on.has(ref)).slice(0, letter.most) });
  };
  const all = shown.length > 0 && shown.every((o) => chosen.includes(o.ref));
  const bring = (brought: File) => { setHeld(null); setWay('sheet'); void work.sheet(brought); };

  return (
    <div className="space-y-4">
      {letter.offered.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          <Choice type="radio" name="bulk-way" checked={now === 'people'} onChange={() => setWay('people')}>{say.fromList}</Choice>
          <Choice type="radio" name="bulk-way" checked={now === 'sheet'} onChange={() => setWay('sheet')}>{say.fromSheet}</Choice>
        </div>
      )}
      {now === 'people' ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            {letter.offered.length > 8 && <div className="min-w-0 flex-1 basis-56"><TextBox type="search" aria-label={say.find} placeholder={say.find} value={find} onChange={(e) => setFind(e.target.value)} /></div>}
            <p role="status" className="text-sm text-slate-600">{say.chosen(chosen.length)}</p>
          </div>
          {letter.offered.length > letter.most && <Note>{say.tooMany(letter.most)}</Note>}
          <div className="max-h-[45vh] space-y-2 overflow-y-auto p-1">
            {shown.length > 1 && <Choice type="checkbox" checked={all} onChange={() => choose(all ? chosen.filter((ref) => !shown.some((o) => o.ref === ref)) : [...chosen, ...shown.map((o) => o.ref)])}>{say.everybody}</Choice>}
            {shown.map((o) => (
              <Choice key={o.ref} type="checkbox" checked={chosen.includes(o.ref)} onChange={(e) => choose(e.target.checked ? [...chosen, o.ref] : chosen.filter((ref) => ref !== o.ref))}>
                <span className="block font-medium">{o.name}</span>
                <span className="block break-words text-xs text-slate-600">{[o.email ?? say.noEmail, o.about].filter(Boolean).join(', ')}</span>
              </Choice>
            ))}
            {shown.length === 0 && <p className="py-4 text-center text-sm text-slate-600">{say.nobody}</p>}
          </div>
        </section>
      ) : (
        <section className="space-y-3">
          {letter.source === 'sheet' && sheet?.status === 'reading' ? (
            <p role="status" aria-busy="true" className="flex items-center gap-2 py-4 text-sm text-slate-700"><Spinner />{say.reading}</p>
          ) : letter.source === 'sheet' && sheet?.status === 'ready' ? (
            <Note role="status"><p className="font-medium">{say.read(letter.people.length, sheet.file)}</p>{sheet.left_out > 0 && <p className="mt-1">{say.leftOut(sheet.left_out, letter.most)}</p>}</Note>
          ) : (
            <div className="space-y-1 text-sm text-slate-700"><p>{say.sheetMeaning}</p><p>{say.sheetAsk}</p></div>
          )}
          {letter.source === 'sheet' && sheet?.status === 'failed' && <Note tone="bad" role="alert">{sheet.problem}</Note>}
          {held ? (
            <Note tone="warn">
              <p>{say.replaces}</p>
              <div className="mt-2 flex flex-wrap gap-3"><Pill filled onClick={() => bring(held.file)}>{say.goOn}</Pill><TextButton onClick={() => setHeld(null)}>{say.keepThem}</TextButton></div>
            </Note>
          ) : (
            <Pill filled={letter.source !== 'sheet' || sheet?.status === 'failed'} busy={work.busy} onClick={() => file.current?.click()}>
              {letter.source === 'sheet' ? say.anotherFile : say.chooseFile}
            </Pill>
          )}
          <input
            ref={file} type="file" className="hidden" aria-label={say.chooseFile} tabIndex={-1}
            accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(e) => {
              const brought = e.target.files?.[0];
              e.target.value = '';
              if (brought) { if (letter.people.length > 0) setHeld({ file: brought }); else bring(brought); }
            }}
          />
        </section>
      )}
      {work.wrong && <Note tone="bad" role="alert">{work.wrong}</Note>}
    </div>
  );
}
