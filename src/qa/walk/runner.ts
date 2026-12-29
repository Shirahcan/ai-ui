/**
 * Takes ONE tab step of a walk: fills its {names} from what the walk saved, does it, and says what happened. The
 * server's steps never come here ({@link onServer}); `goto` and `as` lead to a page change, after which the runtime
 * reloads the walk and carries on.
 */
import { choose, click, DELAY_MAX_MS, drag, press, setChecked, sign, type, upload, waitDelay, waitFor, waitForEvent } from './actions';
import { amountNear, noteInput, noteSwap } from './checks';
import { expectTab, region } from './expect';
import { chaos, clickTwice, typeSlowly } from './fidget';
import { setNetwork } from './network';
import { find as findTarget } from './targets';
import { becauseText, pageReady } from './pageLoad';
import { consoleNow, look, watchClick } from './read';
import { HIGHLIGHT_KINDS, highlightFor, highlightManyFor, type HighlightItem, type HighlightKind } from './demo';
import { forgetLoadingSeen } from './settle';
import { fill, WalkExpressionError } from './types';
import type { Walk, WalkAdapter, WalkOutcome, WalkStep, WalkTarget } from './types';

export interface StepContext {
  adapter: WalkAdapter;
  walk: Walk;
  /** When the step before this one started, for `expect request`. */
  since: number;
}

/** The id at a position of the current path: path:2 on /client/cases/abc/journey is "abc". */
export function fromPath(spec: string, pathname: string): string | null {
  const n = Number(spec.slice('path:'.length));
  const parts = pathname.split('/').filter(Boolean);
  const part = Number.isInteger(n) && n >= 1 ? parts[n - 1] : undefined;
  return part !== undefined ? decodeURIComponent(part) : null;
}

/** File types a picker accepts, from its `accept` (".pdf,image/*" -> ["pdf","jpg","png"]). */
function acceptedTypes(): string[] | null {
  const input = document.querySelector('input[type=file]') as HTMLInputElement | null;
  const accept = input?.accept?.toLowerCase() ?? '';
  if (!accept) return null;
  const types = accept.split(',').flatMap((a) => {
    const t = a.trim();
    if (t === 'image/*') return ['jpg', 'png'];
    if (t.startsWith('.')) return [t.slice(1)];
    if (t.includes('/')) return [(t.split('/')[1] ?? '').replace('jpeg', 'jpg')].filter(Boolean);
    return [];
  });
  return types.length ? Array.from(new Set(types)) : null;
}

/**
 * Steps after which the tab shows a freshly loaded page. Not `as`: it runs on the server, and the tab only switches if
 * it looks while the walk is someone else, so `as admin` ... `as client` taken in one go leaves the client's page as
 * it was (2026-12-07: the journey still showed the payment the admin had just recorded). A server step behind an `as`
 * therefore still makes the next goto open the page afresh.
 */
const LOADS = ['goto', 'reload'];

/** A server step ran since the tab last opened a page: what the page shows may be out of date. */
export function changedBehindThePage(walk: Walk): boolean {
  for (let i = walk.cursor - 1; i >= 0; i--) {
    const s = walk.steps[i];
    if (!s) continue;
    if (s.engine === 'server') return true;
    if (LOADS.includes(s.verb)) return false;
  }
  return false;
}

/**
 * How many times this goto already sent the browser on, kept across the page loads a redirect causes. A goto may send
 * it TWICE before it fails: the first send can be overtaken by a landing an earlier step started (Portify 2026-12-15:
 * `as {case}.consultant` switched the account, the switch's own load landed on /consultant/dashboard just after the
 * goto navigated, and the goto failed as "redirected" on a page the consultant could open). A real redirect sends the
 * browser off the page every time, so it still fails, one load later.
 */
const GOTO_SENDS = 2;

function timesSent(key: string): number {
  try {
    return Number(window.sessionStorage.getItem(key) ?? 0) || 0;
  } catch {
    return 0;
  }
}

