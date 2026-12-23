import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TranslatedDocument, type TranslatedDocumentApi, type TranslatedDocumentState } from '../src/documents';

const L = (code: string, name: string, own_name = name, likely = false) => ({ code, name, own_name, likely });
const ALL = [L('ar', 'Arabic', 'العربية'), L('en', 'English'), L('fr', 'French', 'Français'), L('pt', 'Portuguese', 'Português'), L('es', 'Spanish', 'Español')];

const french: TranslatedDocumentState = {
  offer: 'view', language: 'fr', language_name: 'French', language_corrected: false,
  languages: [L('en', 'English', 'English', true), L('ar', 'Arabic', 'العربية'), L('pt', 'Portuguese', 'Português'), L('es', 'Spanish', 'Español')],
  document_languages: ALL, target: 'en', translation: null,
};
const made = (status: 'queued' | 'ready' | 'failed', version = 'v1', target = 'en', extra = {}): TranslatedDocumentState => ({
  ...french, target, translation: { status, version, needs_review: false, corrections: 0, corrections_unplaced: 0, error: null, ...extra },
});

function fake(over: Partial<Record<keyof TranslatedDocumentApi, unknown>> = {}) {
  return {
    state: vi.fn(async () => french),
    check: vi.fn(async () => ({ ...french, offer: 'checking' })),
    choose: vi.fn(async (t: string) => made('ready', 'v1', t)),
    correctLanguage: vi.fn(async () => ({ ...french, language: 'pt', language_name: 'Portuguese', language_corrected: true })),
    passages: vi.fn(async () => [
      { original: 'Motif : fonds insuffisants', text: 'Reason: low funds', first_text: 'Reason: low funds', corrected: false },
      { original: 'Lettre de refus', text: 'Refusal letter', first_text: 'Letter of no', corrected: true },
    ]),
    correctPassage: vi.fn(async () => made('ready', 'v2')),
    report: vi.fn(async () => undefined),
    file: vi.fn(async () => new Blob(['%PDF'], { type: 'application/pdf' })),
    original: vi.fn(async () => new Blob(['%PDF'], { type: 'application/pdf' })),
    ...over,
  } as unknown as { [K in keyof TranslatedDocumentApi]: ReturnType<typeof vi.fn> } & TranslatedDocumentApi;
}

const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
const press = async (name: string | RegExp) => { fireEvent.click(screen.getByRole('button', { name })); await settle(); };

async function open(api = fake(), onError = vi.fn()) {
  render(<TranslatedDocument api={api} fileName="acte.pdf" notice="Not a certified translation." onError={onError} />);
  await settle();
  return { api, onError };
}

