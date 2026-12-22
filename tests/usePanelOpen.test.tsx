import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { usePanelOpen, type PanelOpenSync } from '../src/usePanelOpen';

/**
 * The panel's open state on the ACCOUNT (1.173.0). Owner 2026-12-22: switching accounts or impersonating must not carry
 * one account's open panel to another; guests keep the per-device state; a change follows the person's other sessions
 * through the product's web push.
 */
function fakeSync(saved: boolean | null) {
  let listener: ((open: boolean, origin: string | null) => void) | null = null;
  const sync: PanelOpenSync & { push: (open: boolean, origin: string | null) => void } = {
    load: vi.fn(async () => saved),
    save: vi.fn(async () => undefined),
    subscribe: vi.fn((on) => {
      listener = on;
      return () => {
        listener = null;
      };
    }),
    push: (open, origin) => listener?.(open, origin),
  };

  return sync;
}

describe('usePanelOpen', () => {
  beforeEach(() => window.localStorage.clear());

  it('keeps a guest on this device, as before', () => {
    window.localStorage.setItem('p.open', '1');
    const { result } = renderHook(() => usePanelOpen({ deviceKey: 'p.open' }));

    expect(result.current[0]).toBe(true);
    act(() => result.current[1](false));
    expect(window.localStorage.getItem('p.open')).toBeNull();
  });

  it('never shows one account the panel another left open on this device', () => {
    const { result, rerender } = renderHook(({ id }) => usePanelOpen({ deviceKey: 'p.open', accountId: id }), {
      initialProps: { id: 'alice' },
    });
    act(() => result.current[1](true));
    expect(result.current[0]).toBe(true);

    rerender({ id: 'bob' });
    expect(result.current[0]).toBe(false);

    rerender({ id: 'alice' });
    expect(result.current[0]).toBe(true);
  });

  it('takes the account state, saves a change with this session as its origin, and follows other sessions', async () => {
    const sync = fakeSync(true);
    const { result } = renderHook(() => usePanelOpen({ deviceKey: 'p.open', accountId: 'alice', sync }));

    await waitFor(() => expect(result.current[0]).toBe(true));

    act(() => result.current[1](false));
    expect(sync.save).toHaveBeenCalledWith(false, expect.any(String));
    const origin = String((sync.save as ReturnType<typeof vi.fn>).mock.calls[0]?.[1]);

    act(() => sync.push(true, 'another-tab'));
    expect(result.current[0]).toBe(true);

    act(() => sync.push(false, origin));
    expect(result.current[0]).toBe(true);
  });

  it('a guest never calls the account store', () => {
    const sync = fakeSync(true);
    renderHook(() => usePanelOpen({ deviceKey: 'p.open', accountId: null, sync }));

    expect(sync.load).not.toHaveBeenCalled();
    expect(sync.subscribe).not.toHaveBeenCalled();
  });
});
