/**
 * The test register's read shapes (a product's register API; Portify: RegisterReader behind
 * /api/v1/admin/qa/register). Suites > features > units > atomic units; an atomic unit is one thing that is
 * shown to work or not (a field rule, a refusal, a role, a page state, an email variable, a gate state).
 */
export type RegisterLevel = 'suite' | 'feature' | 'unit' | 'atomic';

export interface RegisterShare {
  atomics: number;
  tested: number;
  percent: number;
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
  verdict: 'passed' | 'failed' | 'abandoned' | 'open' | string;
  started_at: string | null;
  finding_id: string | null;
  commit: string | null;
}

export interface RegisterNode {
  unit: { key: string; title: string; level: RegisterLevel; kind: string; excluded: string | null };
  coverage: RegisterShare;
  children: Array<RegisterChild & { tested?: boolean | number }>;
  children_shown: string;
  holders: RegisterHolder[];
  scenarios: RegisterScenarioRow[];
  last_runs: RegisterRunRow[];
}

/** An atomic child carries `tested` as a boolean; any other child carries counts. */
export function isAtomicChild(c: RegisterNode['children'][number]): boolean {
  return typeof c.tested === 'boolean';
}
