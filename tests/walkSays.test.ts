import { afterEach, describe, expect, it } from 'vitest';
import { readSays } from '../src/qa/walk/checks';

afterEach(() => {
  document.body.innerHTML = '';
});

const textOf = (out: ReturnType<typeof readSays>) => String(out.evidence?.says_text ?? '');

describe('expect says in a browser walk (Portify byo.money, 2026-12-14)', () => {
  it('sends the open assistant panel, not a brief card elsewhere on the page that states the same figures', () => {
    document.body.innerHTML = `
      <main>
        <section data-porter-chrome aria-label="Porter's brief"><p>The brief: $1,000 collected.</p></section>
        <div role="dialog" aria-label="Porter"><p>You have collected $1,000 and $900 is payable now.</p></div>
      </main>`;

    const out = readSays({ what: 'says', claim: 'collected' }, null);

    expect(out.status).toBe('not_checked');
    expect(out.evidence?.read).toBe('assistant');
    expect(textOf(out)).toContain('$900 is payable now');
    expect(textOf(out)).not.toContain('The brief');
  });

  it('reads the section the walk names', () => {
    document.body.innerHTML = `<section id="brief"><p>$1,000 collected, $900 payable now.</p></section>`;

    const out = readSays({ what: 'says', claim: 'x', within: "Porter's brief" }, document.getElementById('brief'));

    expect(out.evidence?.read).toBe('section');
    expect(textOf(out)).toContain('$900 payable now');
  });

  it('fails, naming it, when the named section is not on the page', () => {
    const out = readSays({ what: 'says', claim: 'x', within: "Porter's brief" }, null);

    expect(out.status).toBe('failed');
    expect(out.error).toContain("Porter's brief");
  });

  it('never sends the walk banner as what the assistant said', () => {
    document.body.innerHTML = `
      <div data-walk-overlay><div role="dialog" aria-label="Porter walking">Porter is walking: step 3</div></div>
      <main><p>The page itself.</p></main>`;

    const out = readSays({ what: 'says', claim: 'x' }, null);

    expect(out.evidence?.read).toBe('page');
    expect(textOf(out)).not.toContain('Porter is walking');
  });

  it('reads the page, not the pill left while the walk card is hidden (Portify guided intake, 2026-12-22)', () => {
    document.body.innerHTML = `
      <main><p>Porter Recommends</p><p>Study permit</p></main>
      <button data-porter-chrome="" data-walk-card-pill="">Walk running: show the card</button>`;

    const out = readSays({ what: 'says', claim: 'x' }, null);

    expect(out.evidence?.read).toBe('page');
    expect(textOf(out)).toContain('Study permit');
    expect(textOf(out)).not.toContain('show the card');
  });

  it('reads the page when the assistant panel is closed but still mounted (Portify marketplace.sharing, 2026-12-23)', () => {
    document.body.innerHTML = `
      <main><p>That claim cannot go on a picture.</p></main>
      <div role="region" aria-label="Porter console" data-porter-chrome aria-hidden="true" inert><p>An empty new session.</p></div>`;

    const out = readSays({ what: 'says', claim: 'x' }, null);

    expect(out.evidence?.read).toBe('page');
    expect(textOf(out)).toContain('cannot go on a picture');
    expect(textOf(out)).not.toContain('empty new session');
  });

  it('reads the page when the console is closed inside its holder, and the console once it is open (walk 01a2a109, 2026-12-23)', () => {
    const page = (state: string) => `
      <main><p>That claim cannot go on a picture.</p></main>
      <div data-porter-chrome=""><aside data-ai-terminal="" aria-label="Test console" ${state}><p>new session</p></aside></div>`;

    document.body.innerHTML = page('aria-hidden="true" inert=""');
    const closed = readSays({ what: 'says', claim: 'x' }, null);
    expect(closed.evidence?.read).toBe('page');
    expect(textOf(closed)).toContain('cannot go on a picture');
    expect(textOf(closed)).not.toContain('new session');

    document.body.innerHTML = page('');
    const open = readSays({ what: 'says', claim: 'x' }, null);
    expect(open.evidence?.read).toBe('assistant');
    expect(textOf(open)).toContain('new session');
  });

  it('keeps words apart and leaves hidden parts out when a closed panel sits inside the page', () => {
    document.body.innerHTML = `
      <main><button>Search</button><button>Help</button><p style="display: none">Not shown.</p>
        <aside data-ai-terminal="" inert=""><p>new session</p></aside><p>That claim cannot go on a picture.</p></main>`;

    const words = textOf(readSays({ what: 'says', claim: 'x' }, null));
    expect(words).toMatch(/Search\s+Help\s+That claim cannot go on a picture\./);
    expect(words).not.toContain('Not shown');
    expect(words).not.toContain('new session');
  });

  it('sends nothing for a step that judges the server\'s own record', () => {
    document.body.innerHTML = `<div role="dialog" aria-label="Porter"><p>Hello.</p></div>`;

    const out = readSays({ what: 'says', claim: 'x', from: 'response:data.content' }, null);

    expect(out.status).toBe('not_checked');
    expect(out.evidence?.says_text).toBeUndefined();
  });

  it('fails when there is no text to judge', () => {
    document.body.innerHTML = `<div role="dialog" aria-label="Porter"></div>`;

    expect(readSays({ what: 'says', claim: 'x' }, null).status).toBe('failed');
  });
});
