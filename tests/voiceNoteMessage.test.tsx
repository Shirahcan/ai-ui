import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAudioRecording, recordingExtension } from '../src/dictation/useAudioRecording';
import { VoiceNotePlayer } from '../src/dictation/VoiceNotePlayer';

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

function Recorder({ onRecorded }: { onRecorded: (b: Blob, s: number) => void }) {
  const r = useAudioRecording(onRecorded, { maxSeconds: 3 });
  return (
    <>
      <button onClick={r.start}>start</button>
      <button onClick={r.stop}>stop</button>
      <button onClick={r.cancel}>cancel</button>
      <output data-testid="state">{r.state}</output>
      <output data-testid="seconds">{r.seconds}</output>
    </>
  );
}

describe('a voice note sent as a message (1.164)', () => {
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

  it('hands the recording over on stop', async () => {
    const got = vi.fn();
    render(<Recorder onRecorded={got} />);

    fireEvent.click(screen.getByText('start'));
    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('recording'));
    fireEvent.click(screen.getByText('stop'));

    await waitFor(() => expect(got).toHaveBeenCalledTimes(1));
    expect(got.mock.calls[0]?.[0]).toBeInstanceOf(Blob);
    expect(screen.getByTestId('state').textContent).toBe('idle');
  });

  it('throws the recording away on cancel', async () => {
    const got = vi.fn();
    render(<Recorder onRecorded={got} />);

    fireEvent.click(screen.getByText('start'));
    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('recording'));
    fireEvent.click(screen.getByText('cancel'));

    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('idle'));
    expect(got).not.toHaveBeenCalled();
  });

  it('stops by itself at the limit', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const got = vi.fn();
    render(<Recorder onRecorded={got} />);

    fireEvent.click(screen.getByText('start'));
    await waitFor(() => expect(screen.getByTestId('state').textContent).toBe('recording'));
    await act(async () => {
      vi.advanceTimersByTime(3100);
    });

    await waitFor(() => expect(got).toHaveBeenCalledTimes(1));
    expect(got.mock.calls[0]?.[1]).toBe(3);
  });

  it('names the file by its format', () => {
    expect(recordingExtension('audio/webm;codecs=opus')).toBe('webm');
    expect(recordingExtension('audio/mp4')).toBe('m4a');
    expect(recordingExtension('audio/ogg')).toBe('ogg');
  });
});

describe('the voice note player', () => {
  it('keeps the words folded until asked', () => {
    render(<VoiceNotePlayer load={async () => new Blob()} durationMs={65000} transcriptStatus="ready" transcript="My biometrics letter arrived." />);

    expect(screen.getByText('1:05')).toBeTruthy();
    expect(screen.queryByText('My biometrics letter arrived.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Show what was said' }));
    expect(screen.getByText('My biometrics letter arrived.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hide what was said' }));
    expect(screen.queryByText('My biometrics letter arrived.')).toBeNull();
  });

  it('says when the words are on their way or could not be made', () => {
    const { rerender } = render(<VoiceNotePlayer load={async () => new Blob()} transcriptStatus="transcribing" />);
    expect(screen.getByText('Writing down what was said...')).toBeTruthy();

    rerender(<VoiceNotePlayer load={async () => new Blob()} transcriptStatus="failed" />);
    expect(screen.getByText(/could not be written down. The recording still plays/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Show what was said' })).toBeNull();
  });

  it('loads the recording once, on the first play, and says when it cannot', async () => {
    const load = vi.fn(async () => {
      throw new Error('403');
    });
    const onError = vi.fn();
    render(<VoiceNotePlayer load={load} transcriptStatus={null} onError={onError} />);

    fireEvent.click(screen.getByRole('button', { name: 'Play voice note' }));

    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('could not be loaded'));
    expect(load).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledTimes(1);
  });
});
