import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { FlowsBoard } from '../src/qa/flows/FlowsBoard';
import type { FlowSummary, FlowsAdapter } from '../src/qa/flows/types';

const state = { open: true, paused: false, passed: 1, total: 1, waiting: [], sizes: {} };

function flow(key: string, title: string, audience: string, suite?: { key: string; title: string } | null): FlowSummary {
  return { key, title, kind: 'mini', audience, state, for_me: true, claim: null, ...(suite !== undefined ? { suite } : {}) };
}

const adapter = { claim: vi.fn(), start: vi.fn(), copy: vi.fn() } as unknown as FlowsAdapter;
const board = (flows: FlowSummary[]) => render(<FlowsBoard flows={flows} kind="author" adapter={adapter} onOpen={vi.fn()} renderMenu={() => null} />);

describe('FlowsBoard grouping (owner 2026-12-16: suites like the register)', () => {
  it('groups by suite, A to Z with "Not yet sorted" last, folded until opened', () => {
    board([
      flow('a', 'Messaging, as a consultant', 'consultant', { key: 'suite:messaging', title: 'Messaging and notes' }),
      flow('b', 'Upload your passport', 'client', { key: 'suite:documents', title: 'Documents and signing' }),
      flow('c', 'Something new', 'client', null),
    ]);
    const headings = screen.getAllByRole('button', { expanded: false }).map((b) => b.textContent);
    expect(headings).toEqual(['▸Documents and signing1 flow', '▸Messaging and notes1 flow', '▸Not yet sorted1 flow']);
    expect(screen.queryByText('Messaging, as a consultant')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Messaging and notes/ }));
    expect(screen.getByText('Messaging, as a consultant')).toBeTruthy();
    // Under a suite, the row names whose story it is.
    expect(screen.getByText('For consultants')).toBeTruthy();
  });

  it('keeps the audience grouping for a host that sends no suite', () => {
    board([flow('a', 'Messaging, as a consultant', 'consultant'), flow('b', 'Upload your passport', 'client')]);
    expect(screen.getByRole('button', { name: /Consultants/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Clients/ })).toBeTruthy();
  });
});
