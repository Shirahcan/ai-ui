import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CheckRow, PanelChecks, type RegisterNode } from '../src/qa';

type Child = RegisterNode['children'][number];

/**
 * 2026-12-17, tester Lanre: "after doing them... rather than pass or fail it still says not tested yet". A walked page
 * check (role, loading, empty, error) is a plain row, and the row read only the pass: a failed or stopped page walk
 * left it at "Not tested yet". It now says how the last walk ended, as a behaviour check does.
 */
const pageCheck = (over: Partial<Child>): Child => ({
  key: 'page:/affiliate/apply#state:error', title: 'Shows an error it can recover from', excluded: null, level: 'atomic',
  kind: 'page_state', tested: false, ux_tested: null, runnable: true, ...over,
} as Child);

function rowFor(check: Child, phase: 'dev' | 'ux' = 'dev'): void {
  render(<ul><li><CheckRow check={check} phase={phase} /></li></ul>);
}

describe('CheckRow and the last walk', () => {
  it('says a failed page walk failed, at which step', () => {
    rowFor(pageCheck({ last_walk: { status: 'failed', step: 4, steps: 9, at: null, why: 'Expected text not found' } }));

    expect(screen.getByText('Failed at step 4 of 9')).toBeTruthy();
    expect(screen.queryByText('Not tested yet')).toBeNull();
  });

  it('says a stopped page walk stopped', () => {
    rowFor(pageCheck({ last_walk: { status: 'stopped', step: 2, steps: 7, at: null, why: null } }));

    expect(screen.getByText('Stopped at step 2 of 7')).toBeTruthy();
  });

  it('reads a later failure as a failure (a failed walk withdraws the pass)', () => {
    rowFor(pageCheck({ tested: true, last_walk: { status: 'failed', step: 3, steps: 5, at: null, why: null } }));

    expect(screen.getByText('Failed at step 3 of 5')).toBeTruthy();
  });

  it('reads "Not tested yet" only when no walk ended', () => {
    rowFor(pageCheck({ last_walk: null }));

    expect(screen.getByText('Not tested yet')).toBeTruthy();
  });

  it('says a check with no test written is not ready, never that Porter cannot run it (owner 2026-12-22)', () => {
    rowFor(pageCheck({ runnable: false, last_walk: null }));

    expect(screen.getByText('Not ready to test yet')).toBeTruthy();
    expect(screen.queryByText(/cannot run/i)).toBeNull();
  });

  it('sets the checks with no test written apart, folded, saying there is nothing to do', () => {
    const node = {
      unit: { key: 'page:/marketplace', title: 'Marketplace', level: 'unit' }, coverage: {},
      children: [
        pageCheck({ title: 'Has a test' }),
        pageCheck({ key: 'page:/marketplace#state:empty', title: 'Has no test', runnable: false }),
      ],
      children_shown: '2 of 2',
    } as unknown as RegisterNode;
    render(<PanelChecks node={node} phase="dev" />);

    const group = screen.getByText('Has no test').closest('details');
    expect(group?.textContent).toContain('nothing for you to do here');
    expect(group?.textContent).not.toContain('Has a test');
    expect(group?.open).toBe(false);
  });

  // Owner 2026-12-18: "the register should match the last walk", in every tester's view.
  it('shows a UI/UX tester how the last walk ended too', () => {
    rowFor(pageCheck({ tested: true, ux_tested: false, last_walk: { status: 'failed', step: 1, steps: 4, at: null, why: null } }), 'ux');

    expect(screen.getByText('Failed at step 1 of 4')).toBeTruthy();
  });

  it('keeps a UI/UX tester\'s own word when the last walk passed', () => {
    rowFor(pageCheck({ tested: true, ux_tested: false, last_walk: { status: 'passed', step: 4, steps: 4, at: null, why: null } }), 'ux');

    expect(screen.getByText('Ready to try')).toBeTruthy();
  });
});
