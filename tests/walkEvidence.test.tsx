import { afterEach, describe, expect, it } from 'vitest';
import { pageControls, screenWords } from '../src/qa/walk/screen';
import { expectTab } from '../src/qa/walk/expect';
import { installCapture } from '../src/qa/walk/capture';
import { lookalike, missing } from '../src/qa/walk/actions';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('screen words (plan walk-reliability 02a)', () => {
  it('names what a person sees, never what was typed', () => {
    document.body.innerHTML = `
      <h2>Payment</h2>
      <label for="r">Why do you need instalments?</label><input id="r" value="my secret reason" />
      <button>Request instalments</button>
      <div data-walk-overlay><button>Stop the walk</button></div>`;
    const { path, words } = screenWords();
    expect(path).toBe('/');
    expect(words).toContain('heading "Payment"');
    expect(words).toContain('button "Request instalments"');
    expect(words).toContain('textbox "Why do you need instalments?"');
    expect(words.join(' ')).not.toContain('my secret reason');
    expect(words.join(' ')).not.toContain('Stop the walk');
  });

  it("reads an open menu's own items, first (test box 2026-12-08: a repair saw only a link and closed the menu)", () => {
    document.body.innerHTML = `
      <main><button>More actions</button></main>
      <div role="menu"><div role="menuitem"><a href="/p">View Profile</a></div><div role="menuitem">Details</div></div>`;
    expect(screenWords().words).toContain('menuitem "Details"');
    const controls = pageControls();
    expect(controls.indexOf('In the open menu:')).toBeGreaterThan(-1);
    expect(controls.indexOf('menuitem "Details"')).toBeLessThan(controls.indexOf('On the page:'));
  });
});

describe('honest toast misses (plan walk-reliability 03)', () => {
  it('never reports a standing banner as the message, and says when the words are an inline notice', async () => {
    document.body.innerHTML = `<div role="status">You're impersonating Maria</div><p>Your request to pay in instalments is under review.</p>`;
    installCapture('w-toast');
    const out = await expectTab({ what: 'toast', words: 'under review' }, { walkId: 'w-toast', since: Date.now() });
    expect(out.status).toBe('failed');
    expect(out.error).not.toContain('impersonating');
    expect(out.error).toContain('not as a message');
    expect(out.evidence).toMatchObject({ on_page_not_as_message: true });
  }, 15000);
});

describe('a missed target names an accessibility defect (plan walk-reliability 05a)', () => {
  it('finds a clickable div that is not a button', () => {
    document.body.innerHTML = `<div style="cursor:pointer" tabindex="0">Submit</div>`;
    const out = missing(['button', 'Submit']);
    expect(out.evidence).toHaveProperty('a11y');
    expect(String(out.error)).toContain('screen reader');
  });

  it('finds a field with no label beside the words', () => {
    document.body.innerHTML = `<div><span>Reason</span><input /></div>`;
    expect(lookalike('textbox', 'Reason')?.why).toContain('no label');
  });

  it('says nothing when the control is simply absent', () => {
    document.body.innerHTML = `<p>Nothing here</p>`;
    expect(missing(['button', 'Submit']).evidence).not.toHaveProperty('a11y');
  });
});

describe('a toast that came and went still counts (2026-12-01: "Request sent" showed and was missed)', () => {
  it('finds a reply shown after the action even when it is gone when the walk looks', async () => {
    document.body.innerHTML = '<main><p>Payment</p></main>';
    installCapture('w-gone');
    const since = Date.now();
    const toast = document.createElement('li');
    toast.setAttribute('data-sonner-toast', '');
    toast.textContent = 'Request sent';
    document.body.appendChild(toast);
    await new Promise((r) => setTimeout(r, 20)); // the observer notes it
    toast.remove(); // a toast lasts a few seconds; the walk looks after recording and a screenshot

    const out = await expectTab({ what: 'toast', words: 'Request sent' }, { walkId: 'w-gone', since });

    expect(out.status).toBe('passed');
  });

  it('knows how long a flash showed and every text it showed (plan walk-sync-journal 04b)', async () => {
    document.body.innerHTML = '<main><p>Payment</p></main>';
    installCapture('w-flash');
    const since = Date.now();
    const toast = document.createElement('li');
    toast.setAttribute('data-sonner-toast', '');
    toast.setAttribute('data-type', 'loading');
    toast.innerHTML = '<div>Saving...</div>';
    document.body.appendChild(toast);
    await new Promise((r) => setTimeout(r, 30));
    toast.setAttribute('data-type', 'error');
    toast.innerHTML = '<div>Could not save</div><div>Try again</div>';
    await new Promise((r) => setTimeout(r, 200));
    toast.remove();
    await new Promise((r) => setTimeout(r, 30));

    const failed = await expectTab({ what: 'toast', words: 'Could not save' }, { walkId: 'w-flash', since });
    expect(failed.status).toBe('passed');
    expect(failed.evidence).toMatchObject({ showed: ['Saving...', 'Could not save Try again'], tone: 'error' });
    expect(Number(failed.evidence?.shown_ms)).toBeGreaterThanOrEqual(200);

    // "Saved" never showed: a miss says what the message did say, in order.
    const saved = await expectTab({ what: 'toast', words: 'Saved' }, { walkId: 'w-flash', since });
    expect(saved.status).toBe('failed');
    expect(saved.error).toContain('It said: Saving... -> Could not save Try again.');
  });
});

