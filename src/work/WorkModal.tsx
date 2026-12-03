/**
 * The work card's modal (owner 2026-12-03): the full log ("See all that has happened") and anything too big for the
 * compact card (the map, the drafts). Viewport-bounded for short screens: a flex column capped at 90vh whose body
 * scrolls (`flex-1 min-h-0`), header and footer pinned. Escape or the backdrop closes it.
 */
import * as React from 'react';
import { createPortal } from 'react-dom';

export function WorkModal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }): React.JSX.Element | null {
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div data-porter-chrome="" className="fixed inset-0 z-[2147483001] flex items-center justify-center bg-slate-900/30 p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={title} className="flex max-h-[90vh] w-[min(640px,100%)] flex-col overflow-hidden rounded-2xl border border-white bg-white/95 text-sm text-slate-700 shadow-2xl backdrop-blur-xl">
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-900/5 px-5 py-3">
          <p className="font-semibold text-slate-900">{title}</p>
          <button type="button" onClick={onClose} aria-label="Close" className="whitespace-nowrap rounded-full px-2 py-1 text-slate-500 outline-none hover:bg-slate-900/5 focus-visible:ring-2 focus-visible:ring-[#4361EE]">✕</button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        <footer className="flex shrink-0 justify-end border-t border-slate-900/5 px-5 py-3">
          <button type="button" onClick={onClose} className="whitespace-nowrap rounded-full bg-slate-900/5 px-3 py-1.5 text-xs font-medium text-slate-700 outline-none hover:bg-slate-900/10 focus-visible:ring-2 focus-visible:ring-[#4361EE]">Close</button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
