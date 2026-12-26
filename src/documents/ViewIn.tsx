import { useState } from 'react';
import { aiVar } from '../theme';
import { LanguageSelect, Pill } from './parts';
import type { TranslatedDocumentState } from './types';
import { useDocumentWords } from './words';

/** How many of the reader's own languages get a button; the rest are in the list. */
const BUTTONS = 3;

/**
 * "View in": the reader's likely language first, then their others, then every other language in a list.
 *
 * ⚠ A language picked in the LIST starts nothing until its button is pressed: a keyboard moves through a select one
 * language at a time, and each one would be a paid translation.
 */
export function ViewIn({ state, shown, busy, onChoose }: {
  state: TranslatedDocumentState;
  /** The language on screen now, or null while only the original is. */
  shown: string | null;
  busy: boolean;
  onChoose: (code: string) => void;
}) {
  const { words, languageName } = useDocumentWords();
  const [picked, setPicked] = useState('');
  // No language of theirs left (an English reader, an English document): only the list. A button would be a guess, and
  // the first by name is Amharic.
  const buttons = state.languages.filter((l) => l.likely).slice(0, BUTTONS);
  const other = state.languages.find((l) => l.code === shown && !buttons.includes(l));
  if (other) buttons.push(other);
  const rest = state.languages.filter((l) => !buttons.includes(l));
  const pick = rest.find((l) => l.code === picked);

  return (
    <div role="group" aria-label={words.view} className="flex flex-wrap items-center gap-2">
      <span aria-hidden="true" className="mr-1 text-sm" style={{ color: aiVar('--ai-muted') }}>{words.view}</span>
      {buttons.map((l, i) => (
        <Pill
          key={l.code}
          filled={shown === null ? i === 0 : l.code === shown}
          aria-label={words.viewIn(languageName(l.code, l.name))}
          aria-pressed={l.code === shown}
          disabled={busy}
          onClick={() => onChoose(l.code)}
        >
          {languageName(l.code, l.name)}
        </Pill>
      ))}
      {rest.length > 0 && (
        <LanguageSelect aria-label={words.anotherLanguage} empty={words.anotherLanguage} options={rest} value={pick ? picked : ''} onChange={(e) => setPicked(e.target.value)} />
      )}
      {pick && (
        <Pill filled disabled={busy} onClick={() => { onChoose(pick.code); setPicked(''); }}>{words.viewIn(languageName(pick.code, pick.name))}</Pill>
      )}
    </div>
  );
}
