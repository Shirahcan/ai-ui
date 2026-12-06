import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Plan walk-sync-journal 02 (owner 2026-12-06): loads and reloads are recorded, and ready means the APP says so. */
type Modules = { journal: typeof import('../src/qa/walk/journal'); page: typeof import('../src/qa/walk/pageLoad') };

async function fresh(): Promise<Modules> {
  vi.resetModules();
  return { journal: await import('../src/qa/walk/journal'), page: await import('../src/qa/walk/pageLoad') };
}

function navigation(type: string, name: string, redirectCount = 0) {
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
    { type, name, redirectCount, startTime: 0, loadEventEnd: 420, domContentLoadedEventEnd: 300 } as unknown as PerformanceEntry,
  ]);
}

beforeEach(() => {
  sessionStorage.clear();
  delete window.__qaPageReady;
  delete window.__qaPageReadySupported;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('page loads', () => {
  it('records a reload once per page, with where it landed and how long it took', async () => {
    navigation('reload', `${location.origin}/admin/cases`);
    const { journal, page } = await fresh();
    journal.openJournal('w-1');
    page.recordLoad();
    page.recordLoad(); // the same page never twice
    const loads = journal.journal().filter((e) => e.kind === 'load');
    expect(loads).toHaveLength(1);
    expect(loads[0]?.data).toEqual({ type: 'reload', path: '/admin/cases', redirects: 0 });
    expect(journal.duration(loads[0]!)).toBe(420);
  });

  it('records a redirect as where the page landed', async () => {
    navigation('navigate', `${location.origin}/login`, 1);
    const { journal, page } = await fresh();
    journal.openJournal('w-redirect');
    page.recordLoad();
    expect(journal.journal()[0]?.data).toMatchObject({ path: '/login', redirects: 1 });
  });

  it('records nothing before a walk is live, then the next page records its own load', async () => {
    navigation('navigate', `${location.origin}/a`);
    let m = await fresh();
    m.page.recordLoad();
    expect(m.journal.journal()).toEqual([]);
    m = await fresh();
    m.journal.openJournal('w-next-page');
    m.page.recordLoad();
    expect(m.journal.journal()).toHaveLength(1);
  });
});

describe('page-ready', () => {
  it('does not wait for an app that never says', async () => {
    const { page } = await fresh();
    expect((await page.pageReady(50)).how).toBe('none');
  });

  it('waits for the app to say THIS address is ready, by flag and event', async () => {
    const { page } = await fresh();
    window.__qaPageReadySupported = true;
    window.__qaPageReady = '/somewhere-else'; // the previous page's signal never counts
    const waiting = page.pageReady(2000);
    setTimeout(() => {
      window.__qaPageReady = location.pathname;
      window.dispatchEvent(new Event(page.READY_EVENT));
    }, 150);
    const ready = await waiting;
    expect(ready.how).toBe('app');
    expect(ready.waited_ms).toBeGreaterThanOrEqual(100);
  });

  it('answers at once when the app said so before the walk looked', async () => {
    const { page } = await fresh();
    window.__qaPageReadySupported = true;
    window.__qaPageReady = location.pathname;
    expect((await page.pageReady(50)).how).toBe('app');
  });

  it('reports a page that never finishes as a timeout, never as ready', async () => {
    const { page } = await fresh();
    window.__qaPageReadySupported = true;
    expect((await page.pageReady(250)).how).toBe('timeout');
  });
});
