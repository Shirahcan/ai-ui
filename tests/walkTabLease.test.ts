import { beforeEach, describe, expect, it, vi } from 'vitest';

import { LEASE_STALE_MS, TAB_GONE_MS, claimWalkHere, driveWalkHere, releaseWalk, renewWalk, tabAlive, takeWalkHere, walkTabId } from '../src/qa/walk/tabLease';

/** Another tab of the same browser: same localStorage, its own sessionStorage tab id. */
function asOtherTab<T>(fn: () => T): T {
  const mine = walkTabId();
  sessionStorage.setItem('qa-walk-tab', 'other-tab');
  try {
    return fn();
  } finally {
    sessionStorage.setItem('qa-walk-tab', mine);
  }
}

describe('walk tab lease (owner 2026-12-16: one tab drives a walk)', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('keeps one id per tab', () => {
    expect(walkTabId()).toBe(walkTabId());
  });

  it('lets the first tab drive and keeps a second tab of the browser idle', () => {
    expect(driveWalkHere('w1', 1000)).toBe(true);
    expect(asOtherTab(() => driveWalkHere('w1', 2000))).toBe(false);
    expect(driveWalkHere('w1', 3000)).toBe(true);
  });

  it('hands the walk over once its holder has gone quiet', () => {
    expect(driveWalkHere('w1', 1000)).toBe(true);
    expect(asOtherTab(() => driveWalkHere('w1', 1000 + LEASE_STALE_MS + 1))).toBe(true);
    expect(driveWalkHere('w1', 1000 + LEASE_STALE_MS + 2)).toBe(false);
  });

  it('a holder that keeps renewing keeps the walk through a long step, and renewing never steals it', () => {
    // 2026-12-17: the holder renewed only when it polled (120 s apart), so a second tab took steps after 90 s.
    expect(driveWalkHere('w1', 1000)).toBe(true);
    renewWalk('w1', 1000 + LEASE_STALE_MS - 10);
    expect(asOtherTab(() => driveWalkHere('w1', 1000 + LEASE_STALE_MS + 1))).toBe(false);
    // Another tab renewing a walk it does not hold changes nothing.
    asOtherTab(() => renewWalk('w1', 1000 + 3 * LEASE_STALE_MS));
    expect(asOtherTab(() => driveWalkHere('w1', 1000 + 2 * LEASE_STALE_MS))).toBe(true);
  });

  it('gives a walk nobody holds yet to the tab that pressed Play', () => {
    asOtherTab(() => claimWalkHere());
    expect(driveWalkHere('w2')).toBe(false);
    expect(asOtherTab(() => driveWalkHere('w2'))).toBe(true);
  });

  it('a Play press holds the walk while its tab stays open, however long the server steps take', () => {
    // 2026-12-17, the test box: the start's claim aged past 90 s during ~100 s of server steps, and an idle second tab
    // took the `as` step and switched person under the tab that pressed Play.
    asOtherTab(() => tabAlive(1000));
    vi.spyOn(Date, 'now').mockReturnValue(1000);
    asOtherTab(() => claimWalkHere());
    vi.restoreAllMocks();
    asOtherTab(() => tabAlive(1000 + LEASE_STALE_MS));
    expect(driveWalkHere('w4', 1000 + LEASE_STALE_MS + 15_000)).toBe(false);
    // Once that tab is closed (it stops beating), the walk is free.
    expect(driveWalkHere('w4', 1000 + LEASE_STALE_MS + TAB_GONE_MS + 1)).toBe(true);
  });

  it('a holder whose tab is still open keeps the walk even when a renewal was missed', () => {
    expect(driveWalkHere('w5', 1000)).toBe(true);
    tabAlive(1000 + LEASE_STALE_MS);
    expect(asOtherTab(() => driveWalkHere('w5', 1000 + LEASE_STALE_MS + 5))).toBe(false);
  });

  it("a new tab drops the marks tabs and walks left on other days, and keeps today's", () => {
    const day = 24 * 60 * 60 * 1000;
    asOtherTab(() => tabAlive(1000));
    asOtherTab(() => driveWalkHere('old', 1000));
    localStorage.setItem('qa-walk-tab-alive:today', JSON.stringify({ tab: 'today', at: day }));
    localStorage.setItem('something-else', 'kept');

    tabAlive(day + 2000);

    expect(Object.keys(localStorage).sort()).toEqual(['qa-walk-tab-alive:today', `qa-walk-tab-alive:${walkTabId()}`, 'something-else'].sort());
  });

  it('moves the walk on "Run it here", and frees it when it ends', () => {
    expect(asOtherTab(() => driveWalkHere('w3'))).toBe(true);
    takeWalkHere('w3');
    expect(asOtherTab(() => driveWalkHere('w3'))).toBe(false);
    releaseWalk('w3');
    expect(asOtherTab(() => driveWalkHere('w3'))).toBe(true);
  });
});
