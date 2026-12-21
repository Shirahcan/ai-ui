/**
 * A WALK in the tester's own tab: the server holds the walk (its steps, parsed from BWL, and its cursor); the tab asks
 * for the live walk on every page load, takes the step at the cursor when it is the tab's, and reports what happened.
 * Nothing here parses BWL: steps arrive parsed by the one parser (qa-kit), so the two can never disagree.
 */

/** A target is what a person sees: a role and its accessible name. */
export type WalkTarget = [role: string, name: string];

export interface WalkStep {
  line: number;
  verb: string;
  args: Record<string, unknown>;
  /** Where the step runs: `tab`, `server` or `both`. */
  engine: 'tab' | 'server' | 'both';
  raw: string;
}

export type WalkStatus = 'queued' | 'running' | 'paused' | 'guided' | 'passed' | 'partial' | 'failed' | 'blocked' | 'stopped';

/**
 * A guided run ("Run it myself", 2026-12-02): the setup ran, and the TESTER now tests by hand from the start page. What
 * the check asks them to do and to see, and the test documents it uses, all in the check's own words.
 */
export interface WalkGuide {
  title: string;
  where: string[];
  do: string[];
  expect: string[];
  files: { document: string; label: string }[];
  /** Everyone the walk acts as, resolved (2026-12-07): the tester becomes any of them from the card. */
  people?: GuidePerson[];
  /** The checklist, from the walk's own steps: one item per person and page, in plain words. */
  items?: GuideItem[];
  /** The records the run's names point at (its test case), to find and quote. */
  records?: GuideRecord[];
  /** The tester's place on the card, kept on the server so a person switch (a reload) keeps it. */
  progress?: GuideProgress;
  /**
   * Porter puts the built checklist in plain words when the run starts (Portify owner 2026-12-10): `pending` while it
   * works (the card shows the built words and says so), `ready`, or `failed` (the built words stay, with the reason).
   */
  prepared?: 'pending' | 'ready' | 'failed';
  prepared_why?: string;
  /**
   * A flow walked by hand, scene by scene (Portify owner 2026-12-18). The run sets each scene up and waits; the card's
   * `do`, `expect`, `items`, `people` and `files` are the CURRENT scene's, and `scene_index` says which one it is.
   */
  scenes?: GuideScene[];
  scene_index?: number;
  story?: string;
}

/** One scene of a flow walked by hand: the flow file's words for it, and the hand-over line that starts it. */
export interface GuideScene {
  id: string;
  title: string;
  as?: string | null;
  where?: string | null;
  do: string[];
  see: string[];
  ux: string[];
  handover?: string | null;
}

/** The tester's verdict on one scene of a flow walked by hand: a failed or blocked one says what went wrong. */
export interface GuidedSceneBody {
  verdict: 'passed' | 'failed' | 'blocked';
  note?: string | null;
  ux: Record<string, string>;
}

/** How a server item went (Portify owner 2026-12-10): each line, passed, failed, or not run after a failure. */
export interface GuideServerResult {
  state: 'passed' | 'failed';
  lines: { text: string; status: 'passed' | 'failed' | 'not_run'; said: string | null }[];
}

export interface GuidePerson {
  ref: string;
  id: string;
  name: string;
  email: string;
  role: string;
  is_me: boolean;
  is_guest: boolean;
}

/** One line of a checklist item: what to do (with the value and the field it goes in), what to see, or a note. */
export interface GuideLine {
  /** `server`: a line the platform takes for the tester (a clock move, a record check), in a `server` item. */
  kind: 'do' | 'see' | 'note' | 'server';
  text: string;
  /** A tip Porter added where the item asked for something without saying how. */
  tip?: boolean;
  target?: WalkTarget;
  value?: string;
  /** For an upload: the test document (one of the run's files). */
  document?: string;
}

