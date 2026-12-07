import React, { useCallback, useState } from 'react';
import { DemoEmails } from './DemoEmails';
import { copyText } from './guided';
import type { GuideRecord, WalkAdapter } from './types';

/**
 * The guided card's extras (owner 2026-12-07): the records the run made (its test case, by title and reference, to
 * copy), and the mail the run's people received, opened in the same Emails panel a demo uses.
 */
export function GuidedExtras({ walkId, adapter, records, onNote }: {
  walkId: string;
  adapter: WalkAdapter;
  records: GuideRecord[];
  onNote(text: string | null): void;
}) {
  const [mail, setMail] = useState(false);
  const source = useCallback((id: string) => adapter.guidedEmails!(id), [adapter]);

  const copy = async (text: string) => {
    onNote(null);
    try {
      await copyText(text);
    } catch (e) {
      onNote(e instanceof Error ? e.message : String(e));
    }
  };

  if (records.length === 0 && !adapter.guidedEmails) return null;

  return (
    <section aria-label="Test records and emails" className="space-y-2">
      {records.length > 0 ? (
        <div>
          <p className="text-xs font-semibold text-slate-800">What the setup made</p>
          <ul className="mt-1 space-y-1">
            {records.map((r) => (
              <li key={r.name} className="flex items-center justify-between gap-2 text-xs text-slate-700">
                <span className="min-w-0 truncate">
                  {r.title} <span className="text-slate-400">({r.reference})</span>
                </span>
                <button
                  type="button"
                  onClick={() => void copy(r.reference)}
                  className="whitespace-nowrap rounded-full bg-slate-900/5 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 outline-none hover:bg-slate-900/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]"
                >
                  Copy reference
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {adapter.guidedEmails ? (
        <button
          type="button"
          onClick={() => setMail(true)}
          className="whitespace-nowrap rounded-full bg-slate-900/5 px-3 py-1 text-xs font-medium text-slate-700 outline-none hover:bg-slate-900/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]"
        >
          Emails in this test
        </button>
      ) : null}
      {mail ? <DemoEmails adapter={adapter} walkId={walkId} source={source} label="Emails in this test" onClose={() => setMail(false)} /> : null}
    </section>
  );
}
