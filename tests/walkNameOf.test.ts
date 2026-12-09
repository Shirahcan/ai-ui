import { describe, expect, it } from 'vitest';
import { nameOf } from '../src/qa/walk/targets';

/** The accessible name the walk reads (and `expect a11y` judges), as a screen reader would announce it. */
describe('nameOf', () => {
  const el = (html: string): Element => {
    const host = document.createElement('div');
    host.innerHTML = html;
    return host.firstElementChild as Element;
  };

  it('names a logo link by the image inside it (Portify flow run 2026-12-09)', () => {
    expect(nameOf(el('<a href="/admin/dashboard"><img alt="Portify" src="/logo.png"></a>'))).toBe('Portify');
    expect(nameOf(el('<button><svg aria-label="Close"></svg></button>'))).toBe('Close');
  });

  it('still prefers aria-label and the words, and an empty image gives no name', () => {
    expect(nameOf(el('<a href="/x" aria-label="Home"><img alt="Logo"></a>'))).toBe('Home');
    expect(nameOf(el('<a href="/x"><img alt=""></a>'))).toBe('');
  });
});
