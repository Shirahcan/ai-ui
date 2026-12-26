import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { CompareKept, CompareTool, CompareView, providePdfLibrary, type CompareApi, type CompareKeptProps, type CompareRequests, type CompareChange, type CompareState, type Comparison } from '../src/documents';
import { pageList, wordsThatDiffer } from '../src/documents/compare';
import { COMPARE_POLL_MS } from '../src/documents/useComparison';

const size = { width: 600, height: 800 };
const change = (over: Partial<CompareChange> = {}): CompareChange => ({
  id: 'c1', kind: 'changed', moved: false, scan: false, page_before: 0, page_after: 1, says: 'Refunds now take 40 days.',
  before: 'refunds within 14 days', after: 'refunds within 40 days',
  rects_before: [{ page: 0, rect: [60, 80, 120, 96] }], rects_after: [{ page: 1, rect: [60, 400, 120, 416] }], ...over,
});
const found = (over: Partial<Comparison> = {}): Comparison => ({
  summary: null, same: false, changes: [change()], left_out: 0, renumbered: [], unread: { before: [], after: [] },
  pictures: { before: [], after: [] }, pages: { before: [size], after: [size, size] }, ...over,
});
const ready = (comparison: Comparison): CompareState => ({
  id: 'x', status: 'ready', step: 4, steps: 4, error: null, names: { before: 'sent.docx', after: 'back.pdf' }, comparison,
});
const working = (step: number, steps: number): CompareState => ({ ...ready(found()), status: 'working', step, steps, comparison: null });
const api = (state: CompareApi['state']): CompareApi => ({ state, file: vi.fn(async () => new Blob(['%PDF-'], { type: 'application/pdf' })) });

const withPages = (width: number) => {
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { value: width, configurable: true });
  const page = { getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
    render: () => ({ promise: Promise.resolve(), cancel: () => {} }), getTextContent: async () => ({ items: [{ str: 'words' }] }) };
  providePdfLibrary(async () => ({ open: () => ({ promise: Promise.resolve({ numPages: 2, getPage: async () => page, getMetadata: async () => ({}) }), destroy: async () => {} }) }));
};

beforeEach(() => {
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  providePdfLibrary(null);
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
});

