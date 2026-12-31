/** Logos and pictures on a document (Portify plan pictures-on-documents-2026-12-30). A page is drawn at twice its size in points. */
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { alignment, looksSoft, onLike, pagesOf, readingOrder, usePhotoFrame, usePictureEditor, type FoundPicture, type PictureEditor, type PictureFile } from '../src/fillable';
import { aligned, dotsPerInch, inBox, samePlace, scaled, widened } from '../src/fillable/pictures';
import { cropOf } from '../src/fillable/usePhotoFrame';

const PAGE = { width: 600, height: 800 };
const LOGO: PictureFile = { ref: 'f:1', sha256: 'a'.repeat(64), name: 'Our logo', width: 600, height: 200 };
const FOUND: FoundPicture = { id: 'p1', page: 0, pages: [0, 1, 2], rect: [40, 30, 190, 80], how: 'image', width: 300, height: 100 };

class Pointer extends MouseEvent {
  readonly pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
  }
}
window.PointerEvent ??= Pointer as never;

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('sizes and places', () => {
  it('is pulled by a corner without ever stretching or leaving the page', () => {
    expect(scaled([100, 100, 250, 150], 'se', 150, 0, PAGE)).toEqual([100, 100, 400, 200]);
    expect(scaled([100, 100, 250, 150], 'nw', -30, 0, PAGE)).toEqual([70, 90, 250, 150]);
    expect(scaled([100, 100, 250, 150], 'se', 9000, 9000, PAGE)).toEqual([100, 100, 600, 266.67]);
    expect(scaled([100, 100, 250, 150], 'se', -9000, -9000, PAGE)).toEqual([100, 100, 118, 106]);
    expect(widened([500, 100, 590, 130], 300, PAGE)).toEqual([300, 100, 600, 200]);
  });
  it('stands left, in the middle or right, and says which', () => {
    const at = aligned([100, 30, 250, 80], 'right', PAGE);
    expect(at).toEqual([414, 30, 564, 80]);
    expect([alignment(at, PAGE), alignment([100, 30, 250, 80], PAGE), alignment(aligned(at, 'centre', PAGE), PAGE)]).toEqual(['right', null, 'centre']);
  });
  it('keeps its distance from the edge it is near on a page of another shape', () => {
    const wide = { width: 800, height: 600 };
    expect(samePlace([500, 740, 580, 780], PAGE, wide)).toEqual([700, 540, 780, 580]);
    expect(samePlace([40, 30, 190, 80], PAGE, wide)).toEqual([40, 30, 190, 80]);
    expect(samePlace([250, 30, 350, 80], PAGE, wide)).toEqual([350, 30, 450, 80]);
  });
  it('says when it would print soft, and nothing when its size is not known', () => {
    expect(dotsPerInch({ rect: [0, 0, 144, 48], width: 600 })).toBe(300);
    expect(looksSoft({ rect: [0, 0, 432, 144], width: 600 })).toBe(true);
    expect(looksSoft({ rect: [0, 0, 432, 144] })).toBe(false);
  });
  it('knows its pages', () => {
    expect((['this', 'first', 'every', 'rest'] as const).map((on) => pagesOf({ on, page: 1 }, 3))).toEqual([[1], [0], [0, 1, 2], [1, 2]]);
    expect([[0, 1, 2], [1, 2], [0], [2], [0, 2]].map((pages) => onLike({ pages }, 3))).toEqual(['every', 'rest', 'first', 'this', 'this']);
    expect(inBox([0, 0, 100, 100], LOGO)).toEqual([0, 0, 100, 33.33]);
  });
});

let editor: PictureEditor;

function Editor({ count = 3, start }: { count?: number; start?: Parameters<typeof usePictureEditor>[1] }) {
  const pages = Array.from({ length: count }, () => PAGE);
  editor = usePictureEditor(pages, start);
  return (
    <>
      {pages.map((_, n) => (
        <div key={n} data-testid={`page-${n}`} {...editor.pageProps(n)}>
          {editor.on(n).map((p) => (
            <div key={p.id} data-testid={`${p.id}@${n}`} {...editor.pictureProps(p.id, n)}><i data-testid={`${p.id}@${n}-se`} {...editor.handleProps(p.id, 'se', n)} /></div>
          ))}
        </div>
      ))}
    </>
  );
}

