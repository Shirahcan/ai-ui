import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { CraftHelperDialog, HelperReceiptsList, MyHelpersCard, WorkHelperReview } from '../src/work';

describe('HelperReceiptsList', () => {
  it('lists each helper with who made it, its report and each live run\'s steps, and nothing when there are none', () => {
    const { container, rerender } = render(<HelperReceiptsList helpers={[{
      id: 'h1', title: 'Update your name', purpose: 'Her name would not save', state: 'used', sent_by: 'Sam Support',
      created_at: '2026-12-07T10:00:00Z', expires_at: null, retired_reason: null, platform_report: 'RPT-7',
      runs: [{ ran_at: '2026-12-07T11:00:00Z', ok: true, steps: ['Saved your name as Ada New.'], stranded: true, resolved: false, resolution_note: null }],
    }]} />);

    expect(screen.getByText('Used')).toBeTruthy();
    expect(screen.getByText(/Made by Sam Support/).textContent).toContain('platform report RPT-7');
    expect(screen.getByText('Saved your name as Ada New.')).toBeTruthy();
    expect(screen.getByText(/went part of the way: needs an admin/)).toBeTruthy();

    rerender(<HelperReceiptsList helpers={[]} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('WorkHelperReview platform issue', () => {
  it('says the platform is at fault and that sending files a report', () => {
    render(<WorkHelperReview proposal={{ title: 'Fix', purpose: 'Stuck', platform_issue: 'The profile save drops the city.' }} onDecide={vi.fn()} renderPage={() => null} />);
    expect(screen.getByText('The profile save drops the city.')).toBeTruthy();
    expect(screen.getByText(/files a platform report/)).toBeTruthy();
  });
});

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
