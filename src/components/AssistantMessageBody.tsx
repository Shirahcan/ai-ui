import { useState, type ReactNode } from 'react';
import { AssistantMessage } from './AssistantMessage';
import {
  ActionConfirm,
  type AssistantActionOutcome,
  type AssistantActionResult,
  type AssistantRunCheck,
} from '../messages/ActionConfirm';
import {
  CtaRow,
  ConsentCard,
  DataTable,
  LaunchCard,
  ModuleCard,
  PendingWork,
  SourceList,
} from '../messages/blocks';
import { GroundedAnswer } from './GroundedAnswer';
import { OperationConfirm } from '../messages/OperationConfirm';
import { AssistConfirm } from '../messages/AssistConfirm';
import { FileResultCard, readFileJob, type FileResultHandlers } from '../messages/FileResultCard';
import {
  readCtas,
  readGrounded,
  readKind,
  readMeta,
  readOperation,
  readAssist,
  readSources,
  readString,
  readTables,
  type AssistantCta,
  type AssistantSource,
  type AssistantTable,
} from '../messages/kinds';
import type { MarkdownTheme } from '../markdown';
import type { PanelMessage } from '../types';

/**
 * What an assistant message LOOKS like, for every kind ai-service can send.
 *
 * ⚠ IT REPLACES A PRODUCT-SHAPED ESCAPE HATCH. The first cut of `AssistantChat`
 * kept a `renderMessageBody` slot "for Porter's action modules and CTA cards",
 * which was the same mistake one level down: the frames those things are drawn
 * in are no more immigration-shaped than a bubble is, and leaving them to the
 * product left MployNow with no renderer for them at all. ai-service sends the
 * same `kind` and `meta` to every product; only one product had ever drawn them.
 *
 * ⚠ THE LINE IS FRAME VERSUS DOMAIN, AND IT IS WORTH STATING EXACTLY. Every
 * card, button, table, source list and consent layout is drawn here. What a
 * product supplies is what HAPPENS - the handler behind a CTA, the route a
 * record opens at - plus the FIELDS of an action's own form, because "add a case
 * note" is a Portify form and "shortlist this candidate" is a MployNow one. The
 * card around those fields is still drawn here.
 *
 * ⚠ A HANDLER THAT IS NOT SUPPLIED HIDES ITS CONTROL, it does not render a dead
 * button. A product adopting this incrementally shows exactly the actions it has
 * wired, and a reader is never offered something that does nothing.
 */

export interface AssistantActionLaunch {
  messageId: string;
  moduleId: string;
  presentation: 'modal' | 'page';
  draftBody?: string;
}

export interface AssistantActionConfirm {
  messageId: string;
  actionId: string;
  moduleId: string;
  params: Record<string, unknown>;
  timezone: string | null;
}

export interface AssistantActionModule {
  messageId: string;
  moduleId: string;
  context: Record<string, unknown>;
}

/** How far an action on one message has got. */
export type AssistantActionState = AssistantActionOutcome;

export type { AssistantActionResult };

/** A previewed change the reader confirmed, with the reason they gave. */
export interface AssistantOperationRun {
  messageId: string;
  operation: string;
  params: Record<string, unknown>;
  reason: string;
}

export interface AssistantMessageHandlers {
  /**
   * 1.172.0: follow and download a file the assistant made (`file_result`): the product's own proxy calls. Without
   * it the card shows the file's name and no buttons.
   */
  fileResult?: FileResultHandlers;
  /**
   * Run a previewed change (`operation_confirm`) with the reader's REQUIRED reason. Throw to
   * report a refusal; the card stays so the reader can change the reason and retry.
   */
  onRunOperation?: (run: AssistantOperationRun) => Promise<AssistantActionResult | void>;
  onCancelOperation?: (messageId: string) => void;
  /**
   * Start a saved task (`assist_confirm`) with the details the reader gave. Throw to report a refusal (the card stays).
   * Starting is all it does: the product's tab runtime carries the task out and asks before every change.
   */
  onStartAssist?: (start: { messageId: string; assistId: string; inputs: Record<string, string> }) => Promise<AssistantActionResult | void>;
  /** "Make it": start making a saved task for this goal (an `assist_confirm` card with `craft_goal`). Throw to refuse. */
  onCraftAssist?: (craft: { messageId: string; goal: string; audiences: string[] }) => Promise<AssistantActionResult | void>;
  /** Where a confirmed operation's background run has got (polled while its card is on screen). */
  onCheckOperation?: (messageId: string) => Promise<AssistantRunCheck | null>;

