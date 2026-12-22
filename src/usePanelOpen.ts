import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Whether the assistant panel is open, kept on the person's ACCOUNT and followed live by their other sessions (1.173.0).
 *
 * Owner 2026-12-22: the open state "should be linked/persisted to user's account and not just the browser/device so
 * switching accounts and impersonations don't retain the state for another account; guests still use the per-device
 * state; generally, chat panel changes should sync via web pushes, so they're synced across the user's sessions".
 *
 * - A GUEST (no `accountId`) keeps it on this device under `deviceKey`, as before, and other tabs follow through the
 *   browser's `storage` event.
 * - A SIGNED-IN person starts from this device's copy FOR THAT ACCOUNT (`<deviceKey>.<accountId>`, so the panel does
 *   not flash closed while the account's state loads), then takes the account's state from `sync.load()`. A change is
 *   saved with `sync.save()` and arrives in their other sessions through `sync.subscribe()` (the product's web push).
 * - A different account (a switch, an impersonation starting or ending) starts again from ITS OWN state. One
 *   account's open panel never shows for another.
 * - With no `sync` (the product has not turned account sync on), a signed-in person still keeps it per account on
 *   this device, which is what stops the leak between accounts by itself.
 *
 * The kit's Laravel half is ai-client's `PanelRoutes` (GET / PUT `ai/panel-state`) and its `PanelStateChanged` push.
 */
export interface PanelOpenSync {
  /** The account's saved state; reject or resolve null when it cannot be read (the device copy then stands). */
  load: () => Promise<boolean | null>;
  /** Save a change; `origin` names this session so it can ignore the echo of its own push. */
  save: (open: boolean, origin: string) => Promise<void>;
  /** Listen for the account's changes from any session; returns the unsubscribe. */
  subscribe: (onChange: (open: boolean, origin: string | null) => void) => () => void;
}

export interface PanelOpenOptions {
  /** This device's storage key (Porter: `portify.assistant.open`). */
  deviceKey: string;
  /** The signed-in account the product is serving (under impersonation, the person viewed as); empty for a guest. */
  accountId?: string | null;
  /** The account store and its push; leave it out to keep the state on this device only. */
  sync?: PanelOpenSync | null;
}

function read(key: string): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function write(key: string, open: boolean): void {
  try {
    if (typeof window === 'undefined') return;
    if (open) window.localStorage.setItem(key, '1');
    else window.localStorage.removeItem(key);
  } catch {
    /* private mode / quota: the device copy is best-effort */
  }
}

function newOrigin(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    /* fall through */
  }

  return `s-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
}

/** The device key for this person: the plain key for a guest, a per-account one when signed in. */
export function panelOpenKey(deviceKey: string, accountId?: string | null): string {
  return accountId ? `${deviceKey}.${accountId}` : deviceKey;
}

/**
 * `[open, setOpen]`. Call it once per panel; read the stored value only after mount (the server renders closed).
 */
export function usePanelOpen({ deviceKey, accountId, sync }: PanelOpenOptions): [boolean, (open: boolean) => void] {
  const key = panelOpenKey(deviceKey, accountId);
  const [state, setState] = useState<{ key: string; open: boolean }>({ key: '', open: false });
  const [origin] = useState(newOrigin);
  const syncRef = useRef(sync);
  useEffect(() => {
    syncRef.current = sync;
  });

  // Each account (and the guest) starts from its own copy, then its own saved state. Syncing with storage and the
  // product's store is what an effect is for.
  //
  // ⚠ THE PERSON'S OWN CLICK WINS OVER A LATE ANSWER (1.174.0). The saved state can arrive seconds after the page (a slow
  // API, or a product whose switch for the sync loads late). It used to be applied whenever it came, so a panel the
  // person had just closed opened again by itself. Now any change made meanwhile stands, and one made before there was
  // a store to save it in is saved once there is.
  const hasSync = Boolean(sync);
  const changes = useRef(0);
  const unsaved = useRef<{ key: string; open: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    // The device copy is an external store read after mount; reading it during render would mismatch the server HTML.
    setState({ key, open: read(key) });
    const store = accountId ? syncRef.current : null;
    const waiting = unsaved.current?.key === key ? unsaved.current : null;
    if (store && waiting) {
      unsaved.current = null;
      store.save(waiting.open, origin).catch(() => undefined);
    } else if (store) {
      const before = changes.current;
      store.load().then((open) => {
        if (!live || open === null || open === undefined || changes.current !== before) return;
        write(key, open);
        setState({ key, open });
      }).catch(() => undefined);
    }

    return () => {
      live = false;
    };
  }, [key, accountId, hasSync, origin]);

  // Other sessions of this account (the push) and other tabs on this device (the storage event).
  useEffect(() => {
    const store = accountId ? sync : null;
    const unsubscribe = store
      ? store.subscribe((open, from) => {
        if (from !== null && from === origin) return;
        changes.current += 1;
        write(key, open);
        setState({ key, open });
      })
      : () => undefined;
    const onStorage = (event: StorageEvent) => {
      if (event.key === key) setState({ key, open: event.newValue === '1' });
    };
    window.addEventListener('storage', onStorage);

    return () => {
      unsubscribe();
      window.removeEventListener('storage', onStorage);
    };
  }, [key, accountId, sync, origin]);

  const setOpen = useCallback((open: boolean) => {
    changes.current += 1;
    setState({ key, open });
    write(key, open);
    const store = accountId ? syncRef.current : null;
    unsaved.current = accountId && !store ? { key, open } : null;
    store?.save(open, origin).catch(() => undefined);
  }, [key, accountId, origin]);

  // A state read for another account is never shown for this one, even for the render before the effect runs.
  return [state.key === key ? state.open : false, setOpen];
}