describe('words inside a framed email (2026-12-10)', () => {
  const framed = (words: string) => {
    document.body.innerHTML = '<h2>New message from your consultant</h2><iframe title="Email"></iframe>';
    const doc = (document.querySelector('iframe') as HTMLIFrameElement).contentDocument as Document;
    doc.body.innerHTML = `<p>${words}</p>`;
  };

  it("reads an email's own words, drawn in a same-origin frame", async () => {
    framed('You can reply to this email.');
    installCapture('w-frame');
    const out = await expectTab({ what: 'text', words: 'You can reply to this email' }, { walkId: 'w-frame', since: Date.now() });
    expect(out.status).toBe('passed');
  });

  it('still fails when the email does not say it', async () => {
    framed('Regards, the Portify team');
    installCapture('w-frame');
    const out = await expectTab({ what: 'text', words: 'You can reply to this email' }, { walkId: 'w-frame', since: Date.now() });
    expect(out.status).toBe('failed');
  });
});

describe('words inside one banner (2026-12-01)', () => {
  const banner = (names: string[]) => `
    <div class="rounded-[2rem] border p-5"><p>2 clients are waiting on a payment-plan decision</p>
      ${names.map((n) => `<div class="rounded-2xl border"><p>${n}</p><button>Answer</button></div>`).join('')}</div>
    <div class="rounded-[2rem] border p-5"><p>Live Pulse</p><p>Ana Marketplace joined</p></div>`;

  it('finds this client in the banner, and only there', async () => {
    document.body.innerHTML = banner(['Maria Garcia', 'Ana Marketplace']);
    installCapture('w-in');
    const out = await expectTab({ what: 'text', words: 'Ana Marketplace', within: 'waiting on a payment-plan decision' }, { walkId: 'w-in', since: Date.now() });
    expect(out.status).toBe('passed');
  });

  it('passes "no longer listed" while other clients keep the banner, even when the name is elsewhere on the page', async () => {
    document.body.innerHTML = banner(['Maria Garcia']);
    const out = await expectTab({ what: 'text', negated: true, words: 'Ana Marketplace', within: 'waiting on a payment-plan decision' }, { walkId: 'w-in', since: Date.now() });
    expect(out.status).toBe('passed');
  });

  it('fails when the client is still listed, saying what the banner shows', async () => {
    document.body.innerHTML = banner(['Maria Garcia', 'Ana Marketplace']);
    const out = await expectTab({ what: 'text', negated: true, words: 'Ana Marketplace', within: 'waiting on a payment-plan decision' }, { walkId: 'w-in', since: Date.now() });
    expect(out.status).toBe('failed');
    expect(out.error).toContain('still in the "waiting on a payment-plan decision" banner');
  });
});

