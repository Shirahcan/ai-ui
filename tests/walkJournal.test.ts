import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Plan walk-sync-journal 01 (owner 2026-12-06): the journal survives a load and keeps every text; what the old page
 * left open is closed by the load (cut off), never dropped and never left open for settle to wait on.
 */
type Journal = typeof import('../src/qa/walk/journal');

/** A fresh copy of the module, as a full page load gives: memory is gone, sessionStorage is not. */
async function fresh(): Promise<Journal> {
  vi.resetModules();
  return import('../src/qa/walk/journal');
}

beforeEach(() => {
  sessionStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('the walk last action', () => {
  // Portify 2026-12-19: a same-page goto reloads the tab, and the runtime's in-memory "last action" started again at 0,
  // so `expect request` read the walk's whole journal and matched a request from before the walk's clock moved.
  it('survives a load, is the walk own, and goes when the walk ends', async () => {
    const before = await fresh();
    before.markAction('walk-1', 1_000);
    const after = await fresh();
    expect(after.lastActionAt('walk-1')).toBe(1_000);
    expect(after.lastActionAt('walk-2')).toBe(0);
    after.closeJournal('walk-1');
    expect(after.lastActionAt('walk-1')).toBe(0);
  });
});

describe('the journal this tab has open', () => {
  // Portify 2026-12-19: a full load took the walk up only after the runtime's read, so the page's mount requests (the
  // intake GET after a same-page goto) were never recorded. The open journal is kept so the next load records at once.
  it('is kept across a load, goes when the walk ends, and is not taken up once stale', async () => {
    const before = await fresh();
    before.openJournal('walk-1');
    const after = await fresh();
    expect(after.keptJournalWalk()).toBe('walk-1');
    expect(after.keptJournalWalk(Date.now() + after.KEPT_JOURNAL_MS + 1)).toBeNull();
    after.closeJournal('walk-1');
    expect(after.keptJournalWalk()).toBeNull();
  });
});

describe('the walk journal', () => {
  it('records nothing while no walk is live', async () => {
    const j = await fresh();
    expect(j.begin('flash', { text: 'Saved' })).toBe('');
    expect(j.journal()).toEqual([]);
  });

  it('keeps a toast\'s every text, its tone and how long it showed', async () => {
    const j = await fresh();
    j.openJournal('w-1');
    const id = j.begin('flash', { text: 'Saving...', tone: 'loading', at: 1000 });
    j.update(id, { text: 'Saving...' }); // the same text twice is kept once
    j.update(id, { text: 'Saved', tone: 'success' });
    j.end(id, 1800);
    j.end(id, 9999); // ending twice keeps the first time

    const entry = j.journal()[0]!;
    expect(entry.text).toEqual(['Saving...', 'Saved']);
    expect(entry.tone).toBe('success');
    expect(j.duration(entry)).toBe(800);
  });

  it('survives a full page load for the same walk, and is never another walk\'s', async () => {
    let j = await fresh();
    j.openJournal('w-1');
    j.setJournalStep(3);
    const id = j.begin('request', { data: { method: 'POST', path: '/api/x' } });
    j.flushJournal();

    j = await fresh(); // the page reloaded
    j.openJournal('w-1');
    // Still in the record for its step, but the old page took it with it: closed, cut off, never answered (a request
    // left open would hold settle forever, 2026-12-06).
    expect(j.forStep(3, 'request').map((e) => e.id)).toEqual([id]);
    expect(j.open('request')).toEqual([]);
    expect(j.journal()[0]?.data).toEqual({ method: 'POST', path: '/api/x', cut_by_load: true, status: 0 });

    j = await fresh();
    j.openJournal('w-2');
    expect(j.journal()).toEqual([]);
  });

  it('attributes each entry to the step that was running when it began', async () => {
    const j = await fresh();
    // Its own walk id: another test's pending save under a shared id can land in this journal.
    j.openJournal('w-attribute');
    j.begin('load');
    j.setJournalStep(0);
    j.begin('request');
    j.setJournalStep(1);
    j.begin('flash', { text: 'Sent' });
    expect(j.journal().map((e) => e.step)).toEqual([null, 0, 1]);
    expect(j.forStep(1).map((e) => e.kind)).toEqual(['flash']);
  });

  it('drops the oldest ended entries over the window, never an open one', async () => {
    const j = await fresh();
    j.openJournal('w-1');
    const first = j.begin('request', { at: 1 }); // still in flight: must stay
    for (let i = 0; i < j.JOURNAL_MAX_PER_KIND + 5; i++) j.begin('request', { at: 10 + i, ended: 11 + i });
    const kept = j.journal().filter((e) => e.kind === 'request');
    expect(kept).toHaveLength(j.JOURNAL_MAX_PER_KIND);
    expect(kept.some((e) => e.id === first)).toBe(true);
    expect(kept.some((e) => e.at === 10)).toBe(false); // the oldest ended one went first
  });

  it('caps the whole record across kinds', async () => {
    const j = await fresh();
    j.openJournal('w-1');
    const kinds = ['flash', 'request', 'query', 'push', 'console'] as const;
    for (const kind of kinds) for (let i = 0; i < j.JOURNAL_MAX_PER_KIND; i++) j.begin(kind, { at: i, ended: i + 1 });
    expect(j.journal().length).toBeLessThanOrEqual(j.JOURNAL_MAX);
  });

  it('reads what began since a moment, by kind', async () => {
    const j = await fresh();
    j.openJournal('w-1');
    j.begin('flash', { text: 'Old', at: 100, ended: 200 });
    j.begin('flash', { text: 'New', at: 500 });
    j.begin('request', { at: 600 });
    expect(j.since(400, 'flash').map((e) => e.text)).toEqual([['New']]);
    expect(j.since(400)).toHaveLength(2);
  });

  it('forgets the walk when it is closed', async () => {
    const j = await fresh();
    j.openJournal('w-1');
    j.begin('flash', { text: 'x' });
    j.flushJournal();
    j.closeJournal('w-1');
    expect(j.journalOpen()).toBe(false);
    expect(sessionStorage.getItem('qa-walk:journal:w-1')).toBeNull();
  });
});
