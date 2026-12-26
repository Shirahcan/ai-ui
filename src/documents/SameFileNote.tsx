/** Another place holding exactly the same file, as ai-client's `DocumentFingerprints::same()` found and the product named. */
export interface SameFilePlace {
  /** What the file was sent for there: "Bank statement". */
  label: string;
  /** The same request as the file shown: it was sent twice to one place. */
  here?: boolean;
  /** The list it is on, when that is not the list being read: "Documents for Sam". */
  list?: string | null;
}

export interface SameFileNoteProps {
  places: SameFilePlace[];
  /** Name the file, where the note is not drawn right under it. */
  fileName?: string;
  /** Your own words for each sentence. */
  labels?: Partial<typeof WORDS>;
  className?: string;
}

const WORDS = {
  twiceHere: (file?: string) => `${file ? `“${file}”` : 'This file'} is here more than once. You can remove the extra one.`,
  also: (where: string, file?: string) => `${file ? `“${file}”` : 'The same file'} is also under ${where}. That is fine if it answers both.`,
  on: (place: string, list: string) => `${place} (${list})`,
  more: (n: number) => `${n} more`,
};

/** Named in full up to here; a file sent everywhere does not become a paragraph. */
const NAMED = 3;

/**
 * "The same file is also under Bank statement." A quiet line under a file, never an error: one file may rightly answer
 * two requests, so it says what is there and leaves the choice. Draws nothing without a twin.
 */
export function SameFileNote({ places, fileName, labels, className = '' }: SameFileNoteProps) {
  const words = { ...WORDS, ...labels };
  const elsewhere = [...new Set(places.filter((p) => !p.here).map((p) => {
    const named = `“${p.label}”`;
    return p.list ? words.on(named, p.list) : named;
  }))];
  const lines = [
    ...(places.some((p) => p.here) ? [words.twiceHere(fileName)] : []),
    ...(elsewhere.length > 0 ? [words.also(joined(elsewhere, words.more), fileName)] : []),
  ];
  if (lines.length === 0) return null;

  return (
    <div role="note" className={`flex items-start gap-1.5 text-xs text-slate-600 ${className}`}>
      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mt-0.5 h-3 w-3 shrink-0">
        <rect x="9" y="9" width="12" height="12" rx="2" />
        <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
      </svg>
      <div className="min-w-0 space-y-0.5 break-words">
        {lines.map((line) => <p key={line}>{line}</p>)}
      </div>
    </div>
  );
}

/** "A", "A and B", "A, B and C", "A, B, C and 2 more". */
function joined(names: string[], more: (n: number) => string): string {
  const shown = names.length > NAMED + 1 ? [...names.slice(0, NAMED), more(names.length - NAMED)] : names;
  return shown.length < 2 ? shown.join('') : `${shown.slice(0, -1).join(', ')} and ${shown.slice(-1).join('')}`;
}