let n = 0;
beforeEach(() => {
  URL.createObjectURL = vi.fn(() => `blob:${++n}`);
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('TranslatedDocument', () => {
  it('says what the document is in, offers the likely language first, never its own, and starts nothing by itself', async () => {
    const { api } = await open();
    expect(screen.getByText('French').closest('p')!.textContent).toContain('This document is in French.');
    const group = screen.getByRole('group', { name: 'View in' });
    expect(within(group).getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['View in English']);
    const list = within(group).getByRole('combobox', { name: 'Another language' });
    expect(within(list).getAllByRole('option').map((o) => o.textContent)).toEqual(['Another language', 'Arabic (العربية)', 'Portuguese (Português)', 'Spanish (Español)']);
    expect(api.choose).not.toHaveBeenCalled();
    expect(api.original).toHaveBeenCalledTimes(1);
    expect(screen.getByTitle('acte.pdf')).toBeTruthy();
  });

  it('a reader who may not change the words can still report a problem and set the language right', async () => {
    const { api } = await open(fake({ passages: undefined, correctPassage: undefined }));
    await press('View in English');
    expect(screen.queryByRole('button', { name: 'Correct a passage' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Not right?' })).toBeTruthy();
    await press('Report a problem');
    fireEvent.change(screen.getByRole('textbox', { name: 'What is wrong?' }), { target: { value: 'The dates' } });
    await press('Send report');
    expect(api.report).toHaveBeenCalledWith('en', 'The dates');
  });

  it('offers only the list when none of the reader\'s languages is left, never the first one by name', async () => {
    const languages = [L('am', 'Amharic', 'አማርኛ'), L('fr', 'French', 'Français')];
    await open(fake({ state: vi.fn(async () => ({ ...french, language: 'en', language_name: 'English', languages })) }));
    const group = screen.getByRole('group', { name: 'View in' });
    expect(within(group).queryAllByRole('button')).toEqual([]);
    fireEvent.change(within(group).getByRole('combobox', { name: 'Another language' }), { target: { value: 'fr' } });
    expect(within(group).getAllByRole('button').map((b) => b.textContent)).toEqual(['View in French']);
  });

  it('opens in a new tab, and says so instead of an empty frame where a browser draws no PDF in a page', async () => {
    await open();
    expect(screen.getByRole('link', { name: 'Open in a new tab' }).getAttribute('href')).toMatch(/^blob:/);
    cleanup();
    Object.defineProperty(navigator, 'pdfViewerEnabled', { value: false, configurable: true });
    try {
      await open();
      expect(screen.queryByTitle('acte.pdf')).toBeNull();
      expect(screen.getByText(/does not show a PDF inside a page/)).toBeTruthy();
      expect(screen.getByRole('link', { name: 'Open in a new tab' })).toBeTruthy();
    } finally {
      delete (navigator as { pdfViewerEnabled?: boolean }).pdfViewerEnabled;
    }
  });

  it('a language picked in the list waits for its button, then becomes the one shown', async () => {
    const { api } = await open();
    fireEvent.change(screen.getByRole('combobox', { name: 'Another language' }), { target: { value: 'es' } });
    expect(api.choose).not.toHaveBeenCalled();
    await press('View in Spanish');
    expect(api.choose).toHaveBeenCalledWith('es');
    expect(screen.getByRole('button', { name: 'View in Spanish' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('note').textContent).toBe('Working translation from French. Not a certified translation.');
    expect(screen.getByTitle('acte.pdf in Spanish')).toBeTruthy();
    await press('Original (French)');
    expect(screen.getByTitle('acte.pdf')).toBeTruthy();
  });

  it('asks again while the translation is written, and stops when it is ready', async () => {
    vi.useFakeTimers();
    const state = vi.fn().mockResolvedValueOnce(french).mockResolvedValueOnce(made('queued')).mockResolvedValue(made('ready'));
    const { api } = await open(fake({ state, choose: vi.fn(async () => made('queued')) }));
    await press('View in English');
    expect(screen.getByText(/Writing it in English/)).toBeTruthy();
    expect(screen.queryByText(/Something wrong/)).toBeNull();
    for (let i = 0; i < 4; i++) await act(async () => { await vi.advanceTimersByTimeAsync(2500); });
    expect(state).toHaveBeenCalledTimes(3);
    expect(state).toHaveBeenLastCalledWith('en');
    expect(api.file).toHaveBeenCalledWith('en');
  });

  it('a wrong language is set right, and one nobody could tell is asked for', async () => {
    const { api } = await open();
    await press('Not right?');
    const list = screen.getByRole('combobox', { name: 'The language this document is in' });
    expect(within(list).queryByRole('option', { name: /French/ })).toBeNull();
    fireEvent.change(list, { target: { value: 'pt' } });
    await press('Save language');
    expect(api.correctLanguage).toHaveBeenCalledWith('pt', 'en');
    expect(screen.getByText('Portuguese').closest('p')!.textContent).toContain('This document is in Portuguese (corrected).');
    cleanup();
    await open(fake({ state: vi.fn(async () => ({ ...french, language: null, language_name: null })) }));
    expect(screen.getByText(/could not be told/)).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'The language this document is in' })).toBeTruthy();
  });

  it('a passage is corrected and undone in place, and the pages are fetched again', async () => {
    const { api } = await open();
    await press('View in English');
    await press('Correct a passage');
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a passage' }), { target: { value: 'FONDS' } });
    expect(within(screen.getByRole('list', { name: 'Passages' })).getAllByRole('listitem')).toHaveLength(1);
    await press('Correct: Reason: low funds');
    fireEvent.change(screen.getByLabelText('It should say'), { target: { value: 'Ground: insufficient funds' } });
    await press('Save correction');
    expect(api.correctPassage).toHaveBeenCalledWith('en', 'Motif : fonds insuffisants', 'Ground: insufficient funds');
    expect(screen.getByText('Ground: insufficient funds')).toBeTruthy();
    expect(api.file).toHaveBeenCalledTimes(2);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Find a passage' }), { target: { value: 'refus' } });
    await press('Undo the correction: Refusal letter');
    expect(api.correctPassage).toHaveBeenLastCalledWith('en', 'Lettre de refus', null);
    expect(screen.getByText('Letter of no')).toBeTruthy();
  });

  it('a problem is reported, and a refusal keeps the words and says why', async () => {
    const report = vi.fn().mockRejectedValueOnce(new Error('Too long')).mockResolvedValueOnce(undefined);
    const { onError } = await open(fake({ report }));
    await press('View in English');
    await press('Report a problem');
    fireEvent.change(screen.getByLabelText('What is wrong?'), { target: { value: 'The dates are wrong' } });
    await press('Send report');
    expect(onError).toHaveBeenCalledWith(new Error('Too long'));
    expect((screen.getByLabelText('What is wrong?') as HTMLTextAreaElement).value).toBe('The dates are wrong');
    await press('Send report');
    expect(report).toHaveBeenLastCalledWith('en', 'The dates are wrong');
    expect(screen.getByText('Your report was sent to the team.')).toBeTruthy();
  });

  it('a document nobody checked, a failed translation and a failed opening each say what to do', async () => {
    const { api } = await open(fake({ state: vi.fn(async () => ({ ...french, offer: 'check', language: null, target: 'en' })) }));
    await press('Check the language');
    expect(api.check).toHaveBeenCalled();
    cleanup();
    const second = await open(fake({ state: vi.fn(async () => made('failed', 'v1', 'en', { error: 'The file is locked.' })) }));
    expect(screen.getByRole('alert').textContent).toContain('The file is locked.');
    await press('Try again');
    expect(second.api.choose).toHaveBeenCalledWith('en');
    cleanup();
    const third = await open(fake({ state: vi.fn(async () => { throw new Error('No'); }) }));
    expect(screen.getByRole('alert').textContent).toContain('could not be opened');
    expect(third.onError).toHaveBeenCalled();
  });
});
