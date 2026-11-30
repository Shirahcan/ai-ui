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

    expect(screen.getByRole('img', { name: '1 of 4 checks passed' })).toBeTruthy();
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

    expect(screen.getByText('Passed')).toBeTruthy();
    expect(screen.getByText('Not tested yet')).toBeTruthy();
    expect(screen.getByText(/Sofia is testing this for developer testing until/)).toBeTruthy();
    expect(screen.getByText('route:POST roles')).toBeTruthy();
    expect(screen.getByText(/The draft failed: AI is switched off/)).toBeTruthy();
    expect(screen.getByText('Problem reported')).toBeTruthy();
    expect(screen.getByText('Actions')).toBeTruthy();
  });

  it('shows a non-technical tester only their phase, in plain words, with no keys', () => {
    const page: RegisterNode = {
      unit: { key: 'page:/client/notes', title: 'Notes page', level: 'unit', kind: 'page', excluded: null, visible: true },
      coverage: { atomics: 2, tested: 2, percent: 100, ux: { atomics: 2, tested: 1, percent: 50 } },
      children: [
        { key: 'page:/client/notes#state:empty', title: 'Says what to do when there is nothing yet', excluded: null, tested: true, ux_tested: true },
        { key: 'page:/client/notes#state:error', title: 'Explains a failure', excluded: null, tested: true, ux_tested: false },
      ],
      children_shown: '2 of 2', holders: [], scenarios: [{ key: 'CLI-NOTE-001', title: 'Open your notes', status: 'approved', priority: 'P1', version: 2, drafting: false, drafting_error: null }], last_runs: [],
    };
    render(<RegisterNodePanel node={page} phase="ux" showKeys={false} />);

    expect(screen.getByText('Page')).toBeTruthy();
    expect(screen.getByText(/UI\/UX testing: 1 of 2 checks passed/)).toBeTruthy();
    expect(screen.getByText('Tried')).toBeTruthy();
    expect(screen.getByText('Ready to try')).toBeTruthy();
    expect(screen.getByText('Ready')).toBeTruthy();
    expect(screen.queryByText('page:/client/notes')).toBeNull();
    expect(screen.queryByText('CLI-NOTE-001')).toBeNull();
  });

  it('draws the tree in the UI/UX phase from its own numbers', () => {
    render(<RegisterTree phase="ux" suites={[{ key: 's', title: 'Client journey', atomics: 9, tested: 9, percent: 100, ux: { atomics: 3, tested: 1, percent: 33 } }]} fetchNode={vi.fn()} onOpen={vi.fn()} />);
    expect(screen.getByRole('img', { name: '1 of 3 checks passed' })).toBeTruthy();
  });
});
