import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { WorkCard, WorkMemoryPanel } from '../src/work';
import type { WorkMemoryView, WorkSession } from '../src/work';

afterEach(cleanup);

const view: WorkMemoryView = {
  enabled: true,
  version: 3,
  memory: {
    plan: ['Read /register', 'Read the code page'],
    questions: [{ id: 'Q2', text: 'Does the sixth digit submit by itself?' }],
    facts: [{ id: 'F1', text: 'The sign-up button says Create account', cites: [{ handle: 'page #12', line: 31, quote: 'Create account' }] }],
    decisions: ['Use a guest'],
  },
  turns: [{ version: 3, added: ['The sign-up button says Create account'], replaced: [], removed: [{ id: 'F0', why: 'the page changed' }], refused: ['"Sign up" is not in page #12'] }],
  reads: [
    { number: 12, handle: 'page #12', kind: 'page', locator: '/register', read: 2, of: 2, full: true },
    { number: 40, handle: 'source #40', kind: 'source', locator: 'frontend/src/app/verify-otp/page.tsx', read: 1, of: 3, full: false },
  ],
};

describe('what Porter knows', () => {
  it('shows the plan, the quoted facts, what it read and how its memory changed', async () => {
    render(<WorkMemoryPanel load={() => Promise.resolve(view)} loadResource={vi.fn()} />);
    await screen.findByText('What I know (1)');
    expect(screen.getByText('Read /register')).toBeTruthy();
    expect(screen.getByText('Does the sixth digit submit by itself?')).toBeTruthy();
    expect(screen.getByRole('button', { name: /page #12, line 31: “Create account”/ })).toBeTruthy();
    expect(screen.getByText('Read in full')).toBeTruthy();
    expect(screen.getByText('Part 1 of 3')).toBeTruthy();
    expect(screen.getByText('the page changed')).toBeTruthy();
    expect(screen.getByText('"Sign up" is not in page #12')).toBeTruthy();
  });

  it('opens a citation at its line, read only, and goes back', async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const loadResource = vi.fn().mockResolvedValue({ handle: 'page #12', kind: 'page', locator: '/register', audience: 'guest',
      lines: [{ line: 30, section: 'look.buttons', text: '## look.buttons' }, { line: 31, section: 'look.buttons', text: 'Create account' }] });
    render(<WorkMemoryPanel load={() => Promise.resolve(view)} loadResource={loadResource} />);
    fireEvent.click(await screen.findByRole('button', { name: /page #12, line 31/ }));
    await screen.findByText('/register, as guest');
    expect(loadResource).toHaveBeenCalledWith(12);
    expect(screen.getByText('Create account').closest('li')!.className).toContain('bg-amber-100');
    fireEvent.click(screen.getByRole('button', { name: 'Back to what I know' }));
    await screen.findByText('What I know (1)');
  });

  it('says so when it cannot load, reports it, and tries again', async () => {
    const onError = vi.fn();
    const load = vi.fn().mockRejectedValueOnce(new Error('500')).mockResolvedValue(view);
    render(<WorkMemoryPanel load={load} loadResource={vi.fn()} onError={onError} />);
    await screen.findByText('I could not load what I know.');
    expect(onError).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByText('What I know (1)')).toBeTruthy());
  });

  it('is a button on the card that opens in the card modal', () => {
    const session: WorkSession = { id: 's1', kind: 'walkthrough', goal: 'sign up', status: 'running', waiting: null, open: true };
    render(<WorkCard session={session} steps={[]} onStop={vi.fn()} knows={{ label: 'What I know', title: 'What I know', content: <p>the memory</p> }} />);
    fireEvent.click(screen.getByRole('button', { name: 'What I know' }));
    expect(screen.getByRole('dialog', { name: 'What I know' }).textContent).toContain('the memory');
  });
});
