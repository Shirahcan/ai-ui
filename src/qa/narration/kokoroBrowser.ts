/**
 * Kokoro-82M in the demo creator's own browser (Portify plan free-voice-narration 02b, 2026-12-19).
 *
 * "Process narration" makes every caption's clip ONCE and keeps it with the demo. The creator's browser is the first
 * place that tries (owner D6): free, unlimited, and on a computer with a graphics chip much faster than the test box's
 * CPU. Anything this browser cannot do falls to the server (ai-service: Kokoro on the box, then Gemini).
 *
 * ⚠ THE SAME VOICE ON BOTH SIDES. The server runs the same Kokoro v1.0 weights and voice ids (kokoro-onnx, fp32), so
 * this uses fp32 on every device, never a quantised copy that sounds slightly different.
 *
 * ⚠ PINNED. The model and tokenizer load at {@link KOKORO_BROWSER_MODEL}.revision. kokoro-js fetches its voice files
 * from the repo's `main`, which it does not let a caller pin, so {@link kokoroBrowserSupport} checks that `main` is
 * still that revision; if the repo moved, this browser path says no and the server makes the clips.
 *
 * ⚠ DOWNLOAD ONCE, WARM UP EVERY TIME (owner report 2026-12-19). ~330 MB the first time in a browser profile, kept
 * in the browser's Cache Storage; then every page load still reads it into memory and prepares it for the graphics
 * chip. {@link KokoroBrowserVoice.load} reports the two as different phases so the screen can name them.
 *
 * kokoro-js and @huggingface/transformers are OPTIONAL peers, imported only when this is used: a product that never
 * processes narration never downloads them.
 */

export const KOKORO_BROWSER_MODEL = {
  id: 'onnx-community/Kokoro-82M-v1.0-ONNX',
  /** The repo's commit on 2026-12-19 (unchanged since 2025-02-08). */
  revision: '1939ad2a8e416c0acfeecc08a694d14ef25f2231',
  dtype: 'fp32',
  /** model.onnx at fp32 plus the tokenizer; voices (~0.5 MB each) come on first use. */
  downloadBytes: 326_000_000,
} as const;

/** What a kept clip records as its maker: the same string for every clip of one demo, so a demo never mixes voices. */
export const KOKORO_BROWSER_PROVIDER = `kokoro-browser@${KOKORO_BROWSER_MODEL.revision.slice(0, 12)}`;

export type KokoroDevice = 'webgpu' | 'wasm';

export type KokoroSupport =
  | { supported: true; device: KokoroDevice; downloaded: boolean }
  | { supported: false; reason: string };

export type KokoroLoadProgress =
  | { phase: 'download'; loaded: number; total: number }
  | { phase: 'warmup' };

export type KokoroClip = { blob: Blob; seconds: number; tookMs: number };

const MODEL_FILE = `https://huggingface.co/${KOKORO_BROWSER_MODEL.id}/resolve/${KOKORO_BROWSER_MODEL.revision}/onnx/model.onnx`;

type Gpu = { requestAdapter(): Promise<unknown | null> };

async function hasWebGpu(): Promise<boolean> {
  const gpu = (globalThis.navigator as Navigator & { gpu?: Gpu } | undefined)?.gpu;
  if (!gpu) return false;
  try {
    return (await gpu.requestAdapter()) !== null;
  } catch {
    return false;
  }
}

/** True when this browser profile already holds the pinned model (so no download, only the warm-up). */
export async function isKokoroDownloaded(): Promise<boolean> {
  try {
    if (typeof caches === 'undefined') return false;
    const cache = await caches.open('transformers-cache');
    return (await cache.match(MODEL_FILE)) !== undefined;
  } catch {
    return false;
  }
}

/** The repo's `main` must still be the pinned revision (the voice files are read from `main`). Offline -> trust the cache. */
async function upstreamStillPinned(): Promise<boolean> {
  try {
    const res = await fetch(`https://huggingface.co/api/models/${KOKORO_BROWSER_MODEL.id}/revision/main`);
    if (!res.ok) return true;
    const body = (await res.json()) as { sha?: string };
    return body.sha === undefined || body.sha === KOKORO_BROWSER_MODEL.revision;
  } catch {
    return true;
  }
}

/**
 * Can this browser make the clips? Cheap: no model is loaded. WebGPU is preferred; plain WebAssembly works everywhere
 * but is slow, which the caller learns from the first clip's timing (see {@link KokoroBrowserVoice.speak}).
 */
export async function kokoroBrowserSupport(): Promise<KokoroSupport> {
  if (typeof window === 'undefined' || typeof WebAssembly === 'undefined') {
    return { supported: false, reason: 'This browser cannot run the voice model.' };
  }
  if (!(await upstreamStillPinned())) {
    return { supported: false, reason: 'The voice model was updated upstream, so the server will make the clips to keep one voice.' };
  }
  const device: KokoroDevice = (await hasWebGpu()) ? 'webgpu' : 'wasm';
  return { supported: true, device, downloaded: await isKokoroDownloaded() };
}

