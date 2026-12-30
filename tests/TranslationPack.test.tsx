import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GetTranslated, TranslatorPage, getTranslatedApi, translatorApi, type GetTranslatedState, type TranslationPackShown, type TranslatorEmail, type TranslatorState } from '../src/documents';

const rule = {
  authority: 'IRCC', country: 'Canada', source_url: 'https://ircc.example.test/a', read_on: '2026-12-26',
  barred: [{ key: 'applicant', label: 'the applicant' }, { key: 'representative', label: 'their representative' }],
  affidavit: { certified_here: 'not_needed', certified_elsewhere: 'required', not_certified: 'required' } as const,
  certified_means: 'A member in good standing.', affidavit_means: 'Sworn before a commissioner.', notes: ['Translate every stamp.'],
};
const shown = (pack: Partial<TranslationPackShown> | null, over: Partial<GetTranslatedState> = {}): GetTranslatedState => ({
  may_ask: true, rule: { ...rule, languages: [{ code: 'en', name: 'English' }, { code: 'fr', name: 'French' }] },
  pack: pack && { status: 'waiting', translator: 'Rosa Diaz', email: 'rosa@example.test', from: 'Spanish', to: 'English', draft: 'ready', standing: null, association: null,
    member_number: null, contact: null, signed_at: null, expires_at: '2099-01-10T00:00:00Z', events: [{ what: 'sent', at: '2026-12-20T00:00:00Z' }], files: {}, ...pack }, ...over });
type Work = Extract<TranslatorState, { open: true }>;
const work = (over: Partial<Work> = {}): Work => ({ open: true, status: 'waiting', title: 'Birth certificate', asked_by: 'Sam Okafor, Northgate', name: 'Rosa Diaz', message: 'By Friday please', note: null,
  from: 'Spanish', to: 'English', expires_at: '2099-01-10T00:00:00Z', standing: null, accepted: ['certified_here', 'certified_elsewhere', 'not_certified'], needs_affidavit: false, rule,
  statement: null, answers: {}, missing: {}, files: { original: 'acta.pdf', draft: 'DRAFT.docx' }, ...over });
const signing = (): Work => work({ standing: 'certified_here', files: { original: 'acta.pdf', translation: 'mine.pdf' }, answers: { name: 'Rosa Diaz' }, statement: { paragraphs: ['I translated "Birth certificate".'],
  blanks: [{ id: 'name', label: 'Full name', type: 'text', required: true }, { id: 'fluent', label: 'I am fluent.', type: 'checkbox', required: true }, { id: 'signature', label: 'Signature', type: 'signature', required: true }, { id: 'signed_on', label: 'Date', type: 'date', required: true }] } });
const click = (name: RegExp | string) => act(async () => { fireEvent.click(screen.getByRole('button', { name })); });

