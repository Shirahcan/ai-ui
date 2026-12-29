import { describe, expect, it } from 'vitest';
import { effectiveWhat, expectTab, negate } from '../src/qa/walk/expect';
import { installCapture } from '../src/qa/walk/capture';

/** qa-kit 0.39.0 (owner 2026-12-06): one negation for every tab check, `expect not <check>`. */
describe('expect not <check>', () => {
  it('names every negated check not_<what>: no check has its own negative any more (plan walk-sync-journal 04a)', () => {
    expect(effectiveWhat({ what: 'text', negated: true })).toBe('not_text');
    expect(effectiveWhat({ what: 'console_errors', negated: true })).toBe('not_console_errors');
    expect(effectiveWhat({ what: 'disabled', negated: true })).toBe('not_disabled');
    expect(effectiveWhat({ what: 'enabled', negated: true })).toBe('not_enabled');
    expect(effectiveWhat({ what: 'toast', negated: true })).toBe('not_toast');
    expect(effectiveWhat({ what: 'text' })).toBe('text');
  });

  it('reads a state check once and flips it: words still there fail at once, never after a wait', async () => {
    document.body.innerHTML = '<main><p>Saving</p></main>';
    setTimeout(() => (document.body.innerHTML = '<main><p>Saved</p></main>'), 300);
    const started = Date.now();
    const out = await expectTab({ what: 'text', words: 'Saving', negated: true }, { walkId: 'w-once', since: Date.now() });
    expect(out.status).toBe('failed');
    expect(out.error).toBe('"Saving" is on the page, and it should not be.');
    expect(out.evidence).toMatchObject({ negated: true });
    expect(Date.now() - started).toBeLessThan(200);
  });

  it('reads only what is drawn: not the scripts Next writes into the body, nor a part that is hidden', async () => {
    document.body.innerHTML = '<main><p>Paid by Ama</p></main><script type="application/json">["$","p",null,"Paid in full"]</script><div style="display:none">Paid twice</div>';
    const at = { walkId: 'w-drawn', since: Date.now() };
    expect((await expectTab({ what: 'text', words: '$', negated: true }, at)).status).toBe('passed');
    expect((await expectTab({ what: 'text', words: 'Paid in full', negated: true }, at)).status).toBe('passed');
    expect((await expectTab({ what: 'text', words: 'Paid twice', negated: true }, at)).status).toBe('passed');
    expect((await expectTab({ what: 'text', words: 'Paid by Ama' }, at)).status).toBe('passed');
  });

  it('never passes not disabled on a control that is not there', async () => {
    document.body.innerHTML = '<main><button>Save</button></main>';
    const out = await expectTab({ what: 'disabled', target: ['button', 'Send'], negated: true }, { walkId: 'w-gone', since: Date.now() });
    expect(out.status).toBe('failed');
  });

  it('says what happened when a negated event check fails', async () => {
    installCapture('w-dirty');
    console.error('Boom');
    const out = await expectTab({ what: 'console_errors', negated: true }, { walkId: 'w-dirty', since: Date.now() });
    expect(out.status).toBe('failed');
    expect(out.error).toContain('The console has 1 error(s): Boom');
  });

  it('passes not text when the words are absent and fails when they are there', async () => {
    document.body.innerHTML = '<main><p>Balance due</p></main>';
    installCapture('w-not');
    const ctx = { walkId: 'w-not', since: Date.now() };
    expect((await expectTab({ what: 'text', words: 'Paid in full', negated: true }, ctx)).status).toBe('passed');
    const there = await expectTab({ what: 'text', words: 'Balance due', negated: true }, ctx);
    expect(there.status).toBe('failed');
  }, 10_000);

  it('reads not disabled as a control that is there and switched on', async () => {
    document.body.innerHTML = '<main><button>Save</button><button disabled>Send</button></main>';
    installCapture('w-btn');
    const ctx = { walkId: 'w-btn', since: Date.now() };
    expect((await expectTab({ what: 'disabled', target: ['button', 'Save'], negated: true }, ctx)).status).toBe('passed');
    expect((await expectTab({ what: 'enabled', target: ['button', 'Send'], negated: true }, ctx)).status).toBe('passed');
  }, 30_000);

  it('passes not console_errors on a clean console', async () => {
    installCapture('w-clean');
    expect((await expectTab({ what: 'console_errors', negated: true }, { walkId: 'w-clean', since: Date.now() })).status).toBe('passed');
  });

  it('never turns a check that could not run into a pass', () => {
    expect(negate({ status: 'not_checked', evidence: { why: 'server' } }).status).toBe('not_checked');
    expect(negate({ status: 'passed', evidence: {} }).status).toBe('failed');
    expect(negate({ status: 'failed', evidence: {}, error: 'x' })).toMatchObject({ status: 'passed', evidence: { as_expected: 'x' } });
  });
});