export interface GuideItem {
  /** The email of the person who does this part, or null when the walk does not say. */
  person: string | null;
  /** The page it happens on, or null when it is wherever the previous part left off. */
  path: string | null;
  lines: GuideLine[];
  /**
   * `server` (Portify owner 2026-12-10): what no tester can do (moving the test's clock, simulating an event, checking a
   * record no page shows); the platform takes it when the tester reaches it, and `server` says how it went.
   */
  kind?: 'server';
  server?: GuideServerResult | null;
  /** Porter's one or two sentences on who, where and why, when it prepared the checklist. */
  intro?: string;
}

export interface GuideRecord {
  name: string;
  kind: 'case';
  title: string;
  reference: string;
  id: string;
}

export interface GuideProgress {
  /** Checklist items done. */
  done: number[];
  /** Expectations ticked ("What you should see"). */
  seen: number[];
  /** A "Jump to" waiting for the reload after a person switch. */
  jump: string | null;
}

export type GuidedVerdict = 'passed' | 'failed' | 'blocked' | 'abandon';

export type WalkStepStatus = 'passed' | 'failed' | 'not_checked' | 'skipped';

export interface WalkStepResult {
  idx: number;
  status: WalkStepStatus;
  evidence: Record<string, unknown> | null;
  error: string | null;
}

export interface Walk {
  id: string;
  unit_key: string;
  engine: 'api' | 'tab';
  status: WalkStatus;
  cursor: number;
  steps: WalkStep[];
  acting_as: string | null;
  error: string | null;
  saved: Record<string, string>;
  finding_id: string | null;
  results: WalkStepResult[];
  /** Set on a guided run. */
  guided?: WalkGuide | null;
  /** `demo` for a walkthrough demo run (Portify plan porter-walkthrough-demos): captions wait for Next, nothing is judged. */
  mode?: 'demo' | null;
  /** Set when this walk is a flow's story (Portify plan flow-tester-passes-2026-12-09, 05c). */
  flow?: WalkFlow | null;
  started_at: string | null;
  ended_at: string | null;
}

/** A flow's story run: its scenes (what the tester should see in each, the UX questions) and how it was started. */
export interface WalkFlow {
  key: string;
  title: string;
  /** play: steps run by themselves; walk: the tester presses Next on each. */
  mode: 'play' | 'walk';
  viewport: string;
  kind: 'author' | 'tester';
  scenes: {
    id: string;
    title: string;
    see: string[];
    ux: string[];
    /** The people and test files this scene made (Portify owner 2026-12-09), shown to the tester on the scene. */
    people?: { name: string; email: string }[];
    files?: { name: string; label: string }[];
  }[];
}

/** The tester's judgement once a flow's story ends. */
export interface FlowVerdictBody {
  verdict: 'passed' | 'failed';
  note?: string | null;
  scenes: { id: string; status: 'passed' | 'failed'; note?: string | null }[];
  ux: Record<string, string>;
}

/**
 * While Porter writes a walk (or could not). `review`: written, but its audit left questions only a person can settle;
 * the walk waits on its work card for Approve / Edit / Send back and runs once approved (2026-12-06).
 */
export interface WalkWriting {
  unit_key: string;
  engine: 'api' | 'tab';
  state: 'writing' | 'failed' | 'review';
  error: string | null;
  /** The work session writing it, when the product writes walks in one (its card is where a review happens). */
  session_id?: string | null;
}

export interface WalkOutcome {
  status: WalkStepStatus;
  evidence?: Record<string, unknown>;
  error?: string;
}

/**
 * What the product gives the runtime. Every call is the product's own: its API client (so errors reach its own error
 * surface), its router, its impersonation.
 */
export type WalkNoteKind = 'confusing' | 'idea' | 'content' | 'bug';

/** What a tester noticed during a walk: text, an optional kind, the page they were on, a picture and any files. */
export interface WalkNote {
  text: string;
  kind: WalkNoteKind | null;
  page: string;
  picture: Blob | null;
  files: File[];
}

