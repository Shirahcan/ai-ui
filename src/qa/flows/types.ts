/**
 * Flows for testers (Portify plan flow-tester-passes-2026-12-09, 05b): the shapes the host's flows API returns. A flow
 * is one continuous story a tester plays or walks; it opens once every check it proves has passed and its author has run
 * it green at every screen size.
 */

export type FlowSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export const FLOW_SIZES: FlowSize[] = ['xs', 'sm', 'md', 'lg', 'xl'];

export const FLOW_SIZE_LABEL: Record<FlowSize, string> = { xs: 'Phone', sm: 'Large phone', md: 'Tablet', lg: 'Laptop', xl: 'Wide screen' };

export interface FlowState {
  open: boolean;
  paused: boolean;
  passed: number;
  total: number;
  waiting: { unit_key: string; title: string }[];
  /** The author's latest run at each size. */
  sizes: Partial<Record<FlowSize, 'passed' | 'failed' | 'missing'>>;
}

export interface FlowSummary {
  key: string;
  title: string;
  /** mini (a few minutes, one thing) or journey (several minis end to end). */
  kind: 'mini' | 'journey' | string;
  audience: string;
  persona?: string | null;
  story?: string | null;
  minutes?: number | null;
  state: FlowState;
  /** The tester takes this flow's audience (an author sees every flow as theirs). */
  for_me: boolean;
  claim: { mine: boolean; expires_at?: string | null } | null;
  /** The register suite the flow sits in (1.149.0): the board groups by it as the register does. Absent: by audience. */
  suite?: { key: string; title: string } | null;
}

export interface FlowSceneCheck {
  unit_key: string;
  title: string;
  passed: boolean;
}

export interface FlowScene {
  id: string;
  title: string;
  see: string[];
  ux: string[];
  checks: FlowSceneCheck[];
}

export interface FlowRunRow {
  id: string;
  viewport: FlowSize;
  kind: 'author' | 'tester';
  status: 'passed' | 'failed' | 'running';
  scenes: { id: string; status: string; step?: string; error?: string; tester?: string; note?: string | null }[] | null;
  verdict_note?: string | null;
  mine: boolean;
  /** Its runner gave their verdict (on the walk card or the flow's page). */
  judged?: boolean;
  at?: string | null;
}

export interface FlowDetail extends FlowSummary {
  scenes: FlowScene[];
  runs: FlowRunRow[];
}

/** Who is asking: a tester runs open flows only; an author runs any flow, which is how it gets its sizes. */
export type FlowRunnerKind = 'author' | 'tester';

/** play: Porter drives and the tester watches; walk: the tester does each step by hand. */
export type FlowMode = 'play' | 'walk';

/** The host's side: every call the board and panel make. */
export interface FlowsAdapter {
  claim(key: string): Promise<void>;
  start(key: string, mode: FlowMode, scene?: string): Promise<void>;
  copy(text: string): Promise<void>;
  /** The runner's verdict on one of their runs; resolves to the number of findings it filed. */
  verdict(key: string, runId: string, body: import('../walk/types').FlowVerdictBody): Promise<number>;
}

export function flowStateLabel(state: FlowState): { label: string; tone: 'open' | 'waiting' | 'paused' | 'sizes' } {
  if (state.paused) return { label: 'Paused', tone: 'paused' };
  if (state.open) return { label: 'Open', tone: 'open' };
  if (state.total > 0 && state.passed === state.total) return { label: 'Waiting for screen sizes', tone: 'sizes' };

  return { label: `${state.passed} of ${state.total} checks passed`, tone: 'waiting' };
}