function markSent(key: string): void {
  try {
    window.sessionStorage.setItem(key, String(timesSent(key) + 1));
  } catch {
    // No storage (a locked-down browser): the 20 s wait below still ends a redirect that keeps the runtime alive.
  }
}

function forgetSent(key: string): void {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Nothing kept, nothing to forget.
  }
}

/** Where the app sent the browser instead of the page the walk opened. */
function redirectedText(path: string): string {
  const at = window.location.pathname;
  return `Could not open ${path}: the app sent the browser to ${at} instead. The person the walk is acting as may not be allowed there yet (for example, their setup is not finished).`;
}

/**
 * The picks of a `highlight all` block (qa-kit 0.67.0) as ring items: each target with the scope its own `in` names
 * (words of a banner, card or section, or a role and name), looked up afresh on every placement.
 */
export function highlightItems(picks: unknown): HighlightItem[] {
  if (!Array.isArray(picks)) return [];
  return picks.flatMap((p) => {
    const pick = (p ?? {}) as { target?: unknown; within?: unknown; within_target?: unknown };
    if (!Array.isArray(pick.target) || pick.target.length !== 2) return [];
    const target: WalkTarget = [String(pick.target[0]), String(pick.target[1])];
    const inside: WalkTarget | null = Array.isArray(pick.within_target) && pick.within_target.length === 2 ? [String(pick.within_target[0]), String(pick.within_target[1])] : null;
    const scope = typeof pick.within === 'string'
      ? () => region(String(pick.within))
      : inside ? () => findTarget(inside[0], inside[1]) : undefined;
    return [{ target, ...(scope ? { scope } : {}) }];
  });
}

/** The steps that put a person's input on the page: the 500ms after each is theirs for `expect stable`. */
const INPUT_VERBS = ['click', 'type', 'choose', 'check', 'uncheck', 'upload', 'sign', 'drag', 'press', 'chaos'];

export async function runTabStep(step: WalkStep, ctx: StepContext): Promise<WalkOutcome> {
  // `expect loading` reads what the page showed loading since the step that opened or changed it began.
  if (step.verb === 'goto' || step.verb === 'reload' || INPUT_VERBS.includes(step.verb)) forgetLoadingSeen();
  const out = await takeTabStep(step, ctx);
  if (INPUT_VERBS.includes(step.verb)) noteInput();
  return out;
}

