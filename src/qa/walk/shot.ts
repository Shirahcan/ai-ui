/**
 * A picture of what the tester's tab showed after a walk step (Portify plan walk-reliability 04a): the viewport as a
 * JPEG, at most 1280 wide, without the walk's own overlay. Best effort: a capture that fails returns null and never
 * fails the step (a cross-origin image or a canvas can refuse to be drawn).
 */
import { toJpeg } from 'html-to-image';

const MAX_WIDTH = 1280;

function dataUrlToBlob(url: string): Blob {
  const [head, body = ''] = url.split(',');
  const type = /data:([^;]+)/.exec(head ?? '')?.[1] ?? 'image/jpeg';
  const bytes = atob(body);
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) out[i] = bytes.charCodeAt(i);
  return new Blob([out], { type });
}

export async function shoot(): Promise<Blob | null> {
  if (typeof window === 'undefined' || !document.body) return null;
  try {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const scale = Math.min(1, MAX_WIDTH / Math.max(1, width));
    const url = await toJpeg(document.body, {
      quality: 0.6,
      width,
      height,
      canvasWidth: Math.round(width * scale),
      canvasHeight: Math.round(height * scale),
      pixelRatio: 1,
      skipFonts: true,
      cacheBust: false,
      backgroundColor: '#ffffff',
      style: window.scrollY > 0 ? { transform: `translateY(-${window.scrollY}px)` } : undefined,
      filter: (node) => !(node instanceof Element && node.hasAttribute('data-walk-overlay')),
    });
    return dataUrlToBlob(url);
  } catch {
    return null;
  }
}
