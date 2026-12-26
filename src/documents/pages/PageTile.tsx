import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { aiVar } from '../../theme';
import { Spinner } from '../parts';
import type { PageItem } from './arrange';
import { inUse, type BroughtFile, type Source } from './files';

export interface PageTileProps {
  item: PageItem;
  file: BroughtFile;
  /** "Page 3 of 7": its place in the document being made. */
  place: string;
  chosen: boolean;
  dragged: boolean;
  /** Where a dragged page would land. */
  mark: 'before' | 'after' | null;
  /** Reached with Tab; the arrow keys go to the others. */
  reachable: boolean;
  onChoose: (range: boolean) => void;
  onKeyDown: (event: KeyboardEvent) => void;
  onPointerDown: (event: PointerEvent) => void;
  onUseClean: (useClean: boolean) => void;
}

/** One page: its picture, turned as it will be, where it is from, and whether it is chosen. */
export function PageTile({ item, file, place, chosen, dragged, mark, reachable, onChoose, onKeyDown, onPointerDown, onUseClean }: PageTileProps) {
  const source = inUse(file);
  const from = source.pages > 1 ? `${file.name}, page ${item.page}` : file.name;
  return (
    <li data-tile={item.key} className={`relative min-w-0 ${dragged ? 'opacity-40' : ''}`}>
      {mark && <span aria-hidden="true" className={`absolute top-0 bottom-0 w-1 rounded-full ${mark === 'before' ? '-left-2.5' : '-right-2.5'}`} style={{ background: aiVar('--ai-accent') }} />}
      <button
        type="button"
        role="checkbox"
        aria-checked={chosen}
        aria-label={`${place}: ${from}${item.rotate ? `, turned ${item.rotate} degrees` : ''}`}
        tabIndex={reachable ? 0 : -1}
        onClick={(e) => onChoose(e.shiftKey)}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        className="relative block aspect-square w-full cursor-pointer select-none overflow-hidden rounded-2xl border-2 bg-slate-100 p-2 outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
        style={{ borderColor: chosen ? aiVar('--ai-accent') : 'transparent', background: chosen ? aiVar('--ai-accent-soft') : undefined }}
      >
        <Picture key={source === file.clean ? 'clean' : 'original'} source={source} page={item.page} rotate={item.rotate} />
        <span aria-hidden="true" className="absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border-2 text-xs font-bold" style={chosen ? { background: aiVar('--ai-accent'), borderColor: aiVar('--ai-accent'), color: aiVar('--ai-accent-fg') } : { background: 'rgba(255,255,255,.9)', borderColor: '#94a3b8' }}>{chosen ? '✓' : ''}</span>
        {file.tidying && (
          <span className="absolute inset-x-2 bottom-2 flex items-center justify-center gap-2 rounded-full bg-white/95 px-2 py-1 text-xs font-medium text-slate-700 shadow-sm"><Spinner />Cleaning up</span>
        )}
      </button>
      <p className="m-0 mt-1.5 truncate text-center text-xs text-slate-600" title={from}>{source.pages > 1 ? `Page ${item.page}, ${file.name}` : file.name}</p>
      {file.clean && (
        <button type="button" onClick={() => onUseClean(!file.useClean)} className="mx-auto mt-0.5 block min-h-7 rounded px-1 text-xs font-medium underline underline-offset-2 outline-none hover:no-underline focus-visible:ring-2" style={{ color: aiVar('--ai-accent') }}>
          {file.useClean ? 'Use the photo as it is' : 'Use the clean page'}
        </button>
      )}
    </li>
  );
}

/** Drawn when it comes near the screen, and kept: moving a page never draws it again. */
function Picture({ source, page, rotate }: { source: Source; page: number; rotate: number }) {
  const box = useRef<HTMLSpanElement>(null);
  const [picture, setPicture] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let gone = false;
    const draw = () => void source.picture(page).then((p) => {
      if (!gone) setPicture(p);
    });
    if (typeof IntersectionObserver === 'undefined') {
      draw();
      return () => {
        gone = true;
      };
    }
    const watch = new IntersectionObserver((seen) => {
      if (!seen.some((s) => s.isIntersecting)) return;
      watch.disconnect();
      draw();
    }, { rootMargin: '600px 0px' });
    watch.observe(el);
    return () => {
      gone = true;
      watch.disconnect();
    };
  }, [source, page]);

  return (
    <span ref={box} className="flex h-full w-full items-center justify-center text-slate-400">
      {picture
        ? <img src={picture} alt="" draggable={false} className="max-h-full max-w-full bg-white shadow-sm transition-transform motion-reduce:transition-none" style={{ transform: rotate ? `rotate(${rotate}deg)` : undefined }} />
        : picture === null ? <span className="px-2 text-center text-xs">This photo cannot be shown here yet</span> : <Spinner />}
    </span>
  );
}
