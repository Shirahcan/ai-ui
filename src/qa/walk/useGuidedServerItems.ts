import { useCallback, useEffect, useRef, useState } from 'react';
import { nextItem } from './guided';
import type { GuideItem, GuideServerResult, WalkAdapter } from './types';
import { WALK_NUDGE_EVENT } from './WalkRuntime';

/**
 * A guided run's `server` items (Portify owner 2026-12-10: "when a checklist is marked as done, all subsequent steps that
 * can't be reasonably done by the tester is executed (with proper feedback to the tester)"). When the next item is the
 * server's, it runs by itself; the tester can also press "Run it". A server item runs once; a passed one is ticked
 * done for the tester, a failed one stays open with the server's words, and the verdict cannot be Passed.
 *
 * Also asks the runtime to read the walk again every few seconds while Porter is still preparing the checklist's
 * words, so they appear without a reload (the product's live signal usually does it first).
 */
export function useGuidedServerItems({ walkId, adapter, items, done, prepared, onDone, onNote }: {
  walkId: string;
  adapter: WalkAdapter;
  items: GuideItem[];
  done: number[];
  prepared: string | undefined;
  onDone(index: number): void;
  onNote(text: string | null): void;
}) {
  const [results, setResults] = useState<Record<number, GuideServerResult>>(() => {
    const out: Record<number, GuideServerResult> = {};
    items.forEach((it, i) => {
      if (it.kind === 'server' && it.server) out[i] = it.server;
    });
    return out;
  });
  const [running, setRunning] = useState<number | null>(null);
  const started = useRef<Set<number>>(new Set());

  const run = useCallback(async (i: number) => {
    if (!adapter.guidedServerItem || started.current.has(i)) return;
    started.current.add(i);
    setRunning(i);
    onNote(null);
    try {
      const result = await adapter.guidedServerItem(walkId, i);
      setResults((r) => ({ ...r, [i]: result }));
      if (result.state === 'passed') onDone(i);
      else onNote('A step the platform took for you did not pass. Read it in the checklist, then choose Failed.');
    } catch (e) {
      // Refused (an earlier server item first) or a server error: the tester may press Run it again.
      started.current.delete(i);
      onNote(e instanceof Error ? e.message : String(e));
    } finally {
      setRunning(null);
    }
  }, [adapter, walkId, onDone, onNote]);

  // The next item is the server's and has not run: take it now.
  const next = nextItem(items, done);
  const nextIsServer = next !== null && items[next]?.kind === 'server' && !results[next];
  useEffect(() => {
    if (nextIsServer && next !== null && running === null) void run(next);
  }, [nextIsServer, next, running, run]);

  // Porter is still preparing the words: ask the runtime to look again until it is done.
  useEffect(() => {
    if (prepared !== 'pending') return;
    const t = window.setInterval(() => window.dispatchEvent(new Event(WALK_NUDGE_EVENT)), 4000);
    return () => window.clearInterval(t);
  }, [prepared]);

  return { results, running, run };
}
