import { DocumentQualityNote } from './DocumentQualityNote';
import { dropUploadCheck, isSpokenFor, useAskingUploadChecks, useUploadCheckOf, useUploadChecks, type ReadUploadChecks } from './uploadChecks';

/** Beside one uploaded file: "Checking that it can be read", then what was found, if anything. By the name it was sent under. */
export function UploadCheckNote({ fileName, onSendAgain }: { fileName: string | null | undefined; onSendAgain?: () => void }) {
  const check = useUploadCheckOf(fileName);
  if (!check) return null;
  return <DocumentQualityNote key={check.pass} quality={check.quality} onSendAgain={onSendAgain} onKeep={() => dropUploadCheck(check.pass)} />;
}

export interface UploadCheckNotesProps {
  /** ⚠ Keep it the same function between renders. */
  read: ReadUploadChecks;
  className?: string;
}

/**
 * Mount it ONCE, at the root of the product. It asks about every upload, and says what is wrong with one in the bottom left
 * corner (the assistant is in the other) when no `UploadCheckNote` stands beside that file. Nothing wrong: nothing drawn.
 */
export function UploadCheckNotes({ read, className = '' }: UploadCheckNotesProps) {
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
