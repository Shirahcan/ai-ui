import { useState } from 'react';
import { Note } from '../parts';
import { Choice, Field } from '../translator/bits';
import type { BulkBlank, BulkFrom } from './api';
import { Card, OneBlank, Pick, words } from './bits';
import type { BulkStepProps } from './BulkPeople';
import { BULK_LETTER_LABELS, type BulkLetterLabels } from './words';

/** What each blank says and where it comes from (1.220.0). A match read from the headings is only a proposal. */
export function BulkMatch({ letter, work, labels }: BulkStepProps) {
  const say = { ...BULK_LETTER_LABELS, ...labels };
  const columns = letter.sheet?.columns ?? [];
  const used = new Set([letter.name, letter.email, ...letter.blanks.map((b) => (b.from && 'columns' in b.from ? b.from : null))].flatMap((from) => from?.columns ?? []));
  const asks = columns.map((c, n) => ({ c, n })).filter(({ c, n }) => used.has(n) && (c.ask_order || letter.dates[n]));

  return (
    <div className="space-y-4">
      {asks.map(({ c, n }) => (
        <fieldset key={n} className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3">
          <legend className="sr-only">{say.order(c.title, c.example)}</legend>
          <p aria-hidden="true" className="mb-2 text-sm font-medium text-amber-900">{say.order(c.title, c.example)}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {(['dmy', 'mdy'] as const).map((o) => <Choice key={o} type="radio" name={`order-${n}`} checked={letter.dates[n] === o} onChange={() => void work.keep({ dates: { [n]: o } })}>{say[o]}</Choice>)}
          </div>
        </fieldset>
      ))}
      {/* Two beside each other only where a whole choice can be read: beside a menu a tablet has room for one (1.229.2). */}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-3">
        {letter.source === 'sheet' && ([['name', say.theirName], ['email', say.theirEmail]] as const).map(([key, called]) => (
          <Card key={key} bad={letter[key] === null}>
            <Field label={called} help={sampleOf(letter[key]?.columns, columns, say)}>
              {(f) => <ColumnPick {...f} columns={columns} picked={letter[key]?.columns} say={say} onPick={(cols) => void work.keep({ [key]: cols && { columns: cols } })} />}
            </Field>
          </Card>
        ))}
        {letter.blanks.map((blank) => <Source key={blank.id} blank={blank} letter={letter} work={work} say={say} />)}
      </div>
      {work.wrong && Object.keys(work.faults).length === 0 && <Note tone="bad" role="alert">{work.wrong}</Note>}
    </div>
  );
}

const sampleOf = (picked: number[] | undefined, columns: { title: string; example: string }[], say: BulkLetterLabels) => {
  const cells = (picked ?? []).map((n) => columns[n]?.example ?? '').filter(Boolean).join(' ');
  return cells ? say.example(cells) : undefined;
};

function ColumnPick({ columns, picked, say, onPick, ...f }: { columns: { title: string }[]; picked?: number[]; say: BulkLetterLabels; onPick: (columns: number[] | null) => void; id: string }) {
  return (
    <Pick {...f} value={picked?.join('+') ?? ''} onChange={(e) => onPick(e.target.value === '' ? null : e.target.value.split('+').map(Number))}>
      <option value="">{say.chooseOne}</option>
      {picked && picked.length > 1 && <option value={picked.join('+')}>{say.columns(picked.map((n) => columns[n]?.title ?? ''))}</option>}
      {columns.map((c, n) => <option key={n} value={String(n)}>{say.column(c.title)}</option>)}
    </Pick>
  );
}

function Source({ blank, letter, work, say }: { blank: BulkBlank; letter: BulkStepProps['letter']; work: BulkStepProps['work']; say: BulkLetterLabels }) {
  // "The same for everybody" is chosen before there is anything to save.
  const [same, setSame] = useState(false);
  const { from } = blank;
  const columns = letter.sheet?.columns ?? [];
  const picked = from && 'columns' in from ? from.columns : undefined;
  const is = same || (from && 'same' in from) ? 'same' : from && 'each' in from ? 'each' : picked ? picked.join('+') : '';
  const known = words(blank.known, say);
  const nowhere = is === '' && known === '' && letter.source !== 'people';
  const keep = (to: BulkFrom) => work.keep({ from: { [blank.id]: to } });
  const called = blank.group_label || blank.group ? `${blank.group_label || blank.group}: ${blank.label}` : blank.label;
  const help = picked && 'sure' in (from ?? {}) && (from as { sure?: string }).sure !== 'yes' && (from as { sure?: string }).sure !== undefined
    ? `${say.notSure} ${sampleOf(picked, columns, say) ?? ''}`.trim() : sampleOf(picked, columns, say);

  return (
    <Card bad={nowhere && blank.required}>
      <div className="space-y-2">
        <Field label={blank.required ? called : `${called} (${say.optional})`} help={help}>
          {(f) => (
            <Pick {...f} aria-label={say.where(called)} value={is} onChange={(e) => {
              const to = e.target.value;
              setSame(to === 'same');
              if (to === 'same') return;
              void keep(to === '' ? null : to === 'each' ? { each: true } : { columns: to.split('+').map(Number) });
            }}>
              <option value="">{known ? say.known(known) : letter.source === 'people' ? say.knownEach : say.chooseOne}</option>
              {picked && picked.length > 1 && <option value={picked.join('+')}>{say.columns(picked.map((n) => columns[n]?.title ?? ''))}</option>}
              {columns.map((c, n) => <option key={n} value={String(n)}>{say.column(c.title)}</option>)}
              <option value="same">{say.same}</option>
              <option value="each">{say.each}</option>
            </Pick>
          )}
        </Field>
        {is === 'same' && (
          <Field label={say.sameValue(called)} wrong={work.faults[blank.id]}>
            {(f) => <OneBlank {...f} blank={blank} labels={say} value={from && 'same' in from ? from.same : null} onSave={(value) => { void keep({ same: value }).then((ok) => { if (ok) setSame(false); }); }} />}
          </Field>
        )}
      </div>
    </Card>
  );
}
