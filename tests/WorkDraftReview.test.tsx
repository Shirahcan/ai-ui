import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { WorkDraftReview } from '../src/work';
import type { WorkDraft } from '../src/work';

afterEach(cleanup);

const drafts: WorkDraft[] = [
  { key: 'c1', title: 'A client books the first call', expectations: [{ kind: 'visible', text: 'Your call is booked' }],
    walk: { id: 'w1', engine: 'tab', script: '# read: page\nas maria.client@example.com' }, audit: { passed: true } },
  { key: 'c2', title: 'A taken slot is refused', walk: { id: 'w2', engine: 'tab', script: 'as x' },
    audit: { passed: false, needs_review: true, findings: ['line 4: no evidence the slot list exists'] } },
];

describe('reviewing drafts', () => {
  it('shows badges and findings, and approving all sends every id', async () => {
    const onDecide = vi.fn().mockResolvedValue(undefined);
    render(<WorkDraftReview drafts={drafts} onDecide={onDecide} />);
    expect(screen.getAllByText('Generated')).toHaveLength(2);
    expect(screen.getByText('Audited')).toBeTruthy();
    expect(screen.getByText('Needs a person')).toBeTruthy();
    expect(screen.getByText('line 4: no evidence the slot list exists')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Approve all' }));
    await waitFor(() => expect(onDecide).toHaveBeenCalledWith({ draft_ids: ['c1', 'c2'], action: 'approve' }));
  });

  it('a send back needs a note', async () => {
    const onDecide = vi.fn().mockResolvedValue(undefined);
    render(<WorkDraftReview drafts={drafts} onDecide={onDecide} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Send back' })[1]!);
    const submit = screen.getByLabelText('What should Porter change?').closest('form')!.querySelector('button[type=submit]') as HTMLButtonElement;
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('What should Porter change?'), { target: { value: 'Use the slot list.' } });
    fireEvent.click(submit);
    await waitFor(() => expect(onDecide).toHaveBeenCalledWith({ draft_ids: ['c2'], action: 'send_back', note: 'Use the slot list.' }));
  });

  it('edits a walk and sends the text for the product to save', async () => {
    const onDecide = vi.fn().mockResolvedValue(undefined);
    render(<WorkDraftReview drafts={drafts} onDecide={onDecide} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit walk' })[0]!);
    fireEvent.change(screen.getByLabelText('Walk for A client books the first call'), { target: { value: '# read: x\nas y' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save walk' }));
    await waitFor(() => expect(onDecide).toHaveBeenCalledWith({ draft_ids: ['c1'], action: 'edit', edits: { w1: '# read: x\nas y' } }));
  });

  it('shows each audit flag with the answer and the replay, the ones to weigh first', () => {
    render(<WorkDraftReview onDecide={vi.fn()} drafts={[{ key: 'd1', title: 'A visitor opens a service', walk: { id: 'demo:1', engine: 'tab', script: 'as guest' },
      audit: { passed: true, needs_review: true, flags: [
        { id: 2, line: null, claim: 'It never checks the email.', status: 'maintained', worker_note: 'No walk can read that inbox.', rounds: 0 },
        { id: 1, line: 4, claim: 'No evidence for the button.', status: 'verified', worker_note: 'Named it exactly.', replay_note: 'Line 4 is on page #3.', rounds: 1 },
      ] } }]} />);
    expect(screen.getByText('The auditor raised 2 flags; 1 fixed and confirmed')).toBeTruthy();
    const items = screen.getByRole('list', { name: 'Audit flags' }).querySelectorAll('li');
    expect(items[0]!.textContent).toContain('Stands: for you to weigh');
    expect(items[0]!.textContent).toContain('Why it could not be fixed: No walk can read that inbox.');
    expect(items[1]!.textContent).toContain('Fixed and confirmed');
    expect(items[1]!.textContent).toContain("The auditor's replay: Line 4 is on page #3.");
  });
});
