/**
 * The tab's hands: what a person does to what they see. Each action works on the element {@link find} resolved, fires
 * the events a real person's input fires (React only sees a value set through the native setter plus an `input`
 * event), and returns evidence of what it touched.
 */
import { find, framedText, insideRole, isClickable, nameOf, nearby, norm, otherKind, visible, waitFind } from './targets';
import { unfoldTab } from './folded';
import type { WalkOutcome, WalkTarget } from './types';
import { since as journalSince } from './journal';

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const passed = (evidence: Record<string, unknown>): WalkOutcome => ({ status: 'passed', evidence });

export interface A11yDefect {
  role: string;
  name: string;
  element: string;
  why: string;
}

/**
 * A control a person can SEE but a screen reader cannot reach as what it is (plan walk-reliability 05a): the walk
 * looked for `button "Submit"` by its role, missed it, and the page has "Submit" on a clickable `<div>`. That is an
 * accessibility defect in its own right, whatever the walk was meant to prove.
 */
export function lookalike(role: string, name: string): A11yDefect | null {
  const want = norm(name);
  if (!want) return null;
  if (['button', 'link', 'tab', 'menuitem', 'checkbox', 'radio', 'switch'].includes(role)) {
    const el = Array.from(document.body.querySelectorAll('div, span, li, td, p, svg, img, label'))
      // Words INSIDE a real control (a dropdown's chosen value, a button's label) are that control, not a lookalike.
      .filter((e) => visible(e) && !insideRole(e, role) && !e.closest(CONTROLS))
      .find((e) => {
        if (norm((e as HTMLElement).innerText ?? e.textContent) !== want) return false;
        const style = window.getComputedStyle(e);
        return style.cursor === 'pointer' || e.hasAttribute('tabindex') || e.hasAttribute('onclick');
      });
    if (el) {
      return { role, name, element: `<${el.tagName.toLowerCase()}> with the words "${name}"`, why: `It looks and acts like a ${role}, but a screen reader does not announce it as one, and a keyboard may not reach it.` };
    }
  }
  if (['textbox', 'combobox'].includes(role)) {
    const field = Array.from(document.body.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]), textarea, select'))
      .filter((e) => visible(e) && !norm(nameOf(e)))
      .find((e) => norm(e.parentElement?.textContent).includes(want));
    if (field) {
      return { role, name, element: `<${field.tagName.toLowerCase()}> beside the words "${name}"`, why: 'The field has no label, so a screen reader announces it without a name.' };
    }
  }
  return null;
}

export function missing([role, name]: WalkTarget): WalkOutcome {
  const seen = nearby(role);
  // The same name as another kind: the WALK named the wrong kind, which is not a product fault.
  const twin = otherKind(role, name);
  const a11y = twin ? null : lookalike(role, name);
  return {
    status: 'failed',
    evidence: {
      looked_for: `${role} "${name}"`,
      page: window.location.pathname,
      nearby: seen,
      ...(twin ? { wrong_kind: { asked: role, is: twin[0], name: nameOf(twin[1]).trim() || name } } : {}),
      ...(a11y ? { a11y } : {}),
    },
    error:
      `No ${role} "${name}" on ${window.location.pathname}.` +
      (twin ? ` There is a ${twin[0]} ${twin[0] === 'combobox' ? `showing "${name}"` : `"${name}"`}: the walk named the wrong kind${twin[0] === 'combobox' ? ' (choose it from that dropdown)' : ''}.` : '') +
      (seen.length ? ` The page shows: ${seen.map((s) => `"${s}"`).join(', ')}.` : '') +
      (a11y ? ` There is ${a11y.element}: ${a11y.why}` : ''),
  };
}

/** Real controls: words inside one belong to it. */
const CONTROLS = 'button, a[href], select, [role=button], [role=link], [role=combobox], [role=tab], [role=option], [role=menuitem], [role=radio], [role=checkbox], [role=switch]';

export async function resolve(target: WalkTarget, within?: () => ParentNode | null): Promise<HTMLElement | null> {
  let el = await waitFind(target[0], target[1], 20000, within);
  if (el instanceof HTMLElement) {
    await untilLive(el);
    // React may replace the server's element while taking over (a mismatch re-renders it): act on the new one.
    if (!el.isConnected) el = await waitFind(target[0], target[1], 20000, within);
    if (el instanceof HTMLElement) el.scrollIntoView?.({ block: 'center', inline: 'nearest' });
  }
  return el as HTMLElement | null;
}

