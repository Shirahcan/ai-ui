import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AssistantChat, AUTO_READ_KEY, VOICE_KEY_PREFIX, voiceOptionLabel } from '../src/components/AssistantChat';
import { genderOfVoiceName, pickBrowserVoice } from '../src/speech/browserVoice';
import { Composer } from '../src/components/Composer';
import { readReadFrom } from '../src/messages/kinds';
import { plainForSpeech } from '../src/speech/readAloud';
import { useAssistantShortcut } from '../src/useAssistantShortcut';
import { useHandsFree } from '../src/dictation/useHandsFree';
import type { Dictation } from '../src/dictation/useDictation';
import type { AssistantTheme } from '../src/theme';
import type { PanelMessage } from '../src/types';

/**
 * The panel's extras (1.34.0, owner 2026-11-06): read aloud, edit, ask again, "Use this", the records
 * an answer was read from, "@" and "/" in the box, and Ctrl+/. Every one is OFF until a product asks.
 */
const THEME: AssistantTheme = {
  surface: '#fff', fg: '#111', muted: '#666', border: '#ddd', accent: '#4361EE', accentFg: '#fff', accentSoft: '#eef',
};

const rows: PanelMessage[] = [
  { id: 'u1', role: 'user', text: 'What did the client say about her spouse?' },
  {
    id: 'a1', role: 'assistant', text: 'She said **her spouse** will come.',
    meta: { read_from: [{ label: 'Call transcript, 5 Nov', href: '/consultant/cases/1' }, { label: 'Evil', href: '//evil.example' }] },
  },
];

describe('speech text', () => {
  it('reads the words, not the Markdown', () => {
    expect(plainForSpeech('**$1,800** is due.\n- [Pay now](/pay)\n| a | b |\n|---|---|')).toBe('$1,800 is due.\nPay now\n, a , b ,');
  });
});

describe('read_from', () => {
  it('keeps same-site links only', () => {
    expect(readReadFrom(rows[1]!.meta as never)).toEqual([
      { label: 'Call transcript, 5 Nov', href: '/consultant/cases/1' },
      { label: 'Evil' },
    ]);
  });
});