export interface WalkAdapter {
  live(): Promise<{ walk: Walk | null; writing: WalkWriting | null }>;
  record(walkId: string, idx: number, outcome: WalkOutcome): Promise<Walk>;
  stop(walkId: string): Promise<Walk>;
  /** A stamped SPECIMEN file for `upload` (test:passport ...), in the acting person's name. */
  specimen(walkId: string, document: string, types: string[] | null): Promise<File>;
  /** In-app navigation to a path. */
  navigate(path: string): void;
  /** The email of the person this tab is signed in as (or impersonating), or null. */
  whoAmI(): string | null;
  /** Become this test person (the product's impersonation, a full reload); the walk resumes after it. */
  actAs(email: string): Promise<void>;
  /** A line for the walk's title, e.g. the check's title; defaults to the unit key. */
  titleOf?(unitKey: string): string | undefined;
  /** Keep a picture of the tab after a step (optional: without it the walk runs with no screenshots). */
  screenshot?(walkId: string, idx: number, image: Blob): Promise<void>;
  /**
   * The walk is over (passed, failed, stopped, or ended by the server): end any impersonation so the tab is the
   * tester's again (owner 2026-12-01: runs clean up when done or failed). Called once per walk.
   */
  leave?(): Promise<void>;
  /**
   * A step that acts on the page could not find what it named: ask Porter to repair it IN PLACE from what the page
   * offers (owner 2026-12-01). Resolves true when the walk's steps were repaired (the runtime reads the walk again and
   * takes the new step at the same place), false when it could not be (the miss is then recorded as before).
   *
   * A missed `expect text|not text|toast|not console_errors` goes here too, to be JUDGED (owner 2026-12-02): the page may say the same in
   * other words or another section (the step comes back rewritten: true), or the words found belong to something else
   * (`{ pass }`: the step passes with that evidence, marked as judged by Porter).
   */
  repair?(walkId: string, idx: number, failed: { error?: string; evidence: Record<string, unknown>; page: string }): Promise<boolean | { pass: Record<string, unknown> }>;
  /**
   * The tester's own verdict on a guided run (a comment is required for failed and blocked; `ticked` are the indexes of
   * the expectations they saw). Resolves the ended walk and, for failed or blocked, the finding it filed.
   * `screenshot` is the picture the tester attached (a JPEG data URL), kept with the finding as its own copy.
   */
  finishGuided?(walkId: string, verdict: GuidedVerdict, comment: string, ticked: number[], screenshot?: string | null): Promise<{ walk: Walk; finding_id: string | null }>;
  /** A flow's story ended: the tester's verdict on each scene and the story (failed scenes file findings). */
  flowVerdict?(flowKey: string, walkId: string, body: FlowVerdictBody): Promise<{ finding_ids: string[] }>;
  /**
   * A guided run: the run now acts as this one of the walk's people (2026-12-07). The product ONLY tells its server: the
   * runtime's next look sees the new person and switches the tab itself (a reload). Switching here too runs two switches
   * at once. Without it the card shows the people but cannot switch.
   */
  guidedAs?(walkId: string, email: string): Promise<void>;
  /** A guided run: keep the tester's place on the card (items done, ticks, a pending jump). */
  guidedProgress?(walkId: string, progress: GuideProgress): Promise<void>;
  /** A guided run: the platform takes one `server` item for the tester, once, and says how each line went. */
  guidedServerItem?(walkId: string, item: number): Promise<GuideServerResult>;
  /** A guided run: the mail the run's people received, newest first. Opened with {@link demoEmail}. */
  guidedEmails?(walkId: string): Promise<DemoEmail[]>;
  /**
   * A flow walked by hand (Portify owner 2026-12-18): the tester's verdict on this scene, then the next scene is set up
   * (from its prelude when this one failed or was blocked). Resolves the walk, running the next scene's set-up.
   */
  guidedNextScene?(walkId: string, body: GuidedSceneBody): Promise<Walk>;
  /**
   * A flow walked by hand ends: the last scene's verdict and the story's (`abandon` stops it at any scene). Resolves the
   * ended walk and the findings its failed scenes filed.
   */
  finishGuidedFlow?(walkId: string, body: { story: 'passed' | 'failed' | 'abandon'; story_note?: string | null } & Partial<GuidedSceneBody>): Promise<{ walk: Walk; finding_ids: string[] }>;
  /**
   * A tester's note, added from the walk card at any moment, even mid-walk (testing meeting 2026-12-02). Not tied to a
   * check. Without it the card shows no "Add note".
   */
  addNote?(walkId: string, note: WalkNote): Promise<void>;
  /**
   * A demo step could not find what it named (the page changed): the product marks the demo to refresh. Optional;
   * the run still pauses and offers Skip or Stop without it.
   */
  demoMissing?(walkId: string, idx: number, lookedFor: string): Promise<void>;
  /** The mail a demo run's people received, newest first (the product's Test inbox). Without it there is no Emails panel. */
  demoEmails?(walkId: string): Promise<DemoEmail[]>;
  /** One of those emails as it was rendered. */
  demoEmail?(emailId: string): Promise<{ subject: string; to: string; html: string | null; text: string | null }>;
  /**
   * How captions are read aloud, when the product decides (a recording); without it the bar's "Read aloud" toggle
   * decides, in {@link demoVoice}. Read each time a caption shows.
   */
  demoNarration?(): import('./narrate').Narration | null;
  /**
   * Whether this run is being recorded as a video (owner 2026-12-21). True hides the demo card, so the video shows only
   * the product; the card still comes back on a step the demo could not take (Skip and Stop), and on Escape. Read on
   * every render. Without it, the card always shows.
   */
  demoRecording?(): boolean;
  /**
   * Whether the walk card starts HIDDEN when a walk is launched (Portify owner 2026-12-21: "making the walk card hidden
   * by default when walks are launched"): register, validation, flow and demo runs alike. A small pill (and Escape)
   * shows it. Never for a walk that waits on its tester: a hand-walked or "Walk it myself" walk, or one waiting for Next
   * (autoplay off). The card still comes back by itself on a missed step, a failure and the end. Without it, shown.
   */
  walkCardStartsHidden?(): boolean;
  /**
   * The voice "Read aloud" uses (2026-12-04): the product's studio voice when it has one; a `studio` clip that cannot be
   * made falls back to the browser voice by itself. Without it, the browser voice.
   */
  demoVoice?(walk: Walk): import('./narrate').Narration | null;
  /**
   * Whether a demo plays by itself (2026-12-04: it does by default). Each caption stays until its narration ends, or
   * for its reading time when nothing is heard; Pause holds it. Return false for a presenter who presses Next.
   */
  demoAutoplay?(): boolean;
  /**
   * The demo's narration readiness (owner 2026-12-19: "the two should be folded into a single screen"): with it, a demo
   * opens on ONE getting-ready screen while its people and data are set up AND its captions get their voice, and the
   * first caption waits until both are ready (or the viewer presses Start now). Called now, then every 2 s, until the
   * voice can keep up; the product queues the missing captions and keeps the play order for its read-ahead. Without
   * it, setup shows on the demo card and the narration is not waited for.
   */
  demoReadiness?(walk: Walk): Promise<import('../narration/NarrationReadiness').NarrationReadinessStatus | null>;
}

