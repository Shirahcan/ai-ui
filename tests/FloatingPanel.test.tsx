import * as React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { FloatingPanel, clampSpot } from '../src/components/FloatingPanel';

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

const card = (extra: Partial<React.ComponentProps<typeof FloatingPanel>> = {}) => (
  <FloatingPanel id="t" label="The walk" className="w-80" strip="Your test: paying" {...extra}>
    <p>Step 2 of 5</p>
  </FloatingPanel>
);

describe('FloatingPanel (owner 2026-12-08: fold into a strip, move like the chat panel)', () => {
  it('folds into a strip that still says what is happening, and opens again', () => {
    render(card());
    expect(screen.getByText('Step 2 of 5')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Fold The walk into a strip' }));
    expect(screen.queryByText('Step 2 of 5')).toBeNull();
    expect(screen.getByRole('group', { name: 'The walk' }).textContent).toContain('Your test: paying');
    fireEvent.click(screen.getByRole('button', { name: 'Open The walk' }));
    expect(screen.getByText('Step 2 of 5')).toBeTruthy();
  });

  it('keeps the fold for this tab, so a reload mid-walk stays folded', () => {
    const first = render(card());
    fireEvent.click(screen.getByRole('button', { name: 'Fold The walk into a strip' }));
    first.unmount();
    render(card());
    expect(screen.queryByText('Step 2 of 5')).toBeNull();
  });

  it('moves with the arrow keys on its grip, keeps the spot, and double-click puts it back', () => {
    const first = render(card());
    const box = screen.getByText('Step 2 of 5').parentElement!;
    expect(box.className).toContain('left-4');
    fireEvent.keyDown(screen.getByRole('button', { name: 'Move The walk' }), { key: 'ArrowRight' });
    expect(box.style.left).not.toBe('');
    expect(box.className).not.toContain('left-4');
    first.unmount();

    render(card());
    const again = screen.getByText('Step 2 of 5').parentElement!;
    expect(again.style.left).not.toBe('');
    fireEvent.doubleClick(screen.getByRole('button', { name: 'Move The walk' }));
    expect(again.style.left).toBe('');
    expect(again.className).toContain('left-4');
  });

  it('a controlled fold follows its owner', () => {
    const { rerender } = render(card({ collapsed: false }));
    expect(screen.getByText('Step 2 of 5')).toBeTruthy();
    rerender(card({ collapsed: true }));
    expect(screen.queryByText('Step 2 of 5')).toBeNull();
  });

  it('never leaves a card off a smaller window', () => {
    expect(clampSpot({ left: 3000, bottom: 2000 }, { width: 800, height: 600 })).toEqual({ left: 632, bottom: 544 });
    expect(clampSpot({ left: -50, bottom: -10 }, { width: 800, height: 600 })).toEqual({ left: 8, bottom: 8 });
    expect(clampSpot({ left: 700, bottom: 100 }, { width: 800, height: 600 }, { width: 380, height: 300 })).toEqual({ left: 412, bottom: 100 });
  });
});
