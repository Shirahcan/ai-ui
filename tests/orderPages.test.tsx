import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PageTools, pageOrderApi, providePdfLibrary, type PageOrder, type PageOrderApi, type PageToolsApi } from '../src/documents';
import { added, pagesOf, removed, splitAt, turned, type Doc, type Turn } from '../src/documents/pages/arrange';
import { orderedInto } from '../src/documents/pages/pageOrder';

const order = (pages: (number | [number, Turn])[], sure: PageOrder['sure'] = 'high'): PageOrder => ({ sure, pages: pages.map((p) => ({ page: typeof p === 'number' ? p : p[0], turn: typeof p === 'number' ? 0 : p[1], blank: false, seen: true })) });
const at = (docs: Doc[]) => docs.map((d) => d.pages.map((p) => `${p.file}${p.page}${p.rotate ? `@${p.rotate}` : ''}`).join(' '));
const key = (docs: Doc[], i: number) => new Set([pagesOf(docs)[i]!.key]);

describe('pages put in the order answered', () => {
  it('moves and turns them, and says when nothing changed', () => {
    const docs = added(added([], 'a', 2, 'one'), 'b', 1, 'two');
    expect(at(orderedInto(docs, pagesOf(docs), order([3, [1, 90], 2])))).toEqual(['b1 a1@90 a2']);
    expect(orderedInto(docs, pagesOf(docs), order([1, 2, 3]))).toBe(docs);
  });

  it('never joins or cuts a document the person made', () => {
    const one = added([], 'a', 4, 'one');
    const docs = splitAt(one, pagesOf(one)[2]!.key);
    expect(at(orderedInto(docs, pagesOf(docs), order([4, 2, 1, 3])))).toEqual(['a2 a1', 'a4 a3']);
  });

  it('leaves what the person did meanwhile as they did it', () => {
    const sentFrom = added([], 'a', 4, 'one');
    const sent = pagesOf(sentFrom);
    let docs = turned(removed(sentFrom, key(sentFrom, 0)), new Set([sent[1]!.key]), 270);
    docs = added(docs, 'b', 1, 'letter');
    expect(at(orderedInto(docs, sent, order([1, 4, 3, [2, 90]])))).toEqual(['a4 b1 a3 a2@270']);
  });

  it('adds the turn to the one that was sent', () => {
    const docs = turned(added([], 'a', 1, 'one'), key(added([], 'a', 1, 'one'), 0));
    const turnedOnce = turned(docs, key(docs, 0), 270);
    expect(at(orderedInto(turnedOnce, pagesOf(turnedOnce), order([[1, 180]])))).toEqual(['a1@90']);
  });
});

describe('pageOrderApi', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const run = (over = {}) => ({ id: 'o1', status: 'working', step: 1, steps: 3, error: null, sure: null, pages: null, ...over });

  it('sends the pages as they stand and follows the run', async () => {
    const post = vi.fn(async (_path: string, _form: FormData) => run({ status: 'queued', step: 0 }));
    const get = vi.fn().mockResolvedValueOnce(run()).mockResolvedValueOnce(run({ status: 'ready', step: 3, sure: 'medium', pages: order([2, 1]).pages }));
    const asked = pageOrderApi({ post, get }, 'v1/ai/order-pages').order([new File(['x'], 'a.jpg')], [{ file: 0, page: 1, rotate: 90 }], () => {}, new AbortController().signal);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await asked).toEqual({ ...order([2, 1]), sure: 'medium' });
    expect(post.mock.calls[0]![1].get('pages')).toBe('[{"file":0,"page":1,"rotate":90}]');
    expect(get.mock.calls[0]![0]).toBe('v1/ai/order-pages/o1');
  });
});

describe('PageTools with order', () => {
  let answer: { found: (o: PageOrder) => void; fails: (e: Error) => void; signal: AbortSignal };
  const ask = vi.fn();
  const api: PageOrderApi = { order: (files, pages, onProgress, signal) => new Promise((found, fails) => {
    ask(files, pages);
    onProgress(0.5);
    answer = { found, fails, signal };
  }) };
  const pdf = (pages: number) => ({
    numPages: pages,
    getMetadata: async () => ({ info: {} }),
    getPage: async () => ({
      getViewport: ({ scale }: { scale: number }) => ({ width: 612 * scale, height: 792 * scale }),
      render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
      getTextContent: async () => ({ items: [{ str: 'x' }] }),
    }),
  });
  const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
  const open = async (pages: number, props = {}) => {
    providePdfLibrary(async () => ({ open: () => ({ promise: Promise.resolve(pdf(pages)), destroy: async () => {} }) }));
    render(<PageTools api={{} as PageToolsApi} order={api} start={[new File(['%PDF-1.7'], 'scan.pdf')]} {...props} />);
    await screen.findAllByRole('checkbox');
  };
  beforeEach(() => {
    ask.mockClear();
    HTMLCanvasElement.prototype.toDataURL = vi.fn(() => 'data:image/jpeg;base64,x');
  });
  afterEach(() => {
    cleanup();
    providePdfLibrary(null);
  });

  it('puts them in order, and one Undo puts them back and takes the words away', async () => {
    await open(3);
    press('Put these in order');
    expect(screen.getByText('Reading the pages (50%)')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Put these in order' }) as HTMLButtonElement).disabled).toBe(true);
    expect(ask.mock.calls[0]![1]).toEqual([1, 2, 3].map((page) => ({ file: 0, page, rotate: 0 })));
    await act(async () => answer.found(order([3, 1, 2])));
    expect(screen.getByText(/^Your pages are in reading order/)).toBeTruthy();
    press('Undo');
    expect(screen.queryByText(/^Your pages are in reading order/)).toBeNull();
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
  });

  it('says when it was unsure and when there was nothing to move', async () => {
    await open(2);
    press('Put these in order');
    await act(async () => answer.found(order([2, 1], 'low')));
    expect(screen.getByText(/Please check each one/)).toBeTruthy();
    press('Put these in order');
    await act(async () => answer.found(order([1, 2])));
    expect(screen.getByText(/already look in order/)).toBeTruthy();
    press('Close');
    expect(screen.queryByText(/already look in order/)).toBeNull();
  });

  it('can be stopped, and a failure leaves the pages as they were', async () => {
    const onError = vi.fn();
    await open(2, { onError });
    press('Put these in order');
    press('Stop');
    expect(answer.signal.aborted).toBe(true);
    await act(async () => answer.found(order([2, 1])));
    expect(screen.queryByText(/^Your pages are in reading order/)).toBeNull();
    press('Put these in order');
    await act(async () => answer.fails(new Error('These pages cannot be put in order right now.')));
    expect(screen.getByRole('alert').textContent).toContain('cannot be put in order right now');
    expect(onError).toHaveBeenCalledTimes(1);
  });

  it('is not offered for one page or without it, and too many are refused before anything is sent', async () => {
    await open(1);
    expect(screen.queryByRole('button', { name: 'Put these in order' })).toBeNull();
    cleanup();
    await open(2, { order: undefined });
    expect(screen.queryByRole('button', { name: 'Put these in order' })).toBeNull();
    cleanup();
    await open(61);
    press('Put these in order');
    expect(screen.getByRole('alert').textContent).toContain('Up to 60 pages');
    expect(ask).not.toHaveBeenCalled();
  });
});