/** The longest a step waits for React to take over the element it acts on. Past it, the step acts anyway. */
export const LIVE_WAIT_MS = 8000;

/** Whether a Next.js page served this document (its flight data or its data script), so React will take it over. */
function isNextPage(): boolean {
  return typeof (window as unknown as { __next_f?: unknown }).__next_f !== 'undefined' || document.getElementById('__NEXT_DATA__') !== null;
}

/** Whether React has taken over this element: it, or a container of it, carries React's own fiber key. */
export function isLive(el: Element): boolean {
  for (let n: Element | null = el; n; n = n.parentElement) {
    if (Object.keys(n).some((k) => k.startsWith('__reactFiber$'))) return true;
  }
  return false;
}

/**
 * ⚠ A server-rendered page shows its form before React has taken it over (2026-12-18: the client sign-up walk failed
 * about one run in two with "The page sent no POST /api/auth/register"). Text typed into a field in that moment is
 * wiped when React takes over (the field goes back to its default, so the form refuses "Full name is required"), and a
 * click does nothing at all. A step therefore waits until the element it acts on is live. Only on a Next page, and never
 * past {@link LIVE_WAIT_MS}: a page React never takes over is still walked.
 */
async function untilLive(el: HTMLElement): Promise<void> {
  if (!isNextPage() || isLive(el)) return;
  const until = Date.now() + LIVE_WAIT_MS;
  while (Date.now() < until && el.isConnected && !isLive(el)) {
    await new Promise((r) => setTimeout(r, 50));
  }
}

