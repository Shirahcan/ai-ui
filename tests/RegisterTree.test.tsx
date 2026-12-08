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

  it('pages a long list: "Show the other N" reads the next page and appends it (owner 2026-12-07)', async () => {
    const row = (i: number) => ({ key: `feature:f${i}`, title: `Feature ${i}`, excluded: null, atomics: 1, tested: 0, percent: 0, level: 'feature' as const });
    const first: RegisterNode = { ...feature, children: [row(1), row(2)], children_shown: '2 of 3', children_offset: 0, children_total: 3, children_page: 2, children_more: true };
    const second: RegisterNode = { ...feature, children: [row(3)], children_shown: '3 of 3', children_offset: 2, children_total: 3, children_page: 2, children_more: false };
    const fetchNode = vi.fn(async (_key: string, offset?: number) => (offset ? second : first));
    render(<RegisterTree suites={[{ key: 'suite:lmia', title: 'LMIA application', atomics: 3, tested: 0, percent: 0 }]} fetchNode={fetchNode} onOpen={vi.fn()} />);

    fireEvent.click(screen.getByText('LMIA application'));
    await waitFor(() => expect(screen.getByText('Feature 2')).toBeTruthy());
    expect(screen.getByText('Showing 2 of 3.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show the other 1' }));
    await waitFor(() => expect(screen.getByText('Feature 3')).toBeTruthy());
    expect(fetchNode).toHaveBeenLastCalledWith('suite:lmia', 2);
    expect(screen.getByText('Feature 1')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Show/ })).toBeNull();
  });

  it('pages the panel\'s checks with the same loader', async () => {
    const check = (i: number) => ({ key: `route:POST roles#c${i}`, title: `Check ${i}`, excluded: null, tested: false });
    const page1: RegisterNode = { ...unit, children: [check(1)], children_shown: '1 of 2', children_offset: 0, children_total: 2, children_page: 1, children_more: true };
    const page2: RegisterNode = { ...unit, children: [check(2)], children_shown: '2 of 2', children_offset: 1, children_total: 2, children_page: 1, children_more: false };
    const fetchNode = vi.fn(async () => page2);
    render(<RegisterNodePanel node={page1} nameOf={(id) => id} fetchNode={fetchNode} />);

    fireEvent.click(screen.getByRole('button', { name: 'Show the other 1' }));
    await waitFor(() => expect(screen.getByText('Check 2')).toBeTruthy());
    expect(fetchNode).toHaveBeenCalledWith('route:POST roles', 1);
    expect(screen.getByText('Showing 2 of 2.')).toBeTruthy();
  });

  it('badges a row Porter generated, with its review state', async () => {
    const generated: RegisterNode = { ...feature, children: [{ key: 'feature:gen.overview-abc123', title: 'Client journey overview', excluded: null, atomics: 1, tested: 0, percent: 0, source: 'generated', review_state: 'draft' }] };
    render(<RegisterTree suites={[{ key: 'suite:lmia', title: 'LMIA application', atomics: 4, tested: 1, percent: 25 }]} fetchNode={vi.fn(async () => generated)} onOpen={vi.fn()} />);
    fireEvent.click(screen.getByText('LMIA application'));
    await waitFor(() => expect(screen.getByText('Client journey overview')).toBeTruthy());
    expect(screen.getByText('Generated')).toBeTruthy();
    expect(screen.getByText('Draft')).toBeTruthy();
  });

  it('badges a generated check in the panel', () => {
    render(<RegisterNodePanel node={{ ...unit, children: [{ key: 'route:POST roles#gen-x', title: 'A generated check', excluded: null, tested: false, source: 'generated', review_state: 'approved' }] }} nameOf={(id) => id} />);
    expect(screen.getByText('Generated')).toBeTruthy();
  });

  it('badges draft and paused features, and the curated-only view hides a feature with nothing curated in it', async () => {
    const mixed: RegisterNode = { ...feature, children: [
      { key: 'feature:a', title: 'Paying for a service', excluded: null, atomics: 1, tested: 0, percent: 0, level: 'feature', curation: 'curated' },
      { key: 'feature:b', title: 'Conversations', excluded: null, atomics: 1, tested: 0, percent: 0, level: 'feature', curation: 'draft', curated_below: true },
      { key: 'feature:c', title: 'Intake forms', excluded: null, atomics: 1, tested: 0, percent: 0, level: 'feature', curation: 'draft', curated_below: false },
      { key: 'feature:d', title: 'The LMIA', excluded: null, atomics: 1, tested: 0, percent: 0, level: 'feature', curation: 'paused', curation_note: 'Overhaul coming', curated_below: false },
    ] };
    const suites = [{ key: 'suite:lmia', title: 'LMIA application', atomics: 4, tested: 1, percent: 25 }];
    const { unmount } = render(<RegisterTree suites={suites} fetchNode={vi.fn(async () => mixed)} onOpen={vi.fn()} />);
    fireEvent.click(screen.getByText('LMIA application'));
    await waitFor(() => expect(screen.getByText('Intake forms')).toBeTruthy());
    expect(screen.getAllByText('Draft')).toHaveLength(2);
    expect(screen.getByText('Paused').getAttribute('title')).toBe('Paused: Overhaul coming');
    unmount();

    render(<RegisterTree suites={suites} fetchNode={vi.fn(async () => mixed)} onOpen={vi.fn()} curatedOnly />);
    fireEvent.click(screen.getByText('LMIA application'));
    await waitFor(() => expect(screen.getByText('Paying for a service')).toBeTruthy());
    expect(screen.getByText('Conversations')).toBeTruthy();
    expect(screen.queryByText('Intake forms')).toBeNull();
    expect(screen.queryByText('The LMIA')).toBeNull();
  });

  it('says in the panel why a draft cannot be claimed', () => {
    render(<RegisterNodePanel node={{ ...feature, unit: { ...feature.unit, curation: 'draft' } }} nameOf={(id) => id} />);
    expect(screen.getByText(/A first draft: its checks are not curated yet/)).toBeTruthy();
  });

  it('says what to do when the register is empty', () => {
    render(<RegisterTree suites={[]} fetchNode={vi.fn()} onOpen={vi.fn()} />);
    expect(screen.getByText(/The register is empty/)).toBeTruthy();
  });
});

