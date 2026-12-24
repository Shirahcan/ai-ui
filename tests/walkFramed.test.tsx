import { render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WalkAdapter } from '../src/qa/walk/types';
import { framedByOwnPage } from '../src/qa/walk/tabLease';
import { WalkRuntime } from '../src/qa/walk/WalkRuntime';

/**
 * Portify 2026-12-24, operations.website#admin-creates-a-page-and-marks-it-ready: the page preview shows a page of the
 * product in a frame. The frame shares the tab's sessionStorage, so a second runtime started in it and moved the walk's
 * last action past the click, and the walk said the page had sent nothing.
 */
const own = { location: { origin: 'https://a.test' } };
const framedIn = (parent: unknown) => ({ ...own, parent }) as unknown as Window;

afterEach(() => vi.restoreAllMocks());

describe('a page in a frame of its own product never drives a walk', () => {
  it('knows a frame of its own product from the page itself and from a frame on another site', () => {
    expect(framedByOwnPage()).toBe(false);
    expect(framedByOwnPage(framedIn({ location: { origin: 'https://a.test' } }))).toBe(true);
    const other = { get location(): never { throw new DOMException('cross-origin', 'SecurityError'); } };
    expect(framedByOwnPage(framedIn(other))).toBe(false);
  });

  it('asks for no walk when framed, and asks when it is the page', async () => {
    const live = vi.fn(async () => ({ walk: null, writing: null }));
    const adapter = new Proxy({ live } as unknown as WalkAdapter, { get: (t, k) => (k in t ? t[k as keyof WalkAdapter] : k === 'live' ? live : undefined) });
    const parent = vi.spyOn(window, 'parent', 'get').mockReturnValue({ location: { origin: window.location.origin } } as unknown as Window);
    const framed = render(<WalkRuntime adapter={adapter} />);
    await new Promise((r) => setTimeout(r, 50));
    expect(live).not.toHaveBeenCalled();
    framed.unmount();
    parent.mockRestore();
    render(<WalkRuntime adapter={adapter} />);
    await vi.waitFor(() => expect(live).toHaveBeenCalled());
  });
});