describe('one entry by its own address (2026-12-01)', () => {
  const banner = (cases: string[]) => `
    <div class="rounded-[2rem] border p-5"><p>2 clients are waiting on a payment-plan decision</p>
      ${cases.map((c) => `<div class="rounded-2xl border"><p>Ana Marketplace</p><a href="/admin/cases/${c}/instalment-request">Answer</a></div>`).join('')}</div>
    <a href="/admin/cases/c-1/instalment-request">Also linked from elsewhere</a>`;

  it('tells this case from the same client\'s other case', async () => {
    document.body.innerHTML = banner(['c-2']);
    installCapture('w-link');
    const gone = await expectTab({ what: 'link_to', negated: true, href: '/admin/cases/c-1/instalment-request', within: 'waiting on a payment-plan decision' }, { walkId: 'w-link', since: Date.now() });
    expect(gone.status).toBe('passed');
    const other = await expectTab({ what: 'link_to', href: '/admin/cases/c-2/instalment-request', within: 'waiting on a payment-plan decision' }, { walkId: 'w-link', since: Date.now() });
    expect(other.status).toBe('passed');
  });

  it('fails while this case is still listed', async () => {
    document.body.innerHTML = banner(['c-1', 'c-2']);
    const out = await expectTab({ what: 'link_to', negated: true, href: '/admin/cases/c-1/instalment-request', within: 'waiting on a payment-plan decision' }, { walkId: 'w-link', since: Date.now() });
    expect(out.status).toBe('failed');
    expect(out.error).toContain('still links to /admin/cases/c-1/instalment-request');
  });
});

describe('a section is found by its heading before the same word in a menu (2026-12-01)', () => {
  it('reads the payment step, not the menu that also says Payment', async () => {
    document.body.innerHTML = `
      <nav><a href="/client/payments">Payment</a></nav>
      <ol><li>Documents</li><li>Payment</li></ol>
      <section class="rounded-[2rem] border"><h2>Payment</h2><p>Your request to pay in instalments was approved</p></section>`;
    installCapture('w-head');
    const out = await expectTab({ what: 'text', words: 'Your request to pay in instalments was approved', within: 'Payment' }, { walkId: 'w-head', since: Date.now() });
    expect(out.status).toBe('passed');
  });
});

describe('the section the words are really in (2026-12-01)', () => {
  it('names it when the walk looked in the wrong one', async () => {
    document.body.innerHTML = `
      <header><h1>Study permit application / Payment</h1></header>
      <div role="region" aria-label="Your instalment request"><p>Your request to pay in instalments was approved.</p></div>`;
    installCapture('w-found');
    const out = await expectTab({ what: 'text', words: 'Your request to pay in instalments was approved', within: 'Payment' }, { walkId: 'w-found', since: Date.now() });
    expect(out.status).toBe('failed');
    expect(out.evidence?.found_in).toBe('Your instalment request');
  }, 30_000);
});

describe('a control that must not be shown (2026-12-02)', () => {
  it('passes when the control is absent and fails, naming it, when it is there', async () => {
    document.body.innerHTML = `<div role="menu"><div role="menuitem">View</div></div>`;
    const gone = await expectTab({ what: 'visible', negated: true, target: ['menuitem', 'Charge now'] }, { walkId: 'w-nv', since: Date.now() });
    expect(gone.status).toBe('passed');

    document.body.innerHTML = `<div role="menu"><div role="menuitem">View</div><div role="menuitem">Charge now</div></div>`;
    const there = await expectTab({ what: 'visible', negated: true, target: ['menuitem', 'Charge now'] }, { walkId: 'w-nv', since: Date.now() });
    expect(there.status).toBe('failed');
    expect(String(there.error)).toContain('menuitem "Charge now"');
  }, 10000);
});

describe('a control that is switched off, then on (2026-12-04)', () => {
  it('reads disabled and aria-disabled, and fails naming the state it found', async () => {
    document.body.innerHTML = `<button disabled>Confirm: Decline for good</button><button aria-disabled="true">Send</button>`;
    expect((await expectTab({ what: 'disabled', target: ['button', 'Confirm: Decline for good'] }, { walkId: 'w-d', since: Date.now() })).status).toBe('passed');
    expect((await expectTab({ what: 'disabled', target: ['button', 'Send'] }, { walkId: 'w-d', since: Date.now() })).status).toBe('passed');

    const wrong = await expectTab({ what: 'enabled', target: ['button', 'Confirm: Decline for good'] }, { walkId: 'w-d', since: Date.now() });
    expect(wrong.status).toBe('failed');
    expect(String(wrong.error)).toContain('is switched off, and it should be switched on');
  }, 30_000);

  it('reads the control once (the runtime settles first), and says what not disabled wanted', async () => {
    document.body.innerHTML = `<button disabled>Confirm: Decline for good</button>`;
    const out = await expectTab({ what: 'disabled', negated: true, target: ['button', 'Confirm: Decline for good'] }, { walkId: 'w-e', since: Date.now() });
    expect(out.status).toBe('failed');
    expect(String(out.error)).toContain('is switched off, and it should be switched on');
  });
});
