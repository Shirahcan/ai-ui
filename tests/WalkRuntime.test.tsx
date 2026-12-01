import React from 'react';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WalkRuntime, WALK_NUDGE_EVENT } from '../src/qa/walk/WalkRuntime';
import { find } from '../src/qa/walk/targets';
import { fromPath } from '../src/qa/walk/runner';
import type { Walk, WalkAdapter, WalkOutcome, WalkStep } from '../src/qa/walk/types';

const step = (line: number, verb: string, args: Record<string, unknown>, engine: WalkStep['engine'] = 'tab', raw = verb): WalkStep => ({ line, verb, args, engine, raw });

function page() {
  document.body.innerHTML = `
    <main>
      <h2>Payment</h2>
      <label for="reason">Why two payments</label><input id="reason" />
      <button aria-label="Ask to pay in instalments" id="ask">Ask</button>
      <button hidden>Hidden thing</button>
      <p id="status"></p>
    </main>`;
  document.getElementById('ask')!.addEventListener('click', () => {
    const v = (document.getElementById('reason') as HTMLInputElement).value;
    document.getElementById('status')!.textContent = `Your request is under review (${v})`;
  });
}

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('targets', () => {
  it('finds what a person sees by role and name, never hidden things', () => {
    page();
    expect(find('button', 'Ask to pay in instalments')?.id).toBe('ask');
    expect(find('textbox', 'why two payments')?.id).toBe('reason');
    expect(find('heading', 'Payment')?.tagName).toBe('H2');
    expect(find('button', 'Hidden thing')).toBeNull();
  });

  it('reads an id from the page path', () => {
    expect(fromPath('path:3', '/client/cases/abc-1/journey')).toBe('abc-1');
    expect(fromPath('path:9', '/client/cases')).toBeNull();
  });
});

describe('WalkRuntime', () => {
  it('takes the tab steps at the cursor, reports each, and says when the walk passed', async () => {
    page();
    let walk: Walk = {
      id: 'w1', unit_key: 'behaviour:finance.instalments#request-mkt', engine: 'tab', status: 'running', cursor: 0,
      steps: [
        step(1, 'as', { person: 'maria@example.com' }, 'both'),
        step(2, 'type', { target: ['textbox', 'Why two payments'], value: '{reason}' }),
        step(3, 'click', { target: ['button', 'Ask to pay in instalments'] }),
        step(4, 'expect', { what: 'text', words: 'under review (Two payments help)' }, 'tab', 'expect text "under review"'),
      ],
      acting_as: 'maria@example.com', error: null, saved: { reason: 'Two payments help' }, finding_id: null, results: [], started_at: null, ended_at: null,
    };
    walk.cursor = 1; // the server already took `as`
    const records: [number, WalkOutcome][] = [];
    const adapter: WalkAdapter = {
      live: vi.fn(async () => ({ walk: walk.status === 'running' ? walk : null, writing: null })),
      record: vi.fn(async (_id, idx, outcome) => {
        records.push([idx, outcome]);
        walk = { ...walk, cursor: idx + 1, status: idx + 1 >= walk.steps.length ? 'passed' : 'running' };
        return walk;
      }),
      stop: vi.fn(),
      specimen: vi.fn(),
      navigate: vi.fn(),
      whoAmI: () => 'maria@example.com',
      actAs: vi.fn(),
      titleOf: () => 'A marketplace client asks to pay in instalments',
    };

    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={50} />);
    });

    await waitFor(() => expect(screen.getByText(/Passed\. It now counts as the developer pass/)).toBeTruthy());
    expect(records.map(([i, o]) => [i, o.status])).toEqual([[1, 'passed'], [2, 'passed'], [3, 'passed']]);
    expect((document.getElementById('reason') as HTMLInputElement).value).toBe('Two payments help');
    expect(adapter.actAs).not.toHaveBeenCalled();
  });

  it('switches to the person the walk acts as before taking a step', async () => {
    const walk: Walk = {
      id: 'w2', unit_key: 'k', engine: 'tab', status: 'running', cursor: 1, steps: [step(1, 'as', { person: 'x' }, 'both'), step(2, 'click', { target: ['button', 'Go'] })],
      acting_as: 'maria@example.com', error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
    };
    const adapter: WalkAdapter = {
      live: vi.fn(async () => ({ walk, writing: null })), record: vi.fn(), stop: vi.fn(), specimen: vi.fn(), navigate: vi.fn(),
      whoAmI: () => 'admin@example.com', actAs: vi.fn(async () => undefined),
    };

    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={5000} />);
    });

    await waitFor(() => expect(adapter.actAs).toHaveBeenCalledWith('maria@example.com'));
    expect(adapter.record).not.toHaveBeenCalled();
    expect(screen.getByText(/Switching to maria@example.com/)).toBeTruthy();
  });

  it('a step whose target is missing fails, naming what the page shows instead', async () => {
    page();
    let walk: Walk = {
      id: 'w3', unit_key: 'k', engine: 'tab', status: 'running', cursor: 0, steps: [step(1, 'click', { target: ['button', 'Request instalments'] })],
      acting_as: null, error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
    };
    const seen: WalkOutcome[] = [];
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const adapter: WalkAdapter = {
      live: vi.fn(async () => ({ walk: walk.status === 'running' ? walk : null, writing: null })),
      record: vi.fn(async (_id, idx, outcome) => {
        seen.push(outcome);
        walk = { ...walk, cursor: idx + 1, status: 'failed', results: [{ idx, status: 'failed', evidence: null, error: outcome.error ?? null }] };
        return walk;
      }),
      stop: vi.fn(), specimen: vi.fn(), navigate: vi.fn(), whoAmI: () => null, actAs: vi.fn(),
    };

    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={50} />);
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(21000);
    });
    vi.useRealTimers();

    await waitFor(() => expect(seen).toHaveLength(1));
    expect(seen[0]?.status).toBe('failed');
    expect(seen[0]?.error).toContain('No button "Request instalments"');
    expect(seen[0]?.error).toContain('"Ask to pay in instalments"');
  });
});

