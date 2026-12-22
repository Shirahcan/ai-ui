/**
 * A floating card that keeps working while the product has a modal dialog open (Portify owner 2026-12-22: "the copy and
 * use buttons don't work as expected for modal - clicking them closes the modal").
 *
 * A modal dialog (Radix, which every product uses) claims the whole page: `pointer-events: none` on <body>, so a press
 * on the card fell THROUGH it onto the dialog's backdrop; a press or focus outside dismisses it; its focus trap pulls the
 * caret back (no comment could be typed on the card); and its scroll lock swallows the wheel. The card is a tool laid
 * over the page, never "outside the dialog", so:
 *
 *  - the card sets `pointer-events: auto` itself (FloatingPanel's style), and
 *  - these events stop at <html>, one hop before `document`, where the dialog listens. React has already delivered them
 *    by then: the card is a portal into <body>, and React handles a portal's events on its container.
 *
 * Focus LEAVING a dialog's own field for the card is stopped the same way, only when it does go to the card.
 */
import * as React from 'react';

const DIALOG = '[role="dialog"], [role="alertdialog"]';

export function useWorksOverDialogs(box: React.RefObject<HTMLElement | null>): void {
  React.useEffect(() => {
    const html = document.documentElement;
    const inCard = (node: EventTarget | null) => node instanceof Node && box.current?.contains(node) === true;
    const onCard = (e: Event) => {
      if (inCard(e.target)) e.stopPropagation();
    };
    const onLeave = (e: FocusEvent) => {
      if (inCard(e.target) || (inCard(e.relatedTarget) && (e.target as Element | null)?.closest?.(DIALOG))) e.stopPropagation();
    };
    const kinds = ['pointerdown', 'mousedown', 'touchstart', 'focusin', 'wheel', 'touchmove'] as const;
    // Passive: these only stop the event travelling on, they never cancel it.
    kinds.forEach((k) => html.addEventListener(k, onCard, { passive: true }));
    html.addEventListener('focusout', onLeave);
    return () => {
      kinds.forEach((k) => html.removeEventListener(k, onCard));
      html.removeEventListener('focusout', onLeave);
    };
  }, [box]);
}
