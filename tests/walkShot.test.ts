import { describe, expect, it, vi } from 'vitest';

/**
 * The step picture is of the viewport, so what lies wholly below it is never cloned (2026-12-12: cloning a 390-card
 * finance list froze the tab for ~55 s and failed the next step's settle).
 */
const SVG = `data:image/svg+xml;charset=utf-8,${encodeURIComponent('<svg><foreignObject><body>Pay</body></foreignObject></svg>')}`;
const toSvg = vi.fn(async (_node: unknown, _options: { filter: (n: Node) => boolean }) => SVG);
vi.mock('html-to-image', () => ({ toSvg: (node: unknown, options: { filter: (n: Node) => boolean }) => toSvg(node, options) }));

// jsdom neither decodes nor draws: what is drawn is all this file asks about.
const drawImage = vi.fn((_image: HTMLImageElement) => undefined);
HTMLImageElement.prototype.decode = async () => undefined;
HTMLCanvasElement.prototype.getContext = (() => ({ fillRect: () => undefined, drawImage })) as never;
HTMLCanvasElement.prototype.toBlob = (done) => done(new Blob(['jpeg'], { type: 'image/jpeg' }));

function placed(el: HTMLElement, top: number, height: number): HTMLElement {
  el.getBoundingClientRect = () => ({ top, bottom: top + height, height, left: 0, right: 100, width: 100, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
  return el;
}

describe('walk step picture', () => {
  it('leaves out what lies wholly below the viewport, and keeps what is on it or spans the fold', async () => {
    const { shoot } = await import('../src/qa/walk/shot');
    const height = window.innerHeight;
    const onScreen = placed(document.createElement('div'), 10, 50);
    const spanning = placed(document.createElement('div'), height - 20, 400);
    const below = placed(document.createElement('div'), height + 5, 300);
    const empty = placed(document.createElement('div'), height + 5, 0); // no box of its own: its children may still show
    const overlay = placed(document.createElement('div'), 10, 50);
    overlay.setAttribute('data-walk-overlay', '');
    document.body.append(onScreen, spanning, below, empty, overlay);

    expect(await shoot()).not.toBeNull();
    // The copy is laid out a fraction off, and drew a sideways scrollbar the page never had.
    expect(decodeURIComponent(drawImage.mock.calls[0]![0].src)).toContain('<svg><style>*{scrollbar-width:none!important}</style><foreignObject>');
    const filter = toSvg.mock.calls[0]![1].filter;
    expect(filter(onScreen)).toBe(true);
    expect(filter(spanning)).toBe(true);
    expect(filter(empty)).toBe(true);
    expect(filter(below)).toBe(false);
    expect(filter(overlay)).toBe(false);
    expect(filter(document.createTextNode('words'))).toBe(true);
    // Next's images differ only in their query: without this each was drawn as the first one read.
    expect(toSvg.mock.calls[0]![1]).toMatchObject({ includeQueryParams: true });
  });
});
