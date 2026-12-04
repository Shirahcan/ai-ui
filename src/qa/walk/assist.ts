/**
 * Porter Assist, "do it for you" (Portify plan porter-assist-2026-12-04 05a): a saved task Porter performs in the
 * signed-in person's OWN tab, on their real data. Unlike a demo it acts as nobody else, makes no test data and is
 * never repaired while running. The server holds the run, the yes for every write, and the never-list.
 */
import type { WalkStep } from './types';

/** One step of an assist run, as the product's server hands it out (inputs already filled in). */
export interface AssistStep extends WalkStep {
  idx: number;
  /** The step may change something: it waits for the person's yes (a click, never a key). */
  write: boolean;
  /** Set when the step is one the person presses themselves (a payment, a signature...): the run ends there. */
  never: string | null;
  /** The bar's line for this step: "I am about to press **Save**." */
  says: string | null;
  /** The server already holds the yes for this step. */
  yes: boolean;
  outcome: string | null;
}

export type AssistRunStatus = 'running' | 'waiting_for_yes' | 'paused' | 'done' | 'stopped' | 'failed';

export interface AssistRun {
  id: string;
  title: string | null;
  status: AssistRunStatus;
  cursor: number;
  steps: AssistStep[];
  /** A paused run whose typed values expired: the person asks Porter to start it again. */
  inputs_needed: string[];
}

/** What a run did, in the assistant's own words. */
export interface AssistSummary {
  did: string[];
  not_done: string[];
  where: string | null;
  text: string;
}

export type AssistOutcome = 'done' | 'failed' | 'missing' | 'stopped_for_user' | 'waiting_for_yes';

export interface AssistAdapter {
  /** The person's open run, or null. */
  live(): Promise<AssistRun | null>;
  /** The person said yes to this step (the server records it before the step acts). */
  yes(runId: string, idx: number): Promise<AssistRun>;
  record(runId: string, idx: number, outcome: AssistOutcome, detail?: string | null): Promise<{ run: AssistRun; summary: AssistSummary | null }>;
  stop(runId: string): Promise<{ run: AssistRun; summary: AssistSummary | null }>;
  /** In-app navigation to a path. */
  navigate(path: string): void;
  /**
   * Mark the requests the page sends while this step acts (the product's API client adds the mark; its server refuses
   * a marked write without the yes, and anything on the never-list). Called with nulls to stop marking.
   */
  marking(runId: string | null, idx: number | null): void;
}

export const ASSIST_OPEN: AssistRunStatus[] = ['running', 'waiting_for_yes', 'paused'];

/** Steps the assist presses or fills (the rest read or move between pages). */
export const ASSIST_ACTS = ['click', 'type', 'choose', 'check', 'uncheck', 'upload', 'drag'];