describe('RegisterNodePanel', () => {
  it('shows each atomic unit with its state and the holder, and no longer the legacy scenarios or their runs', () => {
    render(<RegisterNodePanel node={unit} nameOf={(id) => (id === 'u1' ? 'Sofia' : id)} renderActions={() => <button type="button">Actions</button>} />);

    expect(screen.getByText('Passed')).toBeTruthy();
    expect(screen.getByText('Not tested yet')).toBeTruthy();
    expect(screen.getByText(/Sofia is testing this for developer testing until/)).toBeTruthy();
    expect(screen.getByText('route:POST roles')).toBeTruthy();
    // Owner 2026-12-01: the legacy scenarios section and its runs were removed.
    expect(screen.queryByText(/The draft failed/)).toBeNull();
    expect(screen.queryByText('Problem reported')).toBeNull();
    expect(screen.queryByText('Scenarios')).toBeNull();
    expect(screen.getByText('Actions')).toBeTruthy();
  });

  it('names the developer a claim names to fix what it finds', () => {
    const fixed = { ...unit, holders: [{ unit_key: 'route:POST roles', tester: 'u1', fixer: 'u2', expires_at: '2026-12-07T10:00:00Z' }] };
    render(<RegisterNodePanel node={fixed} nameOf={(id) => (id === 'u1' ? 'Sofia' : 'Lanre')} />);
    expect(screen.getByText(/Sofia is testing this .*, and Lanre fixes what it finds\./)).toBeTruthy();
  });

  it('folds a long "Being tested" list, with its count in the heading, and keeps a short one open', () => {
    const many = { ...unit, holders: Array.from({ length: 6 }, (_, i) => ({ unit_key: `route:POST roles#c${i}`, unit_title: `Check ${i}`, tester: 'u1', expires_at: '2026-12-07T10:00:00Z' })) };
    const { container, unmount } = render(<RegisterNodePanel node={many} nameOf={() => 'Sofia'} />);
    const details = container.querySelector('details');
    expect(details?.open).toBe(false);
    expect(details?.querySelector('summary')?.textContent).toContain('6');
    unmount();

    const { container: short } = render(<RegisterNodePanel node={unit} nameOf={() => 'Sofia'} />);
    expect(short.querySelector('details')?.open).toBe(true);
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
    expect(screen.queryByText('Open your notes')).toBeNull();
    expect(screen.queryByText('page:/client/notes')).toBeNull();
    expect(screen.queryByText('CLI-NOTE-001')).toBeNull();
  });

  it('draws the tree in the UI/UX phase from its own numbers', () => {
    render(<RegisterTree phase="ux" suites={[{ key: 's', title: 'Client journey', atomics: 9, tested: 9, percent: 100, ux: { atomics: 3, tested: 1, percent: 33 } }]} fetchNode={vi.fn()} onOpen={vi.fn()} />);
    expect(screen.getByRole('img', { name: '1 of 3 checks passed' })).toBeTruthy();
  });
});

