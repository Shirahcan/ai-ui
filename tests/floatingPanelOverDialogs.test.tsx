import * as React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { createPortal } from 'react-dom';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FloatingPanel } from '../src/components/FloatingPanel';

afterEach(cleanup);

/** The real Radix dialog, as the products use it, with the card drawn over it the way the walk runtime draws it. */
function Page({ onOpenChange, onCopy }: { onOpenChange(open: boolean): void; onCopy(): void }) {
  return (
    <>
      <Dialog.Root open onOpenChange={onOpenChange}>
        <Dialog.Portal>
          <Dialog.Overlay data-testid="backdrop" />
          <Dialog.Content aria-describedby={undefined}>
            <Dialog.Title>Request instalments</Dialog.Title>
            <input aria-label="Reason" />
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      {createPortal(
        <FloatingPanel id="walk" label="The walk" className="w-80" strip="Your test">
          <button type="button" onClick={onCopy}>Copy</button>
          <textarea aria-label="What happened" />
        </FloatingPanel>,
        document.body,
      )}
    </>
  );
}

/** A press the way a browser sends it: Radix listens for the pointerdown on `document`. */
function press(el: Element) {
  fireEvent.pointerDown(el, { button: 0, pointerType: 'mouse' });
  fireEvent.mouseDown(el, { button: 0 });
  fireEvent.click(el);
}

// Portify owner 2026-12-22: "the copy and use buttons don't work as expected for modal - clicking them closes the modal".
describe('a floating card over an open modal', () => {
  async function open() {
    const onOpenChange = vi.fn();
    const onCopy = vi.fn();
    render(<Page onOpenChange={onOpenChange} onCopy={onCopy} />);
    // Radix starts listening for outside presses a tick after it opens.
    await act(() => new Promise((r) => setTimeout(r, 20)));
    return { onOpenChange, onCopy };
  }

  it('takes a press on the card without closing the modal', async () => {
    const { onOpenChange, onCopy } = await open();
    // The modal switches presses off for all of <body>; the card keeps its own.
    expect(document.body.style.pointerEvents).toBe('none');
    const copy = screen.getByText('Copy');
    expect((copy.parentElement as HTMLElement).style.pointerEvents).toBe('auto');

    press(copy);
    expect(onCopy).toHaveBeenCalledTimes(1);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('keeps the caret in a field on the card, instead of the modal pulling it back', async () => {
    const { onOpenChange } = await open();
    const box = screen.getByLabelText('What happened', { selector: 'textarea' });
    act(() => box.focus());
    expect(document.activeElement).toBe(box);
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('still lets a press on the backdrop close the modal', async () => {
    const { onOpenChange } = await open();
    press(screen.getByTestId('backdrop'));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });
});
