import { useEffect, useSyncExternalStore } from 'react';
import type { DocumentQuality } from './DocumentQualityNote';

/**
 * What is being found about the documents this person has just sent, wherever in the product they sent them (1.222). Pairs
 * with ai-client's `CheckUploads`: the upload's answer carries a sealed pass for each file, and the pass opens the answer.
 * Kept for the tab, so the next step of a wizard, or a reload, still says it.
 */

export const UPLOAD_CHECKS_HEADER = 'x-upload-checks';

/** Asks ai-client's `UploadCheckRoutes`: the notes by pass, null for nothing (more) to say. */
export type ReadUploadChecks = (passes: string[]) => Promise<Record<string, DocumentQuality | null>>;

export interface UploadCheck {
  pass: string;
  name: string;
  at: number;
  /** Whose it is: who was signed in when it was sent, or who signed in next. Nothing: nobody has yet. */
  by?: string | null;
  /** undefined: not answered yet. null: nothing to say. */
  quality?: DocumentQuality | null;
}

const KEPT = 'ai-ui.upload-checks';
const FORGET_AFTER = 30 * 60_000;
const GIVE_UP_AFTER = 4 * 60_000;
const ASK_EVERY = 3000;
const NONE: UploadCheck[] = [];

let checks: UploadCheck[] | null = null;
/** Who is signed in, as `uploadChecksBelongTo` was last told. */
let here: string | null = null;
/** File names a place on the screen already speaks for, and how many places do. */
let spokenFor: Record<string, number> = {};
const listeners = new Set<() => void>();

function all(): UploadCheck[] {
  if (checks) return checks;
  if (typeof window === 'undefined') return NONE;
  try {
    const kept: unknown = JSON.parse(window.sessionStorage.getItem(KEPT) ?? '[]');
    checks = Array.isArray(kept) ? (kept as UploadCheck[]).filter((c) => typeof c?.pass === 'string' && Date.now() - c.at < FORGET_AFTER) : [];
  } catch {
    checks = [];
  }
  return checks;
}

function set(next: UploadCheck[]) {
  checks = next;
  try {
    window.sessionStorage.setItem(KEPT, JSON.stringify(next));
  } catch {
    // A browser that keeps nothing forgets them on a reload.
  }
  listeners.forEach((tell) => tell());
}

const subscribe = (tell: () => void) => {
  listeners.add(tell);
  return () => {
    listeners.delete(tell);
  };
};

/** Give it every upload's answer: the header as it came (or nothing), and the files in the order they were sent. */
export function receiveUploadChecks(header: string | null | undefined, files: Pick<File, 'name'>[]): void {
  if (!header || typeof window === 'undefined') return;
  const fresh = header.split(',').flatMap((pass, i) => (pass.trim() && files[i] ? [{ pass: pass.trim(), name: files[i].name, at: Date.now(), by: here }] : []));
  // The same name again is the clearer copy: the old words go.
  if (fresh.length > 0) set([...all().filter((c) => !fresh.some((f) => f.name === c.name)), ...fresh].slice(-30));
}

/** The files of a request's body, for `receiveUploadChecks`. */
export function filesIn(body: unknown): File[] {
  if (typeof FormData === 'undefined' || !(body instanceof FormData)) return [];
  const files: File[] = [];
  body.forEach((value) => {
    if (value instanceof File) files.push(value);
  });
  return files;
}

export function dropUploadCheck(pass: string): void {
  set(all().filter((c) => c.pass !== pass));
}

/** When a file is replaced or removed: nothing more is said about it, beside it or in the corner. By the name it was sent under. */
export function forgetUploadCheck(fileName: string): void {
  if (all().some((c) => c.name === fileName)) set(all().filter((c) => c.name !== fileName));
}

/**
 * Who is signed in on this tab, null for nobody (1.226). A tab outlives a person: a shared computer, a sign-out, an account
 * switch. What was said to one of them is said to nobody else. What was sent before anybody signed in is said to whoever is
 * there, and is theirs once they have an account.
 */
export function uploadChecksBelongTo(person: string | null | undefined): void {
  const now = person || null;
  const nobodys = now !== null && all().some((c) => !c.by);
  if (now === here && !nobodys) return;
  here = now;
  set(nobodys ? all().map((c) => (c.by ? c : { ...c, by: now })) : [...all()]);
}

const theirs = (c: UploadCheck) => !c.by || c.by === here;
const waiting = (c: UploadCheck) => theirs(c) && (c.quality === undefined || c.quality?.status === 'checking') && Date.now() - c.at < GIVE_UP_AFTER;

/** Every check of this tab that is for whoever is signed in. */
export function useUploadChecks(): UploadCheck[] {
  return useSyncExternalStore(subscribe, all, () => NONE).filter(theirs);
}

/** Whether something nearer the file already says it. */
export const isSpokenFor = (name: string): boolean => (spokenFor[name] ?? 0) > 0;

/** One file's check, said here and not in the corner. */
export function useUploadCheckOf(fileName: string | null | undefined): UploadCheck | undefined {
  const found = useUploadChecks().find((c) => c.name === fileName);
  useEffect(() => {
    if (!fileName) return undefined;
    spokenFor = { ...spokenFor, [fileName]: (spokenFor[fileName] ?? 0) + 1 };
    if (checks) set([...checks]);
    return () => {
      spokenFor = { ...spokenFor, [fileName]: (spokenFor[fileName] ?? 1) - 1 };
      if (checks) set([...checks]);
    };
  }, [fileName]);
  return found;
}

/** Asks while anything is still being checked, and never after. Mount it once (`UploadCheckNotes` does). */
export function useAskingUploadChecks(read: ReadUploadChecks): void {
  const passes = useUploadChecks().filter(waiting).map((c) => c.pass).join(',');
  useEffect(() => {
    if (!passes) return undefined;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const ask = async () => {
      try {
        const notes = await read(passes.split(','));
        // A pass it did not answer for is still waiting.
        if (!stopped) set(all().map((c) => (c.pass in notes ? { ...c, quality: notes[c.pass] } : c)));
      } catch {
        // Offline, or the page is closing: it is asked again.
      }
      if (!stopped && all().some(waiting)) timer = setTimeout(() => void ask(), ASK_EVERY);
    };
    timer = setTimeout(() => void ask(), ASK_EVERY);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [passes, read]);
}
