import { describe, expect, it, vi } from 'vitest';
import { choose, click, missing } from '../src/qa/walk/actions';
import { nearby } from '../src/qa/walk/targets';

// 2026-12-01, "admin approves an instalment plan": the walk asked for link "Receivables" (a tab), radio
// "Second payment" (an option of a dropdown), and the miss listed the sidebar's links.
describe('a walk that names the wrong kind', () => {
  it('clicks a tab asked for as a link: the person clicks what has the name', async () => {
    document.body.innerHTML = '<main><div role="tablist"><button role="tab">Receivables</button></div></main>';
    const tab = document.querySelector('[role=tab]') as HTMLElement;
    const clicked = vi.fn();
    tab.addEventListener('click', clicked);

    const out = await click(['link', 'Receivables']);

    expect(out.status).toBe('passed');
    expect(clicked).toHaveBeenCalledOnce();
    expect(out.evidence).toMatchObject({ named_as: 'link' });
  }, 30000);

  it('says a dropdown shows the words, and does not call its value a fake radio', () => {
    document.body.innerHTML =
      '<main><label for="g">Government fees collected with</label><button id="g" role="combobox" style="cursor:pointer"><span style="cursor:pointer">Second payment</span></button></main>';

    const out = missing(['radio', 'Second payment']);

    expect(out.evidence).toMatchObject({ wrong_kind: { asked: 'radio', is: 'combobox' } });
    expect(out.evidence).not.toHaveProperty('a11y');
    expect(out.error).toContain('choose it from that dropdown');
  });

  it('lists what an open dialog offers, not the sidebar', () => {
    document.body.innerHTML =
      '<nav><a href="/a">Dashboard</a><a href="/b">Cases</a></nav><main><a href="/c">Page link</a></main><div role="dialog"><button>Approve</button><button>Decline</button></div>';

    expect(nearby('button')).toEqual(['Approve', 'Decline']);
    expect(nearby('link')).toEqual([]);
  });

  it('chooses from a named dropdown', async () => {
    document.body.innerHTML =
      '<main><label for="g">Government fees collected with</label><select id="g"><option>First payment</option><option>Second payment</option></select></main>';

    const out = await choose(['combobox', 'Government fees collected with'], 'Second payment');

    expect(out.status).toBe('passed');
    expect((document.getElementById('g') as HTMLSelectElement).value).toBe('Second payment');
  });
});
