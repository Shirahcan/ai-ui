import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentQualityNote, PageTools, pageToolsApi, providePdfLibrary, qualityLines, type MadePdf, type PageToolsApi } from '../src/documents';
import { added, asked, freeName, moved, nudged, pagesOf, removed, splitAt, takenOut, turned, type Doc } from '../src/documents/pages/arrange';

const at = (docs: Doc[]) => docs.map((d) => `${d.name}: ${d.pages.map((p) => `${p.file}${p.page}${p.rotate ? `@${p.rotate}` : ''}`).join(' ')}`);
const keys = (docs: Doc[], ...places: number[]) => new Set(places.map((i) => pagesOf(docs)[i]!.key));

describe('arranging pages', () => {
  const start = () => added(added([], 'a', 3, 'Lease'), 'b', 2, 'Photo');

  it('joins, moves, turns, leaves out and splits, and never loses or repeats a page', () => {
    const docs = start();
    expect(at(docs)).toEqual(['Lease: a1 a2 a3 b1 b2']);
    const doc = docs[0]!.key;
    expect(at(moved(docs, keys(docs, 3, 4), { doc, before: pagesOf(docs)[0]!.key }))).toEqual(['Lease: b1 b2 a1 a2 a3']);
    // Dropped on itself, and among pages that go along.
    expect(at(moved(docs, keys(docs, 1, 2), { doc, before: pagesOf(docs)[1]!.key }))).toEqual(['Lease: a1 a2 a3 b1 b2']);
    expect(at(turned(turned(docs, keys(docs, 0)), keys(docs, 0), 270))).toEqual(at(docs));
    expect(at(removed(docs, keys(docs, 1)))).toEqual(['Lease: a1 a3 b1 b2']);
    expect(removed(docs, keys(docs, 0, 1, 2, 3, 4))).toEqual([]);
    const two = splitAt(docs, pagesOf(docs)[3]!.key);
    expect(at(two)).toEqual(['Lease: a1 a2 a3', 'Lease 2: b1 b2']);
    expect(at(splitAt(docs, pagesOf(docs)[0]!.key))).toEqual(at(docs));
    expect(at(takenOut(docs, keys(docs, 0, 4)))).toEqual(['Lease: a2 a3 b1', 'Lease 2: a1 b2']);
    // Past the edge of a document, into the next; an emptied one goes.
    expect(at(nudged(two, keys(two, 2), 1))).toEqual(['Lease: a1 a2', 'Lease 2: a3 b1 b2']);
    expect(at(nudged(two, keys(two, 3), -1))).toEqual(['Lease: a1 a2 a3 b1', 'Lease 2: b2']);
    expect(at(nudged(two, keys(two, 3, 4), -1))).toEqual(['Lease: a1 a2 a3 b1 b2']);
    expect(at(nudged(docs, keys(docs, 0), -1))).toEqual(at(docs));
    expect(at(nudged(docs, keys(docs, 0), 1))).toEqual(['Lease: a2 a1 a3 b1 b2']);
  });

  it('sends only the files still used, and no two documents with one name', () => {
    const docs = removed(start(), keys(start(), 0));
    const onlyB = removed(docs, new Set(pagesOf(docs).filter((p) => p.file === 'a').map((p) => p.key)));
    expect(asked(onlyB)).toEqual({ files: ['b'], outputs: [{ name: 'Lease', pages: [{ file: 0, page: 1, rotate: 0 }, { file: 0, page: 2, rotate: 0 }] }] });
    const same = splitAt(docs, pagesOf(docs)[1]!.key).map((d) => ({ ...d, name: ' ' }));
    expect(asked(same).outputs.map((o) => o.name)).toEqual(['Document', 'Document 2']);
    expect(freeName([{ key: 'x', name: 'Lease 2', pages: [] }], 'Lease 2')).toBe('Lease 3');
  });
});

const pdf = (pages: number) => ({
  numPages: pages,
  getMetadata: async () => ({ info: {} }),
  getPage: async () => ({
    getViewport: ({ scale }: { scale: number }) => ({ width: 612 * scale, height: 792 * scale }),
    render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
    getTextContent: async () => ({ items: [{ str: 'Lease' }] }),
  }),
});
const file = (name: string, head = '%PDF-1.7 x', type = 'application/pdf') => new File([head], name, { type });
const bring = (...files: File[]) => fireEvent.change(screen.getByLabelText('Files to bring'), { target: { files } });
const said = () => screen.getAllByRole('checkbox').map((t) => t.getAttribute('aria-label'));
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

