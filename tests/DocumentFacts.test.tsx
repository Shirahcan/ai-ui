import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocumentFacts, documentFactsApi, type DocumentFact, type DocumentFactsState } from '../src/documents';

const fact = (key: string, over: Partial<DocumentFact> = {}): DocumentFact => ({
  key, kind: key.includes('date') ? 'date' : 'text', value: null, read: null, to_check: false, decision: null, ...over });
const read = (value: string, words: string, over = {}) => ({ value, page: 1, words, or: null, printed: null, ...over });
const expiry = fact('expiry_date', { value: '2025-04-03', to_check: true, read: read('2025-04-03', '03/04/2025', { or: '2025-03-04' }) });
const state = (facts: DocumentFact[], may_decide = true): DocumentFactsState => ({ may_decide, facts });
const settle = () => act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); });

async function open(first: DocumentFactsState, after = first, props = {}) {
  const json = vi.fn(async (method: string) => (method === 'GET' ? first : after));
  const api = documentFactsApi('/d/facts', { json });
  render(<DocumentFacts api={api} {...props} />);
  await settle();
  return json;
}

afterEach(cleanup);

describe('what was read out of a document', () => {
  it('puts the one to check first, with its page and words, and one press says it is right', async () => {
    const done = state([{ ...expiry, to_check: false, decision: 'confirmed' }]);
    const changed = vi.fn();
    const json = await open(state([fact('surname', { value: 'Okafor', read: read('Okafor', 'OKAFOR') }), expiry]), done, { onChanged: changed });
    const [first] = screen.getAllByRole('listitem');
    expect(first!.textContent).toContain('ExpiresApril 3, 2025Check this');
    expect(first!.textContent).toContain('Page 1: 03/04/2025');
    expect(first!.textContent).toContain('it could also be March 4, 2025');
    fireEvent.click(screen.getByRole('button', { name: 'It is right: Expires' }));
    await settle();
    expect(json).toHaveBeenLastCalledWith('PUT', '/d/facts', { key: 'expiry_date', value: '2025-04-03' });
    expect(changed).toHaveBeenCalledWith(done);
    expect(screen.getByText('Checked')).toBeTruthy();
  });

  it('takes the other date, a typed one, or that there is none', async () => {
    const json = await open(state([expiry]));
    fireEvent.click(screen.getByRole('button', { name: 'It is March 4, 2025' }));
    await settle();
    expect(json).toHaveBeenLastCalledWith('PUT', '/d/facts', { key: 'expiry_date', value: '2025-03-04' });
    fireEvent.click(screen.getByRole('button', { name: 'Change: Expires' }));
    fireEvent.change(screen.getByLabelText('Expires'), { target: { value: '2026-01-02' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await settle();
    expect(json).toHaveBeenLastCalledWith('PUT', '/d/facts', { key: 'expiry_date', value: '2026-01-02' });
    fireEvent.click(screen.getByRole('button', { name: 'Change: Expires' }));
    fireEvent.click(screen.getByRole('button', { name: 'The document has none' }));
    await settle();
    expect(json).toHaveBeenLastCalledWith('PUT', '/d/facts', { key: 'expiry_date', value: null });
  });

  it('says when something was not found, and only shows it to someone who may not decide', async () => {
    await open(state([fact('issue_date'), expiry], false));
    expect(screen.getByText('Not found in the document')).toBeTruthy();
    expect(screen.queryAllByRole('button')).toEqual([]);
  });

  it('keeps the box open when saving fails, and a page that cannot open offers another try', async () => {
    const onError = vi.fn();
    const json = vi.fn(async (method: string) => { if (method === 'PUT') throw new Error('no'); return state([expiry]); });
    const api = documentFactsApi('/d/facts', { json });
    const view = render(<DocumentFacts api={api} onError={onError} locale="fr" />);
    await settle();
    fireEvent.click(screen.getByRole('button', { name: 'Modifier : Expire le' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    await settle();
    expect(onError).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Expire le')).toBeTruthy();
    view.unmount();

    render(<DocumentFacts api={documentFactsApi('/d', { json: async () => { throw new Error('down'); } })} onError={onError} />);
    await settle();
    expect(screen.getByRole('alert').textContent).toContain('could not be opened');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
