import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { WorkQuestion } from '../src/work';

afterEach(cleanup);

describe('a question on the work card', () => {
  it('answers with a choice', async () => {
    const onAnswer = vi.fn().mockResolvedValue(undefined);
    render(<WorkQuestion question={{ question: 'Which case types count?', kind: 'choices', choices: ['All', 'Only spousal'] }} onAnswer={onAnswer} />);
    fireEvent.click(screen.getByRole('button', { name: 'Only spousal' }));
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith({ choice: 'Only spousal' }));
  });

  it('answers in words', async () => {
    const onAnswer = vi.fn().mockResolvedValue(undefined);
    render(<WorkQuestion question={{ question: 'What else?', kind: 'text' }} onAnswer={onAnswer} />);
    fireEvent.change(screen.getByLabelText('Your answer'), { target: { value: 'Refunds too' } });
    fireEvent.click(screen.getByRole('button', { name: 'Answer' }));
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith({ text: 'Refunds too' }));
  });

  it.each([['pick_case', 'case'], ['pick_person', 'person'], ['pick_page', 'page']] as const)('picks a %s through the product search', async (kind, what) => {
    const onAnswer = vi.fn().mockResolvedValue(undefined);
    const search = vi.fn().mockResolvedValue([{ id: 'x1', label: 'Spousal Sponsorship (Maria Garcia)' }]);
    render(<WorkQuestion question={{ question: 'Which one?', kind }} onAnswer={onAnswer} search={search} />);
    fireEvent.change(screen.getByLabelText(`Find a ${what}`), { target: { value: 'maria' } });
    fireEvent.click(screen.getByRole('button', { name: 'Find' }));
    fireEvent.click(await screen.findByRole('button', { name: /Maria Garcia/ }));
    expect(search).toHaveBeenCalledWith(what, 'maria');
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith({ picked: { id: 'x1', label: 'Spousal Sponsorship (Maria Garcia)' } }));
  });

  it('says when a picker has no search', () => {
    render(<WorkQuestion question={{ question: 'Which case?', kind: 'pick_case' }} onAnswer={vi.fn()} />);
    expect(screen.getByText(/cannot search for a case/)).toBeTruthy();
  });
});
