import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { expectTab } from '../src/qa/walk/expect';

/**
 * `expect visible|disabled|enabled|field ... in <section>` looks only in that section (2026-12-27, Gaseous: `expect not
 * visible link "Messages" in region "Case sections"` failed on the side menu's own Messages, and the positive form passed
 * on it while the tab was missing).
 */
const ctx = { walkId: 'w', since: 0, saved: {} };
const inTabs = { within_target: ['region', 'Case sections'] };
const look = (args: Record<string, unknown>) => expectTab(args, ctx);

beforeEach(() => {
  document.body.innerHTML =
    '<nav><a href="/messages">Messages</a></nav>' +
    '<main><div role="region" aria-label="Case sections"><a href="/case">Overview</a><button disabled>Save</button><input aria-label="Name" value="Ada" /></div>' +
    '<section aria-label="Other"><button>Save</button><input aria-label="Name" value="Bea" /></section></main>';
});
afterEach(() => {
  document.body.innerHTML = '';
});

describe('a check limited to a section', () => {
  it('does not count the same link elsewhere on the page, and says that there is one', async () => {
    const out = await look({ what: 'visible', target: ['link', 'Messages'], ...inTabs });
    expect(out.status).toBe('failed');
    expect(out.error).toMatch(/^No link "Messages" in region "Case sections" on .*There is one elsewhere on the page\.$/);
  }, 20000);

  it('holds the negated form while the link stands only outside the section', async () => {
    expect((await look({ what: 'visible', target: ['link', 'Messages'], negated: true, ...inTabs })).status).toBe('passed');
  });

  it('finds what is in the section, and the whole page still counts without one', async () => {
    expect((await look({ what: 'visible', target: ['link', 'Overview'], ...inTabs })).status).toBe('passed');
    expect((await look({ what: 'visible', target: ['link', 'Messages'] })).status).toBe('passed');
  });

  it('reads the switch and the field of that section', async () => {
    expect((await look({ what: 'disabled', target: ['button', 'Save'], ...inTabs })).status).toBe('passed');
    expect((await look({ what: 'enabled', target: ['button', 'Save'], within_target: ['region', 'Other'] })).status).toBe('passed');
    expect((await look({ what: 'field', target: ['textbox', 'Name'], value: 'Bea', within_target: ['region', 'Other'] })).status).toBe('passed');
  });

  it('says when the section is not there at all', async () => {
    const out = await look({ what: 'visible', target: ['link', 'Overview'], within_target: ['region', 'Nowhere'] });
    expect(out.error).toMatch(/^There is no region "Nowhere" on /);
  }, 20000);
});
