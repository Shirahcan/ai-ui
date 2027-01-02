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

  it('hides the ring on a button a modal dialog now covers, but not under a popover', () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<main id="page"><button id="open">Request a plan</button></main>';
    sized(document.getElementById('open')!, 100);
    const done = highlight(['button', 'Request a plan']);
    const ring = document.querySelector<HTMLElement>('[data-demo-highlight]')!;
    expect(ring.style.display).toBe('');

    // A popover (role=dialog, page NOT hidden): the button is still in view, so it stays ringed.
    const pop = document.createElement('div');
    pop.setAttribute('role', 'dialog');
    pop.innerHTML = '<p>Tip</p>';
    document.body.appendChild(pop);
    vi.advanceTimersByTime(300);
    expect(ring.style.display).toBe('');

    // A modal (Radix hides the rest of the page): the button is under the overlay, so the ring goes.
    document.getElementById('page')!.setAttribute('aria-hidden', 'true');
    vi.advanceTimersByTime(300);
    expect(ring.style.display).toBe('none');
    done();
  });

  it('hides the ring on a button a plain overlay div now covers (no role, no aria-hidden), and ignores its own chrome', () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<main><button id="open">Request a plan</button></main><div data-demo-bar=""><p>caption</p></div>';
    const button = document.getElementById('open')!;
    sized(button, 100);
    const bar = document.querySelector('[data-demo-bar] p')!;
    let onTop: Element[] = [bar, button];
    Object.defineProperty(document, 'elementsFromPoint', { configurable: true, value: () => onTop });
    try {
      const done = highlight(['button', 'Request a plan']);
      const ring = document.querySelector<HTMLElement>('[data-demo-highlight]')!;
      // The demo bar over it is the demo's own chrome: still ringed.
      expect(ring.style.display).toBe('');

      const overlay = document.createElement('div');
      overlay.className = 'fixed inset-0';
      document.body.appendChild(overlay);
      onTop = [overlay, button];
      vi.advanceTimersByTime(300);
      expect(ring.style.display).toBe('none');
      done();
    } finally {
      delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
    }
  });

  it('scrolls to and rings what a phone\'s bottom bar hides: a bar is not a pop-up', () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<main><button id="open">Everybody has signed</button></main><nav style="position:fixed"><a id="home">Home</a></nav>';
    const button = document.getElementById('open')!;
    sized(button, 700);
    const nav = document.querySelector('nav')!;
    nav.getBoundingClientRect = () => ({ top: window.innerHeight - 64, bottom: window.innerHeight, left: 0, right: 390, width: 390, height: 64, x: 0, y: 0, toJSON: () => ({}) });
    const scrolled = vi.fn();
    button.scrollIntoView = scrolled;
    Object.defineProperty(document, 'elementsFromPoint', { configurable: true, value: () => [document.getElementById('home')!, nav, button] });
    try {
      const done = highlight(['button', 'Everybody has signed']);
      expect(scrolled).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
      expect(document.querySelector<HTMLElement>('[data-demo-highlight]')!.style.display).toBe('');
      done();
    } finally {
      delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
    }
  });

  it('scrolls to and rings what a second bar hides, one that rests on the phone\'s bottom menu', () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<main><input id="number" aria-label="Application number"></main><div id="bar" style="position:sticky"><button id="back">Back</button></div>';
    const number = document.getElementById('number')!;
    sized(number, 700);
    const bar = document.getElementById('bar')!;
    const at = (bottom: number, width: number) => {
      bar.getBoundingClientRect = () => ({ top: bottom - 50, bottom, left: 0, right: width, width, height: 50, x: 0, y: 0, toJSON: () => ({}) });
    };
    const scrolled = vi.fn();
    number.scrollIntoView = scrolled;
    Object.defineProperty(document, 'elementsFromPoint', { configurable: true, value: () => [document.getElementById('back')!, bar, number] });
    try {
      at(window.innerHeight - 64, window.innerWidth);
      highlight(['textbox', 'Application number'])();
      expect(scrolled).toHaveBeenCalledTimes(1);
      // A small window there, or a wide one in the middle of the page, does cover it.
      at(window.innerHeight - 64, window.innerWidth / 4);
      highlight(['textbox', 'Application number'])();
      at(window.innerHeight / 2, window.innerWidth);
      highlight(['textbox', 'Application number'])();
      expect(scrolled).toHaveBeenCalledTimes(1);
    } finally {
      delete (document as { elementsFromPoint?: unknown }).elementsFromPoint;
    }
  });

  it('brings in what its first scroll never reached, and twice at most', () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<main><button id="far">How hard Porter may be</button></main>';
    const far = document.getElementById('far')!;
    sized(far, 3000);
    const scrolled = vi.fn();
    far.scrollIntoView = scrolled;
    const done = highlight(['button', 'How hard Porter may be']);
    expect(scrolled).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    expect(scrolled).toHaveBeenLastCalledWith({ block: 'center', behavior: 'auto' });
    vi.advanceTimersByTime(5000);
    expect(scrolled).toHaveBeenCalledTimes(3);
    done();

    // On the page already: its one scroll is all it gets.
    sized(far, 300);
    far.scrollIntoView = scrolled;
    scrolled.mockClear();
    const again = highlight(['button', 'How hard Porter may be']);
    vi.advanceTimersByTime(3000);
    expect(scrolled).toHaveBeenCalledTimes(1);
    again();
  });

  it('never pulls the page back to an older ring while a newer one stands', () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<main><button id="old">Marriage Certificate</button><button id="new">How hard Porter may be</button></main>';
    const older = document.getElementById('old')!;
    const newer = document.getElementById('new')!;
    sized(older, 300);
    sized(newer, 3000);
    const back = vi.fn();
    const on = vi.fn();
    older.scrollIntoView = back;
    newer.scrollIntoView = on;
    const first = highlight(['button', 'Marriage Certificate']);
    const second = highlight(['button', 'How hard Porter may be']);
    expect(back).toHaveBeenCalledTimes(1);

    // The page went to the newer one, which leaves the older one out of sight.
    sized(older, -2000);
    sized(newer, 300);
    older.scrollIntoView = back;
    newer.scrollIntoView = on;
    vi.advanceTimersByTime(5000);
    expect(back).toHaveBeenCalledTimes(1);
    expect(on).toHaveBeenCalledTimes(1);
    second();
    first();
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

  it('follows its button when the page draws it again, and never a longer-named one after it is gone', () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<main><button id="a">Continue</button></main>';
    sized(document.getElementById('a')!, 100);
    const done = highlight(['button', 'Continue']);
    const ring = document.querySelector<HTMLElement>('[data-demo-highlight]')!;

    // The same button, drawn again somewhere else: still ringed.
    document.querySelector('main')!.innerHTML = '<button id="b">Continue</button>';
    sized(document.getElementById('b')!, 200);
    vi.advanceTimersByTime(300);
    expect(ring.style.display).toBe('');
    expect(ring.style.top).toBe('194px');

    // The press moved the page on: "Continue later" is another button.
    document.querySelector('main')!.innerHTML = '<button id="c">Continue later</button>';
    sized(document.getElementById('c')!, 300);
    vi.advanceTimersByTime(300);
    expect(ring.style.display).toBe('none');
    done();
  });
});
