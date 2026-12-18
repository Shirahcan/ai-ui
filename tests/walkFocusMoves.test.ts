import { afterEach, describe, expect, it } from 'vitest';
import { click, press, type } from '../src/qa/walk/actions';

/**
 * A walk's click and Tab move focus the way a real mouse and keyboard do (2026-12-18, Lead, a test-box demo): a walk
 * typed a title into a save-on-blur field, pressed Tab, clicked Done, passed every step, and the title was never saved,
 * because a synthetic key event and element.click() never blurred the field.
 */
afterEach(() => {
  document.body.innerHTML = '';
});

function saveOnBlurField(): { saved: string[] } {
  document.body.innerHTML =
    '<main><label for="t">Title</label><input id="t" /><input id="u" aria-label="Summary" />' +
    '<p id="plain">Some words</p><button id="done">Done</button></main>';
  const saved: string[] = [];
  document.getElementById('t')!.addEventListener('blur', (e) => saved.push((e.target as HTMLInputElement).value));
  return { saved };
}

describe('focus moves like a real person', () => {
  it('Tab leaves the field (it blurs and saves) and lands on the next control', async () => {
    const { saved } = saveOnBlurField();
    await type(['textbox', 'Title'], 'Spring news');
    expect(document.activeElement?.id).toBe('t');

    const out = await press('Tab');
    expect(saved).toEqual(['Spring news']);
    expect(document.activeElement?.id).toBe('u');
    expect(out.evidence?.focus_now).toBeTruthy();

    await press('Shift+Tab');
    expect(document.activeElement?.id).toBe('t');
  });

  it('a click focuses the button it presses, so the field before it blurs and saves', async () => {
    const { saved } = saveOnBlurField();
    await type(['textbox', 'Title'], 'Spring news');
    await click(['button', 'Done']);
    expect(saved).toEqual(['Spring news']);
    expect(document.activeElement?.id).toBe('done');
  });

  it('a click on something that cannot hold focus still takes it from the field', async () => {
    const { saved } = saveOnBlurField();
    await type(['textbox', 'Title'], 'Spring news');
    await click(['text', 'Some words']);
    expect(saved).toEqual(['Spring news']);
    expect(document.activeElement).toBe(document.body);
  });

  it('leaves focus alone when the press prevents it (a menu that keeps focus in its field)', async () => {
    const { saved } = saveOnBlurField();
    await type(['textbox', 'Title'], 'Spring news');
    document.getElementById('done')!.addEventListener('mousedown', (e) => e.preventDefault());
    await click(['button', 'Done']);
    expect(saved).toEqual([]);
    expect(document.activeElement?.id).toBe('t');
  });
});
