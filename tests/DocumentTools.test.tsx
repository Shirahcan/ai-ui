import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Composer } from '../src/components/Composer';
import { AssistantMessageBody } from '../src/components/AssistantMessageBody';
import type { ComposerAttachmentsConfig } from '../src/components/ComposerAttachments';
import { sendToAssistant, takeSentDocuments } from '../src/sendToAssistant';
import { FILE_POLL_MS, readFileJob, type FileJobState } from '../src/messages/FileResultCard';

/** Document tools (1.172.0): a platform document sent to the composer (05a), a file the assistant made (05b). */
function config(overrides: Partial<ComposerAttachmentsConfig> = {}): ComposerAttachmentsConfig {
  return {
    accept: ['application/pdf'], maxBytes: 5_000_000, maxFiles: 3,
    onUpload: vi.fn(), onRemove: vi.fn(), ...overrides,
  };
}

const acte = { ref: 'platform:checklist:12', name: 'Acte de naissance.pdf', mime: 'application/pdf', size: 2048 };

afterEach(() => {
  takeSentDocuments();
  vi.useRealTimers();
});

describe('sendToAssistant', () => {
  it('adds a ready chip to an open composer without uploading, and asks the product to open its panel', () => {
    const opened = vi.fn();
    window.addEventListener('porter:open', opened);
    const cfg = config();
    const onSend = vi.fn();
    render(<Composer value="Translate this" onChange={() => {}} onSend={onSend} attachments={cfg} />);

    act(() => sendToAssistant(acte, { openEvent: 'porter:open' }));

    expect(screen.getByText('Acte de naissance.pdf')).toBeTruthy();
    expect(opened).toHaveBeenCalledTimes(1);
    expect(cfg.onUpload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /send/i }));
    expect(onSend).toHaveBeenCalledWith([{ id: 'platform:checklist:12', name: 'Acte de naissance.pdf', mime: 'application/pdf', size: 2048, source: 'platform' }], expect.anything());
    window.removeEventListener('porter:open', opened);
  });

  it('waits for a composer when the panel is closed, and two sends attach two chips once each', () => {
    sendToAssistant(acte);
    sendToAssistant({ ...acte, ref: 'platform:vault:9', name: 'Passport.pdf' });
    sendToAssistant(acte);
    render(<Composer value="" onChange={() => {}} onSend={() => {}} attachments={config()} />);

    expect(screen.getByText('Acte de naissance.pdf')).toBeTruthy();
    expect(screen.getByText('Passport.pdf')).toBeTruthy();
    expect(screen.getAllByText('Acte de naissance.pdf')).toHaveLength(1);
  });

  it('removing a platform chip asks the product to delete nothing', () => {
    const cfg = config();
    render(<Composer value="" onChange={() => {}} onSend={() => {}} attachments={cfg} />);
    act(() => sendToAssistant(acte));

    fireEvent.click(screen.getByRole('button', { name: /remove/i }));

    expect(screen.queryByText('Acte de naissance.pdf')).toBeNull();
    expect(cfg.onRemove).not.toHaveBeenCalled();
  });

  it('a composer without attachments leaves the document waiting', () => {
    render(<Composer value="" onChange={() => {}} onSend={() => {}} />);
    act(() => sendToAssistant(acte));

    expect(screen.queryByText('Acte de naissance.pdf')).toBeNull();
    expect(takeSentDocuments()).toHaveLength(1);
  });
});

describe('file_result', () => {
  const message = {
    id: 'm1', role: 'assistant' as const, text: 'I am translating it now.', kind: 'file_result',
    meta: { job: 'translate', id: 't1', filename: 'acte.pdf', message: 'I am translating acte.pdf.' },
  };

  it('reads only a complete job', () => {
    expect(readFileJob({ job: 'translate', id: 't1', filename: 'a.pdf' })).toEqual({ job: 'translate', id: 't1', filename: 'a.pdf' });
    expect(readFileJob({ job: 'shred', id: 't1', filename: 'a.pdf' })).toBeNull();
    expect(readFileJob({ job: 'translate', filename: 'a.pdf' })).toBeNull();
  });

  it('follows a running job until it is ready, then downloads through the product', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const states: FileJobState[] = [
      { status: 'working' },
      { status: 'ready', note: 'Working translation, not certified.', filename: 'acte-en.pdf' },
    ];
    const poll = vi.fn(async () => states.shift() as FileJobState);
    const download = vi.fn();
    render(<AssistantMessageBody message={message as never} handlers={{ fileResult: { poll, download } }} />);

    expect(await screen.findByText('Translating…')).toBeTruthy();
    await act(async () => { vi.advanceTimersByTime(FILE_POLL_MS); });
    await waitFor(() => expect(screen.getByText('acte-en.pdf')).toBeTruthy());
    expect(screen.getByText('Working translation, not certified.')).toBeTruthy();
    expect(poll).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole('button', { name: 'Download' }));
    expect(download).toHaveBeenCalledWith({ job: 'translate', id: 't1', filename: 'acte.pdf', message: 'I am translating acte.pdf.' });
  });

  it('shows a failure in words, and offers no buttons without handlers', async () => {
    const poll = vi.fn(async (): Promise<FileJobState> => ({ status: 'failed', error: 'The document is digitally signed.' }));
    const { unmount } = render(<AssistantMessageBody message={message as never} handlers={{ fileResult: { poll, download: vi.fn() } }} />);
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'The document is digitally signed.');
    unmount();

    render(<AssistantMessageBody message={message as never} handlers={{}} />);
    expect(screen.getByText('acte.pdf')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
