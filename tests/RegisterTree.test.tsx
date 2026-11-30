import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RegisterNodePanel, RegisterTree, type RegisterNode } from '../src/qa';

const feature: RegisterNode = {
  unit: { key: 'suite:lmia', title: 'LMIA application', level: 'suite', kind: 'suite', excluded: null },
  coverage: { atomics: 4, tested: 1, percent: 25 },
  children: [{ key: 'feature:lmia.roles', title: 'Roles', excluded: null, atomics: 4, tested: 1, percent: 25 }],
  children_shown: '1 of 1', holders: [], scenarios: [], last_runs: [],
};

const unit: RegisterNode = {
  unit: { key: 'route:POST roles', title: 'Submit a role', level: 'unit', kind: 'route', excluded: null },
  coverage: { atomics: 2, tested: 1, percent: 50 },
  children: [
    { key: 'route:POST roles#refuse:422', title: 'Refuses an invalid request (422)', excluded: null, tested: true },
    { key: 'route:POST roles#field:title', title: 'Field title', excluded: null, tested: false },
  ],
  children_shown: '2 of 2',
  holders: [{ unit_key: 'route:POST roles', tester: 'u1', expires_at: '2026-12-07T10:00:00Z' }],
  scenarios: [{ key: 'DRAFT-1', title: 'Draft: Submit a role', status: 'draft', priority: 'P2', version: null, drafting: false, drafting_error: 'AI is switched off' }],
  last_runs: [{ scenario: 'EMP-LMIA-001', tester: 'u1', verdict: 'failed', started_at: '2026-11-30T10:00:00Z', finding_id: 'r1', commit: 'abc' }],
};

describe('RegisterTree', () => {
  it('loads a suite when it is opened and hands a chosen row to onOpen', async () => {
    const fetchNode = vi.fn(async () => feature);
    const onOpen = vi.fn();
    render(<RegisterTree suites={[{ key: 'suite:lmia', title: 'LMIA application', atomics: 4, tested: 1, percent: 25 }]} fetchNode={fetchNode} onOpen={onOpen} />);

    expect(screen.getByRole('img', { name: '1 of 4 atomic units tested' })).toBeTruthy();
    fireEvent.click(screen.getByText('LMIA application'));
    await waitFor(() => expect(screen.getByText('Roles')).toBeTruthy());
    expect(fetchNode).toHaveBeenCalledWith('suite:lmia');
    fireEvent.click(screen.getAllByText('Details')[0]!);
    expect(onOpen).toHaveBeenCalledWith('suite:lmia');
  });

  it('says what to do when the register is empty', () => {
    render(<RegisterTree suites={[]} fetchNode={vi.fn()} onOpen={vi.fn()} />);
    expect(screen.getByText(/The register is empty/)).toBeTruthy();
  });
});

describe('RegisterNodePanel', () => {
  it('shows each atomic unit with its state, the holder, a failed draft and the run that filed a finding', () => {
    render(<RegisterNodePanel node={unit} nameOf={(id) => (id === 'u1' ? 'Sofia' : id)} renderActions={() => <button type="button">Actions</button>} />);

    expect(screen.getByText('Tested')).toBeTruthy();
    expect(screen.getByText('Untested')).toBeTruthy();
    expect(screen.getByText(/Sofia holds this until/)).toBeTruthy();
    expect(screen.getByText(/The draft failed: AI is switched off/)).toBeTruthy();
    expect(screen.getByText('Finding filed')).toBeTruthy();
    expect(screen.getByText('Actions')).toBeTruthy();
  });
});
