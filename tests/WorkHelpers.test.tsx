import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CraftHelperDialog, MyHelpersCard, WorkHelperReview } from '../src/work';

/** Disposable helpers, shared 2026-12-07: the admin's review and craft dialog, and the person's dashboard card. */
describe('WorkHelperReview', () => {
  const proposal = {
    title: 'Update your city', purpose: 'Her profile page would not save the city.',
    person: { name: 'Maria Garcia', email: 'maria@example.com' },
    page_nodes: [{ primitive: 'form' }], dry_run: { save: { steps: ['Would update your city'] } },
    flags: ['form "save" line 3: say which city was saved'],
  };

  it('shows the page the product draws, the dry run and the flags, and sends for the days picked', async () => {
    const onDecide = vi.fn().mockResolvedValue(undefined);
    render(<WorkHelperReview proposal={proposal} onDecide={onDecide} renderPage={(nodes) => <p>page with {nodes.length} node</p>} />);

    expect(screen.getByText('page with 1 node')).toBeTruthy();
    expect(screen.getByText('Would update your city')).toBeTruthy();
    expect(screen.getByText('form "save" line 3: say which city was saved')).toBeTruthy();

    fireEvent.change(screen.getByRole('combobox'), { target: { value: '3' } });
    fireEvent.click(screen.getByText('Send to Maria Garcia'));
    await waitFor(() => expect(onDecide).toHaveBeenCalledWith({ decision: 'approve', days: 3 }));
  });

  it('sends back only with a note', async () => {
    const onDecide = vi.fn().mockResolvedValue(undefined);
    render(<WorkHelperReview proposal={proposal} onDecide={onDecide} renderPage={() => null} />);

    const back = screen.getByText('Send back') as HTMLButtonElement;
    expect(back.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Or send it back with what to change'), { target: { value: 'Ask for the postcode too.' } });
    fireEvent.click(back);
    await waitFor(() => expect(onDecide).toHaveBeenCalledWith({ decision: 'send_back', note: 'Ask for the postcode too.' }));
  });
});

describe('CraftHelperDialog', () => {
  it('hands the admin\'s words to the product once they say enough, then closes', () => {
    const onSubmit = vi.fn();
    const onClose = vi.fn();
    render(<CraftHelperDialog person={{ name: 'Maria Garcia' }} open onClose={onClose} onSubmit={onSubmit} />);

    const ask = screen.getByText('Ask Porter to make it') as HTMLButtonElement;
    expect(ask.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('What are they stuck on?'), { target: { value: '  She cannot change her city.  ' } });
    fireEvent.click(ask);

    expect(onSubmit).toHaveBeenCalledWith('She cannot change her city.');
    expect(onClose).toHaveBeenCalled();
  });

  it('renders nothing while closed', () => {
    const { container } = render(<CraftHelperDialog person={{ name: 'M' }} open={false} onClose={() => {}} onSubmit={() => {}} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('MyHelpersCard', () => {
  it('lists each helper with its link, and nothing when there is none', () => {
    const { rerender, container } = render(<MyHelpersCard helpers={[{ title: 'Update your city', href: '/client/helpers/t1' }]} />);
    expect(screen.getByText('Update your city')).toBeTruthy();
    expect((screen.getByText('Open it') as HTMLAnchorElement).getAttribute('href')).toBe('/client/helpers/t1');

    rerender(<MyHelpersCard helpers={[]} />);
    expect(container.innerHTML).toBe('');
  });
});
