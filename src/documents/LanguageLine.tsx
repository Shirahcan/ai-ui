import { useState } from 'react';
import { LanguageSelect, Pill, TextButton } from './parts';
import type { TranslatedDocumentState } from './types';

/** "This document is in French." and, beside it, the way to say otherwise. */
export function LanguageLine({ state, busy, onCorrect }: {
  state: TranslatedDocumentState;
  busy: boolean;
  onCorrect: (code: string) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const known = state.language !== null;
  const asking = open || !known;

  return (
    <div className="space-y-2 text-sm text-slate-700">
      <p className="flex flex-wrap items-center gap-x-2">
        {known
          ? <span>This document is in <strong className="font-semibold text-slate-900">{state.language_name}</strong>{state.language_corrected ? ' (corrected)' : ''}.</span>
          : <span>The language of this document could not be told. Which one is it in?</span>}
        {known && !open && <TextButton onClick={() => setOpen(true)}>Not right?</TextButton>}
      </p>
      {asking && (
        <div className="flex flex-wrap items-center gap-2">
          <LanguageSelect
            aria-label="The language this document is in"
            empty="Choose its language"
            options={state.document_languages.filter((l) => l.code !== state.language)}
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <Pill
            filled
            busy={busy}
            disabled={code === ''}
            onClick={() => void onCorrect(code).then((saved) => {
              if (saved) {
                setOpen(false);
                setCode('');
              }
            })}
          >
            Save language
          </Pill>
          {known && <TextButton onClick={() => setOpen(false)}>Cancel</TextButton>}
        </div>
      )}
    </div>
  );
}
