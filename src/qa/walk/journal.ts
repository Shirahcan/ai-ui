/**
 * The walk journal (plan walk-sync-journal 01, owner 2026-12-06): one typed, append-only record of everything
 * transient in the tab while a walk, demo or assist is live. Checks read it AFTER a step settles, so a toast that came
 * and went, a request the click sent, or a page that reloaded is still known with its times, instead of being caught
 * (or missed) on the act.
 *
 * - Kept in sessionStorage per walk, so a full page load or reload never loses it (the tab's JavaScript does not
 *   survive one; sessionStorage does, for the same tab and origin).
 * - A rolling window: the oldest ENDED entries go first. An open entry (a request still in flight) is never dropped,
 *   because settle must still see it.
 * - Every entry is attributed to the walk step that was running when it began.
 */

export type JournalKind =
  | 'flash'
  | 'request'
  | 'load'
  | 'navigation'
  | 'dialog'
  | 'query'
  | 'push'
  | 'clipboard'
  | 'download'
  | 'window'
  | 'console'
  | 'validation';

export type JournalTone = 'success' | 'error' | 'warning' | 'info' | 'loading';

export type JournalValue = string | number | boolean | null;

export interface JournalEntry {
  /** Stable across loads. */
  id: string;
  kind: JournalKind;
  /** The walk step running when it began; null before the first step. */
  step: number | null;
  /** Began (ms epoch). */
  at: number;
  /** Gone, answered or closed (ms epoch). */
  ended?: number;
  /** Every text it showed, in order: a toast that went "Saving..." then "Saved" keeps both. */
  text?: string[];
  tone?: JournalTone;
  /** Kind-specific facts: method, path, status, href, channel, event, file... */
  data?: Record<string, JournalValue>;
}

export interface BeginFields {
  text?: string;
  tone?: JournalTone;
  data?: Record<string, JournalValue>;
  /** When it began, if earlier than now (a page load reads its own start from the browser). */
  at?: number;
  /** Already over (a page load, a copy to the clipboard). */
  ended?: number;
}

export interface UpdateFields {
  text?: string;
  tone?: JournalTone;
  data?: Record<string, JournalValue>;
}

/** The most entries kept in all, and of one kind. */
export const JOURNAL_MAX = 200;
export const JOURNAL_MAX_PER_KIND = 50;

const KEY = (walkId: string) => `qa-walk:journal:${walkId}`;

let walkId: string | null = null;
let entries: JournalEntry[] = [];
let step: number | null = null;
let seq = 0;
let flushQueued = false;
let pagehideBound = false;

function load(id: string): JournalEntry[] {
  try {
    const raw = sessionStorage.getItem(KEY(id));
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(list) ? (list as JournalEntry[]) : [];
  } catch {
    return [];
  }
}

/**
 * What the LAST page left open ended with it: a request it sent, a query it fetched, a toast it showed. This page can
 * never answer them, so read back open they would hold settle forever (2026-12-06: a demo reloaded while its voice list
 * was on its way stopped at its first caption, "still waiting on GET .../voices", on every load after). Each is closed
 * at the moment of reading, marked cut off; a request gets status 0, "it never got an answer".
 */
function cutOffByLoad(list: JournalEntry[]): JournalEntry[] {
  const now = Date.now();
  return list.map((e) => (e.ended !== undefined ? e : {
    ...e,
    ended: now,
    data: { ...(e.data ?? {}), cut_by_load: true, ...(e.kind === 'request' ? { status: 0 } : {}) },
  }));
}

/** Writes now. Storage that is full or blocked leaves the record in memory for this page. */
export function flushJournal(): void {
  flushQueued = false;
  if (!walkId) return;
  try {
    sessionStorage.setItem(KEY(walkId), JSON.stringify(entries));
  } catch {
    // Kept in memory: the next write tries again.
  }
}

