import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MutationEventLike, QueryClientLike, QueryEventLike } from '../src/qa/walk/taps';

/** Plan walk-sync-journal 05a (owner 2026-12-06): what only the app knows (still fetching, page started up) reaches the walk. */
type Modules = { journal: typeof import('../src/qa/walk/journal'); taps: typeof import('../src/qa/walk/taps'); page: typeof import('../src/qa/walk/pageLoad') };

async function fresh(walk: string): Promise<Modules> {
  vi.resetModules();
  const m = {
    journal: await import('../src/qa/walk/journal'),
    taps: await import('../src/qa/walk/taps'),
    page: await import('../src/qa/walk/pageLoad'),
  };
  m.journal.openJournal(walk);
  return m;
}

/** A stand-in for a React Query client: counts and the two caches' listeners. */
function fakeClient() {
  let queries: ((e: QueryEventLike) => void) | null = null;
  let mutations: ((e: MutationEventLike) => void) | null = null;
  const state = { fetching: 0, mutating: 0 };
  const client: QueryClientLike = {
    isFetching: () => state.fetching,
    isMutating: () => state.mutating,
    getQueryCache: () => ({ subscribe: (l) => ((queries = l), () => (queries = null)) }),
    getMutationCache: () => ({ subscribe: (l) => ((mutations = l), () => (mutations = null)) }),
  };
  return {
    client,
    state,
    query: (e: QueryEventLike) => queries?.(e),
    mutation: (e: MutationEventLike) => mutations?.(e),
  };
}

const frame = () => new Promise((r) => setTimeout(r, 40));

afterEach(() => {
  delete window.__qaAppIdle;
  delete window.__qaPageReady;
  delete window.__qaPageReadySupported;
});

describe('app taps', () => {
  it('reports idle only when nothing is fetching or saving', async () => {
    const { taps } = await fresh('w-idle');
    const fake = fakeClient();
    const off = taps.tapApp({ queryClient: fake.client, sessionReady: () => true });
    expect(window.__qaAppIdle?.()).toBe(true);
    fake.state.mutating = 1;
    expect(window.__qaAppIdle?.()).toBe(false);
    off();
    expect(window.__qaAppIdle).toBeUndefined();
  });

  it('says the page is ready once the session is known and its first data has loaded', async () => {
    const { taps, page } = await fresh('w-ready');
    const fake = fakeClient();
    let session = false;
    taps.tapApp({ queryClient: fake.client, sessionReady: () => session });
    taps.tapRoute(location.pathname);
    fake.state.fetching = 1;
    fake.query({ type: 'updated', action: { type: 'fetch' }, query: { queryHash: '["cases"]' } });
    const waiting = page.pageReady(2000);
    await frame();
    expect(window.__qaPageReady ?? null).toBeNull(); // session unknown, data loading
    session = true;
    taps.tapSession();
    await frame();
    expect(window.__qaPageReady ?? null).toBeNull(); // data still loading
    fake.state.fetching = 0;
    fake.query({ type: 'updated', action: { type: 'success' }, query: { queryHash: '["cases"]' } });
    expect((await waiting).how).toBe('app');
    expect(window.__qaPageReady).toBe(location.pathname);
  });

  it('journals each fetch and save from start to end, and each in-app navigation', async () => {
    const { taps, journal } = await fresh('w-journal');
    const fake = fakeClient();
    taps.tapApp({ queryClient: fake.client, sessionReady: () => true });
    taps.tapRoute('/admin/cases');
    fake.query({ type: 'updated', action: { type: 'fetch' }, query: { queryHash: '["cases"]' } });
    fake.query({ type: 'updated', action: { type: 'success' }, query: { queryHash: '["cases"]' } });
    fake.mutation({ type: 'updated', action: { type: 'pending' }, mutation: { mutationId: 7, options: { mutationKey: ['approve'] } } });
    fake.mutation({ type: 'updated', action: { type: 'error' }, mutation: { mutationId: 7 } });
    taps.tapRoute('/admin/cases/c-1');

    const queries = journal.journal().filter((e) => e.kind === 'query');
    expect(queries.map((q) => [q.data?.kind, q.data?.outcome, q.ended !== undefined])).toEqual([
      ['fetch', 'success', true],
      ['mutation', 'error', true],
    ]);
    expect(journal.journal().filter((e) => e.kind === 'navigation').map((n) => n.data)).toEqual([{ from: '/admin/cases', to: '/admin/cases/c-1' }]);
  });
});