describe('The product map (1.77.0)', () => {
  const area: RegisterNode = {
    unit: { key: 'suite:applications', title: 'Client applications', level: 'suite', kind: 'suite', excluded: null },
    coverage: { atomics: 3, tested: 0, percent: 0 },
    children: [{ key: 'feature:applications.study', title: 'Study', level: 'feature', description: 'Study permits and reapplications.', excluded: null, atomics: 3, tested: 0, percent: 0 }],
    children_shown: '1 of 1', holders: [], scenarios: [], last_runs: [],
  };
  const study: RegisterNode = {
    unit: { key: 'feature:applications.study', title: 'Study', level: 'feature', kind: 'feature', excluded: null },
    coverage: { atomics: 3, tested: 0, percent: 0 },
    children: [
      { key: 'feature:applications.study.school', title: 'School needs', level: 'feature', excluded: null, atomics: 1, tested: 0, percent: 0 },
      { key: 'journey:study:visa:client', title: "Study Visa: the client's side", level: 'unit', excluded: null, atomics: 2, tested: 0, percent: 0 },
    ],
    children_shown: '2 of 2', holders: [], scenarios: [], last_runs: [],
  };

  it('shows what an area and a feature are, and opens sub-features at any depth', async () => {
    const fetchNode = vi.fn(async (key: string) => (key === 'suite:applications' ? area : study));
    const onOpen = vi.fn();
    render(<RegisterTree suites={[{ key: 'suite:applications', title: 'Client applications', description: 'Every application a client buys.', atomics: 3, tested: 0, percent: 0 }]} fetchNode={fetchNode} onOpen={onOpen} />);

    expect(screen.getByText('Every application a client buys.')).toBeTruthy();
    fireEvent.click(screen.getByText('Client applications'));
    await waitFor(() => expect(screen.getByText('Study permits and reapplications.')).toBeTruthy());
    fireEvent.click(screen.getByText('Study'));
    await waitFor(() => expect(screen.getByText('School needs')).toBeTruthy());

    // A sub-feature (depth 2) still opens further; a journey is a part, handed to onOpen.
    expect(screen.getByText('School needs').closest('li')?.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(screen.getByText("Study Visa: the client's side"));
    expect(onOpen).toHaveBeenCalledWith('journey:study:visa:client');
  });

  it('leads a node with where it sits, what it is, who it is for, and each step in words', () => {
    const journey: RegisterNode = {
      unit: { key: 'journey:study:visa:client', title: "Study Visa: the client's side", level: 'unit', kind: 'journey', excluded: null,
        description: 'Walk the journey as the client.', audiences: ['client'],
        path: [{ key: 'suite:applications', title: 'Client applications' }, { key: 'feature:applications.study', title: 'Study' }] },
      coverage: { atomics: 1, tested: 0, percent: 0, ux: { atomics: 1, tested: 0, percent: 0 } },
      children: [{ key: 'journey:study:visa:client#step-01', title: 'Step 1: Eligibility Check', description: 'The client: review the criteria', excluded: null, tested: false, ux_tested: false }],
      children_shown: '1 of 1', holders: [], scenarios: [], last_runs: [],
    };
    render(<RegisterNodePanel node={journey} showKeys={false} phase="ux" />);

    expect(screen.getByText('Client applications › Study · Journey')).toBeTruthy();
    expect(screen.getByText('Walk the journey as the client.')).toBeTruthy();
    expect(screen.getByLabelText('Who it is for').textContent).toContain('Clients');
    expect(screen.getByText('The client: review the criteria')).toBeTruthy();
    expect(screen.queryByText('journey:study:visa:client')).toBeNull();
  });
});

describe('RegisterNodePanel back button (owner 2026-12-02)', () => {
  it('goes up to the parent, and a top-level area has none', () => {
    const onOpen = vi.fn();
    const child: RegisterNode = { ...unit, unit: { ...unit.unit, path: [{ key: 'suite:lmia', title: 'LMIA application' }, { key: 'feature:lmia.roles', title: 'Roles' }] } };
    const { unmount } = render(<RegisterNodePanel node={child} onOpen={onOpen} />);
    fireEvent.click(screen.getByRole('button', { name: 'Back to Roles' }));
    expect(onOpen).toHaveBeenCalledWith('feature:lmia.roles');
    unmount();

    render(<RegisterNodePanel node={feature} onOpen={onOpen} />);
    expect(screen.queryByRole('button', { name: /^Back to/ })).toBeNull();
  });
});
