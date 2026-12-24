/**
 * `@shirahcan/ai-ui/fillable` (Portify plan fillable-documents-2026-12-24, 05a and 05b). jsdom has no layout, so a page
 * is given a box twice its size in points: a pixel on screen is half a point.
 */
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fault, missing, useFiller, useLayoutEditor, useSignaturePad, type Answers, type Blank, type FillableLayout, type LayoutEditor } from '../src/fillable';
import { drawn, moved, resized } from '../src/fillable/geometry';
import { inkBox } from '../src/fillable/useSignaturePad';
import cases from './fixtures/fillable-rules.json';

const PAGE = { width: 600, height: 800 };
const blank = (id: string, more: Partial<Blank> = {}): Blank =>
  ({ id, page: 0, rect: [100, 100, 200, 120], type: 'text', label: id, role: 'client', required: true, ...more });

// jsdom has no PointerEvent; without one, a fired pointer event carries no position.
class Pointer extends MouseEvent {
  readonly pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 0;
  }
}
window.PointerEvent ??= Pointer as never;

afterEach(cleanup);

describe('the rules agree with the server, case by case', () => {
  it.each(cases.faults as [Blank['type'], never, boolean][])('%s %j', (type, value, wrong) => {
    expect(fault(blank('It', { type, options: ['A'] }), value) !== null).toBe(wrong);
  });
  it.each(cases.missing)('what is missing: %j', ({ role, answers, said, suggested }) => {
    expect(missing(cases.blanks as Blank[], answers as unknown as Answers, role, suggested ?? [])).toEqual(said);
  });
});

describe('geometry', () => {
  it('stops at the page edge, keeps its size and never turns inside out', () => {
    expect(moved([100, 100, 200, 120], 900, -900, PAGE)).toEqual([500, 0, 600, 20]);
    expect(resized([100, 100, 200, 120], 'nw', 500, 500, PAGE)).toEqual([194, 114, 200, 120]);
    expect(resized([100, 100, 200, 120], 'se', 900, 5, PAGE)).toEqual([100, 100, 600, 125]);
    expect(drawn([50, 60], [50, 60], 'checkbox', PAGE)).toEqual([50, 54, 62, 66]);
    expect(drawn([90, 90], [40, 30], 'text', PAGE)).toEqual([40, 30, 90, 90]);
  });
});

let editor: LayoutEditor;

function Editor({ layout }: { layout: FillableLayout }) {
  editor = useLayoutEditor(layout);
  return (
    <div data-testid="page" {...editor.pageProps(0)}>
      {editor.layout.blanks.map((b) => (
        <div key={b.id} data-testid={b.id} {...editor.blankProps(b.id)}>
          <i data-testid={`${b.id}-se`} {...editor.handleProps(b.id, 'se')} />
        </div>
      ))}
    </div>
  );
}

const rect = (id: string) => editor.layout.blanks.find((b) => b.id === id)?.rect;
const press = (id: string, x: number, y: number) => fireEvent.pointerDown(screen.getByTestId(id), { clientX: x, clientY: y, pointerId: 1, button: 0 });
const move = (id: string, x: number, y: number) => fireEvent.pointerMove(screen.getByTestId(id), { clientX: x, clientY: y, pointerId: 1 });
const lift = (id: string, x: number, y: number) => fireEvent.pointerUp(screen.getByTestId(id), { clientX: x, clientY: y, pointerId: 1 });

