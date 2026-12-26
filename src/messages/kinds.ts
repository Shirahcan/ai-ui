import type { AssistantAssist } from './AssistConfirm';

/**
 * The message kinds ai-service emits, as a contract this package can render.
 *
 * ⚠ THIS IS THE ESTATE'S CONTRACT, NOT ONE PRODUCT'S. Every product in the
 * estate gets its answers from the same service, so `kind` and the `meta` keys
 * under it are already the same words in all of them - `action_module`,
 * `module_id`, `draft_body`, `can_refine`. What differed was only that one
 * product had written a renderer for them and the others had not. Porter's
 * bubble carried eleven of these branches; Mira's carried none, so a confirm
 * card or a data table that ai-service sent to MployNow arrived as the raw
 * sentence above it and the structured half was silently dropped.
 *
 * ⚠ SO THE PACKAGE PARSES THE SERVICE'S OWN NAMES, AND A PRODUCT MAPS NOTHING.
 * The alternative - a neutral block union each product translates into - reads
 * tidier and costs every adopter a mapping layer that can drift from the service
 * on its own. Speaking the contract directly is what makes adoption a theme and
 * a handler object.
 *
 * ⚠ EVERY READ IS DEFENSIVE, because this is a wire format. A kind this build
 * does not know, or a meta bag missing the field its kind promises, renders as
 * the message's prose rather than throwing - an older frontend meeting a newer
 * service must degrade to the sentence, never to a blank bubble.
 */

export type AssistantMessageKind =
  /** Ordinary prose. The default for anything unrecognised. */
  | 'text'
  /** One or more call-to-action links under the answer. */
  | 'action_cta'
  /** A button that opens an action, in a modal or on its own page. */
  | 'action_launch'
  /** A do-prompt awaiting an explicit yes. Drawn as the shared confirm card. */
  | 'action_confirm'
  /** An action's form, embedded in the thread. */
  | 'action_module'
  /** An invitation to start an intake from what was just said. */
  | 'intake_cta'
  /** Structured rows the assistant read, drawn as a table. */
  | 'data_table'
  | 'data_tables'
  /** A long-running research task was queued. */
  | 'research_dispatched'
  /** A finished research answer with its sources. */
  | 'research'
  /** A request for the reader's consent before reading something. */
  | 'it_snapshot_request'
  /**
   * An answer built ONLY from facts the product gathered first: what could not be
   * verified, the labelled sections, the lines it leaned on, or a refusal. Reeve's
   * shape. Drawn with `<GroundedAnswer>` inside the shared panel, so a product
   * that grounds its answers does not need a page of its own to show them.
   */
  | 'grounded_answer'
  /**
   * A CHANGE the assistant previewed for a privileged user (an admin edit, a step reopened, an
   * email resent): exactly what will change, before -> after, and a REQUIRED reason picked from
   * options or written. Nothing runs until the reader confirms; the product's handler runs it.
   */
  | 'operation_confirm'
  /**
   * A saved task the assistant offers to do in the reader's own tab: the changes it will ask about, the buttons the
   * reader presses themselves, and the details it needs. Confirming starts it; the product's tab runtime does it.
   */
  | 'assist_confirm'
  /**
   * 1.172.0: a file the assistant is making (anonymized copy, translation, edited document, letter). Meta: `job`,
   * `id`, `filename`, `message`. Drawn as `<FileResultCard>`, which follows the job through the product's handlers.
   */
  | 'file_result';

/** A link the assistant offers after an answer. */
export interface AssistantCta {
  label: string;
  /**
   * Where it goes.
   *
   * ⚠ THE SERVICE CALLS IT `link` IN SOME KINDS AND `href` IN OTHERS, and
   * `readCtas` normalises both into `href`. A product reading the raw bag would
   * have to know which kind uses which, and the one that guessed wrong would
   * render a CTA that goes nowhere.
   */
  href?: string;
  /** An action id, when the CTA runs something rather than navigating. */
  action?: string;
  description?: string;
}

/** One column of a rendered table. */
export interface AssistantTableColumn {
  key: string;
  label: string;
  /**
   * Right-aligns the cell, for money and counts.
   *
   * ⚠ DERIVED FROM THE SERVICE'S `type`/`format` WHEN IT IS NOT SET. ai-service
   * describes a column as `number`, `currency` or `integer`; a product should not
   * have to translate that into an alignment, and two products translating it
   * separately is how one ends up with left-aligned money.
   */
  numeric?: boolean;
  /** The service's own word for the column: number, currency, date, text. */
  type?: string;
  format?: string;
}