beforeEach(() => {
  window.sessionStorage.clear();
  URL.createObjectURL = vi.fn(() => 'blob:1');
  URL.revokeObjectURL = vi.fn();
  HTMLCanvasElement.prototype.getContext = vi.fn(() => null) as never;
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('GetTranslated', () => {
  function open(first: GetTranslatedState, then: GetTranslatedState | Error = first, props = {}) {
    const json = vi.fn(async (method: string, _url: string, _body?: unknown) => { if (method === 'GET') return first; if (then instanceof Error) throw then; return then; });
    const blob = vi.fn(async () => new Blob(['%PDF']));
    render(<GetTranslated api={getTranslatedApi('/d/1/translation', { json, blob })} {...props} />);
    return { json, blob };
  }

  it('marks what cannot be left empty, and only that', () => {
    open(shown(null));
    return waitFor(() => {
      expect(screen.getByText('Required')).toBeTruthy();
      const marked = [...document.querySelectorAll('[data-required]')].map((star) => star.parentElement?.textContent);
      expect(marked).toEqual(["Translator's name", "Translator's email address", 'They are none of these people']);
      expect((screen.getByLabelText("Translator's name") as HTMLInputElement).required).toBe(true);
    });
  });

  it('asks only once somebody says the translator is none of the barred people', async () => {
    const { json } = open(shown(null), shown({ status: 'preparing' }));
    fireEvent.change(await screen.findByLabelText("Translator's name"), { target: { value: 'Rosa Diaz' } });
    fireEvent.change(screen.getByLabelText("Translator's email address"), { target: { value: 'rosa@example.test' } });
    expect(screen.getByText('their representative')).toBeTruthy();
    expect(screen.getByText('Our own translation is only a draft for them. It is never the certified one.')).toBeTruthy();
    expect((screen.getByLabelText('They are none of these people') as HTMLInputElement).required).toBe(true);
    fireEvent.click(screen.getByLabelText('They are none of these people'));
    await click('Send to the translator');
    expect(json).toHaveBeenLastCalledWith('POST', '/d/1/translation', { name: 'Rosa Diaz', email: 'rosa@example.test', to: 'en', message: '', not_barred: true });
    expect(screen.getByText(/Preparing a draft for Rosa Diaz/)).toBeTruthy();
  });

  it('keeps what was typed when it is refused, and says why', async () => {
    open(shown(null), new Error('That is the address of Ana, who may not translate it.'));
    fireEvent.change(await screen.findByLabelText("Translator's name"), { target: { value: 'Ana' } });
    await act(async () => { fireEvent.submit(screen.getByLabelText("Translator's name").closest('form')!); });
    expect(screen.getByRole('alert').textContent).toContain('may not translate it');
    expect((screen.getByLabelText("Translator's name") as HTMLInputElement).value).toBe('Ana');
  });

  it('sends nothing without a rule, and offers where to set it', async () => {
    open(shown(null, { rule: null }), undefined, { setUp: <a href="/rules">Set the rule</a> });
    expect(await screen.findByText(/has not been set up yet/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Set the rule' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Send to the translator' })).toBeNull();
  });

  it('asks before cancelling, and says a link that ran out is back with a reminder', async () => {
    const { json } = open(shown({ expires_at: '2020-01-10T00:00:00Z' }));
    expect(await screen.findByText(/A reminder makes it work again/)).toBeTruthy();
    await click('Cancel this');
    expect(json).toHaveBeenCalledTimes(1);
    await click('Yes, cancel it');
    expect(json).toHaveBeenLastCalledWith('POST', '/d/1/translation/cancel', {});
  });

  it('draws what is about to go above each button that writes, and a reminder takes a second press', async () => {
    const beforeSending = vi.fn((email: TranslatorEmail) => <p>{`goes: ${email.what}`}</p>);
    const { json } = open(shown({}), undefined, { beforeSending });
    await screen.findByText(/With Rosa Diaz/);
    await click('Send a reminder');
    expect(screen.getByText('goes: remind')).toBeTruthy();
    expect(json).toHaveBeenCalledTimes(1);
    await click('Send a reminder');
    expect(json).toHaveBeenLastCalledWith('POST', '/d/1/translation/remind', {});
    expect(screen.queryByText('goes: remind')).toBeNull();
    await click('Cancel this');
    expect(screen.getByText('goes: cancel')).toBeTruthy();
    cleanup();

    open(shown(null), undefined, { beforeSending });
    fireEvent.change(await screen.findByLabelText("Translator's email address"), { target: { value: 'rosa@example.test' } });
    expect(beforeSending).toHaveBeenLastCalledWith(expect.objectContaining({ what: 'ask', email: 'rosa@example.test' }));
    cleanup();

    open(shown({ status: 'returned' }), undefined, { beforeSending });
    await screen.findByText(/sent it back/);
    await click('Ask for a change');
    expect(beforeSending).toHaveBeenLastCalledWith({ what: 'again', note: '' });
  });

  it('says what to check, opens the file, and accepts it or sends it back with words', async () => {
    const back = shown({ status: 'returned', standing: 'certified_here', member_number: 'C-4471', association: 'ATIO', signed_at: '2026-12-26T00:00:00Z', files: { result: 'Birth.pdf', translation: 'mine.pdf' } });
    const onOpen = vi.fn();
    const { json, blob } = open(back, back, { onOpen });
    expect(await screen.findByText(/membership number \(C-4471\)/)).toBeTruthy();
    await click('Open it: Everything as one PDF');
    expect(blob).toHaveBeenCalledWith('/d/1/translation/files/result');
    expect(onOpen).toHaveBeenCalledWith(expect.any(Blob), 'Birth.pdf');
    await click('Ask for a change');
    fireEvent.change(screen.getByLabelText('What has to change?'), { target: { value: 'The stamp is missing' } });
    await click('Send it back to them');
    expect(json).toHaveBeenLastCalledWith('POST', '/d/1/translation/again', { note: 'The stamp is missing' });
    await click('Accept and add it to the documents');
    expect(json).toHaveBeenLastCalledWith('POST', '/d/1/translation/accept', {});
  });

  it('asks again by itself while something is being made, and shows someone who only looks no button', async () => {
    vi.useFakeTimers();
    const { json } = open(shown({ status: 'joining' }, { may_ask: false }));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    await act(async () => { await vi.advanceTimersByTimeAsync(5100); });
    expect(json).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('TranslatorPage', () => {
  function open(answers: (TranslatorState | { status: number; message: string })[]) {
    const asked: { method: string; url: string; body: unknown; visit?: string }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      asked.push({ method: init.method!, url, body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body, visit: (init.headers as Record<string, string>)['X-Translation-Visit'] });
      if (url.endsWith('/code')) return new Response(JSON.stringify({ data: { sent_to: 'ro***@example.test', minutes: 15 } }));
      if (url.endsWith('/enter')) return new Response(JSON.stringify({ data: { visit: 'v1' } }));
      const next = answers.length > 1 ? answers.shift()! : answers[0]!;
      return 'message' in next && !('open' in next) ? new Response(JSON.stringify({ message: next.message }), { status: next.status }) : new Response(JSON.stringify({ data: next }));
    }));
    render(<TranslatorPage api={translatorApi(`/t/${Math.random()}`)} />);
    return asked;
  }

  it('shows nothing of the document before the code, and sends the visit with everything after it', async () => {
    const asked = open([{ open: false, asked_by: 'Sam Okafor', sent_to: 'ro***@example.test' }, work()]);
    expect(await screen.findByText('Sam Okafor asks you to translate a document')).toBeTruthy();
    await click('Send me a code');
    fireEvent.change(screen.getByLabelText('The 6 digits from the email'), { target: { value: ' 123456 ' } });
    await click('Open the document');
    await screen.findByText('Birth certificate');
    expect(asked.find((a) => a.url.endsWith('/enter'))!.body).toEqual({ code: '123456' });
    expect(asked.at(-1)!.visit).toBe('v1');
    expect(screen.getByText(/made by a computer/)).toBeTruthy();
    expect(screen.getByText('By Friday please')).toBeTruthy();
  });

  it('a link that is over says so and offers nothing to press', async () => {
    open([{ status: 410, message: 'This translation is no longer needed.' }]);
    expect((await screen.findByRole('alert')).textContent).toBe('This translation is no longer needed.');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('somebody the rule bars is told what it means before it ends', async () => {
    const asked = open([work(), work({ status: 'declined' })]);
    await screen.findByText('Birth certificate');
    await click('Continue');
    fireEvent.click(screen.getByLabelText('Yes'));
    expect(screen.getByText(/IRCC does not accept your translation/)).toBeTruthy();
    expect(screen.queryByText('What kind of translator are you?')).toBeNull();
    await click('Continue');
    expect(asked.at(-1)!.body).toMatchObject({ independent: false });
    expect(screen.getByText(/We told Sam Okafor, Northgate/)).toBeTruthy();
  });

  it('asks for the affidavit when the rule does, and goes on only with both files', async () => {
    const asked = open([work(), work({ standing: 'not_certified', needs_affidavit: true }), work({ standing: 'not_certified', needs_affidavit: true, files: { translation: 'mine.pdf' } })]);
    await screen.findByText('Birth certificate');
    await click('Continue');
    fireEvent.click(screen.getByLabelText('No, none of them'));
    fireEvent.click(screen.getByLabelText(/Not a certified translator/));
    expect(screen.getByText('You also need an affidavit.')).toBeTruthy();
    await click('Continue');
    expect(await screen.findByText('Sworn before a commissioner.')).toBeTruthy();
    await act(async () => { fireEvent.change(screen.getByLabelText('Your translation', { selector: 'input' }), { target: { files: [new File(['%PDF'], 'mine.pdf')] } }); });
    expect(asked.at(-1)!.url).toMatch(/files\/translation$/);
    expect(screen.getByText(/mine\.pdf/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Continue' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('comes back to signing, names what is left, and sends the answers before the signature', async () => {
    const asked = open([signing(), signing(), signing(), { ...signing(), status: 'joining' }]);
    await screen.findByText('I translated "Birth certificate".');
    await click('Sign and send');
    expect(screen.getByRole('alert').textContent).toContain('Signature');
    expect(asked).toHaveLength(1);
    await act(async () => { fireEvent.click(screen.getByLabelText('I am fluent.')); });
    await click('Sign as Rosa Diaz');
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-26' } });
    fireEvent.click(screen.getByLabelText(/I agree to sign on screen/));
    await click('Sign and send');
    await waitFor(() => expect(asked.at(-1)!.url).toMatch(/finish$/));
    expect(asked.at(-2)!.body).toEqual({ answers: { name: 'Rosa Diaz', fluent: true, signature: { typed: 'Rosa Diaz' }, signed_on: '2026-12-26' } });
    expect(screen.getByText('Thank you. It is on its way.')).toBeTruthy();
  });

  it('starts at the note when it was sent back', async () => {
    open([{ ...signing(), note: 'The stamp is missing' }]);
    expect(await screen.findByText('The stamp is missing')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'The document' })).toBeTruthy();
  });
});
