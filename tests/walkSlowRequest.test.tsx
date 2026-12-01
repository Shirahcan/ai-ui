import { describe, expect, it } from 'vitest';
import { expectTab } from '../src/qa/walk/expect';
import { installCapture } from '../src/qa/walk/capture';

describe('a slow request is waited for, never called missing (2026-12-01)', () => {
  it('keeps waiting while a matching request is still on its way', async () => {
    // The page's own fetch, answering after the 10s wait (an instalment request that notifies every admin).
    window.fetch = (() => new Promise<Response>((resolve) => setTimeout(() => resolve(new Response('{}', { status: 200 })), 11_500))) as typeof fetch;
    installCapture('w-slow');
    const since = Date.now();
    void window.fetch('/api/proxy/v1/client/cases/c1/journey/instalment-unlock-request', { method: 'POST' });

    const out = await expectTab({ what: 'request', method: 'POST', path: '/instalment-unlock-request', status: 200 }, { walkId: 'w-slow', since });

    expect(out.status).toBe('passed');
    expect(out.evidence).toMatchObject({ request: 'POST /api/proxy/v1/client/cases/c1/journey/instalment-unlock-request -> 200' });
  }, 30_000);
});
