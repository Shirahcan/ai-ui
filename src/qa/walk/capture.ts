/**
 * What the page did while a walk runs: the requests it sent (method, path, status) and what it wrote to the console as
 * an error. Installed once, only while a walk is live in this tab; it wraps fetch and XMLHttpRequest without changing
 * what they return. Console errors are kept per walk in sessionStorage, so "since the walk started" survives the full
 * reload an impersonation does.
 */

export interface SeenRequest {
  method: string;
  path: string;
  status: number;
  at: number;
}

const requests: SeenRequest[] = [];
let installed = false;
let walkId: string | null = null;

const KEY = (id: string) => `walk-console-errors:${id}`;

function pathOf(url: string): string {
  try {
    return new URL(url, window.location.href).pathname;
  } catch {
    return url;
  }
}

function seen(method: string, url: string, status: number): void {
  requests.push({ method: method.toUpperCase(), path: pathOf(url), status, at: Date.now() });
  if (requests.length > 300) requests.splice(0, requests.length - 300);
}

function keepError(args: unknown[]): void {
  if (!walkId) return;
  try {
    const list = JSON.parse(sessionStorage.getItem(KEY(walkId)) ?? '[]') as string[];
    list.push(args.map((a) => (a instanceof Error ? a.message : typeof a === 'string' ? a : JSON.stringify(a))).join(' ').slice(0, 500));
    sessionStorage.setItem(KEY(walkId), JSON.stringify(list.slice(-50)));
  } catch {
    // storage blocked or full: the expectation then reads what this page saw only
  }
}

export function installCapture(forWalk: string): void {
  walkId = forWalk;
  if (installed || typeof window === 'undefined') return;
  installed = true;

  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    const url = input instanceof Request ? input.url : String(input);
    const res = await realFetch(input, init);
    seen(method, url, res.status);
    return res;
  };

  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest & { __walk?: [string, string] }, method: string, url: string | URL, ...rest: unknown[]) {
    this.__walk = [method, String(url)];
    this.addEventListener('loadend', () => this.__walk && seen(this.__walk[0], this.__walk[1], this.status));
    return (open as (...a: unknown[]) => void).call(this, method, url, ...rest);
  } as typeof XMLHttpRequest.prototype.open;

  const error = console.error;
  console.error = (...args: unknown[]) => {
    keepError(args);
    error.apply(console, args);
  };
  window.addEventListener('error', (e) => keepError([e.message]));
  window.addEventListener('unhandledrejection', (e) => keepError([e.reason instanceof Error ? e.reason.message : String(e.reason)]));
}

/** Requests seen since `since` (ms), newest last. */
export function requestsSince(since: number): SeenRequest[] {
  return requests.filter((r) => r.at >= since);
}

export function consoleErrors(id: string): string[] {
  try {
    return JSON.parse(sessionStorage.getItem(KEY(id)) ?? '[]') as string[];
  } catch {
    return [];
  }
}

export function forgetWalk(id: string): void {
  try {
    sessionStorage.removeItem(KEY(id));
  } catch {
    // nothing kept
  }
  if (walkId === id) walkId = null;
}
