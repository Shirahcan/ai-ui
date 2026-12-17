import { afterEach, describe, expect, it } from 'vitest';
import { KEPT_EARLY_MS, keptShapedWalk, networkOwner, setNetwork } from '../src/qa/walk/network';

/**
 * 2026-12-17 (Portify, tester Lanre): after a full page load the runtime took the walk up only after its own read, so
 * the page's first requests went out normally and `network offline` / `slow` page checks never saw their error or
 * loading state. A recent kept slow / offline mode now names the walk to shape the page from its first request.
 */
describe('keptShapedWalk', () => {
  afterEach(() => {
    sessionStorage.clear();
    networkOwner(null);
  });

  it('names the walk whose recent offline or slow mode is kept', () => {
    networkOwner('walk-1');
    setNetwork({ mode: 'offline' });
    expect(keptShapedWalk()).toBe('walk-1');

    setNetwork({ mode: 'slow', ms: 5000 });
    expect(keptShapedWalk()).toBe('walk-1');
  });

  it('a normal connection, an old mode, or one kept before it was timed shapes nothing', () => {
    networkOwner('walk-1');
    setNetwork({ mode: 'offline' });
    expect(keptShapedWalk(Date.now() + KEPT_EARLY_MS + 1)).toBeNull();

    setNetwork({ mode: 'normal' });
    expect(keptShapedWalk()).toBeNull();

    sessionStorage.setItem('walk-network', JSON.stringify({ mode: 'offline', walk: 'walk-1' }));
    expect(keptShapedWalk()).toBeNull();
  });
});