describe('putting a logo on a document', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 1200, height: 1600 } as DOMRect);
  });
  const drag = (el: HTMLElement, from: [number, number], to: [number, number]) => {
    fireEvent.pointerDown(el, { clientX: from[0], clientY: from[1], button: 0 });
    fireEvent.pointerMove(el, { clientX: (from[0] + to[0]) / 2, clientY: (from[1] + to[1]) / 2 });
    fireEvent.pointerMove(el, { clientX: to[0], clientY: to[1] });
    fireEvent.pointerUp(el, { clientX: to[0], clientY: to[1] });
  };

  it('goes where a letterhead stands, on every page when asked, and is dragged from any of them in one step', () => {
    render(<Editor />);
    act(() => { editor.add(LOGO); });
    expect(editor.selected).toMatchObject({ id: 'picture-1', page: 0, on: 'this', rect: [36, 36, 186, 86], name: 'Our logo' });
    expect(screen.queryByTestId('picture-1@1')).toBeNull();
    act(() => editor.update('picture-1', { on: 'every' }));
    drag(screen.getByTestId('picture-1@2'), [100, 100], [300, 160]);
    expect(editor.pictures[0]).toMatchObject({ page: 2, rect: [136, 66, 286, 116] });
    act(() => editor.undo());
    expect(editor.pictures[0]).toMatchObject({ page: 0, rect: [36, 36, 186, 86], on: 'every' });
    act(() => editor.redo());
    expect(editor.pictures[0]!.page).toBe(2);
  });

  it('a press that moves nothing only selects', () => {
    render(<Editor />);
    act(() => { editor.add(LOGO); });
    fireEvent.pointerDown(screen.getByTestId('page-0'), { button: 0 });
    expect(editor.selected).toBeNull();
    drag(screen.getByTestId('picture-1@0'), [100, 100], [100, 100]);
    expect(editor.selected?.id).toBe('picture-1');
    act(() => editor.undo());
    expect(editor.pictures).toEqual([]);
  });

  it('is sized by a corner, a slider and the keyboard, always in its own proportions', () => {
    render(<Editor />);
    act(() => { editor.add(LOGO); });
    drag(screen.getByTestId('picture-1@0-se'), [372, 172], [672, 172]);
    expect(editor.pictures[0]!.rect).toEqual([36, 36, 336, 136]);
    act(() => editor.hold());
    act(() => editor.setWidth('picture-1', 90));
    act(() => editor.setWidth('picture-1', 120));
    act(() => editor.letGo());
    expect(editor.pictures[0]!.rect).toEqual([36, 36, 156, 76]);
    act(() => editor.undo());
    expect(editor.pictures[0]!.rect).toEqual([36, 36, 336, 136]);
    const it = screen.getByTestId('picture-1@0');
    fireEvent.keyDown(it, { key: 'ArrowRight', shiftKey: true });
    fireEvent.keyDown(it, { key: 'ArrowDown', altKey: true });
    expect(editor.pictures[0]!.rect).toEqual([46, 36, 347, 136.33]);
    act(() => editor.align('picture-1', 'centre'));
    expect(editor.alignment).toBe('centre');
    fireEvent.keyDown(it, { key: 'Delete' });
    expect(editor.pictures).toEqual([]);
  });

  it('a better copy takes the place of the one the file came with, in one step', () => {
    render(<Editor />);
    act(() => { editor.exchange(FOUND, LOGO); });
    expect(editor.pictures).toEqual([expect.objectContaining({ on: 'every', rect: [40, 30, 190, 80], ref: 'f:1' })]);
    expect(editor.removed).toEqual([{ pages: [0, 1, 2], rect: [40, 30, 190, 80], how: 'image' }]);
    act(() => editor.undo());
    expect([editor.pictures, editor.removed]).toEqual([[], []]);
    act(() => { editor.exchange({ ...FOUND, pages: [0, 2] }, LOGO); });
    expect(editor.pictures.map((p) => [p.id, p.page, p.on])).toEqual([['picture-1', 0, 'this'], ['picture-2', 2, 'this']]);
  });

  it('one the file came with is taken off and put back, and another picture stands in the same place', () => {
    render(<Editor start={{ pictures: [{ ...LOGO, id: 'picture-1', page: 0, rect: [40, 30, 190, 80], on: 'first' }] }} />);
    act(() => editor.takeOff(FOUND));
    act(() => editor.takeOff(FOUND));
    expect([editor.isTakenOff(FOUND), editor.removed.length]).toEqual([true, 1]);
    act(() => editor.putBack(FOUND));
    expect(editor.isTakenOff(FOUND)).toBe(false);
    act(() => editor.swap('picture-1', { ...LOGO, ref: 'f:2', width: 100, height: 100 }));
    expect(editor.pictures[0]).toMatchObject({ ref: 'f:2', on: 'first', rect: [40, 30, 90, 80] });
    act(() => { editor.add(LOGO); });
    expect(editor.pictures.map((p) => p.id)).toEqual(['picture-1', 'picture-2']);
  });

  it('a box is drawn round a picture on the page, over whatever stands there', () => {
    render(<Editor />);
    act(() => { editor.add(LOGO); });
    act(() => editor.setBoxing(true));
    drag(screen.getByTestId('page-1'), [400, 300], [200, 100]);
    expect(editor.box).toEqual({ page: 1, rect: [100, 50, 200, 150] });
    expect(editor.pictures[0]!.rect).toEqual([36, 36, 186, 86]);
    act(() => editor.setBoxing(false));
    expect(editor.box).toBeNull();
  });
});

