export { AtomicStrip } from './AtomicStrip';
export { RegisterTree } from './RegisterTree';
export type { RegisterTreeProps } from './RegisterTree';
export { RegisterNodePanel } from './RegisterNodePanel';
export { CurationBadge, curationReason } from './CurationBadge';
export { BehaviourCheck, walkEnding } from './BehaviourCheck';
export type { BehaviourCheckProps } from './BehaviourCheck';
export { CheckRow, PanelChecks } from './PanelChecks';
export type { RegisterNodePanelProps } from './RegisterNodePanel';
export { AUDIENCE_LABEL, checkState, EXPECT_LABEL, isAtomicChild, isPersonPhase, KIND_LABEL, opensFurther, PHASE_LABEL, previousPhase, shareFor } from './types';
export type { BehaviourSpec, CheckGroup, Curation, LastWalk, ExpectKind, RegisterCheckFields, RegisterChild, RegisterCount, RegisterHolder, RegisterLevel, RegisterNode, RegisterPhase, RegisterRunRow, RegisterScenarioRow, RegisterShare, RegisterSuite, RegisterWords } from './types';
// Flows for testers (Portify plan flow-tester-passes-2026-12-09, 05b): the board and one flow's panel.
export { FlowsBoard, flowMenuItems } from './flows/FlowsBoard';
export type { FlowMenuItem, FlowsBoardProps } from './flows/FlowsBoard';
export { FlowPanel } from './flows/FlowPanel';
export type { FlowPanelProps } from './flows/FlowPanel';
export { FLOW_SIZE_LABEL, FLOW_SIZES, flowStateLabel } from './flows/types';
// The size this screen is: what a flow run is recorded at (one table, the same one the tab skips tagged steps by).
export { currentViewport } from './walk/viewport';
export type { FlowVerdictBody, WalkFlow } from './walk/types';
export { FlowVerdictForm } from './walk/FlowVerdict';
export type { FlowVerdictFormProps } from './walk/FlowVerdict';
export type { FlowDetail, FlowMode, FlowRunRow, FlowRunnerKind, FlowScene, FlowSceneCheck, FlowsAdapter, FlowSize, FlowState, FlowSummary } from './flows/types';
export { WalkRuntime, WALK_NUDGE_EVENT } from './walk/WalkRuntime';
export { claimWalkHere, walkTabId } from './walk/tabLease';
export { AssistRuntime } from './walk/AssistRuntime';
export type { AssistRuntimeProps } from './walk/AssistRuntime';
export type { AssistAdapter, AssistOutcome, AssistRun, AssistRunStatus, AssistStep, AssistSummary } from './walk/assist';
export { GuidedCard } from './walk/GuidedCard';
// The same note form on a finished walk's details (Portify owner 2026-12-03: notes while it runs AND once it is done).
export { NoteComposer } from './walk/NoteComposer';
export type { WalkRuntimeProps } from './walk/WalkRuntime';
export { onServer as walkStepOnServer } from './walk/types';
// How the tab fills a walk's {name}: exported so Portify runs it over qa-kit's resources/bwl/fill-cases.json (the
// server's Bwl::fill runs the same file), so the two engines never fill differently (audit 2026-12-06, finding 7).
export { fill as walkFill } from './walk/types';
// BWL arithmetic (qa-kit 0.47.0): the host hands the runtime its expression evaluator (Portify: @shirahcan/pml's
// evaluateExpression) before any walk runs; without one a walk's {= expr } fails its step in words.
export { setWalkEvaluator, walkExpressions, WalkExpressionError, type WalkEvaluator } from './walk/types';
export { readPage, settle } from './walk/read';
export { WALK_OWN_HEADER } from './walk/capture';
export { tapApp, tapDialog, tapFlash, tapFlashGone, tapFlashSource, tapPush, tapRoute, tapRouter, tapSession, tapValidation } from './walk/taps';
export type { AppTapOptions, FlashFields, QueryClientLike, RouterLike } from './walk/taps';
export type { ReadStep } from './walk/read';
export type { GuideItem, GuideLine, GuidePerson, GuideProgress, GuideRecord, GuideServerResult, GuidedVerdict, Walk, WalkAdapter, WalkNote, WalkNoteKind, WalkGuide, WalkOutcome, WalkStatus, WalkStep, WalkStepResult, WalkStepStatus, WalkTarget, WalkWriting } from './walk/types';
// Walkthrough demos (Portify plan porter-walkthrough-demos 06): narration, the recorder window, and the demo-tab side of it.
export { DemoRecorder } from './walk/RecordDialog';
export type { DemoRecorderProps, StudioVoice } from './walk/RecordDialog';
export { onRecorderStart, sayThroughRecorder, announceRecorderEnded, RECORDER_CHANNEL } from './walk/record';
export type { VoiceKind } from './walk/record';
export { narrate, hush, spokenText, voices as speechVoices } from './walk/narrate';
export type { Narration } from './walk/narrate';
// Kokoro in the creator's browser for "Process narration" (Portify free-voice-narration 02b, 2026-12-19).
export { KOKORO_BROWSER_MODEL, KOKORO_BROWSER_PROVIDER, KokoroBrowserVoice, isKokoroDownloaded, keepKokoroDownloaded, kokoroBrowserSupport, wavBlob } from './narration/kokoroBrowser';
export type { KokoroClip, KokoroDevice, KokoroLoadProgress, KokoroSupport } from './narration/kokoroBrowser';
// Read-ahead and the getting-ready screen (Portify free-voice-narration 04, 04b).
export { createClipSource, bufferReady, estimateMs, READ_AHEAD } from './narration/clipSource';
export type { ClipSource, CaptionReadiness } from './narration/clipSource';
export { NarrationReadiness } from './narration/NarrationReadiness';
export type { NarrationReadinessProps, NarrationReadinessStatus } from './narration/NarrationReadiness';
export type { DemoEmail } from './walk/types';