/** One email in a demo run's Emails panel. */
export interface DemoEmail {
  id: string;
  to: string;
  subject: string;
  at: string | null;
}

/** Whether the SERVER takes this step in a tab walk (mirrors ApiWalkEngine::onServer). */
export function onServer(step: WalkStep): boolean {
  return (
    step.engine === 'server' ||
    step.verb === 'as' ||
    // A demo's `show email` is found on the server; the runtime then shows the email it found (2026-12-04).
    step.verb === 'show' ||
    // A save of a VALUE. One read off the page (`save x = amount "Label"`: engine tab, no value) is the tab's; sent to
    // the server it had no value and failed the walk (Portify byo-frozen-figures, 2026-12-12).
    (step.verb === 'save' &&
      step.engine !== 'tab' &&
      'value' in (step.args ?? {}) &&
      !String(step.args.value ?? '').startsWith('path:'))
  );
}

/**
 * Every unescaped {name} in a value, from what the walk saved; then `\{` and `\}` become the literal braces a person
 * types (qa-kit Bwl::fill, the same rule; Portify 2026-12-05: "Police Clearance - \{country\}"). A dotted
 * `{name.path}` (qa-kit 0.35.0) is one field of a fetched record or list, saved flat under its whole key
 * (`applicants.0.id`), so it is filled by key like any other name.
 */
