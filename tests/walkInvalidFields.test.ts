import { beforeEach, describe, expect, it } from 'vitest';
import { invalidFields } from '../src/qa/walk/screen';

/**
 * After a save the page refused (owner 2026-12-08), what the page marks as missing or wrong is what Porter fills before
 * submitting again: flagged fields, fields the browser refuses, and a form's own error lines. Never a value.
 */
describe('invalidFields', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('names a field the page flags, one the browser refuses, and a form error, never a value', () => {
    document.body.innerHTML = `
      <form>
        <label for="t">Message title</label><input id="t" aria-invalid="true" value="secret words" />
        <label for="c">Message content</label><textarea id="c" required></textarea>
        <p role="alert">Give the message a title.</p>
      </form>
      <div role="alert">Messages</div>`;
    const found = invalidFields();
    expect(found.some((f) => f.startsWith('field "Message title"'))).toBe(true);
    expect(found.some((f) => f.startsWith('field "Message content"'))).toBe(true);
    expect(found).toContain('says "Give the message a title."');
    expect(found.join(' ')).not.toContain('secret words');
    expect(found.join(' ')).not.toContain('says "Messages"');
  });

  it('is empty when nothing is marked, and ignores Porter chrome', () => {
    document.body.innerHTML = `
      <form><label for="t">Title</label><input id="t" value="ok" /></form>
      <div data-porter-chrome><form><input aria-label="Ask Porter" aria-invalid="true" /></form></div>`;
    expect(invalidFields()).toEqual([]);
  });
});
