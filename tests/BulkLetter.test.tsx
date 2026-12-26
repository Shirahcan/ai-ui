// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BulkCheck, BulkLetterList, BulkMatch, BulkPeople, BulkResults, BulkReview, BulkSigning, bulkGoing, bulkLetterApi, isBulkDraft, useBulkLetter,
  type BulkChanges, type BulkDraft, type BulkLetterApi, type BulkLetterShown, type BulkPerson,
} from '../src/documents';

const person = (more: Partial<BulkPerson> = {}): BulkPerson => ({
  id: 'p1', ref: 'w:1', position: 1, included: true, name: 'Ana Lima', email: 'ana@example.test', answers: { wage: '31.50' }, typed: [], lacks: {}, twice: null, before: null, ...more,
});
const draft = (more: Partial<BulkDraft> = {}): BulkDraft => ({
  id: 'l1', title: 'Offer letter', status: 'draft', message: null, last_day: null, source: 'people', may_sign: true, sign: false, sign_words: 'I looked at them.', most: 200,
  parts: [{ key: 'consultant', name: 'Consultant', signs: true, is: 'me' }, { key: 'worker', name: 'Worker', signs: true, is: 'each' }],
  offered: [{ ref: 'w:1', name: 'Ana Lima', email: 'ana@example.test' }, { ref: 'w:2', name: 'Bo Li', email: null, about: 'Cook' }],
  sheet: null, name: null, email: null, dates: {}, people: [person()],
  blanks: [{ id: 'wage', type: 'number', label: 'Hourly wage', required: true, from: null, known: null }, { id: 'company', type: 'text', label: 'Company', required: true, from: null, known: 'Maple Farms' }], ...more,
});

/** A server that keeps whatever `answer` makes of each change. */
function server(first: BulkLetterShown, answer: (now: BulkLetterShown, changes: BulkChanges) => BulkLetterShown = (now) => now) {
  let now = first;
  const api = {
    list: vi.fn(), offered: vi.fn(), start: vi.fn(), drop: vi.fn(), look: vi.fn(async () => new Blob(['hello'], { type: 'text/plain' })),
    show: vi.fn(async () => now), keep: vi.fn(async (_id: string, changes: BulkChanges) => (now = answer(now, changes))), sheet: vi.fn(async () => now),
    send: vi.fn(async () => now), cancel: vi.fn(async () => now), again: vi.fn(async () => now),
  } satisfies BulkLetterApi;
  return { api, set: (to: BulkLetterShown) => { now = to; } };
}

type Step = 'people' | 'match' | 'check' | 'sign' | 'review';
let work: ReturnType<typeof useBulkLetter>;
function Page({ api, step }: { api: BulkLetterApi; step: Step }) {
  const now = useBulkLetter(api, 'l1');
  work = now;
  if (!now.letter) return <p>{now.failed ?? 'waiting'}</p>;
  if (!isBulkDraft(now.letter)) return <BulkResults letter={now.letter as never} work={now} onOpen={() => {}} />;
  const props = { letter: now.letter, work: now };
  return { people: <BulkPeople {...props} />, match: <BulkMatch {...props} />, check: <BulkCheck {...props} api={api} />, sign: <BulkSigning {...props} />, review: <BulkReview {...props} /> }[step];
}

