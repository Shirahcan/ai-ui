import { afterEach, describe, expect, it } from 'vitest';
import { screenWords } from '../src/qa/walk/screen';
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
});
