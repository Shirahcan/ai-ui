import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { WorkCard } from '../src/work';
import type { WorkSession, WorkStep } from '../src/work';

afterEach(cleanup);

const session = (over: Partial<WorkSession> = {}): WorkSession => ({
  id: 's1', kind: 'generate_tests', goal: 'client journey', status: 'running', waiting: null, open: true, spent: { calls: 3, tokens: 9000 }, ...over,
});

const steps: WorkStep[] = [
  { seq: 1, type: 'say', tool: null, summary: 'I am reading the client routes first.', data: null },
  { seq: 2, type: 'need', tool: 'read_dump', summary: 'I need the routes under /client/cases.', data: { input: { kind: 'route' } } },
  { seq: 3, type: 'result', tool: 'read_dump', summary: 'I read 12 routes.', data: { rows: [{ key: 'GET api/v1/client/cases' }] } },
];

describe('the floating work card', () => {
  it('shows the goal, the status and the steps, and each status reads plainly', () => {
    const { rerender } = render(<WorkCard session={session()} steps={steps} onStop={vi.fn()} />);
    expect(screen.getByText('client journey')).toBeTruthy();
    expect(screen.getByText('Generating tests')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Working');
    expect(screen.getByText('I read 12 routes.')).toBeTruthy();

    for (const [status, words] of [['waiting_for_you', 'Waiting for you'], ['waiting_for_tab', 'Reading a page in this tab'], ['done', 'Done'], ['failed', 'Stopped by a problem'], ['stopped', 'Stopped']] as const) {
      rerender(<WorkCard session={session({ status, open: status.startsWith('waiting') })} steps={steps} onStop={vi.fn()} />);
      expect(screen.getByRole('status').textContent).toContain(words);
    }
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
  });

  it('expands a step to its evidence', () => {
    render(<WorkCard session={session()} steps={steps} onStop={vi.fn()} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Details' })[1]!);
    expect(screen.getByText(/GET api\/v1\/client\/cases/)).toBeTruthy();
  });

  it('stops through the callback', async () => {
    const onStop = vi.fn().mockResolvedValue(undefined);
    render(<WorkCard session={session()} steps={steps} onStop={onStop} />);
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    await waitFor(() => expect(onStop).toHaveBeenCalledOnce());
  });

  it('is bounded: the card caps at 90vh, the steps scroll, the footer is pinned', () => {
    render(<WorkCard session={session()} steps={steps} onStop={vi.fn()}><p>Which case types count?</p></WorkCard>);
    const card = screen.getByRole('region', { name: "Porter's work" });
    expect(card.className).toContain('max-h-[90vh]');
    expect(card.className).toContain('flex-col');
    expect(screen.getByTestId('work-steps').className).toMatch(/min-h-0.*flex-1|flex-1.*min-h-0/);
    expect(screen.getByTestId('work-steps').className).toContain('overflow-y-auto');
    expect(card.querySelector('footer')!.className).toContain('shrink-0');
  });

  it('can be made small and opened again', () => {
    render(<WorkCard session={session()} steps={steps} onStop={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Make the card small' }));
    expect(screen.queryByRole('region', { name: "Porter's work" })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Generating tests: Working/ }));
    expect(screen.getByRole('region', { name: "Porter's work" })).toBeTruthy();
  });
});

describe('WorkCard collapse', () => {
  it('folds to the pill when collapse turns true, and can be opened again', () => {
    const session = { id: 's', kind: 'generate_tests', goal: 'client journey', status: 'running', waiting: null, open: true } as const;
    const { rerender } = render(<WorkCard session={{ ...session }} steps={[]} onStop={async () => undefined} />);
    expect(screen.queryByRole('button', { name: /Stop/ })).toBeTruthy();
    rerender(<WorkCard session={{ ...session }} steps={[]} onStop={async () => undefined} collapse />);
    expect(screen.queryByRole('button', { name: /^Stop$/ })).toBeNull();
    rerender(<WorkCard session={{ ...session }} steps={[]} onStop={async () => undefined} collapse={false} />);
    expect(screen.queryByRole('button', { name: /^Stop$/ })).toBeTruthy();
  });
});
