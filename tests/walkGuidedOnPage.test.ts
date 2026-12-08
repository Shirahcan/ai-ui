import { afterEach, describe, expect, it, vi } from 'vitest';
import { learnLanding, noteJump, onPage } from '../src/qa/walk/guided';

/** The tab's address, as the card reads it. */
function at(address: string): void {
  window.history.replaceState(null, '', address);
}

describe('the guided card knows which page the tester is on (test box 2026-12-08)', () => {
  afterEach(() => {
    window.sessionStorage.clear();
    vi.useRealTimers();
    at('/');
  });

  it('matches the address, ignoring a trailing slash', () => {
    at('/admin/people/directory/');
    expect(onPage('/admin/people/directory')).toBe(true);
    expect(onPage('/admin/people')).toBe(false);
  });

  it('a query the item names must match: another case is not this page', () => {
    at('/client/messages?caseId=B');
    expect(onPage('/client/messages?caseId=A')).toBe(false);
    at('/client/messages?caseId=A&tab=x');
    expect(onPage('/client/messages?caseId=A')).toBe(true);
  });

  it('a page that redirects on arrival is learnt as the item page', () => {
    noteJump('/consultant/cases/c1/notes');
    at('/consultant/cases/c1');
    learnLanding();
    expect(onPage('/consultant/cases/c1/notes')).toBe(true);
    at('/consultant/cases/c2');
    expect(onPage('/consultant/cases/c1/notes')).toBe(false);
  });

  it('moving on long after a Jump is the tester, not a redirect', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T12:00:00Z'));
    noteJump('/consultant/cases/c1/notes');
    vi.setSystemTime(new Date('2026-12-08T12:01:00Z'));
    at('/consultant/dashboard');
    learnLanding();
    expect(onPage('/consultant/cases/c1/notes')).toBe(false);
  });
});
