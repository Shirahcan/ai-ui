import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WalkRuntime, WALK_NUDGE_EVENT } from '../src/qa/walk/WalkRuntime';
import { find, otherKind } from '../src/qa/walk/targets';
import { fromPath } from '../src/qa/walk/runner';
import { RECORDER_CHANNEL, type RecorderMessage } from '../src/qa/walk/record';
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

  it('another kind of control stands in only when it is called exactly that (2026-12-09: tab "Portify" pressed "Account menu for Pia Portify")', () => {
    document.body.innerHTML = `
      <main>
        <button aria-label="Account menu for Pia Portify" id="account">PP</button>
        <a href="#" id="rec">Receivables</a>
      </main>`;
    expect(otherKind('tab', 'Portify')).toBeNull();
    expect(otherKind('tab', 'Receivables')?.[1].id).toBe('rec');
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

    // Each action settles the page before the next step (plan walk-sync-journal 04a): a quiet beat each.
    await waitFor(() => expect(screen.getByText(/Passed\. It now counts as the developer pass/)).toBeTruthy(), { timeout: 5000 });
    expect(records.map(([i, o]) => [i, o.status])).toEqual([[1, 'passed'], [2, 'passed'], [3, 'passed']]);
    expect((document.getElementById('reason') as HTMLInputElement).value).toBe('Two payments help');
    expect(adapter.actAs).not.toHaveBeenCalled();
  });

  it('no-wait takes the next step while this one is still under way (2026-12-22: a sending file\'s Cancel was gone)', async () => {
    document.body.innerHTML = '<main><button id="send">Send file</button><div id="sending"></div><p id="status"></p></main>';
    document.getElementById('send')!.addEventListener('click', () => {
      const box = document.getElementById('sending')!;
      box.innerHTML = '<div aria-busy="true">Sending</div><button>Cancel upload</button>';
      const done = setTimeout(() => { box.innerHTML = ''; document.getElementById('status')!.textContent = 'Sent'; }, 4000);
      box.querySelector('button')!.addEventListener('click', () => {
        clearTimeout(done);
        box.innerHTML = '';
        document.getElementById('status')!.textContent = 'Cancelled';
      });
    });
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    let walk: Walk = {
      id: 'w-no-wait', unit_key: 'validation:x#y', engine: 'tab', status: 'running', cursor: 0,
      steps: [
        step(1, 'click', { target: ['button', 'Send file'], no_wait: true, no_highlight: true }),
        step(2, 'click', { target: ['button', 'Cancel upload'], no_highlight: true }),
        step(3, 'expect', { what: 'text', words: 'Cancelled' }),
      ],
      acting_as: null, error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
    };
    const records: WalkOutcome[] = [];
    const adapter: WalkAdapter = {
      live: vi.fn(async () => ({ walk: walk.status === 'running' ? walk : null, writing: null })),
      record: vi.fn(async (_id, idx, outcome) => {
        records.push(outcome);
        walk = { ...walk, cursor: idx + 1, status: outcome.status === 'failed' ? 'failed' : idx + 1 >= walk.steps.length ? 'passed' : 'running' };
        return walk;
      }),
      stop: vi.fn(), specimen: vi.fn(), navigate: vi.fn(), whoAmI: () => null, actAs: vi.fn(), titleOf: () => 'Cancel an upload',
    };
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={50} />);
    });
    await waitFor(() => expect(records.map((r) => r.status)).toEqual(['passed', 'passed', 'passed']), { timeout: 8000 });
    expect(records[0]?.evidence).toMatchObject({ no_wait: true });
    expect(records[0]?.evidence).not.toHaveProperty('settled_ms');
    expect(records[1]?.evidence).toHaveProperty('settled_ms');
  }, 12000);

  it('says a written walk waits for the person\'s review, not that it could not be written (2026-12-06)', async () => {
    const adapter: WalkAdapter = {
      live: vi.fn(async () => ({ walk: null, writing: { unit_key: 'k', engine: 'api' as const, state: 'review' as const,
        error: 'The audit left questions only you can settle. Open the work card to approve it.', session_id: 's1' } })),
      record: vi.fn(), stop: vi.fn(), specimen: vi.fn(), navigate: vi.fn(), whoAmI: () => 'admin@example.com', actAs: vi.fn(),
    };

    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={50} />);
    });

    await waitFor(() => expect(screen.getByText('The walk needs your review')).toBeTruthy());
    expect(screen.queryByText('Porter could not write the walk')).toBeNull();
    expect(screen.getByRole('button', { name: 'Close' })).toBeTruthy();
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

  it("React's double-mount never starts a second tick beside the first (v1.145.2 took a goto twice and failed it)", async () => {
    let resolveFirst: (v: { walk: null; writing: null }) => void = () => undefined;
    const live = vi.fn(() => new Promise<{ walk: null; writing: null }>((r) => { resolveFirst = r; }));
    const adapter = { live, record: vi.fn(), stop: vi.fn(), specimen: vi.fn(), navigate: vi.fn(), whoAmI: () => null, actAs: vi.fn() } as unknown as WalkAdapter;
    render(<React.StrictMode><WalkRuntime adapter={adapter} pollMs={50} /></React.StrictMode>);
    await new Promise((r) => setTimeout(r, 120));
    expect(live).toHaveBeenCalledTimes(1); // the first tick is still waiting: the remount must not ask again
    await act(async () => {
      resolveFirst({ walk: null, writing: null });
    });
    cleanup();
  });

  it('a copy that unmounts mid-step lets the next copy take the walk (2026-12-14: Portify /wa/<token> sat with no bar)', async () => {
    // The first copy's step never finishes (its page left the app shell while it waited on it).
    const stuck = vi.fn(() => new Promise<never>(() => undefined));
    const first = { live: stuck, record: vi.fn(), stop: vi.fn(), specimen: vi.fn(), navigate: vi.fn(), whoAmI: () => null, actAs: vi.fn() } as unknown as WalkAdapter;
    const view = render(<WalkRuntime adapter={first} pollMs={50} />);
    await waitFor(() => expect(stuck).toHaveBeenCalledTimes(1));
    view.unmount();

    // The page's own copy mounts: it first lets the unmounted holder finish its step...
    const live = vi.fn(async () => ({ walk: null, writing: null }));
    const second = { live, record: vi.fn(), stop: vi.fn(), specimen: vi.fn(), navigate: vi.fn(), whoAmI: () => null, actAs: vi.fn() } as unknown as WalkAdapter;
    const realNow = Date.now;
    // A long idle pace on purpose: a copy waiting on another's loop looks again at the walking pace, not the idle one.
    render(<WalkRuntime adapter={second} pollMs={50} idlePollMs={60_000} />);
    await new Promise((r) => setTimeout(r, 150));
    expect(live).not.toHaveBeenCalled();
    // ...and takes the walk over once that holder has held it longer than any step can take (never a lock forever).
    const later = realNow() + 80_000;
    const now = vi.spyOn(Date, 'now').mockImplementation(() => later);
    try {
      await waitFor(() => expect(live).toHaveBeenCalled());
    } finally {
      now.mockRestore();
    }
  });

  it('Stop lets go of a step stuck mid-run, so the next run starts at once (2026-12-20: the next Play stalled until a reload)', async () => {
    page();
    const mk = (id: string): Walk => ({
      id, unit_key: `demo:${id}`, engine: 'tab', status: 'running', cursor: 0,
      steps: [step(1, 'expect', { what: 'text', words: 'Payment' }, 'tab', 'expect text "Payment"')],
      acting_as: null, error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
    });
    let current: Walk | null = mk('w1');
    const recorded: string[] = [];
    const adapter = {
      live: vi.fn(async () => ({ walk: current, writing: null })),
      // The first run's record never comes back: the step is stuck.
      record: vi.fn((id: string, idx: number) => {
        recorded.push(id);
        if (id === 'w1') return new Promise<never>(() => undefined);
        current = { ...(current as Walk), cursor: idx + 1, status: 'passed' };
        return Promise.resolve(current);
      }),
      stop: vi.fn(async (id: string) => {
        current = null;
        return { ...mk(id), status: 'stopped' };
      }),
      specimen: vi.fn(), navigate: vi.fn(), whoAmI: () => null, actAs: vi.fn(), titleOf: () => 'A demo',
    } as unknown as WalkAdapter;

    render(<WalkRuntime adapter={adapter} pollMs={50} />);
    await waitFor(() => expect(recorded).toEqual(['w1']), { timeout: 5000 });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    });
    await waitFor(() => expect(adapter.stop).toHaveBeenCalledWith('w1'));

    current = mk('w2');
    await act(async () => {
      window.dispatchEvent(new Event(WALK_NUDGE_EVENT));
    });
    await waitFor(() => expect(recorded).toEqual(['w1', 'w2']), { timeout: 5000 });
    cleanup();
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

  it('a refused record\'s note goes once a record goes through (Portify 2026-12-09: "A queued walk cannot record a step." stayed)', async () => {
    sessionStorage.clear();
    document.body.innerHTML = `<main><button id="go">Go</button></main>`;
    let walk: Walk = {
      id: 'w-queued', unit_key: 'flow:x', engine: 'tab', status: 'running', cursor: 0,
      steps: [step(1, 'click', { target: ['button', 'Go'] }), step(2, 'server', { op: 'make' }, 'server', 'server make user as=fay')],
      acting_as: null, error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
    };
    let refused = false;
    const adapter: WalkAdapter = {
      live: vi.fn(async () => ({ walk: walk.status === 'running' ? walk : null, writing: null })),
      record: vi.fn(async (_id, idx) => {
        if (!refused) {
          refused = true;
          throw new Error('A queued walk cannot record a step.');
        }
        // Through: the walk waits on the server's step next.
        walk = { ...walk, cursor: idx + 1 };
        return walk;
      }),
      stop: vi.fn(),
      specimen: vi.fn(),
      navigate: vi.fn(),
      whoAmI: () => null,
      actAs: vi.fn(),
      titleOf: () => 'Go',
    };

    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(walk.cursor).toBe(1), { timeout: 3000 });
    await waitFor(() => expect(screen.queryByText('A queued walk cannot record a step.')).toBeNull(), { timeout: 3000 });
    expect(adapter.record).toHaveBeenCalledTimes(2);
  });

  it('a click that leaves the page is re-sent on the next page, never clicked again (2026-12-07: Pay Now -> checkout)', async () => {
    sessionStorage.clear();
    document.body.innerHTML = `<main><button id="pay">Pay Now</button><p id="t"></p></main>`;
    let clicks = 0;
    let churn: ReturnType<typeof setInterval> | null = null;
    document.getElementById('pay')!.addEventListener('click', () => {
      clicks += 1;
      // The page is on its way out: it never goes quiet before it unloads, so the step never settles here.
      churn = setInterval(() => {
        const t = document.getElementById('t');
        if (t) t.textContent = String(Date.now());
      }, 10);
    });
    let walk: Walk = {
      id: 'w-leaves', unit_key: 'behaviour:x', engine: 'tab', status: 'running', cursor: 0,
      steps: [step(1, 'click', { target: ['button', 'Pay Now'] })],
      acting_as: null, error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
    };
    const recorded: WalkOutcome[] = [];
    const adapter: WalkAdapter = {
      live: vi.fn(async () => ({ walk: walk.status === 'running' ? walk : null, writing: null })),
      record: vi.fn(async (_id, idx, outcome: WalkOutcome) => {
        recorded.push(outcome);
        walk = { ...walk, cursor: idx + 1, status: 'passed' };
        return walk;
      }),
      stop: vi.fn(),
      specimen: vi.fn(),
      navigate: vi.fn(),
      whoAmI: () => null,
      actAs: vi.fn(),
      titleOf: () => 'Pay',
    };

    let first: ReturnType<typeof render> | null = null;
    await act(async () => {
      first = render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(clicks).toBe(1), { timeout: 3000 });
    // The browser left for the next page before the step settled. The old page goes still and its runtime, taken down,
    // finishes its wait without recording anything.
    first!.unmount();
    if (churn) clearInterval(churn);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 900));
    });
    expect(adapter.record).not.toHaveBeenCalled();

    // The next page carries a button of the same name (the checkout's own "Pay now").
    document.body.innerHTML = `<main><button id="pay2">Pay now</button></main>`;
    document.getElementById('pay2')!.addEventListener('click', () => {
      clicks += 1;
    });
    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(walk.status).toBe('passed'), { timeout: 3000 });
    expect(clicks).toBe(1);
    expect(recorded[0]?.evidence?.page_left).toBe(true);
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

  // Portify 2026-12-21: a recorded video ran on into the hand-back. The recorder ends its picture on "ended", so it must
  // be said BEFORE the tab leaves the test person.
  it('tells a recorder the run ended before it hands the tab back', async () => {
    sessionStorage.clear();
    document.body.innerHTML = `<main><h2>Payment</h2></main>`;
    let walk: Walk | null = {
      id: 'w-told', unit_key: 'demo:x', engine: 'tab', status: 'running', cursor: 0,
      steps: [step(1, 'expect', { what: 'text', words: 'Payment' }, 'tab', 'expect text "Payment"')],
      acting_as: 'maria@example.com', error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
    };
    const order: string[] = [];
    const recorder = new BroadcastChannel(RECORDER_CHANNEL);
    recorder.onmessage = (e: MessageEvent<RecorderMessage>) => {
      if (e.data?.type === 'ended') order.push(`ended:${e.data.runId}:${e.data.stopped}`);
    };
    const leave = vi.fn(async () => {
      // A BroadcastChannel delivers on a later task: give it one before the hand-back is noted.
      await new Promise((r) => setTimeout(r, 20));
      order.push('leave');
    });
    const adapter = adapterFor(() => (walk && walk.status === 'running' ? walk : null), leave);
    adapter.record = vi.fn(async (_id, idx) => {
      walk = { ...walk!, cursor: idx + 1, status: 'passed' };
      return walk;
    });

    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={30} />);
    });
    await waitFor(() => expect(order).toContain('leave'), { timeout: 3000 });
    recorder.close();
    expect(order[0]).toBe('ended:w-told:false');
  });

  it('never switches to the person of an ENDED walk; it leaves instead (2026-12-05: "Switching person..." forever)', async () => {
    sessionStorage.clear();
    const walk: Walk = {
      id: 'w-ended-as', unit_key: 'demo:x', engine: 'tab', status: 'failed', cursor: 18,
      steps: [step(1, 'as', { person: 'visitor@qa.portify.test' }, 'both')],
      acting_as: 'visitor@qa.portify.test', error: 'Nobody is "visitor@qa.portify.test".', saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
    };
    const leave = vi.fn(async () => undefined);
    const adapter = adapterFor(() => walk, leave);

    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={5000} />);
    });
    await waitFor(() => expect(leave).toHaveBeenCalled(), { timeout: 3000 });
    expect(adapter.actAs).not.toHaveBeenCalled();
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