  onCta?: (cta: AssistantCta, message: PanelMessage) => void;
  onLaunchAction?: (launch: AssistantActionLaunch) => void;

  /**
   * Commit the action.
   *
   * ⚠ IT MAY RETURN A SUMMARY AND A HANDOFF, because some actions deliberately
   * do NOT finish - composing a case ends on a review page, since creating one
   * emails a real client and consumes a plan slot. Returning nothing is fine and
   * the card simply says "Done."; throwing is how a failure is reported, and the
   * card stays so the reader can try again.
   */
  onConfirmAction?: (confirm: AssistantActionConfirm) => Promise<AssistantActionResult | void>;
  onCancelAction?: (confirm: AssistantActionConfirm) => void;
  /** Offered only when the service said `can_refine`. */
  onRefineAction?: (confirm: AssistantActionConfirm) => void;
  /** Offered only when the service said `can_explain`. Returns the explanation. */
  onExplainAction?: (confirm: AssistantActionConfirm) => Promise<string>;
  /** Follow a product route: a handoff, a record, a source. */
  onNavigate?: (url: string) => void;
  /** Act on a research answer the service drafted something from. */
  onDraftFromAnswer?: (digest: string, message: PanelMessage) => void;

  onStartIntake?: (seedText: string, message: PanelMessage) => void;

  /** The reader agreed to let the assistant read their current screen. */
  onConsent?: (question: string, message: PanelMessage) => void;
  onDeclineConsent?: (message: PanelMessage) => void;

  onOpenResearch?: (taskId: string) => void;
  onOpenSource?: (source: AssistantSource) => void;
  onOpenTable?: (table: AssistantTable, message: PanelMessage) => void;

  /** The fields of an action's own form. The card around them is drawn here. */
  renderActionFields?: (module: AssistantActionModule) => ReactNode;

  /** How far this message's action has got, so a re-mount never lies about it. */
  actionState?: (messageId: string) => AssistantActionState | undefined;
  /**
   * What the settled card said when it was used ("The leftover row is closed."), so a reload or another
   * device shows the result itself, not a bare "Done." (1.28.1). The product keeps it with the turn.
   */
  actionSummary?: (messageId: string) => string | undefined;
  /** The one message with a request in flight. */
  busyMessageId?: string | null;
}

export interface AssistantMessageBodyProps {
  message: PanelMessage;
  handlers?: AssistantMessageHandlers;
  markdownTheme?: MarkdownTheme;
}

