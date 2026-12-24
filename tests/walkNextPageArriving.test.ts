import { describe, expect, it } from 'vitest';
import { installCapture } from '../src/qa/walk/capture';
import { opensAPage } from '../src/qa/walk/network';
import { settle, stillArriving } from '../src/qa/walk/settle';

/** The page's fetch, faked ONCE (the capture wraps whatever fetch it finds the first time it installs). */
let respond: () => Response = () => new Response('{}');
window.fetch = (() => Promise.resolve(respond())) as typeof fetch;

/** A page whose data starts to answer at once and is complete `ms` later, as Next streams it. */
const streamed = (ms: number) => new Response(new ReadableStream<Uint8Array>({
  start(controller) {
    controller.enqueue(new TextEncoder().encode('0:'));
    setTimeout(() => {
      controller.enqueue(new TextEncoder().encode('{}'));
      controller.close();
    }, ms);
  },
}), { status: 200 });

/**
 * A press on an ordinary link settled after 407 ms on the page it was leaving, and the next check failed on that page
 * (Portify, 2026-12-24): the next page's data had begun to answer, and was not all there.
 */
describe('a page still arriving', () => {
  it('is waited for until its data is complete, and the router reads its own copy', async () => {
    respond = () => streamed(600);
    installCapture('w-next-page');
    const began = Date.now();
    const res = await window.fetch('/client/cases/c1?_rsc=1x2y', { headers: { RSC: '1' } });
    expect(Date.now() - began).toBeLessThan(400);
    expect(stillArriving()).toBe(true);

    const done = await settle(null, { quietMs: 50 });
    expect(done.settled).toBe(true);
    expect(Date.now() - began).toBeGreaterThanOrEqual(600);
    expect(await res.text()).toBe('0:{}');
  });

  it('is not one the router fetches ahead of a press', async () => {
    respond = () => streamed(600);
    installCapture('w-ahead');
    const began = Date.now();
    await window.fetch('/client/cases?_rsc=1x2y', { headers: { RSC: '1', 'Next-Router-Prefetch': '1' } });
    await settle(null, { quietMs: 50 });
    expect(Date.now() - began).toBeLessThan(500);
    expect(opensAPage('/api/proxy/v1/client/cases')).toBe(false);
  });
});