function queueFlush(): void {
  if (flushQueued) return;
  flushQueued = true;
  const run = () => flushJournal();
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
  else setTimeout(run, 0);
}

/** Keeps the window: drops the oldest ENDED entries over a kind's limit, then over the total. Never an open one. */
function trim(): void {
  const dropOldestEnded = (pool: JournalEntry[], over: number) => {
    const drop = new Set<string>();
    for (const e of pool) {
      if (drop.size >= over) break;
      if (e.ended !== undefined) drop.add(e.id);
    }
    if (drop.size) entries = entries.filter((e) => !drop.has(e.id));
  };
  const kinds = new Set(entries.map((e) => e.kind));
  for (const kind of kinds) {
    const ofKind = entries.filter((e) => e.kind === kind);
    if (ofKind.length > JOURNAL_MAX_PER_KIND) dropOldestEnded(ofKind, ofKind.length - JOURNAL_MAX_PER_KIND);
  }
  if (entries.length > JOURNAL_MAX) dropOldestEnded(entries, entries.length - JOURNAL_MAX);
}

/**
 * Opens (or re-opens, after a load) the journal for this walk. Safe to call on every load: the record already kept
 * for the walk is read back, and another walk's is left alone.
 */
export function openJournal(forWalk: string): void {
  if (walkId === forWalk) return;
  walkId = forWalk;
  try {
    sessionStorage.setItem(OPEN_KEY, JSON.stringify({ walk: forWalk, at: Date.now() }));
  } catch {
    // Storage unavailable: the next load records from the runtime's adoption, as before.
  }
  entries = cutOffByLoad(load(forWalk));
  seq = entries.length;
  if (!pagehideBound && typeof window !== 'undefined') {
    pagehideBound = true;
    // A load is about to replace this page: write what is pending now, not on the next frame.
    window.addEventListener('pagehide', flushJournal);
  }
}

const OPEN_KEY = 'qa-walk:journal-open';

/** How long a journal this tab opened may be taken up on a new load before the runtime has confirmed its walk. */
export const KEPT_JOURNAL_MS = 6 * 60 * 60 * 1000;

/**
 * The walk whose journal this tab last opened, so a full load records from its FIRST request. Only a kept slow or
 * offline mode did that before; any other walk was taken up when the runtime had read it, after the page's own mount
 * requests had gone, so `expect request GET /intake/` after a same-page `goto` found nothing to read (Portify
 * 2026-12-19: intake.porter_guided#an-expired-link-is-refused, #employer-lands-on-the-prefilled-request-form). The
 * runtime forgets it at once if that walk is not live in this tab.
 */
export function keptJournalWalk(now: number = Date.now()): string | null {
  try {
    const kept = JSON.parse(sessionStorage.getItem(OPEN_KEY) ?? 'null') as { walk?: unknown; at?: unknown } | null;
    if (!kept || typeof kept.walk !== 'string' || kept.walk === '' || typeof kept.at !== 'number') return null;
    return now - kept.at < KEPT_JOURNAL_MS ? kept.walk : null;
  } catch {
    return null;
  }
}

const ACTION_KEY = (walkId: string) => `qa-walk:last-action:${walkId}`;

/**
 * When the walk's last action began, kept beside the journal so a full load keeps it too. EVENT checks read the journal
 * from this moment. Held only in the runtime's memory before, a `goto` that reloads the page it was already on (the
 * runtime's fresh load) reset it to 0, and the next `expect request` read the walk's WHOLE journal: it matched the
 * page's first load, from before `server clock by=15d`, and passed an expired link as 200 (Portify 2026-12-19,
 * intake.porter_guided#an-expired-link-is-refused).
 */
export function markAction(forWalk: string, at: number = Date.now()): void {
  try {
    sessionStorage.setItem(ACTION_KEY(forWalk), String(at));
  } catch {
    // Storage unavailable: the runtime's own memory still holds it for this load.
  }
}

