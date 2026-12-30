import { afterEach, describe, expect, it, vi } from 'vitest';
import { click } from '../src/qa/walk/actions';
import { installCapture } from '../src/qa/walk/capture';
import { amountNear, noteShift, parseMoney, readReachable, shiftFloatingShare, noteInput } from '../src/qa/walk/checks';
import { expectTab } from '../src/qa/walk/expect';
import { chaos, clickTwice, typeSlowly } from '../src/qa/walk/fidget';
import { network, setNetwork } from '../src/qa/walk/network';
import { forgetLoadingSeen, loadingSeen } from '../src/qa/walk/settle';

/** The page's fetch, faked ONCE (the capture wraps whatever fetch it finds the first time it installs). */
let respond: () => Promise<Response> = () => Promise.resolve(new Response('{}', { status: 200 }));
window.fetch = (() => respond()) as typeof fetch;

const ctx = (walkId = 'w-x', since = Date.now()) => ({ walkId, since });

afterEach(() => {
  setNetwork({ mode: 'normal' });
  document.body.innerHTML = '';
});

describe('money on the page (qa-kit 0.51.0)', () => {
  it('reads amounts the way people write them', () => {
    expect(parseMoney('CA$1,234.50')).toMatchObject({ value: 1234.5, currency: 'CAD' });
    expect(parseMoney('$625')).toMatchObject({ value: 625, currency: null });
    expect(parseMoney('625.00 CAD')).toMatchObject({ value: 625, currency: 'CAD' });
    expect(parseMoney('-$25.00')).toMatchObject({ value: -25 });
    expect(parseMoney('($25.00)')).toMatchObject({ value: -25 });
    expect(parseMoney('625.00')).toMatchObject({ value: 625 });
    expect(parseMoney('Step 3 of 4')).toBeNull();
  });

  it('finds the figure beside a label: its own text, its row, or the next element', () => {
    document.body.innerHTML = `<main>
      <p>Total due: CA$625.00</p>
      <table><tr><td>Government fees</td><td>$235.00</td></tr></table>
      <dl><dt>Discount</dt><dd>-$208.33</dd></dl>
      <p>Balance</p>
    </main>`;
    expect(amountNear('Total due')).toMatchObject({ money: { value: 625, currency: 'CAD' } });
    expect(amountNear('Government fees')).toMatchObject({ money: { value: 235 } });
    expect(amountNear('Discount')).toMatchObject({ money: { value: -208.33 } });
    expect(amountNear('Balance')).toMatchObject({ money: null });
    expect(amountNear('Refund')).toMatchObject({ money: null });
  });

  it('expect money holds to the cent, the currency too when named, and negates', async () => {
    document.body.innerHTML = '<main><table><tr><td>Total due</td><td>CA$625.00</td></tr></table></main>';
    expect((await expectTab({ what: 'money', label: 'Total due', value: '625' }, ctx())).status).toBe('passed');
    expect((await expectTab({ what: 'money', label: 'Total due', value: 'CA$625.00' }, ctx())).status).toBe('passed');
    const wrong = await expectTab({ what: 'money', label: 'Total due', value: '624.99' }, ctx());
    expect(wrong.status).toBe('failed');
    expect(wrong.error).toBe('"Total due" shows CA$625.00, not 624.99.');
    expect((await expectTab({ what: 'money', label: 'Total due', value: '625 USD' }, ctx())).status).toBe('failed');
    expect((await expectTab({ what: 'money', label: 'Total due', value: '0', negated: true }, ctx())).status).toBe('passed');
  });
});