/**
 * A table the assistant read, ready to draw.
 *
 * ⚠ THIS IS PORTER'S `PorterTargetResult` SHAPE, PROMOTED (P18g), down to
 * `status` and `notes`. A query can come back UNAVAILABLE - the source was
 * unreachable, or the reader may not see it - and a table that renders that as
 * "no rows" tells somebody their data is gone. The whole point of carrying the
 * status is that the two are different answers.
 */
export interface AssistantTable {
  id?: string;
  /** What the rows ARE: cases, candidates, invoices. */
  entity?: string;
  title?: string;
  columns: AssistantTableColumn[];
  rows: Array<Record<string, string | number | null>>;
  /** How many exist, when `rows` is only the first page of them. */
  total?: number;
  /** ⚠ `unavailable` is not "empty". Defaults to `ok` when the service omits it. */
  status?: 'ok' | 'unavailable';
  /** What the reader needs to know before acting: a caveat, an omission. */
  notes?: string[];
  /** The assistant's own sentence about what it looked for. */
  interpretation?: string;
  /** A product route the reader can open to see the whole record. */
  href?: string;
}

/** A source a research answer was built from. */
export interface AssistantSource {
  title: string;
  url?: string;
  publisher?: string;
}

/** `meta` as this package reads it. Every field optional: it is a wire format. */
export interface AssistantMeta {
  cta?: AssistantCta | AssistantCta[];
  module_id?: string;
  action_id?: string;
  presentation?: 'modal' | 'page';
  launch_label?: string;
  launch_intro?: string;
  draft_body?: string;
  draft_message_action_id?: string;
  params?: Record<string, unknown>;
  context?: Record<string, unknown>;
  timezone?: string | null;
  can_refine?: boolean;
  can_explain?: boolean;
  confirm_label?: string;
  seed_text?: string;
  intake_intro?: string;
  result?: AssistantTable | AssistantTable[];
  notes?: string;
  narrated?: boolean;
  research_task_id?: string;
  research_topic?: string;
  research_href?: string;
  sources?: AssistantSource[];
  it_question?: string;
  module_launch?: { module_id: string; label?: string; draft_body?: string } | null;
  grounded?: AssistantGrounded;
  /** `file_result` (1.172.0): which job, its id, the file's name and the assistant's line. */
  job?: string;
  id?: string;
  filename?: string;
  message?: string;
}

/**
 * The structured half of a `grounded_answer`.
 *
 * ⚠ A REFUSAL IS AN ANSWER, NOT AN ERROR. When `refusal` is set the sections are not
 * drawn: an assistant that says "the books do not contain this" must not also show a
 * half-filled section beside it that reads like an estimate.
 */
export interface AssistantGrounded {
  caveats?: string[];
  caveats_label?: string;
  sections?: Array<{ label: string; body?: string | null; note?: string }>;
  citations?: string[];
  citations_label?: string;
  refusal?: string | null;
  attribution?: string | null;
}

/** A plain object, or null for anything else a wire format might send. */
function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** A non-empty trimmed string, or null. Never the empty string. */
export function readString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();

  return trimmed === '' ? null : trimmed;
}

/**
 * The kind this message should be drawn as.
 *
 * ⚠ AN UNKNOWN KIND IS `text`, NOT AN ERROR. ai-service ships ahead of the
 * frontends that read it; a kind added there next month must render as the
 * sentence the service also sent, not as an empty bubble or a thrown render.
 */
export function readKind(value: unknown): AssistantMessageKind {
  const known: AssistantMessageKind[] = [
    'action_cta',
    'action_launch',
    'action_confirm',
    'action_module',
    'intake_cta',
    'data_table',
    'data_tables',
    'research_dispatched',
    'research',
    'it_snapshot_request',
    'grounded_answer',
    'operation_confirm',
    'assist_confirm',
    'file_result',
  ];
  const kind = readString(value);

  return known.find((k) => k === kind) ?? 'text';
}

/** `meta`, with anything that is not an object read as empty. */
export function readMeta(value: unknown): AssistantMeta {
  return (record(value) ?? {}) as AssistantMeta;
}

/** Every CTA on a message, whether the service sent one or a list. */
export function readCtas(meta: AssistantMeta): AssistantCta[] {
  const raw = meta.cta;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];

  return list
    .filter((cta): cta is AssistantCta => readString(cta?.label) !== null)
    .map((cta) => ({
      ...cta,
      href: cta.href ?? (cta as { link?: string }).link,
    }));
}