/** Ask the browser not to clear the model under disk pressure. Best effort: a refusal only means it may be re-downloaded. */
export async function keepKokoroDownloaded(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

type RawAudioLike = { audio: Float32Array; sampling_rate: number; toBlob(): Blob };
type SplitterLike = { push(...text: string[]): void; close(): void };
type KokoroLike = {
  stream(text: SplitterLike, options: { voice: string; speed: number }): AsyncIterable<{ audio: RawAudioLike }>;
};

function join(parts: RawAudioLike[]): { samples: Float32Array; rate: number } {
  const rate = parts[0]?.sampling_rate ?? 24000;
  const samples = new Float32Array(parts.reduce((n, p) => n + p.audio.length, 0));
  let at = 0;
  for (const p of parts) {
    samples.set(p.audio, at);
    at += p.audio.length;
  }
  return { samples, rate };
}

/** 16-bit mono WAV: what the server's upload check and every browser's <audio> accept. */
export function wavBlob(samples: Float32Array, rate: number): Blob {
  const data = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, s: string) => [...s].forEach((c, i) => data.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  data.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  data.setUint32(16, 16, true);
  data.setUint16(20, 1, true);
  data.setUint16(22, 1, true);
  data.setUint32(24, rate, true);
  data.setUint32(28, rate * 2, true);
  data.setUint16(32, 2, true);
  data.setUint16(34, 16, true);
  text(36, 'data');
  data.setUint32(40, samples.length * 2, true);
  samples.forEach((v, i) => data.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true));
  return new Blob([data.buffer], { type: 'audio/wav' });
}

/**
 * One loaded model, kept for a whole Process narration run (load it once, never per caption).
 */
export class KokoroBrowserVoice {
  private constructor(private readonly tts: KokoroLike, private readonly Splitter: new () => SplitterLike, readonly device: KokoroDevice) {}

  static async load(device: KokoroDevice, onProgress?: (p: KokoroLoadProgress) => void): Promise<KokoroBrowserVoice> {
    const [{ KokoroTTS, TextSplitterStream }, transformers] = await Promise.all([import('kokoro-js'), import('@huggingface/transformers')]);
    // WebAssembly runs in onnxruntime's own worker, so the page never freezes while a caption is made.
    const wasm = transformers.env.backends.onnx.wasm as { proxy?: boolean } | undefined;
    if (device === 'wasm' && wasm) wasm.proxy = true;

    const files = new Map<string, { loaded: number; total: number }>();
    let warming = false;
    const progress_callback = (e: { status: string; file?: string; loaded?: number; total?: number }) => {
      if (e.status === 'progress' && e.file) {
        files.set(e.file, { loaded: e.loaded ?? 0, total: e.total ?? 0 });
        const sum = [...files.values()].reduce((a, f) => ({ loaded: a.loaded + f.loaded, total: a.total + f.total }), { loaded: 0, total: 0 });
        onProgress?.({ phase: 'download', ...sum });
      } else if ((e.status === 'done' || e.status === 'ready') && !warming) {
        warming = true;
        onProgress?.({ phase: 'warmup' });
      }
    };
    const options = { revision: KOKORO_BROWSER_MODEL.revision, progress_callback };
    const [model, tokenizer] = await Promise.all([
      transformers.StyleTextToSpeech2Model.from_pretrained(KOKORO_BROWSER_MODEL.id, { ...options, dtype: KOKORO_BROWSER_MODEL.dtype, device }),
      transformers.AutoTokenizer.from_pretrained(KOKORO_BROWSER_MODEL.id, options),
    ]);
    const Ctor = KokoroTTS as unknown as new (m: unknown, t: unknown) => KokoroLike;
    return new KokoroBrowserVoice(new Ctor(model, tokenizer), TextSplitterStream, device);
  }

  /**
   * One caption, spoken sentence by sentence (kokoro-js silently cuts a single input at ~510 tokens) and joined.
   * `voice` is the profile's Kokoro voice id, e.g. "af_bella".
   *
   * ⚠ Never hand `stream()` the plain text: kokoro-js 1.2.1 puts it in a splitter it never closes, then waits for more
   * for ever, so no caption was ever finished in a browser (2026-12-23). A splitter of our own is closed here.
   */
  async speak(text: string, voice: string, speed = 1): Promise<KokoroClip> {
    const started = performance.now();
    const parts: RawAudioLike[] = [];
    const whole = new this.Splitter();
    whole.push(text);
    whole.close();
    for await (const chunk of this.tts.stream(whole, { voice, speed })) parts.push(chunk.audio);
    if (parts.length === 0) throw new Error('The voice model returned no audio for this caption.');
    const { samples, rate } = join(parts);
    return { blob: wavBlob(samples, rate), seconds: samples.length / rate, tookMs: performance.now() - started };
  }
}
