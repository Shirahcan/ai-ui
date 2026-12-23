import React, { useEffect, useState } from 'react';
import type { DemoEmail, WalkAdapter } from './types';

export interface DemoEmailsProps {
  adapter: WalkAdapter;
  walkId: string;
  /** Ask again this often while the panel is open. */
  pollMs?: number;
  /** Open this email at once: the one a demo's `show email` step found (2026-12-04). */
  openId?: string | null;
  /**
   * Where the list comes from, when not the demo's (2026-12-07: a guided run's card shows its own run's mail with the
   * same panel). Defaults to `adapter.demoEmails`.
   */
  source?: (walkId: string) => Promise<DemoEmail[]>;
  /** The panel's name, e.g. "Emails in this test". Defaults to "Emails in this demo". */
  label?: string;
  onClose(): void;
}

/**
 * The mail a demo run's people received (plan porter-walkthrough-demos 06b), newest first; one opens in a sandboxed
 * frame (no scripts). Walk chrome: left out of a recording. Bounded to the viewport, its list scrolls.
 */
export function DemoEmails({ adapter, walkId, pollMs = 4000, openId = null, source, label = 'Emails in this demo', onClose }: DemoEmailsProps) {
  const [emails, setEmails] = useState<DemoEmail[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<{ subject: string; to: string; html: string | null; text: string | null } | null>(null);
  // Why the demo's own email could not be opened: said above the list, which hides an ordinary error once it has rows.
  const [unopened, setUnopened] = useState<string | null>(null);
  useEffect(() => {
    const list = source ?? (adapter.demoEmails ? adapter.demoEmails.bind(adapter) : null);
    if (!list) return undefined;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const got = await list(walkId);
        if (alive) {
          setEmails(got);
          setError(null);
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      }
      if (alive) timer = setTimeout(load, pollMs);
    };
    void load();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [adapter, walkId, pollMs, source]);

  const show = async (id: string) => {
    if (!adapter.demoEmail) return;
    try {
      setOpen(await adapter.demoEmail(id));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  // A `show email` step: fetch that email and open it (an outside read, so it belongs in an effect).
  useEffect(() => {
    if (!openId || !adapter.demoEmail) return undefined;
    const read = adapter.demoEmail.bind(adapter);
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const got = await read(openId);
        if (!alive) return;
        setOpen(got);
        setUnopened(null);
      } catch (e) {
        if (!alive) return;
        setUnopened(e instanceof Error ? e.message : String(e));
        timer = setTimeout(load, pollMs);
      }
    };
    void load();
    return () => {
      alive = false;
      clearTimeout(timer);
      setUnopened(null);
    };
  }, [adapter, openId, pollMs]);

  return (
    <aside
      data-porter-chrome=""
      aria-label={label}
      className="fixed right-4 top-4 z-[2147483000] flex max-h-[calc(100dvh-2rem)] w-[min(462px,calc(100vw-2rem))] flex-col rounded-[1.5rem] border border-white bg-white/90 text-sm text-slate-700 shadow-2xl backdrop-blur-xl"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-2 pt-4">
        <p className="font-semibold text-slate-900">{open ? open.subject : label}</p>
        <button type="button" onClick={open ? () => setOpen(null) : onClose} className="whitespace-nowrap rounded-full bg-slate-900/5 px-3 py-1 text-xs font-medium text-slate-700 outline-none hover:bg-slate-900/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]">
          {open ? 'Back' : 'Close'}
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {unopened && !open ? <p role="alert" className="mb-2 text-xs text-red-700">This email could not be opened: {unopened}</p> : null}
        {open ? (
          <>
            <p className="text-xs text-slate-500">To {open.to}</p>
            {open.html ? (
              // A phone's width (2026-12-04): the panel is 462px so the email itself renders at 430px, the way a large phone
              // shows it, rather than squeezed below any real screen.
              <iframe title={open.subject} sandbox="" srcDoc={open.html} className="mt-2 h-[70vh] w-full rounded-xl border border-slate-200 bg-white" />
            ) : (
              <pre className="mt-2 whitespace-pre-wrap text-xs text-slate-700">{open.text ?? ''}</pre>
            )}
          </>
        ) : emails.length === 0 ? (
          <p className="text-xs text-slate-500">{error ?? `No email yet. Mail the ${source ? 'test' : 'demo'} causes shows here as it arrives.`}</p>
        ) : (
          <ul className="space-y-1.5">
            {emails.map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => void show(e.id)} className="w-full rounded-xl bg-white/70 px-3 py-2 text-left outline-none hover:bg-white focus-visible:ring-2 focus-visible:ring-[#4361EE]">
                  <span className="block font-medium text-slate-900">{e.subject}</span>
                  <span className="block text-xs text-slate-500">
                    {e.to}
                    {e.at ? `, ${new Date(e.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </aside>
  );
}