export function AssistantMessageBody({
  message,
  handlers = {},
  markdownTheme,
}: AssistantMessageBodyProps) {
  const kind = readKind(message.kind);
  const meta = readMeta(message.meta);
  const busy = handlers.busyMessageId === message.id;
  const state = handlers.actionState?.(message.id);
  const settledSummary = handlers.actionSummary?.(message.id);

  /*
   * ⚠ THE PROSE IS ALWAYS DRAWN FIRST, FOR EVERY KIND. The service sends the
   * sentence AND the structure, and the sentence is what makes the card make
   * sense ("I can send these three options to Maria - shall I?"). A kind branch
   * that replaced the text instead of preceding it is how a confirm card ends up
   * asking about something the reader was never told.
   */
  const prose =
    message.text.trim() === '' ? null : (
      <AssistantMessage
        text={message.text}
        streaming={message.streaming}
        theme={markdownTheme}
        className="break-words [&_a]:break-words"
      />
    );

  const operation = kind === 'operation_confirm' ? readOperation(meta) : null;
  const assist = kind === 'assist_confirm' ? readAssist(meta) : null;
  const fileJob = kind === 'file_result' ? readFileJob(meta) : null;

  const confirm: AssistantActionConfirm = {
    messageId: message.id,
    actionId: readString(meta.action_id) ?? '',
    moduleId: readString(meta.module_id) ?? '',
    params: meta.params ?? {},
    timezone: meta.timezone ?? null,
  };

  return (
    <>
      {prose}

      {kind === 'action_cta' && handlers.onCta ? (
        <CtaRow ctas={readCtas(meta)} onSelect={(cta) => handlers.onCta?.(cta, message)} />
      ) : null}

      {kind === 'action_launch' && handlers.onLaunchAction ? (
        <LaunchCard
          intro={readString(meta.launch_intro)}
          label={readString(meta.launch_label) ?? 'Open'}
          busy={busy}
          done={state === 'done'}
          onLaunch={() =>
            handlers.onLaunchAction?.({
              messageId: message.id,
              moduleId: readString(meta.module_id) ?? '',
              presentation: meta.presentation === 'page' ? 'page' : 'modal',
              draftBody: readString(meta.draft_body) ?? undefined,
            })
          }
        />
      ) : null}

      {kind === 'operation_confirm' && handlers.onRunOperation && operation ? (
        <OperationConfirm
          operation={operation}
          messageId={message.id}
          settled={state}
          settledSummary={settledSummary}
          onConfirm={(reason) =>
            handlers.onRunOperation!({
              messageId: message.id,
              operation: operation.operation,
              params: operation.params,
              reason,
            })
          }
          onCancel={() => handlers.onCancelOperation?.(message.id)}
          onNavigate={handlers.onNavigate}
          onCheck={handlers.onCheckOperation ? () => handlers.onCheckOperation!(message.id) : undefined}
        />
      ) : null}

      {kind === 'assist_confirm' && assist && (assist.craftGoal ? handlers.onCraftAssist : handlers.onStartAssist) ? (
        <AssistConfirm
          assist={assist}
          settled={state}
          settledSummary={settledSummary}
          onStart={(inputs) =>
            assist.craftGoal
              ? handlers.onCraftAssist!({ messageId: message.id, goal: assist.craftGoal, audiences: assist.craftAudiences ?? [] })
              : handlers.onStartAssist!({ messageId: message.id, assistId: assist.assistId, inputs })
          }
          onCancel={() => handlers.onCancelOperation?.(message.id)}
          onNavigate={handlers.onNavigate}
        />
      ) : null}

      {kind === 'action_confirm' && handlers.onConfirmAction ? (
        <ActionConfirm
          title={readString(meta.launch_label) ?? 'Shall I go ahead?'}
          confirmLabel={readString(meta.confirm_label) ?? 'Yes, do it'}
          settled={state}
          settledSummary={settledSummary}
          canRefine={meta.can_refine === true}
          canExplain={meta.can_explain === true}
          onConfirm={() => handlers.onConfirmAction!(confirm)}
          onCancel={() => handlers.onCancelAction?.(confirm)}
          onRefine={handlers.onRefineAction ? () => handlers.onRefineAction?.(confirm) : undefined}
          onExplain={
            handlers.onExplainAction ? () => handlers.onExplainAction!(confirm) : undefined
          }
          onNavigate={handlers.onNavigate}
        />
      ) : null}

      {kind === 'action_module' && handlers.renderActionFields ? (
        <ModuleCard title={readString(meta.launch_label) ?? undefined}>
          {handlers.renderActionFields({
            messageId: message.id,
            moduleId: readString(meta.module_id) ?? '',
            context: meta.context ?? {},
          })}
        </ModuleCard>
      ) : null}

      {kind === 'intake_cta' && handlers.onStartIntake ? (
        <LaunchCard
          intro={readString(meta.intake_intro)}
          label="Start this"
          busy={busy}
          done={state === 'done'}
          onLaunch={() =>
            handlers.onStartIntake?.(readString(meta.seed_text) ?? message.text, message)
          }
        />
      ) : null}

      {kind === 'data_table' || kind === 'data_tables' ? (
        <NarratedTables
          tables={readTables(meta)}
          /*
           * ⚠ `narrated` MEANS THE PROSE ALREADY ANSWERED, so the rows are a
           * DISCLOSURE rather than the answer, and repeating them as a table says
           * the same facts twice. The escape hatch stays either way: a reader who
           * wants the rows can open them.
           */
          narrated={meta.narrated === true}
          onOpen={
            handlers.onOpenTable
              ? (table) => handlers.onOpenTable?.(table, message)
              : undefined
          }
        />
      ) : null}

      {kind === 'grounded_answer' ? <Grounded meta={meta} markdownTheme={markdownTheme} /> : null}

      {kind === 'file_result' && fileJob ? <FileResultCard job={fileJob} handlers={handlers.fileResult} /> : null}

      {kind === 'research_dispatched' ? (
        <PendingWork
          label="Looking into this"
          topic={readString(meta.research_topic) ?? undefined}
          onOpen={
            meta.research_task_id && handlers.onOpenResearch
              ? () => handlers.onOpenResearch?.(readString(meta.research_task_id) ?? '')
              : undefined
          }
        />
      ) : null}

      {kind === 'research' ? (
        <>
          <SourceList sources={readSources(meta)} onOpen={handlers.onOpenSource} />
          {/*
            ⚠ A RESEARCHED ANSWER OFTEN HAS A NEXT STEP, and the service says so
            with `draft_message_action_id`. Porter offers to draft a message from
            the digest; without it the reader reads a good answer and then has to
            start again somewhere else to use it.
          */}
          {meta.draft_message_action_id && handlers.onDraftFromAnswer ? (
            <CtaRow
              ctas={[{ label: 'Draft a message from this' }]}
              onSelect={() => handlers.onDraftFromAnswer?.(message.text, message)}
            />
          ) : null}
        </>
      ) : null}

      {kind === 'it_snapshot_request' && handlers.onConsent ? (
        <ConsentCard
          title="May I look at this page?"
          detail="I would read the structure of the screen you are on - never what you have typed, and never your files."
          confirmLabel="Look at my screen"
          busy={busy}
          settled={
            state === 'done' ? 'agreed' : state === 'cancelled' ? 'declined' : undefined
          }
          onConfirm={() =>
            handlers.onConsent?.(
              readString(meta.it_question) ?? 'Please diagnose the problem on this page.',
              message,
            )
          }
          onDecline={() => handlers.onDeclineConsent?.(message)}
        />
      ) : null}

      {/*
        ⚠ A GUIDE'S LINKED ACTION RIDES ANY KIND. `module_launch` arrives
        alongside research answers and plain prose, not only on `action_launch`,
        so it is tested for on every message rather than inside one branch.
      */}
      {meta.module_launch && handlers.onLaunchAction ? (
        <LaunchCard
          label={meta.module_launch.label ?? 'Open'}
          busy={busy}
          done={state === 'done'}
          onLaunch={() =>
            handlers.onLaunchAction?.({
              messageId: message.id,
              moduleId: meta.module_launch?.module_id ?? '',
              presentation: 'modal',
              draftBody: meta.module_launch?.draft_body,
            })
          }
        />
      ) : null}
    </>
  );
}

