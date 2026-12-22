import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AssistRuntime } from '../src/qa/walk/AssistRuntime';
import { find } from '../src/qa/walk/targets';
import type { AssistAdapter, AssistOutcome, AssistRun, AssistStep } from '../src/qa/walk/assist';

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

const step = (idx: number, verb: string, args: Record<string, unknown>, extra: Partial<AssistStep> = {}): AssistStep => ({
  idx, line: idx + 1, verb, args, engine: 'tab', raw: `${verb} ${idx}`, write: false, never: null, says: null, yes: false, outcome: null, ...extra,
});

/** Porter Assist in the person's own tab (Portify plan porter-assist 05a). */
describe('AssistRuntime', () => {
  function harness(steps: AssistStep[]) {
    document.body.innerHTML = '<main><button id="save">Save</button><button id="pay">Go to payment</button><p id="msg"></p></main>';
    document.getElementById('save')!.addEventListener('click', () => (document.getElementById('msg')!.textContent = 'Saved'));
    const payClicks = vi.fn();
    document.getElementById('pay')!.addEventListener('click', payClicks);
    let run: AssistRun = { id: 'r1', title: 'Save then pay', status: 'running', cursor: 0, steps, inputs_needed: [] };
    const records: Array<[number, AssistOutcome]> = [];
    const marks: Array<[string | null, number | null]> = [];
    const ended = () => ({ did: [], not_done: [], where: null, text: 'What I did:\n- Pressed **Save**' });
    const adapter: AssistAdapter = {
      live: vi.fn(async () => (['running', 'waiting_for_yes', 'paused'].includes(run.status) ? run : null)),
      yes: vi.fn(async (_id, idx) => {
        run = { ...run, status: 'running', steps: run.steps.map((s) => (s.idx === idx ? { ...s, yes: true } : s)) };
        return run;
      }),
      record: vi.fn(async (_id, idx, outcome: AssistOutcome) => {
        records.push([idx, outcome]);
        if (outcome === 'waiting_for_yes') {
          run = { ...run, status: 'waiting_for_yes' };
          return { run, summary: null };
        }
        const last = idx + 1 >= run.steps.length || outcome !== 'done';
        run = { ...run, cursor: idx + 1, status: last ? 'done' : 'running' };
        return { run, summary: last ? ended() : null };
      }),
      stop: vi.fn(async () => ({ run: (run = { ...run, status: 'stopped' }), summary: ended() })),
      navigate: vi.fn(),
      marking: vi.fn((id, idx) => void marks.push([id, idx])),
    };
    return { adapter, records, marks, payClicks };
  }

  it('types into the page, never into the assistant card that asked for the same detail, and knows a field by its hint', async () => {
    const { adapter, records } = harness([step(0, 'type', { target: ['textbox', 'Street address'], value: '18 Maple Avenue' })]);
    // Portify 2026-12-22: the open chat holds the card's own "New street address"; the page's field is labelled otherwise.
    document.querySelector('main')!.insertAdjacentHTML('beforeend', '<label for="a1">Address Line 1</label><input id="a1" placeholder="Street address">');
    document.body.insertAdjacentHTML('afterbegin', '<aside data-host-panel=""><label for="c1">New street address</label><input id="c1"></aside>');
    await act(async () => {
      render(<AssistRuntime adapter={adapter} pollMs={30} settleMs={5} keepOut="[data-host-panel]" />);
    });
    await waitFor(() => expect(records).toContainEqual([0, 'done']));
    expect((document.getElementById('a1') as HTMLInputElement).value).toBe('18 Maple Avenue');
    expect((document.getElementById('c1') as HTMLInputElement).value).toBe('');
    // Once it is over, a walk may look in the panel again.
    expect(find('textbox', 'New street address')).toBe(document.getElementById('c1'));
  });

  it('waits for Do it before a write, marks its requests, and leaves a never step to the person', async () => {
    const { adapter, records, marks, payClicks } = harness([
      step(0, 'click', { target: ['button', 'Save'] }, { write: true, says: 'I am about to press **Save**.' }),
      step(1, 'click', { target: ['button', 'Go to payment'] }, { write: true, never: 'This takes a payment', says: 'This takes a payment, so I leave **Go to payment** to you.' }),
    ]);
    await act(async () => {
      render(<AssistRuntime adapter={adapter} pollMs={30} settleMs={5} />);
    });

    await waitFor(() => expect(screen.getByText('Do it')).toBeTruthy());
    expect(document.getElementById('msg')!.textContent).toBe('');
    // A key never confirms a write.
    fireEvent.keyDown(window, { key: ' ' });
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(adapter.yes).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText('Do it'));
    await waitFor(() => expect(document.getElementById('msg')!.textContent).toBe('Saved'));
    expect(marks[0]).toEqual(['r1', 0]);
    // Marking ends a moment after the step (settleMs), so a click's late request is still marked.
    await waitFor(() => expect(marks[1]).toEqual([null, null]));

    await waitFor(() => expect(records).toContainEqual([1, 'stopped_for_user']));
    expect(payClicks).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByText(/Pressed/)).toBeTruthy());
    expect(records).toEqual([[0, 'waiting_for_yes'], [0, 'done'], [1, 'stopped_for_user']]);
  });

  it('stops when a write button is not on the page, without acting', async () => {
    const { adapter, records } = harness([
      step(0, 'click', { target: ['button', 'Launch the rocket'] }, { write: true, yes: true, says: 'I am about to press **Launch the rocket**.' }),
    ]);
    await act(async () => {
      render(<AssistRuntime adapter={adapter} pollMs={30} settleMs={5} />);
    });

    await waitFor(() => expect(records.length).toBe(1), { timeout: 25000 });
    expect(records[0]?.[1]).toBe('missing');
  }, 30000);

  it('Stop ends the run and shows the summary', async () => {
    const { adapter } = harness([step(0, 'click', { target: ['button', 'Save'] }, { write: true, says: 'I am about to press **Save**.' })]);
    await act(async () => {
      render(<AssistRuntime adapter={adapter} pollMs={30} settleMs={5} />);
    });
    await waitFor(() => expect(screen.getByText('Stop')).toBeTruthy());
    fireEvent.click(screen.getByText('Stop'));
    await waitFor(() => expect(adapter.stop).toHaveBeenCalledWith('r1'));
    await waitFor(() => expect(screen.getByText('Close')).toBeTruthy());
  });
});