describe('fitting a photo to its box', () => {
  it('always fills the box and never stretches', () => {
    expect(cropOf({ width: 400, height: 200 }, 1, 1, [0.5, 0.5])).toEqual([0.25, 0, 0.75, 1]);
    expect(cropOf({ width: 400, height: 200 }, 1, 1, [0, 0])).toEqual([0, 0, 0.5, 1]);
    expect(cropOf({ width: 200, height: 400 }, 1, 2, [0.5, 1])).toEqual([0.25, 0.75, 0.75, 1]);
  });
  it('comes closer, is moved with the arrows, and opens again as it was left', () => {
    const { result } = renderHook(() => usePhotoFrame({ width: 400, height: 400 }, 1));
    act(() => result.current.setCloser(2));
    expect(result.current.crop).toEqual([0.25, 0.25, 0.75, 0.75]);
    act(() => result.current.frameProps.onKeyDown({ key: 'ArrowRight', preventDefault() {} } as never));
    expect(result.current.crop[0]).toBeCloseTo(0.275);
    expect(result.current.photoStyle.width).toBe('200%');
    const again = renderHook(() => usePhotoFrame({ width: 400, height: 400 }, 1, result.current.crop));
    again.result.current.crop.forEach((v, i) => expect(v).toBeCloseTo(result.current.crop[i]!));
    act(() => result.current.setCloser(9));
    expect(result.current.closer).toBe(4);
  });
});

describe('the order blanks are met in', () => {
  it('meets a photo where it starts, and a tall signature on the line it stands on', () => {
    const at = (id: string, rect: [number, number, number, number], type: 'text' | 'photo' | 'signature' = 'text') => ({ id, page: 0, rect, type, label: id });
    const order = readingOrder([at('date', [160, 130, 340, 146]), at('photo', [60, 100, 159, 228], 'photo'), at('name', [60, 300, 200, 316]), at('mark', [220, 284, 400, 316], 'signature')]);
    expect(order.map((b) => b.id)).toEqual(['photo', 'date', 'name', 'mark']);
  });
});