describe('reach, focus, count, order (qa-kit 0.51.0)', () => {
  it('a control cut off by a clipping parent with no scroller cannot be reached', () => {
    document.body.innerHTML = '<div role="dialog" aria-label="Edit" style="overflow:hidden"><button>Save</button></div>';
    const dialog = document.querySelector('[role=dialog]')!;
    const button = document.querySelector('button')!;
    dialog.getBoundingClientRect = () => ({ top: 0, bottom: 300, left: 0, right: 400, width: 400, height: 300, x: 0, y: 0, toJSON: () => ({}) });
    button.getBoundingClientRect = () => ({ top: 500, bottom: 540, left: 10, right: 110, width: 100, height: 40, x: 10, y: 500, toJSON: () => ({}) });
    Object.defineProperty(window, 'innerHeight', { value: 800, configurable: true });
    const out = readReachable(['button', 'Save'], document);
    expect(out.holds).toBe(false);
    expect(out.error).toContain('cut off by div[role=dialog]');
  });

  it('a control inside the window with nothing over it is reachable; one covered is not', () => {
    document.body.innerHTML = '<main><button>Save</button><div id="veil">Cookie banner</div></main>';
    const button = document.querySelector('button')!;
    button.getBoundingClientRect = () => ({ top: 100, bottom: 140, left: 10, right: 110, width: 100, height: 40, x: 10, y: 100, toJSON: () => ({}) });
    document.elementFromPoint = () => button;
    expect(readReachable(['button', 'Save'], document).holds).toBe(true);
    document.elementFromPoint = () => document.getElementById('veil');
    expect(readReachable(['button', 'Save'], document).error).toContain('covers it');
  });

  it("the walk's own banner over a button is not in a person's way; what lies under the banner still is", () => {
    document.body.innerHTML = '<main><button>Save</button><div id="veil">Cookie banner</div></main><div data-walk-overlay=""><p id="own">Porter is walking</p></div>';
    const button = document.querySelector('button')!;
    const own = document.getElementById('own')!;
    button.getBoundingClientRect = () => ({ top: 100, bottom: 140, left: 10, right: 110, width: 100, height: 40, x: 10, y: 100, toJSON: () => ({}) });
    document.elementFromPoint = () => own;
    document.elementsFromPoint = () => [own, own.parentElement!, button];
    expect(readReachable(['button', 'Save'], document).holds).toBe(true);
    document.elementsFromPoint = () => [own, document.getElementById('veil')!, button];
    expect(readReachable(['button', 'Save'], document).error).toContain('covers it');
  });

  it('focus, count and order', async () => {
    document.body.innerHTML = `<main>
      <label for="a">Amount</label><input id="a" />
      <section aria-label="Instalments"><table><tr><td>First instalment</td></tr><tr><td>Second instalment</td></tr></table></section>
      <button>Remove</button><button>Remove file</button><button>Add</button>
    </main>`;
    (document.getElementById('a') as HTMLInputElement).focus();
    expect((await expectTab({ what: 'focus', target: ['textbox', 'Amount'] }, ctx())).status).toBe('passed');
    expect((await expectTab({ what: 'focus', target: ['button', 'Add'] }, ctx())).status).toBe('failed');
    expect((await expectTab({ what: 'count', role: 'row', count: '2', within: 'Instalments' }, ctx())).status).toBe('passed');
    expect((await expectTab({ what: 'count', role: 'button', name: 'Remove', count: '2' }, ctx())).status).toBe('passed');
    const off = await expectTab({ what: 'count', role: 'button', count: '2' }, ctx());
    expect(off.error).toBe('There are 3 button, not 2.');
    expect((await expectTab({ what: 'order', first: 'First instalment', second: 'Second instalment' }, ctx())).status).toBe('passed');
    expect((await expectTab({ what: 'order', first: 'Second instalment', second: 'First instalment' }, ctx())).status).toBe('failed');
  });
});