/** Tables, collapsed when the answer above them already said it in prose. */
function NarratedTables({
  tables,
  narrated,
  onOpen,
}: {
  tables: AssistantTable[];
  narrated: boolean;
  onOpen?: (table: AssistantTable) => void;
}) {
  const [shown, setShown] = useState(!narrated);

  if (tables.length === 0) return null;

  if (!shown) {
    return (
      <button
        type="button"
        onClick={() => setShown(true)}
        className="mt-2 whitespace-nowrap text-[13px] font-medium text-[var(--ai-accent)] outline-none hover:opacity-80"
      >
        Show the data
      </button>
    );
  }

  return (
    <>
      {tables.map((table, index) => (
        <DataTable
          key={table.id ?? index}
          table={table}
          onOpen={table.href && onOpen ? () => onOpen(table) : undefined}
        />
      ))}
    </>
  );
}

/**
 * A grounded answer, drawn inside the shared bubble.
 *
 * ⚠ NO PRODUCT CLASSES. The panel's palette arrives through `--ai-*`, which
 * `<GroundedAnswer>` already reads, so a product cannot make Reeve's answer look
 * different from anybody else's grounded answer by styling it here.
 */
function Grounded({
  meta,
  markdownTheme,
}: {
  meta: ReturnType<typeof readMeta>;
  markdownTheme?: MarkdownTheme;
}) {
  const grounded = readGrounded(meta);
  if (!grounded) return null;

  return (
    <GroundedAnswer
      caveats={grounded.caveats}
      caveatsLabel={grounded.caveats_label}
      sections={grounded.sections}
      citations={grounded.citations}
      citationsLabel={grounded.citations_label}
      refusal={grounded.refusal}
      attribution={grounded.attribution}
      markdownTheme={markdownTheme}
      className="mt-2 space-y-3 text-sm"
    />
  );
}