describe('checking a layout', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: 1200, height: 1600 } as DOMRect);
    render(<Editor layout={{ pages: [PAGE], roles: [{ key: 'client', name: 'Client' }],
      blanks: [blank('a', { place: 'check' }), blank('b', { rect: [100, 200, 200, 220], show_when: { blank: 'a', is: 'x' } })] }} />);
  });
  afterEach(() => vi.restoreAllMocks());

  it('moves with the pointer at any zoom, and a whole drag is one step to undo', () => {
    expect(editor.toPlace.map((b) => b.id)).toEqual(['a']);
    press('a', 220, 220);
    for (const x of [240, 260, 280]) move('a', x, 230);
    lift('a', 280, 230);
    expect(rect('a')).toEqual([130, 105, 230, 125]);
    expect(editor.toPlace).toEqual([]);
    act(() => editor.undo());
    expect(rect('a')).toEqual([100, 100, 200, 120]);
    expect(editor.canUndo).toBe(false);
    act(() => editor.redo());
    expect(rect('a')).toEqual([130, 105, 230, 125]);
  });

  it('a press that moves nothing only selects', () => {
    press('b', 220, 420);
    lift('b', 220, 420);
    expect([editor.selected?.id, editor.canUndo]).toEqual(['b', false]);
    press('page', 5, 5);
    expect(editor.selected).toBeNull();
  });

  it('resizes from a corner', () => {
    press('a-se', 400, 240);
    move('a-se', 440, 260);
    lift('a-se', 440, 260);
    expect(rect('a')).toEqual([100, 100, 220, 130]);
  });

  it('draws a new blank, even over another one, for the person whose blank was selected', () => {
    act(() => editor.setTool('signature'));
    press('a', 300, 210);
    move('page', 700, 270);
    expect(editor.sketch?.style.left).toBe('25%');
    lift('page', 700, 270);
    expect(editor.selected).toMatchObject({ id: 'p3', type: 'signature', rect: [150, 105, 350, 135], role: 'client', label: '' });
    expect([editor.tool, editor.sketch, editor.unnamed.length, rect('a')]).toEqual([null, null, 1, [100, 100, 200, 120]]);
  });

  it('is fully usable from the keyboard', () => {
    const el = screen.getByTestId('a');
    fireEvent.focus(el);
    fireEvent.keyDown(el, { key: 'ArrowRight', shiftKey: true });
    fireEvent.keyDown(el, { key: 'ArrowDown', altKey: true });
    expect(rect('a')).toEqual([110, 100, 210, 121]);
    fireEvent.keyDown(el, { key: 'Delete' });
    expect(rect('a')).toBeUndefined();
    expect(editor.layout.blanks[0]?.show_when).toBeNull();
    expect(editor.selected).toBeNull();
  });

  it('a person taken off the list leaves their blanks to be given to somebody else', () => {
    act(() => editor.setRoles([{ key: 'spouse', name: 'Spouse' }]));
    expect(editor.layout.blanks.map((b) => b.role)).toEqual([null, null]);
    act(() => editor.updateMany(['a', 'b'], { role: 'spouse' }));
    act(() => editor.undo());
    expect(editor.layout.blanks.map((b) => b.role)).toEqual([null, null]);
  });

  it('repeats follow the first one, and one given to somebody else becomes a question of its own', () => {
    const now = () => editor.layout.blanks.map((b) => [b.id, b.role, b.same_as ?? null]);
    act(() => { editor.add('text', 0, [10, 10, 60, 20], { same_as: 'a' }); });
    act(() => { editor.add('text', 0, [10, 30, 60, 40], { same_as: 'a' }); });
    act(() => editor.update('a', { role: null }));
    expect(now()).toEqual([['a', null, null], ['b', 'client', null], ['p3', null, 'a'], ['p4', null, 'a']]);
    act(() => editor.update('p4', { role: 'client' }));
    expect(now()[3]).toEqual(['p4', 'client', null]);
    act(() => editor.undo());
    act(() => editor.remove('a'));
    expect(now()).toEqual([['b', 'client', null], ['p3', null, null], ['p4', null, 'p3']]);
  });

  it('takes the suggestions a person said yes to in one step, with only the people they need', () => {
    const people = [{ key: 'witness', name: 'Witness' }, { key: 'other', name: 'Other' }];
    act(() => editor.accept([
      { do: 'add', blank: blank('n1', { role: 'witness', rect: [10, 10, 60, 20] }), why: 'missed' },
      { do: 'add', blank: blank('n1', { role: 'stranger' }), why: '' },
      { do: 'change', id: 'a', with: { required: false }, why: '' },
      { do: 'remove', id: 'b', why: '' },
      { do: 'change', id: 'b', with: { label: 'gone by now', role: 'other' }, why: '' },
    ], people));
    expect(editor.layout.blanks.map((b) => [b.id, b.role, b.required])).toEqual([['a', 'client', false], ['p3', 'witness', true], ['p4', null, true]]);
    expect(editor.layout.roles.map((r) => r.key)).toEqual(['client', 'witness']);
    act(() => editor.undo());
    expect([editor.layout.blanks.map((b) => b.id), editor.canUndo]).toEqual([['a', 'b'], false]);
  });

  it('keeps suggestions that repeat one another one question, whichever of them are taken', () => {
    const add = (id: string, same_as: string | null) => ({ do: 'add' as const, why: '', blank: blank(id, { role: null, same_as }) });
    const now = () => editor.layout.blanks.slice(2).map((b) => [b.id, b.role, b.same_as]);
    act(() => editor.accept([add('n1', null), add('n2', 'n1'), add('n3', 'a')]));
    expect(now()).toEqual([['p3', null, null], ['p4', null, 'p3'], ['p5', 'client', 'a']]);
    act(() => editor.undo());
    act(() => editor.accept([add('n2', 'n1'), add('n3', 'n1')]));
    expect(now()).toEqual([['p3', null, null], ['p4', null, 'p3']]);
  });
});

