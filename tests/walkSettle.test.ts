import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Plan walk-sync-journal 03 (owner 2026-12-06): an action is done when the page has taken it, never after a timer. */
type Modules = { journal: typeof import('../src/qa/walk/journal'); settle: typeof import('../src/qa/walk/settle') };

async function fresh(walk: string): Promise<Modules> {
  vi.resetModules();
  const m = { journal: await import('../src/qa/walk/journal'), settle: await import('../src/qa/walk/settle') };
  m.journal.openJournal(walk);
  m.journal.setJournalStep(4);
  return m;
}

beforeEach(() => {
  document.body.innerHTML = '<main><p id="msg">Waiting</p></main><div data-walk-overlay><p id="card">Step 4</p></div>';
  delete window.__qaAppIdle;
});

afterEach(() => {
  delete window.__qaAppIdle;
});

describe('settle', () => {
  it('settles only after the request the step sent has answered', async () => {
    const { journal, settle } = await fresh('w-request');
    const req = journal.begin('request', { data: { method: 'POST', path: '/api/approve' } });
    setTimeout(() => journal.end(req, Date.now(), { data: { status: 200 } }), 400);
    const done = await settle.settle(4, { quietMs: 50 });
    expect(done.settled).toBe(true);
    expect(done.waited_ms).toBeGreaterThanOrEqual(380);
  });

  it('never waits on a request another step sent', async () => {
    const { journal, settle } = await fresh('w-other');
    journal.setJournalStep(2);
    journal.begin('request', { data: { method: 'GET', path: '/api/stream' } }); // never answers
    journal.setJournalStep(4);
    expect((await settle.settle(4, { quietMs: 50, bound: 500 })).settled).toBe(true);
  });

  it('waits for the app to say it is idle', async () => {
    const { settle } = await fresh('w-idle');
    let busy = true;
    window.__qaAppIdle = () => !busy;
    setTimeout(() => (busy = false), 300);
    const done = await settle.settle(4, { quietMs: 50 });
    expect(done.settled).toBe(true);
    expect(done.waited_ms).toBeGreaterThanOrEqual(280);
  });

  it('waits until the page stops changing, ignoring the walk\'s own card', async () => {
    const { settle } = await fresh('w-quiet');
    const card = document.getElementById('card')!;
    const ticking = setInterval(() => (card.textContent = String(Date.now())), 20); // the card never holds settle
    // The page redraws every 100 ms for 400 ms: each change starts the quiet beat again.
    const msg = document.getElementById('msg')!;
    let n = 0;
    const redraw = setInterval(() => (n < 4 ? (msg.textContent = `Rendering ${++n}`) : clearInterval(redraw)), 100);
    const done = await settle.settle(4, { quietMs: 150 });
    clearInterval(ticking);
    expect(done.settled).toBe(true);
    expect(msg.textContent).toBe('Rendering 4');
    expect(done.waited_ms).toBeGreaterThanOrEqual(530);
  });

  it('on a page that just loaded, waits on every open request, and remembers the page has settled', async () => {
    const { journal, settle } = await fresh('w-fresh');
    expect(settle.pageSettled()).toBe(false);
    journal.setJournalStep(2);
    const load = journal.begin('request', { data: { method: 'GET', path: '/api/cases' } }); // the page's own data
    setTimeout(() => journal.end(load, Date.now(), { data: { status: 200 } }), 300);
    const done = await settle.settle(null, { quietMs: 50 });
    expect(done.settled).toBe(true);
    expect(done.waited_ms).toBeGreaterThanOrEqual(280);
    expect(settle.pageSettled()).toBe(true);
  });

  it('fails naming what it still waits on, never as a pass', async () => {
    const { journal, settle } = await fresh('w-stuck');
    journal.begin('request', { data: { method: 'POST', path: '/api/slow' } });
    window.__qaAppIdle = () => false;
    const done = await settle.settle(4, { quietMs: 50, bound: 200, boundWhileSending: 300 });
    expect(done.settled).toBe(false);
    expect(done.waiting_on).toEqual(['POST /api/slow', 'the app is still loading or saving']);
    expect(settle.notSettled(done)).toContain('still waiting on POST /api/slow');
  });
});
