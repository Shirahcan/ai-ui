import { afterEach, describe, expect, it } from 'vitest';
import { find } from '../src/qa/walk/targets';

afterEach(() => { document.body.innerHTML = ''; });

describe('find text split across inline tags', () => {
  it('finds a heading whose words run into a span', () => {
    // 2026-12-05: the employer page's h1 failed `wait_for text` though the page read it whole.
    document.body.innerHTML = '<main><h1>Support for hiring <span>international talent.</span></h1></main>';
    expect(find('text', 'Support for hiring international talent.')?.tagName).toBe('H1');
  });

  it('still prefers a leaf that holds the words, and never takes a wordless wrapper for its sentence', () => {
    document.body.innerHTML = '<main><section><p>First part</p><p>second part</p></section><p>Pay <b>now</b></p><span>Pay now</span></main>';
    expect(find('text', 'Pay now')?.tagName).toBe('SPAN');
    expect(find('text', 'First part second part')).toBeNull();
  });

  it('a display: contents holder is found as the element around it, where a click can land', () => {
    // 2026-12-18: a post designer paragraph's words sit in a box-less span, and `click twice text` could not reach them.
    document.body.innerHTML = '<main><p data-x="para"><span style="display: contents">You found a skilled worker abroad.</span></p></main>';
    expect((find('text', 'You found a skilled worker') as HTMLElement | null)?.dataset.x).toBe('para');
  });
});
