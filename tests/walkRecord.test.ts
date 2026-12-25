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
    const silence = { offset: { value: 1 }, connect: vi.fn(), start: vi.fn() };
    const ctx = { createConstantSource: () => silence, createMediaStreamDestination: () => ({ stream: { getAudioTracks: () => [destTrack] } }), close:vi.fn(async () => undefined), destination: {} };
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
    return { getDisplayMedia, video, destTrack, silence, tracks: () => streamTracks };
  }

  it('studio shares a tab and records the narration through its own audio track', async () => {
    const m = mocks(0);
    const rec = await startRecording('studio');

    expect(m.getDisplayMedia).toHaveBeenCalledWith(expect.objectContaining({ audio: false, video: expect.objectContaining({ displaySurface: 'browser' }) }));
    expect(m.tracks()).toEqual([m.video, m.destTrack]);
    // Chrome writes no file at all until some sound arrives, so silence runs from the start.
    expect(m.silence.offset.value).toBe(0);
    expect(m.silence.start).toHaveBeenCalled();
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

  it('holds the recording while the demo waits for a page, never while a caption is being read', async () => {
    mocks(0);
    const calls: string[] = [];
    class HeldRecorder {
      static isTypeSupported = () => true;
      state = 'inactive';
      ondataavailable = null;
      onstop: (() => void) | null = null;
      start() {
        this.state = 'recording';
      }
      pause() {
        this.state = 'paused';
        calls.push('pause');
      }
      resume() {
        this.state = 'recording';
        calls.push('resume');
      }
      stop() {
        this.onstop?.();
      }
    }
    vi.stubGlobal('MediaRecorder', HeldRecorder);
    const node = { connect: vi.fn(() => node) };
    vi.stubGlobal('AudioContext', vi.fn(() => ({
      createConstantSource: () => ({ offset: { value: 1 }, connect: vi.fn(), start: vi.fn() }),
      createMediaStreamDestination: () => ({ stream: { getAudioTracks: () => [track('audio')] } }), createMediaElementSource: () => node, close: vi.fn(async () => undefined), destination: {},
    })));
    let ended: () => void = () => undefined;
    vi.stubGlobal('Audio', class {
      crossOrigin = '';
      set onended(f: () => void) {
        ended = f;
      }
      set oncanplay(f: () => void) {
        f();
      }
      play = async () => undefined;
    });
    const rec = await startRecording('studio');

    rec.hold(true);
    expect(calls).toEqual(['pause']);
    const read = rec.playClip('/clip.mp3');
    expect(calls, 'a caption begins during the wait, so the recording goes on').toEqual(['pause', 'resume']);
    ended();
    await read;
    expect(calls, 'the page is still loading when the caption ends').toEqual(['pause', 'resume', 'pause']);
    rec.hold(false);
    expect(calls).toEqual(['pause', 'resume', 'pause', 'resume']);
  });

  it('cancel throws the recording away and releases the share', async () => {
    const m = mocks(1);
    const rec = await startRecording('browser');
    rec.cancel();
    expect(m.video.stop).toHaveBeenCalled();
  });
});
