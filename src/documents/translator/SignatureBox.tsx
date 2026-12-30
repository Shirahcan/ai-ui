import { useState } from 'react';
import type { Answer, Mark } from '../../fillable/types';
import { useSignaturePad } from '../../fillable/useSignaturePad';
import { aiVar } from '../../theme';
import { Pill, TextButton } from '../parts';
import { Needed, TextBox } from './bits';
import { useTranslationPackWords } from './words';

export const isMark = (a: Answer | undefined): a is Mark => typeof a === 'object' && a !== null && ('typed' in a || 'image' in a);

/** A signature, typed or drawn. Nothing is signed for anybody: it takes their own typing, drawing or press. */
export function SignatureBox({ label, needed = false, value, name, disabled, onChange }: { label: string; needed?: boolean; value: Answer | undefined; name: string; disabled?: boolean; onChange: (mark: Mark | null) => void }) {
  const { words } = useTranslationPackWords();
  const drawn = isMark(value) && 'image' in value ? value.image : null;
  const typed = isMark(value) && 'typed' in value ? value.typed : '';
  const [way, setWay] = useState<'type' | 'draw'>(drawn ? 'draw' : 'type');
  const pad = useSignaturePad();
  const { onPointerUp, ...canvas } = pad.canvasProps;
  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="text-sm font-medium text-slate-800">{label}{needed && <Needed />}</legend>
      <div role="radiogroup" aria-label={words.signHow} className="flex gap-2">
        <Pill role="radio" aria-checked={way === 'type'} filled={way === 'type'} onClick={() => setWay('type')}>{words.typeIt}</Pill>
        <Pill role="radio" aria-checked={way === 'draw'} filled={way === 'draw'} onClick={() => setWay('draw')}>{words.drawIt}</Pill>
      </div>
      {way === 'type' ? (
        <>
          <TextBox aria-label={label} required={needed} maxLength={120} autoComplete="off" value={typed} onChange={(e) => onChange(e.target.value.trim() === '' ? null : { typed: e.target.value })} />
          {!typed && name.trim() !== '' && <TextButton onClick={() => onChange({ typed: name.trim() })}>{words.signAs(name.trim())}</TextButton>}
        </>
      ) : (
        <>
          <div className="relative">
            <canvas {...canvas} aria-label={words.drawHere} className="h-36 w-full rounded-2xl border bg-white" style={{ ...canvas.style, borderColor: aiVar('--ai-border') }}
              onPointerUp={(e) => { onPointerUp(e); const mark = pad.take(); if (mark) onChange(mark); }} />
            {pad.empty && drawn && <img src={`data:image/png;base64,${drawn}`} alt={words.drawn} className="pointer-events-none absolute inset-2 h-[calc(100%-1rem)] w-[calc(100%-1rem)] object-contain" />}
            {pad.empty && !drawn && <span aria-hidden="true" className="pointer-events-none absolute inset-x-6 bottom-8 border-b border-slate-300 pb-1 text-xs text-slate-500">{words.drawHere}</span>}
          </div>
          <TextButton disabled={pad.empty && !drawn} onClick={() => { pad.clear(); onChange(null); }}>{words.startAgain}</TextButton>
        </>
      )}
    </fieldset>
  );
}
