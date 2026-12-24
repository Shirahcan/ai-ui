/**
 * Which TAB drives a tab walk (owner 2026-12-16: "2 tabs are currently running the same walk ... it's not supposed to run
 * on your browser"). The server binds a walk to a BROWSER (its walk-device id, shared by every tab, because an
 * impersonation is the whole browser's), so every tab of that browser signed in as the tester used to take the same
 * steps: each click twice, each request doubled, phone runs stepped at desktop width by a wide sibling tab.
 *
 * Now one tab holds the walk: the tab that started it (`claimWalkHere`, called where Play / Run is pressed), else the
 * first to pick it up. It renews its hold on every tick; any other tab of the browser stays idle while the hold is
 * fresh, and takes over only once the holder has gone quiet (closed, crashed) for longer than a step can take.
 *
 * The tab's id lives in sessionStorage, so it survives the full page loads a walk makes in that tab (switching person),
 * while a second tab has its own.
 */

const TAB_KEY = 'qa-walk-tab';
const LEASE = (walkId: string) => `qa-walk-driver:${walkId}`;
/** The last claim by a Play press in this browser, for the walk the start returns a moment later. */
const PENDING = 'qa-walk-driver:pending';
/** Longer than any one step takes (settle waits 60 s at most), so a busy holder never loses the walk mid-step. */
export const LEASE_STALE_MS = 90_000;

let fallbackTab: string | null = null;

/**
 * Whether this document is a frame inside another page of the SAME product (a page builder's preview). It shares its
 * parent's sessionStorage, so it reads as the same tab and passes every check below, though the parent already drives:
 * the frame then took the step too and marked its own moment as the walk's last action, and the parent's
 * `expect request` looked only after that and found nothing (Portify 2026-12-24,
 * operations.website#admin-creates-a-page-and-marks-it-ready). A product framed by ANOTHER site is the only copy, and
 * may drive.
 */
export function framedByOwnPage(win: Window = window): boolean {
  try {
    return win.parent !== win && win.parent.location.origin === win.location.origin;
  } catch {
    return false; // Another site's page: its address may not be read.
  }
}

/** This tab's id for walks, kept for the tab's life (full loads included). */
export function walkTabId(): string {
  try {
    const kept = window.sessionStorage.getItem(TAB_KEY);
    if (kept) return kept;
    const made = typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(TAB_KEY, made);
    return made;
  } catch {
    fallbackTab ??= `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    return fallbackTab;
  }
}

interface Lease {
  tab: string;
  at: number;
}

function read(key: string): Lease | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const lease = JSON.parse(raw) as Lease;
    return typeof lease?.tab === 'string' && typeof lease?.at === 'number' ? lease : null;
  } catch {
    return null;
  }
}

function write(key: string, lease: Lease): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(lease));
  } catch {
    // Storage blocked: every tab then drives, as before; nothing better is possible without it.
  }
}

/**
 * Called where a walk is started in this tab (Play, Run, Walk it myself): the walk the server returns next is this tab's,
 * whichever tab happens to ask the server first.
 */
export function claimWalkHere(): void {
  write(PENDING, { tab: walkTabId(), at: Date.now() });
}

/** Every open tab says it is alive on this beat; a tab that stops (closed, crashed) is gone after {@link TAB_GONE_MS}. */
const ALIVE = (tab: string) => `qa-walk-tab-alive:${tab}`;
export const TAB_GONE_MS = 45_000;

/**
 * This tab is open (called on the runtime's beat, whether or not it is driving). A claim belongs to a TAB, and a tab that
 * is still open keeps its claim however long the walk's server steps take (2026-12-17, the test box: a walk started in
 * one tab ran ~100 s of server steps before its first browser step; the start's claim aged past the stale window, and
 * an idle second tab of the same browser took the `as` step and switched person under it).
 */
export function tabAlive(now: number = Date.now()): void {
  const mine = ALIVE(walkTabId());
  if (read(mine) === null) sweepGone(now);
  write(mine, { tab: walkTabId(), at: now });
}

/** How long a mark is kept after its last beat: far past any claim, so only tabs and walks long over are dropped. */
const KEEP_MARKS_MS = 24 * 60 * 60 * 1000;

/**
 * Drop the marks of tabs and walks from other days, once per tab, on its first beat. Nothing did, so a browser kept one
 * for every tab it ever opened (a tester's held about 150 on 2026-12-22).
 */
function sweepGone(now: number): void {
  try {
    const marks = Object.keys(window.localStorage).filter((k) => k.startsWith(ALIVE('')) || k.startsWith(LEASE('')));
    for (const key of marks) {
      const mark = read(key);
      if (mark !== null && now - mark.at > KEEP_MARKS_MS) window.localStorage.removeItem(key);
    }
  } catch {
    // Storage blocked: nothing was kept either.
  }
}

function stillOpen(tab: string, now: number): boolean {
  const beat = read(ALIVE(tab));
  return beat !== null && now - beat.at < TAB_GONE_MS;
}

/** A claim by another tab that still counts: recent, or its tab is still open. */
function claimedElsewhere(lease: Lease | null, me: string, now: number): boolean {
  return lease !== null && lease.tab !== me && (now - lease.at < LEASE_STALE_MS || stillOpen(lease.tab, now));
}

/**
 * May this tab take `walkId`'s steps? True when it holds the walk, or nobody else does (then it takes it). A Play press
 * in another tab wins a walk nobody holds yet, for as long as that tab stays open.
 */
export function driveWalkHere(walkId: string, now: number = Date.now()): boolean {
  const me = walkTabId();
  const held = read(LEASE(walkId));
  if (claimedElsewhere(held, me, now)) return false;
  if (!held && claimedElsewhere(read(PENDING), me, now)) return false;
  write(LEASE(walkId), { tab: me, at: now });
  return true;
}

/** How often a holding tab renews its claim, well inside {@link LEASE_STALE_MS}. */
export const LEASE_RENEW_MS = 15_000;

/**
 * Renew this tab's claim on `walkId` if it holds it (2026-12-17, Portify: the holder renewed only when it polled, and a
 * live walk's poll can be 120 s, or a long server step longer, so an idle second tab of the same browser read the hold
 * as stale after 90 s and took the next steps: screenshots alternated between two window sizes and a typed reason
 * vanished). The runtime calls this on a timer while it holds a live walk, so only a closed or crashed tab goes quiet.
 */
export function renewWalk(walkId: string, now: number = Date.now()): void {
  const held = read(LEASE(walkId));
  if (held && held.tab === walkTabId()) write(LEASE(walkId), { tab: held.tab, at: now });
}

/** The walk ended: nobody holds it now (and the next start is claimed afresh). */
export function releaseWalk(walkId: string): void {
  try {
    const held = read(LEASE(walkId));
    if (held?.tab === walkTabId()) window.localStorage.removeItem(LEASE(walkId));
    const pending = read(PENDING);
    if (pending?.tab === walkTabId()) window.localStorage.removeItem(PENDING);
  } catch {
    // Nothing held.
  }
}

/** Take the walk into this tab now ("Run it here"), over a holder that is still alive. */
export function takeWalkHere(walkId: string): void {
  write(LEASE(walkId), { tab: walkTabId(), at: Date.now() });
}