describe('PageTools', () => {
  it('takes what the product says, and never more than ai-service does', async () => {
    const some = { make: vi.fn(), tidy: vi.fn() } as unknown as PageToolsApi;
    providePdfLibrary(async () => ({ open: () => ({ promise: Promise.resolve(pdf(1)), destroy: async () => {} }) }) as never);
    const { unmount } = render(<PageTools api={some} most={{ files: 1, mb: 1 }} />);
    expect(screen.getByText(/Up to 1 file, 1 MB each/)).toBeTruthy();
    bring(new File(['%PDF-1.7', new Uint8Array(1024 * 1024)], 'big.pdf', { type: 'application/pdf' }), file('one.pdf'), file('two.pdf'));
    expect(await screen.findByText(/big\.pdf is over 1 MB/)).toBeTruthy();
    expect(screen.getByText(/two\.pdf was left out: up to 1 file at a time/)).toBeTruthy();
    unmount();
    render(<PageTools api={some} most={{ files: 99, mb: 99 }} />);
    expect(screen.getByText(/Up to 20 files, 15 MB each/)).toBeTruthy();
  });

  let api: { [K in keyof Required<PageToolsApi>]: ReturnType<typeof vi.fn> };
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => 'blob:1');
    URL.revokeObjectURL = vi.fn();
    HTMLCanvasElement.prototype.toDataURL = vi.fn(() => 'data:image/jpeg;base64,x');
    providePdfLibrary(async () => ({ open: () => ({ promise: Promise.resolve(pdf(2)), destroy: async () => {} }) }));
    const made: MadePdf = { name: 'lease', pages: 3, bytes: 5_300_000, fits: false, run: 'r', output: 0 };
    api = { make: vi.fn(async () => [made]), open: vi.fn(async () => new Blob(['%PDF-'], { type: 'application/pdf' })), tidy: vi.fn(async () => ({ pdf: new Blob(['%PDF-clean']), cropped: true })) };
  });
  afterEach(() => {
    cleanup();
    providePdfLibrary(null);
  });
  const draw = (onError = vi.fn()) => {
    render(<PageTools api={api as unknown as PageToolsApi} sizes={[{ label: 'Up to 4 MB', bytes: 4_000_000 }]} onError={onError} />);
    return onError;
  };

  it('puts files together, and says why one cannot be used', async () => {
    draw();
    expect(screen.queryByRole('button', { name: /^Make/ })).toBeNull();
    bring(file('lease.pdf'), file('notes.docx', 'PK', 'application/msword'));
    await screen.findByText(/notes.docx is not a PDF or a photo/);
    expect(said()).toEqual(['Page 1 of 2: lease.pdf, page 1', 'Page 2 of 2: lease.pdf, page 2']);
    press('Close');
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.click(screen.getAllByRole('checkbox')[0]!);
    press('Turn');
    press('Later');
    expect(said()).toEqual(['Page 1 of 2: lease.pdf, page 2', 'Page 2 of 2: lease.pdf, page 1, turned 90 degrees']);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Our lease' } });
    press('Undo');
    expect(said()[0]).toBe('Page 1 of 2: lease.pdf, page 1, turned 90 degrees');
    fireEvent.change(screen.getByLabelText('Size'), { target: { value: '4000000' } });
    press('Make the PDF');
    await screen.findByText('Your PDF is ready');
    const [files, outputs, max] = api.make.mock.calls[0]!;
    expect([files.map((f: File) => f.name), outputs[0].pages, max]).toEqual([['lease.pdf'], [{ file: 0, page: 1, rotate: 90 }, { file: 0, page: 2, rotate: 0 }], 4_000_000]);
    expect(screen.getByText('3 pages, 5.1 MB')).toBeTruthy();
    expect(screen.getByText(/Still over the size you chose/)).toBeTruthy();
    press('Change the pages');
    expect(said()).toHaveLength(2);
  });

  it('works from the keyboard alone', async () => {
    draw();
    bring(file('a.pdf'));
    const first = (await screen.findAllByRole('checkbox'))[0]!;
    fireEvent.keyDown(first, { key: 'ArrowRight', altKey: true });
    expect(said()).toEqual(['Page 1 of 2: a.pdf, page 2', 'Page 2 of 2: a.pdf, page 1']);
    fireEvent.keyDown(screen.getAllByRole('checkbox')[1]!, { key: 'Delete' });
    expect(said()).toEqual(['Page 1 of 1: a.pdf, page 2']);
    expect(screen.getByText('1 page left out. Undo brings it back.')).toBeTruthy();
    fireEvent.keyDown(screen.getAllByRole('checkbox')[0]!, { key: 'z', ctrlKey: true });
    expect(said()).toHaveLength(2);
  });

  it('cleans a photo, and always lets the photo itself be used', async () => {
    draw();
    const photo = file('permit.jpg', '\xff\xd8\xff', 'image/jpeg');
    bring(photo);
    press(await screen.findByText('Use the photo as it is').then(() => 'Use the photo as it is'));
    press('Make the PDF');
    await waitFor(() => expect(api.make.mock.calls[0]![0]).toEqual([photo]));
    cleanup();

    draw();
    bring(photo);
    await screen.findByText('Use the photo as it is');
    press('Make the PDF');
    await waitFor(() => expect(api.make.mock.calls[1]![0][0].name).toBe('permit.pdf'));
    expect(api.make.mock.calls[1]![3]).toEqual([photo]); // which of the product's own files that clean page is
  });

  it('opens with files and a name the product already has', async () => {
    render(<PageTools api={api as unknown as PageToolsApi} start={[file('a.pdf'), file('b.pdf')]} startName="Proof of funds" />);
    await waitFor(() => expect(screen.getAllByRole('checkbox')).toHaveLength(4));
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Proof of funds');
  });

  it('a photo that could not be cleaned is still there, and a refusal keeps the pages', async () => {
    api.tidy.mockRejectedValue(new Error('down'));
    api.make.mockRejectedValue(new Error('"a.jpg" is digitally signed.'));
    const onError = draw();
    bring(file('a.jpg', '\xff\xd8\xff', 'image/jpeg'));
    await waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    press('Make the PDF');
    expect(within(await screen.findByRole('alert')).getByText('"a.jpg" is digitally signed.')).toBeTruthy();
    expect(said()).toEqual(['Page 1 of 1: a.jpg']);
  });
});

