/**
 * What the tab checks with its own eyes: words on the page, a field's value, something visible, a toast, a request the
 * page sent, no console errors. Each waits a little (pages settle after their data arrives) and fails saying what it
 * looked for and what it found instead.
 */
import { missing, sleep } from './actions';
import { MESSAGES, appearedAt, consoleErrors, messagesSince, requestsSince, stillSending } from './capture';
import { nearby, norm, waitFind } from './targets';
import type { WalkOutcome, WalkTarget } from './types';

const WAIT = 10000;


/** The page's words, never the walk's own overlay (it shows the step being checked, words and all). */
function pageText(): string {
  const parts = Array.from(document.body?.children ?? [])
    .filter((el) => !el.hasAttribute('data-walk-overlay'))
    .map((el) => (el as HTMLElement).innerText ?? el.textContent ?? '');
  return norm(parts.join(' '));
}

/** Messages the page showed as a REPLY: a standing banner (there before the walk began) never counts. */
const toasts = (since = 0) => {
  const now = Array.from(document.querySelectorAll(MESSAGES)).filter((t) => !t.closest('[data-walk-overlay]') && (t.matches('[data-sonner-toast]') || appearedAt(t) > 0));
  // ...and the replies that came and went since the walk's last action (a toast lasts a few seconds).
  const gone = since > 0 ? messagesSince(since).filter((t) => !now.includes(t)) : [];
  return [...now, ...gone];
};

async function until(test: () => boolean, ms = WAIT): Promise<boolean> {
  const end = Date.now() + ms;
  for (;;) {
    if (test()) return true;
    if (Date.now() >= end) return false;
    await sleep(200);
  }
}


export interface ExpectContext {
  walkId: string;
  /** When the step before this one started (requests after it count). */
  since: number;
}

export async function expectTab(args: Record<string, unknown>, ctx: ExpectContext): Promise<WalkOutcome> {
  const what = String(args.what);
  switch (what) {
    case 'text': {
      const words = String(args.words);
      return (await until(() => pageText().includes(norm(words))))
        ? { status: 'passed', evidence: { found: words } }
        : { status: 'failed', evidence: { looked_for: words, page: location.pathname, headings: nearby('heading') }, error: `"${words}" is not on ${location.pathname}.` };
    }
    case 'no_text': {
      const words = String(args.words);
      await sleep(1000);
      return pageText().includes(norm(words))
        ? { status: 'failed', evidence: { found: words }, error: `"${words}" is on the page, and it should not be.` }
        : { status: 'passed', evidence: { absent: words } };
    }
    case 'visible': {
      const target = args.target as WalkTarget;
      return (await waitFind(target[0], target[1], WAIT)) ? { status: 'passed', evidence: { visible: `${target[0]} "${target[1]}"` } } : missing(target);
    }
    case 'field': {
      const target = args.target as WalkTarget;
      const want = String(args.value);
      const el = await waitFind(target[0], target[1], WAIT);
      if (!el) return missing(target);
      const field = el instanceof HTMLLabelElement ? (el.control ?? el) : el;
      const value =
        field instanceof HTMLSelectElement
          ? field.selectedOptions[0]?.text ?? ''
          : field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement
            ? field.value
            : (field as HTMLElement).innerText ?? '';
      return norm(value) === norm(want)
        ? { status: 'passed', evidence: { value } }
        : { status: 'failed', evidence: { expected: want, found: value }, error: `"${target[1]}" holds "${value}", not "${want}".` };
    }
    case 'toast': {
      const words = String(args.words);
      const hit = () => toasts(ctx.since).some((t) => norm(t.textContent).includes(norm(words)));
      if (await until(hit)) return { status: 'passed', evidence: { toast: words } };
      // A toast's title and description are separate nodes: join their words with a space ("Request sent. We'll email you").
      const words_of = (t: Element) => Array.from(t.querySelectorAll('*')).filter((n) => n.children.length === 0).map((n) => (n.textContent ?? '').trim()).filter(Boolean).join(' ') || (t.textContent ?? '').trim();
      const shown = [...new Set(toasts(ctx.since).map(words_of).filter(Boolean))];
      // The words may be on the page as an inline notice: then the WALK expected the wrong kind of thing, not the product.
      const inline = pageText().includes(norm(words));
      return {
        status: 'failed',
        evidence: { looked_for: words, toasts: shown, on_page_not_as_message: inline },
        error:
          `No message saying "${words}" appeared.` +
          (shown.length ? ` It said: ${shown.join(' / ')}.` : '') +
          (inline ? ` "${words}" is on the page, but not as a message (an inline notice): expect text instead.` : ''),
      };
    }
    case 'request': {
      const method = String(args.method);
      const path = String(args.path);
      const status = Number(args.status);
      const match = () => requestsSince(ctx.since).filter((r) => r.method === method && r.path.includes(path));
      const wanted = (r: { method: string; path: string }) => r.method === method && r.path.includes(path);
      await until(() => match().length > 0);
      // Still on its way: wait for the answer (up to a minute) rather than call a slow request a missing one.
      if (match().length === 0 && stillSending(wanted)) await until(() => match().length > 0 || !stillSending(wanted), 60_000);
      const hits = match();
      const last = hits[hits.length - 1];
      if (!last) {
        const sent = requestsSince(ctx.since).filter((r) => r.method !== 'GET').map((r) => `${r.method} ${r.path} -> ${r.status}`);
        return { status: 'failed', evidence: { looked_for: `${method} …${path}`, sent }, error: `The page sent no ${method} …${path}.` };
      }
      return last.status === status
        ? { status: 'passed', evidence: { request: `${last.method} ${last.path} -> ${last.status}` } }
        : { status: 'failed', evidence: { request: `${last.method} ${last.path} -> ${last.status}` }, error: `${last.method} ${last.path} answered ${last.status}, not ${status}.` };
    }
    case 'no_console_errors': {
      const errors = consoleErrors(ctx.walkId);
      return errors.length === 0
        ? { status: 'passed', evidence: {} }
        : { status: 'failed', evidence: { console_errors: errors.slice(0, 10) }, error: `The console has ${errors.length} error(s): ${errors[0]}` };
    }
    default:
      return { status: 'not_checked', evidence: { why: `The server checks "${what}".` } };
  }
}