describe('filling in', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  const start = (more: Partial<Parameters<typeof useFiller>[0]> = {}) => {
    const api = { save: vi.fn<(a: Answers) => Promise<unknown>>().mockResolvedValue(null), finish: vi.fn().mockResolvedValue(null) };
    const onError = vi.fn();
    const blanks = (cases.blanks as Blank[]).map((b, i): Blank => ({ ...b, rect: [0, i * 20, 9, i * 20 + 9] }));
    const hook = renderHook(() => useFiller({ blanks, role: 'client', answers: {}, api, onError, ...more }));
    return { api, onError, hook, f: () => hook.result.current };
  };
  const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(1000); });

  it('saves once after they stop, clears the rival tick, and asks what an answer opens up', async () => {
    const { api, f } = start();
    expect(f().asked.map((b) => b.id)).toEqual(['name', 'nick', 'yes', 'no', 'agree']);
    act(() => f().set('name', 'An'));
    act(() => f().set('name', 'Ana'));
    act(() => f().set('no', true));
    act(() => f().set('yes', true));
    expect(f().saving).toBe('waiting');
    await settle();
    expect(api.save.mock.calls).toEqual([[{ name: 'Ana', no: false, yes: true }]]);
    expect([f().saving, f().asked.some((b) => b.id === 'why')]).toEqual(['saved', true]);
  });

  it('a repeated answer is asked once, shown everywhere, and can be typed in either place', async () => {
    const { api, f } = start();
    act(() => f().set('name2', 'Bo'));
    const again = (cases.blanks as Blank[]).find((b) => b.id === 'name2')!;
    expect([f().answerOf('name'), f().answerOf('name2'), f().inputProps(again).value]).toEqual(['Bo', 'Bo', 'Bo']);
    expect(f().asked.map((b) => b.id)).toEqual(['name', 'nick', 'yes', 'no', 'alias', 'agree']);
    await settle();
    expect(api.save).toHaveBeenCalledWith({ name: 'Bo' });
  });

  it('somebody else\'s blank cannot be changed', async () => {
    const { api, f } = start();
    act(() => f().set('fee', '1'));
    await settle();
    expect(api.save).not.toHaveBeenCalled();
  });

  it('a failed save keeps everything, and what was typed since wins when it is sent again', async () => {
    const { api, onError, f } = start();
    api.save.mockRejectedValueOnce(new Error('offline'));
    act(() => f().set('name', 'Ana'));
    act(() => f().set('nick', 'A'));
    await settle();
    expect([f().saving, f().answers.name, onError.mock.calls.length]).toEqual(['failed', 'Ana', 1]);
    act(() => f().set('nick', 'Annie'));
    await settle();
    expect(api.save).toHaveBeenLastCalledWith({ name: 'Ana', nick: 'Annie' });
    expect(f().saving).toBe('saved');
  });

  it('finishing goes to the first thing missing, then saves the last words before it finishes', async () => {
    const { api, f } = start({ answers: { nick: 'A' } });
    expect(f().problem('name')).toBeNull();
    await act(async () => { expect(await f().finish()).toBe(false); });
    expect([f().current, f().problem('name')]).toEqual(['name', 'Fill in "Full name".']);
    act(() => f().set('name', 'Ana'));
    expect(act(() => f().goToMissing()) as unknown).toBeDefined();
    act(() => f().set('no', true));
    act(() => f().set('agree', true));
    expect([f().ready, f().progress]).toEqual([true, { answered: 5, total: 5 }]);
    await act(async () => { expect(await f().finish()).toBe(true); });
    expect(api.save.mock.invocationCallOrder[0]!).toBeLessThan(api.finish.mock.invocationCallOrder[0]!);
  });

  it('never finishes on answers that did not save', async () => {
    const { api, f } = start({ answers: { name: 'Ana', no: true } });
    api.save.mockRejectedValue(new Error('offline'));
    act(() => f().set('agree', true));
    await act(async () => { expect(await f().finish()).toBe(false); });
    expect([api.finish.mock.calls.length, f().finishing]).toEqual([0, false]);
  });

  it('a suggestion counts only once the person says yes to it', async () => {
    const { api, f } = start({ answers: { name: 'Ana', no: true, agree: true }, suggested: ['name'] });
    expect([f().ready, f().isSuggested('name')]).toEqual([false, true]);
    act(() => f().confirm('name'));
    expect(f().ready).toBe(true);
    await settle();
    expect(api.save).toHaveBeenCalledWith({ name: 'Ana' });
  });

  it('half an answer is not sent, and what was typed goes when they leave', async () => {
    const { api, f, hook } = start({ answers: { name: 'Ana', yes: true, why: 'Other', agree: true } });
    act(() => f().set('when', '2026-1'));
    await settle();
    expect(api.save).not.toHaveBeenCalled();
    act(() => f().set('nick', 'A'));
    hook.unmount();
    expect(api.save).toHaveBeenCalledWith({ nick: 'A' });
  });
});

