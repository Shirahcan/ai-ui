import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { MadePdf, PageToolsApi } from './api';
import { added, asked, newKey, pagesOf, renamed, type Doc } from './arrange';
import { CannotUse, inUse, MOST_PAGES, MOST_TOGETHER, mostOf, openFile, openPdf, type BroughtFile, type PageToolsMost } from './files';

const NOBODY: ReadonlySet<string> = new Set();

/** The files somebody brought, how they have arranged the pages, and the making of the PDFs. {@link PageTools} draws it. */
export function usePageTools(api: PageToolsApi, onError: (error: unknown) => void, limits?: PageToolsMost) {
  const most = mostOf(limits);
  const [files, setFiles] = useState<BroughtFile[]>([]);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [past, setPast] = useState<Doc[][]>([]);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(NOBODY);
  const [problems, setProblems] = useState<string[]>([]);
  const [opening, setOpening] = useState(0);
  const [making, setMaking] = useState(false);
  const [made, setMade] = useState<MadePdf[] | null>(null);
  // What the slow steps read when they come back: whatever happened meanwhile.
  const now = useRef({ files, docs, api, onError });
  useEffect(() => {
    now.current = { files, docs, api, onError };
  });
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const kept = now;
    return () => {
      alive.current = false;
      kept.current.files.forEach((f) => {
        f.original.close();
        f.clean?.close();
      });
    };
  }, []);

  /** Any change a person makes to the arrangement: one step to undo. */
  const change = useCallback((make: (docs: Doc[]) => Doc[], choose?: ReadonlySet<string>) => {
    const before = now.current.docs;
    const after = make(before);
    if (after === before) return;
    now.current.docs = after;
    setPast((p) => [...p.slice(-49), before]);
    setDocs(after);
    if (choose) setChosen(choose);
  }, []);

  /** Typing is not a step to undo, or undoing a page would first take a name apart letter by letter. */
  const rename = useCallback((key: string, name: string) => {
    now.current.docs = renamed(now.current.docs, key, name);
    setDocs(now.current.docs);
  }, []);

  const undo = useCallback(() => {
    const last = past[past.length - 1];
    if (!last) return;
    now.current.docs = last;
    setDocs(last);
    setPast(past.slice(0, -1));
    const there = new Set(pagesOf(last).map((p) => p.key));
    setChosen((c) => new Set([...c].filter((k) => there.has(k))));
  }, [past]);

  const patch = useCallback((key: string, changes: Partial<BroughtFile>) => {
    now.current.files = now.current.files.map((f) => (f.key === key ? { ...f, ...changes } : f));
    setFiles(now.current.files);
  }, []);

  const tidy = useCallback(async (key: string, photo: File) => {
    try {
      const { pdf } = await now.current.api.tidy!(photo);
      const clean = await openPdf(new File([pdf], photo.name.replace(/\.[^.]+$/, '') + '.pdf', { type: 'application/pdf' }));
      if (alive.current) patch(key, { clean, tidying: false });
      else clean.close();
    } catch (error) {
      if (!alive.current) return;
      patch(key, { tidying: false }); // the photo itself is still there to use
      now.current.onError(error);
    }
  }, [patch]);

  /** `called`: the name of a document these files begin; without it, their first file's own. */
  const bring = useCallback(async (list: Iterable<File>, called?: string) => {
    const brought = [...list];
    if (brought.length === 0) return;
    setProblems([]);
    setOpening((n) => n + 1);
    const wrong: string[] = [];
    // One after another, so they stand in the order they were chosen.
    for (const file of brought) {
      try {
        const used = new Set(pagesOf(now.current.docs).map((p) => p.file));
        const there = now.current.files.filter((f) => used.has(f.key)); // only these will be sent
        if (there.length >= most.files) throw new CannotUse(`${file.name} was left out: up to ${most.files === 1 ? '1 file' : `${most.files} files`} at a time.`);
        if (there.reduce((sum, f) => sum + f.original.file.size, file.size) > MOST_TOGETHER) throw new CannotUse(`${file.name} was left out: the files are more than 40 MB together.`);
        const { source, photo } = await openFile(file, most.mb);
        if (!alive.current) {
          source.close();
          return;
        }
        if (pagesOf(now.current.docs).length + source.pages > MOST_PAGES) {
          source.close();
          throw new CannotUse(`${file.name} was left out: up to ${MOST_PAGES} pages at a time.`);
        }
        const key = newKey();
        const tidying = photo && !!now.current.api.tidy;
        now.current.files = [...now.current.files, { key, name: file.name, original: source, clean: null, tidying, useClean: true }];
        setFiles(now.current.files);
        change((d) => added(d, key, source.pages, called || file.name.replace(/\.[^.]+$/, '')));
        if (tidying) void tidy(key, file);
      } catch (error) {
        if (error instanceof CannotUse) wrong.push(error.message);
        else {
          wrong.push(`${file.name} could not be opened.`);
          now.current.onError(error);
        }
      }
    }
    if (!alive.current) return;
    setProblems(wrong);
    setOpening((n) => n - 1);
  }, [change, most.files, most.mb, tidy]);

  const make = useCallback(async (maxBytes: number | null) => {
    const from = now.current.docs;
    const { files: keys, outputs } = asked(from);
    if (outputs.length === 0) return;
    setProblems([]);
    setMaking(true);
    try {
      const used = keys.map((k) => now.current.files.find((f) => f.key === k)!);
      const result = await now.current.api.make(used.map((f) => inUse(f).file), outputs, maxBytes, used.map((f) => f.original.file));
      if (alive.current) setMade(result.map((m) => (from[m.output]?.sorted?.match ? { ...m, match: from[m.output]!.sorted!.match! } : m)));
    } catch (error) {
      if (alive.current) setProblems([error instanceof Error && error.message ? error.message : 'This could not be done. Try again.']);
      now.current.onError(error);
    } finally {
      if (alive.current) setMaking(false);
    }
  }, []);

  const byKey = useMemo(() => new Map(files.map((f) => [f.key, f])), [files]);
  return {
    byKey, docs, chosen, setChosen, change, rename, undo, canUndo: past.length > 0, problems, closeProblems: () => setProblems([]), bring, make, making, made,
    opening: opening > 0,
    tidying: files.some((f) => f.tidying && docs.some((d) => d.pages.some((p) => p.file === f.key))),
    useClean: (key: string, useClean: boolean) => patch(key, { useClean }),
    backToPages: () => setMade(null),
  };
}

export type PageToolsState = ReturnType<typeof usePageTools>;
