/**
 * A picture of what the tester's tab showed after a walk step (Portify plan walk-reliability 04a): the viewport as a
 * JPEG, at most 1280 wide, without the walk's own overlay. Best effort: a capture that fails returns null and never
 * fails the step (a cross-origin image or a canvas can refuse to be drawn).
 */
import { toJpeg } from 'html-to-image';

const MAX_WIDTH = 1280;
/** A 1x1 transparent GIF, drawn where an image could not be loaded. */
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

/**
 * An image from another site: re-fetching it to draw the picture is refused by CORS (a red console error in the
 * tester's tab, e.g. ui-avatars.com), so it is left out of the picture.
 */
function crossOrigin(node: Node): boolean {
  if (!(node instanceof HTMLImageElement)) return false;
  try {
    return new URL(node.currentSrc || node.src, window.location.href).origin !== window.location.origin;
  } catch {
    return false;
  }
}

/**
 * An element wholly below the visible area: it cannot be in the picture, and leaving it out moves nothing above it.
 * ⚠ Without this the capture cloned and styled the WHOLE page: a finance list of 390 cards froze the tab for ~55 s,
 * every request and timer on the page stalled behind it, and the next step failed "never settled" (2026-12-12). Only
 * BELOW is dropped: removing something above the fold would shift what the picture shows.
 */
function belowView(node: Node, height: number): boolean {
  if (!(node instanceof Element)) return false;
  const r = node.getBoundingClientRect();
  return r.height > 0 && r.top >= height;
}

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
      // Next's images share one address and differ only in the query: without it each was drawn as the first one read
      // (a phone's logo came out white on white).
      includeQueryParams: true,
      backgroundColor: '#ffffff',
      // A broken image (a 404 avatar) otherwise rejects the WHOLE capture: draw a blank in its place instead.
      imagePlaceholder: BLANK,
      style: window.scrollY > 0 ? { transform: `translateY(-${window.scrollY}px)` } : undefined,
      filter: (node) => !(node instanceof Element && node.hasAttribute('data-walk-overlay')) && !crossOrigin(node)
        && !belowView(node, height),
    });
    return dataUrlToBlob(url);
  } catch (e) {
    // Said, not thrown: a missing picture must be explainable, but it never fails the step.
    console.warn('[walk] no screenshot for this step:', e instanceof Error ? e.message : String(e));
    return null;
  }
}
