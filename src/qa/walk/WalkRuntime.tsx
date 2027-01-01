import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { installCapture, forgetWalk, earlyCaptureWalk, confirmEarlyCapture } from './capture';
import { announceRecorderEnded, announceWait } from './record';
import { lastActionAt, markAction, setJournalStep } from './journal';
import { becauseText, pageReady } from './pageLoad';
import { notSettled, pageSettled, settle } from './settle';
import { highlightItems, runTabStep } from './runner';
import { isWalkPressing } from './actions';
import { effectiveWhat } from './expect';
import { invalidFields, pageControls, pageForJudge, screenWords, type ScreenWords } from './screen';
import { shoot } from './shot';
import { GuidedCard } from './GuidedCard';
import { FloatingPanel } from '../../components/FloatingPanel';
import { flows, readAutoplay, startsWindow, writeAutoplay } from './autoplay';
import { FlowSceneHeader, FlowVerdict } from './FlowVerdict';
import { NoteComposer } from './NoteComposer';
import { DemoBar, demoBarShows } from './DemoBar';
import { NarrationReadiness } from '../narration/NarrationReadiness';
import { DemoEmails } from './DemoEmails';
import { captionCount, captionsUpTo, demoHoldsHere, demoWaits, highlight, highlightManyFor, HIGHLIGHT_KINDS, scenarioAt, whileSay, type DemoCaption, type HighlightKind } from './demo';
import { useLeaving } from '../../scene/useLeaving';
import { hush, narrate, readingMs, soundBlocked, spokenText, type Narration } from './narrate';
import { onServer } from './types';
import { currentViewport, stepViewports, takenHere } from './viewport';
import { driveWalkHere, framedByOwnPage, LEASE_RENEW_MS, releaseWalk, renewWalk, tabAlive, takeWalkHere } from './tabLease';
import type { Walk, WalkAdapter, WalkOutcome, WalkStep, WalkTarget, WalkWriting } from './types';
import { WalkCardHiddenPill } from './WalkCardHiddenPill';

/**
 * How long the ring sits on what a walk is about to click or type into before it does, in every run (a demo since
 * 2026-12-04, every walk since 2026-12-18); a step's `highlight-for` overrides it (qa-kit 0.68.0).
 */
const SHOW_ACTION_MS = 700;
/** The longest `end while` waits for its op (a narration that never ends must not hold the walk). */
const ALONGSIDE_MAX_MS = 60_000;
/** Two Escapes this close together stop a demo (one shows the card a recording hid). */
export const ESCAPE_TWICE_MS = 1500;

/** sessionStorage key holding the id of the walk whose card the viewer flipped with Escape. */
export const CARD_TOGGLED_KEY = 'qa-walk:card-toggled';

function cardToggledFor(walkId: string): boolean {
  try {
    return window.sessionStorage.getItem(CARD_TOGGLED_KEY) === walkId;
  } catch {
    return false;
  }
}

function rememberCardToggled(walkId: string | null, toggled: boolean): void {
  try {
    if (toggled && walkId) window.sessionStorage.setItem(CARD_TOGGLED_KEY, walkId);
    else window.sessionStorage.removeItem(CARD_TOGGLED_KEY);
  } catch {
    // Storage refused (private mode): the choice simply lasts until the next page load.
  }
}

export interface WalkRuntimeProps {
  adapter: WalkAdapter;
  /** How often to ask for the walk while the server takes its steps or Porter writes. */
  pollMs?: number;
  /** How often to ask when nothing is running: every admin page mounts this, so idle asks stay rare (1.80.0). */
  idlePollMs?: number;
}

/** Fire this on window after starting a walk, so the runtime asks at once rather than at its next idle tick. */
export const WALK_NUDGE_EVENT = 'qa-walk:nudge';

// 'readying': a demo reached its first caption and waits on the getting-ready screen for its narration (demoReadiness).
type Phase = 'idle' | 'writing' | 'stepping' | 'repairing' | 'server' | 'switching' | 'paused' | 'waiting' | 'readying' | 'guided' | 'ended';

/** The demo run whose getting-ready screen was passed in this tab, kept across the page loads a run makes. */
const READIED_KEY = 'qa-demo:readied';
function readReadied(): string | null {
  try {
    return window.sessionStorage.getItem(READIED_KEY);
  } catch {
    return null;
  }
}

/** Steps that act on the page: a miss on one of them can be repaired in place. */
const ACTIONS = ['click', 'type', 'choose', 'check', 'uncheck', 'upload', 'sign', 'drag', 'press'];

/** A miss on these can be repaired: the actions, and a wait for something the page names differently (2026-12-08). */
const REPAIRABLE = [...ACTIONS, 'wait_for'];

/** Expectations Porter may judge when their exact words miss (owner 2026-12-02). */
const JUDGED = ['text', 'not_text', 'toast', 'not_console_errors'];

/**
 * The page's own health, not what the demo shows (Portify owner 2026-12-19): a demo may be shared with a guest or a
 * customer, and a console error or a slow request is never a reason to stop THEM. In a demo a miss on one of these is
 * recorded as not checked, with what it found, so the team still sees it in the run, and the viewer carries on.
 */
const HEALTH = ['page_healthy', 'not_console_errors'];

/** Whether this step is a health check a demo records but never stops a viewer on. */
export function demoIgnoresHealth(demo: boolean, step: { verb: string; args: Record<string, unknown> }): boolean {
  return demo && step.verb === 'expect' && HEALTH.includes(effectiveWhat(step.args));
}

const LIVE = ['queued', 'running', 'paused', 'guided'];
/** How long a `says` step waits before reading again while the server's judge has not answered. */
const SAYS_RECHECK_MS = 4000;
/** How long the tab stays the person, once the walk has ended, for its last picture to go. */
const LAST_PICTURE_MS = 4000;

/**
 * ONE walk loop per tab, shared by every mounted copy of the runtime (a layout swap during impersonation can mount two
 * for a moment). With a per-copy flag both copies took the same step: a click fired twice, and the second request was
 * refused (owner 2026-12-01: "Send request" fired 4 times and the walk failed on the 409).
 */
// ⚠ OWNED, so an owner that unmounts mid-step lets go (2026-12-14, Portify `/wa/<token>`): a page outside the app shell
// mounts its own copy, and the shell's copy unmounted while still taking the `goto` there. A bare boolean stayed true
// forever, so the new copy skipped every tick and the walk sat on the page with no bar until a full reload.
let tabBusy: symbol | null = null;
/**
 * The copies mounted right now. A copy takes the loop only when its holder is gone (unmounted), never by releasing on
 * cleanup: React's development double-mount runs cleanup then mount again on the SAME copy while its first tick is still
 * running, and releasing there let that copy start a second tick, which took the same `goto` again and failed it as
 * already sent (v1.145.2, Portify 2026-12-14).
 */
const liveCopies = new Set<symbol>();
/**
 * When the loop was taken. A copy that unmounted mid-step usually still FINISHES that step (it records it, then its
 * loop ends and lets go), and taking over early made the new copy take the same step again: a `goto` loaded its page a
 * second time and lost what the first load showed (`expect loading` on /wa/<token>, 2026-12-14). So another copy takes
 * over only once the unmounted holder has held it longer than any step can take (settle waits 60 s at most).
 */
let tabBusySince = 0;
const TAKE_OVER_AFTER_MS = 75_000;

/**
 * This page was told to load (a `reload`, or a `goto` to the same page) and is on its way out: nothing acts on it any more.
 * A new tick started on it while a slow server was still answering, and the next step looked for its button on the OLD page:
 * a demo's video showed "I could not find ..." for three seconds (Portify 2027-01-01). The page that comes starts at 0.
 * Bounded, for a load the browser never makes.
 */
let leavingUntil = 0;
const LEAVING_MS = 30_000;

/** The steps that take the demo off the page it is on, or load that page again. */
const LEAVES = ['goto', 'back', 'reload'];

const DONE = (walkId: string, idx: number) => `qa-walk-done:${walkId}:${idx}`;

/** The outcome of a step this tab already took, so a refused record re-sends it instead of acting again. */
function tookAlready(walkId: string, idx: number): WalkOutcome | null {
  try {
    const raw = sessionStorage.getItem(DONE(walkId, idx));
    return raw ? (JSON.parse(raw) as WalkOutcome) : null;
  } catch {
    return null;
  }
}

function remember(walkId: string, idx: number, outcome: WalkOutcome): void {
  try {
    sessionStorage.setItem(DONE(walkId, idx), JSON.stringify(outcome));
  } catch {
    // Storage full or blocked: the walk still runs, it just cannot guard a retry.
  }
}

