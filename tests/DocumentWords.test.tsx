import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentView, TranslatedDocument, translatedDocumentApi, type DocumentRequests, type TranslatedDocumentState } from '../src/documents';
import { WORDS } from '../src/documents/words';

const L = (code: string, name: string, own_name = name, likely = false) => ({ code, name, own_name, likely });
const english: TranslatedDocumentState = {
  offer: 'view', language: 'en', language_name: 'English', language_corrected: false,
  languages: [L('fr', 'French', 'Français', true), L('es', 'Spanish', 'Español')], document_languages: [L('en', 'English'), L('fr', 'French', 'Français')],
  target: 'fr', translation: null,
};
const ready: TranslatedDocumentState = { ...english, translation: { status: 'ready', version: 'v1', needs_review: true, corrections: 0, corrections_unplaced: 2, error: null } };

const settle = () => act(async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); });
const pdf = () => new Blob(['%PDF'], { type: 'application/pdf' });

function requests(answers: Record<string, unknown> = {}) {
  const json = vi.fn(async (method: string, url: string) => answers[`${method} ${url}`] ?? english);
  const file = vi.fn(async () => pdf());
  return { json, file } as { json: typeof json; file: typeof file } & DocumentRequests;
}

beforeEach(() => {
  URL.createObjectURL = vi.fn(() => 'blob:1');
  URL.revokeObjectURL = vi.fn();
});
afterEach(cleanup);

describe('the viewer in French', () => {
  it('says everything in French, the languages included', async () => {
    const r = requests({ 'POST /d/translation': ready });
    render(<TranslatedDocument locale="fr" api={translatedDocumentApi({ translation: '/d/translation', original: '/d/file' }, r, true)} fileName="cv.pdf" />);
    await settle();
    expect(screen.getByText('anglais').closest('p')!.textContent).toContain('Langue de ce document : anglais.');
    fireEvent.click(screen.getByRole('button', { name: 'Afficher en français' }));
    await settle();
    expect(screen.getByRole('note').textContent).toBe('Traduction de travail (langue d’origine : anglais). Ce n’est pas une traduction certifiée.'
      + 'Certaines parties de ce document étaient difficiles à lire. Vérifiez les noms, les dates et les chiffres sur l’original.'
      + '2 corrections précédentes ne correspondent plus à ce document et n’ont pas pu servir.');
    expect(screen.getByRole('button', { name: 'Français' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Original (anglais)' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Corriger un passage' })).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/\b(View in|Download|Working|Something wrong|Report)\b/);
  });

  it('a file on its own takes the language it is given', async () => {
    render(<DocumentView locale="fr" file={new Blob(['x'], { type: 'application/zip' })} name="a.zip" onDownload={vi.fn()} />);
    await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
    expect(screen.getByText('Ce type de fichier ne peut pas s’afficher ici. Téléchargez-le pour l’ouvrir.')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Télécharger' }).length).toBeGreaterThan(0);
  });

  it('has a French wording for every English one', () => {
    expect(Object.keys(WORDS.fr).sort()).toEqual(Object.keys(WORDS.en).sort());
  });
});

describe('translatedDocumentApi', () => {
  it('asks the routes ai-client mounts', async () => {
    const r = requests();
    const api = translatedDocumentApi({ translation: '/d/translation', original: '/d/file' }, r, true);
    await api.state(null);
    await api.state('fr');
    await api.check();
    await api.choose('fr');
    await api.correctLanguage('es', 'fr');
    await api.passages!('fr');
    await api.correctPassage!('fr', 'Bonjour', null);
    await api.report('fr', 'Wrong date');
    await api.file('fr');
    await api.original();
    await api.originalFile!();
    expect(r.json.mock.calls).toEqual([
      ['GET', '/d/translation'], ['GET', '/d/translation?language=fr'], ['POST', '/d/translation', {}], ['POST', '/d/translation', { language: 'fr' }],
      ['PUT', '/d/translation/language', { language: 'es', view: 'fr' }], ['GET', '/d/translation/passages?language=fr'],
      ['PUT', '/d/translation/passages', { language: 'fr', original: 'Bonjour', text: null }], ['POST', '/d/translation/report', { language: 'fr', note: 'Wrong date' }],
    ]);
    expect(r.file.mock.calls).toEqual([['/d/translation/file?language=fr'], ['/d/file', true], ['/d/file']]);
  });

  it('downloads the file as it was uploaded, not the pages it was laid out as', async () => {
    const r = requests();
    render(<TranslatedDocument api={translatedDocumentApi({ translation: '/d/translation', original: '/d/file' }, r)} fileName="lettre.docx" />);
    await settle();
    expect(r.file.mock.calls).toEqual([['/d/file', true]]);
    fireEvent.click(screen.getAllByRole('button', { name: 'Download' })[0]!);
    await settle();
    expect(r.file.mock.calls).toEqual([['/d/file', true], ['/d/file']]);
  });

  it('offers no way to change the words to somebody who may not', () => {
    const api = translatedDocumentApi({ translation: '/t', original: '/o' }, requests());
    expect(api.passages).toBeUndefined();
    expect(api.correctPassage).toBeUndefined();
  });
});

describe('openIn', () => {
  const base = { translation: '/d/translation', original: '/d/file' };
  const posts = (r: ReturnType<typeof requests>) => r.json.mock.calls.filter(([m]) => m === 'POST');

  it('views it in that language as it opens, once', async () => {
    const r = requests({ 'POST /d/translation': ready });
    const api = translatedDocumentApi(base, r);
    const { rerender } = render(<TranslatedDocument api={api} fileName="cv.pdf" openIn="fr" />);
    await settle();
    rerender(<TranslatedDocument api={api} fileName="cv.pdf" openIn="fr" />);
    await settle();
    expect(posts(r)).toEqual([['POST', '/d/translation', { language: 'fr' }]]);
    expect(r.file.mock.calls).toContainEqual(['/d/translation/file?language=fr']);
  });

  it('checks an unread document first, then views it', async () => {
    let answers = 0;
    const r = requests();
    r.json.mockImplementation(async (method: string) => (method === 'GET' ? { ...english, offer: 'check', language: null } : answers++ === 0 ? english : ready));
    render(<TranslatedDocument api={translatedDocumentApi(base, r)} fileName="cv.pdf" openIn="fr" />);
    await settle();
    await settle();
    expect(posts(r)).toEqual([['POST', '/d/translation', {}], ['POST', '/d/translation', { language: 'fr' }]]);
  });

  it('asks for nothing when it is already in that language', async () => {
    const r = requests();
    render(<TranslatedDocument api={translatedDocumentApi(base, r)} fileName="cv.pdf" openIn="en" />);
    await settle();
    expect(posts(r)).toEqual([]);
  });
});