describe('a missed text check is judged by Porter (owner 2026-12-02)', () => {
  const base = (steps: WalkStep[]): Walk => ({
    id: 'w-judge', unit_key: 'behaviour:finance.instalments#approved-mkt', engine: 'tab', status: 'running', cursor: 0, steps,
    acting_as: null, error: null, saved: {}, finding_id: null, results: [], started_at: null, ended_at: null,
  });
  const adapterFor = (get: () => Walk, set: (w: Walk) => void, repair: WalkAdapter['repair'], records: [number, WalkOutcome][]): WalkAdapter => ({
    live: vi.fn(async () => ({ walk: get().status === 'running' ? get() : null, writing: null })),
    record: vi.fn(async (_id, idx, outcome) => {
      records.push([idx, outcome]);
      set({ ...get(), cursor: idx + 1, status: outcome.status === 'passed' ? (idx + 1 >= get().steps.length ? 'passed' : 'running') : 'failed' });
      return get();
    }),
    repair,
    stop: vi.fn(), specimen: vi.fn(), navigate: vi.fn(), whoAmI: () => null, actAs: vi.fn(), titleOf: () => 'x',
  });

  it('takes the step again in the page\'s own words when Porter finds the same meaning', async () => {
    document.body.innerHTML = '<main><p>Your request to pay in instalments was approved.</p></main>';
    let walk = base([step(1, 'expect', { what: 'text', words: 'Request approved' }, 'tab', 'expect text "Request approved"')]);
    const records: [number, WalkOutcome][] = [];
    let page = '';
    const adapter = adapterFor(() => walk, (w) => (walk = w), vi.fn(async (_id, idx, failed) => {
      page = failed.page;
      walk = { ...walk, steps: [step(1, 'expect', { what: 'text', words: 'Your request to pay in instalments was approved' }, 'tab')] };
      return true;
    }), records);

    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={50} />);
    });
    await waitFor(() => expect(walk.status).not.toBe('running'), { timeout: 40000 });

    expect(page).toContain('Visible text:');
    expect(records.map(([i, o]) => [i, o.status])).toEqual([[0, 'passed']]);
  }, 50000);

  it('passes a must-be-absent line Porter judged to be a different thing, with that evidence', async () => {
    document.body.innerHTML = '<main><p>Maria Garcia is waiting on a payment-plan decision</p></main>';
    let walk = base([step(1, 'expect', { what: 'text', negated: true, words: 'waiting on a payment-plan decision' }, 'tab', 'expect not text "waiting on a payment-plan decision"')]);
    const records: [number, WalkOutcome][] = [];
    const adapter = adapterFor(() => walk, (w) => (walk = w), vi.fn(async () => ({ pass: { judged_by_porter: 'Another client is waiting.', cue: 'Maria Garcia' } })), records);

    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={50} />);
    });
    await waitFor(() => expect(walk.status).not.toBe('running'), { timeout: 40000 });

    expect(records[0]![1].status).toBe('passed');
    expect(records[0]![1].evidence?.judged_by_porter).toBe('Another client is waiting.');
  }, 50000);
});