function forget(walkId: string, idx: number): void {
  try {
    sessionStorage.removeItem(DONE(walkId, idx));
  } catch {
    // Nothing remembered to forget.
  }
}

/** A guided run, after the tester's own verdict. */
const GUIDED_ENDED: Record<string, string> = {
  passed: 'Recorded as passed. Your test data is being cleaned up.',
  failed: 'Recorded as failed. Your test data is being cleaned up.',
  blocked: 'Recorded as blocked. Your test data is being cleaned up.',
  stopped: 'Abandoned. Your test data is being cleaned up.',
};

const ENDED: Record<string, string> = {
  passed: 'Passed. It now counts as the developer pass.',
  partial: 'Partly checked: some steps need the browser.',
  failed: 'Failed. A finding was filed with what it saw.',
  stopped: 'Stopped.',
  blocked: 'Did not run: a check it builds on failed.',
};

/**
 * Porter walking a behaviour check IN THIS TAB (plan register-behaviour-checks-and-walks 04). Mounted once in the
 * product's shell for testers. On every page load it asks for the live walk and carries on at the cursor: the server
 * takes its own steps (making test data, paying, checking emails), this tab takes what a person would do and see, and
 * an `as` step becomes the product's own impersonation, after which the walk resumes here.
 *
 * Renders nothing until a walk is live or being written. Pause holds this tab between steps; Stop ends the walk.
 * A page shown in a frame of the product's own page never drives: the page around it does ({@link framedByOwnPage}).
 */
export function WalkRuntime(props: WalkRuntimeProps) {
  const [framed] = useState(() => typeof window !== 'undefined' && framedByOwnPage());
  return framed ? null : <TabWalkRuntime {...props} />;
}