export function setNative(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string): void {
  const proto = Object.getPrototypeOf(el) as object;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  setter ? setter.call(el, value) : (el.value = value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

/** The field a target names: the element itself, or the input its label points at / wraps. */
function fieldOf(el: HTMLElement): HTMLElement {
  if (el instanceof HTMLLabelElement) return (el.control as HTMLElement | null) ?? el;
  return el;
}

/**
 * `within` (qa-kit 0.59.0, `click link "Messages" in navigation "Case sections"`): only that container is searched, so a
 * case's Messages tab is never taken for the sidebar's Messages link that comes first in reading order. A scoped click
 * that misses never falls back to a same-named twin elsewhere on the page.
 */
/**
 * `click double` (qa-kit 0.69.0, owner 2026-12-18) is a real double-click: the two presses a mouse makes, then the
 * dblclick a browser fires after them (a post designer opens a paragraph's words in place on it). `click twice` is the
 * impatient double press and sends no dblclick.
 */
export async function click(target: WalkTarget, within?: () => ParentNode | null, double = false): Promise<WalkOutcome> {
  if (!double) {
    const folded = await unfoldTab(target, pressLikeAPerson, within);
    if (folded) {
      const clicked = `menuitem "${nameOf(folded.item).trim()}"`;
      pressLikeAPerson(folded.item);
      return passed({ clicked, opened_first: folded.menu });
    }
  }
  let el = await resolve(target, within);
  let as: string | null = null;
  if (!el && !within) {
    // A person clicks what has the name, whatever its kind: link "Receivables" on a page whose Receivables is a tab
    // is the same click (2026-12-01). Only between clickable kinds; anything else stays a miss that names the twin.
    const twin = otherKind(target[0], target[1], ['button', 'link', 'tab', 'menuitem']);
    if (twin && isClickable(twin[0]) && twin[1] instanceof HTMLElement) {
      el = twin[1];
      as = twin[0];
    }
  }
  if (!el) return missing(target);
  if ((el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') {
    return { status: 'failed', evidence: { target: nameOf(el) }, error: `${target[0]} "${target[1]}" is there but switched off (disabled).` };
  }
  pressLikeAPerson(el);
  if (double) {
    if (el.isConnected) pressLikeAPerson(el);
    if (!el.isConnected) return { status: 'failed', evidence: { target: nameOf(el) }, error: `${target[0]} "${target[1]}" was gone after the first press, so there was nothing to double-click.` };
    const r = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent('dblclick', { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true, button: 0, detail: 2 }));
    return passed({ double_clicked: `${as ?? target[0]} "${nameOf(el).trim()}"` });
  }
  return passed({ clicked: `${as ?? target[0]} "${nameOf(el).trim()}"`, ...(as ? { named_as: target[0] } : {}) });
}

/**
 * A press the way a person's mouse makes it: pointer and mouse down, then up, then the click (2026-12-02). A bare
 * `click()` never opens a Radix menu, select or tab, which act on pointerdown: the walk "clicked" a row's actions
 * button, no menu opened, and the next step's menu item was not there. Handlers that only listen for click still get
 * exactly one.
 */
export function pressLikeAPerson(el: HTMLElement): void {
  const r = el.getBoundingClientRect();
  const at = { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, bubbles: true, cancelable: true, button: 0 };
  // Where PointerEvent is missing (older engines, jsdom), a MouseEvent of the same type still reaches the listener.
  const pointer = (type: string, init: MouseEventInit) =>
    typeof PointerEvent !== 'undefined'
      ? new PointerEvent(type, { ...init, pointerId: 1, pointerType: 'mouse', isPrimary: true })
      : new MouseEvent(type, init);
  // A handler that cancels the pointerdown (a Radix menu's button, as it opens) gets no mousedown or mouseup from a
  // browser, and focus stays where it was. Sending them moved focus out of the menu and shut it (2026-12-24, Glitter).
  const heard = el.dispatchEvent(pointer('pointerdown', { ...at, buttons: 1 }));
  // A real mousedown moves focus, unless a handler prevents it: the control takes it, or a click on something that
  // cannot hold focus takes it away. Either way the field that had it blurs, which is when a save-on-blur field saves
  // (2026-12-18, Lead: a walk typed a title, clicked Done, passed, and the title was never saved).
  if (heard && el.dispatchEvent(new MouseEvent('mousedown', { ...at, buttons: 1 })) && el.isConnected) moveFocusTo(el);
  el.dispatchEvent(pointer('pointerup', at));
  if (heard) el.dispatchEvent(new MouseEvent('mouseup', at));
  // Still in the page: a pointerdown handler can remove or replace the element (a menu that re-renders its trigger).
  if (el.isConnected) el.click();
}

/** What a mouse or Tab can put focus on. */
const FOCUSABLE = 'a[href], button, input, select, textarea, summary, iframe, [contenteditable=""], [contenteditable="true"], [tabindex]';

function canHoldFocus(el: Element): el is HTMLElement {
  if (!(el instanceof HTMLElement) || !el.matches(FOCUSABLE)) return false;
  if ((el as HTMLButtonElement).disabled || el.closest('[inert]')) return false;
  return !(el instanceof HTMLInputElement && el.type === 'hidden');
}

/** Focus as a real press gives it: the nearest control that can hold it, or none (the field that had it blurs). */
export function moveFocusTo(el: HTMLElement): void {
  let holder: Element | null = el;
  while (holder && !canHoldFocus(holder)) holder = holder.parentElement;
  const active = document.activeElement;
  if (holder instanceof HTMLElement) {
    if (holder !== active) holder.focus({ preventScroll: true });
  } else if (active instanceof HTMLElement && active !== document.body) {
    active.blur();
  }
}

/** Not hidden from a person (computed styles, so it holds where layout is not measured, as in jsdom). */
function shown(e: HTMLElement): boolean {
  if (e.closest('[hidden], [aria-hidden="true"]')) return false;
  const s = getComputedStyle(e);
  return s.display !== 'none' && s.visibility !== 'hidden';
}

/** The elements Tab visits, in the order it visits them: positive tabindex first (in order), then the page's order. */
function tabOrder(): HTMLElement[] {
  const all = Array.from(document.querySelectorAll(FOCUSABLE)).filter(
    (e): e is HTMLElement => canHoldFocus(e) && e.tabIndex >= 0 && (e === document.activeElement || shown(e)),
  );
  const ahead = all.filter((e) => e.tabIndex > 0).sort((a, b) => a.tabIndex - b.tabIndex);
  return [...ahead, ...all.filter((e) => e.tabIndex === 0)];
}

export async function type(target: WalkTarget, text: string): Promise<WalkOutcome> {
  const found = await resolve(target);
  if (!found) return missing(target);
  const el = fieldOf(found);
  el.focus();
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    setNative(el, text);
  } else if (el.isContentEditable) {
    // Rich editors (TipTap, ProseMirror) listen for real input: select what is there and insert the words.
    const range = document.createRange();
    range.selectNodeContents(el);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    if (!document.execCommand?.('insertText', false, text)) {
      el.textContent = text;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, data: text }));
    }
  } else {
    return { status: 'failed', evidence: { target: nameOf(el) }, error: `${target[0]} "${target[1]}" cannot be typed into.` };
  }
  return passed({ typed_into: `${target[0]} "${target[1]}"`, length: text.length });
}