URL.createObjectURL ??= () => 'blob:x';
URL.revokeObjectURL ??= () => {};

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('one letter for many people', () => {
  it('goes to whoever is ticked, in the order of the list', async () => {
    const { api } = server(draft());
    render(<Page api={api} step="people" />);
    fireEvent.click(await screen.findByRole('checkbox', { name: /Bo Li/ }));
    await waitFor(() => expect(api.keep).toHaveBeenCalledWith('l1', { choose: ['w:1', 'w:2'] }));
    expect(screen.getByText('No email address yet, Cook')).toBeTruthy();
  });

  it('ticks at once, counts on the tick before it, and takes a refused one back (1.223.2)', async () => {
    const { api } = server(draft({ people: [] }));
    const answers: ((ok: boolean) => void)[] = [];
    const two = draft({ people: [person(), person({ id: 'p2', ref: 'w:2', name: 'Bo Li' })] });
    api.keep.mockImplementation(() => new Promise((done, no) => { answers.push((ok) => (ok ? done(two) : no(new Error('Not that.')))); }));
    render(<Page api={api} step="people" />);
    const box = (name: RegExp) => screen.getByRole('checkbox', { name }) as HTMLInputElement;
    await screen.findByText('0 chosen');
    fireEvent.click(box(/Ana Lima/));
    expect(box(/Ana Lima/).checked).toBe(true);
    fireEvent.click(box(/Bo Li/));
    expect(box(/Everybody/).checked).toBe(true);
    await waitFor(() => expect(answers).toHaveLength(1));
    await act(async () => { answers[0]!(true); });
    await waitFor(() => expect(api.keep).toHaveBeenLastCalledWith('l1', { choose: ['w:1', 'w:2'] }));
    await act(async () => { answers[1]!(true); });
    fireEvent.click(box(/Bo Li/));
    expect(box(/Bo Li/).checked).toBe(false);
    await waitFor(() => expect(answers).toHaveLength(3));
    await act(async () => { answers[2]!(false); });
    expect(box(/Bo Li/).checked).toBe(true);
    expect(screen.getByRole('alert').textContent).toBe('Not that.');
  });

  it('asks before a spreadsheet takes the place of the people chosen, and polls while it is read', async () => {
    const { api, set } = server(draft());
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { container } = render(<Page api={api} step="people" />);
    fireEvent.click(await screen.findByRole('radio', { name: 'Bring a spreadsheet' }));
    const file = new File(['a'], 'people.csv');
    fireEvent.change(container.querySelector('input[type=file]') as HTMLInputElement, { target: { files: [file] } });
    expect(api.sheet).not.toHaveBeenCalled();
    // While it is on its way, the choice stays on the spreadsheet: it used to jump back to the list (1.223.1).
    let arrived = () => {};
    api.sheet.mockImplementationOnce(() => new Promise((done) => { arrived = () => done(reading); }));
    const reading = draft({ source: 'sheet', people: [], sheet: { file: 'people.csv', status: 'reading', problem: null, left_out: 0, columns: [] } });
    set(reading);
    fireEvent.click(screen.getByRole('button', { name: 'Go on' }));
    await waitFor(() => expect(api.sheet).toHaveBeenCalled());
    expect((screen.getByRole('radio', { name: 'Bring a spreadsheet' }) as HTMLInputElement).checked).toBe(true);
    arrived();
    await screen.findByText(/Reading the spreadsheet/);
    expect(api.sheet).toHaveBeenCalledWith('l1', file);
    set({ ...reading, people: [person()], sheet: { ...reading.sheet!, status: 'ready', left_out: 3 } });
    await act(async () => { await vi.advanceTimersByTimeAsync(3100); });
    expect(await screen.findByText('1 person in people.csv')).toBeTruthy();
    expect(screen.getByText(/3 more rows are not here/)).toBeTruthy();
  });

  it('says where each answer comes from, and asks which number is the month', async () => {
    const letter = draft({
      source: 'sheet', name: { columns: [0] }, email: null, sheet: { file: 'p.csv', status: 'ready', problem: null, left_out: 0, columns: [
        { title: 'Who', kind: 'text', example: 'Ana', ask_order: false }, { title: 'Pay', kind: 'number', example: '31', ask_order: false }, { title: 'Starts', kind: 'text', example: '3/4/2027', ask_order: true }] },
      blanks: [{ id: 'wage', type: 'number', label: 'Hourly wage', required: true, from: { columns: [1], sure: 'likely' }, known: null }, { id: 'start', type: 'date', label: 'Start date', required: true, from: { columns: [2] }, known: null }],
    });
    const { api } = server(letter);
    render(<Page api={api} step="match" />);
    expect(await screen.findByText('I am not sure about this one. Please check it. For example: 31')).toBeTruthy();
    fireEvent.click(within(screen.getByRole('group', { name: /How are the dates in "Starts"/ })).getByRole('radio', { name: 'Day first' }));
    await waitFor(() => expect(api.keep).toHaveBeenLastCalledWith('l1', { dates: { 2: 'dmy' } }));

    const wage = screen.getByRole('combobox', { name: 'Where "Hourly wage" comes from' });
    fireEvent.change(wage, { target: { value: 'same' } });
    const box = screen.getByRole('textbox', { name: 'Hourly wage, for everybody' });
    api.keep.mockRejectedValueOnce(Object.assign(new Error('No.'), { missing: { wage: '"Hourly wage" takes a number.' } }));
    fireEvent.change(box, { target: { value: 'lots' } });
    fireEvent.blur(box);
    expect(await screen.findByText('"Hourly wage" takes a number.')).toBeTruthy();
    fireEvent.change(box, { target: { value: '40' } });
    fireEvent.blur(box);
    await waitFor(() => expect(api.keep).toHaveBeenLastCalledWith('l1', { from: { wage: { same: '40' } } }));
    fireEvent.change(screen.getByRole('combobox', { name: 'Their email address' }), { target: { value: '0' } });
    await waitFor(() => expect(api.keep).toHaveBeenLastCalledWith('l1', { email: { columns: [0] } }));
  });

  it('names what each person lacks and puts it right there', async () => {
    const letter = draft({ people: [person({ typed: ['wage'], before: '2026-12-01T10:00:00Z' }), person({ id: 'p2', position: 2, name: 'Bo Li', email: '', lacks: { '@email': 'Write their email address.' } })] });
    const { api } = server(letter);
    render(<Page api={api} step="check" />);
    expect(await screen.findByText('Write their email address.')).toBeTruthy();
    expect(screen.getByText(/Already sent this on/)).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: /Only who needs something/ }));
    expect(screen.queryByText('Ana Lima')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Change Bo Li' }));
    const email = screen.getByRole('textbox', { name: 'Their email address' });
    fireEvent.change(email, { target: { value: ' bo@example.test ' } });
    fireEvent.blur(email);
    await waitFor(() => expect(api.keep).toHaveBeenLastCalledWith('l1', { people: { p2: { typed: { '@email': 'bo@example.test' } } } }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Send to Bo Li' }));
    await waitFor(() => expect(api.keep).toHaveBeenLastCalledWith('l1', { people: { p2: { included: false } } }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Only who needs something/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Change Ana Lima' }));
    fireEvent.click(screen.getByRole('button', { name: 'Put back' }));
    await waitFor(() => expect(api.keep).toHaveBeenLastCalledWith('l1', { people: { p1: { typed: { wage: null } } } }));
    fireEvent.click(screen.getByRole('button', { name: "See Ana Lima's copy" }));
    expect(await screen.findByRole('region', { name: "See Ana Lima's copy" })).toBeTruthy();
    await waitFor(() => expect(api.look).toHaveBeenCalledWith('l1', 'p1'));
  });

  it('says who signs, with the words that are kept', async () => {
    const letter = draft({ parts: [...draft().parts, { key: 'employer', name: 'Employer', signs: true, is: null }] });
    const { api } = server(letter);
    render(<Page api={api} step="sign" />);
    fireEvent.click(await screen.findByRole('radio', { name: /Sign them all now with my saved signature I looked at them\./ }));
    await waitFor(() => expect(api.keep).toHaveBeenLastCalledWith('l1', { sign: true }));
    const who = within(screen.getByRole('group', { name: 'Who is "Employer"?' }));
    expect((who.getByRole('radio', { name: 'Me' }) as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(who.getByRole('radio', { name: /Somebody else/ }));
    const name = who.getByRole('textbox', { name: 'Their full name' });
    fireEvent.change(name, { target: { value: 'Erin Boss' } });
    fireEvent.blur(name);
    await waitFor(() => expect(api.keep).toHaveBeenLastCalledWith('l1', { roles: { employer: { is: 'other', name: 'Erin Boss', email: '' } } }));
  });

  it('tells who gets one and who does not before it is sent', async () => {
    const letter = draft({ people: [person(), person({ id: 'p2', position: 2, name: '', lacks: { '@name': 'Write their name.' } }), person({ id: 'p3', position: 3, name: 'Cy', included: false })] });
    render(<Page api={server(letter).api} step="review" />);
    expect(await screen.findByText('1 person is sent theirs')).toBeTruthy();
    expect(screen.getByText('Row 2: Write their name.')).toBeTruthy();
    expect(screen.getByText('Cy: taken off the list')).toBeTruthy();
    expect(bulkGoing(letter)).toHaveLength(1);
  });

  it('saves in order, waits to be settled, and a refusal leaves what was saved before it', async () => {
    const { api } = server(draft(), (now, changes) => ({ ...now, title: changes.title ?? now.title }) as BulkLetterShown);
    render(<Page api={api} step="review" />);
    await screen.findByText('1 person is sent theirs');
    api.keep.mockImplementationOnce(async () => { await new Promise((r) => setTimeout(r, 30)); return draft({ title: 'First' }); }).mockRejectedValueOnce(new Error('Not that.'));
    let settled: BulkLetterShown | null = null;
    await act(async () => {
      void work.keep({ title: 'First' });
      void work.keep({ title: 'Second' });
      settled = await work.settled();
    });
    expect(settled!.title).toBe('First');
    expect(work.letter?.title).toBe('First');
    expect(screen.getByRole('alert').textContent).toBe('Not that.');
  });

  it('shows what became of each, and stops only once sure', async () => {
    const gone = { id: 'l1', title: 'Offer', status: 'sending', sent_at: null, message: null, last_day: null, parts: [], people: [
      { id: 'a', name: 'Ana', email: 'a@x.test', status: 'sent', problem: null, document: 'd1', document_status: 'completed' }, { id: 'b', name: 'Bo', email: 'b@x.test', status: 'waiting', problem: null, document: null, document_status: null },
      { id: 'c', name: 'Cy', email: '', status: 'left_out', problem: 'Write their email address.', document: null, document_status: null }] } as BulkLetterShown;
    const { api } = server(gone);
    render(<Page api={api} step="review" />);
    expect(await screen.findByText('Sending: 1 of 2 have gone')).toBeTruthy();
    expect(screen.getByText('Finished')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Stop what has not gone' }));
    expect(api.cancel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Stop the rest' }));
    await waitFor(() => expect(api.cancel).toHaveBeenCalled());
  });

  it('lists the letters, and asks the addresses the kit mounts', async () => {
    const open = vi.fn();
    render(<BulkLetterList onOpen={open} letters={[{ id: 'l1', title: 'Offer', status: 'sent', sent_at: '2026-12-26T10:00:00Z', created_at: null, people: 3, sent: 2, waiting: 0, failed: 1, finished: 1 }]} />);
    expect(screen.getByText(/1 of 2 finished, 1 could not be sent/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'See who has theirs: Offer' }));
    expect(open).toHaveBeenCalled();
    const json = vi.fn(async () => ({ letter: draft() }));
    const form = vi.fn(async (_url: string, _form: FormData) => ({ letter: draft() }));
    const api = bulkLetterApi('c/1/letters', { json, form, blob: vi.fn() });
    await api.send('l1', 4);
    expect(json).toHaveBeenCalledWith('POST', 'c/1/letters/l1/send', { people: 4 });
    await api.sheet('l1', new File(['x'], 'p.csv'));
    expect(form.mock.calls[0]?.[0]).toBe('c/1/letters/l1/sheet');
  });
});