describe('pageToolsApi', () => {
  it('asks until the work is done, and says what went wrong in its own words', async () => {
    vi.useFakeTimers();
    const answers = [{ id: 'r1', status: 'working' }, { id: 'r1', status: 'ready', metadata: { outputs: [{ name: 'A', pages: 1, bytes: 9, fits: true }, { name: 'B', pages: 1, bytes: 9, fits: true }] } }];
    const http = { post: vi.fn(async (): Promise<unknown> => ({ id: 'r1', status: 'queued' })), get: vi.fn(async (): Promise<unknown> => answers.shift()), blob: vi.fn(async () => new Blob()) };
    const made = pageToolsApi(http).make([file('a.pdf')], [{ name: 'A', pages: [] }], null);
    await vi.runAllTimersAsync();
    expect((await made)[1]).toEqual({ name: 'B', pages: 1, bytes: 9, fits: true, run: 'r1', output: 1 });
    await pageToolsApi(http).open((await made)[1]!);
    expect(http.blob).toHaveBeenCalledWith('ai/page-tools/pages/r1/file?output=1');
    http.post.mockResolvedValueOnce({ id: 'r2', status: 'failed', error: 'It is locked.' });
    await expect(pageToolsApi(http).tidy!(file('a.jpg'))).rejects.toThrow('It is locked.');
    vi.useRealTimers();
  });
});

describe('DocumentQualityNote', () => {
  afterEach(cleanup);
  it('says what is wrong and where, and never insists', () => {
    const again = vi.fn();
    const pages = [{ page: 2, problems: ['blurry', 'sideways'] }, { page: 5, problems: ['sideways'] }];
    render(<DocumentQualityNote quality={{ status: 'ready', verdict: 'poor', problems: ['blurry', 'sideways', 'something new'], pages }} onSendAgain={again} />);
    expect(screen.getByText('Page 2 is blurred, so the words are hard to read.')).toBeTruthy();
    expect(screen.getByText('Pages 2 and 5 are on their side.')).toBeTruthy();
    press('Send a clearer copy');
    expect(again).toHaveBeenCalledTimes(1);
    press('Keep it');
    expect(screen.queryByRole('note')).toBeNull();
    expect(qualityLines({ problems: ['covered'], pages: [{ page: 1, problems: ['covered'] }] })).toEqual(['It has something covering part of it.']);
    expect(render(<DocumentQualityNote quality={null} />).container.innerHTML).toBe('');
    cleanup();
    // Somebody else's file: said, with nothing to press, and no "checking".
    const quality = { status: 'ready' as const, verdict: 'look' as const, problems: ['dark'], pages: [{ page: 1, problems: ['dark'] }] };
    render(<DocumentQualityNote reviewer fileName="permit.jpg" quality={quality} />);
    expect(screen.getByRole('note').textContent).toBe('“permit.jpg” may be hard to read. It is too dark to read.');
    expect(screen.queryByRole('button')).toBeNull();
    expect(render(<DocumentQualityNote reviewer quality={{ ...quality, status: 'checking' }} />).container.innerHTML).toBe('');
  });
});
