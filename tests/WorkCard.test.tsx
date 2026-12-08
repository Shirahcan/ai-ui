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

describe('the compact work card', () => {
  it('shows only the current step, labelled by what it is, and each status reads plainly', () => {
    const now: WorkStep[] = [...steps, { seq: 4, type: 'need', tool: 'browse', summary: 'I need the journey page as a client.', data: null }];
    const { rerender } = render(<WorkCard session={session()} steps={now} onStop={vi.fn()} />);
    expect(screen.getByText('Generating tests: client journey')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toContain('Working');
    expect(screen.getByText('Reading now:').parentElement!.textContent).toBe('Reading now:I need the journey page as a client.');
    expect(screen.queryByText(/I read 12 routes/)).toBeNull();
    // An asked question is labelled as one, never "Step now".
    const asked: WorkStep[] = [...steps, { seq: 5, type: 'question', tool: null, summary: 'Shall I carry on?', data: null }];
    const { unmount } = render(<WorkCard session={session()} steps={asked} onStop={vi.fn()} />);
    expect(screen.getByText('Asked:').parentElement!.textContent).toBe('Asked:Shall I carry on?');
    unmount();
    expect(screen.queryByText(/I am reading the client routes first/)).toBeNull();

    for (const [status, words] of [['waiting_for_you', 'Waiting for you'], ['waiting_for_tab', 'Reading a page in this tab'], ['done', 'Done'], ['failed', 'Stopped by a problem'], ['stopped', 'Stopped']] as const) {
      rerender(<WorkCard session={session({ status, open: status.startsWith('waiting') })} steps={steps} onStop={vi.fn()} />);
      expect(screen.getByRole('status').textContent).toContain(words);
    }
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull();
  });

  it('shows the open sessions as tabs, each with its state, and switches on a click', () => {
    const onSwitch = vi.fn();
    const tabs = [
      { id: session().id, label: 'Client journey', status: 'running' as const },
      { id: 'other', label: 'Client payments demo', status: 'waiting_for_you' as const },
    ];
    render(<WorkCard session={session()} steps={steps} onStop={vi.fn()} tabs={tabs} onSwitch={onSwitch} />);
    const list = screen.getAllByRole('tab');
    expect(list.map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false']);
    expect(list[1]!.textContent).toContain('waiting for you');
    fireEvent.click(list[1]!);
    expect(onSwitch).toHaveBeenCalledWith('other');
    fireEvent.click(list[0]!);
    expect(onSwitch).toHaveBeenCalledTimes(1);
  });

  it('draws no tabs for a single session', () => {
    render(<WorkCard session={session()} steps={steps} onStop={vi.fn()} tabs={[{ id: session().id, label: 'x', status: 'running' }]} onSwitch={vi.fn()} />);
    expect(screen.queryByRole('tablist')).toBeNull();
  });

  it('opens everything that has happened in a modal, each step with its evidence', () => {
    render(<WorkCard session={session()} steps={steps} onStop={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'See all that has happened' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('I am reading the client routes first.');
    fireEvent.click(screen.getAllByRole('button', { name: 'Details' })[1]!);
    expect(screen.getByText(/GET api\/v1\/client\/cases/)).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]!);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('pauses, resumes and stops through the callbacks', async () => {
    const onStop = vi.fn().mockResolvedValue(undefined);
    const onPause = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(<WorkCard session={session()} steps={steps} onStop={onStop} onPause={onPause} />);
    fireEvent.click(screen.getByRole('button', { name: 'Pause' }));
    await waitFor(() => expect(onPause).toHaveBeenCalledWith(true));
    rerender(<WorkCard session={session({ paused: true })} steps={steps} onStop={onStop} onPause={onPause} />);
    expect(screen.getByRole('status').textContent).toContain('Paused');
    fireEvent.click(screen.getByRole('button', { name: 'Resume' }));
    await waitFor(() => expect(onPause).toHaveBeenCalledWith(false));
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    await waitFor(() => expect(onStop).toHaveBeenCalledOnce());
  });

  it('opens a big proposal in a bounded modal from its review button', () => {
    render(<WorkCard session={session({ status: 'waiting_for_you' })} steps={steps} onStop={vi.fn()} review={{ label: 'Review the map', title: 'The map I propose', content: <p>Booking a call</p> }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Review the map' }));
    const dialog = screen.getByRole('dialog', { name: 'The map I propose' });
    expect(dialog.className).toContain('max-h-[90vh]');
    expect(dialog.querySelector('div.min-h-0')!.className).toContain('overflow-y-auto');
    expect(dialog.textContent).toContain('Booking a call');
  });

  it('takes an instruction at any time', async () => {
    const onInstruct = vi.fn().mockResolvedValue(undefined);
    render(<WorkCard session={session()} steps={steps} onStop={vi.fn()} onInstruct={onInstruct} />);
    fireEvent.click(screen.getByRole('button', { name: 'Instruct' }));
    fireEvent.change(screen.getByLabelText('Tell Porter what to do differently'), { target: { value: 'Skip the employer side.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(onInstruct).toHaveBeenCalledWith('Skip the employer side.'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Instruct' })).toBeTruthy());
  });

  it('says a question once, in the question panel', () => {
    const asked: WorkStep[] = [...steps, { seq: 4, type: 'result', tool: 'ask_user', summary: 'Which client should I read as?', data: null }];
    render(<WorkCard session={session({ status: 'waiting_for_you' })} steps={asked} onStop={vi.fn()}><p>Which client should I read as?</p></WorkCard>);
    expect(screen.getAllByText('Which client should I read as?')).toHaveLength(1);
  });

  it('closes the review modal once the proposal is decided', () => {
    const review = { label: 'Review the map', title: 'The map I propose', content: <p>Booking a call</p> };
    const { rerender } = render(<WorkCard session={session({ status: 'waiting_for_you' })} steps={steps} onStop={vi.fn()} review={review} />);
    fireEvent.click(screen.getByRole('button', { name: 'Review the map' }));
    rerender(<WorkCard session={session()} steps={steps} onStop={vi.fn()} review={null} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(<WorkCard session={session({ status: 'waiting_for_you' })} steps={steps} onStop={vi.fn()} review={{ ...review, label: 'Review the drafts' }} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('sits bottom-left like the walk card, and can be made small and opened again', () => {
    render(<WorkCard session={session()} steps={steps} onStop={vi.fn()} />);
    expect(screen.getByRole('region', { name: "Porter's work" }).className).toContain('left-4');
    fireEvent.click(screen.getByRole('button', { name: "Fold Porter's work into a strip" }));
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

  it('heads the card with the short title once the goal is named, the goal until then', () => {
    const long = 'A client pays for their study permit application. '.repeat(5);
    const { rerender } = render(<WorkCard session={session({ goal: long, title: null })} steps={[]} onStop={vi.fn()} />);
    expect(screen.getByText(/Generating tests: A client pays/).textContent!.length).toBeLessThan(170);
    rerender(<WorkCard session={session({ goal: long, title: 'Client application payments' })} steps={[]} onStop={vi.fn()} />);
    expect(screen.getByText('Generating tests: Client application payments')).toBeTruthy();
  });
  it('says it is waiting its turn while queued, and counts Porter calls (owner 2026-12-05)', () => {
    const { rerender } = render(<WorkCard session={session({ queued: true, spent: { calls: 0, tokens: 0 } })} steps={[]} onStop={vi.fn()} />);
    expect(screen.getByRole('status').textContent).toContain('Waiting to start: other Porter work is ahead of this');
    expect(screen.getByRole('status').textContent).not.toContain('calls');
    rerender(<WorkCard session={session({ queued: false })} steps={steps} onStop={vi.fn()} />);
    expect(screen.getByRole('status').textContent).toContain('Working');
    expect(screen.getByRole('status').textContent).toContain('3 Porter calls');
    expect(screen.getByRole('status').textContent).not.toContain('model');
    rerender(<WorkCard session={session({ spent: { calls: 1, tokens: 1 } })} steps={steps} onStop={vi.fn()} />);
    expect(screen.getByRole('status').textContent).toContain('1 Porter call');
  });
});
