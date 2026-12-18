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

  it('an older install unmounting later never wipes the newer one (2026-12-14: Portify /wa/<token> stalled)', async () => {
    const { taps } = await fresh('w-two');
    const shell = fakeClient();
    const page = fakeClient();
    const offShell = taps.tapApp({ queryClient: shell.client, sessionReady: () => true });
    const offPage = taps.tapApp({ queryClient: page.client, sessionReady: () => true });
    offShell(); // the shell's copy goes after the page's own copy installed
    expect(typeof window.__qaAppIdle).toBe('function');
    page.state.fetching = 1;
    expect(window.__qaAppIdle?.()).toBe(false); // still reads the page's own client
    offPage();
    expect(window.__qaAppIdle).toBeUndefined();
  });

  it('is busy while a router move is in progress, until the new address commits', async () => {
    // 2026-12-07: a walk read "Sending..." on the old page while router.push was still fetching the next one.
    const { taps } = await fresh('w-move');
    const fake = fakeClient();
    const pushed: string[] = [];
    const router = { push: (href: string) => void pushed.push(href), replace: (href: string) => void pushed.push(href) };
    // The shared router, wrapped once as the app starts; a component's copy taken AFTER that carries the wrap.
    const unwrap = taps.tapRouter(router);
    expect(taps.tapRouter(router)).toBe(unwrap); // once per router
    const off = taps.tapApp({ queryClient: fake.client, sessionReady: () => true });
    const copy = { push: router.push, replace: router.replace };
    const start = location.pathname + location.search;

    router.push(start); // already there: nothing to wait for
    expect(window.__qaAppIdle?.()).toBe(true);

    copy.push('/cases/1/sent');
    expect(pushed).toEqual([start, '/cases/1/sent']); // the app's own push still runs
    expect(window.__qaAppIdle?.()).toBe(false);
    window.history.pushState({}, '', '/cases/1/sent');
    expect(window.__qaAppIdle?.()).toBe(true); // committed

    router.replace('/cases/1/sent?tab=2');
    expect(window.__qaAppIdle?.()).toBe(false);
    taps.tapRoute('/elsewhere'); // the app committed somewhere else (a redirect)
    expect(window.__qaAppIdle?.()).toBe(true);

    off();
    unwrap();
    router.push('/after');
    expect(pushed.at(-1)).toBe('/after');
    expect(window.__qaAppIdle).toBeUndefined();
    window.history.pushState({}, '', start);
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

  it('says the page is ready in a tab that is not in front (no frames), and says why when it is not', async () => {
    // 2026-12-07: ~20 walks failed "never finished loading" on dashboards that had drawn in full: the ready check
    // waited on a frame, and a browser draws no frames in a tab that is not in front.
    const { taps, page } = await fresh('w-hidden');
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 0); // frames never come
    const fake = fakeClient();
    taps.tapApp({ queryClient: fake.client, sessionReady: () => true });
    taps.tapRoute('/hidden-tab');
    window.history.pushState({}, '', '/hidden-tab');
    taps.tapRoute('/hidden-tab');
    expect((await page.pageReady(2000)).how).toBe('app');

    window.history.pushState({}, '', '/still-loading');
    fake.state.fetching = 2;
    taps.tapRoute('/still-loading');
    const late = await page.pageReady(300);
    expect(late.how).toBe('timeout');
    expect(late.because).toEqual(['2 data requests are still running']);
    expect(page.becauseText(late)).toBe(' (still: 2 data requests are still running)');
    raf.mockRestore();
    window.history.pushState({}, '', '/');
  });

  it('says the page is ready at an address the app was never told about (history.replaceState, 2026-12-18)', async () => {
    // Portify's direct link turns /marketplace/intake/<ref> into /marketplace/intake?session=<token> with
    // history.replaceState: ready had been said for the old path, no event followed, and a page drawn in full
    // "never finished loading" with no reason given.
    const { taps, page } = await fresh('w-replaced');
    const fake = fakeClient();
    window.history.pushState({}, '', '/marketplace/intake/REF1');
    taps.tapApp({ queryClient: fake.client, sessionReady: () => true });
    taps.tapRoute('/marketplace/intake/REF1');
    expect((await page.pageReady(2000)).how).toBe('app');

    window.history.replaceState({}, '', '/marketplace/intake?session=abc'); // no tapRoute, no query event
    const after = await page.pageReady(2000);
    expect(after.how).toBe('app');
    expect(window.__qaPageReady).toBe('/marketplace/intake');
    window.history.pushState({}, '', '/');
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

describe('flashes, dialogs, validation and pushes at the source (plan walk-sync-journal 05b-05c)', () => {
  it('keeps one flash per library id, with every text and tone, until the library dismisses it', async () => {
    const { taps, journal } = await fresh('w-source');
    taps.tapFlash('t1', { source: 'sonner', text: 'Saving...', tone: 'loading' });
    taps.tapFlash('t1', { source: 'sonner', text: 'Saved', tone: 'success' });
    taps.tapFlash('t1', { source: 'react-hot-toast', text: 'Other library, same id' });
    taps.tapFlashGone('t1', 'sonner');
    const flashes = journal.journal().filter((e) => e.kind === 'flash');
    expect(flashes).toHaveLength(2);
    expect(flashes[0]).toMatchObject({ text: ['Saving...', 'Saved'], tone: 'success', data: { source: 'sonner' } });
    expect(flashes[0]?.ended).toBeDefined();
    expect(flashes[1]?.ended).toBeUndefined();
  });

  it('records dialogs, field messages and pushes', async () => {
    const { taps, journal } = await fresh('w-misc');
    taps.tapDialog('d1', true, { title: 'Decline for good?', kind: 'alert-dialog' });
    taps.tapDialog('d1', false);
    taps.tapValidation('reason', 'Tell us why');
    taps.tapValidation('reason', null);
    taps.tapPush('private-case.c-1', 'MessageSent');
    const kinds = journal.journal().map((e) => [e.kind, e.text?.[0] ?? e.data?.event, e.ended !== undefined]);
    expect(kinds).toEqual([
      ['dialog', 'Decline for good?', true],
      ['validation', 'Tell us why', true],
      ['push', 'MessageSent', true],
    ]);
  });

  it('never reads a tapped library\'s toast off the DOM a second time', async () => {
    const { taps } = await fresh('w-dom');
    taps.tapFlashSource('[data-sonner-toast]');
    const el = document.createElement('li');
    el.setAttribute('data-sonner-toast', '');
    expect(taps.reportedByApp(el)).toBe(true);
    expect(taps.reportedByApp(document.createElement('div'))).toBe(false);
  });
});

describe('wait_for event (qa-kit 0.43.0, plan walk-sync-journal 06)', () => {
  it('passes on a push received since the last action, even one that came before the step, on the named channel', async () => {
    const { taps } = await fresh('w-event');
    const actions = await import('../src/qa/walk/actions');
    const since = Date.now();
    taps.tapPush('private-case.c-2', 'message.sent'); // another case: never counts when a channel is named
    taps.tapPush('private-case.c-1', 'message.sent');
    const out = await actions.waitForEvent('message.sent', 'private-case.c-1', since, 500);
    expect(out).toMatchObject({ status: 'passed', evidence: { event: 'message.sent', channel: 'private-case.c-1' } });
  });

  it('waits for a push still to come, and fails naming what it heard when none arrives', async () => {
    const { taps } = await fresh('w-event-late');
    const actions = await import('../src/qa/walk/actions');
    const since = Date.now();
    setTimeout(() => taps.tapPush('private-case.c-1', 'status.changed'), 150);
    expect((await actions.waitForEvent('status.changed', null, since, 2000)).status).toBe('passed');
    const none = await actions.waitForEvent('message.sent', null, since, 300);
    expect(none.status).toBe('failed');
    expect(none.error).toContain('No message.sent arrived in 0 s. The page heard: status.changed on private-case.c-1.');
  });
});

describe('what leaves the page (plan walk-sync-journal 05c)', () => {
  it('journals a copy, a new tab and a download, and changes none of them', async () => {
    vi.resetModules();
    const opened: unknown[] = [];
    window.open = ((url?: string | URL) => (opened.push(url), null)) as typeof window.open;
    const copied: string[] = [];
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t: string) => void copied.push(t) }, configurable: true });
    const { installCapture } = await import('../src/qa/walk/capture');
    const journal = await import('../src/qa/walk/journal');
    installCapture('w-exits');

    await navigator.clipboard.writeText('EMP-LMIA-2026-9262');
    window.open('/receipts/r-1', '_blank');
    const a = document.createElement('a');
    a.href = 'https://example.com/receipt.pdf';
    a.setAttribute('download', 'receipt.pdf');
    a.addEventListener('click', (e) => e.preventDefault());
    document.body.appendChild(a);
    a.click();

    expect(copied).toEqual(['EMP-LMIA-2026-9262']);
    expect(opened).toEqual(['/receipts/r-1']);
    const kinds = journal.journal().filter((e) => ['clipboard', 'window', 'download'].includes(e.kind));
    expect(kinds.map((e) => [e.kind, e.text?.[0] ?? e.data?.url ?? e.data?.file])).toEqual([
      ['clipboard', 'EMP-LMIA-2026-9262'],
      ['window', '/receipts/r-1'],
      ['download', 'receipt.pdf'],
    ]);
  });
});
