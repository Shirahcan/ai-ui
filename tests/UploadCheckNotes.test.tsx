import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dropUploadCheck, filesIn, forgetUploadCheck, receiveUploadChecks, UploadCheckNote, UploadCheckNotes, type DocumentQuality } from '../src/documents';

const blurred: DocumentQuality = { status: 'ready', verdict: 'poor', problems: ['blurry'], pages: [{ page: 1, problems: ['blurry'] }] };
const checking: DocumentQuality = { status: 'checking', verdict: null, problems: [], pages: [] };
const file = (name: string) => new File(['x'], name);
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  ['a', 'b', 'c'].forEach((pass) => act(() => dropUploadCheck(pass)));
  vi.useRealTimers();
});

describe('UploadCheckNotes', () => {
  it('says which file is hard to read, in the corner, and stops asking', async () => {
    const read = vi.fn().mockResolvedValueOnce({ a: checking }).mockResolvedValue({ a: blurred });
    render(<UploadCheckNotes read={read} />);
    act(() => receiveUploadChecks('a', [file('passport.jpg')]));
    expect(screen.queryByRole('region')).toBeNull();
    await wait(3100);
    expect(screen.queryByRole('region')).toBeNull();
    await wait(3100);
    expect(screen.getByText('“passport.jpg” will be hard to read')).toBeTruthy();
    await wait(20_000);
    expect(read).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('is silent about a good file, and never asks when nothing was sent', async () => {
    const read = vi.fn().mockResolvedValue({ a: null });
    render(<UploadCheckNotes read={read} />);
    await wait(10_000);
    expect(read).not.toHaveBeenCalled();
    act(() => receiveUploadChecks('a', [file('ok.pdf')]));
    await wait(10_000);
    expect(read).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('leaves it to the note beside the file where there is one', async () => {
    const again = vi.fn();
    const read = vi.fn().mockResolvedValue({ a: blurred });
    const { rerender } = render(<><UploadCheckNote fileName="passport.jpg" onSendAgain={again} /><UploadCheckNotes read={read} /></>);
    act(() => receiveUploadChecks('a', [file('passport.jpg')]));
    await wait(3100);
    expect(screen.queryByRole('region')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Send a clearer copy' }));
    expect(again).toHaveBeenCalled();
    rerender(<UploadCheckNotes read={read} />);
    expect(screen.getByRole('region')).toBeTruthy();
  });

  it('forgets the old copy when the same name is sent again, and pairs passes with files in order', async () => {
    const read = vi.fn(async (passes: string[]) => Object.fromEntries(passes.map((p) => [p, p === 'c' ? null : blurred])));
    render(<UploadCheckNotes read={read} />);
    act(() => receiveUploadChecks('a,,b', [file('one.jpg'), file('letter.docx'), file('two.jpg')]));
    await wait(3100);
    expect(screen.getByText('“two.jpg” will be hard to read')).toBeTruthy();
    expect(screen.queryByText(/letter/)).toBeNull();
    act(() => receiveUploadChecks('c', [file('two.jpg')]));
    await wait(3100);
    expect(screen.queryByText(/two\.jpg/)).toBeNull();
    expect(screen.getByText('“one.jpg” will be hard to read')).toBeTruthy();
  });

  it('says nothing more about a file that another one replaced', async () => {
    const read = vi.fn(async (passes: string[]) => Object.fromEntries(passes.map((p) => [p, p === 'b' ? null : blurred])));
    const { rerender } = render(<><UploadCheckNote fileName="blurred.jpg" /><UploadCheckNotes read={read} /></>);
    act(() => receiveUploadChecks('a', [file('blurred.jpg')]));
    await wait(3100);
    act(() => forgetUploadCheck('blurred.jpg'));
    act(() => receiveUploadChecks('b', [file('clear.jpg')]));
    rerender(<><UploadCheckNote fileName="clear.jpg" /><UploadCheckNotes read={read} /></>);
    await wait(3100);
    expect(screen.queryByText(/hard to read/)).toBeNull();
    expect(screen.queryByRole('region')).toBeNull();
  });

  it('says what is kept with the document, remembers Keep it for that document, and asks a reviewer for nothing', () => {
    const note = (id: string, reviewer = false) => <UploadCheckNote fileName="letter.jpg" quality={blurred} documentId={id} reviewer={reviewer} />;
    const { unmount } = render(note('d1'));
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(screen.queryByRole('note')).toBeNull();
    unmount();
    const again = render(note('d1'));
    expect(screen.queryByRole('note')).toBeNull();
    again.rerender(note('d2'));
    expect(screen.getByText('This will be hard to read')).toBeTruthy();
    again.rerender(note('d1', true));
    expect(screen.getByText('This is hard to read.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('believes what this tab has just sent over what the page was given', async () => {
    const read = vi.fn().mockResolvedValue({ a: null });
    render(<><UploadCheckNote fileName="letter.jpg" quality={blurred} documentId="old" /><UploadCheckNotes read={read} /></>);
    expect(screen.getByText('This will be hard to read')).toBeTruthy();
    act(() => receiveUploadChecks('a', [file('letter.jpg')]));
    await wait(3100);
    expect(screen.queryByRole('note')).toBeNull();
  });

  it('asks a reviewer for nothing, even in the tab the file was sent from', async () => {
    const read = vi.fn().mockResolvedValue({ a: blurred });
    render(<><UploadCheckNote fileName="letter.jpg" quality={blurred} documentId="d9" reviewer /><UploadCheckNotes read={read} /></>);
    act(() => receiveUploadChecks('a', [file('letter.jpg')]));
    await wait(3100);
    expect(screen.getByText('This is hard to read.')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('says nothing to the next person on the same tab, and keeps what was sent before an account existed', async () => {
    const read = vi.fn().mockResolvedValue({ a: blurred });
    const { rerender } = render(<UploadCheckNotes read={read} person={null} />);
    act(() => receiveUploadChecks('a', [file('passport.jpg')]));
    await wait(3100);
    rerender(<UploadCheckNotes read={read} person="noa" />);
    expect(screen.getByText('“passport.jpg” will be hard to read')).toBeTruthy();
    // Signed out: a public page says nothing about it, nor does the next person's.
    rerender(<UploadCheckNotes read={read} person={null} />);
    expect(screen.queryByRole('region')).toBeNull();
    rerender(<UploadCheckNotes read={read} person="rui" />);
    expect(screen.queryByRole('region')).toBeNull();
    const asked = read.mock.calls.length;
    await wait(10_000);
    expect(read).toHaveBeenCalledTimes(asked);
    rerender(<UploadCheckNotes read={read} person="noa" />);
    expect(screen.getByRole('region')).toBeTruthy();
    rerender(<UploadCheckNotes read={read} />);
  });

  it('gives up on one that is never answered', async () => {
    const read = vi.fn().mockRejectedValue(new Error('offline'));
    render(<UploadCheckNotes read={read} />);
    act(() => receiveUploadChecks('a', [file('passport.jpg')]));
    await wait(5 * 60_000);
    const asked = read.mock.calls.length;
    await wait(60_000);
    expect(read).toHaveBeenCalledTimes(asked);
  });

  it('finds the files in a request', () => {
    const body = new FormData();
    body.append('kind', 'resume');
    body.append('file', file('cv.pdf'));
    expect(filesIn(body).map((f) => f.name)).toEqual(['cv.pdf']);
    expect(filesIn({ a: 1 })).toEqual([]);
  });
});
