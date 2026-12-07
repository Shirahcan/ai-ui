'use client';

import * as React from 'react';

/**
 * "Support made you a page to fix what you were stuck on" (Portify disposable helpers 06a, shared 2026-12-07): the
 * person's open helpers on their dashboard, so they reach one by ordinary navigation whatever happened to the email.
 * The product loads them and gives each its link; renders nothing when there are none.
 */
export interface MyHelpersCardProps {
  helpers: { title: string; href: string }[];
  /** The product's link element (e.g. Next's Link), so navigation stays client-side; a plain anchor otherwise. */
  renderLink?: (props: { href: string; className: string; children: React.ReactNode }) => React.ReactNode;
}

export function MyHelpersCard({ helpers, renderLink }: MyHelpersCardProps): React.JSX.Element | null {
  if (helpers.length === 0) {
    return null;
  }
  const linkClass = 'whitespace-nowrap rounded-full bg-[#4361EE] px-4 py-1.5 text-xs font-medium text-white outline-none hover:bg-[#3651d4] focus-visible:ring-2 focus-visible:ring-[#4361EE] focus-visible:ring-offset-2';

  return (
    <section className="rounded-[2rem] border border-white bg-white/70 p-5 backdrop-blur-xl" aria-label="Pages support made for you">
      <div className="space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Support made you {helpers.length === 1 ? 'a page' : 'pages'} to fix what you were stuck on</h2>
          <p className="text-xs text-slate-500">Each works once.</p>
        </div>
        <ul className="space-y-2">
          {helpers.map((h) => (
            <li key={h.href} className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm text-slate-700">{h.title}</span>
              {renderLink
                ? renderLink({ href: h.href, className: linkClass, children: 'Open it' })
                : <a href={h.href} className={linkClass}>Open it</a>}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