export async function choose(target: WalkTarget, option: string): Promise<WalkOutcome> {
  const found = await resolve(target);
  if (!found) return missing(target);
  const el = fieldOf(found);
  if (el instanceof HTMLSelectElement) {
    const opt = Array.from(el.options).find((o) => norm(o.text) === norm(option)) ?? Array.from(el.options).find((o) => norm(o.text).includes(norm(option)));
    if (!opt) {
      return { status: 'failed', evidence: { options: Array.from(el.options).map((o) => o.text) }, error: `"${target[1]}" has no option "${option}".` };
    }
    setNative(el, opt.value);
    return passed({ chose: opt.text });
  }
  // A custom select (Radix and the like): open it, then pick the option the person would.
  el.click();
  const opt = (await waitFind('option', option, 8000)) ?? find('menuitem', option);
  if (!(opt instanceof HTMLElement)) {
    return { status: 'failed', evidence: { options: nearby('option') }, error: `"${target[1]}" opened but has no option "${option}".` };
  }
  opt.click();
  return passed({ chose: nameOf(opt).trim() });
}

export async function setChecked(target: WalkTarget, want: boolean): Promise<WalkOutcome> {
  const found = await resolve(target);
  if (!found) return missing(target);
  const el = fieldOf(found);
  const isOn = () => (el instanceof HTMLInputElement ? el.checked : el.getAttribute('aria-checked') === 'true' || el.getAttribute('data-state') === 'checked');
  if (isOn() !== want) el.click();
  await sleep(50);
  return isOn() === want
    ? passed({ [want ? 'checked' : 'unchecked']: `${target[0]} "${target[1]}"` })
    : { status: 'failed', evidence: {}, error: `"${target[1]}" did not ${want ? 'check' : 'uncheck'}.` };
}

/** The file input a target means: itself, the input its label points at, or the one inside or beside it. */
function fileInputOf(el: HTMLElement): HTMLInputElement | null {
  const field = fieldOf(el);
  if (field instanceof HTMLInputElement && field.type === 'file') return field;
  let scope: HTMLElement | null = el;
  for (let i = 0; i < 4 && scope; i++, scope = scope.parentElement) {
    const input = scope.querySelector('input[type=file]');
    if (input instanceof HTMLInputElement) return input;
  }
  return null;
}

/**
 * What an `upload button "..."` step means: the button of that name, or a file field that carries the name itself. A
 * browser announces a file field as a button, so that is what the walk calls it, but it is no <button> (Portify
 * 2026-12-23: `<label><input type=file aria-label="Upload Refusal letter">Upload</label>` was never found, and the repair
 * went looking for it in a dialog). A real button always wins, and only the field's whole name counts.
 */
async function resolveUpload(target: WalkTarget): Promise<HTMLElement | null> {
  if (target[0] !== 'button') return resolve(target);
  const named = () => {
    const field = find('file', target[1]);
    return field instanceof HTMLElement && norm(nameOf(field)) === norm(target[1]) ? field : null;
  };
  const until = Date.now() + 20000;
  for (;;) {
    if (find('button', target[1])) return resolve(target);
    const field = named();
    if (field) {
      await untilLive(field);
      // React may have replaced it while taking over, as in resolve().
      const live = field.isConnected ? field : named();
      if (live) {
        live.scrollIntoView?.({ block: 'center', inline: 'nearest' });
        return live;
      }
    }
    if (Date.now() >= until) return null;
    await sleep(200);
  }
}

