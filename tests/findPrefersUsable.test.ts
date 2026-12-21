import { afterEach, describe, expect, it } from 'vitest';
import { find } from '../src/qa/walk/targets';

afterEach(() => { document.body.innerHTML = ''; });

describe('find prefers a control a person can use', () => {
  it('takes the first open day over earlier disabled ones', () => {
    // 2026-12-21: a booking month names past days "<day>: no open times" (disabled, first in reading order), so
    // `click button "open times"` took a day nobody can pick and the first-call demo stopped.
    document.body.innerHTML = `<main>
      <button role="gridcell" disabled aria-label="Monday 21 December: no open times" data-x="past"></button>
      <button aria-label="Tuesday 22 December: 4 open times" data-x="open"></button>
    </main>`;
    expect((find('button', 'open times') as HTMLElement | null)?.dataset.x).toBe('open');
  });

  it('still finds a disabled control when nothing usable matches, so a check that it is off still works', () => {
    document.body.innerHTML = '<main><button disabled data-x="off">Send</button><button data-x="other">Save</button></main>';
    expect((find('button', 'Send') as HTMLElement | null)?.dataset.x).toBe('off');
  });

  it('a better match tier still wins over usability', () => {
    // An exact name beats a usable control that only contains the words.
    document.body.innerHTML = '<main><button data-x="contains">Send now</button><button aria-disabled="true" data-x="exact">Send</button></main>';
    expect((find('button', 'Send') as HTMLElement | null)?.dataset.x).toBe('exact');
  });
});