async function takeTabStep(step: WalkStep, ctx: StepContext): Promise<WalkOutcome> {
  let args: Record<string, unknown>;
  try {
    args = fill(step.args, ctx.walk.saved);
  } catch (e) {
    // A `{= expr }` that could not be worked out (qa-kit 0.47.0) fails the step in words, never types the raw text.
    if (e instanceof WalkExpressionError) return { status: 'failed', evidence: { step: step.raw }, error: e.message };
    throw e;
  }
  const target = args.target as WalkTarget;
  try {
    switch (step.verb) {
      case 'goto': {
        const path = String(args.path);
        const [wantPath, wantQuery] = path.split('?');
        // Opening the page the tab is already on, after the server changed something behind it, is opening it AGAIN, as
        // a person would, so it shows what changed (2026-12-07: after `server pay`, `goto` the same journey read the
        // stale page and still saw the pre-payment offer). The runtime loads it afresh once this is recorded, exactly
        // like `reload`. With nothing changed behind it, the page stays as it is.
        // Marks a navigation this goto already sent (see THE APP MAY SEND THE BROWSER ELSEWHERE below); arriving clears it.
        const sentKey = `qa-walk-goto:${ctx.walk.id}:${ctx.walk.cursor}`;
        // An address without a query is an address of its own: from `/list?view=before`, `goto /list` stayed on the view
        // (Portify 2026-12-29, twice in one day). A query the app itself added while this goto arrived is still the page.
        const arrivedByThis = wantQuery === undefined && timesSent(sentKey) > 0;
        const here = window.location.pathname === wantPath && (arrivedByThis || window.location.search === (wantQuery ? `?${wantQuery}` : ''));
        if (window.location.pathname === wantPath) forgetSent(sentKey);
        if (here && changedBehindThePage(ctx.walk)) {
          return { status: 'passed', evidence: { opened: path, reloaded: true } };
        }
        // ⚠ THE SAME PAGE WITH ANOTHER QUERY is a page a person ARRIVES at (the card checkout returns to
        // `/client/cases/{id}?payment=success` with a full load). Only the path used to be compared, so the tab stayed on
        // the old address, the query never applied and the page was read stale (Portify 2026-12-08,
        // finance.checkout#pay-activation-by-card still saw "Complete your payment to get started"). It is loaded afresh
        // at that address, once this is recorded.
        if (window.location.pathname === wantPath && !here) {
          return { status: 'passed', evidence: { opened: path, reloaded: true, load: path } };
        }
        // ⚠ THE APP MAY SEND THE BROWSER ELSEWHERE (Portify 2026-12-09: a BYO consultant whose setup is unfinished opening
        // /consultant/settings/billing lands on /consultant/onboarding). When that redirect reloads the shell, the runtime
        // on the new page takes this same goto again, navigates again, is redirected again: the walk looped for an hour.
        // Each attempt is counted for this walk step, so an arrival off the page after GOTO_SENDS of them fails ONCE,
        // naming where the app went, instead of navigating forever.
        if (window.location.pathname !== wantPath) {
          if (timesSent(sentKey) >= GOTO_SENDS) {
            forgetSent(sentKey);
            return { status: 'failed', evidence: { wanted: path, at: window.location.pathname, redirected: true }, error: redirectedText(path) };
          }
          markSent(sentKey);
          ctx.adapter.navigate(path);
        }
        // How long the move itself takes, apart from the waits around it (Portify 2026-12-15 benchmark: a goto's step
        // took 11 s at the median while the page's own ready and settle took 1.5 s, and nothing said where the rest went).
        const sent = Date.now();
        const arrived = await new Promise<boolean>((resolve) => {
          const end = Date.now() + 20000;
          // Every 25ms, so the moment of arrival is known closely: `expect stable` counts from it (noteSwap).
          const tick = () => (window.location.pathname === path.split('?')[0] ? resolve(true) : Date.now() > end ? resolve(false) : setTimeout(tick, 25));
          tick();
        });
        if (arrived && !here) noteSwap(sent, Date.now());
        forgetSent(sentKey);
        if (!arrived) {
          return { status: 'failed', evidence: { wanted: path, at: window.location.pathname, redirected: true }, error: redirectedText(path) };
        }
        // Arrived is not loaded (plan walk-sync-journal 02): an in-app move is done when the app says the page is
        // ready. A full load ends this page first; the next step then waits for ready on the new one.
        const arrivedMs = Date.now() - sent;
        const ready = await pageReady();
        // `arrived_ms`: the address changed; `loaded_ms`: the new page said it is ready. Named apart from the runtime's
        // own `page_ready_ms` (the PREVIOUS page's ready, taken before every step), which used to overwrite this one.
        return ready.how === 'timeout'
          ? { status: 'failed', evidence: { opened: path, arrived_ms: arrivedMs, waited_ms: ready.waited_ms, because: ready.because ?? [] }, error: `${path} opened but never finished loading (waited ${Math.round(ready.waited_ms / 1000)} s${becauseText(ready)}).` }
          : { status: 'passed', evidence: { opened: path, arrived_ms: arrivedMs, ...(ready.how === 'app' ? { loaded_ms: ready.waited_ms } : {}) } };
      }
      case 'click': {
        // `in "<words>"` / `in <role> "<name>"` (qa-kit 0.59.0): the container is found afresh on every look.
        const inside = args.within_target as WalkTarget | undefined;
        const within = typeof args.within === 'string'
          ? () => region(String(args.within))
          : Array.isArray(inside) ? () => findTarget(inside[0], inside[1]) : undefined;
        return args.twice ? await clickTwice(target) : await click(target, within, args.double === true);
      }
      case 'type':
        return args.slowly ? await typeSlowly(target, String(args.value)) : await type(target, String(args.value));
      // qa-kit 0.51.0: Back, the fidgeter and the bad connection.
      case 'back': {
        const from = window.location.pathname + window.location.search;
        window.history.back();
        const moved = await new Promise<boolean>((resolve) => {
          const end = Date.now() + 5000;
          const tick = () => (window.location.pathname + window.location.search !== from ? resolve(true) : Date.now() > end ? resolve(false) : setTimeout(tick, 100));
          tick();
        });
        if (!moved) return { status: 'failed', evidence: { at: from }, error: `Back did not leave ${from}: there was no page before it in this tab.` };
        const ready = await pageReady();
        return { status: 'passed', evidence: { from, to: window.location.pathname + window.location.search, ...(ready.how === 'app' ? { page_ready_ms: ready.waited_ms } : {}) } };
      }
      case 'chaos':
        return await chaos(Number(args.n ?? 3));
      case 'network': {
        const mode = String(args.mode);
        setNetwork(mode === 'slow' ? { mode: 'slow', ms: Number(args.ms) } : mode === 'offline' ? { mode: 'offline' } : { mode: 'normal' });
        return { status: 'passed', evidence: { network: mode === 'slow' ? `slow, ${Number(args.ms) / 1000} s a request` : mode } };
      }
      case 'choose':
        return await choose(target, String(args.value));
      case 'check':
        return await setChecked(target, true);
      case 'uncheck':
        return await setChecked(target, false);
      case 'upload': {
        const file = await ctx.adapter.specimen(ctx.walk.id, String(args.document), acceptedTypes());
        return await upload(target, file);
      }
      case 'sign':
        return await sign(target);
      case 'drag':
        return await drag(target, args.to as WalkTarget);
      case 'press':
        return await press(String(args.key));
      case 'wait_for':
        // Time passing as part of what is tested (qa-kit 0.44.0); a live push by name (0.43.0), received since the last
        // action; otherwise something appearing.
        // `within=` (qa-kit 0.75.0) bounds this one wait, for what a queued job brings.
        if (typeof args.delay_ms === 'number') return await waitDelay(args.delay_ms, String(args.because ?? ''));
        return typeof args.event === 'string'
          ? await waitForEvent(
              args.event,
              typeof args.channel === 'string' ? args.channel : null,
              ctx.since,
              typeof args.within_ms === 'number' ? Math.min(args.within_ms, DELAY_MAX_MS) : undefined,
            )
          : await waitFor(target, typeof args.within_ms === 'number' ? args.within_ms : undefined);
      case 'save': {
        // qa-kit 0.51.0: the money figure beside a label, saved as a plain decimal (625.00).
        if (typeof args.amount === 'string') {
          const scope = typeof args.within === 'string' ? region(args.within) : Array.isArray(args.within_target) ? findTarget(String(args.within_target[0]), String(args.within_target[1])) : document;
          const found = scope ? amountNear(args.amount, scope) : { money: null, why: 'The section it is in is not on the page.' };
          if (found.money === null) return { status: 'failed', evidence: { label: args.amount }, error: found.why };
          return { status: 'passed', evidence: { value: found.money.value.toFixed(2), shows: found.money.text } };
        }
        const value = fromPath(String(args.value), window.location.pathname);
        return value
          ? { status: 'passed', evidence: { value } }
          : { status: 'failed', evidence: { path: window.location.pathname }, error: `${String(args.value)} is not part of ${window.location.pathname}.` };
      }
      case 'expect':
        return await expectTab(args, { walkId: ctx.walk.id, since: ctx.since, saved: ctx.walk.saved });
      case 'if': {
        // qa-kit 0.60.0 (owner 2026-12-15): the same check as `expect`, read once, never failing the walk. The server
        // takes the branch from `condition` (QaWalk::record), so every engine branches the same way.
        if (String(args.what) === 'says') {
          return { status: 'failed', evidence: {}, error: 'An if cannot wait on a judged meaning check (says): use text, visible or another page check.' };
        }
        const out = await expectTab(args, { walkId: ctx.walk.id, since: ctx.since, saved: ctx.walk.saved });
        return {
          status: 'passed',
          evidence: { ...out.evidence, condition: out.status === 'passed', ...(out.status !== 'passed' && out.error ? { did_not_hold: out.error } : {}) },
        };
      }
      // Read verbs (v1.86.0, Porter work sessions): they change nothing.
      case 'look':
        return look(args);
      case 'watch':
        return await watchClick(target);
      case 'console':
        return consoleNow(ctx.walk.id);
      case 'say':
        // A demo's caption: the runtime shows it; as a step it only marks the place (a test run skips it).
        return { status: 'passed', evidence: { said: String(step.args.caption ?? '') } };
      case 'highlight': {
        // qa-kit 0.66.0 (owner 2026-12-18): point at one element (any role) for a while; changes nothing.
        const inside = args.within_target as WalkTarget | undefined;
        const scope = typeof args.within === 'string' ? region(String(args.within)) : Array.isArray(inside) ? findTarget(inside[0], inside[1]) : document;
        if (args.all !== true && (!scope || !target || !findTarget(target[0], target[1], scope))) {
          return { status: 'failed', evidence: { looked_for: `${target[0]} "${target[1]}"` }, error: `There is no ${target[0]} "${target[1]}" on the page to highlight.` };
        }
        const kind = HIGHLIGHT_KINDS.includes(args.kind as HighlightKind) ? (args.kind as HighlightKind) : 'ring';
        const ms = typeof args.ms === 'number' ? args.ms : 1500;
        if (args.all === true) {
          // `highlight all` (qa-kit 0.67.0): every pick at once, each in its own scope; fails only when none is there.
          const { found, missing } = await highlightManyFor(highlightItems(args.targets), kind, ms);
          const said = (ts: WalkTarget[]) => ts.map((t) => `${t[0]} "${t[1]}"`);
          return found.length > 0
            ? { status: 'passed', evidence: { highlighted: said(found), ...(missing.length ? { not_on_the_page: said(missing) } : {}), kind, ms } }
            : { status: 'failed', evidence: { looked_for: said(missing) }, error: `None of ${said(missing).join(', ')} is on the page to highlight.` };
        }
        await highlightFor(target, kind, ms);
        return { status: 'passed', evidence: { highlighted: `${target[0]} "${target[1]}"`, kind, ms } };
      }
      case 'while': {
        // qa-kit 0.66.0: the runtime started the op before this step (the narration, the ring); its steps run now.
        const op = (step.args as { op?: { verb?: string } }).op;
        return { status: 'passed', evidence: { alongside: String(op?.verb ?? '') } };
      }
      case 'end':
        // `end while` (the only end the tab takes): the runtime waited for the op before this step.
        return { status: 'passed', evidence: { ended: String(args.what ?? '') } };
      case 'reload':
        // Recorded first, then the runtime loads the page again (2026-12-04): another party's change now shows.
        return { status: 'passed', evidence: { reloaded: window.location.pathname } };
      case 'scenario':
        // The start of a named part of a demo: shown by the runtime; changes nothing.
        return { status: 'passed', evidence: { scenario: String(step.args.name ?? '') } };
      case 'scene':
        // The start of a flow's scene (qa-kit 0.55): the scene card shows it; as a step it only marks the place.
        return { status: 'passed', evidence: { scene: String(step.args.id ?? ''), title: String(step.args.title ?? '') } };
      default:
        return { status: 'failed', evidence: {}, error: `The tab does not know how to "${step.verb}".` };
    }
  } catch (e) {
    return { status: 'failed', evidence: { step: step.raw }, error: e instanceof Error ? e.message : String(e) };
  }
}
