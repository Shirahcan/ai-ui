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

  it('sends no mouse press and moves no focus when the pointerdown is cancelled, as a browser does (2026-12-24)', async () => {
    document.body.innerHTML = '<input id="amount" /><button id="kebab" aria-label="Actions for the dispute">⋮</button>';
    const kebab = document.getElementById('kebab')!;
    const heard: string[] = [];
    for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
      kebab.addEventListener(type, (e) => { heard.push(type); if (type === 'pointerdown') e.preventDefault(); });
    }
    document.getElementById('amount')!.focus();

    expect((await click(['button', 'Actions for the dispute'])).status).toBe('passed');
    expect(heard).toEqual(['pointerdown', 'pointerup', 'click']); // what Chromium sends for a real mouse
    expect(document.activeElement?.id).toBe('amount');
  });

  it('clicks inside the named container only, never the same-named link before it (qa-kit 0.59.0)', async () => {
    document.body.innerHTML = '<aside><a href="#all" id="side">Messages</a></aside><nav aria-label="Case sections"><a href="#case" id="tab">Messages</a></nav>';
    const hits: string[] = [];
    for (const id of ['side', 'tab']) document.getElementById(id)!.addEventListener('click', (e) => { e.preventDefault(); hits.push(id); });

    const inside = () => document.querySelector('nav[aria-label="Case sections"]');
    expect((await click(['link', 'Messages'], inside)).status).toBe('passed');
    expect(hits).toEqual(['tab']);
  });
});