describe('the assistant speaks for itself, and the page is accessible (qa-kit 0.51.0)', () => {
  it('first_person catches "Porter will" in the assistant panel', async () => {
    document.body.innerHTML = '<div data-porter-chrome><p>I will send it now.</p></div>';
    expect((await expectTab({ what: 'first_person' }, ctx())).status).toBe('passed');
    document.body.innerHTML = '<div data-porter-chrome><p>Porter will send it now.</p></div>';
    const out = await expectTab({ what: 'first_person' }, ctx());
    expect(out.status).toBe('failed');
    expect(out.evidence).toMatchObject({ slips: ['Porter will'] });
  });

  it('a11y names each basic fault', async () => {
    document.body.innerHTML = '<main><h1>A</h1><h1>B</h1><button></button><img src="/x.png"><input id="d"><input id="d" aria-label="Ok"></main>';
    const out = await expectTab({ what: 'a11y' }, ctx());
    expect(out.status).toBe('failed');
    const faults = (out.evidence?.faults as string[]).join(' | ');
    expect(faults).toContain('a button with no name');
    expect(faults).toContain('an image with no alt');
    expect(faults).toContain('a field with no label');
    expect(faults).toContain('2 main headings');
    expect(faults).toContain('the id "d" is used 2 times');
    document.body.innerHTML = '<main><h1>Pay</h1><button>Pay</button><img src="/x.png" alt=""><label>Name <input></label></main>';
    expect((await expectTab({ what: 'a11y' }, ctx())).status).toBe('passed');
  });

  it("a11y does not count the heading of a document being edited as the page's own", async () => {
    document.body.innerHTML = '<main><h1>Edit agreement</h1><div contenteditable="true" role="textbox" aria-label="Agreement content"><h1>Service agreement</h1></div></main>';
    expect((await expectTab({ what: 'a11y' }, ctx())).status).toBe('passed');
    document.body.innerHTML = '<main><h1>Agreement</h1><div contenteditable="false"><h1>Service agreement</h1></div></main>';
    expect((await expectTab({ what: 'a11y' }, ctx())).status).toBe('failed');
    document.body.innerHTML = '<main><h1>My post</h1><section data-pml-section="0"><h1>My post</h1></section></main>';
    expect((await expectTab({ what: 'a11y' }, ctx())).status).toBe('passed');
  });

  it('a11y looks into a fold only while it is open', async () => {
    const fold = (open: string) => `<main><h1>Check</h1><details ${open}><summary>Could be better</summary><button></button></details></main>`;
    document.body.innerHTML = fold('');
    expect((await expectTab({ what: 'a11y' }, ctx())).status).toBe('passed');
    document.body.innerHTML = fold('open');
    expect((await expectTab({ what: 'a11y' }, ctx())).status).toBe('failed');
  });
});

