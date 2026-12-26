import { useState } from 'react';
import { LanguageSelect, Pill, TextButton } from './parts';
import type { TranslatedDocumentState } from './types';
import { useDocumentWords } from './words';

/** "This document is in French." and, beside it, the way to say otherwise. */
export function LanguageLine({ state, busy, onCorrect }: {
  state: TranslatedDocumentState;
  busy: boolean;
  onCorrect: (code: string) => Promise<boolean>;
}) {
  const { words, languageName } = useDocumentWords();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const known = state.language !== null;
  const asking = open || !known;

  return (
    <div className="space-y-2 text-sm text-slate-700">
      <p className="flex flex-wrap items-center gap-x-2">
        {known
          ? <span>{words.isIn}<strong className="font-semibold text-slate-900">{languageName(state.language ?? '', state.language_name ?? '')}</strong>{state.language_corrected ? words.corrected : ''}.</span>
          : <span>{words.notTold}</span>}
        {known && !open && <TextButton onClick={() => setOpen(true)}>{words.notRight}</TextButton>}
      </p>
      {asking && (
        <div className="flex flex-wrap items-center gap-2">
          <LanguageSelect
            aria-label={words.itsLanguage}
            empty={words.chooseLanguage}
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
            {words.saveLanguage}
          </Pill>
          {known && <TextButton onClick={() => setOpen(false)}>{words.cancel}</TextButton>}
        </div>
      )}
    </div>
  );
}
