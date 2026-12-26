import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentSearch, DocumentView, documentSearchApi, providePdfLibrary, type DocumentSearchState, type PdfPage } from '../src/documents';
import { placesOf } from '../src/documents/marks';
import { SEARCH_POLL_MS } from '../src/documents/search/DocumentSearch';

const PAGE = { page: 2, pieces: [{ text: 'The ', hit: false }, { text: 'employer', hit: true }, { text: ' is at 14 Queen Street', hit: false }], words: ['employer'], picture: false };
const LETTER = { ref: 'b', name: 'Letter.pdf', named: false, pages: [PAGE], more: 0 };
const answer = (with_: Partial<DocumentSearchState> = {}): DocumentSearchState => ({ results: [], partly: false, reading: [], unread: [], files: 3, asked: true, ...with_ });

function show(...answers: (DocumentSearchState | Error)[]) {
  const search = vi.fn(async () => {
    const next = answers.length > 1 ? answers.shift()! : answers[0]!;
    if (next instanceof Error) throw next;
    return next;
  });
  const [onOpen, onError, onActive] = [vi.fn(), vi.fn(), vi.fn()];
  render(<DocumentSearch api={{ search }} onOpen={onOpen} onError={onError} onActive={onActive} />);
  return { search, onOpen, onError, onActive };
}
const type = (words: string) => fireEvent.change(screen.getByRole('searchbox', { name: 'Search inside these documents' }), { target: { value: words } });
const press = () => fireEvent.click(screen.getByRole('button', { name: 'Search' }));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('DocumentSearch', () => {
  it('names the document and the page, marks the words, and opens it there', async () => {
    const { onOpen, search } = show(answer({ results: [LETTER] }));
    type('  employer ');
    press();
    expect(await screen.findByText('Found in 1 document')).toBeTruthy();
    expect(search).toHaveBeenCalledWith('employer');
    expect(screen.getByText('employer').tagName).toBe('MARK');
    fireEvent.click(screen.getByRole('button', { name: /Page 2/ }));
    expect(onOpen).toHaveBeenLastCalledWith(LETTER, PAGE);
    fireEvent.click(screen.getByRole('button', { name: 'Open Letter.pdf at page 2' }));
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('asks nothing while one letter is typed', () => {
    const { search } = show(answer());
    type('e');
    expect((screen.getByRole('button', { name: 'Search' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(screen.getByRole('search'));
    expect(search).not.toHaveBeenCalled();
  });

  it('says what is still being read, shows what it has, and asks again until all of it is read', async () => {
    vi.useFakeTimers();
    const { search } = show(answer({ reading: ['a', 'b'] }), answer({ reading: ['a'], results: [LETTER] }), answer({ results: [LETTER] }));
    type('employer');
    press();
    await act(async () => {});
    expect(screen.getByText('Nothing found yet.')).toBeTruthy();
    expect(screen.getByText(/Reading 2 of 3 documents for the first time/)).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(SEARCH_POLL_MS); });
    expect(screen.getByText('Letter.pdf')).toBeTruthy();
    expect(screen.getByText(/Reading 1 of 3/)).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(SEARCH_POLL_MS); });
    expect(screen.queryByText(/for the first time/)).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(SEARCH_POLL_MS * 20); });
    expect(search).toHaveBeenCalledTimes(3);
  });

  it('never says nothing was found without saying what was not looked at', async () => {
    show(answer({ unread: [{ ref: 'x', name: 'Scan.pdf', pages: 2, file: false }, { ref: 'y', name: 'Old.pdf', pages: null, file: true }, { ref: 'z', name: 'New.pdf', pages: null, file: false }] }));
    type('salary');
    press();
    expect(await screen.findByText('Nothing found in the 3 documents here.')).toBeTruthy();
    const said = screen.getByText('Not everything could be searched (3)').closest('details')!;
    expect(within(said).getAllByRole('listitem').map((l) => l.textContent)).toEqual([
      'Scan.pdf: 2 pages could not be read.', 'Old.pdf: the file is damaged, locked, or not a document.',
      'New.pdf: it could not be read. Searching again later tries once more.']);
  });

  it('says when a page has only some of it, when a scan was read, and when only the name matched', async () => {
    show(answer({ partly: true, results: [{ ...LETTER, more: 2, pages: [{ ...PAGE, picture: true }] }, { ref: 'n', name: 'Employer.pdf', named: true, pages: [], more: 0 }] }));
    type('employer salary');
    press();
    expect(await screen.findByText('No page has all of those words. These have some of them.')).toBeTruthy();
    expect(screen.getByText('Read from a scan, so check it on the page')).toBeTruthy();
    expect(screen.getByText('And 2 more pages')).toBeTruthy();
    expect(screen.getByText('In the name of the file')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open Employer.pdf' })).toBeTruthy();
  });

  it('tells the real reason when it fails, and tries again', async () => {
    const { onError } = show(new Error('You cannot open this case.'), answer({ results: [LETTER] }));
    type('employer');
    press();
    expect((await screen.findByRole('alert')).textContent).toContain('The search did not finish.');
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: 'You cannot open this case.' }));
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Letter.pdf')).toBeTruthy();
  });

  it('is put away by Clear, and says whether it is in use', async () => {
    const { onActive } = show(answer({ files: 0 }));
    type('employer');
    expect(onActive).toHaveBeenLastCalledWith(true);
    press();
    expect(await screen.findByText('There are no documents to search yet.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.queryByRole('status')).toBeNull();
    expect(onActive).toHaveBeenLastCalledWith(false);
  });

  it('sends the words in the body, never in the address', async () => {
    const json = vi.fn(async () => answer());
    await documentSearchApi('/cases/1/documents/search', { json }).search('U123');
    expect(json).toHaveBeenCalledWith('POST', '/cases/1/documents/search', { words: 'U123' });
  });
});

