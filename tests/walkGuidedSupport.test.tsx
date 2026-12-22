import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../src/qa/walk/shot', () => ({
  shoot: vi.fn(async () => new Blob(['jpeg-bytes'], { type: 'image/jpeg' })),
}));

import { GuidedCard } from '../src/qa/walk/GuidedCard';
import type { Walk, WalkAdapter } from '../src/qa/walk/types';

/** "Run it myself" support on the card (owner 2026-12-07): the people, the checklist, Jump to, Use, the records. */
const people = [
  { ref: '{case}.client', id: '1', name: 'Maria Client', email: 'maria@example.com', role: 'client', is_me: false, is_guest: false },
  { ref: '{me}', id: '9', name: 'Ada Admin', email: 'admin@example.com', role: 'admin', is_me: true, is_guest: false },
];

function walkWith(done: number[] = []): Walk {
  return {
    id: 'w-g', unit_key: 'k', engine: 'tab', status: 'guided', cursor: 3,
    steps: [{ line: 1, verb: 'goto', args: { path: '/' }, engine: 'tab', raw: 'goto /' }],
    acting_as: 'maria@example.com', error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
    guided: {
      title: 'Ask for instalments', where: [], do: [], expect: [], files: [],
      people,
      items: [
        { person: 'maria@example.com', path: '/client/cases/42', lines: [{ kind: 'do', text: 'Type “Two payments” in “Reason”', target: ['textbox', 'Reason'], value: 'Two payments' }] },
        { person: 'admin@example.com', path: '/admin/finance', lines: [{ kind: 'see', text: '“Approve” is shown', target: ['button', 'Approve'] }] },
      ],
      records: [{ name: 'case', kind: 'case', title: 'Spousal Sponsorship', reference: 'CASE-2026-1', id: '42' }],
      progress: { done, seen: [], jump: null },
    },
  };
}

function adapter(me: string | null): WalkAdapter {
  return {
    live: vi.fn(), record: vi.fn(), stop: vi.fn(), navigate: vi.fn(), whoAmI: () => me, actAs: vi.fn(),
    specimen: vi.fn(), finishGuided: vi.fn(), guidedAs: vi.fn(async () => {}), guidedProgress: vi.fn(async () => {}),
  };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('guided run support', () => {
  it('warns when the tab is someone outside the test, the tester included when they are not in it', async () => {
    await act(async () => {
      render(<GuidedCard walk={walkWith()} adapter={adapter('stranger@example.com')} title="t" onEnded={vi.fn()} />);
    });
    expect(screen.getByRole('alert').textContent).toMatch(/stranger@example.com, who is not part of this test/);
  });

  it('shows no warning for one of the people, and marks them as the current person', async () => {
    await act(async () => {
      render(<GuidedCard walk={walkWith()} adapter={adapter('maria@example.com')} title="t" onEnded={vi.fn()} />);
    });
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('You are this person')).toBeTruthy();
  });

  it('a person card tells the server first, keeping the tester place', async () => {
    const a = adapter('maria@example.com');
    await act(async () => {
      render(<GuidedCard walk={walkWith()} adapter={a} title="t" onEnded={vi.fn()} />);
    });
    await act(async () => {
      fireEvent.click(screen.getByText('Act as yourself'));
    });
    await waitFor(() => expect(a.guidedAs).toHaveBeenCalledWith('w-g', 'admin@example.com'));
    expect(a.guidedProgress).toHaveBeenCalledWith('w-g', { done: [], seen: [], jump: null });
  });

  it('offers Jump to only on the item after the last done one, switching person first when needed', async () => {
    const a = adapter('maria@example.com');
    await act(async () => {
      render(<GuidedCard walk={walkWith([0])} adapter={a} title="t" onEnded={vi.fn()} />);
    });
    const jumps = screen.getAllByRole('button', { name: /^Jump to/ });
    expect(jumps).toHaveLength(1);
    const jump = jumps[0]!;
    expect(jump.textContent).toBe('Jump to (as Ada Admin)');
    await act(async () => {
      fireEvent.click(jump);
    });
    await waitFor(() => expect(a.guidedAs).toHaveBeenCalledWith('w-g', 'admin@example.com'));
    expect(a.guidedProgress).toHaveBeenCalledWith('w-g', { done: [0], seen: [], jump: '/admin/finance' });
  });

  it('Use fills the value into its field on the page, never into the card', async () => {
    const page = document.createElement('div');
    page.innerHTML = '<label for="r">Reason</label><input id="r" type="text" />';
    document.body.appendChild(page);
    try {
      await act(async () => {
        render(<GuidedCard walk={walkWith()} adapter={adapter('maria@example.com')} title="t" onEnded={vi.fn()} />);
      });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Use' }));
      });
      await waitFor(() => expect((page.querySelector('#r') as HTMLInputElement).value).toBe('Two payments'));
    } finally {
      page.remove();
    }
  });

  it('Use on a field that is not on the page says so at once', async () => {
    await act(async () => {
      render(<GuidedCard walk={walkWith()} adapter={adapter('maria@example.com')} title="t" onEnded={vi.fn()} />);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Use' }));
    });
    expect(screen.getByText(/“Reason” is not on this page yet/)).toBeTruthy();
  });

  it('only the part to do now is open; ticking it folds it and opens the next (owner 2026-12-22)', async () => {
    await act(async () => {
      render(<GuidedCard walk={walkWith()} adapter={adapter('maria@example.com')} title="t" onEnded={vi.fn()} />);
    });
    const fold = (name: RegExp) => screen.getByRole('button', { name }).getAttribute('aria-expanded');
    expect([fold(/^1\. As Maria/), fold(/^2\. As Ada/)]).toEqual(['true', 'false']);

    // The tester's own fold is kept, until a part is ticked.
    fireEvent.click(screen.getByRole('button', { name: /^1\. As Maria/ }));
    expect(fold(/^1\. As Maria/)).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: /^1\. As Maria/ }));

    await act(async () => {
      fireEvent.click(screen.getByLabelText('Part 1 done'));
    });
    expect([fold(/^1\. As Maria/), fold(/^2\. As Ada/)]).toEqual(['false', 'true']);
  });

  it('the part to do shows what to do, and the last part carries the check’s expectations to tick', async () => {
    const w = walkWith();
    w.guided!.expect = ['The request is under review'];
    const a = adapter('maria@example.com');
    await act(async () => {
      render(<GuidedCard walk={w} adapter={a} title="t" onEnded={vi.fn()} />);
    });
    expect(screen.queryByText('The request is under review')).toBeNull();
    expect(screen.queryByText(/^What you should see/)).toBeNull();
    expect(screen.getByText('Type “Two payments” in “Reason”')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^2\. As Ada/ }));
    expect(screen.getByText('“Approve” is shown')).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByLabelText('The request is under review'));
    });
    expect(a.guidedProgress).toHaveBeenCalledWith('w-g', { done: [], seen: [0], jump: null });
  });

  it('lists the records the setup made, by title and reference', async () => {
    await act(async () => {
      render(<GuidedCard walk={walkWith()} adapter={adapter('maria@example.com')} title="t" onEnded={vi.fn()} />);
    });
    expect(screen.getByText('Spousal Sponsorship')).toBeTruthy();
    expect(screen.getByText('(CASE-2026-1)')).toBeTruthy();
  });
});