describe('a guided run shows the tester card and takes their verdict (owner 2026-12-02)', () => {
  it('lists what to do, the files and the expectations, and finishes with the tester\'s words', async () => {
    document.body.innerHTML = '<main><p>Payment step</p></main>';
    let walk: Walk = {
      id: 'w-guided', unit_key: 'behaviour:finance.instalments#request-mkt', engine: 'tab', status: 'guided', cursor: 1,
      steps: [step(1, 'goto', { path: '/client/dashboard' }, 'tab', 'goto /client/dashboard')],
      acting_as: null, error: null, saved: { case: 'c-42' }, finding_id: null, results: [], started_at: null, ended_at: null,
      guided: { title: 'A client asks', where: [], do: ['Press "Request a plan"'], expect: ['Under review', 'Admins are emailed', 'The Answer button goes to /admin/cases/{case}/instalment-request'], files: [{ document: 'test:passport', label: 'Test passport' }] },
    };
    const finishGuided = vi.fn(async (_id: string, verdict: string, comment: string, ticked: number[]) => {
      walk = { ...walk, status: verdict === 'failed' ? 'failed' : 'passed' };
      return { walk, finding_id: verdict === 'failed' ? 'f-1' : null, comment, ticked };
    });
    const adapter: WalkAdapter = {
      live: vi.fn(async () => ({ walk: walk.status === 'guided' ? walk : null, writing: null })),
      record: vi.fn(), stop: vi.fn(), specimen: vi.fn(), navigate: vi.fn(), whoAmI: () => null, actAs: vi.fn(), titleOf: () => 'A client asks',
      leave: vi.fn(async () => undefined), finishGuided,
    };

    await act(async () => {
      render(<WalkRuntime adapter={adapter} pollMs={50} />);
    });
    await waitFor(() => expect(screen.getByText('Your test: A client asks')).toBeTruthy());
    expect(screen.getByText('Test passport')).toBeTruthy();
    expect(screen.getByText('Press "Request a plan"')).toBeTruthy();
    expect(screen.getByText('The Answer button goes to /admin/cases/c-42/instalment-request')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Admins are emailed'));
    fireEvent.click(screen.getByRole('button', { name: 'Failed' }));
    expect((screen.getByRole('button', { name: 'Finish' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('What happened (needed)'), { target: { value: 'No banner.' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Finish' }));
    });

    await waitFor(() => expect(finishGuided).toHaveBeenCalledWith('w-guided', 'failed', 'No banner.', [1], null));
    await waitFor(() => expect(screen.getByText(/Recorded as failed/)).toBeTruthy());
    expect(adapter.leave).toHaveBeenCalled();
  }, 30000);
});
