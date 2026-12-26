import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PageTools, providePdfLibrary, scanSortApi, type MadePdf, type PageToolsApi, type ScanSortApi, type SortedDocument } from '../src/documents';
import { added, pagesOf, removed, turned, type Doc } from '../src/documents/pages/arrange';
import { sortedInto } from '../src/documents/pages/scanSort';

const page = (n: number, over: Partial<SortedDocument['pages'][number]> = {}) => ({ page: n, turn: 0 as const, blank: false, seen: true, ...over });
const passport: SortedDocument = { what: 'Passport', whose: 'Maria Garcia', match: null, sure: 'high', pages: [page(1), page(2, { blank: true })] };
const second: SortedDocument = { what: 'Passport', whose: 'Maria Garcia', match: null, sure: 'low', pages: [page(3, { turn: 90 })] };
const permit: SortedDocument = { what: 'Permit', whose: null, match: 'Work permit', sure: 'high', pages: [page(4)] };
const at = (docs: Doc[]) => docs.map((d) => `${d.name}: ${d.pages.map((p) => `${p.file}${p.page}${p.rotate ? `@${p.rotate}` : ''}`).join(' ')}`);
const key = (docs: Doc[], i: number) => new Set([pagesOf(docs)[i]!.key]);

describe('a scan sorted into its documents', () => {
  it('names each one once, and keeps every page', () => {
    const docs = sortedInto(added([], 'a', 5, 'scan'), 'a', [passport, second, permit]);
    expect(at(docs)).toEqual(['Passport, Maria Garcia: a1 a2', 'Passport, Maria Garcia 2: a3@90', 'Work permit: a4', 'Document: a5']);
    expect(docs.map((d) => d.sorted)).toEqual([{ sure: true, match: null }, { sure: false, match: null }, { sure: true, match: 'Work permit' }, { sure: false, match: null }]);
  });

  it('leaves what the person did meanwhile as they did it', () => {
    let docs = added([], 'a', 4, 'scan');
    docs = turned(removed(docs, key(docs, 3)), key(docs, 2), 270);
    docs = added(docs, 'b', 1, 'letter');
    expect(at(sortedInto(docs, 'a', [passport, second, permit]))).toEqual(['Passport, Maria Garcia: a1 a2', 'Passport, Maria Garcia 2: a3@270', 'scan: b1']);
    expect(sortedInto(docs, 'gone', [passport])).toBe(docs);
  });
});

describe('scanSortApi', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const run = (status: string, step = 0, documents: SortedDocument[] | null = null) => ({ id: 's/1', status, step, steps: 4, error: null, documents });
  const scan = new File(['%PDF-'], 'scan.pdf');

  it('starts at the product\'s own route, rides out a dropped answer and says how far it is', async () => {
    const get = vi.fn().mockResolvedValueOnce(run('working', 1)).mockRejectedValueOnce(new Error('Network')).mockResolvedValueOnce(run('ready', 4, [passport]));
    const post = vi.fn(async (_path: string, _form: FormData) => run('queued'));
    const progress = vi.fn();
    const sorting = scanSortApi({ post, get }, 'ai/sort-scan', 'cases/7/sort-scan').sort(scan, progress, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(await sorting).toEqual([passport]);
    expect(post.mock.calls[0]![0]).toBe('cases/7/sort-scan');
    expect(get.mock.calls[0]![0]).toBe('ai/sort-scan/s%2F1');
    expect(progress.mock.calls.map((c) => c[0])).toEqual([0.25, 0.25, 1]);
  });

  it('says a refusal at once, and why a scan failed', async () => {
    const gone = Object.assign(new Error('That is no longer here.'), { status: 404 });
    const get = vi.fn().mockRejectedValueOnce(gone).mockResolvedValueOnce({ ...run('failed'), error: 'Up to 150 pages.' });
    const api = scanSortApi({ post: async () => run('queued'), get });
    for (const why of ['That is no longer here.', 'Up to 150 pages.']) {
      const sorting = expect(api.sort(scan, () => {}, new AbortController().signal)).rejects.toThrow(why);
      await vi.advanceTimersByTimeAsync(5000);
      await sorting;
    }
  });
});

const pdf = (pages: number) => ({
  numPages: pages,
  getMetadata: async () => ({ info: {} }),
  getPage: async () => ({
    getViewport: ({ scale }: { scale: number }) => ({ width: 612 * scale, height: 792 * scale }),
    render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
    getTextContent: async () => ({ items: [{ str: 'x' }] }),
  }),
});