describe('CompareView', () => {
  it('says how far it is, then what changed, with the words that differ marked', async () => {
    vi.useFakeTimers();
    const state = vi.fn<CompareApi['state']>().mockResolvedValueOnce(working(1, 4)).mockRejectedValueOnce(new Error('offline')).mockResolvedValue(ready(found({ summary: 'Refunds take longer.' })));
    const { container } = render(<CompareView api={api(state)} />);
    await act(async () => {});
    expect(screen.getByRole('status').textContent).toContain('Step 2 of 4');
    await act(async () => { await vi.advanceTimersByTimeAsync(COMPARE_POLL_MS); });
    expect(screen.getByText('Comparing the two versions')).toBeTruthy();   // one dropped answer is not the end
    await act(async () => { await vi.advanceTimersByTimeAsync(COMPARE_POLL_MS); });
    expect(screen.getByRole('heading', { name: '1 change' })).toBeTruthy();
    expect(screen.getByText('Refunds take longer.')).toBeTruthy();
    expect(screen.getByText('Refunds now take 40 days.')).toBeTruthy();
    expect([container.querySelector('del')?.textContent?.trim(), container.querySelector('ins')?.textContent?.trim()]).toEqual(['14', '40']);
    expect(screen.getByText('page 1, now page 2')).toBeTruthy();
    expect(screen.getByText(/written by AI/)).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(COMPARE_POLL_MS * 5); });
    expect(state).toHaveBeenCalledTimes(3);
  });

  it('only says nothing changed when every page was read', async () => {
    const { rerender } = render(<CompareView api={api(async () => ready(found({ same: true, changes: [] })))} />);
    expect(await screen.findByRole('heading', { name: 'Nothing changed' })).toBeTruthy();
    rerender(<CompareView api={api(async () => ready(found({ changes: [], unread: { before: [], after: [1, 4] } })))} />);
    expect(await screen.findByRole('heading', { name: 'No changes found in the pages that could be read' })).toBeTruthy();
    expect(screen.getByText('Later version: pages 2 and 5 could not be read. Check them yourself.')).toBeTruthy();
    expect(screen.queryByText('Nothing changed')).toBeNull();
    rerender(<CompareView api={api(async () => ready(found({ changes: [], renumbered: [{ words_before: '4.', words_after: '5.' }, { words_before: '5.', words_after: '6.' }] })))} />);
    expect(await screen.findByRole('heading', { name: 'Only clause numbers changed' })).toBeTruthy();
    expect(screen.getByText('Clause numbers shifted, for example 4 is now 5, and 1 more.')).toBeTruthy();
  });

  it('puts the two side by side, marks every change, and steps through them', async () => {
    withPages(1200);
    const two = change({ id: 'c2', kind: 'added', says: null, before: '', after: 'No refund after day 40.', page_before: null, near: 0, rects_before: [], rects_after: [{ page: 1, rect: [60, 500, 300, 516] }] });
    const { container } = render(<CompareView api={api(async () => ready(found({ changes: [change(), two] })))} />);
    const later = await screen.findByRole('region', { name: 'Later version: back.pdf', hidden: false }).catch(() => screen.getAllByLabelText('Later version: back.pdf')[0]!);
    expect(screen.getAllByLabelText('Earlier version: sent.docx').length).toBeGreaterThan(0);
    await waitFor(() => expect(later.querySelectorAll('[data-page="2"] button').length).toBe(2));
    const mark = container.querySelector('[data-page="1"] button') as HTMLElement;
    expect([mark.style.left, mark.style.top, mark.style.width, mark.style.height]).toEqual(['10%', '10%', '10%', '2%']);
    expect(screen.getByText('1 of 2')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Previous change' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Next change' }));
    expect(screen.getByText('2 of 2')).toBeTruthy();
    expect(within(screen.getByRole('status')).getByText('No refund after day 40.')).toBeTruthy();
    fireEvent.click(mark);
    expect(screen.getByText('1 of 2')).toBeTruthy();
  });

  it('opens as a list on a phone, and shows one version at a time', async () => {
    withPages(360);
    const gone = change({ id: 'c2', kind: 'removed', says: null, after: '', before: 'You may cancel.', page_after: null, rects_after: [] });
    render(<CompareView api={api(async () => ready(found({ changes: [change(), gone] })))} />);
    expect((await screen.findAllByRole('listitem')).length).toBe(2);
    expect(screen.queryByLabelText('Later version: back.pdf')).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Show on the page' })[1]!);
    expect(screen.getByText('2 of 2')).toBeTruthy();
    expect(screen.queryAllByLabelText('Later version: back.pdf')).toHaveLength(0);   // it only stands in the earlier one
    expect(screen.getAllByLabelText('Earlier version: sent.docx').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Later version' }));
    expect(screen.getAllByLabelText('Later version: back.pdf').length).toBeGreaterThan(0);
  });

  it('a failed or lost comparison says why', async () => {
    const onError = vi.fn();
    const { rerender } = render(<CompareView api={api(async () => ({ ...working(0, 0), status: 'failed', error: 'The later version: The document is locked with a password.' }))} />);
    expect((await screen.findByRole('alert')).textContent).toContain('locked with a password');
    const state = vi.fn().mockRejectedValueOnce(Object.assign(new Error('This comparison is no longer kept.'), { status: 404 })).mockResolvedValue(ready(found()));
    rerender(<CompareView api={api(state)} onError={onError} />);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('no longer kept'));
    expect(onError).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: '1 change' })).toBeTruthy();
  });

  it('takes the words of the product', async () => {
    render(<CompareView api={api(async () => ready(found()))} labels={{ before: 'What you sent', after: 'What came back' }} />);
    expect(await screen.findByText('What came back')).toBeTruthy();
  });
});

