import { describe, expect, it } from 'vitest';
import { expectTab } from '../src/qa/walk/expect';
import { installCapture } from '../src/qa/walk/capture';

/** The page's fetch, faked ONCE (the capture wraps whatever fetch it finds the first time it installs). */
let respond: () => Promise<Response> = () => Promise.resolve(new Response('{}', { status: 200 }));
window.fetch = (() => respond()) as typeof fetch;

describe('a slow request is never called missing (2026-12-01; plan walk-sync-journal 04b)', () => {
  it('is in the journal from the moment it is sent, and is read once it has answered', async () => {
    // Answering late (an instalment request that notifies every admin). Settle waits for it; the check reads what the
    // journal holds.
    respond = () => new Promise<Response>((resolve) => setTimeout(() => resolve(new Response('{}', { status: 200 })), 300));
    installCapture('w-slow');
    const since = Date.now();
    const sent = window.fetch('/api/proxy/v1/client/cases/c1/journey/instalment-unlock-request', { method: 'POST' });
    const args = { what: 'request', method: 'POST', path: '/instalment-unlock-request', status: 200 };

    const early = await expectTab(args, { walkId: 'w-slow', since });
    expect(early.status).toBe('failed');
    expect(early.error).toContain('was sent and never answered');

    await sent;
    const out = await expectTab(args, { walkId: 'w-slow', since });
    expect(out.status).toBe('passed');
    expect(out.evidence).toMatchObject({ request: 'POST /api/proxy/v1/client/cases/c1/journey/instalment-unlock-request -> 200' });
  });

  it('matches the request the last action sent, never an earlier one to the same address', async () => {
    let answer = 422;
    respond = () => Promise.resolve(new Response('{}', { status: answer }));
    installCapture('w-two');
    await window.fetch('/api/approve', { method: 'POST' }); // an earlier click, refused
    await new Promise((r) => setTimeout(r, 5));
    const since = Date.now();
    answer = 200;
    await window.fetch('/api/approve', { method: 'POST' });
    const out = await expectTab({ what: 'request', method: 'POST', path: '/api/approve', status: 200 }, { walkId: 'w-two', since });
    expect(out.status).toBe('passed');
  });

  it('reads the request whose address ENDS with the one named, never a longer one sent after it (2026-12-18)', async () => {
    // The onboard dialog's create answers 201, then it draws the email preview at /onboard-client/preview (200).
    respond = () => Promise.resolve(new Response('{}', { status: 201 }));
    installCapture('w-suffix');
    const since = Date.now();
    await window.fetch('/api/proxy/admin/users/onboard-client', { method: 'POST' });
    respond = () => Promise.resolve(new Response('{}', { status: 200 }));
    await window.fetch('/api/proxy/admin/users/onboard-client/preview?x=1', { method: 'POST' });
    const out = await expectTab({ what: 'request', method: 'POST', path: '/admin/users/onboard-client', status: 201 }, { walkId: 'w-suffix', since });
    expect(out.status).toBe('passed');
    expect(out.evidence).toMatchObject({ request: 'POST /api/proxy/admin/users/onboard-client -> 201' });
  });

  it('still matches a partial address when none ends with it', async () => {
    respond = () => Promise.resolve(new Response('{}', { status: 200 }));
    installCapture('w-partial');
    const since = Date.now();
    await window.fetch('/api/proxy/v1/messaging/messages/m1/reactions/r1', { method: 'POST' });
    const out = await expectTab({ what: 'request', method: 'POST', path: '/reactions/', status: 200 }, { walkId: 'w-partial', since });
    expect(out.status).toBe('passed');
  });
});

describe("the walk player's own calls are not the page's (2026-12-06)", () => {
  it('never journals or waits on a request marked x-qa-walk-own, fetch or XHR', async () => {
    const { settle } = await import('../src/qa/walk/settle');
    const { open } = await import('../src/qa/walk/journal');
    // A demo's voice list that never answers: before the mark, the first caption failed "never settled".
    respond = () => new Promise<Response>(() => undefined);
    installCapture('w-own');
    void window.fetch('/api/proxy/v1/admin/qa/demos/d1/voices', { headers: { 'X-Qa-Walk-Own': '1' } });
    const xhr = new XMLHttpRequest();
    xhr.open('GET', '/api/proxy/v1/admin/qa/register/walks/live');
    xhr.setRequestHeader('X-Qa-Walk-Own', '1');
    xhr.send();
    expect(open('request').map((r) => (r.data as { path?: string } | undefined)?.path)).not.toContain('/api/proxy/v1/admin/qa/demos/d1/voices');
    expect(open('request').map((r) => (r.data as { path?: string } | undefined)?.path)).not.toContain('/api/proxy/v1/admin/qa/register/walks/live');
    xhr.abort(); // jsdom would really dial out; the mark was read at send
    const out = await settle(null, { quietMs: 20, bound: 500, boundWhileSending: 500 });
    expect(out.settled).toBe(true);
  });

  it('still waits on the page request beside it', async () => {
    const { open } = await import('../src/qa/walk/journal');
    respond = () => new Promise<Response>(() => undefined);
    installCapture('w-own2');
    void window.fetch('/api/proxy/v1/admin/qa/inbox', { headers: { 'X-Qa-Tester': '1' } });
    expect(open('request').map((r) => (r.data as { path?: string } | undefined)?.path)).toContain('/api/proxy/v1/admin/qa/inbox');
  });
});

describe('browser notices are not page errors (2026-12-01)', () => {
  it('ignores the ResizeObserver loop notice and keeps a real error', async () => {
    const { consoleErrors, installCapture: install } = await import('../src/qa/walk/capture');
    install('w-ro');
    window.dispatchEvent(new ErrorEvent('error', { message: 'ResizeObserver loop completed with undelivered notifications.' }));
    window.dispatchEvent(new ErrorEvent('error', { message: 'TypeError: x is undefined' }));
    expect(consoleErrors('w-ro')).toEqual(['TypeError: x is undefined']);
  });
});
