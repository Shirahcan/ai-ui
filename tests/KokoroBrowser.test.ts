import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fromModel = vi.fn();
const fromTokenizer = vi.fn();
const stream = vi.fn();
const env = { backends: { onnx: { wasm: {} as { proxy?: boolean } } } };

vi.mock('@huggingface/transformers', () => ({
  env,
  StyleTextToSpeech2Model: { from_pretrained: (...a: unknown[]) => fromModel(...a) },
  AutoTokenizer: { from_pretrained: (...a: unknown[]) => fromTokenizer(...a) },
}));
vi.mock('kokoro-js', () => ({
  KokoroTTS: class {
    stream = stream;
  },
}));

import { KOKORO_BROWSER_MODEL, KokoroBrowserVoice, kokoroBrowserSupport, wavBlob } from '../src/qa/narration/kokoroBrowser';

const audio = (n: number) => ({ audio: new Float32Array(n).fill(0.5), sampling_rate: 24000, toBlob: () => new Blob() });

describe('Kokoro in the creator browser (free-voice-narration 02b)', () => {
  beforeEach(() => {
    fromModel.mockResolvedValue({});
    fromTokenizer.mockResolvedValue({});
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ sha: KOKORO_BROWSER_MODEL.revision }) }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    env.backends.onnx.wasm = {};
  });

  it('uses WebAssembly when there is no graphics chip, and WebGPU when there is', async () => {
    expect(await kokoroBrowserSupport()).toMatchObject({ supported: true, device: 'wasm', downloaded: false });
    vi.stubGlobal('navigator', { ...navigator, gpu: { requestAdapter: async () => ({}) } });
    expect(await kokoroBrowserSupport()).toMatchObject({ supported: true, device: 'webgpu' });
  });

  it('says no when the upstream model moved, so the server keeps the voice the same', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ sha: 'something-else' }) }));
    expect(await kokoroBrowserSupport()).toMatchObject({ supported: false });
  });

  it('trusts the cache when the revision check cannot reach the network', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    expect(await kokoroBrowserSupport()).toMatchObject({ supported: true });
  });

  it('loads the pinned revision at full size, and WebAssembly off the main thread', async () => {
    await KokoroBrowserVoice.load('wasm');
    expect(fromModel).toHaveBeenCalledWith(KOKORO_BROWSER_MODEL.id, expect.objectContaining({ revision: KOKORO_BROWSER_MODEL.revision, dtype: 'fp32', device: 'wasm' }));
    expect(fromTokenizer).toHaveBeenCalledWith(KOKORO_BROWSER_MODEL.id, expect.objectContaining({ revision: KOKORO_BROWSER_MODEL.revision }));
    expect(env.backends.onnx.wasm.proxy).toBe(true);
  });

  it('names download and warm-up as two different waits', async () => {
    const seen: string[] = [];
    fromModel.mockImplementation(async (_id: string, o: { progress_callback: (e: object) => void }) => {
      o.progress_callback({ status: 'progress', file: 'onnx/model.onnx', loaded: 10, total: 100 });
      o.progress_callback({ status: 'done', file: 'onnx/model.onnx' });
      return {};
    });
    await KokoroBrowserVoice.load('webgpu', (p) => seen.push(p.phase === 'download' ? `download ${p.loaded}/${p.total}` : 'warmup'));
    expect(seen).toEqual(['download 10/100', 'warmup']);
  });

  it('speaks a caption sentence by sentence into one WAV in the profile voice', async () => {
    stream.mockImplementation(async function* () {
      yield { audio: audio(24000) };
      yield { audio: audio(12000) };
    });
    const voice = await KokoroBrowserVoice.load('webgpu');
    const clip = await voice.speak('First sentence. Second one.', 'af_bella', 1.1);

    expect(stream).toHaveBeenCalledWith('First sentence. Second one.', { voice: 'af_bella', speed: 1.1 });
    expect(clip.seconds).toBeCloseTo(1.5);
    expect(clip.blob.type).toBe('audio/wav');
    expect(clip.blob.size).toBe(44 + 36000 * 2);
  });

  it('refuses an empty result rather than keeping a silent clip', async () => {
    stream.mockImplementation(async function* () {});
    const voice = await KokoroBrowserVoice.load('webgpu');
    await expect(voice.speak('Hi.', 'af_heart')).rejects.toThrow(/no audio/);
  });

  it('writes a standard 16-bit mono WAV header', async () => {
    const blob = wavBlob(new Float32Array([0, 1, -1]), 24000);
    // jsdom's Blob has no arrayBuffer(); FileReader reads it the old way.
    const buffer = await new Promise<ArrayBuffer>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.readAsArrayBuffer(blob);
    });
    const view = new DataView(buffer);
    const tag = (at: number) => String.fromCharCode(...[0, 1, 2, 3].map((i) => view.getUint8(at + i)));
    expect([tag(0), tag(8), tag(36), view.getUint32(24, true), view.getUint16(34, true), view.getInt16(46, true)]).toEqual(['RIFF', 'WAVE', 'data', 24000, 16, 0x7fff]);
  });
});