export function fill<T>(value: T, saved: Record<string, string>, exprs?: Record<string, unknown>): T {
  if (typeof value === 'string') {
    // Expressions first (qa-kit 0.47.0): a template inside one (`${name}`) must not be read as a plain {name} first.
    return compute(value, saved, exprs ?? {})
      .replace(/(?<!\\)\{([a-z][a-z0-9_]*(?:\.[a-z0-9_]+)*)\}/g, (m, n: string) => saved[n] ?? m)
      .replace(/\\([{}])/g, '$1') as T;
  }
  if (Array.isArray(value)) {
    return value.map((v) => fill(v, saved, exprs)) as T;
  }
  if (value && typeof value === 'object') {
    const own = (value as Record<string, unknown>).exprs;
    const programs = own && typeof own === 'object' ? (own as Record<string, unknown>) : exprs;
    // `exprs` (the compiled programs) and `expression` (what `expect value` works out itself) are never filled.
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, k === 'exprs' || k === 'expression' ? v : fill(v, saved, programs)]),
    ) as T;
  }
  return value;
}

/**
 * Works a walk's `{= expr }` out in the tab (qa-kit 0.47.0, BWL arithmetic). The server compiled each expression
 * (`args.exprs`, inner text => program); the HOST supplies the evaluator, because ai-ui carries no page language of its
 * own: Portify hands it `@shirahcan/pml`'s `evaluateExpression`, the same rules the server's pml-kit uses.
 */
export type WalkEvaluator = (
  program: unknown,
  saved: Record<string, string>,
) => { ok: true; text: string; truthy: boolean } | { ok: false; message: string };

let evaluator: WalkEvaluator | null = null;

/** The host registers its evaluator once, before any walk runs; `null` removes it. */
export function setWalkEvaluator(next: WalkEvaluator | null): void {
  evaluator = next;
}

/** A walk's expression could not be worked out here; the message is a plain sentence naming it. */
export class WalkExpressionError extends Error {}

/**
 * Every `{= expr }` in a value: `[whole, inner]`, braces balanced and quoted or backticked text skipped, an escaped
 * `\{=` left as text. The same scan as qa-kit's Bwl::expressions.
 */
export function walkExpressions(value: string): [string, string][] {
  const out: [string, string][] = [];
  for (let i = 0; i < value.length - 1; i++) {
    if (value[i] !== '{' || value[i + 1] !== '=' || (i > 0 && value[i - 1] === '\\')) continue;
    let depth = 1;
    let quote: string | null = null;
    let j = i + 2;
    for (; j < value.length; j++) {
      const c = value[j];
      if (quote !== null) {
        if (c === '\\') j++;
        else if (c === quote) quote = null;
      } else if (c === '"' || c === '`') quote = c;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) break;
    }
    if (depth !== 0) throw new WalkExpressionError('An expression "{=" is not closed with "}".');
    out.push([value.slice(i, j + 1), value.slice(i + 2, j).trim()]);
    i = j;
  }
  return out;
}

/** Work one expression out, or throw the plain sentence a step fails with. */
export function workOut(whole: string, inner: string, saved: Record<string, string>, exprs: Record<string, unknown>) {
  if (!evaluator) throw new WalkExpressionError(`This walk works ${whole} out, and this page has no way to do that.`);
  const program = exprs[inner];
  if (program === undefined) throw new WalkExpressionError(`${whole} reached the page without its worked-out form: reload the walk.`);
  const r = evaluator(program, saved);
  if (!r.ok) throw new WalkExpressionError(`${whole} could not be worked out: ${r.message}`);
  return r;
}

function compute(value: string, saved: Record<string, string>, exprs: Record<string, unknown>): string {
  if (!value.includes('{=')) return value;
  let out = value;
  for (const [whole, inner] of walkExpressions(value)) {
    out = out.split(whole).join(workOut(whole, inner, saved, exprs).text);
  }
  return out;
}
