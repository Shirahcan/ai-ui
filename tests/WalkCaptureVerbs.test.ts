import { afterEach, describe, expect, it, vi } from 'vitest';
import { look, watchClick } from '../src/qa/walk/read';

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('the read verbs (Porter work sessions)', () => {
  it('look reads headings, words, fields, buttons and links, and never a field value', () => {
    document.body.innerHTML = `<main>
      <h2>Your case</h2><p>Your first call is free.</p>
      <label for="n">Your name</label><input id="n" required value="Maria Secret" />
      <button>Book the first call</button><a href="/client/documents">Documents</a>
    </main>`;

    const out = look({});
    const cap = (out.evidence as { look: { headings: string[]; texts: string[]; fields: { label: string; required: boolean }[]; buttons: string[]; links: { href: string }[] } }).look;

    expect(out.status).toBe('passed');
    expect(cap.headings).toEqual(['Your case']);
    expect(cap.texts).toContain('Your first call is free.');
    expect(cap.fields).toEqual([{ label: 'Your name', type: 'text', required: true }]);
    expect(cap.buttons).toEqual(['Book the first call']);
    expect(cap.links).toEqual([{ text: 'Documents', href: '/client/documents' }]);
    expect(JSON.stringify(out)).not.toContain('Maria Secret');
  });

  it('look keeps the tester\'s own buttons apart from the page the person sees (Portify G38)', () => {
    document.body.innerHTML = `<main>
      <span data-qa-tester-chrome=""><button aria-label="Test inbox, 2 unread">2</button><button aria-label="Open the test console"></button></span>
      <button>Book the first call</button>
    </main>`;

    const cap = (look({}).evidence as { look: { buttons: string[]; texts: string[]; tester_only?: string[] } }).look;
    expect(cap.buttons).toEqual(['Book the first call']);
    expect(cap.tester_only).toEqual(['Test inbox, 2 unread', 'Open the test console']);
    expect(cap.texts).not.toContain('2');

    document.body.innerHTML = '<main><button>Only the page</button></main>';
    expect((look({}).evidence as { look: { tester_only?: string[] } }).look.tester_only).toBeUndefined();
  });

  it('look in a section reads only that section, and says when it is not there', () => {
    document.body.innerHTML = '<main><section aria-label="Next steps"><h3>Next steps</h3><button>Upload</button></section><button>Elsewhere</button></main>';

    const cap = (look({ within: 'Next steps' }).evidence as { look: { buttons: string[] } }).look;
    expect(cap.buttons).toEqual(['Upload']);
    expect(look({ within: 'Nothing like this' }).status).toBe('failed');
  });

  it('watch click reports the POST a save would make, with field names only, and sends nothing', async () => {
    document.body.innerHTML = '<button>Save</button>';
    const sent = vi.fn();
    window.fetch = (async () => {
      sent();
      return new Response('{}');
    }) as typeof window.fetch;
    const original = window.fetch;
    document.querySelector('button')!.addEventListener('click', () => {
      void window.fetch('/api/v1/client/profile', { method: 'POST', body: JSON.stringify({ first_name: 'Maria', phone: '555' }) }).catch(() => undefined);
    });

    const out = await watchClick(['button', 'Save'], 20);

    expect(out.status).toBe('passed');
    expect((out.evidence as { watch: { requests: unknown[] } }).watch.requests).toEqual([{ method: 'POST', path: '/api/v1/client/profile', fields: ['first_name', 'phone'] }]);
    expect(sent).not.toHaveBeenCalled();
    expect(window.fetch).toBe(original);
    expect(JSON.stringify(out)).not.toContain('Maria');
  });

  it('watch click lets a read through, so a dialog that loads its list on opening shows it, and still stops a write', async () => {
    document.body.innerHTML = '<button>Open inbox</button>';
    const sent: string[] = [];
    window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      sent.push(`${(init?.method ?? 'GET').toUpperCase()} ${String(input)}`);
      return new Response('{"data":[]}');
    }) as typeof window.fetch;
    let loaded = false;
    document.querySelector('button')!.addEventListener('click', () => {
      void window.fetch('/api/v1/admin/qa/inbox').then(() => { loaded = true; });
      void window.fetch('/api/v1/admin/qa/inbox/read-all', { method: 'POST', body: '{}' }).catch(() => undefined);
    });

    const out = await watchClick(['button', 'Open inbox'], 20);

    expect(loaded).toBe(true);
    expect(sent).toEqual(['GET /api/v1/admin/qa/inbox']);
    expect((out.evidence as { watch: { requests: { method: string }[] } }).watch.requests.map((r) => r.method)).toEqual(['GET', 'POST']);
  });

  it('watch click on a link reads where it goes and does not follow it', async () => {
    document.body.innerHTML = '<a href="/client/payments">Pay now</a>';

    const out = await watchClick(['link', 'Pay now'], 10);

    expect((out.evidence as { watch: { link: string } }).watch.link).toBe('/client/payments');
  });
});