describe('signing', () => {
  it('a stray dot is not a signature, and the mark is trimmed to the ink', () => {
    expect(inkBox([[[5, 5]], [[6, 6]]])).toBeNull();
    expect(inkBox([[[10, 20], [110, 40]], [[60, 5], [70, 50]]])).toEqual({ x: 10, y: 5, width: 100, height: 45 });
  });

  it('draws with one finger, ignores a resting palm, and gives a PNG', () => {
    const g = new Proxy({}, { get: () => () => undefined, set: () => true });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(g as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/png;base64,iVBORxyz');
    let pad!: ReturnType<typeof useSignaturePad>;
    const Pad = () => { pad = useSignaturePad(); return <canvas data-testid="pad" {...pad.canvasProps} />; };
    render(<Pad />);
    expect([pad.empty, pad.take()]).toEqual([true, null]);
    press('pad', 10, 10);
    fireEvent.pointerDown(screen.getByTestId('pad'), { clientX: 300, clientY: 300, pointerId: 2, button: 0 });
    move('pad', 90, 40);
    lift('pad', 90, 40);
    expect([pad.empty, pad.take()]).toEqual([false, { image: 'iVBORxyz' }]);
    act(() => pad.undo());
    expect(pad.empty).toBe(true);
    vi.restoreAllMocks();
  });
});
