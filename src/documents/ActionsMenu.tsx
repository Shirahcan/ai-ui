import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { MoreVerticalIcon } from '../icons';
import { aiVar } from '../theme';

export interface MenuAction {
  label: string;
  onPick: () => void;
  /** Takes something away: drawn last, in red, under a line. */
  danger?: boolean;
}

/**
 * What can be done to one thing in a list, behind one kebab (1.218.0).
 *
 * ⚠ IN PLACE, NOT ON THE BODY: these lists stand inside a product's modal, and a modal makes everything outside itself
 * unpressable. ⚠ Escape is taken on the way down from the window, or the modal hears it first and closes with the menu.
 */
export function ActionsMenu({ label, actions, disabled }: { label: string; actions: MenuAction[]; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    menu.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true });
    menu.current?.scrollIntoView?.({ block: 'nearest' });
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    };
    const away = (e: globalThis.PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('keydown', key, true);
    window.addEventListener('pointerdown', away, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('pointerdown', away, true);
    };
  }, [open]);

  if (actions.length === 0) return null;
  const inOrder = [...actions.filter((a) => !a.danger), ...actions.filter((a) => a.danger)];
  const move = (e: KeyboardEvent) => {
    const items = [...(menu.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const now = items.indexOf(document.activeElement as HTMLElement);
    const to = { ArrowDown: (now + 1) % items.length, ArrowUp: (now - 1 + items.length) % items.length, Home: 0, End: items.length - 1 }[e.key];
    if (to !== undefined) {
      e.preventDefault();
      items[to]?.focus();
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div ref={box} className="relative shrink-0">
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-600 outline-none hover:bg-slate-100 focus-visible:ring-2 disabled:opacity-60"
      >
        <MoreVerticalIcon />
      </button>
      {open && (
        <div ref={menu} role="menu" aria-label={label} onKeyDown={move} className="absolute right-0 top-full z-30 mt-1 min-w-[11rem] scroll-m-4 rounded-xl border bg-white py-1 shadow-lg" style={{ borderColor: aiVar('--ai-border') }}>
          {inOrder.map((a, i) => (
            <div key={a.label} role="none">
              {a.danger && i > 0 && !inOrder[i - 1]!.danger && <div role="separator" className="my-1 h-px bg-slate-200" />}
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => { setOpen(false); a.onPick(); }}
                className={`block min-h-9 w-full whitespace-nowrap px-4 py-1.5 text-left text-sm outline-none hover:bg-slate-100 focus-visible:bg-slate-100 ${a.danger ? 'text-red-600' : 'text-slate-900'}`}
              >
                {a.label}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