describe('the page is healthy, quick and steady (qa-kit 0.51.0)', () => {
  it('a 500 or an error screen fails page_healthy', async () => {
    installCapture('w-health');
    respond = () => Promise.resolve(new Response('{}', { status: 500 }));
    await window.fetch('/api/boom');
    const out = await expectTab({ what: 'page_healthy' }, ctx('w-health', 0));
    expect(out.status).toBe('failed');
    expect(out.error).toContain('GET /api/boom -> 500');
  });

  it('an error message the person saw fails page_healthy, unless the walk checked it with expect toast (2026-12-18)', async () => {
    installCapture('w-notice');
    const { tapFlash } = await import('../src/qa/walk/taps');
    tapFlash('dk-1', { source: 'porter', tone: 'error', text: 'Action could not complete: The canvas could not draw this design.' });
    const out = await expectTab({ what: 'page_healthy' }, ctx('w-notice', 0));
    expect(out.status).toBe('failed');
    expect(out.error).toContain('an error message showed: "Action could not complete');

    // A refusal the walk shows on purpose: `expect toast` marks it expected, and the page is healthy again.
    expect((await expectTab({ what: 'toast', words: 'Action could not complete' }, ctx('w-notice', 0))).status).toBe('passed');
    expect((await expectTab({ what: 'page_healthy' }, ctx('w-notice', 0))).status).toBe('passed');
  });

  it('a dropped connection the walk made itself is not a fault, a crash during it is (2026-12-23)', async () => {
    installCapture('w-dropped');
    const { tapFlash } = await import('../src/qa/walk/taps');
    setNetwork({ mode: 'offline' });
    tapFlash('dk-2', { source: 'porter', tone: 'error', text: 'No answer from the server' });
    console.error('Failed to load activities', new TypeError('Failed to fetch'));
    console.error('Failed to load profile', new Error('No response received from server. Please check your network connection.'));
    setNetwork({ mode: 'normal' });
    const dropped = await expectTab({ what: 'page_healthy' }, ctx('w-dropped', 0));
    expect(dropped.error ?? '').not.toContain('No answer from the server');
    expect(dropped.error ?? '').not.toContain('console error');
    setNetwork({ mode: 'offline' });
    console.error("Cannot read properties of undefined (reading 'map')");
    setNetwork({ mode: 'normal' });
    expect((await expectTab({ what: 'page_healthy' }, ctx('w-dropped', 0))).error).toContain('1 console error');
  });

  it('a request slower than the limit fails quick, naming it', async () => {
    installCapture('w-quick');
    const since = Date.now();
    respond = () => new Promise((r) => setTimeout(() => r(new Response('{}', { status: 200 })), 1200));
    await window.fetch('/api/slow');
    const out = await expectTab({ what: 'quick', seconds: 1 }, ctx('w-quick', since));
    expect(out.status).toBe('failed');
    expect(out.error).toContain('GET /api/slow took');
    expect((await expectTab({ what: 'quick', seconds: 5 }, ctx('w-quick', since))).status).toBe('passed');
  });

  it('stable sums the shifts no person caused since the step before', async () => {
    const since = Date.now();
    noteShift(since + 1, 0.04);
    noteShift(since + 2, 0.5, true); // the person's own input: never counted
    expect((await expectTab({ what: 'stable' }, ctx('w-s', since))).status).toBe('passed');
    noteShift(since + 3, 0.08);
    const out = await expectTab({ what: 'stable' }, ctx('w-s', since));
    expect(out.status).toBe('failed');
    expect(out.evidence).toMatchObject({ layout_shift: 0.12 });
  });

  it('a failed stable says what moved, biggest jump first (2026-12-10)', async () => {
    const since = Date.now() + 10_000;
    document.body.innerHTML = '<section aria-label="Conversation list"></section><p>Your consultant reads and replies</p>';
    const list = document.querySelector('section') as Element;
    const note = document.querySelector('p') as Element;
    const rect = (y: number, h: number, w = 300) => ({ x: 0, y, width: w, height: h, top: y, left: 0, right: w, bottom: y + h, toJSON: () => ({}) }) as DOMRectReadOnly;
    noteShift(since + 1, 0.03, false, 0, [{ node: note, previousRect: rect(100, 40), currentRect: rect(0, 0, 0) }]);
    noteShift(since + 2, 0.15, false, 0, [{ node: list, previousRect: rect(150, 600), currentRect: rect(285, 465) }]);
    const out = await expectTab({ what: 'stable' }, ctx('w-what', since));
    expect(out.status).toBe('failed');
    const biggest = (out.evidence as { biggest: { shift: number; moved: string[] }[] }).biggest;
    expect(biggest[0]).toEqual({ shift: 0.15, moved: ['"Conversation list" moved 135px down and shrank 135px'] });
    expect(biggest[1]?.moved[0]).toBe('"Your consultant reads and replies" disappeared');
  });

  it('stable does not count floating chrome moving over the page (Portify 2026-12-09: a dock lifted 286px)', async () => {
    const since = Date.now() + 15_000;
    noteShift(since + 1, 0.11, false, 1); // the dock and the walk card rising above a composer
    noteShift(since + 2, 0.2, false, 0.9); // the same, with a little of the page's top bar
    noteShift(since + 3, 0.02);
    const out = await expectTab({ what: 'stable' }, ctx('w-float', since));
    expect(out.status).toBe('passed');
    expect(out.evidence).toMatchObject({ layout_shift: 0.04, floating_moved: 0.29 });
  });

  it('stable does not blame the page for a shift within 500ms of the walk\'s own press, as Chrome does for a person (2026-12-09)', async () => {
    const since = Date.now() + 20_000;
    noteInput(since + 100);
    noteShift(since + 300, 0.2); // the phone changing view on the tap
    noteShift(since + 900, 0.03); // later: the page's own
    const out = await expectTab({ what: 'stable' }, ctx('w-input', since));
    expect(out.status).toBe('passed');
    expect(out.evidence).toMatchObject({ layout_shift: 0.03 });
  });

  it('floating share: the walk card and fixed elements by moved area; the page and removed nodes are the page\'s', () => {
    document.body.innerHTML = `
      <main><p id="content">Text</p></main>
      <div data-walk-overlay><p id="card">Step 3</p></div>
      <div style="position: sticky; top: 64px"><div data-console-box><p id="console">Test console</p></div></div>
      <div style="position: fixed; bottom: 20px"><button id="dock">Porter</button></div>`;
    const rect = (w: number, h: number) => ({ x: 0, y: 0, width: w, height: h }) as DOMRectReadOnly;
    const src = (id: string | null, w: number, h: number) => ({ node: id ? document.getElementById(id) : null, previousRect: rect(w, h), currentRect: rect(w, h) });
    expect(shiftFloatingShare([src('card', 400, 400), src('dock', 60, 60), src('console', 390, 40)])).toBe(1);
    expect(shiftFloatingShare([src('dock', 30, 10), src('content', 10, 10)])).toBe(0.75);
    expect(shiftFloatingShare([src(null, 100, 100)])).toBe(0);
    expect(shiftFloatingShare([])).toBe(0);
  });
});

