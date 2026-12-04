import { afterEach, describe, expect, it, vi } from 'vitest';
import { highlight } from '../src/qa/walk/demo';

/**
 * The demo's ring (2026-12-04: it missed a modal's text box). The ring finds its element lazily, so a field in a dialog
 * that opens after the ring was drawn is still ringed, and an open dialog's element wins over a same-named one behind it.
 */
describe('highlight', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    vi.useRealTimers();
  });

  function sized(el: Element, top: number): void {
    el.getBoundingClientRect = () => ({ left: 10, top, width: 200, height: 30, right: 210, bottom: top + 30, x: 10, y: top, toJSON: () => ({}) }) as DOMRect;
    (el as HTMLElement).scrollIntoView = () => undefined;
  }

  it('rings a field that only appears once its dialog opens', () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<main><button>Request a plan</button></main>';
    const done = highlight(['textbox', 'Reason']);
    const ring = document.querySelector<HTMLElement>('[data-demo-highlight]')!;
    expect(ring.style.display).toBe('none');

    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.innerHTML = '<label for="r">Reason</label><textarea id="r"></textarea>';
    document.body.appendChild(dialog);
    sized(dialog.querySelector('textarea')!, 300);
    vi.advanceTimersByTime(300);

    expect(ring.style.display).toBe('');
    expect(ring.style.top).toBe('294px');
    done();
    expect(document.querySelector('[data-demo-highlight]')).toBeNull();
  });

  it('moves to the open dialog when the same name is also behind it', () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<main><button id="behind">Send request</button></main>';
    sized(document.getElementById('behind')!, 100);
    const done = highlight(['button', 'Send request']);
    const ring = document.querySelector<HTMLElement>('[data-demo-highlight]')!;
    expect(ring.style.top).toBe('94px');

    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.innerHTML = '<button id="front">Send request</button>';
    document.body.appendChild(dialog);
    sized(document.getElementById('front')!, 500);
    vi.advanceTimersByTime(300);

    expect(ring.style.top).toBe('494px');
    done();
  });
});
