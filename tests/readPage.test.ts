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

describe('readPage skips Porter chrome', () => {
  it('never reads the console or a work card as part of the page', async () => {
    document.body.innerHTML = '<main><h1>Your journey</h1><div data-porter-chrome=""><h2>Porter console</h2><button>Ask</button></div></main>';
    const r = await readPage([{ verb: 'look', args: {} }], 'work-3');
    const seen = JSON.stringify(r.look);
    expect(seen).toContain('Your journey');
    expect(seen).not.toContain('Porter console');
    expect(seen).not.toContain('Ask');
  });
});

describe('readPage waits for the page to load', () => {
  it('reads what arrives after the URL matched, not the empty shell', async () => {
    document.body.innerHTML = '<main><div aria-busy="true" class="animate-spin"></div></main>';
    setTimeout(() => { document.body.innerHTML = '<main><h1>Your journey</h1><p>Intake Form is your current step</p></main>'; }, 300);
    const r = await readPage([{ verb: 'look', args: {} }], 'work-4', 5000);
    expect(JSON.stringify(r.look)).toContain('Intake Form is your current step');
  });
});