describe('the impatient person and the double press (qa-kit 0.51.0)', () => {
  it('click twice presses twice, and times=1 catches a page that sent two', async () => {
    installCapture('w-twice');
    respond = () => Promise.resolve(new Response('{}', { status: 200 }));
    document.body.innerHTML = '<main><button>Pay now</button></main>';
    const button = document.querySelector('button')!;
    const clicks = vi.fn(() => void window.fetch('/api/pay', { method: 'POST' }));
    button.addEventListener('click', clicks);
    const since = Date.now();
    expect((await clickTwice(['button', 'Pay now'])).status).toBe('passed');
    expect(clicks).toHaveBeenCalledTimes(2);
    await new Promise((r) => setTimeout(r, 10));
    const out = await expectTab({ what: 'request', method: 'POST', path: '/api/pay', status: 200, times: 1 }, ctx('w-twice', since));
    expect(out.status).toBe('failed');
    expect(out.error).toBe('The page sent POST …/api/pay 2 time(s), not 1.');
  });

  it('click double is a real double-click; click twice is two presses and no double-click', async () => {
    // 2026-12-18 (owner): the post designer opens a paragraph's words in place on dblclick.
    document.body.innerHTML = '<main><p>You found a skilled worker abroad.</p></main>';
    const doubled = vi.fn();
    const clicks = vi.fn();
    const p = document.querySelector('p')!;
    p.addEventListener('dblclick', doubled);
    p.addEventListener('click', clicks);
    expect((await click(['text', 'You found a skilled worker'], undefined, true)).status).toBe('passed');
    expect(doubled).toHaveBeenCalledTimes(1);
    expect(clicks).toHaveBeenCalledTimes(2);
    expect((await clickTwice(['text', 'You found a skilled worker'])).status).toBe('passed');
    expect(doubled).toHaveBeenCalledTimes(1);
  });

  it('a page that switches its button off after the first press is the protection working', async () => {
    document.body.innerHTML = '<main><button>Pay now</button></main>';
    const button = document.querySelector('button')!;
    const clicks = vi.fn(() => (button.disabled = true));
    button.addEventListener('click', clicks);
    const out = await clickTwice(['button', 'Pay now']);
    expect(clicks).toHaveBeenCalledTimes(1);
    expect(out.evidence).toMatchObject({ second_press: 'blocked by the page (switched off or gone)' });
  });

  it('type slowly sends one input event per key', async () => {
    document.body.innerHTML = '<main><label>Search <input></label></main>';
    const input = document.querySelector('input')!;
    const inputs = vi.fn();
    input.addEventListener('input', inputs);
    expect((await typeSlowly(['textbox', 'Search'], 'maria', 0)).status).toBe('passed');
    expect(input.value).toBe('maria');
    expect(inputs).toHaveBeenCalledTimes(6); // cleared once, then one per key
  });

  it('chaos never clicks', async () => {
    document.body.innerHTML = '<main><button>Delete</button><button>Pay</button></main>';
    const clicks = vi.fn();
    document.querySelectorAll('button').forEach((b) => b.addEventListener('click', clicks));
    const out = await chaos(10, 42, 0);
    expect(clicks).not.toHaveBeenCalled();
    expect((out.evidence?.fidgets as string[]).length).toBe(10);
  });
});

