import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { click } from '../src/qa/walk/actions';
import { find } from '../src/qa/walk/targets';

/**
 * A strip of tabs with no room folds the last ones under "N more case sections" (Portify 2026-12-28). A person opens it
 * and picks the tab there; so does the walk, and the evidence says so.
 */
let picked: string[] = [];
const menuOf = (names: string[]) => {
  const menu = document.createElement('div');
  menu.setAttribute('role', 'menu');
  for (const n of names) {
    const item = document.createElement('div');
    item.setAttribute('role', 'menuitem');
    item.textContent = n;
    item.onclick = () => { picked.push(n); menu.remove(); };
    menu.append(item);
  }
  return menu;
};
const strip = (folded: string[], label = 'more case sections') => {
  document.body.innerHTML =
    '<nav aria-label="Side menu"><a href="/messages">Messages</a></nav>' +
    `<nav aria-label="Case sections"><a href="/case">Overview</a><button aria-haspopup="menu" aria-expanded="false">${folded.length} ${label}</button></nav>`;
  const more = document.querySelector('button') as HTMLButtonElement;
  more.onclick = () => {
    if (more.getAttribute('aria-expanded') === 'true') return;
    more.setAttribute('aria-expanded', 'true');
    const menu = menuOf(folded);
    document.body.append(menu);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { menu.remove(); more.setAttribute('aria-expanded', 'false'); } }, { once: true });
  };
};
const tabs = () => find('region', 'Case sections');

beforeEach(() => { picked = []; });
afterEach(() => { document.body.innerHTML = ''; });

describe('a tab folded under "More"', () => {
  it('is opened and picked, and never taken for the same name elsewhere', async () => {
    strip(['Messages', 'Money']);
    const out = await click(['link', 'Messages'], tabs);
    expect(out.status).toBe('passed');
    expect(out.evidence).toMatchObject({ clicked: 'menuitem "Messages"', opened_first: '2 more case sections' });
    expect(picked).toEqual(['Messages']);
  });

  it('fails when the menu does not hold it, and leaves the menu closed', async () => {
    strip(['Money']);
    const out = await click(['link', 'Tracking'], tabs);
    expect(out.status).toBe('failed');
    expect(document.querySelector('[role=menu]')).toBeNull();
    expect(picked).toEqual([]);
  }, 30000);

  it('does not open an ordinary menu that merely says more', async () => {
    strip(['Messages'], 'more actions');
    expect((await click(['link', 'Messages'], tabs)).status).toBe('failed');
    expect(picked).toEqual([]);
  }, 30000);

  it('a tab that is in the strip is clicked there', async () => {
    strip(['Messages']);
    expect((await click(['link', 'Overview'], tabs)).evidence).toEqual({ clicked: 'link "Overview"' });
  });
});
