import { afterEach, describe, expect, it, vi } from 'vitest';
import { RecordingRefused, startRecording } from '../src/qa/walk/record';

/** Recording a demo (Portify plan porter-walkthrough-demos 06d), with the browser's media APIs mocked. */
describe('startRecording', () => {
  afterEach(() => vi.unstubAllGlobals());

  const track = (kind: string) => ({ kind, stop: vi.fn() });

  function mocks(audioTracks: number) {
    const video = track('video');
    const audio = Array.from({ length: audioTracks }, () => track('audio'));
    const display = { getVideoTracks: () => [video], getAudioTracks: () => audio, getTracks: () => [video, ...audio] };
    const getDisplayMedia = vi.fn(async () => display);
    Object.defineProperty(navigator, 'mediaDevices', { value: { getDisplayMedia }, configurable: true });
    const destTrack = track('audio');
    const ctx = { createMediaStreamDestination: () => ({ stream: { getAudioTracks: () => [destTrack] } }), close: vi.fn(async () => undefined), destination: {} };
    vi.stubGlobal('AudioContext', vi.fn(() => ctx));
    let streamTracks: unknown[] = [];
    vi.stubGlobal('MediaStream', vi.fn((t: unknown[]) => {
      streamTracks = t;
      return { tracks: t };
    }));
    class FakeRecorder {
      static isTypeSupported = () => true;
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() {
        this.ondataavailable?.({ data: new Blob(['frames'], { type: 'video/webm' }) });
      }
      stop() {
        this.onstop?.();
      }
    }
    vi.stubGlobal('MediaRecorder', FakeRecorder);
    return { getDisplayMedia, video, destTrack, tracks: () => streamTracks };
  }

  it('studio shares a tab and records the narration through its own audio track', async () => {
    const m = mocks(0);
    const rec = await startRecording('studio');

    expect(m.getDisplayMedia).toHaveBeenCalledWith(expect.objectContaining({ audio: false, video: expect.objectContaining({ displaySurface: 'browser' }) }));
    expect(m.tracks()).toEqual([m.video, m.destTrack]);
    const file = await rec.stop();
    expect(file.type).toBe('video/webm');
    expect(file.size).toBeGreaterThan(0);
    expect(m.video.stop).toHaveBeenCalled();
  });

  it('browser voice refuses a screen shared without sound, saying why', async () => {
    const m = mocks(0);
    await expect(startRecording('browser')).rejects.toBeInstanceOf(RecordingRefused);
    await expect(startRecording('browser')).rejects.toThrow(/Share system audio/);
    expect(m.getDisplayMedia).toHaveBeenCalledWith(expect.objectContaining({ audio: true, systemAudio: 'include' }));
    expect(m.video.stop).toHaveBeenCalled();
  });

  it('cancel throws the recording away and releases the share', async () => {
    const m = mocks(1);
    const rec = await startRecording('browser');
    rec.cancel();
    expect(m.video.stop).toHaveBeenCalled();
  });
});