describe('CompareTool', () => {
  const Kept = ({ requests, onError }: { requests: CompareRequests; onError?: (e: unknown) => void }) => {
    const [id, setId] = useState<string | null>(null);
    return <CompareTool path="/api/ai/compare" requests={requests} current={id} onCurrent={setId} onError={onError} locale="fr" />;
  };
  const choose = (label: string, name: string, size = 10) => {
    const file = new File(['x'], name);
    Object.defineProperty(file, 'size', { value: size });
    fireEvent.change(document.querySelector(`input[aria-label="${label}"]`)!, { target: { files: [file] } });
  };

  it('two files are sent in the order a person put them, then what changed is shown, in French', async () => {
    const upload = vi.fn(async (_url: string, _form: FormData) => ({ id: 'a/b' }));
    const json = vi.fn(async () => ready(found({ unread: { before: [0, 2], after: [] } })));
    render(<Kept requests={{ upload, json, file: async () => new Blob([]) }} />);
    const go = screen.getByRole('button', { name: 'Comparer' }) as HTMLButtonElement;
    expect(go.disabled).toBe(true);
    choose('Version antérieure', 'big.pdf', 16 * 1024 * 1024);
    expect(screen.getByRole('alert').textContent).toBe('Ce fichier dépasse 15 Mo.');
    choose('Version antérieure', 'new.pdf');
    expect(screen.queryByRole('alert')).toBeNull();
    choose('Version ultérieure', 'old.docx');
    fireEvent.click(screen.getByRole('button', { name: 'Inverser les deux' }));
    fireEvent.click(go);
    expect(await screen.findByRole('heading', { name: '1 changement' })).toBeTruthy();
    const form = upload.mock.calls[0]![1];
    expect([upload.mock.calls[0]![0], (form.get('before') as File).name, (form.get('after') as File).name, form.get('language')]).toEqual(['/api/ai/compare', 'old.docx', 'new.pdf', 'French']);
    expect(json).toHaveBeenCalledWith('GET', '/api/ai/compare/a%2Fb');
    expect(screen.getByText('Version antérieure : les pages 1 et 3 n’ont pas pu être lues. Vérifiez-les vous-même.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Comparer deux autres fichiers' }));
    expect((screen.getByRole('button', { name: 'Comparer' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('a refusal is said, and the files are still there', async () => {
    const onError = vi.fn();
    const upload = vi.fn(async () => { throw new Error('The later version is locked with a password.'); });
    render(<Kept requests={{ upload, json: vi.fn(), file: vi.fn() }} onError={onError} />);
    choose('Version antérieure', 'a.pdf');
    choose('Version ultérieure', 'b.pdf');
    fireEvent.click(screen.getByRole('button', { name: 'Comparer' }));
    expect((await screen.findByRole('alert')).textContent).toBe('The later version is locked with a password.');
    expect([screen.getByText('a.pdf'), screen.getByText('b.pdf')].length).toBe(2);
    expect(onError).toHaveBeenCalledTimes(1);
  });
});

describe('CompareKept', () => {
  const documents = [
    { id: 'a1', name: 'Service agreement', about: 'Signed 3 March' },
    { id: 'a2', name: 'Service agreement', about: 'Signed 9 May' },
    { id: 'a3', name: 'Addendum' },
  ];
  const Kept = ({ held = documents, start, onError }: { held?: typeof documents; start: CompareKeptProps['start']; onError?: (e: unknown) => void }) => {
    const [id, setId] = useState<string | null>(null);
    return <CompareKept documents={held} start={start} path="/api/ai/compare" requests={{ json: async () => ready(found()), file: async () => new Blob([]) }} current={id} onCurrent={setId} onError={onError} />;
  };
  const pick = (label: string) => screen.getByLabelText(label) as HTMLSelectElement;

  it('offers the last two, never compares one with itself, and shows what changed', async () => {
    const start = vi.fn(async () => working(0, 4));
    render(<Kept start={start} />);
    expect([pick('Earlier version').value, pick('Later version').value]).toEqual(['a2', 'a3']);
    expect(within(pick('Earlier version')).getByRole('option', { name: 'Service agreement (Signed 3 March)' })).toBeTruthy();
    fireEvent.change(pick('Later version'), { target: { value: 'a2' } });
    expect((screen.getByRole('button', { name: 'Compare' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toBe('Choose two different documents.');
    fireEvent.change(pick('Later version'), { target: { value: 'a1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Swap the two' }));
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    expect(await screen.findByRole('heading', { name: '1 change' })).toBeTruthy();
    expect(start).toHaveBeenCalledWith('a1', 'a2', 'English');
    fireEvent.click(screen.getByRole('button', { name: 'Compare two others' }));
    expect(pick('Later version').value).toBe('a3');
  });

  it('says why it was refused, and that one document is not enough', async () => {
    const onError = vi.fn();
    const { rerender } = render(<Kept start={async () => { throw new Error('That agreement is not signed yet.'); }} onError={onError} />);
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    expect((await screen.findByRole('alert')).textContent).toBe('That agreement is not signed yet.');
    expect(onError).toHaveBeenCalledTimes(1);
    rerender(<Kept held={documents.slice(0, 1)} start={vi.fn()} />);
    expect(screen.getByText('There must be two documents here before they can be compared.')).toBeTruthy();
  });
});

describe('the words that differ', () => {
  it('marks only those, and leaves every other character as it was', () => {
    const { before, after } = wordsThatDiffer('The fee, "$2,500", is due.\nNo refund.', 'The fee “$3,500” is due now.\nNo refund.');
    expect(before.map((p) => p.text).join('')).toBe('The fee, "$2,500", is due.\nNo refund.');
    expect(after.map((p) => p.text).join('')).toBe('The fee “$3,500” is due now.\nNo refund.');
    expect(before.filter((p) => p.differs).map((p) => p.text.trim())).toEqual(['"$2,500",']);
    expect(after.filter((p) => p.differs).map((p) => p.text.trim())).toEqual(['“$3,500”', 'now.']);
  });

  it('pages are counted as a person counts them', () => {
    expect([pageList([]), pageList([1]), pageList([1, 4]), pageList([1, 2, 4])]).toEqual(['', '2', '2 and 5', '2, 3 and 5']);
  });
});