describe('AssistantChat extras', () => {
  beforeEach(() => {
    // jsdom has neither layout nor scrollTo; the autoscroll inside the panel calls it.
    Object.defineProperty(Element.prototype, 'scrollTo', { value: vi.fn(), configurable: true });
    const synth = { cancel: vi.fn(), speak: vi.fn(), getVoices: () => [] };
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: class { lang = ''; voice = null; onend = null; onerror = null; constructor(public text: string) {} },
      configurable: true,
    });
  });
  afterEach(() => {
    delete (window as { speechSynthesis?: unknown }).speechSynthesis;
    delete (window as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance;
  });

  it('shows none of them unless the product asks', () => {
    render(<AssistantChat theme={THEME} title="Porter" messages={rows} onSend={vi.fn()} />);

    expect(screen.queryByLabelText('Read this answer aloud')).toBeNull();
    expect(screen.queryByLabelText('Edit this question')).toBeNull();
    expect(screen.queryByLabelText('Ask this again')).toBeNull();
    expect(screen.queryByText('Use this')).toBeNull();
    expect(screen.queryByText('Call transcript, 5 Nov')).toBeNull();
  });

  it('reads aloud, edits, asks again, uses the answer and names what it read', () => {
    const onSend = vi.fn();
    const onUse = vi.fn();
    const onOpenSource = vi.fn();
    render(
      <AssistantChat
        theme={THEME}
        title="Porter"
        messages={rows}
        onSend={onSend}
        extras={{ readAloud: true, editLast: true, askAgain: true, sources: true, onOpenSource, useThis: [{ key: 'note', label: 'Save as a case note', onUse }] }}
      />,
    );

    fireEvent.click(screen.getByLabelText('Read this answer aloud'));
    expect(window.speechSynthesis.speak).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Stop reading aloud')).toBeTruthy();

    fireEvent.click(screen.getByLabelText('Edit this question'));
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('What did the client say about her spouse?');

    fireEvent.click(screen.getByLabelText('Ask this again'));
    expect(onSend).toHaveBeenCalledWith('What did the client say about her spouse?', { input: 'ask_again' });

    fireEvent.click(screen.getByText('Use this'));
    fireEvent.click(screen.getByText('Save as a case note'));
    expect(onUse).toHaveBeenCalledWith('She said **her spouse** will come.', expect.objectContaining({ id: 'a1' }));

    fireEvent.click(screen.getByText('Call transcript, 5 Nov'));
    expect(onOpenSource).toHaveBeenCalledWith('/consultant/cases/1');

    // A question put back with the pencil and sent again is recorded as an edit (1.36.0).
    fireEvent.click(screen.getByLabelText('Edit this question'));
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter' });
    expect(onSend).toHaveBeenLastCalledWith('What did the client say about her spouse?', { input: 'edit' });
    expect(screen.getByText('Evil').tagName).toBe('SPAN');
  });

  it('"Read answers aloud" in the side panel reads each new answer once, never the history (owner 2026-12-19)', () => {
    window.localStorage.removeItem(AUTO_READ_KEY);
    const props = { theme: THEME, title: 'Porter', onSend: vi.fn(), extras: { readAloud: true } };
    const { rerender } = render(<AssistantChat {...props} messages={rows} />);

    fireEvent.click(screen.getByLabelText('Open the menu: new conversation and history'));
    const toggle = screen.getByRole('switch', { name: /Read answers aloud/ });
    expect(toggle.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-checked')).toBe('true');
    expect(window.localStorage.getItem(AUTO_READ_KEY)).toBe('1');
    // Turning it on reads nothing already on screen.
    expect(window.speechSynthesis.speak).not.toHaveBeenCalled();

    // An answer loaded with the history (never seen streaming) stays silent.
    rerender(<AssistantChat {...props} messages={[...rows, { id: 'u2', role: 'user', text: 'And?' }, { id: 'old', role: 'assistant', text: 'From the history.' }]} />);
    expect(window.speechSynthesis.speak).not.toHaveBeenCalled();

    // A turn asked here: the streaming preview carries its own id, the finished answer a new one (as the conversation
    // hook does). It is read once.
    const asked = [...rows, { id: 'u3', role: 'user' as const, text: 'When?' }];
    rerender(<AssistantChat {...props} busy messages={asked} />);
    rerender(<AssistantChat {...props} busy messages={[...asked, { id: 'aiui-streaming-preview', role: 'assistant', text: 'Friday', streaming: true }]} />);
    expect(window.speechSynthesis.speak).not.toHaveBeenCalled();
    rerender(<AssistantChat {...props} messages={[...asked, { id: 'a3', role: 'assistant', text: 'Friday at noon.' }]} />);
    expect(window.speechSynthesis.speak).toHaveBeenCalledTimes(1);
    rerender(<AssistantChat {...props} messages={[...asked, { id: 'a3', role: 'assistant', text: 'Friday at noon.' }]} />);
    expect(window.speechSynthesis.speak).toHaveBeenCalledTimes(1);

    // A turn that fails never reads the answer before it.
    const failed = [...asked, { id: 'a3', role: 'assistant' as const, text: 'Friday at noon.' }, { id: 'u4', role: 'user' as const, text: 'Where?' }];
    rerender(<AssistantChat {...props} busy messages={failed} />);
    rerender(<AssistantChat {...props} messages={failed} />);
    expect(window.speechSynthesis.speak).toHaveBeenCalledTimes(1);
    window.localStorage.removeItem(AUTO_READ_KEY);
  });

  it('has no read-aloud switch when the product has not turned read aloud on', () => {
    render(<AssistantChat theme={THEME} title="Porter" messages={rows} onSend={vi.fn()} threads={{ items: [], onSelect: vi.fn() } as never} />);
    fireEvent.click(screen.getByLabelText('Open the menu: new conversation and history'));
    expect(screen.queryByRole('switch', { name: /Read answers aloud/ })).toBeNull();
  });

  it('offers the assistant\'s voices, remembers a pick per assistant and sends it with the reading (owner 2026-12-19)', async () => {
    window.localStorage.removeItem(`${VOICE_KEY_PREFIX}porter`);
    const start = vi.fn(() => new Promise<{ id: string; sentences: string[] }>(() => undefined));
    const studioVoice = {
      owner: 'porter',
      start,
      poll: vi.fn(),
      fetchClip: vi.fn(),
      voices: vi.fn(async () => ({ default: 'voice_michael', voices: [
        { id: 'voice_michael', label: 'Michael', gender: 'male' as const, accent: 'American' },
        { id: 'voice_emma', label: 'Emma', gender: 'female' as const, accent: 'British' },
      ] })),
    };
    Object.defineProperty(window, 'Audio', { value: function Audio() {}, configurable: true });
    render(<AssistantChat theme={THEME} title="Porter" messages={rows} onSend={vi.fn()} extras={{ readAloud: true, studioVoice }} />);
    fireEvent.click(screen.getByLabelText('Open the menu: new conversation and history'));

    const select = (await screen.findByRole('combobox')) as HTMLSelectElement;
    expect(select.value).toBe('voice_michael');
    expect([...select.options].map((o) => o.text)).toEqual(['Michael, male, American (default)', 'Emma, female, British']);

    fireEvent.change(select, { target: { value: 'voice_emma' } });
    expect(window.localStorage.getItem(`${VOICE_KEY_PREFIX}porter`)).toBe('voice_emma');
    fireEvent.click(screen.getAllByLabelText('Read this answer aloud')[0] as HTMLElement);
    expect(start).toHaveBeenCalledWith(expect.any(String), undefined, 'voice_emma');

    // Back to the default: nothing is stored, and the reading names no voice.
    fireEvent.change(select, { target: { value: 'voice_michael' } });
    expect(window.localStorage.getItem(`${VOICE_KEY_PREFIX}porter`)).toBeNull();
  });
});

