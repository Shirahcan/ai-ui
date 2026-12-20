import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Composer } from '../src/components/Composer';
import type { DictationConfig } from '../src/dictation/session';
import type { LiveVoiceAvailability } from '../src/dictation/voiceNote';

vi.mock('../src/dictation/microphone', () => ({
  microphoneSupported: () => true,
  openMicrophone: async () => ({ stream: {} as MediaStream, stop: () => {} }),
}));
vi.mock('../src/dictation/onDevicePreview', () => ({
  onDevicePreviewAvailable: async () => false,
  startOnDevicePreview: () => null,
}));

/** A MediaRecorder that records one chunk and stops when asked. */
class FakeRecorder {
  static isTypeSupported = () => true;
  state: 'inactive' | 'recording' = 'inactive';
  mimeType = 'audio/webm;codecs=opus';
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(public stream: { getTracks: () => Array<{ stop: () => void }> }) {}
  start() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['voice'], { type: this.mimeType }) });
    this.onstop?.();
  }
}

const usedUp: LiveVoiceAvailability = {
  liveAvailable: false, voiceNoteAvailable: true, retryAt: null, reason: 'daily_limit', voiceNoteMaxSeconds: 300,
};

function Harness({ config }: { config: DictationConfig }) {
  const [value, setValue] = useState('');
  return (
    <>
      <Composer value={value} onChange={setValue} onSend={() => {}} dictation={config} handsFree={{ active: false, onToggle: () => {} } as never} />
      <output data-testid="box">{value}</output>
    </>
  );
}

describe('the voice note offered when live dictation is used up', () => {
  beforeEach(() => {
    vi.stubGlobal('MediaRecorder', FakeRecorder);
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: async () => ({ getTracks: () => [{ stop: () => {} }] }) },
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('keeps the live microphone while live dictation is available', async () => {
    render(<Harness config={{ transcribe: async () => '', availability: async () => ({ ...usedUp, liveAvailable: true }), voiceNote: { upload: async () => 'x', poll: async () => ({ status: 'ready', text: '' }) } }} />);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Dictate' })).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Record a voice note' })).toBeNull();
  });

  it('swaps the microphone for a voice note, hides hands-free, and puts the words in the box unsent', async () => {
    const upload = vi.fn(async () => 'note-1');
    let status: 'transcribing' | 'ready' = 'transcribing';
    const poll = vi.fn(async () => ({ status, text: status === 'ready' ? 'Call me tomorrow about the offer.' : null }));
    render(<Harness config={{ transcribe: async () => '', availability: async () => usedUp, voiceNote: { upload, poll } }} />);

    const button = await screen.findByRole('button', { name: 'Record a voice note' });
    expect(screen.queryByRole('button', { name: 'Dictate' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Hands-free/ })).toBeNull();
    expect(screen.getByText(/Live dictation is resting/)).toBeTruthy();

    vi.useFakeTimers({ shouldAdvanceTime: true });
    await act(async () => {
      fireEvent.click(button);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop and write it down' }));
    });
    expect(upload).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Writing down your voice note/)).toBeTruthy();

    status = 'ready';
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    await waitFor(() => expect(screen.getByTestId('box').textContent).toBe('Call me tomorrow about the offer.'));
  });

  it('says so when the note could not be written down', async () => {
    render(<Harness config={{ transcribe: async () => '', availability: async () => usedUp, voiceNote: { upload: async () => 'n', poll: async () => ({ status: 'failed', text: null }) } }} />);

    const button = await screen.findByRole('button', { name: 'Record a voice note' });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await act(async () => {
      fireEvent.click(button);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop and write it down' }));
      await vi.advanceTimersByTimeAsync(2100);
    });
    expect(await screen.findByText(/could not be written down/)).toBeTruthy();
  });

  it('says no words were heard, not that it failed, when the note was silent (1.165.1)', async () => {
    render(<Harness config={{ transcribe: async () => '', availability: async () => usedUp, voiceNote: { upload: async () => 's', poll: async () => ({ status: 'ready', text: '  ' }) } }} />);

    const button = await screen.findByRole('button', { name: 'Record a voice note' });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await act(async () => {
      fireEvent.click(button);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Stop and write it down' }));
      await vi.advanceTimersByTimeAsync(2100);
    });
    expect(await screen.findByText(/No words were heard in that voice note/)).toBeTruthy();
    expect(screen.queryByText(/could not be written down/)).toBeNull();
  });
});

describe('the fallback never streams a voice to a browser vendor', () => {
  it('no dictation file starts the browser cloud SpeechRecognition', () => {
    const dir = join(__dirname, '../src/dictation');
    for (const file of readdirSync(dir)) {
      const source = readFileSync(join(dir, file), 'utf8');
      if (file === 'onDevicePreview.ts') {
        // The one sanctioned use: on-device only, refused otherwise.
        expect(source).toMatch(/processLocally|on-?device/i);
        continue;
      }
      expect(source, file).not.toMatch(/new\s+\(?\s*(window\.)?(webkit)?SpeechRecognition/);
    }
  });
});
