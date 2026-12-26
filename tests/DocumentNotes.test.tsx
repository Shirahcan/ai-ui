import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentNotes, documentNotesApi, providePdfLibrary, type DocumentNote, type DocumentNotesState, type PdfFile } from '../src/documents';

const note = (id: string, over: Partial<DocumentNote> = {}): DocumentNote => ({
  id, page: 1, x: 0.5, y: 0.5, w: null, h: null, text: `Do ${id}`, by: 'Dara Dates', mine: false, by_team: true,
  at: '2026-12-26 05:40:00', sent_at: null, done_at: null, answers: [], ...over });
const state = (notes: DocumentNote[], over: Partial<DocumentNotesState> = {}): DocumentNotesState => ({ team: true, may_write: true, sent_to: 'Maria Garcia', notes, ...over });
const settle = () => act(async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); });

const pages: PdfFile = {
  numPages: 2,
  getMetadata: async () => ({ info: {} }),
  getPage: async () => ({
    getViewport: ({ scale }: { scale: number }) => ({ width: 600 * scale, height: 800 * scale }),
    render: () => ({ promise: Promise.resolve(), cancel: () => {} }),
    getTextContent: async () => ({ items: [] }),
  }),
} as PdfFile;
const FILE = new Blob(['%PDF-1.7'], { type: 'application/pdf' });

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:1');
  URL.revokeObjectURL = vi.fn();
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { value: 600, configurable: true });
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
  HTMLElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 600, height: 800, right: 600, bottom: 800, x: 0, y: 0, toJSON: () => '' });
  Element.prototype.scrollIntoView = vi.fn();
  if (!globalThis.CSS?.escape) vi.stubGlobal('CSS', { escape: (s: string) => s });
  providePdfLibrary(async () => ({ open: () => ({ promise: Promise.resolve(pages), destroy: async () => {} }) }));
});
afterEach(() => {
  cleanup();
  providePdfLibrary(null);
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
});