describe('the browser voice keeps the picked voice\'s gender and accent', () => {
  const v = (name: string, lang: string, localService = true) => ({ name, lang, localService }) as SpeechSynthesisVoice;
  const device = [v('Microsoft David - English (United States)', 'en-US'), v('Microsoft Zira - English (United States)', 'en-US'),
    v('Google UK English Female', 'en-GB', false), v('Google UK English Male', 'en-GB', false), v('Amélie', 'fr-CA')];

  it('reads a gender from well-known names, and nothing from a name that says none', () => {
    expect(genderOfVoiceName('Microsoft David - English (United States)')).toBe('male');
    expect(genderOfVoiceName('Google UK English Female')).toBe('female');
    expect(genderOfVoiceName('Google US English')).toBeNull();
  });

  it('picks the same gender, then the accent\'s region, within the language', () => {
    expect(pickBrowserVoice(device, { lang: 'en-US', gender: 'male' })?.name).toContain('David');
    expect(pickBrowserVoice(device, { lang: 'en-US', gender: 'female' })?.name).toContain('Zira');
    expect(pickBrowserVoice(device, { lang: 'en', gender: 'male', accent: 'British' })?.name).toBe('Google UK English Male');
    expect(pickBrowserVoice(device, { lang: 'fr-CA', gender: 'male' })?.name).toBe('Amélie');
    expect(pickBrowserVoice(device, { lang: 'de' })).toBeUndefined();
  });

  it('labels a voice by name, then how it sounds', () => {
    expect(voiceOptionLabel({ id: 'x', label: 'Neutral', gender: 'neutral', accent: null }, false)).toBe('Neutral');
  });
});

function Box(props: Partial<Parameters<typeof Composer>[0]>) {
  const [value, setValue] = useState('');

  return <Composer {...props} value={value} onChange={setValue} onSend={vi.fn()} />;
}

const box = () => screen.getByRole('textbox') as HTMLTextAreaElement;

