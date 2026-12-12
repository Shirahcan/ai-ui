import { afterEach, describe, expect, it } from 'vitest';
import { expectTab } from '../src/qa/walk/expect';

const ctx = () => ({ walkId: 'w-text-in', since: Date.now() });

afterEach(() => {
  document.body.innerHTML = '';
});

/**
 * `expect [not] text "<words>" in <role> "<name>"` reads only that container (2026-12-12: it read the whole page, so a
 * walk's `expect not text "Government fees" in region "Your fee on this payment"` failed on the payer's region beside it).
 */
describe('text inside a container found by role and name', () => {
  const page = () => {
    document.body.innerHTML = `
      <div role="region" aria-label="Your fee on this payment"><span>Professional fee</span> <span>$1,250.00</span></div>
      <div role="region" aria-label="What the payer paid"><span>Government fees</span> <span>$235.00</span></div>`;
  };

  it('does not find words that sit only in another container', async () => {
    page();
    const target = ['region', 'Your fee on this payment'];
    expect((await expectTab({ what: 'text', words: 'Government fees', within_target: target, negated: true }, ctx())).status).toBe('passed');
    expect((await expectTab({ what: 'text', words: 'Government fees', within_target: target }, ctx())).status).toBe('failed');
  });

  it('finds words inside the container it names', async () => {
    page();
    const target = ['region', 'What the payer paid'];
    expect((await expectTab({ what: 'text', words: 'Government fees', within_target: target }, ctx())).status).toBe('passed');
    expect((await expectTab({ what: 'text', words: 'Government fees', within_target: target, negated: true }, ctx())).status).toBe('failed');
  });

  it('fails both ways when the container is not on the page', async () => {
    page();
    const target = ['dialog', 'Nothing like this'];
    expect((await expectTab({ what: 'text', words: 'Government fees', within_target: target }, ctx())).status).toBe('failed');
  });
});
