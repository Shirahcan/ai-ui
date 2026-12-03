import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { WorkMapProposal } from '../src/work';
import type { WorkMapNode } from '../src/work';

afterEach(cleanup);

const tree: WorkMapNode[] = [
  { key: 'a', title: 'Booking the first call', description: 'The free call.', audiences: ['client'], units: ['route:POST book'] },
  { key: 'b', title: 'Paying the fee', description: 'Card or instalments.', audiences: ['client'], units: [] },
];

describe('the map proposal', () => {
  it('approves the tree as proposed', async () => {
    const onDecide = vi.fn().mockResolvedValue(undefined);
    render(<WorkMapProposal tree={tree} onDecide={onDecide} />);
    expect(screen.getByText('No units yet')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Approve map' }));
    await waitFor(() => expect(onDecide).toHaveBeenCalledWith({ decision: 'approve', tree }));
  });

  it('edits, moves and drops, and approves exactly the edited tree', async () => {
    const onDecide = vi.fn().mockResolvedValue(undefined);
    render(<WorkMapProposal tree={tree} onDecide={onDecide} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]!);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Booking a first call' } });
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));

    fireEvent.click(screen.getAllByRole('button', { name: 'Move to…' })[1]!);
    fireEvent.change(screen.getByLabelText('Move Paying the fee to'), { target: { value: '0' } });

    fireEvent.click(screen.getByRole('button', { name: 'Approve my changes' }));
    await waitFor(() => expect(onDecide).toHaveBeenCalledOnce());
    const sent = onDecide.mock.calls[0]![0];
    expect(sent.decision).toBe('edit');
    expect(sent.tree).toEqual([{ ...tree[0], title: 'Booking a first call', children: [tree[1]] }]);
  });

  it('drops with an undo', () => {
    render(<WorkMapProposal tree={tree} onDecide={vi.fn()} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Drop' })[1]!);
    expect(screen.queryByText('Paying the fee')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByText('Paying the fee')).toBeTruthy();
  });

  it('sends back only with a note', async () => {
    const onDecide = vi.fn().mockResolvedValue(undefined);
    render(<WorkMapProposal tree={tree} onDecide={onDecide} />);
    fireEvent.click(screen.getByRole('button', { name: 'Send back' }));
    const submit = screen.getByRole('button', { name: 'Send back' });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('What should Porter change?'), { target: { value: 'Refunds are their own sub-feature.' } });
    fireEvent.click(submit);
    await waitFor(() => expect(onDecide).toHaveBeenCalledWith({ decision: 'send_back', note: 'Refunds are their own sub-feature.' }));
  });
});

describe('moving with duplicate names', () => {
  it('moves the first node under the later one by position, not by name', async () => {
    const onDecide = vi.fn().mockResolvedValue(undefined);
    const twins: WorkMapNode[] = [{ title: 'Same', units: ['u1'] }, { title: 'Other', units: ['u2'] }, { title: 'Same', units: ['u3'] }];
    render(<WorkMapProposal tree={twins} onDecide={onDecide} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Move to…' })[0]!);
    fireEvent.change(screen.getAllByLabelText('Move Same to')[0]!, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Approve my changes' }));
    await waitFor(() => expect(onDecide).toHaveBeenCalledOnce());
    expect(onDecide.mock.calls[0]![0].tree).toEqual([{ title: 'Other', units: ['u2'] }, { title: 'Same', units: ['u3'], children: [{ title: 'Same', units: ['u1'] }] }]);
  });
});