function TabWalkRuntime({ adapter, pollMs = 2000, idlePollMs = 15000 }: WalkRuntimeProps) {
  const [walk, setWalk] = useState<Walk | null>(null);
  const [writing, setWriting] = useState<WalkWriting | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [note, setNote] = useState<string | null>(null);
  // The note on show is a refused record's, to clear once a record goes through.
  const recordRefused = useRef(false);
  const [hidden, setHidden] = useState(false);
  // Escape toggles the walk card (owner 2026-12-21), every kind of walk: shown by default, hidden by default while a
  // demo records. A second Escape within ESCAPE_TWICE_MS stops the run.
  // Kept per walk in sessionStorage, because a demo switching person reloads the page and the choice must survive it.
  const [toggled, setToggledState] = useState(false);
  const setToggled = useCallback((next: boolean | ((v: boolean) => boolean)) => {
    setToggledState((v) => {
      const value = typeof next === 'function' ? next(v) : next;
      rememberCardToggled(walkRef.current?.id ?? null, value);
      return value;
    });
  }, []);
  const lastEscape = useRef(0);
  const paused = useRef(false);
  // Autoplay OFF (owner 2026-12-02): the step a Next released, so it is taken once and the walk then waits again.
  const [autoplay, setAutoplay] = useState(readAutoplay);
  const autoplayRef = useRef(autoplay);
  const released = useRef<string | null>(null);
  const lastAction = useRef(0);
  // The tab walk this tab was taking, so its end is noticed even when the server ended it.
  const liveTabWalk = useRef<string | null>(null);
  // The hold on that walk is renewed on its own beat, not only when the runtime asks the server (a live walk's ask can
  // be 120 s apart, and a long step longer): otherwise a second tab of this browser read the hold as stale and took
  // steps too (2026-12-17). A tab that is closed or has crashed stops renewing, and only then is the walk taken over.
  useEffect(() => {
    // This tab is open: its claims (a Play press, a held walk) stand while it beats, whatever the server is doing.
    tabAlive();
    const beat = window.setInterval(() => {
      tabAlive();
      if (liveTabWalk.current) renewWalk(liveTabWalk.current);
    }, LEASE_RENEW_MS);
    // No "pagehide" release: a walk's own person switch is a full page load in this same tab, and must not free its claim.
    // A closed tab's beat simply ages out (TAB_GONE_MS).
    return () => window.clearInterval(beat);
  }, []);
  const alive = useRef(true);
  // Whether the last ask found something running (a tab walk, or Porter writing one): then ask often.
  const active = useRef(false);
  // The last tick found another copy holding the walk loop: poll at the walking pace until it lets go.
  const waitingOnLoop = useRef(false);
  // A demo (plan porter-walkthrough-demos 06a): the step it could not take ("walkId:idx") and why; Back's place.
  const demoMissed = useRef<string | null>(null);
  const [missing, setMissing] = useState<string | null>(null);
  const [lookBack, setLookBack] = useState<number | null>(null);
  const [emailsOpen, setEmailsOpen] = useState(false);
  // The email a demo's `show email` step found (2026-12-04) opens by itself until closed ("walkId:idx" once closed).
  const [closedShow, setClosedShow] = useState<string | null>(null);
  // Reading captions aloud (ON by default since 2026-12-04; turning it off is remembered in this browser).
  const [readAloud, setReadAloud] = useState(() => {
    try {
      return window.localStorage.getItem('qa-demo:read-aloud') !== 'off';
    } catch {
      return true;
    }
  });
  // The viewer's pace (owner 2026-12-04): 1x or 1.5x, remembered in this browser. It speeds the browser voice and the
  // silent reading time; a recorded studio clip keeps its own pace.
  const [speed, setSpeed] = useState<number>(() => {
    try {
      return window.localStorage.getItem('qa-demo:speed') === '1.5' ? 1.5 : 1;
    } catch {
      return 1;
    }
  });
  const atPace = (how: Narration): Narration => (how.kind === 'browser' ? { ...how, rate: (how.rate ?? 1) * speed } : how);
  // The same pace for timers that outlive this render (a `while say`'s silent reading time).
  const speedRef = useRef(speed);
  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);
  // The browser refused sound until the person presses something on the page (autoplay policy): the bar offers it.
  const [soundOff, setSoundOff] = useState(false);
  // In a demo, what Porter is clicking or typing into right now: the ring follows it (2026-12-04).
  const [acting, setActing] = useState<WalkTarget | null>(null);
  const spokenFor = useRef<string | null>(null);
  // The op a `while` started (its narration or its ring), which its `end while` waits for (qa-kit 0.66.0). A page load
  // inside the block loses it, and `end while` then simply goes on.
  const alongside = useRef<{ walkId: string; done: Promise<void> } | null>(null);
  const readAlongRef = useRef<(step: WalkStep, w: Walk) => void>(() => undefined);
  /** A reading that ended, or (nothing heard) its reading time from when it began, at this demo's speed. */
  const afterReading = (reading: Promise<boolean>, text: string, started: number): Promise<void> =>
    reading.then((heard) => (heard ? undefined : new Promise<void>((r) => setTimeout(r, Math.max(0, readingMs(text) / speedRef.current - (Date.now() - started))))));
  const nextRef = useRef<() => void>(() => undefined);
  const lookBackRef = useRef<number | null>(null);
  // This copy's claim on the tab's one walk loop (tabBusy).
  const me = useRef<symbol>(Symbol('walk-runtime'));
  // The live walk is driven by another tab of this browser (tabLease): this tab shows a note and takes nothing.
  const [drivenElsewhere, setDrivenElsewhere] = useState(false);
  const liveWalkId = useRef<string | null>(null);
  // The walk as last read, for the getting-ready screen's ask (which outlives a render).
  const walkRef = useRef<Walk | null>(null);
  // The demo run past its getting-ready screen (owner 2026-12-19: one screen for the people AND the narration). The
  // loop reads the ref; the render reads the state.
  // Each loop pass's token (tick); Stop moves it on.
  const loopToken = useRef(0);
  const readiedRef = useRef<string | null>(typeof window === 'undefined' ? null : readReadied());
  const [readied, setReadied] = useState<string | null>(readiedRef.current);
  const markReadied = (walkId: string): void => {
    readiedRef.current = walkId;
    setReadied(walkId);
    try {
      window.sessionStorage.setItem(READIED_KEY, walkId);
    } catch {
      // A convenience only: a page load then shows the screen again, which passes straight through.
    }
  };

  const tick = useCallback(async () => {
    if (Date.now() < leavingUntil) {
      waitingOnLoop.current = true;
      return;
    }
    // Held by a copy still mounted (this one included): wait. Held by one that unmounted mid-step: let it finish the
    // step, and take over only once it has held the loop longer than a step can take.
    if (tabBusy && tabBusy !== me.current && (liveCopies.has(tabBusy) || Date.now() - tabBusySince < TAKE_OVER_AFTER_MS)) {
      // Another copy holds the loop (the shell's, finishing the step that brought this page up): look again soon, not
      // at the idle pace (2 minutes with live updates on), or the walk sits with no bar while nothing is happening.
      waitingOnLoop.current = true;
      return;
    }
    if (tabBusy === me.current) return;
    waitingOnLoop.current = false;
    tabBusy = me.current;
    tabBusySince = Date.now();
    // This pass's token: Stop moves it on, so a step of the stopped run that finishes late records nothing and never
    // lets go of a loop the next run now holds (2026-12-20: a stuck step held the loop and the next Play never moved).
    const token = ++loopToken.current;
    try {
      const live = await adapter.live();
      active.current = live.writing?.state === 'writing' || (live.walk !== null && LIVE.includes(live.walk.status));
      setWriting(live.writing);
      const w = live.walk;
      // A walk the capture took up as the page loaded (a kept slow / offline mode): kept only if it is still live in
      // this tab; otherwise forgotten now, so a stale mode never holds the tab offline.
      const early = earlyCaptureWalk();
      if (early) {
        if (w && w.id === early && w.engine === 'tab' && LIVE.includes(w.status) && driveWalkHere(w.id)) confirmEarlyCapture();
        else forgetWalk(early);
      }
      if (liveTabWalk.current && (!w || w.id !== liveTabWalk.current)) {
        // The walk this tab was taking ended elsewhere (the server's step failed, a stop): leave it the same way.
        const ended = liveTabWalk.current;
        announceRecorderEnded(ended, w?.id === ended && w.status === 'stopped');
        liveTabWalk.current = null;
        forgetWalk(ended);
        releaseWalk(ended);
        // A batch's next walk already in this tab switches people itself: leave only when nothing follows.
        if (!w || w.engine !== 'tab' || !LIVE.includes(w.status)) await adapter.leave?.();
      }
      if (!w || w.engine !== 'tab') {
        setPhase((p) => (p === 'ended' ? p : live.writing ? 'writing' : 'idle'));
        if (w === null) setWalk((prev) => (prev && LIVE.includes(prev.status) ? null : prev));
        setDrivenElsewhere(false);
        return;
      }
      // Another tab of this browser drives this walk (owner 2026-12-16): this tab takes no step, switches no person, and
      // says so, so two tabs never click the same thing twice.
      if (LIVE.includes(w.status) && !driveWalkHere(w.id)) {
        liveWalkId.current = w.id;
        setDrivenElsewhere(true);
        waitingOnLoop.current = true;
        return;
      }
      setDrivenElsewhere(false);
      setWalk(w);
      // Filled here, not only in an effect: the getting-ready screen's first ask runs in ITS effect, before ours.
      walkRef.current = w;
      setHidden(false);
      // The same walk after a reload keeps the viewer's Escape; a new walk starts shown.
      setToggledState(cardToggledFor(w.id));
      liveTabWalk.current = w.id;
      installCapture(w.id);
      // Only a LIVE walk switches person (2026-12-05: a watched sign-up failed at its `as`, its new account was cleaned
      // up, and the bar asked to switch to it forever: "Switching person...", refused every tick). An ended walk falls
      // through to the end below and leaves.
      if (w.acting_as && LIVE.includes(w.status) && adapter.whoAmI()?.toLowerCase() !== w.acting_as.toLowerCase()) {
        // A demo still on its getting-ready screen does not switch person yet: the screen's checks run as whoever
        // started it, and the switch is the first thing a viewer would see.
        if (w.mode === 'demo' && adapter.demoReadiness && readiedRef.current !== w.id) {
          setActing(null);
          setPhase('readying');
          return;
        }
        setPhase('switching');
        if (w.mode === 'demo') announceWait(w.id, 'waiting', false, true);
        await adapter.actAs(w.acting_as);
        return;
      }
      // Take the tab's steps one after another, until the server's turn, a pause, or the end.
      let current: Walk = w;
      let picture: Promise<unknown> = Promise.resolve();
      while (alive.current && LIVE.includes(current.status)) {
        // A guided run's setup is done: the tester takes it from here, on the card.
        if (current.status === 'guided') {
          setPhase('guided');
          return;
        }
        const step = current.steps[current.cursor];
        // A step tagged for other screen sizes (`[on xs,sm]`, qa-kit 0.54.0) is skipped here, saying why, before it is
        // taken by the tab or handed to the server: only this tab knows how big its screen is.
        if (step && !takenHere(step)) {
          current = await adapter.record(current.id, current.cursor, {
            status: 'skipped',
            evidence: { viewport: currentViewport(), only_on: stepViewports(step), why: `Taken only on ${(stepViewports(step) ?? []).join(', ')}; this screen is ${currentViewport()}.` },
          });
          setWalk(current);
          continue;
        }
        const idx = current.cursor;
        const walkId = current.id;
        const demo = current.mode === 'demo';
        // The getting-ready screen holds the demo before the first thing a viewer would see: a caption, an `as` or a
        // `goto` (demoHoldsHere). Checked BEFORE the server's turn, because `as` is the server's step. The screen's
        // Start moves the demo on.
        if (demo && adapter.demoReadiness && readiedRef.current !== walkId && demoHoldsHere(step)) {
          setActing(null);
          setPhase('readying');
          return;
        }
        if (!step || onServer(step)) {
          setPhase('server');
          return;
        }
        if (paused.current) {
          setPhase('paused');
          return;
        }
        // A demo step that could not be taken waits for Skip or Stop; it is never tried again by itself.
        if (demo && demoMissed.current === `${walkId}:${idx}`) {
          setPhase('paused');
          return;
        }
        // A `while say` with autoplay on (qa-kit 0.66.0) is not a stop: its caption shows, it is read, and its steps play
        // at the same time, straight through to `end while`, which waits for the reading.
        if (demo && whileSay(step) && (adapter.demoAutoplay?.() ?? true) && released.current !== `${walkId}:${idx}`) {
          released.current = `${walkId}:${idx}`;
          setActing(null);
          readAlongRef.current(step, current);
        }
        // A demo waits only at its captions: Porter then acts through to the next one (the admin presses Next).
        if (demo && demoWaits(step) && released.current !== `${walkId}:${idx}`) {
          setActing(null);
          setPhase('waiting');
          return;
        }
        // Autoplay OFF: the tester presses Next before each step a person would watch; setup, the server's steps and
        // time-sensitive checks still run straight on ({@link flows}).
        // A flow started as "Walk it myself" always waits, whatever the autoplay switch says (Portify flows 05c).
        // Walked by hand scene by scene (Portify owner 2026-12-18): the steps are only each scene's set-up, which never
        // waits; the tester walks the scene itself on the card.
        const handWalked = (current.guided?.scenes?.length ?? 0) > 0;
        const stepByStep = !handWalked && (!autoplayRef.current || current.flow?.mode === 'walk');
        if (!demo && stepByStep && !flows(current.steps, idx) && released.current !== `${walkId}:${idx}`) {
          setPhase('waiting');
          return;
        }
        setPhase('stepping');
        // A step this tab already took (its record was refused, then retried) is re-sent, never acted out again: a
        // second click on "Send request" is a second request.
        let outcome = tookAlready(walkId, idx);
        if (outcome === null) {
          setJournalStep(idx);
          // No step reads or acts on a page that is still starting up (plan walk-sync-journal 02): after a goto, a
          // reload, a switch of person or a click that navigated, the app says when this address is ready.
          // Where a step's time goes (Portify 2026-12-15 benchmark): the waits before it, the step itself, the settle after.
          const began = Date.now();
          const ready = await pageReady();
          // A page that has just loaded has settled for nobody yet: its own data requests belong to no step, so the
          // first step on it waits for every one of them (plan walk-sync-journal 04a: checks read the page ONCE).
          const fresh = ready.how !== 'timeout' && !pageSettled() ? await settle(null) : null;
          const beforeMs = Date.now() - began;
          // What a recorder may leave out: from the press (or the `goto`) to a settled page. A step ending `keep-wait`
          // (qa-kit 0.78.0) says nothing, so its wait stays in the video: the wait is what the viewer should see.
          const waits = (state: 'waiting' | 'settled') => {
            if (demo && (state === 'settled' || step.args.keep_wait !== true)) {
              announceWait(walkId, state, state === 'waiting' && step.verb === 'wait_for', state === 'waiting' && LEAVES.includes(step.verb));
            }
          };
          // The page this step starts on has settled, whichever page sent it off (a full load, a change of person).
          waits('settled');
          // Every run shows what it is about to act on (owner 2026-12-18; a demo since 2026-12-04): the ring moves there,
          // a moment, then the click or the typing, so a tester watching sees what is clicked. `no-highlight` on the step
          // turns it off. (A demo's ring follows `acting` and moves on with the next step.)
          // How long it shows first: the step's `highlight-for` (qa-kit 0.68.0), else 700 ms. The ring then STAYS on through
          // the action until the page has taken it (owner 2026-12-18: a non-technical tester sees what was pressed).
          const aimed = step.args.target;
          let ringOff: (() => void) | null = null;
          if (ACTIONS.includes(step.verb) && Array.isArray(aimed) && aimed.length === 2 && step.args.no_highlight !== true) {
            const showMs = typeof step.args.highlight_ms === 'number' ? step.args.highlight_ms : SHOW_ACTION_MS;
            if (demo) {
              setActing([String(aimed[0]), String(aimed[1])]);
            } else {
              ringOff = highlight([String(aimed[0]), String(aimed[1])], 'ring');
            }
            await new Promise((r) => setTimeout(r, showMs));
          }
          // `while` (qa-kit 0.66.0): its op starts now and runs alongside the steps up to `end while`, which waits for it.
          // A demo's `while say` is read where its caption shows (below); a `while highlight` rings here, on every run.
          if (step.verb === 'while') {
            const op = (step.args as { op?: { verb?: string; args?: Record<string, unknown> } }).op;
            const t = op?.args?.target;
            const kind = HIGHLIGHT_KINDS.includes(op?.args?.kind as HighlightKind) ? (op?.args?.kind as HighlightKind) : 'ring';
            const ms = typeof op?.args?.ms === 'number' ? op.args.ms : 1500;
            if (op?.verb === 'highlight' && (op.args?.all === true || (Array.isArray(t) && t.length === 2))) {
              // `while highlight all` (qa-kit 0.67.0): every pick, each in its own scope; a single target in its own `in`.
              const items = highlightItems(op.args?.all === true ? op.args.targets : [op.args]);
              alongside.current = { walkId, done: highlightManyFor(items, kind, ms).then(() => undefined) };
            }
          }
          if (step.verb === 'end' && step.args.what === 'while') {
            const running = alongside.current;
            alongside.current = null;
            if (running && running.walkId === walkId) {
              await Promise.race([running.done, new Promise((r) => setTimeout(r, ALONGSIDE_MAX_MS))]);
            }
          }
          if (startsWindow(step)) {
            lastAction.current = Date.now();
            markAction(walkId, lastAction.current);
          }
          // A load (the runtime's own fresh load after a same-page `goto`) starts this ref again at 0; the kept time
          // keeps EVENT checks reading from the walk's last action, never from its first step.
          lastAction.current = Math.max(lastAction.current, lastActionAt(walkId));
          const acted = Date.now();
          // These leave for a page (or wait for one) as they run, and may unload this one before they return.
          if (['click', 'wait_for', ...LEAVES].includes(step.verb) && step.args.no_wait !== true) waits('waiting');
          let ran: WalkOutcome = ready.how === 'timeout'
            ? { status: 'failed', evidence: { page: ready.path, waited_ms: ready.waited_ms, because: ready.because ?? [] },
                error: `The page ${ready.path} never finished loading (waited ${Math.round(ready.waited_ms / 1000)} s${becauseText(ready)}), so this step was not taken.` }
            : fresh && !fresh.settled
              ? { status: 'failed', evidence: { page: location.pathname, waiting_on: fresh.waiting_on ?? [] }, error: notSettled(fresh) }
              : await runTabStep(step, { adapter, walk: current, since: lastAction.current });
          if (loopToken.current !== token) return;
          ran = { ...ran, evidence: { ...ran.evidence, before_ms: beforeMs, act_ms: Date.now() - acted } };
          if (ready.how === 'app' && ran.status !== 'failed') ran = { ...ran, evidence: { ...ran.evidence, page_ready_ms: ready.waited_ms } };
          // ⚠ Taken the moment it is done, before the page settles: a click can carry the browser to another page (Pay
          // Now -> the checkout), and this page may unload before the record below is written. The next page then
          // resumes at this same step and must re-send it, never act it out again (2026-12-07: the walk clicked the
          // journey's "Pay Now", the checkout loaded, and the step ran again there, pressing the CHECKOUT's "Pay now"
          // with its default outcome; the journey came back "Confirming your payment" and the next check failed).
          // Overwritten by the full outcome below whenever the page stays.
          // A `goto` too (2026-12-14, Portify /wa/<token>): a page outside the app shell takes the walk over with its own
          // runtime, and without this it ran the goto AGAIN there, loading the page a second time and losing what the
          // first load showed (`expect loading` failed on a page that had shown its spinner).
          if ((ACTIONS.includes(step.verb) || step.verb === 'goto') && ran.status === 'passed') {
            remember(walkId, idx, { ...ran, evidence: { ...ran.evidence, page_left: true } });
          }
          // An action is done when the page has TAKEN it (plan walk-sync-journal 03): its requests answered, the app
          // idle, the page still. The next check then reads the page once, never racing the click's effect. Opening a
          // page in the app is an action too: its data arrives after the address changes. So is a wait that ended on a
          // live push: the app re-reads its data when one arrives.
          // `no-wait` (qa-kit 0.76.0): the walk means to act while this one is still under way (press Cancel on a file
          // that is sending), so nothing is waited for.
          if (step.args.no_wait === true && ran.status === 'passed') {
            ran = { ...ran, evidence: { ...ran.evidence, no_wait: true } };
          } else if ((ACTIONS.includes(step.verb) || step.verb === 'goto' || step.verb === 'wait_for') && ran.status === 'passed') {
            // Typing or choosing is seen; only what the page then does with it (a save, a search) is a wait.
            waits('waiting');
            const settled = await settle(idx);
            ran = settled.settled
              ? { ...ran, evidence: { ...ran.evidence, settled_ms: settled.waited_ms } }
              : { status: 'failed', evidence: { ...ran.evidence, waiting_on: settled.waiting_on ?? [] }, error: notSettled(settled) };
          }
          // Not when the page is loaded again right after this (`reload` carries the page's address, a full `goto` true):
          // said here, "settled" came 5 ms after "waiting" and 15 to 20 s of loading stayed in every review video (2027-01-01).
          if (!ran.evidence?.reloaded) waits('settled');
          // The page has taken the action: the ring that stayed on through it goes.
          ringOff?.();
          // This runtime was taken down while the page took the step (the page moved on, or the shell swapped): the
          // runtime on the next page re-sends what was remembered above. Recording from here too would race it.
          if (!alive.current) return;
          // The step named something the page does not have: Porter repairs it in place from what the page offers,
          // and the walk carries on from here (owner 2026-12-01), instead of the whole walk starting again.
          // A missed text check is JUDGED the same way (owner 2026-12-02): Porter reads the page and the check, and the
          // step comes back in the page's own words, or passes as "a different thing", or the miss stands.
          // By the check it really ran: `not text` is judged by its own absence check; an inverted check (`not toast`) is never judged.
          const judged = step.verb === 'expect' && JUDGED.includes(effectiveWhat(step.args as Record<string, unknown>));
          // A demo's health check never stops the viewer (owner 2026-12-19): recorded with what it found, then on.
          if (ran.status === 'failed' && demoIgnoresHealth(demo, step as { verb: string; args: Record<string, unknown> })) {
            ran = { status: 'not_checked', evidence: { ...ran.evidence, why: 'A demo never stops its viewer on the page\'s health.', health_fault: ran.error ?? null } };
          }
          // A demo is never repaired or judged while someone watches: it pauses, says what it could not find, and the
          // product marks the demo to refresh.
          if (demo && ran.status === 'failed') {
            const lookedFor = String(ran.evidence?.looked_for ?? (Array.isArray(step.args.target) ? (step.args.target as string[]).join(' "') + '"' : step.raw));
            demoMissed.current = `${walkId}:${idx}`;
            // A page that never settled or never loaded is not a missing control: say what really happened.
            // A check about the page as a whole (its health, speed, steadiness) names no target: it says what it found.
            const notFound = (step.verb !== 'expect' || ran.evidence?.looked_for !== undefined)
              && ran.evidence?.waiting_on === undefined && ran.evidence?.waited_ms === undefined;
            setMissing(notFound
              ? `I could not find ${lookedFor} on this page, so I stopped here. Skip this step, or stop the demo.`
              : `${ran.error ?? 'This step did not finish.'} I stopped here. Skip this step, or stop the demo.`);
            setPhase('paused');
            void adapter.demoMissing?.(walkId, idx, lookedFor).catch(() => undefined);
            return;
          }
          // A save the page REFUSED (owner 2026-12-08): the request check failed and the page marks fields as missing or
          // wrong. Porter fills what is missing before the submit, and the walk goes back and submits again.
          const args = step.args as Record<string, unknown>;
          const invalid = ran.status === 'failed' && step.verb === 'expect' && args.what === 'request' && !args.negated ? invalidFields() : [];
          if (ran.status === 'failed' && adapter.repair && ((REPAIRABLE.includes(step.verb) && ran.evidence?.looked_for) || judged || invalid.length > 0)) {
            setPhase('repairing');
            let repaired: boolean | { pass: Record<string, unknown> } = false;
            try {
              // The screen size the miss happened on: its repair is kept to that size, and the step as written stays for
              // the others (Portify owner 2026-12-10: a phone repair replaced the step for desktop runs too).
              const evidence = { ...(ran.evidence ?? {}), ...(invalid.length > 0 ? { invalid } : {}), viewport: currentViewport() };
              repaired = await adapter.repair(walkId, idx, { error: ran.error, evidence, page: judged ? pageForJudge() : pageControls() });
            } catch {
              repaired = false;
            }
            if (typeof repaired === 'object') {
              ran = { status: 'passed', evidence: { ...repaired.pass } };
            } else if (repaired) {
              const again = (await adapter.live()).walk;
              if (again && again.id === walkId) {
                // A refused save's repair sends the walk BACK to fill and submit again: what this tab remembers taking at
                // those steps is the old lines' outcomes, and would be re-sent instead of the new lines being taken.
                for (let i = again.cursor; i <= idx; i++) forget(walkId, i);
                current = again;
                setWalk(again);
                continue;
              }
            }
          }
          // What the page showed after the step, so Porter writes the next walk from the screen's real words.
          let screen: ScreenWords | null = null;
          try {
            screen = screenWords();
          } catch {
            screen = null;
          }
          outcome = screen ? { ...ran, evidence: { ...ran.evidence, screen } } : ran;
          remember(walkId, idx, outcome);
        }
        if (loopToken.current !== token) return;
        current = await adapter.record(walkId, idx, outcome);
        // A record refused on an earlier tick (a 409 while the walk was still queued) has now gone through: its note is
        // over (Portify 2026-12-09, a tester's card kept "A queued walk cannot record a step." for a whole scene).
        if (recordRefused.current) {
          recordRefused.current = false;
          setNote(null);
        }
        // The server corrected this step in place and handed it back (owner 2026-12-01: "wasn't it able to correct
        // in-place?"): what this tab remembered is the OLD line's outcome. Forget it, so the corrected line is taken,
        // not the old miss re-sent.
        if (LIVE.includes(current.status) && current.cursor === idx) {
          forget(walkId, idx);
          // A `says` the server is still judging comes back un-recorded too: read it again shortly, never in a tight
          // loop (the judge is a queued model call; the server records its verdict, or a timeout, once it is in).
          if (step.verb === 'expect' && (step.args as Record<string, unknown>).what === 'says') {
            await new Promise((resolve) => setTimeout(resolve, SAYS_RECHECK_MS));
          }
        }
        if (adapter.screenshot && !demo) {
          const keep = adapter.screenshot.bind(adapter);
          // A picture is evidence, never a reason to fail the walk. With autoplay on it is fire and forget; with it off
          // the next step may wait for Next, so the picture is kept first ("including screenshot if applicable").
          const shot = shoot()
            .then((image) => (image ? keep(walkId, idx, image) : undefined))
            .catch(() => undefined);
          picture = shot;
          const next = current.steps[current.cursor];
          if (!autoplayRef.current && next && LIVE.includes(current.status) && !flows(current.steps, current.cursor)) await shot;
        }
        setWalk(current);
        if ((step.verb === 'reload' || (step.verb === 'goto' && outcome.evidence?.reloaded === true)) && outcome.status === 'passed') {
          // Recorded, so the walk resumes after the load on the next step. A `goto` to the same page with another query
          // loads THAT address (runner.ts, 2026-12-08).
          const load = step.verb === 'goto' ? outcome.evidence?.load : undefined;
          leavingUntil = Date.now() + LEAVING_MS;
          if (typeof load === 'string') window.location.assign(load);
          else window.location.reload();
          return;
        }
        if (step.verb === 'goto' && outcome.status === 'passed') {
          // The page is changing under us: the next tick picks the walk up on the new page.
          return;
        }
      }
      if (!LIVE.includes(current.status)) {
        // Before the hand-back below: a recorder ends the video on this, never on what follows.
        announceRecorderEnded(current.id, current.status === 'stopped');
        setPhase('ended');
        forgetWalk(current.id);
        liveTabWalk.current = null;
        // The last step's picture is the one a failed walk is read by: it goes while the tab is still the person, who
        // may send it. Leaving first had it refused (Portify 2026-12-23). Bounded, so a stuck upload never holds the tab.
        await Promise.race([picture, new Promise((resolve) => setTimeout(resolve, LAST_PICTURE_MS))]);
        await adapter.leave?.();
      }
    } catch (e) {
      // A refused record (409: out of turn, or the server's step) is picked up again on the next tick; its note stays
      // only until a record goes through.
      recordRefused.current = true;
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      // Only the owner lets go: a copy that unmounted already did, and another may hold it now. A pass Stop moved on
      // from let go already, and the next pass may hold it now.
      if (tabBusy === me.current && loopToken.current === token) tabBusy = null;
    }
  }, [adapter]);

  useEffect(() => {
    alive.current = true;
    const mine = me.current;
    liveCopies.add(mine);
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      clearTimeout(timer);
      await tick();
      // A nudge can overlap a running loop: only ever one timer pending.
      clearTimeout(timer);
      if (alive.current) timer = setTimeout(loop, active.current || waitingOnLoop.current ? pollMs : idlePollMs);
    };
    // A walk just started here, or the tab came back into view: ask now.
    const now = () => void loop();
    const onVisible = () => {
      if (document.visibilityState === 'visible') now();
    };
    window.addEventListener(WALK_NUDGE_EVENT, now);
    document.addEventListener('visibilitychange', onVisible);
    void loop();
    return () => {
      alive.current = false;
      // Unmounted mid-step (its page left the shell): the copy mounted on the new page may take the walk from here.
      // The lock itself is not released: a remount of THIS copy (React's double-mount) must not start a second tick.
      liveCopies.delete(mine);
      clearTimeout(timer);
      window.removeEventListener(WALK_NUDGE_EVENT, now);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [tick, pollMs, idlePollMs]);

  // A demo's captions so far, and the one on screen (Back shows an earlier one; it never undoes a step).
  const isDemo = walk?.mode === 'demo';
  const captions = isDemo && walk ? captionsUpTo(walk.steps, walk.cursor) : [];
  const shown = lookBack !== null ? captions[lookBack] ?? null : captions[captions.length - 1] ?? null;
  // A caption that is a scene of its own is drawn full screen while the demo is AT it (or Back is on it), then clears.
  // Not while the tab changes person: that reloads the page, so the scene would start, be cut off, and start again.
  const sceneNow = shown?.scene && phase !== 'ended' && phase !== 'switching' && (lookBack !== null || shown.idx === walk?.cursor) ? shown : null;
  const leavingIdx = useLeaving(sceneNow?.idx ?? null);
  const sceneLeaving = leavingIdx !== null ? captions.find((c) => c.idx === leavingIdx && c.scene) ?? null : null;
  // While Porter acts between captions the ring follows what it acts on; at a caption, the caption's own target.
  const following = isDemo && phase !== 'ended' && phase !== 'waiting' && lookBack === null ? acting : null;
  const ringTarget = isDemo && phase !== 'ended' ? following ?? shown?.target ?? null : null;
  const ringKey = ringTarget ? `${following ? 'act' : shown?.idx}:${ringTarget.join('|')}` : '';
  useEffect(() => {
    // Ring the target while it shows (on the page, so a recording keeps it).
    if (!ringTarget) return undefined;
    return highlight(ringTarget);
    // ringKey names the target; the array itself is rebuilt each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ringKey]);

  useEffect(() => {
    lookBackRef.current = lookBack;
  }, [lookBack]);

  // Each caption is read once when it shows, and a demo then moves on by itself (2026-12-04: autoplay by default): when
  // the voice ends plus a breath, or after the caption's reading time when nothing was heard. Pause and Back hold it.
  const captionKey = isDemo && walk && phase === 'waiting' && lookBack === null && shown ? `${walk.id}:${shown.idx}` : null;
  useEffect(() => {
    if (!captionKey || !shown || !walk || spokenFor.current === captionKey) return undefined;
    spokenFor.current = captionKey;
    const how: Narration = atPace(adapter.demoNarration?.() ?? (readAloud ? adapter.demoVoice?.(walk) ?? { kind: 'browser' } : { kind: 'off' }));
    const auto = adapter.demoAutoplay?.() ?? true;
    const text = spokenText(shown.scenario ? `Scenario ${shown.scenario.index} of ${shown.scenario.total}: ${shown.caption}` : shown.caption, shown.detail);
    const started = Date.now();
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Whatever the last caption was still saying (Next pressed mid-sentence) gives way to this one.
    hush();
    const reading = narrate(text, how, (e) => {
      if (soundBlocked(e)) setSoundOff(true);
      else setNote(e instanceof Error ? e.message : String(e));
    });
    // A `while say` (qa-kit 0.66.0) shown as a stop (autoplay OFF: the presenter presses Next): it is read now, and Next
    // starts its steps WHILE it goes on reading; `end while` waits for the reading. With autoplay ON it is never a stop:
    // the walk loop reads it and plays its steps at once (see readAlong). It never moves the demo on by itself here: that
    // call, made from this effect, reached the previous render's Next and the demo sat waiting (2026-12-18, Lead).
    if (shown.alongside) {
      alongside.current = { walkId: walk.id, done: afterReading(reading, text, started) };
      return () => {
        cancelled = true;
      };
    }
    void reading.then((heard) => {
      if (cancelled || !auto) return;
      const wait = heard ? 900 / speed : Math.max(0, readingMs(text) / speed - (Date.now() - started));
      timer = setTimeout(() => {
        if (!cancelled && !paused.current && lookBackRef.current === null) nextRef.current();
      }, wait);
    });
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
    // captionKey names the caption on screen; `shown` and `walk` are rebuilt every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [captionKey]);

  /** The person pressed "Turn on sound": that press lets the browser speak, so the caption on screen is read now. */
  const turnOnSound = () => {
    setSoundOff(false);
    setReadAloud(true);
    try {
      window.localStorage.setItem('qa-demo:read-aloud', 'on');
    } catch {
      // A convenience only.
    }
    if (!shown || !walk) return;
    const how: Narration = atPace(adapter.demoNarration?.() ?? adapter.demoVoice?.(walk) ?? { kind: 'browser' });
    void narrate(spokenText(shown.caption, shown.detail), how, (e) => setNote(e instanceof Error ? e.message : String(e)));
  };

  const stop = async () => {
    if (!walk) return;
    hush();
    demoMissed.current = null;
    setMissing(null);
    setLookBack(null);
    // Let go of the loop now, even mid-step: a step stuck on the page must not hold it for the next Play.
    loopToken.current++;
    if (tabBusy === me.current) tabBusy = null;
    try {
      const ended = await adapter.stop(walk.id);
      announceRecorderEnded(ended.id, true);
      setWalk(ended);
      setPhase('ended');
      forgetWalk(ended.id);
      releaseWalk(ended.id);
      const wasHere = liveTabWalk.current === ended.id;
      if (wasHere) liveTabWalk.current = null;
      // The stopped run's getting-ready mark goes with it, so nothing of it is kept for the next run.
      if (readiedRef.current === ended.id) {
        readiedRef.current = null;
        try {
          window.sessionStorage.removeItem(READIED_KEY);
        } catch {
          // nothing kept
        }
      }
      // The next tick no longer knows this tab was taking it, so the person it became is left here: without this the
      // tester stayed signed in as the run's test person after every Stop (test box, 2026-12-23).
      if (wasHere) await adapter.leave?.();
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    }
  };

  const next = () => {
    if (!walk) return;
    // Back showed an earlier caption: Next returns to where the demo is.
    if (lookBack !== null) {
      setLookBack(null);
      return;
    }
    released.current = `${walk.id}:${walk.cursor}`;
    setPhase('stepping');
    void tick();
  };

  /** A demo step that could not be taken is recorded as skipped, and the demo carries on. */
  const skipMissed = async () => {
    if (!walk || demoMissed.current === null) return;
    const idx = walk.cursor;
    try {
      const after = await adapter.record(walk.id, idx, { status: 'skipped', evidence: { skipped_by: 'the presenter' } });
      demoMissed.current = null;
      setMissing(null);
      setWalk(after);
      setPhase('stepping');
      void tick();
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    nextRef.current = next;
  });

  // The reading of a `while say` the walk loop starts itself (a demo with autoplay on): this render's voice, pace and
  // speed, kept in a ref the loop can reach (qa-kit 0.66.0). ⚠ The walk comes from the LOOP, never this render's `walk`:
  // on the page a change of person has just loaded, the loop reaches the caption before React has drawn the walk it set,
  // so every first caption after an `as` was dropped without a word, in the player and in the videos (2026-12-25).
  useEffect(() => {
    readAlongRef.current = (step: WalkStep, w: Walk) => {
      const said = whileSay(step);
      if (!said) return;
      const how: Narration = atPace(adapter.demoNarration?.() ?? (readAloud ? adapter.demoVoice?.(w) ?? { kind: 'browser' } : { kind: 'off' }));
      const text = spokenText(String(said.caption ?? ''), said.detail ? String(said.detail) : null);
      const started = Date.now();
      hush();
      const reading = narrate(text, how, (e) => {
        if (soundBlocked(e)) setSoundOff(true);
        else setNote(e instanceof Error ? e.message : String(e));
      });
      alongside.current = { walkId: w.id, done: afterReading(reading, text, started) };
    };
  });

  const toggleReadAloud = () => {
    const on = !readAloud;
    setReadAloud(on);
    if (!on) hush();
    try {
      window.localStorage.setItem('qa-demo:read-aloud', on ? 'on' : 'off');
    } catch {
      // A convenience only.
    }
  };

  const toggleSpeed = () => {
    const to = speed === 1 ? 1.5 : 1;
    setSpeed(to);
    try {
      window.localStorage.setItem('qa-demo:speed', String(to));
    } catch {
      // A convenience only.
    }
  };

  const toggleAutoplay = () => {
    const on = !autoplayRef.current;
    autoplayRef.current = on;
    setAutoplay(on);
    writeAutoplay(on);
    if (on && phase === 'waiting') void tick();
  };

  const togglePause = () => {
    paused.current = !paused.current;
    if (paused.current) hush();
    // A demo playing by itself that was paused on a caption carries on past it when resumed (it was already shown).
    if (!paused.current && walk && isDemo && (adapter.demoAutoplay?.() ?? true) && demoWaits(walk.steps[walk.cursor])) {
      released.current = `${walk.id}:${walk.cursor}`;
    }
    setPhase(paused.current ? 'paused' : 'stepping');
    if (!paused.current) void tick();
  };

  // The viewer's keys (owner 2026-12-04): Space pauses and resumes, the right arrow is Next, the left arrow is Back.
  // Not while typing in a field, and only while a demo plays (a test walk's tester types into the page).
  const keysRef = useRef<(e: KeyboardEvent) => void>(() => undefined);
  useEffect(() => {
    keysRef.current = (e: KeyboardEvent) => {
      if (!walk || phase === 'ended' || e.altKey || e.ctrlKey || e.metaKey) return;
      // Escape, every kind of walk (owner 2026-12-21: "a shortcut/hotkey that can be readily used to terminate", "it
      // should toggle visibility"): one press shows or hides the card, a second press soon after stops the run. Works
      // from a field too, so nobody is stuck. Left alone when the page used it (a dialog or menu closing prevents the
      // default) or when the walk's own `press Escape` sent it, so neither hides the card nor stops the run.
      if (e.key === 'Escape') {
        if (e.defaultPrevented || isWalkPressing()) return;
        // A tester using the page closes its dialog or menu with Escape; that press is the page's, not the walk's.
        // (A demo's viewer never uses the page, so there Escape is always the walk's.)
        const inPageLayer = (e.target as HTMLElement | null)?.closest?.('dialog[open], [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]');
        if (!isDemo && inPageLayer) return;
        const now = Date.now();
        if (now - lastEscape.current <= ESCAPE_TWICE_MS) {
          lastEscape.current = 0;
          e.preventDefault();
          void stop();
        } else {
          lastEscape.current = now;
          setToggled((v) => !v);
        }
        return;
      }
      if (!isDemo) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;
      if (e.key === ' ' && !missing) {
        e.preventDefault();
        togglePause();
      } else if (e.key === 'ArrowRight' && (phase === 'waiting' || lookBack !== null)) {
        e.preventDefault();
        next();
      } else if (e.key === 'ArrowLeft' && captions.length > 1 && (lookBack === null || lookBack > 0)) {
        e.preventDefault();
        setLookBack((b) => (b === null ? captions.length - 2 : Math.max(0, b - 1)));
      }
    };
  });
  // Subscribed while any walk is on (Escape is every walk's); the handler reads the current state through keysRef.
  const hasWalk = walk !== null;
  useEffect(() => {
    if (!hasWalk || hidden) return undefined;
    const onKey = (e: KeyboardEvent) => keysRef.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hasWalk, hidden]);

  // The getting-ready screen's ask, stable per run (its poll restarts whenever this changes).
  useEffect(() => {
    walkRef.current = walk;
  }, [walk]);
  const readyRunId = isDemo && walk && adapter.demoReadiness && readied !== walk.id ? walk.id : null;
  const loadReadiness = useCallback(
    () => (readyRunId && walkRef.current && adapter.demoReadiness ? adapter.demoReadiness(walkRef.current) : Promise.reject(new Error('No demo'))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [readyRunId],
  );

  if (drivenElsewhere && typeof document !== 'undefined') {
    // Another tab of this browser drives the live walk: say so, and let the tester move it here on purpose.
    return createPortal(
      <div role="status" className="fixed bottom-4 left-4 z-[70] flex items-center gap-3 rounded-full border border-white bg-white/90 px-4 py-2 text-xs text-slate-600 shadow-lg backdrop-blur-xl">
        <span>A walk is running in another tab of this browser.</span>
        <button
          type="button"
          onClick={() => {
            if (!liveWalkId.current) return;
            takeWalkHere(liveWalkId.current);
            setDrivenElsewhere(false);
            window.dispatchEvent(new Event(WALK_NUDGE_EVENT));
          }}
          className="whitespace-nowrap rounded-full px-3 py-1 font-medium text-[#4361EE] outline-none hover:bg-[#4361EE]/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]/40"
        >
          Run it here
        </button>
      </div>,
      document.body,
    );
  }

  if (hidden || (phase === 'idle' && !walk && !writing) || typeof document === 'undefined') return null;

  const title = (key: string) => adapter.titleOf?.(key) ?? key;

  // The tester's verdict ended a guided run: clean-up follows on the server; the tab leaves the person it became.
  const guidedEnded = (ended: Walk, findingId: string | null) => {
    setWalk(ended);
    setPhase('ended');
    setNote(findingId ? 'A finding was filed with your words.' : null);
    liveTabWalk.current = null;
    forgetWalk(ended.id);
    releaseWalk(ended.id);
    void adapter.leave?.();
  };
  const step = walk ? walk.steps[walk.cursor] : undefined;
  const lastDone = walk ? [...walk.results].reverse().find((r) => r.idx < walk.cursor) : undefined;
  const lastStep = lastDone && walk ? walk.steps[lastDone.idx] : undefined;
  const failedResult = walk?.results.find((r) => r.status === 'failed');
  // The newest email a `show email` step found (its evidence names it), opened until the presenter closes it.
  const showResult = walk ? [...walk.results].reverse().find((r) => walk.steps[r.idx]?.verb === 'show' && r.status === 'passed' && typeof r.evidence?.email_id === 'string') : undefined;
  // A full-screen scene is the next thing to watch, so an email the step before it opened gives way to it (1.183).
  // It is there while the captions after it talk about it; once the demo has done something else, it is put away
  // (2026-12-23: one opened at the very end of a sign-up video, over the admin's own name and address).
  const movedPastEmail = Boolean(walk && showResult && walk.results.some((r) => r.idx > showResult.idx && walk.steps[r.idx]?.verb !== 'say'));
  const shownEmail = walk && showResult && !movedPastEmail && !(sceneNow && adapter.demoScene) ? { key: `${walk.id}:${showResult.idx}`, id: String(showResult.evidence?.email_id) } : null;

  // ONE getting-ready screen (owner 2026-12-19): the people and data set up underneath while the narration gets its
  // voice; the first caption waits for both. A step it could not take, or the end, shows the demo card instead.
  if (walk && isDemo && readyRunId && phase !== 'ended' && !missing && LIVE.includes(walk.status)) {
    return createPortal(
      <div data-walk-overlay="">
        <NarrationReadiness
          load={loadReadiness}
          title={title(walk.unit_key)}
          setup={{ done: phase === 'readying', status: phase === 'switching' ? 'Signing in as the next person in the demo.' : null }}
          zIndex={2147483001}
          onStart={() => {
            markReadied(walk.id);
            setPhase('stepping');
            void tick();
          }}
          onCancel={() => void stop()}
        />
      </div>,
      document.body,
    );
  }

  if (walk && isDemo) {
    const demoPhase = phase === 'ended' ? 'ended' : missing ? 'missing' : phase === 'waiting' ? 'waiting' : phase === 'server' ? 'server' : phase === 'switching' ? 'switching' : phase === 'paused' ? 'paused' : 'acting';
    const position = shown ? captions.indexOf(shown) + 1 : 0;
    const recordingNow = adapter.demoRecording?.() === true;
    const scene = sceneNow ? adapter.demoScene?.(sceneNow, { playing: phase !== 'paused', leaving: false }) : null;
    const leavingScene = sceneLeaving ? adapter.demoScene?.(sceneLeaving, { playing: false, leaving: true }) : null;
    return createPortal(
      <div data-walk-overlay="">
        {/* Over the page and the ring, under the card. Keyed by its caption, so one that is leaving is the same element. */}
        {[[sceneNow, scene], [sceneLeaving, leavingScene]].map(([of, drawn]) => (of && drawn ? (
          <div key={(of as DemoCaption).idx} data-demo-scene="" className="fixed inset-0" style={{ zIndex: 2147482500 }}>{drawn as React.ReactNode}</div>
        ) : null))}
        <DemoBar
          sceneShowing={Boolean(scene)}
          title={title(walk.unit_key)}
          caption={shown}
          scenario={shown ? scenarioAt(walk.steps, shown.idx) : null}
          position={position}
          total={captionCount(walk.steps)}
          lookingBack={lookBack !== null}
          phase={demoPhase}
          missing={missing}
          endedText={phase === 'ended' ? (walk.status === 'stopped' ? 'The demo was stopped. Its test people and data are being removed.' : 'That is the end of the demo. Its test people and data are being removed.') : null}
          canBack={captions.length > 1 && (lookBack === null || lookBack > 0)}
          onBack={() => setLookBack((b) => (b === null ? captions.length - 2 : Math.max(0, b - 1)))}
          onNext={next}
          onPause={togglePause}
          onStop={() => void stop()}
          onSkip={() => void skipMissed()}
          onClose={() => setHidden(true)}
          recording={recordingNow}
          toggled={toggled}
          onShow={() => setToggled((v) => !v)}
          extra={phase !== 'ended' ? (
            <>
            {soundOff ? (
              <button type="button" onClick={turnOnSound} className="whitespace-nowrap rounded-full bg-[#4361EE] px-3 py-1.5 text-xs font-medium text-white outline-none hover:bg-[#3651d4] focus-visible:ring-2 focus-visible:ring-[#4361EE]/40">
                Turn on sound
              </button>
            ) : adapter.demoNarration?.() ? null : (
              <button type="button" onClick={toggleReadAloud} aria-pressed={readAloud} className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#4361EE] ${readAloud ? 'bg-[#4361EE]/10 text-[#4361EE]' : 'bg-slate-900/5 text-slate-700 hover:bg-slate-900/10'}`}>
                {readAloud ? 'Reading aloud' : 'Read aloud'}
              </button>
            )}
            <button type="button" onClick={toggleSpeed} aria-label={`Speed ${speed === 1 ? '1x' : '1.5x'}, press for ${speed === 1 ? '1.5x' : '1x'}`} title="Keys: Space pauses, arrows go back and next" className="whitespace-nowrap rounded-full bg-slate-900/5 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none hover:bg-slate-900/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]">
              {speed === 1 ? '1x' : '1.5x'}
            </button>
            {adapter.demoEmails ? <button type="button" onClick={() => setEmailsOpen((o) => !o)} aria-pressed={emailsOpen} className="whitespace-nowrap rounded-full bg-slate-900/5 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none hover:bg-slate-900/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]">
              Emails
            </button> : null}
            </>
          ) : undefined}
        />
        {(emailsOpen || (shownEmail && closedShow !== shownEmail.key)) && adapter.demoEmails ? (
          <DemoEmails
            adapter={adapter}
            walkId={walk.id}
            openId={shownEmail && closedShow !== shownEmail.key ? shownEmail.id : null}
            onClose={() => {
              setEmailsOpen(false);
              if (shownEmail) setClosedShow(shownEmail.key);
            }}
          />
        ) : null}
        {note && demoBarShows({ recording: recordingNow, toggled, phase: demoPhase }) ? <p data-porter-chrome="" className="fixed bottom-1 left-1/2 z-[2147483000] -translate-x-1/2 text-xs text-slate-500">{note}</p> : null}
      </div>,
      document.body,
    );
  }

  const guidedNow = Boolean(walk && walk.status === 'guided' && phase !== 'ended');
  // What the folded strip says: whose test or walk, and where it is.
  const stripText = walk
    ? guidedNow
      ? `Your test: ${title(walk.unit_key)}`
      : `${walk.guided ? 'Your test' : 'Porter is walking'}: ${title(walk.unit_key)}${phase === 'ended' ? ' · ended' : ` · step ${Math.min(walk.cursor + 1, walk.steps.length)} of ${walk.steps.length}`}`
    : writing
      ? writing.state === 'writing' ? 'Porter is writing the walk' : writing.state === 'review' ? 'The walk needs your review' : 'Porter could not write the walk'
      : 'The walk';

  // Escape hid the card (owner 2026-12-21: "it should toggle visibility and apply to all walk types"). It comes back on
  // its own for a step it could not take, a failure, or the end, so Stop and the verdict are never out of reach.
  // The pill (or Escape again) brings it back.
  if (walk && toggled && walk.status !== 'guided' && !missing && !failedResult && phase !== 'ended') {
    return createPortal(<WalkCardHiddenPill kind="walk" phase={phase} onShow={() => setToggled((v) => !v)} />, document.body);
  }

  return createPortal(
    <FloatingPanel
      id="walk"
      label="The walk"
      attrs={{ 'data-walk-overlay': '', 'data-porter-chrome': '' }}
      role={null}
      ariaLive="polite"
      // Moves and folds into a strip (owner 2026-12-08: "especially the manual run"), so the page under it is reachable.
      // A guided card scrolls its own body (2026-12-07: two scrollbars, one inside the other); every other state scrolls here.
      className={`max-h-[calc(100dvh-2rem-var(--floating-dock-offset,0px))] w-[min(380px,calc(100vw-2rem))] ${guidedNow ? 'flex flex-col overflow-hidden' : 'overflow-y-auto'} rounded-2xl border border-white bg-white/85 p-4 text-sm text-slate-700 shadow-xl backdrop-blur-xl`}
      headerClassName="-mx-2 -mt-2 mb-1"
      busy={phase === 'stepping' || phase === 'repairing' || phase === 'server' || phase === 'switching' || phase === 'writing'}
      strip={stripText}
    >
      {walk && walk.status === 'guided' && phase !== 'ended' ? (
        // Keyed by scene: each scene of a hand-walked flow starts with a clean checklist and verdict.
        <GuidedCard key={`${walk.id}:${walk.guided?.scene_index ?? 0}`} walk={walk} adapter={adapter} title={title(walk.unit_key)} onEnded={guidedEnded} />
      ) : walk ? (
        <>
          <p className="font-semibold text-slate-900">{walk.guided?.scenes?.length ? (phase === 'ended' ? 'Your story' : `Setting up scene ${(walk.guided.scene_index ?? 0) + 1} of ${walk.guided.scenes.length}`) : walk.guided ? (phase === 'ended' ? 'Your test' : 'Setting up your test') : 'Porter is walking'}: {title(walk.unit_key)}</p>
          {phase === 'ended' ? (
            <>
              <p className={`mt-2 ${walk.status === 'passed' ? 'text-emerald-700' : walk.status === 'failed' ? 'text-red-700' : 'text-slate-600'}`}>
                {(walk.guided ? GUIDED_ENDED[walk.status] : undefined) ?? ENDED[walk.status] ?? walk.status}
                {walk.status === 'failed' && (failedResult?.error ?? walk.error) ? ` ${failedResult?.error ?? walk.error}` : ''}
              </p>
              {/* A hand-walked story was judged scene by scene on its card: nothing more to ask. */}
              {walk.flow && !walk.guided?.scenes?.length && (walk.status === 'passed' || walk.status === 'failed') ? <FlowVerdict key={walk.id} walk={walk} flow={walk.flow} adapter={adapter} /> : null}
            </>
          ) : (
            <>
              <p className="mt-1 text-xs text-slate-500">
                Step {Math.min(walk.cursor + 1, walk.steps.length)} of {walk.steps.length}
                {walk.acting_as ? ` · as ${walk.acting_as}` : ''}
              </p>
              {walk.flow ? <FlowSceneHeader walk={walk} flow={walk.flow} /> : null}
              {phase === 'waiting' && lastStep ? (
                <p className="mt-2 text-xs text-slate-600">
                  Done ({lastDone?.status === 'passed' ? 'passed' : lastDone?.status.replace('_', ' ')}): <code className="break-words text-slate-800">{lastStep.raw}</code>
                </p>
              ) : null}
              {step ? (
                <>
                  {phase === 'waiting' ? <p className="mt-2 text-xs font-medium text-slate-700">Next:</p> : null}
                  <code className="mt-1 block whitespace-pre-wrap break-words rounded-lg bg-slate-900/5 px-2 py-1 text-xs text-slate-800">{step.raw}</code>
                </>
              ) : null}
              <p className="mt-2 text-xs text-slate-500">
                {phase === 'waiting' ? 'Look at the page, then press Next.' : phase === 'repairing' ? 'That step named something this page does not have. Repairing it from what the page offers…' : phase === 'server' ? 'The server is taking this step…' : phase === 'switching' ? `Switching to ${walk.acting_as}…` : phase === 'paused' ? 'Paused.' : 'Working in this tab…'}
              </p>
              {walk.guided?.scenes?.length ? (
                // The set-up runs by itself; the scene's card opens when it is ready.
                <p className="mt-2 text-xs text-slate-700">Getting the scene ready for you. Its checklist opens here when it is.</p>
              ) : walk.flow?.mode === 'walk' ? (
                // "Walk it myself" always waits for Next, so the autoplay switch would only say something untrue.
                <p className="mt-2 text-xs text-slate-700">You are walking it yourself: each step waits for Next.</p>
              ) : (
              <label className="mt-2 flex w-fit cursor-pointer items-center gap-2 text-xs text-slate-700">
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoplay}
                  aria-label="Autoplay"
                  onClick={toggleAutoplay}
                  className={`relative h-5 w-9 shrink-0 rounded-full outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#4361EE] ${autoplay ? 'bg-[#4361EE]' : 'bg-slate-300'}`}
                >
                  <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${autoplay ? 'left-[18px]' : 'left-0.5'}`} />
                </button>
                <span>Autoplay {autoplay ? 'on: every step runs by itself' : 'off: one step at a time'}</span>
              </label>
              )}
            </>
          )}
          <div className="mt-3 flex gap-2">
            {phase === 'ended' ? (
              <button type="button" onClick={() => setHidden(true)} className="whitespace-nowrap rounded-full bg-slate-900/5 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none hover:bg-slate-900/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]">
                Close
              </button>
            ) : (
              <>
                {phase === 'waiting' ? (
                  <button type="button" onClick={next} className="whitespace-nowrap rounded-full bg-[#4361EE] px-4 py-1.5 text-xs font-semibold text-white outline-none hover:bg-[#3651d4] focus-visible:ring-2 focus-visible:ring-[#4361EE]">
                    Next
                  </button>
                ) : null}
                <button type="button" onClick={togglePause} className="whitespace-nowrap rounded-full bg-slate-900/5 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none hover:bg-slate-900/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]">
                  {phase === 'paused' ? 'Resume' : 'Pause'}
                </button>
                <button type="button" onClick={() => void stop()} title="Keys: Escape hides or shows this card, Escape twice stops" aria-keyshortcuts="Escape Escape" className="whitespace-nowrap rounded-full bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 outline-none hover:bg-red-100 focus-visible:ring-2 focus-visible:ring-red-400">
                  Stop
                </button>
              </>
            )}
          </div>
          {adapter.addNote ? <NoteComposer walkId={walk.id} onSave={adapter.addNote.bind(adapter)} /> : null}
        </>
      ) : writing ? (
        <>
          <p className="font-semibold text-slate-900">
            {writing.state === 'writing' ? 'Porter is writing the walk' : writing.state === 'review' ? 'The walk needs your review' : 'Porter could not write the walk'}
          </p>
          <p className="mt-1 text-xs text-slate-500">{title(writing.unit_key)}</p>
          {writing.error ? <p className={`mt-2 text-xs ${writing.state === 'review' ? 'text-slate-700' : 'text-red-700'}`}>{writing.error}</p> : null}
          {writing.state === 'failed' || writing.state === 'review' ? (
            <button type="button" onClick={() => setHidden(true)} className="mt-3 whitespace-nowrap rounded-full bg-slate-900/5 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none hover:bg-slate-900/10">
              Close
            </button>
          ) : null}
        </>
      ) : null}
      {note ? <p className="mt-2 text-xs text-slate-500">{note}</p> : null}
    </FloatingPanel>,
    document.body,
  );
}
