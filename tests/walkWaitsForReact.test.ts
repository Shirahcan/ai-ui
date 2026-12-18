import { afterEach, describe, expect, it } from 'vitest';
import { isLive, type } from '../src/qa/walk/actions';

/**
 * 2026-12-18: the client sign-up walk failed about one run in two with "The page sent no POST /api/auth/register". It
 * typed the name into the server-rendered form before React took it over; React reset the field and the form refused
 * the submit. A step now waits until the element it acts on is live.
 */
const win = window as unknown as { __next_f?: unknown[] };

afterEach(() => {
  document.body.innerHTML = '';
  delete win.__next_f;
});

/** What React leaves on an element it has taken over. */
function takeOver(el: Element): void {
  (el as unknown as Record<string, unknown>)['__reactFiber$test'] = {};
}

describe('a step waits for React to take the page over', () => {
  it('reads an element as live when it, or a container of it, carries a fiber', () => {
    document.body.innerHTML = '<form id="f"><label for="n">Full Name</label><input id="n" /></form>';
    const input = document.getElementById('n')!;
    expect(isLive(input)).toBe(false);
    takeOver(document.getElementById('f')!);
    expect(isLive(input)).toBe(true);
  });

  it('on a Next page, types only once the field is live', async () => {
    win.__next_f = [];
    document.body.innerHTML = '<form id="f"><label for="n">Full Name</label><input id="n" /></form>';
    const input = document.getElementById('n') as HTMLInputElement;
    let liveAt = 0;
    const typedAt: number[] = [];
    input.addEventListener('input', () => typedAt.push(Date.now()));
    setTimeout(() => {
      liveAt = Date.now();
      takeOver(document.getElementById('f')!);
    }, 300);

    await type(['textbox', 'Full Name'], 'Sana Selfserve');

    expect(input.value).toBe('Sana Selfserve');
    expect(liveAt).toBeGreaterThan(0);
    expect(typedAt[0]).toBeGreaterThanOrEqual(liveAt);
  });

  it('never waits on a page that is not a Next page', async () => {
    document.body.innerHTML = '<label for="n">Full Name</label><input id="n" />';
    const started = Date.now();
    await type(['textbox', 'Full Name'], 'Sana');
    expect(Date.now() - started).toBeLessThan(200);
  });
});
