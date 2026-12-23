/**
 * The test register's read shapes (a product's register API; Portify: RegisterReader behind
 * /api/v1/admin/qa/register). Areas (suites) > features > parts (units) > checks (atomic units); a check is one thing
 * that is shown to work or not (a field rule, a refusal, a role, a page state, an email variable, a gate state).
 *
 * Two testing phases: DEVELOPER testing covers every check; UI/UX testing (non-technical testers) then covers only the
 * checks a person sees (pages, journey steps, emails), and only once the developers passed them. `ux` carries the
 * UI/UX numbers; it is 0 of 0 for something technical.
 *
 * Since 1.77.0 the tree is a PRODUCT MAP: areas hold features, features hold sub-features and units, and every node
 * may carry a `description` (what it is and what passing means) and `audiences` (who it is for). A child's `level`
 * says whether it opens further (a feature) or is a part with checks (a unit).
 */
export type RegisterLevel = 'suite' | 'feature' | 'unit' | 'atomic';

/** Developers first, then the non-technical testers (UI/UX), then the overseer (1.85.0, testing meeting 2026-12-02). */
export type RegisterPhase = 'dev' | 'ux' | 'overseer';

/** UI/UX and the overseer are PEOPLE looking at the product: both cover only the checks a person sees. */
export function isPersonPhase(phase: RegisterPhase): boolean {
  return phase === 'ux' || phase === 'overseer';
}

/** The phase that must pass first: UI/UX after the developers, the overseer after UI/UX. */
export function previousPhase(phase: RegisterPhase): RegisterPhase | null {
  return phase === 'overseer' ? 'ux' : phase === 'ux' ? 'dev' : null;
}

export interface RegisterCount {
  atomics: number;
  tested: number;
  percent: number;
}

export interface RegisterShare extends RegisterCount {
  /** UI/UX testing: only the checks a person sees. Absent from an older API. */
  ux?: RegisterCount;
  /** The overseer's review: the same checks a person sees. Absent from an older API. */
  overseer?: RegisterCount;
}

/** How ready a node is to be tested (1.102.0, qa-kit 0.22): only `curated` work can be claimed. */
export type Curation = 'curated' | 'draft' | 'paused';

/** What a node is and who it is for (1.77.0; absent from an older API). */
export interface RegisterWords {
  description?: string | null;
  audiences?: string[];
  /** 1.102.0: absent from an older API, which reads as curated. */
  curation?: Curation;
  curation_note?: string | null;
  /** 1.102.0: something at or under this feature is curated (a draft parent can hold curated sub-features). */
  curated_below?: boolean;
  /**
   * 1.129.6: why this cannot be claimed or run whole (an area, or a feature holding sub-features: only a leaf is
   * claimed), in the product's words; null or absent when it can be.
   */
  claim_refusal?: string | null;
}

export interface RegisterSuite extends RegisterShare, RegisterWords {
  key: string;
  title: string;
}

export interface RegisterChild extends Partial<Omit<RegisterShare, 'tested'>>, RegisterWords {
  key: string;
  title: string;
  excluded: string | null;
  level?: RegisterLevel;
  /** `generated`: Porter wrote it (work sessions); its review state is then `draft`, `approved`, `sent_back` or `retired`. */
  source?: string | null;
  review_state?: 'draft' | 'approved' | 'sent_back' | 'retired' | null;
}

/** What one expectation of a behaviour check is about; a runner knows how to check each. */
export type ExpectKind = 'http' | 'record' | 'notification' | 'email' | 'banner' | 'visible' | 'toast' | 'console';

export const EXPECT_LABEL: Record<string, string> = {
  http: 'The request',
  record: 'The records',
  notification: 'Who is told',
  email: 'Email',
  banner: 'Dashboards',
  visible: 'On screen',
  toast: 'Message',
  console: 'Page errors',
};

/** A behaviour check: where it starts, where it happens, what is done and what to expect (qa-kit v0.8.0). */
export interface BehaviourSpec {
  start: string[];
  where: string[];
  do: string[];
  expect: Array<{ kind: ExpectKind | string; text: string }>;
  variant?: string;
  /** Why no walk is written for this check, on purpose (1.187.0): told to the tester in place of a run. */
  walk_held?: string;
}

/** behaviour: what it must do; access: who may reach it (roles, 403/404/422); check: anything else the code says. */
export type CheckGroup = 'behaviour' | 'access' | 'check';

export interface RegisterCheckFields {
  kind?: string;
  group?: CheckGroup;
  spec?: BehaviourSpec;
  /** The checks it builds on, by name (keys only for developers). */
  builds_on?: Array<{ key: string | null; title: string }>;
}

export interface RegisterHolder {
  unit_key: string;
  tester: string;
  phase?: RegisterPhase;
  expires_at: string;
  /** Developer claims: who fixes what it finds (qa-kit 0.14; the claimer when none was named). Absent from an older API. */
  fixer?: string;
  /** 1.130.1: what the claim holds, by its title; the panel shows it instead of the key. Absent from an older API. */
  unit_title?: string | null;
}

export interface RegisterScenarioRow {
  key: string;
  title: string;
  status: 'draft' | 'approved' | 'retired' | string;
  priority: string | null;
  version: number | null;
  drafting: boolean;
  drafting_error: string | null;
}

export interface RegisterRunRow {
  scenario: string | null;
  tester: string;
  phase?: RegisterPhase;
  verdict: 'passed' | 'failed' | 'abandoned' | 'open' | string;
  started_at: string | null;
  finding_id: string | null;
  commit: string | null;
}

