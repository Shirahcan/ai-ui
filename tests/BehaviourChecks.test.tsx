import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RegisterNodePanel, type RegisterNode } from '../src/qa';

const group: RegisterNode = {
  unit: { key: 'behaviour:finance.instalments', title: 'What instalments must do', level: 'unit', kind: 'behaviour_group', excluded: null },
  coverage: { atomics: 2, tested: 0, percent: 0 },
  children: [
    {
      key: 'behaviour:finance.instalments#request-mkt', title: 'A marketplace client asks to pay in instalments', excluded: null,
      tested: false, ux_tested: false, group: 'behaviour', kind: 'behaviour',
      spec: { start: ['A marketplace client at the payment step'], where: ['The payment step'], do: ['Press Request a plan', 'Send it'],
        expect: [{ kind: 'http', text: 'The request succeeds' }, { kind: 'notification', text: 'Admins are told' }], variant: 'mkt' },
    },
    {
      key: 'behaviour:finance.instalments#approved-mkt', title: 'An admin approves it', excluded: null, tested: true, ux_tested: false,
      group: 'behaviour', kind: 'behaviour',
      spec: { start: ['Everything in the request check'], where: ['Admin finance'], do: ['Approve'], expect: [{ kind: 'email', text: 'The client is emailed' }] },
      builds_on: [{ key: 'behaviour:finance.instalments#request-mkt', title: 'A marketplace client asks to pay in instalments' }],
    },
  ],
  children_shown: '2 of 2', holders: [], scenarios: [], last_runs: [],
};

const route: RegisterNode = {
  unit: { key: 'route:POST x', title: 'Ask for instalments', level: 'unit', kind: 'route', excluded: null },
  coverage: { atomics: 2, tested: 0, percent: 0 },
  children: [
    { key: 'route:POST x#role:client', title: 'Client may do it', excluded: null, tested: false, group: 'access', kind: 'role' },
    { key: 'route:POST x#refuse:403', title: 'Refuses someone not allowed (403)', excluded: null, tested: true, group: 'access', kind: 'refusal' },
  ],
  exercised_by: [{ key: 'behaviour:finance.instalments#request-mkt', title: 'A marketplace client asks to pay in instalments', tested: false }],
  children_shown: '2 of 2', holders: [], scenarios: [], last_runs: [],
};

describe('behaviour checks in the panel', () => {
  it('says why a check held on purpose has nothing to run, and drops the reason once it has passed', () => {
    const reason = 'Zoom is set up on the shared service.';
    const first = group.children[0]!;
    const child = { ...first, walk_proven: false, spec: { ...first.spec!, walk_held: reason } };
    const view = render(<RegisterNodePanel node={{ ...group, children: [child] }} />);

    expect(screen.getByText('Nothing to run')).toBeTruthy();
    expect(screen.getByText(new RegExp(reason))).toBeTruthy();
    expect(screen.queryByText('Not tested yet')).toBeNull();
    expect(screen.queryByText('Walk not verified')).toBeNull();

    view.rerender(<RegisterNodePanel node={{ ...group, children: [{ ...child, tested: true }] }} />);
    expect(screen.queryByText('Nothing to run')).toBeNull();
  });

  it('reads each check as a test: start, where, do, expect, and what it builds on', () => {
    const onOpen = vi.fn();
    const actions = vi.fn(() => <button type="button">Actions</button>);
    render(<RegisterNodePanel node={group} onOpen={onOpen} renderCheckActions={actions} />);

    expect(screen.getByText('What it must do')).toBeTruthy();
    expect(actions).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: /An admin approves it/ }));
    expect(screen.getByText('Builds on')).toBeTruthy();
    expect(screen.getByText('The client is emailed')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'A marketplace client asks to pay in instalments' }));
    expect(onOpen).toHaveBeenCalledWith('behaviour:finance.instalments#request-mkt');
  });

  it('folds access checks away and leads a code part with what the feature must do through it', () => {
    render(<RegisterNodePanel node={route} onOpen={() => undefined} />);

    expect(screen.getByText(/Access: who may reach it/)).toBeTruthy();
    expect(screen.getByText('(1 of 2 passed)')).toBeTruthy();
    expect(screen.getByText('The feature’s behaviour checks that go through this.'.replace('’', "'"))).toBeTruthy();
    expect(screen.getByRole('button', { name: 'A marketplace client asks to pay in instalments' })).toBeTruthy();
  });
});

describe('a check marks whether its walk is verified (owner 2026-12-02)', () => {
  it('reads "Verified walk" or "Walk not verified", and nothing when the product does not say', async () => {
    const { BehaviourCheck } = await import('../src/qa/BehaviourCheck');
    const spec = { start: [], where: [], do: ['Press it'], expect: [{ kind: 'visible', text: 'Done' }] };
    const { rerender } = render(<BehaviourCheck title="A check" spec={spec as never} dev={false} ux={null} phase="ux" walkVerified />);
    expect(screen.getByText('Verified walk')).toBeTruthy();
    rerender(<BehaviourCheck title="A check" spec={spec as never} dev={false} ux={null} phase="ux" walkVerified={false} />);
    expect(screen.getByText('Walk not verified')).toBeTruthy();
    rerender(<BehaviourCheck title="A check" spec={spec as never} dev={false} ux={null} phase="ux" />);
    expect(screen.queryByText(/walk/i)).toBeNull();
  });
});