describe('the bad connection (qa-kit 0.51.0)', () => {
  it('offline fails a page fetch as a dropped connection does, and never the walk own call', async () => {
    installCapture('w-net');
    respond = () => Promise.resolve(new Response('{}', { status: 200 }));
    setNetwork({ mode: 'offline' });
    expect(network().mode).toBe('offline');
    await expect(window.fetch('/api/page')).rejects.toThrow('Failed to fetch');
    const own = await window.fetch('/api/walk', { headers: { 'x-qa-walk-own': '1' } });
    expect(own.status).toBe(200);
  });

  it('offline fails an XHR with error, status 0', async () => {
    installCapture('w-net-xhr');
    setNetwork({ mode: 'offline' });
    const xhr = new XMLHttpRequest();
    const failed = new Promise<number>((resolve) => xhr.addEventListener('error', () => resolve(xhr.status)));
    xhr.open('GET', '/api/page');
    xhr.send();
    expect(await failed).toBe(0);
  });

  it('slow holds a page request, and normal ends it', async () => {
    installCapture('w-net-slow');
    respond = () => Promise.resolve(new Response('{}', { status: 200 }));
    setNetwork({ mode: 'slow', ms: 300 });
    const started = Date.now();
    await window.fetch('/api/page');
    expect(Date.now() - started).toBeGreaterThanOrEqual(280);
    setNetwork({ mode: 'normal' });
    const again = Date.now();
    await window.fetch('/api/page');
    expect(Date.now() - again).toBeLessThan(200);
  });

  it('a mode set by one walk never carries into the next walk in the tab (2026-12-14: a person switch failed offline)', async () => {
    installCapture('w-net-first');
    respond = () => Promise.resolve(new Response('{}', { status: 200 }));
    setNetwork({ mode: 'offline' }); // the first walk is stopped from elsewhere: its forgetWalk never runs
    installCapture('w-net-next');
    expect(network().mode).toBe('normal');
    const res = await window.fetch('/api/admin/impersonation/start', { method: 'POST' });
    expect(res.status).toBe(200);
    expect(sessionStorage.getItem('walk-network')).toBeNull();
  });
});

describe('expect loading (qa-kit 0.58.0, Portify plan porter-runs-page-checks)', () => {
  // jsdom lays nothing out, so every element reads as unrendered; a shown placeholder is faked as having a box.
  const laidOut = () => vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
  afterEach(() => {
    vi.restoreAllMocks();
    forgetLoadingSeen();
  });

  it('passes when the page showed a placeholder while it waited, even after it is gone', async () => {
    laidOut();
    document.body.innerHTML = '<div aria-busy="true" aria-label="Loading conversations"></div>';
    loadingSeen(); // what settle does every 50 ms while the opening step waits
    document.body.innerHTML = '<p>No conversations yet</p>';
    const out = await expectTab({ what: 'loading' }, ctx());
    expect(out).toMatchObject({ status: 'passed', evidence: { loading_shown: 'Loading conversations' } });
  });

  it('fails, saying how to give it a moment, when nothing showed loading', async () => {
    laidOut();
    document.body.innerHTML = '<p>No conversations yet</p>';
    const out = await expectTab({ what: 'loading' }, ctx());
    expect(out.status).toBe('failed');
    expect(out.error).toContain('network slow 5s');
  });

  it('counts a page that says "Loading..." in words, or draws its own pulsing bars', async () => {
    laidOut();
    document.body.innerHTML = '<main><h1>Payments</h1><p>Loading payments...</p></main>';
    expect((await expectTab({ what: 'loading' }, ctx())).evidence).toMatchObject({ loading_shown: 'Loading payments...' });
    forgetLoadingSeen();
    document.body.innerHTML = '<main><i class="animate-pulse"></i><i class="animate-pulse"></i></main>';
    expect((await expectTab({ what: 'loading' }, ctx())).status).toBe('passed');
  });

  it('does not count a sentence about loading, or one pulsing dot', async () => {
    laidOut();
    document.body.innerHTML = '<main><p>Loading times are shown in seconds.</p><i class="animate-pulse"></i></main>';
    expect((await expectTab({ what: 'loading' }, ctx())).status).toBe('failed');
  });

  it('forgets what was seen when the next page-changing step begins', async () => {
    laidOut();
    document.body.innerHTML = '<div aria-busy="true"></div>';
    loadingSeen();
    forgetLoadingSeen();
    document.body.innerHTML = '';
    expect((await expectTab({ what: 'loading', negated: true }, ctx())).status).toBe('passed');
  });
});
