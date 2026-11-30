import React from 'react';

/**
 * Coverage drawn as its checks, one mark each: passed in the accent, not yet in slate. A tester sees WHICH share is
 * left at a glance, not only a percentage. Past `max` marks it groups checks per mark (a mark is filled when every
 * check in it passed), and says so in its label.
 */
export function AtomicStrip({ atomics, tested, max = 40, wrap = true, className = '' }: { atomics: number; tested: number; max?: number; /** False keeps it on one line, for a row whose label needs the width. */ wrap?: boolean; className?: string }): React.JSX.Element {
  if (atomics <= 0) {
    return <span className={`text-xs text-slate-400 ${className}`}>Nothing to test</span>;
  }
  const cells = Math.min(atomics, max);
  const per = atomics / cells;
  const full = Math.floor(tested / per);
  const label = `${tested} of ${atomics} check${atomics === 1 ? '' : 's'} passed${per > 1 ? `, about ${Math.round(per)} per mark` : ''}`;

  return (
    <span role="img" aria-label={label} title={label} className={`inline-flex ${wrap ? 'flex-wrap' : 'flex-nowrap'} items-center gap-[2px] ${className}`}>
      {Array.from({ length: cells }, (_, i) => (
        <span key={i} className={`h-3 w-1.5 rounded-full ${i < full ? 'bg-[#4361EE]' : 'bg-slate-200'}`} />
      ))}
    </span>
  );
}
