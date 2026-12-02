import { afterEach, describe, expect, it } from 'vitest';
import { click } from '../src/qa/walk/actions';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('a walk click presses like a person', () => {
  it('opens a menu whose trigger acts on pointerdown (Radix), and its item then gets exactly one click', async () => {
    document.body.innerHTML = '<button id="kebab" aria-label="Actions for invoice to Val">⋮</button><div id="menu" hidden><div role="menuitem" id="void">Void</div></div><p id="said"></p>';
    let clicks = 0;
    document.getElementById('kebab')!.addEventListener('pointerdown', () => {
      document.getElementById('menu')!.hidden = false;
    });
    document.getElementById('void')!.addEventListener('click', () => {
      clicks++;
      document.getElementById('said')!.textContent = 'Void this invoice?';
    });

    expect((await click(['button', 'Actions for invoice to Val'])).status).toBe('passed');
    expect(document.getElementById('menu')!.hidden).toBe(false);
    expect((await click(['menuitem', 'Void'])).status).toBe('passed');
    expect(clicks).toBe(1);
    expect(document.getElementById('said')!.textContent).toBe('Void this invoice?');
  });
});