const VIEW = [1, 0, 0, -1, 0, 800];
const run = (str: string, x: number, y: number) => ({ str, transform: [10, 0, 0, 10, x, y], width: str.length * 5, height: 10 });
const page = (items: object[], transform: number[] | undefined = VIEW) => ({
  getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale, transform }),
  render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
  getTextContent: async () => ({ items }),
}) as PdfPage;

describe('the words on a page', () => {
  it('are found whole, whatever their capitals and accents, and placed where they stand', async () => {
    const places = await placesOf(page([run('The Employer of Montréal', 60, 700), run('Employers', 60, 600)]), ['employer', 'MONTREAL']);
    expect(places).toHaveLength(2);
    expect(places[0]!.top).toBeCloseTo((800 - 708.5) / 800);
  });

  // Measured on a real page (2026-12-26), where counting every letter alike stopped the mark a letter short.
  it('are covered to their last letter, narrow and wide ones before them or not', async () => {
    const line = run('14 Marigold Street, Halifax', 0, 700);
    const places = await placesOf(page([line]), ['Marigold', 'Street']);
    const along = places.map((p) => [p.left, p.left + p.width].map((x) => (x * 600) / line.width!));
    [[0.117, 0.438], [0.466, 0.693]].forEach((real, i) => real.forEach((at, j) => expect(Math.abs(along[i]![j]! - at)).toBeLessThan(0.01)));
  });

  it('are found across two runs and a line break, as a box on each', async () => {
    expect(await placesOf(page([run('14 Queen', 60, 700), run('Street', 60, 688)]), ['Queen Street'])).toHaveLength(2);
  });

  it('are placed on a turned page too', async () => {
    const [place] = await placesOf(page([run('Employer', 60, 700)], [0, 1, 1, 0, 0, 0]), ['Employer']);
    expect(place!.height).toBeGreaterThan(0);
    expect(place!.top).toBeCloseTo(60 / 800);
  });

  it('are none on a scan', async () => {
    expect(await placesOf(page([]), ['Employer'])).toEqual([]);
  });
});

describe('DocumentView opened at a page', () => {
  const seen = vi.fn();
  beforeEach(() => {
    seen.mockReset();
    URL.createObjectURL = vi.fn(() => 'blob:1');
    URL.revokeObjectURL = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { value: 600, configurable: true });
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) { seen(this.dataset.page ?? (this.dataset.marked !== undefined ? 'mark' : '')); };
    HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
    const pages = [page([run('Cover', 60, 700)]), page([run('The Employer', 60, 700)])];
    providePdfLibrary(async () => ({ open: () => ({ promise: Promise.resolve({ numPages: 2, getMetadata: async () => ({}), getPage: async (n: number) => pages[n - 1]! }), destroy: async () => {} }) }));
  });
  afterEach(() => {
    providePdfLibrary(null);
    delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
    delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  });
  const file = new Blob(['%PDF-1.7'], { type: 'application/pdf' });

  it('goes to the words, marked on that page only', async () => {
    const { container } = render(<DocumentView file={file} name="a.pdf" page={2} mark={['Employer', 'Cover']} />);
    await waitFor(() => expect(seen).toHaveBeenCalledWith('mark'));
    expect(container.querySelectorAll('[data-page="2"] [data-marked]')).toHaveLength(1);
    expect(container.querySelector('[data-page="1"] [data-marked]')).toBeNull();
  });

  it('goes to the page itself when nothing on it can be marked, and to the last one when there is no such page', async () => {
    const { rerender } = render(<DocumentView file={file} name="a.pdf" page={9} />);
    await waitFor(() => expect(seen).toHaveBeenLastCalledWith('2'));
    rerender(<DocumentView file={file} name="a.pdf" page={1} mark={['absent']} />);
    await waitFor(() => expect(seen).toHaveBeenLastCalledWith('1'));
  });

  it('stays at the top when no page is asked for', async () => {
    render(<DocumentView file={file} name="a.pdf" />);
    await screen.findByRole('img', { name: 'a.pdf, page 2 of 2' });
    expect(seen).not.toHaveBeenCalled();
  });
});