describe('WalkRuntime polling', () => {
  it('asks rarely while nothing runs, and at once when nudged', async () => {
    vi.useFakeTimers();
    try {
      const live = vi.fn(async () => ({ walk: null, writing: null }));
      const adapter = { live, record: vi.fn(), stop: vi.fn(), specimen: vi.fn(), navigate: vi.fn(), whoAmI: () => null, actAs: vi.fn() } as unknown as WalkAdapter;
      render(<WalkRuntime adapter={adapter} pollMs={1000} idlePollMs={15000} />);
      await vi.advanceTimersByTimeAsync(10);
      expect(live).toHaveBeenCalledTimes(1);

      // Idle: no second ask within 14 seconds, where an active walk would have been asked 14 times.
      await vi.advanceTimersByTimeAsync(14000);
      expect(live).toHaveBeenCalledTimes(1);

      // A walk started on this page: the runtime asks now, and keeps one timer, not two.
      await act(async () => {
        window.dispatchEvent(new Event(WALK_NUDGE_EVENT));
      });
      await vi.advanceTimersByTimeAsync(10);
      expect(live).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(15000);
      expect(live).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('WalkRuntime never acts out a step twice (owner 2026-12-01: "Send request" fired 4 times)', () => {
  it('two mounted copies and a refused record still click once', async () => {
    sessionStorage.clear();
    document.body.innerHTML = `<main><button id="send">Send request</button></main>`;
    let clicks = 0;
    document.getElementById('send')!.addEventListener('click', () => {
      clicks += 1;
    });
    let walk: Walk = {
      id: 'w-twice', unit_key: 'behaviour:x', engine: 'tab', status: 'running', cursor: 0,
      steps: [step(1, 'click', { target: ['button', 'Send request'] })],
      acting_as: null, error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
    };
    let refused = false;
    const adapter: WalkAdapter = {
      live: vi.fn(async () => ({ walk: walk.status === 'running' ? walk : null, writing: null })),
      record: vi.fn(async (_id, idx) => {
        if (!refused) {
          refused = true; // the first record is refused, as a stale copy's would be
          throw new Error('This walk is at step 1, not 0: reload to resume.');
        }
        walk = { ...walk, cursor: idx + 1, status: 'passed' };
        return walk;
      }),
      stop: vi.fn(),
      specimen: vi.fn(),
      navigate: vi.fn(),
      whoAmI: () => null,
      actAs: vi.fn(),
      titleOf: () => 'Send',
    };

    await act(async () => {
      render(
        <>
          <WalkRuntime adapter={adapter} pollMs={30} />
          <WalkRuntime adapter={adapter} pollMs={30} />
        </>,
      );
    });
    await waitFor(() => expect(walk.status).toBe('passed'), { timeout: 3000 });
    expect(clicks).toBe(1);
    expect(adapter.record).toHaveBeenCalledTimes(2);
  });
});

describe('WalkRuntime leaves the test person when a walk is over (owner 2026-12-01: clean up when done or failed)', () => {
  const adapterFor = (get: () => Walk | null, leave: () => Promise<void>): WalkAdapter => ({
    live: vi.fn(async () => ({ walk: get(), writing: null })),
    record: vi.fn(async () => {
      throw new Error('not used');
    }),
    stop: vi.fn(),
    specimen: vi.fn(),
    navigate: vi.fn(),
    whoAmI: () => 'maria@example.com',
    actAs: vi.fn(),
    leave,
  });

  it('leaves once when its last step ends the walk', async () => {
    sessionStorage.clear();
    document.body.innerHTML = `<main><h2>Payment</h2></main>`;
    let walk: Walk | null = {
      id: 'w-leave', unit_key: 'behaviour:x', engine: 'tab', status: 'running', cursor: 0,
      steps: [step(1, 'expect', { what: 'text', words: 'Payment' }, 'tab', 'expect text "Payment"')],
      acting_as: 'maria@example.com', error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
    };
    const leave = vi.fn(async () => undefined);
    const adapter = adapterFor(() => (walk && walk.status === 'running' ? walk : null), leave);
    adapter.record = vi.fn(async (_id, idx) => {
      walk = { ...walk!, cursor: idx + 1, status: 'failed' };
      return walk;
    });

    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(leave).toHaveBeenCalledTimes(1), { timeout: 3000 });
    await new Promise((r) => setTimeout(r, 150));
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it('leaves when the server ends the walk this tab was taking', async () => {
    sessionStorage.clear();
    document.body.innerHTML = `<main></main>`;
    let walk: Walk | null = {
      id: 'w-server-end', unit_key: 'behaviour:x', engine: 'tab', status: 'running', cursor: 0,
      steps: [step(1, 'expect', { what: 'email', to: 'x' }, 'server', 'expect email')],
      acting_as: 'maria@example.com', error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
    };
    const leave = vi.fn(async () => undefined);
    const adapter = adapterFor(() => walk, leave);

    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(adapter.live).toHaveBeenCalled());
    walk = null; // the server's step failed and ended it
    await waitFor(() => expect(leave).toHaveBeenCalledTimes(1), { timeout: 3000 });
  });
});

describe('a missed step is repaired in place (owner 2026-12-01)', () => {
  it('asks Porter with what the page offers, takes the repaired step at the same place, and never records the miss', async () => {
    page();
    let walk: Walk = {
      id: 'w-rep', unit_key: 'behaviour:finance.instalments#approved-mkt', engine: 'tab', status: 'running', cursor: 0,
      steps: [
        step(1, 'click', { target: ['link', 'Send my request'] }, 'tab', 'click link "Send my request"'),
        step(2, 'expect', { what: 'text', words: 'under review' }, 'tab', 'expect text "under review"'),
      ],
      acting_as: null, error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
    };
    const records: [number, WalkOutcome][] = [];
    let asked: { page: string } | null = null;
    const adapter: WalkAdapter = {
      live: vi.fn(async () => ({ walk: walk.status === 'running' ? walk : null, writing: null })),
      record: vi.fn(async (_id, idx, outcome) => {
        records.push([idx, outcome]);
        walk = { ...walk, cursor: idx + 1, status: idx + 1 >= walk.steps.length ? 'passed' : 'running' };
        return walk;
      }),
      repair: vi.fn(async (_id, idx, failed) => {
        asked = failed;
        // The server put the repaired line in place of the missed one.
        const steps = [...walk.steps];
        steps.splice(idx, 1, step(1, 'click', { target: ['button', 'Ask to pay in instalments'] }, 'tab', 'click button "Ask to pay in instalments"'));
        walk = { ...walk, steps };
        return true;
      }),
      stop: vi.fn(),
      specimen: vi.fn(),
      navigate: vi.fn(),
      whoAmI: () => null,
      actAs: vi.fn(),
      titleOf: () => 'An admin approves a marketplace request',
    };

    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={50} />);
    });
    await waitFor(() => expect(walk.status).toBe('passed'), { timeout: 30000 });

    expect(asked!.page).toContain('button "Ask to pay in instalments"');
    expect(records.map(([idx, o]) => [idx, o.status])).toEqual([[0, 'passed'], [1, 'passed']]);
  }, 40000);
});

describe('a step the server corrects in place is taken again, not re-sent as the old miss (owner 2026-12-01)', () => {
  it('runs the corrected line after the server hands the same step back', async () => {
    document.body.innerHTML = '<header><h1>Study permit application / Payment</h1></header><div role="region" aria-label="Your instalment request"><p>Your request was approved</p></div>';
    let walk: Walk = {
      id: 'w-fix', unit_key: 'behaviour:finance.instalments#approved-mkt', engine: 'tab', status: 'running', cursor: 0,
      steps: [step(1, 'expect', { what: 'text', words: 'Your request was approved', within: 'Payment' }, 'tab', 'expect text "Your request was approved" in "Payment"')],
      acting_as: null, error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
    };
    const records: [number, string][] = [];
    const adapter: WalkAdapter = {
      live: vi.fn(async () => ({ walk: walk.status === 'running' ? walk : null, writing: null })),
      record: vi.fn(async (_id, idx, outcome) => {
        records.push([idx, outcome.status]);
        if (outcome.status === 'failed' && records.length === 1) {
          // The server corrects the section name and re-opens the walk on the same step.
          walk = { ...walk, cursor: idx, steps: [step(1, 'expect', { what: 'text', words: 'Your request was approved', within: 'Your instalment request' }, 'tab')] };
          return walk;
        }
        walk = { ...walk, cursor: idx + 1, status: outcome.status === 'passed' ? 'passed' : 'failed' };
        return walk;
      }),
      stop: vi.fn(),
      specimen: vi.fn(),
      navigate: vi.fn(),
      whoAmI: () => null,
      actAs: vi.fn(),
      titleOf: () => 'An admin approves a marketplace request',
    };

    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={50} />);
    });
    await waitFor(() => expect(walk.status).not.toBe('running'), { timeout: 40000 });

    expect(records).toEqual([[0, 'failed'], [0, 'passed']]);
  }, 50000);
});
