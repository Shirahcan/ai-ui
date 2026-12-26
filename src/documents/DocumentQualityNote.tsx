import { useState } from 'react';
import { Note, Pill, Spinner, TextButton } from './parts';

/** What ai-client's `DocumentQualities::notes()` says about one document. No note: nothing to say. */
export interface DocumentQuality {
  status: 'checking' | 'ready';
  verdict: 'look' | 'poor' | null;
  problems: string[];
  pages: { page: number; problems: string[] }[];
}

const SAID: Record<string, string> = {
  blurry: 'is blurred, so the words are hard to read',
  dark: 'is too dark to read',
  faint: 'is very faint',
  small: 'is small, so the words may be hard to read',
  sideways: 'is on its side',
  blank: 'looks blank',
  cut_off: 'looks cut off at an edge',
  glare: 'has light shining on part of it',
  covered: 'has something covering part of it',
};

function pagesSaid(numbers: number[]): string {
  if (numbers.length === 1) return `Page ${numbers[0]}`;
  if (numbers.length > 4) return `${numbers.length} pages`;
  return `Pages ${numbers.slice(0, -1).join(', ')} and ${numbers[numbers.length - 1]}`;
}

/** One sentence for each problem, naming the pages when there are several. */
export function qualityLines({ problems, pages }: Pick<DocumentQuality, 'problems' | 'pages'>, manyPages = pages.length > 1 || (pages[0]?.page ?? 1) > 1): string[] {
  return problems.flatMap((problem) => {
    if (problem === 'missing_page') return ['A page may be missing.'];
    const words = SAID[problem];
    if (!words) return [];
    const on = pages.filter((p) => p.problems.includes(problem)).map((p) => p.page);
    const plural = manyPages && on.length > 1;
    const verb = plural ? words.replace(/^is /, 'are ').replace(/^has /, 'have ').replace(/^looks /, 'look ').replace(' its side', ' their side').replace(' of it', ' of them') : words;
    return [`${manyPages && on.length > 0 ? pagesSaid(on) : 'It'} ${verb}.`];
  });
}

export interface DocumentQualityNoteProps {
  quality: DocumentQuality | null | undefined;
  onSendAgain?: () => void;
  onKeep?: () => void;
  /** Named when there are several files beside each other. */
  fileName?: string;
  /** For somebody reading what another person sent (1.206): what is wrong with it, and nothing asked of them. */
  reviewer?: boolean;
}

/**
 * Beside an upload that may be hard to read, while the paper is still in the person's hand (1.202). ⚠ It advises and never
 * stops anything: what they sent is sent, and "Keep it" is as good an answer as sending it again.
 */
export function DocumentQualityNote({ quality, onSendAgain, onKeep, fileName, reviewer = false }: DocumentQualityNoteProps) {
  const [kept, setKept] = useState(false);
  if (!quality || kept) return null;
  if (quality.status === 'checking') {
    return reviewer ? null : <p role="status" className="m-0 flex items-center gap-2 text-xs text-slate-600"><Spinner />Checking that it can be read</p>;
  }
  const lines = qualityLines(quality);
  if (!quality.verdict || lines.length === 0) return null;
  const it = fileName ? `“${fileName}”` : 'This';
  if (reviewer) {
    return (
      <p role="note" className="m-0 text-xs text-amber-900">
        <span className="font-semibold">{it} {quality.verdict === 'poor' ? 'is hard to read.' : 'may be hard to read.'}</span> {lines.join(' ')}
      </p>
    );
  }
  return (
    <Note tone="warn" role="note">
      <p className="m-0 font-semibold">{quality.verdict === 'poor' ? `${it} will be hard to read` : fileName ? `Have a quick look at ${it}` : 'Have a quick look at this one'}</p>
      {lines.map((line) => <p key={line} className="m-0">{line}</p>)}
      <p className="m-0 mt-1 text-amber-900/80">It has been received. A clearer copy now can save you being asked for one later.</p>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        {onSendAgain && <Pill onClick={onSendAgain}>Send a clearer copy</Pill>}
        <TextButton onClick={() => {
          setKept(true);
          onKeep?.();
        }}>Keep it</TextButton>
      </div>
    </Note>
  );
}
