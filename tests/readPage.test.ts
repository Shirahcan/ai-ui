import { afterEach, describe, expect, it } from 'vitest';
import { readPage } from '../src/qa';

afterEach(() => { document.body.innerHTML = ''; });

describe('readPage', () => {
  it('looks at the page and reports console errors, changing nothing', async () => {
    document.body.innerHTML = '<main><h1>Your cases</h1><button>Book a call</button></main>';
    const r = await readPage([{ verb: 'look', args: {} }, { verb: 'console', args: {} }], 'work-1');
    expect(JSON.stringify(r.look)).toContain('Book a call');
    expect(r.console).toEqual([]);
    expect(r.error).toBeUndefined();
  });

  it('ends with an error when a step fails', async () => {
    document.body.innerHTML = '<main><h1>x</h1></main>';
    const r = await readPage([{ verb: 'watch', args: { target: ['button', 'Pay now'] } }], 'work-2');
    expect(String(r.error)).toContain('Pay now');
  });
});