export interface RegisterNode {
  /** `visible`: something in it is seen by a person, so it has a UI/UX phase. */
  unit: RegisterWords & {
    key: string;
    title: string;
    level: RegisterLevel;
    kind: string;
    excluded: string | null;
    visible?: boolean;
    /** The areas and features above it, area first. */
    path?: Array<{ key: string; title: string }>;
  };
  coverage: RegisterShare;
  /** A check carries `tested` (developers) and `ux_tested` (UI/UX; null when nobody sees it) as booleans. */
  /** `walk_proven`: a behaviour check's walk is known to work (authored from the code, or passed); testers only ever run those. */
  children: Array<RegisterChild & RegisterCheckFields & { tested?: boolean | number; ux_tested?: boolean | null; overseer_tested?: boolean | null; runnable?: boolean; walk_proven?: boolean; last_walk?: LastWalk | null }>;
  /** For a code part: the behaviour checks that exercise it (what the feature must do through it). */
  /** Optional walk state (2026-12-14): an older backend omits it, and the row then reads as before. */
  exercised_by?: Array<{ key: string | null; title: string; tested: boolean; walk_proven?: boolean; last_walk?: LastWalk | null }>;
  /** Checks under this whose kind Porter cannot run yet (named, never counted silently as work nobody can do). */
  cannot_run?: number;
  children_shown: string;
  /**
   * 1.133.0 paging (owner 2026-12-07: a group read "40 of 45" with no way to see the rest). `children` is one page from
   * `children_offset`; `children_more` says another follows at `children_offset + children_page`. Optional: an older
   * product serves none of them, and then the list is as before.
   */
  children_offset?: number;
  children_total?: number;
  children_page?: number;
  children_more?: boolean;
  holders: RegisterHolder[];
  /** Legacy (owner 2026-12-01: no longer shown); still served for older readers. */
  scenarios?: RegisterScenarioRow[];
  /** Legacy (owner 2026-12-01: no longer shown). */
  last_runs?: RegisterRunRow[];
}

/** A check (atomic child) carries `tested` as a boolean; any other child carries counts. */
export function isAtomicChild(c: RegisterNode['children'][number]): boolean {
  return typeof c.tested === 'boolean';
}

/** The numbers for one phase. An older API without `ux` reads as nothing to try. */
export function shareFor(s: RegisterShare | (RegisterChild & { tested?: boolean | number }), phase: RegisterPhase): { atomics: number; tested: number } {
  if (phase === 'ux' || phase === 'overseer') {
    const c = phase === 'ux' ? s.ux : s.overseer;

    return { atomics: c?.atomics ?? 0, tested: c?.tested ?? 0 };
  }

  return { atomics: s.atomics ?? 0, tested: typeof s.tested === 'number' ? s.tested : 0 };
}

export const PHASE_LABEL: Record<RegisterPhase, string> = { dev: 'Developer testing', ux: 'UI/UX testing', overseer: 'Overseer review' };

/** What a part is, in plain words (a register `kind`). */
export const KIND_LABEL: Record<string, string> = {
  suite: 'Area',
  feature: 'Feature',
  page: 'Page',
  journey_step: 'Journey step',
  step: 'Journey step',
  email: 'Email',
  route: 'Action behind the screens',
  gate: 'On/off switch',
  schedule: 'Scheduled job',
  status: 'Case status',
  operation: 'Porter action',
  porter_tool: 'Porter ability',
  knowledge: 'Porter knowledge',
  journey: 'Journey',
  template: 'System template',
  journey_step_check: 'Step',
  template_operation: 'Operation',
  template_content: 'Content check',
};

/** Who a node is for, in plain words (a register `audience`). */
export const AUDIENCE_LABEL: Record<string, string> = {
  client: 'Clients',
  consultant: 'Consultants',
  employer: 'Employers',
  admin: 'Admins',
  partner: 'Partners',
  co_counsel: 'Co-counsel',
  sponsor: 'Sponsors',
  guest: 'Visitors',
};

/** Whether a tree row opens further (an area or a feature) rather than being a part with checks. */
export function opensFurther(level: RegisterLevel | undefined, depth: number): boolean {
  return level ? level === 'suite' || level === 'feature' : depth < 2;
}

/** How a behaviour check's last walk ENDED (owner 2026-12-03). */
export interface LastWalk {
  status: 'passed' | 'partial' | 'failed' | 'blocked' | 'stopped' | string;
  /** The step it ended on (1-based) and how many the walk has. */
  step: number;
  steps: number;
  at: string | null;
  why: string | null;
  /**
   * For a pass that is not counted (1.156.2): true when the check changed after it passed (its pass went stale), false
   * when the pass was never recorded. Optional: an older product omits it, and the row then says "not counted".
   */
  stale_pass?: boolean;
}

/**
 * A check's state for the viewer's phase (1.85.0): whether it is done in THEIR phase, and the word for it. A person's
 * phase opens only once the phase before it passed (UI/UX after the developers, the overseer after UI/UX). `ux` and
 * `overseer` are null when nobody sees the check.
 */
export function checkState(phase: RegisterPhase, dev: boolean, ux: boolean | null, overseer: boolean | null): { mine: boolean; word: string } {
  if (phase === 'overseer') {
    return { mine: overseer === true, word: overseer ? 'Reviewed' : ux ? 'Ready to review' : dev ? 'Waiting for UI/UX testing' : 'Waiting for the developers' };
  }
  if (phase === 'ux') {
    return { mine: ux === true, word: ux ? 'Tried' : dev ? 'Ready to try' : 'Waiting for the developers' };
  }
  if (!dev) {
    return { mine: false, word: 'Not tested yet' };
  }

  return { mine: true, word: ux === null ? 'Passed' : overseer ? 'Passed, reviewed by the overseer' : ux ? 'Passed, tried by UI/UX' : 'Passed, UI/UX next' };
}