/**
 * Every table on a message.
 *
 * ⚠ `data_table` AND `data_tables` ARE THE SAME SHAPE, singular or plural, and
 * a reader should never be able to tell which one the service chose. Porter's
 * bubble handled both with one branch for exactly this reason.
 */
export function readTables(meta: AssistantMeta): AssistantTable[] {
  const raw = meta.result as unknown;

  /*
   * ⚠ THE SERVICE SENDS THREE SHAPES AND A PRODUCT MAPS NONE OF THEM. A single
   * table, a list of tables, or `{ targets: [...] }` - Porter's query layer uses
   * the last and Porter was the only frontend that knew. Normalising here is what
   * keeps adoption to a theme and a handler object.
   */
  const list: unknown[] = Array.isArray(raw)
    ? raw
    : record(raw) && Array.isArray((record(raw) as { targets?: unknown }).targets)
      ? ((record(raw) as { targets: unknown[] }).targets)
      : raw
        ? [raw]
        : [];

  return list
    .map((item) => {
      const t = record(item);
      if (!t) return null;

      const columns = Array.isArray(t.columns)
        ? (t.columns as Array<Record<string, unknown>>).map((c) => ({
            key: String(c.key ?? ''),
            label: String(c.label ?? c.key ?? ''),
            type: typeof c.type === 'string' ? c.type : undefined,
            format: typeof c.format === 'string' ? c.format : undefined,
            numeric:
              typeof c.numeric === 'boolean'
                ? c.numeric
                : NUMERIC_TYPES.includes(String(c.type ?? c.format ?? '')),
          }))
        : [];

      const table: AssistantTable = {
        id: readString(t.id) ?? undefined,
        entity: readString(t.entity) ?? undefined,
        title: readString(t.title) ?? undefined,
        columns,
        rows: Array.isArray(t.rows) ? (t.rows as AssistantTable['rows']) : [],
        total: typeof t.total === 'number' ? t.total : undefined,
        status: t.status === 'unavailable' ? 'unavailable' : 'ok',
        notes: Array.isArray(t.notes) ? (t.notes as string[]) : undefined,
        interpretation: readString(t.interpretation) ?? undefined,
        href: readString(t.href) ?? readString(t.deepLinkTemplate) ?? undefined,
      };

      /*
       * ⚠ AN UNAVAILABLE TABLE IS KEPT EVEN WITH NO COLUMNS. It is the one case
       * where there is nothing to draw and something to SAY, and dropping it
       * would silently turn "I could not read that" into no answer at all.
       */
      return table.status === 'unavailable' || table.columns.length > 0 ? table : null;
    })
    .filter((t): t is AssistantTable => t !== null);
}

/** The service's column types that mean "right-align this". */
const NUMERIC_TYPES = ['number', 'integer', 'currency', 'money', 'decimal', 'percent'];

/** Sources on a research answer, dropping anything with no title to show. */
export function readSources(meta: AssistantMeta): AssistantSource[] {
  const list = Array.isArray(meta.sources) ? meta.sources : [];

  return list.filter((s): s is AssistantSource => readString(s?.title) !== null);
}

/**
 * The grounded half of a message, or null when the service sent none.
 *
 * ⚠ EVERY LIST IS FILTERED TO STRINGS. It is a wire format: one null in `citations`
 * must cost that line, not the render of the whole answer.
 */
export function readGrounded(meta: AssistantMeta): AssistantGrounded | null {
  const g = record(meta.grounded);
  if (!g) return null;

  const strings = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((v): v is string => readString(v) !== null) : [];

  const sections = Array.isArray(g.sections)
    ? (g.sections as unknown[])
        .map((raw) => record(raw))
        .filter((r): r is Record<string, unknown> => r !== null && readString(r.label) !== null)
        .map((r) => ({
          label: readString(r.label) as string,
          body: typeof r.body === 'string' ? r.body : null,
          note: readString(r.note) ?? undefined,
        }))
    : [];

  return {
    caveats: strings(g.caveats),
    caveats_label: readString(g.caveats_label) ?? undefined,
    sections,
    citations: strings(g.citations),
    citations_label: readString(g.citations_label) ?? undefined,
    refusal: readString(g.refusal),
    attribution: readString(g.attribution),
  };
}

/** One row of an operation preview: "Label: before -> after" ("before" is '' when there is none). */
export interface AssistantOperationChange {
  label: string;
  before: string;
  after: string;
}