export async function upload(target: WalkTarget, file: File): Promise<WalkOutcome> {
  const found = await resolveUpload(target);
  if (!found) return missing(target);
  const input = fileInputOf(found);
  if (!input) return { status: 'failed', evidence: {}, error: `"${target[1]}" has no file picker.` };
  const dt = new DataTransfer();
  dt.items.add(file);
  input.files = dt.files;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
  return passed({ uploaded: file.name, size: file.size, type: file.type });
}

/** Draws a short signature stroke across a signing pad (a canvas), with the pointer and mouse events pads listen to. */
export async function sign(target: WalkTarget): Promise<WalkOutcome> {
  const found = await resolve(target);
  if (!found) return missing(target);
  const canvas = found instanceof HTMLCanvasElement ? found : found.querySelector('canvas');
  if (!canvas) return { status: 'failed', evidence: {}, error: `"${target[1]}" has no signing pad.` };
  const box = canvas.getBoundingClientRect();
  const points = Array.from({ length: 24 }, (_, i) => ({
    x: box.left + box.width * (0.15 + (0.7 * i) / 23),
    y: box.top + box.height * (0.5 + 0.25 * Math.sin(i / 2)),
  }));
  const fire = (kind: 'down' | 'move' | 'up', p: { x: number; y: number }) => {
    const init = { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: kind === 'up' ? 0 : 1 };
    canvas.dispatchEvent(new PointerEvent(`pointer${kind}`, init));
    canvas.dispatchEvent(new MouseEvent(`mouse${kind}`, init));
  };
  const [first, ...rest] = points;
  if (!first) return { status: 'failed', evidence: {}, error: 'The signing pad has no room to draw.' };
  fire('down', first);
  for (const p of rest) {
    fire('move', p);
    await sleep(8);
  }
  fire('up', rest[rest.length - 1] ?? first);
  return passed({ signed: target[1] });
}

/** Drags one thing onto another, firing both the HTML drag events and the pointer events dnd libraries use. */
export async function drag(from: WalkTarget, to: WalkTarget): Promise<WalkOutcome> {
  const a = await resolve(from);
  if (!a) return missing(from);
  const b = await resolve(to);
  if (!b) return missing(to);
  const at = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    return { clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
  };
  const dt = new DataTransfer();
  a.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, ...at(a), pointerId: 1, isPrimary: true, buttons: 1 }));
  a.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt, ...at(a) }));
  for (let i = 1; i <= 8; i++) {
    const p = at(a), q = at(b);
    const step = { clientX: p.clientX + ((q.clientX - p.clientX) * i) / 8, clientY: p.clientY + ((q.clientY - p.clientY) * i) / 8 };
    document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, ...step, pointerId: 1, isPrimary: true, buttons: 1 }));
    await sleep(16);
  }
  b.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, ...at(b) }));
  b.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, ...at(b) }));
  a.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }));
  b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, ...at(b), pointerId: 1, isPrimary: true }));
  return passed({ dragged: from[1], onto: to[1] });
}

/** True while a walk's own `press` step is sending its key, so the viewer's shortcuts (Escape) ignore it. */
let walkPressing = false;
export function isWalkPressing(): boolean {
  return walkPressing;
}

export async function press(key: string): Promise<WalkOutcome> {
  const el = (document.activeElement as HTMLElement | null) ?? document.body;
  // "Shift+Tab" is the Tab key with Shift held, as a keyboard sends it.
  const shiftTab = key === 'Shift+Tab';
  const name = shiftTab ? 'Tab' : key;
  const init = { key: name, code: name.length === 1 ? `Key${name.toUpperCase()}` : name, shiftKey: shiftTab, bubbles: true, cancelable: true };
  let go: boolean;
  walkPressing = true;
  try {
    go = el.dispatchEvent(new KeyboardEvent('keydown', init));
    el.dispatchEvent(new KeyboardEvent('keyup', init));
  } finally {
    walkPressing = false;
  }
  // Enter in a form field submits its form, as a browser would for a real key.
  if (go && key === 'Enter' && el instanceof HTMLInputElement && el.form) el.form.requestSubmit();
  // Tab moves focus to the next control (Shift+Tab, the one before), so the field it leaves blurs and a save-on-blur
  // field saves (2026-12-18). A focus trap that handles Tab itself prevents the default, and is left to do it.
  if (go && (key === 'Tab' || key === 'Shift+Tab')) {
    const order = tabOrder();
    const at = order.indexOf(el);
    const next = key === 'Tab' ? order[at + 1] ?? order[0] : order[(at <= 0 ? order.length : at) - 1];
    if (next && next !== el) next.focus();
    else if (el !== document.body) el.blur();
    const now = document.activeElement as HTMLElement | null;
    return passed({ pressed: key, on: el.tagName.toLowerCase(), focus_now: now && now !== document.body ? nameOf(now).trim() || now.tagName.toLowerCase() : 'nothing' });
  }
  return passed({ pressed: key, on: el.tagName.toLowerCase() });
}

