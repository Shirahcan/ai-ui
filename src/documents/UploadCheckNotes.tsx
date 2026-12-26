import { useEffect, useState } from 'react';
import { DocumentQualityNote, type DocumentQuality } from './DocumentQualityNote';
import { dropUploadCheck, isSpokenFor, uploadChecksBelongTo, useAskingUploadChecks, useUploadCheckOf, useUploadChecks, type ReadUploadChecks } from './uploadChecks';

const LEFT = 'ai-ui.upload-checks.left';

function leftAsTheyAre(): string[] {
  try {
    const left: unknown = JSON.parse(window.localStorage.getItem(LEFT) ?? '[]');
    return Array.isArray(left) ? left.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export interface UploadCheckNoteProps {
  /** The name it was sent under: finds what this tab has just sent. */
  fileName: string | null | undefined;
  onSendAgain?: () => void;
  /** What the server keeps with the document (ai-client 1.138 `notesOnStored`), for anybody, on any device. */
  quality?: DocumentQuality | null;
  /** With `quality`: "Keep it" is remembered for this document on this device. */
  documentId?: string | null;
  /** Somebody reading what another person sent: said, and nothing asked of them. */
  reviewer?: boolean;
}

/**
 * Beside one uploaded file: "Checking that it can be read", then what was found, if anything. What this tab has just sent
 * comes first (it is newer than the page), then what is kept with the document.
 */
export function UploadCheckNote({ documentId, ...props }: UploadCheckNoteProps) {
  return <NoteOnOne key={documentId ?? ''} documentId={documentId} {...props} />;
}

function NoteOnOne({ fileName, onSendAgain, quality, documentId, reviewer = false }: UploadCheckNoteProps) {
  const check = useUploadCheckOf(reviewer && !quality ? null : fileName);
  const [left, setLeft] = useState(() => !!documentId && leftAsTheyAre().includes(documentId));
  const leave = () => {
    if (check) dropUploadCheck(check.pass);
    if (!documentId) return;
    setLeft(true);
    try {
      window.localStorage.setItem(LEFT, JSON.stringify([...leftAsTheyAre().filter((id) => id !== documentId), documentId].slice(-200)));
    } catch {
      // A browser that keeps nothing says it again next time.
    }
  };
  // ⚠ First: whoever sent it may have done so from this very tab, and a reviewer is never asked for a clearer copy.
  if (reviewer) return <DocumentQualityNote quality={quality} reviewer />;
  if (check) return <DocumentQualityNote key={check.pass} quality={check.quality} onSendAgain={onSendAgain} onKeep={leave} />;
  return left ? null : <DocumentQualityNote quality={quality} onSendAgain={onSendAgain} onKeep={leave} />;
}

export interface UploadCheckNotesProps {
  /** ⚠ Keep it the same function between renders. */
  read: ReadUploadChecks;
  /** Who is signed in (their id), nothing for nobody: what was said to one person is said to nobody else (1.226). */
  person?: string | null;
  className?: string;
}

/**
 * Mount it ONCE, at the root of the product. It asks about every upload, and says what is wrong with one in the bottom left
 * corner (the assistant is in the other) when no `UploadCheckNote` stands beside that file. Nothing wrong: nothing drawn.
 */
export function UploadCheckNotes({ read, person, className = '' }: UploadCheckNotesProps) {
  useEffect(() => uploadChecksBelongTo(person), [person]);
  useAskingUploadChecks(read);
  const said = useUploadChecks().filter((c) => c.quality?.status === 'ready' && c.quality.verdict && !isSpokenFor(c.name));
  if (said.length === 0) return null;
  return (
    <div
      role="region"
      aria-label="Documents to look at"
      className={`pointer-events-auto fixed bottom-4 left-4 z-[60] max-h-[45vh] w-[min(22rem,calc(100vw-6.5rem))] space-y-2 overflow-y-auto rounded-2xl shadow-xl ${className}`}
    >
      {said.map((c) => (
        <DocumentQualityNote key={c.pass} quality={c.quality} fileName={c.name} onKeep={() => dropUploadCheck(c.pass)} />
      ))}
    </div>
  );
}
