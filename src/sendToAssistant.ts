import type { AttachmentChip } from './types';

/**
 * "Send to <assistant>" for a document already on the platform (1.172.0; plan document-tools-2026-12-21, 05a).
 *
 * A page calls `sendToAssistant()` from a document's menu; the composer gains a chip for it WITHOUT uploading
 * anything. The chip's `id` is the product's OWN reference (e.g. `platform:checklist:123`), so it travels with the
 * message exactly like an uploaded file (`attachment_ids`), and the product resolves it to bytes on its server after
 * checking the asker may open that document. Nothing here knows what a reference means.
 *
 * ⚠ IT WORKS WHETHER OR NOT THE PANEL IS OPEN. A closed panel has no composer to receive an event, so a sent
 * document waits in a queue until a composer (with attachments on) mounts and takes it. An open composer takes it at
 * once from the event. Either way it lands on the ACTIVE conversation.
 */

export const SEND_TO_ASSISTANT_EVENT = 'ai:send-to-assistant';

export interface PlatformDocument {
  /** The product's own reference, resolved by its server. Becomes the chip's id. */
  ref: string;
  /** What the person sees on the chip. */
  name: string;
  mime: string;
  /** Bytes, when the page knows it (shown on the chip). */
  size?: number;
}

export interface SendToAssistantOptions {
  /**
   * A window event the product already listens to for opening its panel (Portify: `porter:open`). The package does
   * not own the panel's open state, so it asks the product the way the product's own buttons do.
   */
  openEvent?: string;
}

let waiting: PlatformDocument[] = [];

/** Adds a platform document to the assistant's composer and asks the product to open the panel. */
export function sendToAssistant(doc: PlatformDocument, options: SendToAssistantOptions = {}): void {
  if (!doc.ref || !doc.name) return;
  if (!waiting.some((d) => d.ref === doc.ref)) waiting = [...waiting, doc];
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(SEND_TO_ASSISTANT_EVENT, { detail: doc }));
  if (options.openEvent) window.dispatchEvent(new CustomEvent(options.openEvent));
}

/** The documents waiting for a composer, removed from the queue. */
export function takeSentDocuments(): PlatformDocument[] {
  const out = waiting;
  waiting = [];

  return out;
}

/** The chip a sent document becomes. `source: 'platform'` tells the composer there is nothing stored to delete. */
export function chipFor(doc: PlatformDocument): AttachmentChip {
  return { id: doc.ref, name: doc.name, mime: doc.mime, size: doc.size ?? 0, source: 'platform' };
}