/** The previewed change an `operation_confirm` message carries. */
export interface AssistantOperation {
  operation: string;
  params: Record<string, unknown>;
  title: string;
  target: { label: string; link: string | null };
  changes: AssistantOperationChange[];
  notes: string[];
  consequential: boolean;
  undoable: boolean;
  reasonOptions: string[];
  /** False for something that changes nothing for anybody yet (a draft, a look): the card is confirmed without a reason. */
  asksWhy: boolean;
  verb: string;
}

/**
 * The operation an `operation_confirm` message carries, or null when the bag is missing what the
 * card needs (an older service, a partial write): the message then renders as its prose.
 */
export function readOperation(meta: AssistantMeta): AssistantOperation | null {
  const bag = meta as Record<string, unknown>;
  const operation = readString(bag.operation);
  const preview = record(bag.preview);
  if (operation === null || preview === null) return null;

  const target = record(preview.target) ?? {};
  const changes = Array.isArray(preview.changes) ? preview.changes : [];
  const strings = (value: unknown): string[] =>
    Array.isArray(value) ? value.map((v) => readString(v)).filter((v): v is string => v !== null) : [];

  return {
    operation,
    params: record(bag.params) ?? {},
    title: readString(preview.title) ?? 'Make this change',
    target: { label: readString(target.label) ?? '', link: readString(target.link) },
    changes: changes
      .map((c) => record(c))
      .filter((c): c is Record<string, unknown> => c !== null)
      .map((c) => ({
        label: readString(c.label) ?? '',
        before: typeof c.before === 'string' ? c.before : '',
        after: typeof c.after === 'string' ? c.after : String(c.after ?? ''),
      })),
    notes: strings(preview.notes),
    consequential: preview.consequential === true,
    undoable: preview.undoable !== false,
    reasonOptions: strings(bag.reason_options),
    asksWhy: preview.asks_why !== false,
    verb: readString(bag.verb) ?? 'Confirm',
  };
}

/**
 * The next steps an answer suggests (ai-service `FollowUps`, 2026-11-03): short lines the reader can
 * send as their own next message. Anything that is not a non-empty string is dropped; three at most.
 */
export function readFollowUps(meta: AssistantMeta): string[] {
  const raw = (meta as { follow_ups?: unknown }).follow_ups;
  if (!Array.isArray(raw)) return [];

  return raw
    .map((item) => readString(item))
    .filter((item): item is string => item !== null)
    .slice(0, 3);
}

/**
 * The records an answer was read from (1.34.0): `meta.read_from`, each `{label, href?}`, drawn as chips
 * under the answer ("Call transcript, 5 Nov"). Not `meta.sources`: those are a research answer's web
 * sources, drawn in its body. A label with no href is a record the reader cannot open from here.
 */
export function readReadFrom(meta: AssistantMeta): Array<{ label: string; href?: string }> {
  const raw = (meta as { read_from?: unknown }).read_from;
  if (!Array.isArray(raw)) return [];

  const out: Array<{ label: string; href?: string }> = [];
  for (const item of raw) {
    const label = readString((item as { label?: unknown } | null)?.label);
    if (label === null || out.some((s) => s.label === label)) continue;
    const href = readString((item as { href?: unknown }).href);
    // A path on this site only: never `//elsewhere.com`, never `javascript:`.
    out.push(href !== null && /^\/(?![/\\])/.test(href) ? { label, href } : { label });
  }

  return out.slice(0, 6);
}

/** The task an `assist_confirm` card offers, or null when the meta is not one (the message then renders as prose). */
export function readAssist(meta: AssistantMeta): AssistantAssist | null {
  const bag = meta as Record<string, unknown>;
  const craftGoal = readString(bag.craft_goal);
  const assistId = readString(bag.assist_id) ?? (craftGoal !== null ? '' : null);
  const title = readString(bag.title);
  if (assistId === null || title === null) return null;
  const lines = (v: unknown): string[] => (Array.isArray(v) ? v.map(readString).filter((s): s is string => s !== null) : []);
  const inputs = Array.isArray(bag.inputs)
    ? bag.inputs.flatMap((i: unknown) => {
        const r = record(i);
        const name = r ? readString(r.name) : null;
        return r && name ? [{ name, label: readString(r.label) ?? name, value: readString(r.value) }] : [];
      })
    : [];
  return { assistId, title, description: readString(bag.description), changes: lines(bag.changes), yours: lines(bag.yours), inputs, craftGoal, craftAudiences: lines(bag.craft_audiences) };
}
