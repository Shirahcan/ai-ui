import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NoteComposer } from '../src/qa/walk/NoteComposer';

afterEach(cleanup);

describe('NoteComposer (Add note on the walk card, testing meeting 2026-12-02)', () => {
  it('saves a note with its kind and the page, then is ready for the next one', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<NoteComposer walkId="w1" onSave={onSave} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add note' }));
    expect((screen.getByRole('button', { name: 'Save note' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Your note'), { target: { value: '  The Pay button is hard to find  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Hard to use' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }));

    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave.mock.calls[0]?.[0]).toBe('w1');
    expect(onSave.mock.calls[0]?.[1]).toMatchObject({ text: 'The Pay button is hard to find', kind: 'confusing', picture: null, files: [] });
    await screen.findByText('1 note saved on this walk');

    fireEvent.click(screen.getByRole('button', { name: 'Add note' }));
    expect((screen.getByLabelText('Your note') as HTMLTextAreaElement).value).toBe('');
  });

  it('keeps the note and shows the reason when saving fails', async () => {
    const onSave = vi.fn().mockRejectedValue(new Error('Your note is saved, but a file was not: stuff.zip is not a picture, PDF or text file.'));
    render(<NoteComposer walkId="w1" onSave={onSave} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add note' }));
    fireEvent.change(screen.getByLabelText('Your note'), { target: { value: 'See the zip' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save note' }));

    await screen.findByText(/stuff\.zip is not a picture/);
    expect((screen.getByLabelText('Your note') as HTMLTextAreaElement).value).toBe('See the zip');
  });
});