/** When the walk's last action began, as kept across loads; 0 when none is kept. */
export function lastActionAt(forWalk: string): number {
  try {
    const at = Number(sessionStorage.getItem(ACTION_KEY(forWalk)));
    return Number.isFinite(at) ? at : 0;
  } catch {
    return 0;
  }
}

/** Ends the walk's record and forgets it (the walk is over). */
export function closeJournal(forWalk: string): void {
  try {
    sessionStorage.removeItem(KEY(forWalk));
    sessionStorage.removeItem(ACTION_KEY(forWalk));
    if (keptJournalWalk(0) === forWalk) sessionStorage.removeItem(OPEN_KEY);
  } catch {
    // Nothing kept to remove.
  }
  if (walkId === forWalk) {
    walkId = null;
    entries = [];
    step = null;
  }
}

/** Whether a walk's journal is open in this tab (the sources record only then). */
export function journalOpen(): boolean {
  return walkId !== null;
}

/** The step now running: every entry begun from here on is attributed to it. */
export function setJournalStep(n: number | null): void {
  step = n;
}

/** Records something that began. Returns its id, or '' when no walk is live (nothing is recorded then). */
export function begin(kind: JournalKind, fields: BeginFields = {}): string {
  if (!walkId) return '';
  seq += 1;
  const entry: JournalEntry = {
    id: `${Date.now().toString(36)}-${seq.toString(36)}`,
    kind,
    step,
    at: fields.at ?? Date.now(),
  };
  if (fields.ended !== undefined) entry.ended = fields.ended;
  if (fields.text !== undefined && fields.text !== '') entry.text = [fields.text];
  if (fields.tone) entry.tone = fields.tone;
  if (fields.data) entry.data = { ...fields.data };
  entries.push(entry);
  trim();
  queueFlush();
  return entry.id;
}

/** Adds to an entry: a new text (kept after the earlier ones, never twice in a row), a tone, more facts. */
export function update(id: string, patch: UpdateFields): void {
  const entry = entries.find((e) => e.id === id);
  if (!entry) return;
  if (patch.text !== undefined && patch.text !== '') {
    const text = entry.text ?? [];
    if (text[text.length - 1] !== patch.text) entry.text = [...text, patch.text];
  }
  if (patch.tone) entry.tone = patch.tone;
  if (patch.data) entry.data = { ...(entry.data ?? {}), ...patch.data };
  queueFlush();
}

/** Marks an entry over: gone, answered or closed. Ending twice keeps the first time. */
export function end(id: string, at: number = Date.now(), patch: UpdateFields = {}): void {
  const entry = entries.find((e) => e.id === id);
  if (!entry) return;
  if (Object.keys(patch).length) update(id, patch);
  if (entry.ended === undefined) entry.ended = at;
  trim();
  queueFlush();
}

/** Everything begun at or after `since` (ms), oldest first, optionally of one kind. */
export function since(at: number, kind?: JournalKind): JournalEntry[] {
  return entries.filter((e) => e.at >= at && (kind === undefined || e.kind === kind));
}

/** Everything a step began, optionally of one kind. */
export function forStep(n: number, kind?: JournalKind): JournalEntry[] {
  return entries.filter((e) => e.step === n && (kind === undefined || e.kind === kind));
}

/** What has begun and not ended (a request in flight, a toast still showing), optionally of one kind. */
export function open(kind?: JournalKind): JournalEntry[] {
  return entries.filter((e) => e.ended === undefined && (kind === undefined || e.kind === kind));
}

/** How long an entry lasted (ms), or how long so far when it has not ended. */
export function duration(entry: JournalEntry, now: number = Date.now()): number {
  return (entry.ended ?? now) - entry.at;
}

/** The whole record, oldest first (a copy). */
export function journal(): JournalEntry[] {
  return entries.map((e) => ({ ...e, text: e.text ? [...e.text] : undefined, data: e.data ? { ...e.data } : undefined }));
}
