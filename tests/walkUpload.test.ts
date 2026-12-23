import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { upload } from '../src/qa/walk/actions';

/** An `upload button "..."` step finds a real button first, else the file field that carries the name itself. */
describe('a walk uploads a file', () => {
  const letter = new File(['x'], 'letter.pdf', { type: 'application/pdf' });

  // jsdom has no DataTransfer, and takes only its own FileList on a file field.
  beforeAll(() => {
    vi.stubGlobal('DataTransfer', class { items = { add: () => {} }; files = document.createElement('input').files ?? null; });
  });

  afterEach(() => { document.body.innerHTML = ''; });

  const changed = (id: string) => {
    const seen = vi.fn();
    document.getElementById(id)?.addEventListener('change', seen);
    return seen;
  };

  it('finds the file field named by its own label, among others drawn the same', async () => {
    document.body.innerHTML = `
      <label><input id="letter" type="file" aria-label="Upload Refusal letter">Upload</label>
      <label><input id="notes" type="file" aria-label="Upload Officer decision notes (GCMS)">Upload</label>`;
    const [first, second] = [changed('letter'), changed('notes')];

    expect((await upload(['button', 'Upload Officer decision notes (GCMS)'], letter)).status).toBe('passed');
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });

  it('still takes a real button of that name before a file field', async () => {
    document.body.innerHTML = `
      <label><input id="other" type="file" aria-label="Attach file">Upload</label>
      <section><div><div><div><button>Attach file</button><input id="mine" type="file"></div></div></div></section>`;
    const [other, mine] = [changed('other'), changed('mine')];

    expect((await upload(['button', 'Attach file'], letter)).status).toBe('passed');
    expect(mine).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveBeenCalled();
  });

  it('never takes a field that only shares some words, and says what it looked for', async () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<label><input id="letter" type="file" aria-label="Upload Refusal letter">Upload</label>';
    const seen = changed('letter');

    const step = upload(['button', 'Upload Refusal'], letter);
    await vi.advanceTimersByTimeAsync(21000);
    const outcome = await step;
    vi.useRealTimers();

    expect(outcome.status).toBe('failed');
    expect(outcome.error).toContain('No button "Upload Refusal"');
    expect(seen).not.toHaveBeenCalled();
  });
});
