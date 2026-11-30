/**
 * The test register's read shapes (a product's register API; Portify: RegisterReader behind
 * /api/v1/admin/qa/register). Areas (suites) > features > parts (units) > checks (atomic units); a check is one thing
 * that is shown to work or not (a field rule, a refusal, a role, a page state, an email variable, a gate state).
 *
 * Two testing phases: DEVELOPER testing covers every check; UI/UX testing (non-technical testers) then covers only the
 * checks a person sees (pages, journey steps, emails), and only once the developers passed them. `ux` carries the
 * UI/UX numbers; it is 0 of 0 for something technical.
 */
export type RegisterLevel = 'suite' | 'feature' | 'unit' | 'atomic';

export type RegisterPhase = 'dev' | 'ux';

export interface RegisterCount {
  atomics: number;
  tested: number;
  percent: number;
}

export interface RegisterShare extends RegisterCount {
  /** UI/UX testing: only the checks a person sees. Absent from an older API. */
  ux?: RegisterCount;
}

export interface RegisterSuite extends RegisterShare {
  key: string;
  title: string;
}

export interface RegisterChild extends Partial<Omit<RegisterShare, 'tested'>> {
  key: string;
  title: string;
  excluded: string | null;
}

export interface RegisterHolder {
  unit_key: string;
  tester: string;
  phase?: RegisterPhase;
  expires_at: string;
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
  unit: { key: string; title: string; level: RegisterLevel; kind: string; excluded: string | null; visible?: boolean };
  coverage: RegisterShare;
  /** A check carries `tested` (developers) and `ux_tested` (UI/UX; null when nobody sees it) as booleans. */
  children: Array<RegisterChild & { tested?: boolean | number; ux_tested?: boolean | null }>;
  children_shown: string;
  holders: RegisterHolder[];
  scenarios: RegisterScenarioRow[];
  last_runs: RegisterRunRow[];
}

/** A check (atomic child) carries `tested` as a boolean; any other child carries counts. */
export function isAtomicChild(c: RegisterNode['children'][number]): boolean {
  return typeof c.tested === 'boolean';
}

/** The numbers for one phase. An older API without `ux` reads as nothing to try. */
export function shareFor(s: RegisterShare | (RegisterChild & { tested?: boolean | number }), phase: RegisterPhase): { atomics: number; tested: number } {
  if (phase === 'ux') {
    return { atomics: s.ux?.atomics ?? 0, tested: s.ux?.tested ?? 0 };
  }

  return { atomics: s.atomics ?? 0, tested: typeof s.tested === 'number' ? s.tested : 0 };
}

export const PHASE_LABEL: Record<RegisterPhase, string> = { dev: 'Developer testing', ux: 'UI/UX testing' };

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
};
