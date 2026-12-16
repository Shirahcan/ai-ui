import { beforeEach, describe, expect, it } from 'vitest';

import { LEASE_STALE_MS, claimWalkHere, driveWalkHere, releaseWalk, takeWalkHere, walkTabId } from '../src/qa/walk/tabLease';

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

  it('gives a walk nobody holds yet to the tab that pressed Play', () => {
    asOtherTab(() => claimWalkHere());
    expect(driveWalkHere('w2')).toBe(false);
    expect(asOtherTab(() => driveWalkHere('w2'))).toBe(true);
  });

  it('moves the walk on "Run it here", and frees it when it ends', () => {
    expect(asOtherTab(() => driveWalkHere('w3'))).toBe(true);
    takeWalkHere('w3');
    expect(asOtherTab(() => driveWalkHere('w3'))).toBe(false);
    releaseWalk('w3');
    expect(asOtherTab(() => driveWalkHere('w3'))).toBe(true);
  });
});
