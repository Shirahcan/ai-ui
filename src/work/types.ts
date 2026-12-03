/** A Porter work session as the product's endpoints return it (Portify: /api/v1/admin/qa/work-sessions). */
export type WorkStatus = 'running' | 'waiting_for_you' | 'waiting_for_tab' | 'done' | 'failed' | 'stopped';

export type WorkStepType = 'need' | 'result' | 'refused' | 'say' | 'question' | 'answer' | 'proposal' | 'decision' | 'error';

export interface WorkStep {
  seq: number;
  type: WorkStepType;
  tool: string | null;
  summary: string;
  data: Record<string, unknown> | null;
  at?: string | null;
}

export interface WorkSession {
  id: string;
  kind: string;
  goal: string;
  status: WorkStatus;
  /** What the session waits on: a question, a proposal, the budget, or a browse script for the tab. */
  waiting: Record<string, unknown> | null;
  open: boolean;
  /** Paused from the card: Porter finished the step it was on and takes no more until resumed. */
  paused?: boolean;
  spent?: { calls: number; tokens: number };
  last_seq?: number;
}

export const KIND_LABEL: Record<string, string> = {
  generate_tests: 'Generating tests',
};

export const STATUS_LABEL: Record<WorkStatus, string> = {
  running: 'Working',
  waiting_for_you: 'Waiting for you',
  waiting_for_tab: 'Reading a page in this tab',
  done: 'Done',
  failed: 'Stopped by a problem',
  stopped: 'Stopped',
};