describe('PageTools with sort', () => {
  let answer: { found: (d: SortedDocument[]) => void; fails: (e: Error) => void; signal: AbortSignal };
  const sort: ScanSortApi = { sort: (_scan, onProgress, signal) => new Promise((found, fails) => {
    onProgress(0.5);
    answer = { found, fails, signal };
  }) };
  const make = vi.fn(async (_files: File[], outputs: { name: string }[]) => outputs.map((o, output): MadePdf => ({ name: o.name, pages: 1, bytes: 9, fits: true, run: 'r', output })));
  const api = { make, open: async () => new Blob(['%PDF-']) } as unknown as PageToolsApi;
  const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:1');
    URL.revokeObjectURL = vi.fn();
    HTMLCanvasElement.prototype.toDataURL = vi.fn(() => 'data:image/jpeg;base64,x');
    providePdfLibrary(async () => ({ open: () => ({ promise: Promise.resolve(pdf(4)), destroy: async () => {} }) }));
  });
  afterEach(() => {
    cleanup();
    providePdfLibrary(null);
  });
  const open = async (props = {}) => {
    render(<PageTools api={api} sort={sort} start={[new File(['%PDF-1.7'], 'scan.pdf')]} {...props} />);
    await screen.findByRole('button', { name: 'Sort into documents' });
  };

  it('opens with the scan, fills in the documents, and one Undo takes it back', async () => {
    await open({ actionsFor: (m: MadePdf) => <i>{`for ${m.match ?? 'nothing'}`}</i> });
    press('Sort into documents');
    expect(screen.getByText('Looking at the pages (50%)')).toBeTruthy();
    await act(async () => answer.found([passport, second, permit]));
    expect(screen.getByText(/^3 documents found/)).toBeTruthy();
    expect(screen.getAllByText('Please check this one')).toHaveLength(1);
    press('Leave out the blank page');
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
    press('Undo');
    press('Undo');
    expect(screen.getAllByRole('region')).toHaveLength(1);
    press('Sort into documents');
    await act(async () => answer.found([passport, second, permit]));
    await act(async () => press('Make 3 PDFs'));
    expect(make.mock.calls.at(-1)![1].map((o) => o.name)).toEqual(['Passport, Maria Garcia', 'Passport, Maria Garcia 2', 'Work permit']);
    expect(screen.getAllByText(/^for /).map((e) => e.textContent)).toEqual(['for nothing', 'for nothing', 'for Work permit']);
  });

  it('puts each PDF in its place, says a refusal beside it, and never proposes a place twice', async () => {
    const put = vi.fn(async (_m: MadePdf, _place: { id: string }) => {});
    const onError = vi.fn();
    await open({ onError, places: { put, list: [{ id: 'wp', name: 'Work permit' }, { id: 'pass', name: 'Passport' }, { id: 'pay', name: 'Payslips', waiting: false }] } });
    press('Sort into documents');
    await act(async () => answer.found([{ ...passport, match: 'Passport' }, second, permit]));
    await act(async () => press('Make 3 PDFs'));
    const goes = () => screen.getAllByRole('combobox') as HTMLSelectElement[];
    expect(goes().map((s) => s.value)).toEqual(['pass', '', 'wp']);
    expect((screen.getAllByRole('button', { name: 'Add' }) as HTMLButtonElement[]).map((b) => b.disabled)).toEqual([false, true, false]);
    await act(async () => press('Add all 2'));
    expect(put.mock.calls.map(([m, p]) => [m.output, p.id])).toEqual([[0, 'pass'], [2, 'wp']]);
    expect(screen.getByText('Added to Work permit')).toBeTruthy();
    put.mockImplementationOnce(async () => { throw new Error('That checklist item is closed.'); });
    fireEvent.change(goes()[0]!, { target: { value: 'pay' } });
    await act(async () => press('Add'));
    expect(screen.getByRole('alert').textContent).toBe('That checklist item is closed.');
    expect(onError).toHaveBeenCalledTimes(1);
    press('Change the pages');
    await act(async () => press('Make 3 PDFs'));
    expect(goes().map((s) => s.value)).toEqual(['', '', '']);
  });

  it('can be stopped, and a failure leaves the scan as it was', async () => {
    const onError = vi.fn();
    await open({ onError });
    press('Sort into documents');
    press('Stop');
    expect(answer.signal.aborted).toBe(true);
    await act(async () => answer.found([passport, second, permit]));
    expect(screen.getAllByRole('region')).toHaveLength(1);
    press('Sort into documents');
    await act(async () => answer.fails(new Error('This scan cannot be sorted right now.')));
    expect(screen.getByRole('alert').textContent).toContain('cannot be sorted right now');
    expect(onError).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('checkbox')).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Sort into documents' })).toBeTruthy();
  });

  it('is not offered without it', async () => {
    render(<PageTools api={api} start={[new File(['%PDF-1.7'], 'scan.pdf')]} />);
    expect(await screen.findAllByRole('checkbox')).toHaveLength(4);
    expect(screen.queryByText('Sort into documents')).toBeNull();
  });
});
