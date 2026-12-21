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

  it('never waits on Porter\'s console streaming its transcript', async () => {
    const { settle } = await fresh('w-console');
    document.body.insertAdjacentHTML('beforeend', '<div data-porter-chrome><aside data-ai-terminal><div role="log" aria-label="Transcript" id="log"></div><span aria-busy="true" class="animate-pulse">...</span></aside></div>');
    const log = document.getElementById('log')!;
    const streaming = setInterval(() => log.appendChild(document.createElement('p')), 20);
    const done = await settle.settle(4, { quietMs: 100, bound: 2000 });
    clearInterval(streaming);
    expect(done.settled).toBe(true);
    expect(done.waited_ms).toBeLessThan(1000);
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

/** Lazily mounted work (owner 2026-12-06): code arriving, new app work, and what the page shows while it loads. */
describe('settle and lazily mounted work', () => {
  const shown = (el: Element) => {
    (el as HTMLElement).getClientRects = () => [{ width: 10, height: 10 }] as unknown as DOMRectList; // jsdom draws nothing
    return el;
  };

  it('waits for a lazily imported script to arrive', async () => {
    const { settle } = await fresh('w-code');
    settle.watchCode();
    const script = document.createElement('script');
    script.src = '/_next/static/chunks/panel.js';
    document.head.appendChild(script);
    await Promise.resolve(); // the observer hears of it
    setTimeout(() => script.dispatchEvent(new Event('load')), 300);
    const done = await settle.settle(4, { quietMs: 50 });
    expect(done.settled).toBe(true);
    expect(done.waited_ms).toBeGreaterThanOrEqual(280);
  });

  it('names code that never arrives', async () => {
    const { settle } = await fresh('w-code-stuck');
    settle.watchCode();
    const script = document.createElement('script');
    script.src = '/_next/static/chunks/never.js';
    document.head.appendChild(script);
    await Promise.resolve();
    const done = await settle.settle(4, { quietMs: 50, bound: 150, boundWhileSending: 200 });
    expect(done.settled).toBe(false);
    expect(done.waiting_on).toContain('code still arriving: /_next/static/chunks/never.js');
    script.remove();
  });

  it('waits while the page shows a skeleton or a busy region, and not for a hidden one', async () => {
    const { settle } = await fresh('w-loading');
    settle.setLoadingSelector('[data-slot="skeleton"]');
    const skel = shown(document.createElement('div'));
    skel.setAttribute('data-slot', 'skeleton');
    document.querySelector('main')!.appendChild(skel);
    const hidden = document.createElement('div');
    hidden.setAttribute('aria-busy', 'true'); // no box: not shown
    document.querySelector('main')!.appendChild(hidden);
    setTimeout(() => skel.remove(), 300);
    const done = await settle.settle(4, { quietMs: 50 });
    expect(done.settled).toBe(true);
    expect(done.waited_ms).toBeGreaterThanOrEqual(280);

    const busy = shown(document.createElement('section'));
    busy.setAttribute('aria-busy', 'true');
    busy.setAttribute('aria-label', 'Case documents');
    document.querySelector('main')!.appendChild(busy);
    const stuck = await settle.settle(4, { quietMs: 50, bound: 150 });
    expect(stuck.waiting_on).toContain('the page still shows it is loading (Case documents)');
  });

  it('restarts the quiet beat when the app begins new work', async () => {
    const { settle } = await fresh('w-activity');
    setTimeout(() => settle.noteActivity(), 150); // a dependent query starting after the first one answered
    const done = await settle.settle(4, { quietMs: 200 });
    expect(done.settled).toBe(true);
    expect(done.waited_ms).toBeGreaterThanOrEqual(340);
  });

  it('names what kept the page from going quiet: the element that changed, or the work the app kept starting', async () => {
    const { settle } = await fresh('w-named');
    const msg = document.getElementById('msg')!;
    msg.className = 'toast-region';
    const redraw = setInterval(() => (msg.textContent = `Saved ${Date.now()}`), 20);
    const changing = await settle.settle(4, { quietMs: 100, bound: 300 });
    clearInterval(redraw);
    expect(changing.waiting_on?.[0]).toMatch(/^the page keeps changing \(latest: p#msg\.toast-region "Saved \d+"\)$/);

    const polling = setInterval(() => settle.noteActivity('query ["admin","government-fees"]'), 20);
    const working = await settle.settle(4, { quietMs: 100, bound: 300 });
    clearInterval(polling);
    expect(working.waiting_on).toContain('the app keeps starting work (latest: query ["admin","government-fees"])');
  });

  it('never spends its bound on time the tab was frozen, and names a freeze when it still fails', async () => {
    const { settle } = await fresh('w-frozen');
    const msg = document.getElementById('msg')!;
    // A long task (a heavy capture) holds the tab past the whole bound; the page redraws the moment it lets go.
    setTimeout(() => {
      const until = Date.now() + 1500;
      while (Date.now() < until) { /* frozen */ }
      msg.textContent = 'Redrawn after the freeze';
    }, 20);
    const done = await settle.settle(4, { quietMs: 100, bound: 600 });
    expect(done.settled).toBe(true);

    const { settle: again } = await fresh('w-frozen-fails');
    // The page stays busy by a region it marks busy, not by a timer: on a loaded machine (the full suite) a 20 ms
    // redraw timer was starved, the page went quiet and the step settled, failing this test for the wrong reason.
    const busy = shown(document.createElement('div'));
    busy.setAttribute('aria-busy', 'true');
    busy.textContent = 'Loading';
    document.querySelector('main')!.appendChild(busy);
    setTimeout(() => {
      const until = Date.now() + 1200;
      while (Date.now() < until) { /* frozen */ }
    }, 20);
    const stuck = await again.settle(4, { quietMs: 100, bound: 400 });
    busy.remove();
    expect(stuck.settled).toBe(false);
    // At least the 1.2 s held; a loaded test machine can stretch it, so the figure is read, not pinned.
    expect(stuck.waiting_on?.some((w) => /^the tab was frozen for [1-9]\d* s \(a long task on the page\)$/.test(w))).toBe(true);
  });

  it('gives the page its own quiet beat after a request slower than the bound answers (2026-12-18)', async () => {
    const { journal, settle } = await fresh('w-slow-answer');
    const msg = document.getElementById('msg')!;
    const req = journal.begin('request', { data: { method: 'POST', path: '/api/channels/linkedin_post' } });
    // The model call answers after the plain bound has passed, and the page then draws the answer for a moment.
    setTimeout(() => {
      journal.end(req, Date.now(), { data: { status: 200 } });
      let n = 0;
      const drawing = setInterval(() => { msg.textContent = `LinkedIn post ${n++}`; if (n > 5) clearInterval(drawing); }, 30);
    }, 700);
    const done = await settle.settle(4, { quietMs: 100, bound: 500, boundWhileSending: 3000 });
    expect(done.settled).toBe(true);
  });

  it('in a hidden tab, counts the late checks as time, so a step never waits forever (2026-12-17)', async () => {
    const { journal, settle } = await fresh('w-hidden');
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    try {
      journal.begin('request', { data: { method: 'POST', path: '/api/draft' } }); // never answers
      // Chrome throttles a background tab: each check comes more than a second late. Held here by a busy loop.
      const throttle = setInterval(() => {
        const until = Date.now() + 1100;
        while (Date.now() < until) { /* throttled */ }
      }, 10);
      const stuck = await settle.settle(4, { quietMs: 50, bound: 300, boundWhileSending: 1500 });
      clearInterval(throttle);
      expect(stuck.settled).toBe(false);
      expect(stuck.waiting_on?.some((w) => /frozen/.test(w))).toBe(false);
    } finally {
      Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    }
  });
});

describe('wait_for delay (qa-kit 0.44.0)', () => {
  it('lets the time pass and says why', async () => {
    vi.useFakeTimers();
    const { waitDelay } = await import('../src/qa/walk/actions');
    const out = waitDelay(90_000, 'the code expires after 60 seconds');
    await vi.advanceTimersByTimeAsync(90_000);
    expect(await out).toMatchObject({ status: 'passed', evidence: { waited_ms: 90_000, because: 'the code expires after 60 seconds' } });
    vi.useRealTimers();
  });
});

describe('wait_for within= (qa-kit 0.75.0)', () => {
  it('waits past the ordinary bound for what a queued job brings, and ends the moment it shows', async () => {
    vi.useFakeTimers();
    const { waitFor } = await import('../src/qa/walk/actions');
    const out = waitFor(['button', 'Write it again'], 120_000);
    await vi.advanceTimersByTimeAsync(45_000);
    document.querySelector('main')!.insertAdjacentHTML('beforeend', '<button>Write it again</button>');
    await vi.advanceTimersByTimeAsync(400);
    expect(await out).toMatchObject({ status: 'passed', evidence: { appeared: 'button "Write it again"', within_ms: 120_000 } });
    vi.useRealTimers();
  });

  it('still fails when nothing shows within its bound', async () => {
    vi.useFakeTimers();
    const { waitFor } = await import('../src/qa/walk/actions');
    const out = waitFor(['button', 'Never here'], 5_000);
    await vi.advanceTimersByTimeAsync(5_400);
    expect((await out).status).toBe('failed');
    vi.useRealTimers();
  });
});