/** How long `wait_for event` waits for a push before it fails (a bound, never a verdict). */
export const EVENT_WAIT_MS = 60_000;

/** The longest `wait_for delay` (qa-kit 0.44.0 refuses longer). */
export const DELAY_MAX_MS = 600_000;

/**
 * `wait_for delay <N>s because "<why>"` (qa-kit 0.44.0, owner 2026-12-06): time passing AS PART OF WHAT IS TESTED (a
 * code that expires, a lockout window), never to let a page load. The step records how long it let pass and why.
 */
export async function waitDelay(ms: number, because: string): Promise<WalkOutcome> {
  const wait = Math.min(Math.max(0, Math.round(ms)), DELAY_MAX_MS);
  await new Promise((r) => setTimeout(r, wait));
  return passed({ waited_ms: wait, because });
}

/**
 * `wait_for event "<name>" [on "<channel>"]` (qa-kit 0.43.0, plan walk-sync-journal 06): a live push the tab RECEIVED
 * after `since` (the last action), read from the journal, so a push that arrived before this step began still counts.
 * The app reports pushes through `tapPush`.
 */
export async function waitForEvent(event: string, channel: string | null, since: number, bound = EVENT_WAIT_MS): Promise<WalkOutcome> {
  const started = Date.now();
  const hit = () =>
    journalSince(since, 'push').find((p) => p.data?.event === event && (channel === null || String(p.data?.channel ?? '') === channel));
  for (;;) {
    const found = hit();
    if (found) return passed({ event, channel: String(found.data?.channel ?? ''), arrived_after_ms: Math.max(0, found.at - since) });
    if (Date.now() - started >= bound) break;
    await sleep(100);
  }
  const heard = [...new Set(journalSince(since, 'push').map((p) => `${String(p.data?.event ?? '')} on ${String(p.data?.channel ?? '')}`))];
  return {
    status: 'failed',
    evidence: { looked_for: channel ? `${event} on ${channel}` : event, heard },
    error: `No ${event} arrived${channel ? ` on ${channel}` : ''} in ${Math.round(bound / 1000)} s.` + (heard.length ? ` The page heard: ${heard.join(', ')}.` : ' The page heard no live updates at all.'),
  };
}

/**
 * `wait_for <role> "<name>" [within=<N>s|<N>m]`: something appearing. `within` (qa-kit 0.75.0, owner 2026-12-21) is
 * this wait's own bound, for what a queued job brings (an AI draft, an export); it ends the moment the target shows.
 */
export async function waitFor(target: WalkTarget, withinMs?: number): Promise<WalkOutcome> {
  const bound = typeof withinMs === 'number' ? Math.min(Math.max(1000, Math.round(withinMs)), DELAY_MAX_MS) : undefined;
  const started = Date.now();
  const until = started + (bound ?? 20000);
  // Words inside a framed document (an email read before it goes) are on the page, as `expect text` has read them since
  // 2026-12-10: `wait_for text` never looked there and failed on an email everybody could see (Portify 2026-12-30).
  const framed = () => target[0] === 'text' && framedText().some((words) => norm(words).includes(norm(target[1])));
  let there = false;
  while (!(there = find(target[0], target[1]) !== null || framed()) && Date.now() < until) await sleep(200);
  if (!there) return missing(target);
  return passed(bound === undefined ? { appeared: `${target[0]} "${target[1]}"` } : { appeared: `${target[0]} "${target[1]}"`, after_ms: Date.now() - started, within_ms: bound });
}
