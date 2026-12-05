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

describe('readPage reads words held in a div', () => {
  it('reads a card title and description, but not a wrapper div twice', async () => {
    // 2026-12-05: CardTitle / CardDescription are divs, and "Verify Your Email" was never read.
    document.body.innerHTML = '<main><div><div>Verify Your Email</div><div>Enter the code we sent to verify your email</div></div></main>';
    const r = await readPage([{ verb: 'look', args: {} }], 'work-div');
    const texts = (r.look as { texts: string[] }).texts;
    expect(texts).toContain('Verify Your Email');
    expect(texts).toContain('Enter the code we sent to verify your email');
    expect(texts.some((t) => t.includes('Verify Your EmailEnter'))).toBe(false);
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

describe('readPage reads an open dialog', () => {
  it('reads the dialog in front, not the page hidden behind it', async () => {
    document.body.innerHTML = '<main aria-hidden="true"><h1>Your journey</h1></main><div role="dialog" aria-label="Intake helper"><h2>Let your documents fill the form for you</h2><button>Upload passport</button></div>';
    const r = await readPage([{ verb: 'look', args: {} }], 'work-5', 2000);
    const seen = JSON.stringify(r.look);
    expect(seen).toContain('Upload passport');
    expect(seen).toContain('Intake helper');
    expect((r.look as { behind?: { headings: string[] } }).behind?.headings).toContain('Your journey');
  });
});

describe('readPage reports only this page\'s console errors', () => {
  it('leaves out an error kept from an earlier page of the same session', async () => {
    document.body.innerHTML = '<main><h1>Agreement</h1></main>';
    // An earlier page of session work-old left an error (kept before this page loaded, no time = old).
    sessionStorage.setItem('walk-console-errors:work-old', JSON.stringify(["Failed to execute 'setRequestHeader'", 'This page broke']));
    sessionStorage.setItem('walk-console-errors:work-old:at', JSON.stringify([Date.now() + 60000]));
    const r = await readPage([{ verb: 'console', args: {} }], 'work-old', 0);
    expect(r.console).toEqual(['This page broke']);
  });
});

describe('readPage watches an axios-style request', () => {
  it('catches an XHR that sets headers after open, with no error of its own', async () => {
    document.body.innerHTML = '<main><button>Pay now</button></main>';
    let thrown: unknown = null;
    document.querySelector('button')!.addEventListener('click', () => {
      try {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/proxy/v1/client/cases/abc/pay');
        xhr.setRequestHeader('Accept', 'application/json');
        xhr.send(JSON.stringify({ amount: 10 }));
      } catch (e) {
        thrown = e;
      }
    });
    const r = await readPage([{ verb: 'watch', args: { target: ['button', 'Pay now'], settle_ms: 50 } }], 'work-xhr');
    expect(thrown).toBeNull();
    expect(JSON.stringify(r.watch)).toContain('/v1/client/cases/abc/pay');
    expect(typeof XMLHttpRequest.prototype.setRequestHeader).toBe('function');
  });
});

describe('readPage does not blame the page for what a watch blocked', () => {
  it('keeps no "Network Error" a blocked request makes the page log', async () => {
    document.body.innerHTML = '<main><button>Send request</button></main>';
    document.querySelector('button')!.addEventListener('click', () => {
      const xhr = new XMLHttpRequest();
      // What axios does with a request that errors: the app logs "Network Error".
      xhr.addEventListener('error', () => console.error(new Error('Network Error')));
      xhr.open('POST', '/api/proxy/v1/admin/qa/console/recap');
      xhr.send('{}');
    });
    const r = await readPage([{ verb: 'watch', args: { target: ['button', 'Send request'], settle_ms: 50 } }, { verb: 'console', args: {} }], 'work-blocked');
    expect(JSON.stringify(r.watch)).toContain('/recap');
    expect(r.console).toEqual([]);
  });
});

describe('readPage leaves the page as it found it', () => {
  it('closes a dialog its watch click opened, so the next read can find the button again', async () => {
    // Portify 2026-12-05: the Test inbox dialog a read opened stayed open, the page behind went aria-hidden, and every
    // later read answered "There is no button \"Test inbox\"".
    document.body.innerHTML = '<main><button>Test inbox, 6 unread</button></main>';
    const main = document.querySelector('main')!;
    main.querySelector('button')!.addEventListener('click', () => {
      main.setAttribute('aria-hidden', 'true');
      const d = document.createElement('div');
      d.setAttribute('role', 'dialog');
      d.innerHTML = '<h2>Test inbox</h2><button>Mark all read</button>';
      document.body.appendChild(d);
      document.addEventListener('keydown', function close(e) {
        if (e.key !== 'Escape') return;
        d.remove();
        main.removeAttribute('aria-hidden');
        document.removeEventListener('keydown', close);
      });
    });

    const r = await readPage([{ verb: 'watch', args: { target: ['button', 'Test inbox'] } }, { verb: 'look', args: {} }], 'work-close', 0);

    expect(JSON.stringify(r.look)).toContain('Mark all read');
    expect(document.querySelector('[role=dialog]')).toBeNull();
    expect(main.hasAttribute('aria-hidden')).toBe(false);
  });
});

describe('readPage keeps a value beside each of its labels', () => {
  it('reads the same price under two labels twice, but card boilerplate once', async () => {
    // Portify 2026-12-05: "Estimated Total" was read with no figure, because its "$2,500" had been folded into Starting At's.
    const block = '<p>Featured</p><p>Now accepting bookings</p>';
    document.body.innerHTML = `<main><p>Starting At</p><p>$2,500</p><p>Estimated Total</p><p>$2,500</p>${block.repeat(6)}</main>`;
    const r = await readPage([{ verb: 'look', args: {} }], 'work-pairs', 0);
    const texts = (r.look as { texts: string[] }).texts;
    expect(texts.slice(0, 4)).toEqual(['Starting At', '$2,500', 'Estimated Total', '$2,500']);
    // Six identical blocks: each (neighbour, words) pair is kept once, so the list never grows with the repeats.
    expect(texts.slice(4)).toEqual(['Featured', 'Now accepting bookings', 'Featured']);
  });
});

describe('readPage reads what a watch opened once it has loaded', () => {
  it('waits for a dialog that is still loading its list', async () => {
    // Portify 2026-12-05: the Test inbox dialog read "Loading..." because the look after the watch did not wait.
    document.body.innerHTML = '<main><button>Test inbox</button></main>';
    document.querySelector('button')!.addEventListener('click', () => {
      const d = document.createElement('div');
      d.setAttribute('role', 'dialog');
      d.innerHTML = '<h2>Test inbox</h2><p role="status" aria-busy="true">Loading…</p>';
      document.body.appendChild(d);
      setTimeout(() => { d.innerHTML = '<h2>Test inbox</h2><ul><li>Unread: Your Portify verification code</li></ul>'; }, 2500);
    });

    const r = await readPage([{ verb: 'watch', args: { target: ['button', 'Test inbox'] } }, { verb: 'look', args: {} }], 'work-load', 6000);

    expect(JSON.stringify(r.look)).toContain('Unread: Your Portify verification code');
  });
});

describe('readPage names the API routes the page loaded (2026-12-04, demo watch links)', () => {
  it('keeps same-origin fetch and XHR paths under /api, without queries, and nothing else', async () => {
    const at = window.location.origin;
    const entries = [
      { name: `${at}/api/proxy/v1/client/cases/abc?x=1`, initiatorType: 'fetch' },
      { name: `${at}/api/proxy/v1/client/cases/abc`, initiatorType: 'xmlhttprequest' },
      { name: `${at}/logo.png`, initiatorType: 'img' },
      { name: 'https://elsewhere.example/api/v1/x', initiatorType: 'fetch' },
    ];
    const original = performance.getEntriesByType.bind(performance);
    performance.getEntriesByType = ((t: string) => (t === 'resource' ? entries : original(t))) as typeof performance.getEntriesByType;
    try {
      const { loadedRequests } = await import('../src/qa/walk/read');
      expect(loadedRequests()).toEqual(['/api/proxy/v1/client/cases/abc']);
    } finally {
      performance.getEntriesByType = original;
    }
  });
});

describe('readPage reads a role tick-box as a field', () => {
  it('lists a <button role="checkbox"> under fields as a checkbox, never under buttons', async () => {
    // 2026-12-05: the sign-up terms box (shadcn Checkbox) read as a button, so the audit could not back `check checkbox`.
    document.body.innerHTML = '<main><button type="button" role="checkbox" aria-checked="false" id="terms"></button>'
      + '<label for="terms">I agree to the Terms</label><button role="switch" aria-label="Email me updates"></button><button>Create account</button></main>';
    const r = await readPage([{ verb: 'look', args: {} }], 'work-toggle');
    const look = r.look as { fields: { label: string; type: string }[]; buttons: string[] };
    expect(look.fields).toContainEqual(expect.objectContaining({ label: 'I agree to the Terms', type: 'checkbox' }));
    expect(look.fields).toContainEqual(expect.objectContaining({ label: 'Email me updates', type: 'switch' }));
    expect(look.buttons).toEqual(['Create account']);
  });
});

describe('readPage waits for data under a heading it was told to wait for', () => {
  it('a look after wait_for reads the list, not its skeleton', async () => {
    // 2026-12-05: `wait_for heading "Services"` passed on the heading while five skeleton cards stood in for the list.
    document.body.innerHTML = '<main><h1>Services</h1><div class="animate-pulse"></div><div class="animate-pulse"></div></main>';
    setTimeout(() => { document.body.innerHTML = '<main><h1>Services</h1><a href="/marketplace/services/study">Study Visa Application</a></main>'; }, 500);
    const r = await readPage([{ verb: 'wait_for', args: { target: ['heading', 'Services'] } }, { verb: 'look', args: {} }], 'work-skel', 5000);
    expect(JSON.stringify(r.look)).toContain('Study Visa Application');
  });

  it('a single pulsing dot is decoration and does not hold the read', async () => {
    document.body.innerHTML = '<main><h1>Live</h1><span class="animate-pulse"></span><p>Online now</p></main>';
    const started = Date.now();
    const r = await readPage([{ verb: 'look', args: {} }], 'work-dot', 5000);
    expect(JSON.stringify(r.look)).toContain('Online now');
    expect(Date.now() - started).toBeLessThan(3000);
  });
});