describe('"/" and "@" in the box', () => {
  it('"/" lists the commands and fills the box with the pick, without sending', () => {
    const onSend = vi.fn();
    render(<Box onSend={onSend} slashCommands={[{ key: 'move', label: 'Move a meeting', prompt: 'Move my meeting with ' }, { key: 'note', label: 'Add a note', prompt: 'Add a note: ' }]} />);

    fireEvent.change(box(), { target: { value: '/mo', selectionStart: 3 } });
    expect(screen.getByText('Move a meeting')).toBeTruthy();
    expect(screen.queryByText('Add a note')).toBeNull();

    fireEvent.keyDown(box(), { key: 'Enter' });
    expect(box().value).toBe('Move my meeting with ');
    expect(onSend).not.toHaveBeenCalled();
  });

  it('"@" searches and writes the pick into the message', async () => {
    vi.useFakeTimers();
    const search = vi.fn(async () => [{ id: 'c1', label: 'Study Visa (Maria Garcia)', detail: 'MKT-1', insert: 'Study Visa (Maria Garcia) MKT-1' }]);
    render(<Box mentions={{ search }} />);

    fireEvent.change(box(), { target: { value: 'Summarise @mar', selectionStart: 14 } });
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    vi.useRealTimers();
    expect(search).toHaveBeenCalledWith('mar');

    fireEvent.click(await screen.findByText('Study Visa (Maria Garcia)'));
    expect(box().value).toBe('Summarise Study Visa (Maria Garcia) MKT-1 ');
  });
});

function Shortcut({ onToggle }: { onToggle: () => void }) {
  useAssistantShortcut(onToggle);

  return null;
}

describe('Ctrl+/', () => {
  it('toggles the assistant, except inside a region that keeps the key', () => {
    const onToggle = vi.fn();
    render(<><Shortcut onToggle={onToggle} /><div data-ai-shortcut-off=""><input aria-label="code" /></div></>);

    fireEvent.keyDown(window, { key: '/', ctrlKey: true });
    expect(onToggle).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(screen.getByLabelText('code'), { key: '/', ctrlKey: true });
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});


describe('hands-free', () => {
  const dictation = (over: Partial<Dictation> = {}): Dictation => ({
    state: 'idle', level: 0, preview: '', message: null, supported: true, listening: false,
    start: vi.fn(), stop: vi.fn(), toggle: vi.fn(), ...over,
  });

  it('opens the microphone on the person\'s turn and closes it while the answer is read', () => {
    const idle = dictation();
    const { rerender } = renderHook((p: { d: Dictation; suspended: boolean; busy: boolean }) =>
      useHandsFree({ active: true, suspended: p.suspended }, p.d, p.busy, '', vi.fn()), { initialProps: { d: idle, suspended: false, busy: false } });
    expect(idle.start).toHaveBeenCalledTimes(1);

    const listening = dictation({ state: 'listening', listening: true });
    rerender({ d: listening, suspended: true, busy: false });
    expect(listening.stop).toHaveBeenCalled();
  });

  it('after the person goes quiet: Stop, wait for every piece, then send', () => {
    vi.useFakeTimers();
    const send = vi.fn();
    const talking = dictation({ state: 'listening', listening: true, level: 0.5 });
    const { rerender } = renderHook((p: { d: Dictation; value: string }) =>
      useHandsFree({ active: true, suspended: false }, p.d, false, p.value, send), { initialProps: { d: talking, value: 'Move my' } });

    const quiet = dictation({ state: 'listening', listening: true, level: 0 });
    rerender({ d: quiet, value: 'Move my' });
    act(() => {
      vi.advanceTimersByTime(2200);
    });
    expect(quiet.stop).toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();

    // The last piece arrives while finishing; only at idle is the box sent.
    rerender({ d: dictation({ state: 'finishing' }), value: 'Move my call to Friday.' });
    expect(send).not.toHaveBeenCalled();
    rerender({ d: dictation({ state: 'idle' }), value: 'Move my call to Friday.' });
    expect(send).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});