async function open(first: DocumentNotesState, after = first, props = {}) {
  const json = vi.fn(async (method: string) => (method === 'GET' ? first : after));
  const api = documentNotesApi('/d/notes', { json });
  render(<DocumentNotes file={FILE} name="lease.pdf" api={api} {...props} />);
  await screen.findByRole('img', { name: 'lease.pdf, page 2 of 2' });
  await settle();
  return json;
}
const mouse = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', el: Element, x: number, y: number, pointerType = 'mouse') => {
  const e = new MouseEvent(type.toLowerCase(), { bubbles: true, clientX: x, clientY: y, button: 0 });
  Object.assign(e, { pointerId: 1, pointerType });
  fireEvent(el, e);
};
const write = async (text: string) => {
  fireEvent.change(screen.getByLabelText('What should be done here?'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Save note' }));
  await settle();
};

describe('notes on a page', () => {
  it('takes a box drawn with the mouse, in fractions of the page', async () => {
    const changed = vi.fn();
    const json = await open(state([]), state([note('a')]), { onChanged: changed });
    fireEvent.click(screen.getByRole('button', { name: 'Add a note' }));
    const sheet = screen.getByRole('button', { name: 'Put the note on page 2' });
    // Chromium throws this for a press that is no live pointer, which is what a recorded walk makes.
    sheet.setPointerCapture = () => { throw new DOMException('No active pointer', 'NotFoundError'); };
    mouse('pointerDown', sheet, 300, 400);
    mouse('pointerMove', sheet, 120, 200);
    mouse('pointerUp', sheet, 150, 200);
    expect(screen.getByText('Maria Garcia sees nothing until you send it.')).toBeTruthy();
    await write('Sign here');
    expect(json).toHaveBeenLastCalledWith('POST', '/d/notes', { page: 2, x: 0.25, y: 0.25, w: 0.25, h: 0.25, text: 'Sign here' });
    expect(changed).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Put the note on page 2' })).toBeNull();
  });

  it('takes a press of a finger as a point, and never a drag, which scrolls', async () => {
    const json = await open(state([]));
    fireEvent.click(screen.getByRole('button', { name: 'Add a note' }));
    const sheet = screen.getByRole('button', { name: 'Put the note on page 1' });
    mouse('pointerDown', sheet, 60, 80, 'touch');
    mouse('pointerUp', sheet, 60, 300, 'touch');
    expect(screen.queryByLabelText('What should be done here?')).toBeNull();
    fireEvent.click(sheet, { detail: 1, clientX: 60, clientY: 80 });
    await write('Date missing');
    expect(json).toHaveBeenLastCalledWith('POST', '/d/notes', { page: 1, x: 0.1, y: 0.1, w: null, h: null, text: 'Date missing' });
  });

  it('is placed, moved and made a box from the keyboard', async () => {
    const json = await open(state([]));
    fireEvent.click(screen.getByRole('button', { name: 'Add a note' }));
    fireEvent.click(screen.getByRole('button', { name: 'Put the note on page 1' }), { detail: 0 });
    const place = () => screen.getByRole('button', { name: /Where the note goes on page 1/ });
    fireEvent.keyDown(place(), { key: 'ArrowUp' });
    fireEvent.keyDown(place(), { key: 'ArrowRight', shiftKey: true });
    await write('Here');
    const [, , body] = json.mock.calls.at(-1) as unknown as [string, string, { x: number; y: number; w: number; h: number }];
    expect([body.x, body.y].map((n) => n.toFixed(2))).toEqual(['0.50', '0.49']);
    expect([body.w, body.h].map((n) => n.toFixed(3))).toEqual(['0.022', '0.012']);
  });

  it('brings the place into view when it lands where the window is not looking, and leaves the page alone while it is sized', async () => {
    const seen: Element[] = [];
    const was = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function look(this: Element) { seen.push(this); };
    try {
      await open(state([]));
      fireEvent.click(screen.getByRole('button', { name: 'Add a note' }));
      fireEvent.click(screen.getByRole('button', { name: 'Put the note on page 1' }), { detail: 0 });
      const place = screen.getByRole('button', { name: /Where the note goes on page 1/ });
      expect(seen).toEqual([place]);
      fireEvent.keyDown(place, { key: 'ArrowRight', shiftKey: true });
      expect(seen).toHaveLength(1);
      fireEvent.keyDown(place, { key: 'ArrowDown' });
      expect(seen).toHaveLength(2);
    } finally {
      Element.prototype.scrollIntoView = was;
    }
  });

  it('closes its menu on Escape without the modal around it hearing, and walks it by arrow', async () => {
    await open(state([note('a')]));
    const heard = vi.fn();
    document.addEventListener('keydown', heard, true);
    const trigger = screen.getByRole('button', { name: 'Actions for note 1' });
    fireEvent.click(trigger);
    expect(document.activeElement?.textContent).toBe('Send');
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(document.activeElement?.textContent).toBe('Remove');
    heard.mockClear();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    document.removeEventListener('keydown', heard, true);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(heard).not.toHaveBeenCalled();
  });

  it('says which are only the team’s, on the page and in the list, and sends the rest together', async () => {
    const json = await open(state([note('a'), note('b', { sent_at: '2026-12-26 05:41:00' }), note('c', { done_at: '2026-12-26 05:42:00' })]));
    expect(screen.getByRole('button', { name: 'Note 1, Only your team: Do a' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Note 2, Sent: Do b' })).toBeTruthy();
    const cards = screen.getAllByRole('listitem');
    expect(cards[0]!.textContent).toContain('Only your team');
    expect(cards[1]!.textContent).toContain('Sent to Maria Garcia');
    // Sent words stay as they were read.
    const menuOf = (n: number) => {
      fireEvent.click(screen.getByRole('button', { name: `Actions for note ${n}` }));
      const said = screen.getAllByRole('menuitem').map((i) => i.textContent);
      fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
      return said;
    };
    expect(menuOf(1)).toEqual(['Send', 'Answer', 'Change', 'Mark as done', 'Remove']);
    expect(menuOf(2)).toEqual(['Answer', 'Mark as done', 'Remove']);
    expect(screen.queryByRole('menu')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Send 1 note to Maria Garcia' }));
    await settle();
    expect(json).toHaveBeenLastCalledWith('POST', '/d/notes/send', {});
  });

  it('warns who will read an answer, and asks before a sent note is removed', async () => {
    const json = await open(state([note('b', { sent_at: '2026-12-26 05:41:00', answers: [{ ...note('x'), text: 'She forgets', team_only: true }] })]));
    expect(screen.getByText(/Only your team sees this/)).toBeTruthy();
    const pick = (name: string) => {
      fireEvent.click(screen.getByRole('button', { name: 'Actions for note 1' }));
      fireEvent.click(screen.getByRole('menuitem', { name }));
    };
    pick('Answer');
    expect(screen.getByText('Maria Garcia will see this answer.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: 'Thank you' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save answer' }));
    await settle();
    expect(json).toHaveBeenLastCalledWith('POST', '/d/notes/b/answers', { text: 'Thank you' });
    pick('Remove');
    expect(screen.getByRole('alert').textContent).toContain('Maria Garcia will no longer see it');
    fireEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(json).toHaveBeenLastCalledWith('DELETE', '/d/notes/b'));
  });

  it('lets whoever it was sent to answer and finish it, and nothing else', async () => {
    const json = await open(state([note('b', { sent_at: '2026-12-26 05:41:00' })], { team: false, sent_to: null }));
    for (const name of ['Add a note', 'Send', 'Change', 'Remove', 'Actions for note 1']) expect(screen.queryByRole('button', { name })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show note 1 on the page' }));
    expect(screen.getByRole('button', { name: /^Note 1/ }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Mark as done' }));
    await settle();
    expect(json).toHaveBeenLastCalledWith('PUT', '/d/notes/b/done', { done: true });
  });

  it('keeps what was typed when saving fails, and speaks French', async () => {
    const onError = vi.fn();
    const api = documentNotesApi('/d', { json: async (m) => { if (m !== 'GET') throw new Error('no'); return state([]); } });
    render(<DocumentNotes file={FILE} name="a.pdf" api={api} onError={onError} locale="fr" />);
    await settle();
    fireEvent.click(await screen.findByRole('button', { name: 'Ajouter une note' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Placer la note sur la page 1' }), { detail: 0 });
    fireEvent.change(screen.getByLabelText('Que faut-il faire ici ?'), { target: { value: 'Signer' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer la note' }));
    await settle();
    expect(onError).toHaveBeenCalled();
    expect((screen.getByLabelText('Que faut-il faire ici ?') as HTMLTextAreaElement).value).toBe('Signer');
  });

  it('saves a copy with the notes on it, where the server offers one, and says when private ones are in it', async () => {
    const saved: string[] = [];
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { saved.push(this.download); });
    const json = await open(state([note('a')], { copy: true }), { name: 'lease (notes).pdf', pdf: btoa('%PDF-copy') } as never);
    expect(screen.getByText(/also has the notes only your team sees/)).toBeTruthy();
    json.mockImplementation(async () => ({ name: 'lease (notes).pdf', pdf: btoa('%PDF-copy') }) as never);
    fireEvent.click(screen.getByRole('button', { name: 'Download with the notes' }));
    await waitFor(() => expect(saved).toEqual(['lease (notes).pdf']));
    expect(json).toHaveBeenLastCalledWith('GET', expect.stringMatching(/^\/d\/notes\/copy\?locale=en&tz=/));
    click.mockRestore();
    cleanup();
    await open(state([note('a')]));
    expect(screen.queryByRole('button', { name: 'Download with the notes' })).toBeNull();
  });

  const place = async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Add a note' }));
    const sheet = screen.getByRole('button', { name: 'Put the note on page 1' });
    mouse('pointerDown', sheet, 300, 400);
    mouse('pointerUp', sheet, 300, 400);
    await settle();
    return screen.getByLabelText('What should be done here?') as HTMLTextAreaElement;
  };

  it('drafts the note when asked, keeps it open to change, and gives back what the person had written', async () => {
    const json = await open(state([], { drafts: true }));
    const text = await place();
    fireEvent.change(text, { target: { value: 'sign' } });
    json.mockImplementation(async () => ({ draft: 'd1', ready: true, text: 'Please sign on this line.' }) as never);
    fireEvent.click(screen.getByRole('button', { name: 'Draft it for me' }));
    expect(text.readOnly).toBe(true);
    await settle();
    expect(json).toHaveBeenLastCalledWith('POST', '/d/notes/draft', expect.objectContaining({ page: 1, x: 0.5, y: 0.5, text: 'sign', locale: 'en' }));
    expect(text.value).toBe('Please sign on this line.');
    expect(text.readOnly).toBe(false);
    expect(screen.getByRole('status').textContent).toMatch(/Read it before you save it/);
    fireEvent.click(screen.getByRole('button', { name: 'Bring back my words' }));
    expect(text.value).toBe('sign');
  });

  it('waits for a draft, says when there is nothing to do there, and leaves the words alone when it fails', async () => {
    const onError = vi.fn();
    const json = await open(state([], { drafts: true }), undefined, { onError });
    const text = await place();
    vi.useFakeTimers();
    try {
      json.mockImplementation(async (method: string) => (method === 'POST' ? { draft: 'd 1', ready: false, text: null } : { draft: 'd 1', ready: true, text: null }) as never);
      fireEvent.click(screen.getByRole('button', { name: 'Draft it for me' }));
      await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
      expect(json).toHaveBeenLastCalledWith('GET', '/d/notes/draft?draft=d%201');
      expect(screen.getByText(/Nothing here plainly needs doing/)).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
    fireEvent.change(text, { target: { value: 'mine' } });
    json.mockImplementation(async () => { throw new Error('busy'); });
    fireEvent.click(screen.getByRole('button', { name: 'Draft it for me' }));
    await settle();
    expect(onError).toHaveBeenCalledOnce();
    expect(text.value).toBe('mine');
  });

  it('offers no draft where the server does not', async () => {
    await open(state([]));
    await place();
    expect(screen.queryByRole('button', { name: 'Draft it for me' })).toBeNull();
  });
});
