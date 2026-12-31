# @shirahcan/ai-ui

The front-end half of [`ai-service`](https://github.com/Shirahcan/ai-service): a streamed
assistant turn, a stop that really stops, the panel they happen in, the confirm card, and
the one Markdown map an assistant's words are rendered with.

Pairs with [`shirahcan/ai-client`](https://github.com/Shirahcan/ai-waterfall) on the server
side, exactly as `@shirahcan/calendar-ui` pairs with `shirahcan/calendar-client`.

## ⚠ It never calls ai-service, and must never learn how to

The service holds **every AI provider key in the estate** and is loopback-only by design, so
a browser cannot reach it and must not be able to. Everything here talks to the **product's
own routes**, which proxy the turn server-side with the product's trust key.

That is also why the event names are configurable: your route is yours, and this package
adapts to it rather than demanding you rewrite a working backend.

## ⚠ It owns the mechanics, not the chrome

**1.0 owned no layout at all**, on the reasoning that a shared panel would be forked within
a month. That was the wrong call, and the evidence is why: the package had no consumers while
four hand-built panels already existed, and only one of them streamed. The fork had already
happened. The narrowing's only real effect was that the lessons in here reached nobody.

**1.1 ships `<AssistantPanel>`**, and answers the fork risk by design instead of by omission.
It owns only the parts every panel got wrong and nothing a product wants to change:

| the package owns | the product owns |
|---|---|
| the turn lifecycle and `discard` handling | what goes in a bubble: action cards, tables, avatars |
| scroll that follows the answer without fighting the reader | the empty state's copy, the header, the footer |
| the streaming cursor, Stop, the error row + retry | the palette, the fonts, the icons |
| the `aria-live` region and the keyboard contract | the wire: every request, and every failure of one |

Chrome arrives through **slots**; colour arrives through **CSS custom properties**. There is
nothing left in the component worth copying out.

**1.8 finishes the panel**: `AssistantIntro` (the empty state's shape, the product's copy),
`AssistantHistory` (thread history, which only ONE product had, while another had shipped the
endpoints for it with no caller), and the composer's **recall ring** - ArrowUp walks back
through what you sent, ArrowDown returns the draft it stashed, and both stay out of the way
unless the caret is at the very edge of the box.

**1.7 moves the bubble's generic half in** (`MessageBubble`), because the first table said
the bubble was the product's and three products then proved what that costs: each handed back
its own, and they drifted on the thing that is not decoration. Porter labelled an answer it
had not grounded; Mira, whose API returns the same two fields, rendered neither. The frame,
the role alignment, the user's words never passing through Markdown, and the **ungrounded
caveat** live here now; `footer` and the two `*BubbleClassName` slots keep the rest yours.

## Install

```bash
npm i @shirahcan/ai-ui
```

Peer dependencies: `react`, `react-dom`, `react-markdown`, `remark-gfm`.

### ⚠ Tailwind must be told to scan this package

`AssistantPanel` emits classes of its own for the parts you do NOT override: the scrolling
list, the status line, the error row, the screen-reader live region and the "Jump to the
latest" button. Tailwind only generates classes it finds by scanning `content`, and
`node_modules` is not scanned by default - so without this line those classes are simply
absent from your stylesheet.

```js
// tailwind.config.ts
content: [
  './app/**/*.{ts,tsx}',
  './components/**/*.{ts,tsx}',
  './node_modules/@shirahcan/ai-ui/dist/**/*.{js,cjs,mjs}',
],
```

**This is not a nicety.** Measured across two adopters on 2026-10-20: Portify's panel
rendered correctly *by coincidence*, because every class this package uses internally
already appeared somewhere else in that frontend. finance-suite had **zero** files using
`rounded-full`, `self-start` or `min-h-0` - and `min-h-0` is load-bearing. A flex child's
automatic minimum height is its content, so without it the message list refuses to shrink,
grows past its container and never scrolls. The symptom is a panel that looks broken and a
cause that lives in a config file nobody is looking at.

Tailwind 4 users: the equivalent is `@source "../node_modules/@shirahcan/ai-ui/dist";`.

### ✅ And since 1.4 it TELLS YOU when you have forgotten

Documenting this was not enough - it has bitten three adopters, because the failure is
invisible: a host that happens to use the same utilities elsewhere renders correctly BY
COINCIDENCE, and only a host that does not loses `min-h-0` and therefore its scrolling. So
`AssistantPanel` now probes one marker class on mount, in development only, once per page,
and `console.error`s the exact line you are missing for whichever Tailwind major you are on.

⚠ **It is not a shipped stylesheet, and that was a deliberate choice** (2026-10-23).
`calendar-ui` and `video-embed` each ship `dist/styles.css` with namespaced classes and need
no host scanning, so they look like the pattern to copy. Here it would mean adding Tailwind
and a CSS build to a tsup-only bundle, rewriting every component's class names, and changing
the appearance of a live panel - and it buys only the ability to run in a host with no
Tailwind, which no consumer in this estate is. Auto-importing a stylesheet from the entry
point is worse again: the CJS build exists so a product's jest can `require()` this package,
and a `.css` side-effect import breaks exactly that.

## One feedback control: `<AssistantFeedback>`

```tsx
<AssistantFeedback
  onSubmit={async ({ sentiment, reasonCode, reasonText }) => { /* your endpoint */ }}
  upIcon={<ThumbsUp />}
  downIcon={<ThumbsDown />}
  buttonClassName="..." chipClassName="..." chipSelectedClassName="..." submitClassName="..."
/>
```

⚠ **The reason CODES are a contract with two backends; the LABELS are settled here.** Two
products posted the same five codes to the same kind of analytics while asking the user in
different words - four of five labels differed - so a backlog grouped by code was grouping
answers to five differently worded questions. `ASSISTANT_FEEDBACK_REASONS` is exported so a
product can render the vocabulary elsewhere without restating it.

⚠ **The reasons reveal INLINE, not in a popover.** A popover needs a positioning library, and
a shared component that pulls in Radix makes itself unadoptable by a product that has none.

⚠ **It makes no request.** `onSubmit` is yours, because the endpoints differ (one product has
a guest variant). **Throw to report a failure** - a client that resolves on a refusal will
show the reader "Thanks for the feedback" for feedback that never landed.

## Asking for something, once: `<OnDemandAsk>`

```tsx
<OnDemandAsk
  askLabel="Ask Reeve to write the brief"
  busyLabel="Writing…"
  busy={busy}
  onAsk={() => void ask()}
  costNote="Optional, and it costs a model call. Everything it would describe is already on this page."
  refusal={refusal}
  attribution={provider ? `Written by ${provider}.` : null}
>
  {brief}
</OnDemandAsk>
```

⚠ **`refusal` and `error` are separate props, and only `error` is an alarm.** This is the
whole reason the component exists. "The spend cap is reached", "no provider is cleared to
read the ledger" and "Mira is not configured on this environment" all arrive as SUCCESSFUL
responses, and all of them leave the screen around them working. Rendered in red they read as
a broken product - which is what one real surface did for weeks, beside a form that still
worked perfectly.

⚠ **It never asks by itself.** No effect, no `url`: the product calls `onAsk` from a click.
A component that could fire on mount is one that will eventually be mounted somewhere nobody
is reading.

⚠ **The trigger is not a mode.** A surface that asks on OPEN rather than on a click (a
per-viewer cached day brief, say) renders its own control and uses the slots. Giving this a
`trigger="open"` would hand it the one decision that genuinely differs per surface, which is
how a shared component acquires a mode nobody can ever remove.

## A streamed turn

```tsx
const turn = useAssistantStream({
  url: '/api/proxy/assistant/chat/stream',
  cancelUrl: '/api/proxy/assistant/chat/stream/{id}',
  headers: () => ({ Authorization: `Bearer ${getAuthToken()}` }),
  // Only if your route speaks a different dialect:
  events: { discard: 'reset', done: 'message' },
});

await turn.ask({ message, conversation_id: id, page_context: ctx });

<AssistantMessage text={turn.state.text} streaming={turn.isBusy} theme={yourTheme} />
{turn.isBusy && <button onClick={turn.stop}>Stop</button>}
```

⚠ **`discard` is the event every consumer forgets, and it corrupts the answer.** The
waterfall can fail a rung **after** emitting tokens: the provider dies mid-sentence and the
next rung starts the answer over. A consumer that keeps appending shows two different
half-answers glued together, with nothing saying anything went wrong - worse than an error,
because it reads as finished prose. The hook resets the text, and that is the whole reason
it is worth sharing.

⚠ **Stop is three things in this order:** local state, so the UI stops and the user is
believed; abort the fetch, so this tab stops receiving; `DELETE` the stream, so the
**provider** stops generating and billing. Doing the DELETE first makes the user wait on a
round trip to be told their own click worked; skipping it stops the spinner and not the
money. The DELETE is `keepalive`, so a closing tab still stops the spend.

⚠ **A stream that ends without a terminal event DID NOT FINISH**, and `ask()` returns
`false`. Reporting it as success is how a user acts on half an answer: the paragraph simply
stops, and a truncated sentence reads as a complete one often enough to matter.

⚠ **The terminal event's text wins over the accumulated tokens.** A provider can emit
tokens that differ from its final answer (a repaired field, a trimmed ending), and showing
the accumulation leaves the user reading something the model did not finally say.

## The panel

One required prop, and you have a working streamed conversation:

```tsx
import { AssistantPanel } from '@shirahcan/ai-ui';

<AssistantPanel url="/api/proxy/assistant/chat/stream" />;
```

Add the cancel route and Stop stops the **provider**, not just the spinner:

```tsx
<AssistantPanel
  url="/api/proxy/assistant/chat/stream"
  cancelUrl="/api/proxy/assistant/chat/stream/{id}"
  headers={() => ({ Authorization: `Bearer ${token}` })}
  body={{ conversation_id: conversationId }}
/>;
```

### Controlled, for a panel that already has a history

A product that owns its own turn (a query-library mutation, its own persistence, its own
cache) keeps all of it and still gets the mechanics:

```tsx
<AssistantPanel
  messages={messages}
  busy={mutation.isPending}
  stage={stage}
  error={error}
  onSend={send}
  onStop={stopTurn}
  onRetry={retry}
  renderBubble={(message) => <MyBubble message={message} />}
/>;
```

In controlled mode `url` is unused. In uncontrolled mode it is required, and a panel given
neither renders a visible **"not configured"** notice rather than a Send button that quietly
swallows every question.

### Theming

Set the custom properties on any ancestor. Nothing to configure in JavaScript, and nothing
in this package imports a palette:

```css
.my-panel {
  --ai-surface: #ffffff;
  --ai-fg: #0f172a;
  --ai-muted: #64748b;
  --ai-border: #e2e8f0;
  --ai-accent: #4361ee;
  --ai-accent-fg: #ffffff;
  --ai-danger: #b91c1c;
  --ai-radius: 1.25rem;
  --ai-bubble-user-bg: #4361ee;
  --ai-bubble-user-fg: #ffffff;
  --ai-bubble-assistant-bg: transparent;
  --ai-bubble-assistant-fg: #0f172a;
}
```

The defaults are deliberately plain, so an unfinished adoption **looks** unfinished rather
than looking like a different product.

### ⚠ The scroll rule, because every panel gets it wrong

`scrollTo({ top: scrollHeight })` on every message change is the obvious implementation and
it is unusable: during a streamed answer it fires on a token cadence, so a reader who scrolls
up to re-read something is dragged back to the bottom several times a second. `useAutoscroll`
follows the stream **only while the reader is already at the bottom**, reports `isPinned` when
they are not, and offers them the way back instead of taking the decision from them.

## A bot check on a public panel (1.16)

A panel anybody on the internet can reach costs a provider call per turn, so it carries
Cloudflare Turnstile on the FIRST turn of a thread. The product writes no Turnstile code:

```tsx
const conversation = useAssistantConversation({
  sendUrl: '/api/proxy/assistant/public/chat',
  toPanelMessage,
  humanCheck: { siteKey: process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? '' },
});

<AssistantChat {...rest} humanCheck={conversation.humanCheck} />
```

* The token rides the first turn as `turnstile_token` (rename it with `field`), and never again.
* A question asked before the check passes is HELD and sends itself when it does. The panel says
  why, and tells the visitor to tick "Verify you are human" if Cloudflare asks.
* Tokens are single-use: one is spent the moment it is sent and a fresh challenge starts, so a
  Retry of a failed first turn waits for a new token instead of being refused.
* An empty `siteKey` turns the check off (local and dev, where the backend skips it too).
* `<HumanCheck>` is exported on its own for a form that is not a chat.

## Answers that finish later (1.19)

A slow tool (a big data list) can hand its work to the product's background job. ai-service
ends the turn with `final.deferred = [{ticket, label}]`; the product puts it on its message and
maps it in `toPanelMessage` (`deferred`), and marks the late answer with the ticket it
`resolves`. Give the hook the product's events route:

```ts
useAssistantConversation({
  ...,
  eventsUrl: (threadId, after) => `/api/assistant/conversations/${threadId}/events?after=${after}`,
});
```

While any ticket in the thread has no answer, the reply that started the work keeps a live cursor (no second "still working" bubble: the reply already says so, in the first person) and holds
ONE events line open (the product proxies ai-service's channel stream, behind its own auth).
The late message is inserted the moment the product publishes it. Nothing polls; the line
closes when nothing is waiting, and a reload derives the same state from the thread itself.

## When each message was said, and a list that scales (1.37)

Needs `@shirahcan/calendar-ui` >= 0.46 (peer): every time goes through its formatters and
`useDisplayTimezone`, so a chat time reads like a meeting time ("5:07 PM WAT") in the viewer's clock.

- **`PanelMessage.at`**: the ISO instant the SERVICE recorded. Copy your API's field in
  `toPanelMessage` (Portify: `at: m.created_at`). The hook stamps this device's clock only on the
  person's own question sent from this tab.
- **`extras.timeline`**: the time on each answer's action row (a tap, hover or focus shows "Asked
  5:07 PM WAT, answered 8 s later"), a quiet divider at each new day, "Still working, 2 min so far" on
  background work, and each turn's time in both exports. Off by default.
- **`threads`**: `groupByDay` (Pinned, Today, Yesterday, Previous 7 days, Older), `onSearch` +
  `search` (a debounced box; say `capped` when the service stopped at the newest 200), `onRename`
  and `onPin` (one kebab per row, Delete last and still confirmed), `hasMore` + `onLoadMore`.
- **`expandable`**: an Expand button for a large, viewport-bounded view (Escape returns).
- **`AssistantLauncher unread`**: a dot and "a new answer is waiting". Your product sets it, from
  `onAnswer` while its panel is closed.

Each control is drawn only when you supply its handler.

## Stop, without giving up your turn loop

`useTurnCancel` is the cancel discipline on its own, for a panel that keeps its own turn:

```tsx
const cancel = useTurnCancel({
  cancelUrl: '/api/proxy/assistant/chat/stream/{id}',
  headers: () => ({ Authorization: `Bearer ${token}` }),
  onStop: () => { setStreamingText(''); setStage(null); },
});

const controller = cancel.startTurn();      // 1. a fresh signal for this turn
// on the stream's open frame:
cancel.trackTurn(data.stream_id);           // 2. the id the server cancels by
// in a finally:
cancel.endTurn();

{cancel.isStoppable ? <StopButton onStop={cancel.stop} /> : null}
```

Stop is **three things in this order**, and the order is the point:

1. **local state**, on the same tick as the click, or the user presses it twice;
2. **abort the fetch**, so this tab stops receiving;
3. **DELETE the stream**, so the provider stops generating - and stops billing.

Skip (3) and the spinner stops while the money does not.

## The Markdown map

```tsx
<ReactMarkdown remarkPlugins={assistantRemarkPlugins} components={assistantMarkdownComponents(theme)}>
  {text}
</ReactMarkdown>
```

⚠ **This exists because Portify had the same map in two places and both were wrong in the
same ways** - which is how a duplicated fact fails: you fix it in one copy. The two had
already drifted (one set `cursor-pointer` on links, the other did not), and both were
missing the two things reported from production:

- **Tables rendered as raw pipes.** `react-markdown` does not parse GFM tables without
  `remark-gfm`, so a knowledge entry containing a table arrived as
  `| | what it is for | |---|---| | **Portify** | ...`. The easiest plugin to leave out,
  because everything else works without it.
- **Headings rendered as body text.** They *were* real `<h2>` elements, but Tailwind's
  preflight resets heading size and weight to the surrounding text, so a section title
  looked like a stray sentence.

Three things the map does that are security rather than style:

- `h1`/`h2` become `h3`/`h4` **elements**. A chat panel sits inside a page that already has
  a title; a second `h1` from an answer is a real accessibility defect.
- External links get `noopener noreferrer`. An answer can contain a link found on the open
  web (a research citation), and `target=_blank` without it hands that page a handle on
  this one.
- **Images are dropped**, keeping the alt text. A Markdown image whose URL came from the
  open web makes the viewer's browser fetch a third-party resource, leaking that they read
  this answer to whoever wrote the page it was found on.

The classes are **yours**. A package shipping Portify's `#4361EE` would be unusable by
MployNow without a fork.

## A grounded answer

Not every assistant streams prose. An answer whose SAFETY lives in its structure - a figure
out of a ledger kept apart from a statement about a regulation - must not be flattened into
one paragraph, and `GroundedAnswer` is the surface for it.

```tsx
<GroundedAnswer
  caveats={answer.could_not_verify}
  sections={[
    { label: 'What the books say', body: answer.what_the_books_say },
    { label: 'What the rule says', body: answer.what_the_rule_says,
      note: 'What the regulation requires. Not a verdict on this file.' },
  ]}
  citations={answer.facts_used}
  refusal={answer.answered ? null : answer.refusal}
  attribution={<>Written by {answer.provider}.</>}
/>
```

⚠ **The caveats render above the answer.** A caveat printed under a figure is read once the
figure has already been believed. The tests assert the ORDER by position, because a test
for presence passes while the defect is live.

⚠ **A refusal is an answer, and carries no `role="alert"`.** "The books do not contain
that", "the spend cap is reached", "no provider has been cleared to read this" all arrive as
successful responses. An alert role makes a deliberate, correct silence read as a broken
screen.

⚠ **Two parts stay two elements.** There is no prop that merges them. The reason the
consumer keeps them in separate fields is that asking a model to hold them apart inside one
paragraph is a request, not a control.

⚠ **It names no product noun.** The labels are yours, so a second consumer needs no fork.

It pairs with `AssistantPanel` in controlled mode: keep the rows as pure data, hold the
structured answers in a map beside them, and render one in `renderBubble`. That is how
finance-suite's Reeve - which does not stream at all - runs on the same panel as Porter.

## The confirm card

```tsx
<ConfirmCard
  title="Send 3 service options to Maria Garcia"
  confirmLabel="Send 3 options to Maria Garcia"
  outcome={card.outcome}
  onConfirm={run}
  onCancel={dismiss}
>
  Spousal Sponsorship · $4,200 · due on acceptance
</ConfirmCard>
```

⚠ **The label is the real verb, never "Confirm".** "Send 3 options to Maria Garcia" is a
sentence somebody can refuse; "Confirm" is a button people press to make a dialog go away.
The prop is required for that reason.

⚠ **A cancelled card must not later read as done.** Portify shipped exactly that: cancel
and success were stored as one "completed" mark, so a re-mounted card said "Done." about an
action that never ran. `outcome` has three states and they are not interchangeable.

## The rich text editor: `@shirahcan/ai-ui/editor` (1.62)

One editor for every product and every shared screen that writes formatted text (moved from Portify, owner
2026-11-16). TipTap is an optional peer: install `@tiptap/core`, `@tiptap/pm`, `@tiptap/react`,
`@tiptap/starter-kit`, `@tiptap/extension-placeholder`, `@tiptap/extension-image` and `@tiptap/extension-table`
only if you import this entry.

```tsx
import { RichTextEditor } from '@shirahcan/ai-ui/editor';

<RichTextEditor value={html} onChange={setHtml} controls={['format', 'headings', 'lists', 'link']} />
<RichTextEditor variant="email" value={body} onChange={setBody} controls={['format', 'lists', 'link', 'table', 'blocks']} />
```

* `variant="email"` writes semantic HTML with no `class` and no `style` (styled at send time), and links with no
  `target` / `rel`. Run `canonicaliseEmailBody()` on it before storing.
* `controls` must match what the server keeps: a control whose output is stripped on save is silent data loss.
* A product with its own format passes `extensions={(placeholder) => [...basicEditorExtensions({ placeholder }), MyNode]}`
  and its buttons through `formatTools={(editor, disabled) => <ToolbarButton ... />}`, never a fork.
* Use the SAME `basicEditorExtensions()` / `emailEditorExtensions()` in your round-trip tests: TipTap silently drops
  any node it has no extension for, so only the real list proves a stored document survives an edit.
* ⚠ Never wrap it in a `<label>` (a click becomes Bold). The link prompt is a bar inside the editor, so it works
  inside your own modals.
* Colours: `--ai-editor-border`, `--ai-editor-bg`, `--ai-editor-toolbar`, `--ai-editor-hover`, `--ai-editor-active`,
  `--ai-editor-fg`, `--ai-editor-muted`, plus `--ai-accent` / `--ai-accent-fg` for the Save link button. Each falls
  back to a finished grey-and-white editor.

## A document in the reader's language: `@shirahcan/ai-ui/documents` (1.182)

"This document is in French. View in English...": the likely language first, the document's own never offered, the
original one press away, and ways to set right what was detected or translated. Pairs with ai-client's `TranslatedViews`
(1.107), whose `state()` it draws unchanged.

```tsx
import { TranslatedDocument } from '@shirahcan/ai-ui/documents';

const api = useMemo(() => translatedDocumentApi(paths, requests), [doc.id]);   // ⚠ memoised: a new object asks the server again
<TranslatedDocument api={api} fileName={doc.name} notice="Not a certified translation: ..." onError={reportError} />
```

* The product brings its routes (`TranslatedDocumentApi`) and the box: a dialog, a page, a side panel.
* ⚠ AI runs only when the reader presses something. A language picked in the list waits for its button.
* With none of the reader's languages left (an English reader, an English document) only the list is offered (1.184).
* The pages are drawn by `DocumentView` (below), on every browser and phone (1.196).
* A reader who may not change the words everyone else reads (a client): leave `passages` and `correctPassage` out of the
  api. They read, set the document's language right and report a problem; "Correct a passage" is not drawn (1.185).
* ⚠ It always says the translation is a working one; `notice` says what it may not be used for.
* Set `--ai-accent` on a parent for the product's colour.
* `openIn="en"` (1.200) opens the document in that language with no press, the original showing meanwhile. ⚠ Opening it
  is then what pays for the translation: use it only where readers expect their own language first.
* `locale="fr"` (1.199) puts the viewer's own words, and the languages' names, in French; `DocumentView` takes it too. A
  product that already knows its reader's language can set `DocumentLocaleContext` once instead.
* `translatedDocumentApi({ translation, original }, { json, file }, mayReword)` (1.199) is the api for a product that
  mounts ai-client's `TranslatedViewRoutes`: bring only how it calls its own server.
* `file(url, toLookAt)` (1.205): `toLookAt` is true for the original on screen. Send `X-View-As: pdf` then, on a route with
  ai-client's `ViewAsPdf`, and a Word file is read in the page; Download still saves the Word file.

### What was read out of a document (1.201.0)

```tsx
import { DocumentFacts, documentFactsApi } from '@shirahcan/ai-ui/documents';

const api = useMemo(() => documentFactsApi(`/documents/${id}/facts`, { json }), [id]);   // ai-client's DocumentFactRoutes
<DocumentFacts api={api} labels={{ expiry_date: 'Valid until' }} onShowPage={goTo} onChanged={refresh} onError={reportError} />
```

* Each fact with its page and the words it came from. The ones to hold against the document come first, marked "Check this".
* One press says it is right; a person can also give the right value, or say the document has none. Opening it runs no AI.
* A fact that was not found says so. English and French, like the rest of the viewer.

### Notes on a page (1.207.0)

`<DocumentNotes file={blob} name="letter.pdf" api={documentNotesApi('/documents/7/notes', { json })} />` ("Download with the notes" since 1.209.0, where the server says `copy`; "Draft it for me" since 1.216.0, where it says `drafts`; the team's actions on a note behind one kebab since 1.218.0): the document with notes
on its pages and the list beside it. Press a spot or draw a box (mouse, finger or keyboard), write, send, answer, mark done. On
ai-client's `DocumentNoteRoutes` (1.121.0). The file is never changed; a note is the team's (dashed) until it is sent. Give it a
height; `labels` overrides any word. `DocumentView` itself takes `over(page)` for a layer of your own.

## Look at any file: `DocumentView`, in `@shirahcan/ai-ui/documents` (1.196)

⚠ Never hand a PDF to a browser tab or an iframe as a "preview": a browser set to download PDFs, or with no PDF viewer
(Android), SAVES it. This draws the pages itself (PDF.js), plus pictures, text and recordings, with zoom and a download.

```tsx
import { DocumentView, providePdfLibrary } from '@shirahcan/ai-ui/documents';

providePdfLibrary(async () => {                     // once, at module scope; loaded when the first PDF is shown
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
  return { open: (data) => pdfjs.getDocument({ data, cMapUrl: '/pdfjs/cmaps/', cMapPacked: true, standardFontDataUrl: '/pdfjs/standard_fonts/', wasmUrl: '/pdfjs/wasm/' }) };
});

<div className="flex h-[70vh] flex-col"><DocumentView file={blob} name={doc.name} onDownload={save} /></div>
```

* The box needs a height: the pages scroll inside it. Pages are drawn as they come near the screen.
* The product serves PDF.js's `cmaps`, `standard_fonts` and `wasm` (scans in JPEG 2000 are blank without it).
* Ask the server for an Office file as pages first (ai-client `ViewAsPdf`); one that arrives unconverted is offered as a
  download. So is a dynamic Adobe form, a locked file and a damaged one, each with its reason. HTML is never run.
* `drawForms` (1.227) draws those Adobe-only forms (IRCC's IMM forms) with their answers, to look at only: "Preview, not
  for filing" is always across the page, no script of the form runs, and barcodes are never there. The product's library
  gives `forms: { open, draw }`: `open` is `getDocument({ ..., enableXfa: true })`, `draw(page, box)` is PDF.js's
  `XfaLayer.render` of `page.getXfa()` at scale 1. A form that will not draw falls back to "open it in Adobe Reader".
* `FormSheet` (1.228) is one such page by itself, for a screen that marks the form's boxes: `<FormSheet page form scale
  onDrawn={(sheet) => ...} />` in a box with `position: relative` and the page's size.
* Without a library a PDF falls back to the browser's own viewer.
* `page={3} mark={['Queen Street']}` opens a PDF at that page with the words marked. A scan opens there, unmarked.

## What changed between two versions: `CompareTool`, `CompareView`, in `@shirahcan/ai-ui/documents` (1.203)

Pairs with ai-client's `CompareRoutes` (1.119). `requests` is how you talk to your API: `json`, `file` and `upload`.

```tsx
// Two files the person brings: choosing, sending, waiting, reading. Keep `id` in the address, and they can come back.
<CompareTool path="/ai/compare" requests={requests} current={id} onCurrent={setId} onError={report} locale="fr" />

// Two documents you hold, chosen from your list, oldest first (1.204). `start` is your own route: it checks both.
<CompareKept documents={[{ id, name: 'Service agreement', about: 'Signed 3 March 2026' }, ...]} start={(before, after, language) => post(...)}
  path="/ai/compare" requests={requests} current={id} onCurrent={setId} onError={report} />

// The result alone, from an id you already have.
const api = useMemo(() => comparisonApi('/ai/compare', id, requests), [id]);   // keep its identity
<CompareView api={api} onError={report} labels={{ before: 'What you sent', after: 'What came back' }} />
```

* Side by side with every change marked where there is room (860px); a list on a phone, with "Show on the page".
* Polls until it is ready. A dropped answer is asked again; a refusal is said, with "Try again".
* ⚠ "Nothing changed" is only said when every page of both was read. Pages nobody could read are named.
* To lay a page out yourself (1.235): `useComparison(api)` follows it, `ComparePane` draws one version's pages with its changes marked and brings the one you give it as `at` on screen, `wordsThatDiffer` marks the words of a change, `pageList` says the pages nobody could read.
* English and French; every word is in `COMPARE_LABELS`, to be said your own way. Needs `providePdfLibrary`; without it only the list is shown.
* `PdfPages` now takes `over(page)`, drawn on top of a page: place it in percentages and any zoom lines up.

## Put pages together: `PageTools`, in `@shirahcan/ai-ui/documents`

Bring PDFs and photos, see every page, then join, split, reorder, turn, leave out or make smaller. A photo of a paper is
cut to the paper and straightened on the way in. The whole screen, its keyboard and its phone layout are here.

```tsx
// Laravel: PageToolRoutes::mount() inside your signed-in group (ai-client 1.116). `post` and `get` answer the `data`.
const api = pageToolsApi({ post, get, blob }, 'v1/ai/page-tools');
<PageTools api={api} sizes={[{ label: 'Up to 4 MB', bytes: 4 * 1024 * 1024 }]} actionsFor={(made) => <AddToCase made={made} />} onError={report} />
```

`most={{ files: 10, mb: 5 }}` (1.231) takes fewer or smaller files than ai-service does, and says so. Refuse more on the server too.

* Needs `providePdfLibrary` (above). `onError` is for your log or assistant: the screen has already told the person.
* `made.run` and `made.output` let your own server take the file: `documents()->pagesFile($run, $output)`.
* ⚠ Nothing somebody brought is changed, and a photo can always be used as it is.
* `start={[file]}` opens it with a file you hold (1.208), `startName` names what is made of it (1.213). To know which of YOUR
  files are inside a PDF, wrap `api.make`: its fourth argument is each file as you gave it (a cleaned photo is a new file).

**Several papers in one scan** (1.208): give it `sort` and it offers "Sort into documents". Each paper is found and named, and
the arrangement is filled in for the person to check: one Undo takes it back, unsure ones say so, blank pages can be left out.

```tsx
// Laravel: ScanSortingRoutes::mount() (ai-client 1.124). It asks a model, so it has a mount, and may have a switch, of its own.
<PageTools api={api} sort={scanSortApi({ post, get }, 'v1/ai/sort-scan')} />
// You wait for certain papers: start it at your own route. `made.match` then says which of them a finished PDF is.
scanSortApi({ post, get }, 'v1/ai/sort-scan', `v1/cases/${id}/sort-scan`)
```

* Words: `SORT_SCAN_LABELS.en` and `.fr`, through `sortLabels`. ⚠ Memoise the api.

**Loose pages in the wrong order** (1.217): give it `order` and "Put these in order" stands in the toolbar once there are two
pages. Pages move only inside the document the person has them in; one Undo puts them back, and what was hard to tell says so.

```tsx
// Laravel: PageOrderingRoutes::mount() (ai-client 1.129). It asks a model, so it has a mount of its own.
<PageTools api={api} order={pageOrderApi({ post, get }, 'v1/ai/order-pages')} />
```

* Words: `ORDER_PAGES_LABELS.en` and `.fr`, through `orderLabels`. Up to 60 pages at a time.

**One letter for many people** (1.220, ai-client 1.132.1 `BulkLetterRoutes`): the steps of it, each on its own, so your wizard holds them.

```tsx
const api = useMemo(() => bulkLetterApi(`/cases/${id}/letters-to-many`, { json, form, blob }), [id]);   // ⚠ memoised
const work = useBulkLetter(api, letterId);                       // saves as they work, polls while a sheet is read or letters go out
if (isBulkDraft(work.letter)) <BulkPeople letter={work.letter} work={work} />   // then BulkMatch, BulkCheck (takes `api`), BulkSigning, BulkReview
else <BulkResults letter={work.letter} work={work} onOpen={openTheirDocument} />
```

* `await work.settled()` before the next step or Send: a box saves when it is left, which is the same press as "Next".
* Send with `work.send(bulkGoing(letter).length)`: the server refuses when that is no longer the number. Words: `labels`, over `BULK_LETTER_LABELS`.
* A refusal's `missing` (blank id => words) is shown beside its blank when your `json` puts it on the Error it throws.

**Putting the PDFs somewhere** (1.212): `places={{ list, put }}` gives every finished PDF a list of the product's places, an
"Add" and one "Add all". A document sorted to a place by name starts on it, once. `put(made, place)` files it on your server and
rejects with words for the person. `waiting: false` lists a place under "Already has a file". Words: `PDF_PLACES_LABELS`.

### A document translated by a person (1.214)

Over ai-client's `Laravel\TranslationPacks` (1.127). Our translation is only a draft for the translator; theirs counts.

- `<GetTranslated api={getTranslatedApi('/documents/7/translation', { json, blob })} onOpen={(file, name) => ...} setUp={<a ...>} />`:
  who to ask, where it stands, what came back, accept it or ask for a change. `setUp` is shown while no rule is set.
  `beforeSending={(email) => ...}` (1.232) draws who is written to, and the email itself, above each button that writes.
- `<TranslatorPage api={translatorApi(`${API}/translate-for/${token}`)} />`: the page behind the emailed link, no account: a
  code, the document and the draft, who they are, their file, their signed declaration. ⚠ Memoise both `api`s.
- What cannot be left empty carries a star, with "* Required" above it (1.233; the word is `needed`).


`<DocumentQualityNote quality={notes[ref]} onSendAgain={...} />` draws what ai-client's `DocumentQualities::notes()` says
beside an upload: hard to read, on which page, and why. ⚠ It advises. Never make somebody answer it to go on.

**Every upload in the product at once** (1.222, ai-client 1.134 `CheckUploads`), with nothing to write for each screen:

```tsx
// where every request goes through (an axios response interceptor, say)
receiveUploadChecks(response.headers[UPLOAD_CHECKS_HEADER], filesIn(response.config.data));
// once, at the root
// `person` (1.226): who is signed in, nothing for nobody. A note is only for the person who sent the file, so a sign-out or
// an account switch on the same tab says nothing about it. Sent before an account exists: theirs once they sign in
<UploadCheckNotes person={user?.id} read={(passes) => post('ai/upload-checks', { passes }).then((r) => r.data.data.notes)} />
// and beside a file, where there is room for it; the corner then stays quiet about that one
<UploadCheckNote fileName={file.name} onSendAgain={() => picker.click()} />
// when a file is replaced or removed (1.223), or the corner goes on about the one that is gone
forgetUploadCheck(file.name);
// kept with the document (1.224, ai-client 1.138 `notesOnStored`): said on any device, and to whoever reads it
<UploadCheckNote fileName={doc.file_name} quality={doc.readability} documentId={doc.id} reviewer={!isMine} />
```

⚠ Call `forgetUploadCheck` only after the new file is in: if it fails to arrive, the old file is still the one held.

## The same file sent twice: `SameFileNote`, in `@shirahcan/ai-ui/documents` (1.210)

One quiet line under a file: "The same file is also under “Bank statement”." It never blocks. Pairs with ai-client's
`DocumentFingerprints` (1.125), which finds the twins; the product names them, and only those the reader may open.

```tsx
<SameFileNote places={[{ label: 'Bank statement' }, { label: 'Proof of funds', list: 'Documents for Sam' }]} />
```

* `here: true` for a twin in the same place ("This file is here more than once"). No places: nothing is drawn.
* `fileName` names the file, where the note is not right under it. `labels` replaces any sentence with your own.

## Searching inside documents: `DocumentSearch`, in `@shirahcan/ai-ui/documents`

"Which document has the employer's address?" A box, and what was found: the document, the page, the words around it.
Pairs with ai-client's `DocumentSearchAnswers`; the product's route names the files this reader may open.

```tsx
const api = useMemo(() => documentSearchApi(`/api/v1/cases/${id}/documents/search`, { json }), [id]);
<DocumentSearch api={api} onOpen={(doc, at) => show(doc.ref, at?.page, at?.words)} onError={report} />
```

* Open the result with `DocumentView`'s `page` and `mark`. `at` is null when only the file's name matched.
* The first search of a document reads it, and says how many are left. What could not be read is listed.
* `onActive` tells the page to put its own list aside. `labels` replaces any word; `locale="fr"` is built in.

## Any document, filled in and signed: `@shirahcan/ai-ui/fillable` (1.190)

Headless: behaviour, rules and accessibility; the product draws everything. Pairs with ai-client's `Laravel\Fillable`
(1.108). Positions are points on the page, drawn as percentages, so any picture size and zoom line up.

```tsx
const e = useLayoutEditor({ pages, roles, blanks });          // checking what the AI read
<div {...e.pageProps(0)} style={{ position: 'relative', aspectRatio: `${pages[0].width} / ${pages[0].height}` }}>
  <img src={pagePicture} alt="" draggable={false} />
  {e.layout.blanks.map((b) => <div key={b.id} {...e.blankProps(b.id)}><i {...e.handleProps(b.id, 'se')} /></div>)}
</div>

const f = useFiller({ blanks, role: 'client', answers, suggested, api: { save, finish }, onError });   // one person's part
f.asked.map((b) => <input {...f.inputProps(b)} style={placed(b, pages[b.page])} />);                    // tickProps for a tick box
const pad = useSignaturePad();                                 // <canvas {...pad.canvasProps} />, then f.set(id, pad.take())
```

* Editor: drag, corners, draw (`setTool`), arrows (Shift: ten points, Alt: resize), Delete, undo and redo. `toPlace` is
  what only the AI saw; ask about each before saving.
* A second look by AI (1.191; ai-client `reviseFillable`): list its `changes` with their `why`, then `e.accept(chosen,
  proposal.roles)` for the ones a person said yes to, all in ONE call (some repeat one another). One step to undo. ⚠ Never accept them for the person.
* `same_as` (1.192): a name printed ten times is asked once. The editor keeps repeats with their first one; the filler
  leaves them out of `asked`. ⚠ Draw a blank's answer with `f.answerOf(id)`, never `f.answers[id]`, or repeats stay empty.
* A place the AI judged not to be a blank (`ignored`) comes back with `e.add(b.type, b.page, b.rect, { label })`.
* Filler: saves as they go, keeps everything when a save fails (`retry`), and `finish()` saves first and refuses while
  something is missing. `goToMissing()` is the "Next" button.
* ⚠ Keep room for `problem()` text at all times. A message that appears when a box is pressed pushes the box away from
  under the finger, and the press is lost.
* ⚠ On a phone a printed line is a few pixels tall: draw the page to look at, and the answer in a field of its own.
* ⚠ Offer a typed signature (`{ typed: name }`) beside the pad, for whoever cannot draw.
* `rules.ts` is the browser's copy of ai-client's `AnswerSheet`. Both run `tests/fixtures/fillable-rules.json`: change
  that file in both packages together.

### Logos and pictures on it (1.234; ai-client 1.153)

```tsx
const e = usePictureEditor(pages, { pictures, removed });     // a step or a tool of its own, beside useLayoutEditor
<div {...e.pageProps(n)} style={{ ...e.pageProps(n).style, position: 'relative' }}>
  {e.on(n).map((p) => (
    <div key={p.id} {...e.pictureProps(p.id, n)}><img src={url(p.ref)} alt="" draggable={false} style={{ width: '100%', height: '100%' }} />
      <i {...e.handleProps(p.id, 'se', n)} /></div>))}
</div>
e.add(file); e.setWidth(id, points); e.align(id, 'centre'); e.update(id, { on: 'every' }); e.exchange(found, better); e.takeOff(found);
```

* `file` is what your server stored after `tidyPicture()` or `takePicture()`: `{ ref, sha256, name, width, height }`.
* It never stretches. `looksSoft(p)` says it would print soft: offer a better copy, never forbid it.
* A slider: `hold()` when it is taken, `letGo()` when it is let go, so its whole way is one step to undo.
* `setBoxing(true)` lets somebody draw a box round a logo on the page; send `box` to `takePicture()`.
* ⚠ Show the page picture WITHOUT the pictures under this (`FillableVersion::base()`), and the finished pages in the review.
* ⚠ `pageProps` carries a `style` while a box is drawn: spread it first and merge yours.
* A `photo` blank: `usePhotoFrame(photo, shape)` fits it to the box; the answer is `{ ref, name, sha256, crop }`.

## The video player: `@shirahcan/ai-ui/player` (1.181)

One player for every demo, how-to and other video a product shows: play, seek, skip ten seconds, volume, captions with a
size, speed, resolution (the device it was recorded on), full screen, and a keyboard (Space or K, arrows, J / L, M, C, F, 0 to 9). Its own entry, so a client's page
does not load the walk runner in `/qa`.

```tsx
import { VideoPlayer } from '@shirahcan/ai-ui/player';

<div style={{ aspectRatio: '1440 / 900' }}>
  <VideoPlayer src={video.url} label="The how-to video, made on a desktop" captionsVtt={video.captions_vtt}
    durationHint={video.duration_seconds} errorHint="Reload the page to get a fresh link." />
</div>
```

* It fills its parent. Give the parent the shape.
* ⚠ Pass `durationHint` for anything recorded in a browser: a MediaRecorder WebM does not know its own length.
* ⚠ The server must answer Range requests, or nobody can seek.
* Captions, their size, speed and volume are kept per `storageKey` (one per product) for the viewer's next video. Mute
  is not kept: a video that opens silent looks broken.
* The same video recorded on several devices: pass `resolutions` (`{ value, name: 'Phone', detail: '390 × 844' }`),
  `resolution` and `onResolution`, and answer with that version's `src`, captions, length and shape. The viewer picks one
  in the settings and it goes on from the same place. Give the page no device buttons of its own.
* ⚠ Never key the player by its `src`, and keep the same boxes round it for every shape: a player that is built again
  leaves full screen.
* An opening and an ending (1.181): pass `opening` / `ending` (`{ duration, audioSrc?, render(clock) }`) and the player
  plays them round the video as one thing to watch, with one length and one seek bar. They are drawn live and never
  recorded. `render` fills the player at any size; write its motion as CSS and hand the clock to `useSceneTimeline`, which
  pauses, speeds up and seeks it. Its words belong in the scene itself: it is its own caption.
* The same scenes in a live demo: a `say` step whose args carry `scene`, and `WalkAdapter.demoScene` to draw it.
* Full screen is the whole player, controls and captions included, and turns a phone on its side for a wide video where
  the phone allows it. An iPhone lets only the bare video fill the screen, so there it is Apple's player, with its own
  captions, and the resolution is chosen before or after.
* Colour: `--ai-player-accent`, else `--ai-accent`, else white.

## Testing

`readSseFrames` and `parseFrame` are exported because the three lessons in them are the
ones that work perfectly on localhost and corrupt in production, and they deserve direct
tests in a consuming product too:

1. `decode(value, { stream: true })` - a multi-byte character routinely straddles a chunk
   boundary, and per-chunk decoding turns every accented name into a replacement character.
2. Frames split across chunks - `data: {"te` and `xt":"hi"}` arrive separately under any
   real network.
3. `\r\n` happens - some proxies rewrite line endings, and a `\n\n`-only parser then waits
   for a boundary that has already gone past.

```bash
npm test
```
