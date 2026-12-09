// The coordination store, ring L3 (the 08-10 spec's adapter list): every coordination read and write runs a
// `node:sqlite` statement on the connection it is handed. That import is type-only, so the facts alone would read
// L1; this declaration is what makes a runtime import of `CoordStore` from an L1 file an outward edge (#2370).
import { DISPATCH_ORPHANED_EVENT } from '../../../shared/dispatch-abandon.js';
import { createHash } from 'node:crypto';
import { CHECKS_ROW_PREFIX, CHECKS_SHADOW_ROW_PREFIX, mergingAtDetail, readChecksRowDetail, readMergingAtDetail, type ChecksMode, type ChecksRowRead } from '../../../shared/landing.js';
import type { DatabaseSync, StatementSync } from 'node:sqlite';
import { NODE_ID_RE } from '../../../shared/agent-protocol.js';
import { operatorMessageIdOf } from '../../../shared/operatorMessages.js';
import {
  docsSettingsFromStored, settingsWidening,
  type DocsSettings, type DocsSettingsStored, type DocsSettingsStoreWrite,
} from '../../../shared/docsTracker.js';
import type { LandingIntentHold } from '../../../shared/landingIntents.js';
import { tx } from './tx.js'; // D-5896: the primitive, not the db adapter
import type { GoalsVersion, GoalsView, ItemAct, ItemActor, WrittenSource } from '../../../shared/ledgers.js';
import type { DocsProgrammeFactsAnswer } from '../../../shared/docs.js';
import { ABANDON_REFUSED_PREFIX, ABANDON_REQUESTED_PREFIX } from '../../../shared/ledgers.js';
import * as ledgers from './ledgersStore.js';
import { quizBaselineRead, type QuizBaselineRead } from '../continuity/quizStore.js';
import * as calls from './coordCallsStore.js';
import { answerActsIn } from './overlordActsStore.js';
import * as advisor from './advisorStore.js';
import type { CoordinatorAdvisorSetting } from '../../../shared/coordinatorAdvisor.js';
import type { CallRow, NewCall } from './coordCalls.js';
import * as planStore from './planStore.js';
import * as lifecycle from './programmeLifecycleStore.js';
import {
  decideIncarnationRebind, identityPathUuid, tickRebindVerdict, type IncarnationLineage, type IncarnationRead, type RebindDecision, type RebindProof, type RegistryUuidRead,
  type TickRebindVerdict,
} from './incarnationRebindPolicy.js';
import { isDegradedRenewalItem, renewalItemGenerationOf } from '../continuity/renewalFeed.js';
import * as acts from './programmeLifecycleActs.js';
import { endRecorded, isEnded, lifecycleOf } from '../../../shared/programmeLifecycle.js';
import { LINEAR_SYNC_PROGRAMME } from '../../../shared/plan.js';
import type { ItemEventRow, ItemMoveResult, ItemRow, RaiseItemInput } from './ledgersStore.js';
export type { ItemEventRow, ItemMoveResult, ItemRow, RaiseItemInput } from './ledgersStore.js';
import { decideLandingLand, decideLandingWrite, landingFactsOf, landingHoldGate, landingRecordOf } from './landingEntry.js';
import { parseLandingJournal } from './landingJournalPolicy.js';
import type { LandingAdvance, LandingLand, LandingLandWrite, LandingWrite } from './landingEntry.js';
import type { LandingBoundaryFailure, LandingEntryState, LandingInfrastructureFailure, LandingJournalRecord } from '../../../shared/landingLine.js';
import { LANDING_TERMINAL_STATES } from '../../../shared/landingLine.js';
import { decideLandingMutation, landingWithdrawNoticesOf } from './landingWrites.js';
import { applyLandingControlTx, type LandingControlInput, type LandingControlPhase } from './landingControlTx.js';
import { applyLandingDoorRecordTx, landingAppendParses, queueLandingDoorNoticesTx } from './landingDoorsTx.js';
import type { LandingControlApplyResult } from './landingNext.js';
import type { LandingAuthorityCommand, LandingAuthorityWrite, LandingAuthorityWriteOf, LandingJournalReplay,
  LandingMutationFacts, LandingPauseWrite, LandingReadResult, LandingWithdrawWrite } from './landingWrites.js';
/** The authority writer's three answers (wave 5j-b); the public method narrows it by its command (`LandingAuthorityWriteOf`). */
type LandingAnyWrite = LandingAuthorityWrite | LandingPauseWrite | LandingWithdrawWrite;
import type { LandingJournalPort, LandingJournalSnapshot } from './landingJournalPort.js';
import { redactCommand } from './redact.js';
import { REVIEW_CAP_SUMMARY_MAX, cutWhole, reviewCapRefuses, reviewCapStatus } from './reviewcap.js';
import { linkTeamAuto, linkTeamOverlord, linkingAll, linkingOf, recordReading, recordTeamCandidates, recordTeamSuggestion, setLinking } from './linkingStore.js';
import * as builds from './claudeBuildsStore.js';
import * as deliveries from './claudeBuildDeliveriesStore.js';
import * as framesStore from './claudeBuildFramesStore.js';
import * as limitSamples from './limitSamplesStore.js';
import * as namePool from './namePoolStore.js';
import * as runTip from './runTipStore.js';
import type { LimitSample } from '../poolRunway.js';
import type { BuildCaptureResult, BuildCaptureTry, ClaudeBuildRecord } from '../../../shared/claudeBuildTrust.js';
import type { DeliveryRow } from '../../../shared/deliveryLane.js';
import type { DeliveryCaptureResult, DeliveryNotSent } from '../../../shared/deliveryResult.js';
import type { FramesRow } from '../../../shared/framesLane.js';
import type { FramesCaptureResult, FramesRefusal } from '../../../shared/framesResult.js';
import type { FramesShapeRow, FramesStoredShape } from '../../../shared/framesStanding.js';
import type { LinkingWriteBody, ProjectLinkingWire } from '../../../shared/linking.js';
import { openPracticeCase, practiceCaseNewest, type PracticeCaseNewestRead, type PracticeCaseOpen } from './practiceCasesStore.js';
import type { CaseDue } from './practiceCases.js';
import {
  advanceCursor, advanceObserved, answerRenewCall, appendNote, cardReadOfStart, checkpointBefore, claimRenewCall, clearShadowWalk,
  generationsCursor, handoverBefore, handoverOf, insertCardRead, insertSnapshot, insertStart, liveGenerations, liveNotes, mintGeneration, noteById,
  putCheckpoint, putHandover, renewCallsOf, rulingRowsOf, setGenerationDue, recordSoftRenewal, setHoldOff, softRenewalsOf, startById, startsOf, startsSince, stepGeneration, insertStartLoads, startLoadsOfNewestStart,
  type CardReadInsert, type CardReadRead, type CursorAdvance, type CursorRead, type DueWrite, type SnapshotInsert,
  type GenExpect, type GenerationsRead, type MintInput, type MintResult, type StartInsert, type StartInsertResult, type StartRead, type StartsRead,
  type HandoverRead, type NoteByIdRead, type NoteInsert, type NotesRead, type StartLoadsInsertResult, type NewestStartLoadsRead, type StartLoadsReport,
  type CheckpointInsert, type CheckpointRead, type RenewCallKey, type RenewCallsRead, type RulingsRead, type StepResult,
} from '../continuity/continuityStore.js';
import * as timers from '../continuity/continuityStore.js';
import * as probes from '../continuity/continuityStore.js';
import * as holds from '../continuity/accountHolds.js';
import { modelSwitchesSinceStart, readerEventsSinceStart, type HookStoreRead, type ModelSwitchRow, type ReaderEvent } from '../continuity/hookReportStore.js';
import * as designation from './overlordDesignationStore.js';
import * as consent from './overlordConsentStore.js';
import * as autostart from './overlordAutoStartStore.js';
import type { AutoStartRowSeen, ConsentRead } from './overlordConsent.js';
import type { RecordedActor } from '../auth/callerIdentity.js';
import * as ladder from './overlordLadderStore.js';
import * as readiness from './overlordReadinessStore.js';
import { txWithAuthorityReceipt } from './overlordAuthorityJournal.js';
import * as sequence from './overlordSequenceStore.js';
import type { DocCommentsErasePass } from './docCommentsPorts.js';
import { eraseDueInTx } from './docCommentsStore.js';
import { openRunRequestRefusalOf, requestCitationsOf, requestOwnerOf } from './overlordRequestStore.js';
import type { RequestOwnerRead, RequestRefusal } from './requestMail.js';
import * as outbox from './pushOutboxStore.js';
import * as census from './approvalCensusStore.js';
import * as parks from './approvalParkStore.js';
import * as responses from './responsesStore.js';
import type { PushSilentWhy } from '../../../shared/push-outbox.js';
import type { TimerActor, TimerCancelReason } from '../../../shared/continuity-timers.js';
import type { AttemptOutcome, DesignationRead } from '../../../shared/overlord-designation.js';
import type { GenView } from '../continuity/generationMachine.js';
import type { Observed } from '../time/observed.js';
import type { BookState, ContinuityReadDoor, HandoverNote, RenewalMode, RenewalTrigger } from '../../../shared/continuity.js';
import type { Invitation } from './peerBound.js';
import type { KeyedMail } from './mailKey.js';
import { urgentSenderVerdict, type UrgentFacts, type UrgentRole, type UrgentRunIds, type UrgentVerdict } from './urgentMail.js';
import type { ChildMark } from '../../../shared/api.js';
import { isCapAdaptiveMove, isCapSignal, type CapMode, type CapSignal } from '../../../shared/runCap.js';
import type { AdaptiveCapRead, AdaptiveState } from './adaptiveCap.js';
import type { ClosePrFacts } from '../prstate.js';
import { liftReviewCapByCoordinator, raiseReviewCapAsk, reviewCapGate, reviewCapStatesOf, type CoordLiftResult, type ReviewCapState } from './reviewCapStore.js';
import { lifecycleLaneRowsSince, type LifecycleLaneRow } from './lifecycleLaneRows.js';
import { heldDeliveryIdsOf, renderEnvelope } from './envelope.js';
import { decideClaim, heldWithin, lapseWindowStart, ownLapsesUnder, rechainTargets, type ClaimRow, type LivenessVerdict } from './claims.js';
import { OVERLORD_IDENTITY } from '../roleOf.js';
import { LEDGER_ROUTE_REFUSALS, type OverlordRefusal } from '../../../shared/refusal.js';
import { runsPage as runsPageQuery, type RunsPage } from './runsPage.js';
import { runFind as runFindQuery, runsReviewing, type RunFindParsed } from './runFind.js';
import { readProgrammes as readProgrammesQuery } from './programmesRead.js';
import * as portfolio from './portfolioStore.js';
import * as answerMarks from './answerMarkStore.js';
import * as flows from '../flows/flowsStore.js';
import type { FlowDoc } from '../../../shared/flows.js';
import * as collisions from './claimCollisions.js';
import * as pairs from './programmePairsStore.js';
import * as programmeFacts from './programmeFactsStore.js';
import type { RunVerdicts } from './runVerdicts.js';
import { decideAllocation } from './ledger.js';
// D-2921: `CoordPlacementStamp` is declared by its CONSUMER, the L1 placement
// policy — the house port pattern. This read exists to feed that policy and
// nothing else, so the shape it returns is the policy's to define.
import type { CoordPlacementStamp } from './placement.js';
import type { DelegationProjectionRun } from './delegation-projection.js';
import type { LastRun } from './released.js';
import type { BindingRun, Incarnation, StampedRun } from './runBinding.js';
import { boundRows, openRows, type SeriesRow } from './bindingRows.js';
import { bindingsOver, type SessionBindings } from './bindingReads.js';
// Stall watch wave 1: the stall lane's row shapes are declared by their CONSUMER,
// the L1 `stall.ts` (the same port rule as `CoordPlacementStamp` above); the
// reads below implement them.
import type { StallDeliveryRow, StallMailRow, StallReadFailure, StallRunRow, StallWriteMiss } from './stall.js';
// The drift decider's row shapes (D-5921) are declared by their consumer, the L1 `drift.ts`; the `drift*` reads below
// implement them. `parseStallDetail` is the one reader of a stall observation's detail, so `driftOpenRuns` never
// counts one as an act.
import type { DriftAskRow, DriftDeliveryRow, DriftFindingRow, DriftReviewRow, DriftRunRow } from './drift.js';
import type { GraceAnchor, LaneRun, WarningRow } from './runClose.js';
import { parseStallDetail } from './stall.js';
// Stall watch settings (design 2026-10-05 §8, §11): the settings row's port and the notice-count row are declared by
// their consumer, the L1 `stallsettings.ts`; the insert arm starts from its seed, and the no-op skip asks its compare.
import { STALL_SETTINGS_SEED, stallPatchIsNoOp } from './stallsettings.js';
import type { StallObservationRow, StallSettingsPatch, StallSettingsRead } from './stallsettings.js';
import type { DispatchAbandonRead } from './deadDispatch.js';
import type { DispatchAbandonChoice } from '../../../shared/dispatch-abandon.js';
import { decideLaneArmImport, type LaneArmRead } from './laneArm.js';
import type { LaneArmChoice, LaneArmImport, LaneArmLane } from '../../../shared/lane-arm.js';
import { isRunCloseGroup, runCloseChoiceOf, type RunCloseChoice, type RunCloseGroup } from '../../../shared/run-close.js';

/** The `run_close_settings` column each group's choice lives in. */
const RUN_CLOSE_GROUP_FIELD: Readonly<Record<RunCloseGroup, 'neverStarted' | 'claimantCrashed' | 'claimantGone'>> = {
  'never-started': 'neverStarted', 'claimant-crashed': 'claimantCrashed', 'claimant-gone': 'claimantGone',
};
// The coordination fence's claim shape is declared by its CONSUMER, the L1
// sweep file's `childReclaimCoordinated` (the same port rule as above); the
// read below implements it.
import {
  CHILD_RECLAIM_LEAF_END_ACTS, CHILD_RECLAIM_LEAF_FAILED_TOKENS, childReclaimLeafEndRead,
  type ChildReclaimCoordinatorClaim, type ChildReclaimLeafEndRow, type ChildReclaimLeafSourceRow,
} from '../childReclaimSweep.js';
// Type-only: ties `AUTO_CONTINUE_ARMED_LAST_ERROR` below to the send adapter's
// own refusal word, so a rename there is a compile error here, not a silent miss.
import type { SendResult } from '../inject/send.js';
import type { LedgerLog } from './ledgerlog.js';
import type { PoolEdgeLog } from './pooledgelog.js';
import { appendThenApply, journalFloor, type JournalPhase } from '../journalKernel.js';
import type { UpdateIntentLog } from './updateintentlog.js';
// Delegation broker wave 3, Task 7: the projection's row shapes, codecs and guards are the PURE `delegation-model.ts`;
// this file runs the SQL and nothing else.
import {
  assertLeases, delegationActivityCodec, delegationAttemptCodec, delegationCheckpointOfProjection, delegationEventCodec,
  delegationLeaseCodec, delegationLineageCodec, delegationSessionCodec, DelegationModelError,
  prepareDelegationProjectionChanges,
  type DelegationCheckpointV1, type DelegationEventRow, type DelegationInsertEventsResult, type DelegationLineageRow, type DelegationProjectChangesResult,
  type DelegationProjectionInsert, type DelegationProjectionUpdate, type DelegationRowCodec, type DelegationSqlValue,
} from './delegation-model.js';
// Child reclamation wave 10 (path-identity spec 2026-10-12 §5.2): the collector switch's read vocabularies, its journal
// port and its write decision are declared by their CONSUMER, the L1 `collectLane.ts`. This file implements the row read
// and the one writer, and runs the decision inside its transaction.
import {
  decideCollectLaneWrite, type CollectLaneJournal, type CollectLaneJournalRead, type CollectLaneRowRead,
  type CollectLaneWriteRefusal, type CollectLaneWriteRequest,
} from '../collectLane.js';
// `bodyDigest` comes from `shared/mark.mjs` — `server.ts:30` imports it as
// `'../../shared/mark.mjs'`; from `server/src/coord/` the path is one level
// deeper.
import { bodyDigest } from '../../../shared/mark.mjs';
// Fix round 1, item 5 (ruling A): the same tag comparator every other
// ordering in this design uses — never `publishedAt` — for `newestUnyankedStable`.
import { isNewerTag, newestTag } from '../../../shared/semver.js';
import type { ClaudeRollTargets } from '../../../shared/claudeVersion.js';
import type { RollSettingsRead } from './rollTarget.js';
import type { PlainAutoMemoryRead } from '../continuity/profileFor.js';
import type { PlainAutoMemoryChoice } from '../../../shared/plainAutoMemory.js';
import {
  SHADOW_JOURNAL_MAX_AGE_MS, SHADOW_JOURNAL_MAX_ROWS, isShadowLane, shadowVerdictKey,
  type ShadowLane, type ShadowVerdictInput, type ShadowVerdictRow,
} from '../../../shared/shadowJournal.js';
// Centralised-update wave 19 (R24(d)): `rowHalts` asks the dispatcher's own halt rule rather than restating it.
import { isHaltingUpdate } from '../../../shared/update-move.js';
import {
  CLEAR_REFUSED_STRANDS_TEXT,
  MAIL_ROLE_IDS,
  holdReasonVerdict,
  type HoldReasonVerdict,
} from './rundefs.js';
// `runLastMoves`' answer is declared by its consumer, the runs frame's wire composer (D-7334).
import { incarnationOfMark, type RunLastMovesRead } from './runWire.js';
import { reviveDec, reviveMeas, reviveObs, type JournalRow } from './journalparse.js';
import { BRIEF_NOTICE_DETAIL, BRIEF_RETRY_DETAIL, WAVE_BRIEF_SUBJECT, briefTakenStartDetail, type BriefTakenHow, type UnlandedBrief } from './briefwatch.js';
import { MAIL_REPLAY_CEILING_ERROR } from './delivery.js';
import {
  DEFAULT_CHARACTER, isCharacter, parseCharacterName, type Character, type FaceNames, type ParsedCharacterName,
} from '../../../shared/face.js';
import type { FaceChange } from '../face/faceBody.js';
import type { PoolAskRow, PoolServedRow } from '../face/namePool.js';
import { LIFECYCLE_PARK_ERRORS, REVIVABLE_PARK_ERRORS, REVIVE_SKIPPED_SENDERS, REVIVE_SKIPPED_SUBJECT_HEADS } from './mailRevive.js';
import {
  DEAD_COORDINATOR_BREAKER_HELD_HEAD, DEAD_COORDINATOR_JOURNAL_ACTS, deadCoordinatorBreakerHeldDetail,
  splitDeadCoordinatorBreakerHeld, type DeadAnchor, type DeadCoordinatorBreakerMember, type DeadCoordinatorJournalRow,
} from '../deadCoordinator.js';
import {
  CLAIM_HARD_CAP_MS, CLAIM_LEASE_MS, DONE_REFUSAL_CODES, REVIEW_DONE_SUBJECT,
  isAskReleaseReason, isAskState, isClaimState, isDeviationAllocState, isLifecycleAct, isLifecycleGapReason,
  isLifecycleOutcome,
  isMailDeliveryState, isMailGate, isMailKind, isNotifyKind, isProgramState, isRunKind, isRunState,
  isWorkItemState,
  // design 2026-09-20 §6/§7 (W2): the release catalogue's tag guard and channel vocabulary.
  isReleaseTag, isUpdateChannel,
  // design 2026-09-20 §6/§8/§10 (W2): the node inventory's vocabularies and the lease's two lists.
  BUSY_UPDATE_STATES, isInstallState, isNodeOs, isProvenanceState, isRequestKind, isStampRead,
  isUpdatePhase, isUpdateState, PROVENANCE_DETAIL_PREFIX, SETTLED_UPDATE_STATES, validCapWords,
  // fix round 1, D-3213: the floor/previous read-state vocabulary beside `highestVersion`/`previousVersion`.
  isTagFileRead,
  // R37 (D-8386): the supervisor sweep's record, `update.json`'s `sweep` key.
  isUpdateSweepWord,
  // design 2026-09-20 §6/§9 (W2): the intent row's vocabularies, and the fleet-default scope — declared ONCE in
  // shared/api.ts (ruling R4), imported here and never spelled.
  FLEET_SCOPE, isAutoMode, isNotifyMode,
  LC_ACT_UNKNOWN, LC_OUTCOME_UNKNOWN,
  // D-1143: the kickoff cancellation keys on the SUBJECT, and the subject has
  // exactly one home — `shared/api.ts`, beside the body it labels. Its own
  // docstring gives the second reason it lives there rather than in
  // `coord/kickoff.ts`: "no hyphenated literal under `server/src/coord` for
  // `mail-routes.test.ts`'s scanner to arbitrate". Imported, never retyped.
  isPositiveDecimalSafeInteger,
  parseArmEventDetail,
  // The coordination fence's two instants (`childReclaimCoordinatorClaims`) are
  // read in their canonical spelling only.
  parseCanonicalPositiveSafeInteger,
  parseRouteEventDetail,
  parseWaveDoneSignals,
  PROGRAM_KICKOFF_SUBJECT,
  RUN_HOLD_NUMBER_MAX,
  IDLE_RUN_STATES, isRunClosedBy, transitionsFor, OUTSTANDING_DELIVERY_STATES, TERMINAL_DELIVERY_STATES, TERMINAL_RUN_STATES,
  TMPROOT_ID_MAX_CHARS,
  WAVE_DONE_SUBJECT,
  type AskMintReleaseReason, type AskReleaseReason, type AskState,
  // plan Task 16 (D-5298): the approvals row's vocabularies.
  APPROVAL_INPUT_RETENTION_DAYS, ASK_OPERATOR_PRINCIPAL, isApprovalReleaseReason, isApprovalState,
  type ApprovalMintReleaseReason, type ApprovalReleaseReason, type ApprovalState,
  type ClaimConflict, type ClaimLapse, type ClaimRechain, type ClaimRechainEnd, type ClaimState, type ClaimSummary,
  type CoordCaps, type CoordCapsUsage, type DeviationAllocation, type DeviationAllocState,
  type LifecycleAct, type LifecycleGap, type LifecycleGapReason, type LifecycleOutcome,
  type MailDeliveryState, type MailGate,
  type MailKind, type MailRejectCode, type MailSummary, type MirroredLifecycleEvent,
  type NotifyEvent, type PeerDeliverable, type ProgramState,
  type RouteFields, type RoutingEvent,
  type RunHealth, type RunItemTally, type RunKind, type RunSignals, type RunState,
  type RunSummary, type RunFindAnswer, type RunHit, type ProgrammesAnswer,
  type SetAccountPoolsRefuseCode,
  type UpdateChannel,
  type BusyUpdateState, type InstallState, type NodeOs, type NodeRole, type ProvenanceState, type RequestKind,
  type SettledUpdateState, type StampRead, type TagFileRead, type UpdatePhase, type UpdateState,
  type AutoMode, type NotifyMode, type DriftFinding, isDriftKind,
  type WorkItemState, type LastReviewReport, type RunRefuseCode,
} from '../../../shared/api.js'; import { programmeNameFromSlug, PEER_MAIL_WINDOW_MS } from '../../../shared/api.js'; import { isNodeRole } from '../../../shared/node-role.js';
import { type ApprovalParkWord, isApprovalParkWord } from '../../../shared/approval-park.js';
import { readStoredClass, type StoredClass } from '../../../shared/overlord.js';

/** One entry in `$REG/<id>.prhistory` (appended by ccd/ccd's `_pr_py`). Re-declared as a TYPE
 *  here rather than parsed twice: `coord/prhistory.ts` owns the reader.
 *
 *  `branch` is the branch at REPLACEMENT, the one the sweep was bound to when this row was written. `prbranch` is the
 *  branch the retired PR was on, recorded at bind (D-5941), and absent from a row written before ccd recorded it. The two
 *  differ across a reset, so only `prbranch` says whose PR a row is: `prRowCounts` (`rundefs.ts`) is the one rule. */
export interface PrLineageEntry { pr: number; branch: string; prbranch?: string; phase: string; recordedAt: number }

/**
 * A run row as the STORE reads it: `RunSummary` (the wire shape) plus
 * `prLineage`, which is server-internal review material — folded once, at
 * close, from `.prhistory` — and deliberately absent from `RunSummary`
 * itself. `RunSummary`'s own docstring says why: it "rides the fleet socket
 * alongside a full session snapshot on every change", and `prLineage` is
 * neither small nor something that changes on every frame. `PrLineageEntry`
 * cannot live in `shared/` without `RunSummary` importing server-only
 * knowledge of `.prhistory`'s shape, so this stays a server-side supertype
 * rather than growing the wire type.
 *
 * `coordProject` (migration 12) is the same idea for a second field: the
 * coordinator's project, stamped at open time from a registry read the caller
 * made, kept here for the board-placement policy to read server-side. It is
 * NOT one of the design's two wire additions, so it stays off `RunSummary`
 * and gets stripped by `toRunSummary` alongside `prLineage`.
 *
 * `sessionBornAt` (child-reclamation spec §5.1, §5.3): the child's BIRTH,
 * write-once per BOUND session — `bindSession` below is the one writer of a
 * NON-NULL birth (`clearSession` and migration 16's backfill also touch the
 * column, both only ever to NULL or to seed it), on `coordProject`'s idiom of
 * a server-side measurement nothing on the wire needs. `childBirthOf`
 * (`coord/childSpent.ts`) reads it, never `dispatchStartedAt`, which keeps its
 * own every-attempt meaning unchanged. `sessionBornFor` rides beside it: the
 * session the birth was recorded FOR, so a cross-build rollback that rebinds
 * `sessionId` through an older build's `clearSession`/`setSession` — which
 * never touch either column — leaves a birth `childBirthOf` can prove is no
 * longer this occupant's own (spec §5.3, the recycled-slug hazard extended
 * across a rollback).
 */
/** One `gone_since` row (D-8071): the first pass of this spell that read the person gone, and the latest. Epoch ms. */
export interface GoneAnchor { readonly firstGoneAt: number; readonly lastGoneAt: number }

/** One closed run whose claimant has not been told (D-8073, spec §11.7): `run_close_untold`'s row. */
export interface UntoldRow {
  readonly runId: number; readonly program: string; readonly wave: number; readonly waveOf: number | null;
  readonly claimant: string; readonly cause: string; readonly detail: string | null; readonly at: number;
}

export interface RunRow extends RunSummary {
  prLineage: PrLineageEntry[]; coordProject: string | null;
  sessionBornAt: number | null; sessionBornFor: string | null;
  /** Migration 23 (D-5298): the open was ACCEPTED with no `claimedByUuid`
   *  (before the fleet carried the client) and journaled so — the claimant was
   *  only shown to be listed, never attributed. Read through on
   *  `coordProject`'s idiom and stripped off the wire by `toRunSummary`.
   *  D-5531: the ask lane fails closed on it (`run-unattributed`). */
  unattributed: boolean;
  /** `schema.ts`'s `runs.closePr` entry (Overlord W2 done tests A, DT7; its slot moves at landing, so it is not named
   *  here): the close's own bound PR, RAW JSON (`ClosePrFacts`), NULL for none, and NULL when the verified claim named no
   *  PR or another one (review 2377 F1).
   *  Parsed only by the done-test reader, which answers a malformed value `unmeasurable`; stripped by `toRunSummary`. */
  closePr: string | null;
}

/** One open run naming a session. NOT a `RunRow`: these four columns are all
 *  the three consumers (`closeRun`, `FleetWatcher.sweepMerged`, the by-hand
 *  archive route) need, and hydrating a whole run to answer "is this
 *  workspace still claimed?" would drag `prLineage` JSON and a `programs`
 *  join through a decision that turns on four integers and a slug. */
export interface OpenSibling {
  id: number; program: string; wave: number; waveOf: number | null;
}

/** The columns `boardPlacement`'s port supply needs from a run, and nothing
 *  else — `OpenSibling`'s own reasoning above, restated for this consumer:
 *  hydrating a whole run (`itemTally`, `unreadMailCount`, batch health, a
 *  `prLineage` JSON parse) to answer "who coordinates this session, and where
 *  do they live" would drag all of that through a decision that turns on three
 *  strings and an id.
 *
 *  DECLARED BY THE CONSUMER (`coord/placement.ts`), re-exported here so the
 *  store's own result type reads in one place. D-2921 also dropped `project`
 *  from it: that column is the WORKER's project, the policy no longer keys
 *  anything on it, and a field nobody reads is an invitation to key on it
 *  again — which is the defect that number was spent on. */
export type { CoordPlacementStamp };

/** `RunRow` -> `RunSummary`: strips `prLineage`, server-internal review
 *  material `RunSummary`'s own docstring says is "deliberately absent" from
 *  the wire shape — "neither small nor something that changes on every
 *  frame." Also strips `coordProject` (migration 12, Task 1): the
 *  coordinator's project, stamped for the board-placement policy to read
 *  server-side, and NOT one of that design's two wire additions — see
 *  `RunRow`'s own docstring. Shared by `GET /api/runs` (`coord/routes.ts`)
 *  and the `runs` WS frame's own emitter (`watch.ts`'s `emitRuns`, Task 10)
 *  rather than each holding its own copy of the strip. Strips `sessionBornAt`
 *  and `sessionBornFor` (migration 16) on the same idiom: server-only
 *  measurements, never sent. And `unattributed` (migration 23), the same. */
export const toRunSummary = (row: RunRow): RunSummary => {
  const { prLineage: _prLineage, coordProject: _coordProject, sessionBornAt: _sessionBornAt,
          sessionBornFor: _sessionBornFor, unattributed: _unattributed, closePr: _closePr, ...summary } = row;
  return summary;
};

type HoldReasonRefusal = Extract<HoldReasonVerdict, { ok: false }>;

export type OpenRunResult =
  | { id: number; program: string; state: RunState; holdReason: string }
  | { refused: 'claimed-by-another' | 'review-in-flight' | 'cap-review-rounds' | 'owns-another-programme'; by: string }
  // Programme lifecycle W1 (D-8983, D-8993): the programme's decision and its owner refuse the open.
  | { refused: 'programme-paused' | 'programme-unknown' | 'programme-provisional' | 'not-your-programme'; by?: string }
  | { refused: 'plan-closed' | 'wave-epic-mismatch' | 'ticket-unavailable'; by?: undefined }
  // Overlord W2, request ids A (review 4246 F1): the request named is not the admitted programme's, or could not be read.
  | { error: RequestRefusal | 'run-unreadable'; detail: string }
  | HoldReasonRefusal;

/** A fresh run's exact id is known only after its INSERT. Throwing this private
 * sentinel makes `tx` roll that INSERT and the programme up together, while the
 * public seam still returns the same typed refusal as the no-write duplicate arm. */
class OpenRunHoldRefused extends Error {
  constructor(readonly refusal: HoldReasonRefusal) {
    super(refusal.detail);
  }
}

/** D-8181: thrown inside `openRun`'s transaction when the plan facts re-checked at the insert no longer hold, so the run
 *  insert rolls back with the programme row and the typed refusal is answered (the `OpenRunHoldRefused` idiom). */
class OpenRunPlanRefused extends Error {
  constructor(readonly refused: 'plan-closed' | 'wave-epic-mismatch' | 'ticket-unavailable' | 'owns-another-programme',
    readonly by?: string) { super(refused); }
}

export type AdvanceResult =
  | { ok: true; from: RunState; to: RunState }
  | { ok: false; error: 'bad-transition'; from: RunState; to: RunState }
  | { ok: false; error: 'unknown-run' }
  /** `closeRun`'s compare-and-set (workspace lifecycle spec 2026-09-24 §5.4, "No successor"): the run's `claimedBy`
   *  is no longer the id the caller expected — a successor took the programme — so nothing was written. */
  | { ok: false; error: 'claimant-changed'; claimedBy: string | null };

/** `advanceLanding`'s answer: an `AdvanceResult` that carries what the landing line recorded when it succeeded, and
 *  the one refusal of its own (D-7619), which the route sends on `reject.code`. */
export type LandingAdvanceResult =
  | (Extract<AdvanceResult, { ok: true }> & { landing: LandingWrite })
  | Exclude<AdvanceResult, { ok: true }>
  | { ok: false; error: Extract<RunRefuseCode, 'ejection-not-merging'>; from: RunState }
  | ({ ok: false } & LandingInfrastructureFailure)
  | { ok: false; error: 'landing-recovery-unresolved' | 'landing-identity-conflict' | 'landing-id-overflow' };

/** `advanceLanding`'s run arm: today's input, named. */
export interface LandingRunAdvance { runId: number; to: RunState; causedBy: string; landing: LandingAdvance }

/** `advanceLanding`'s land arm answer (landing order wave 5h): what the mark recorded, or why the line refused it. */
export type LandingLandResult =
  | { ok: true; landing: LandingLandWrite }
  | ({ ok: false } & LandingInfrastructureFailure)
  | { ok: false; error: 'landing-recovery-unresolved' | 'landing-identity-conflict' };

/** `advanceLanding`'s answer by the arm its input names. */
export type AdvanceLandingResultOf<I> = I extends LandingLand ? LandingLandResult : LandingAdvanceResult;

/** `setAccountPools`'s answer (T6-R4, fix round 1; `error`'s vocabulary moved
 *  to `shared/api.ts`'s `SetAccountPoolsRefuseCode` in fix round 2 — see C1
 *  below). Wave 1 allows at most one pool per account —
 *  `pool_edges_one_per_account`'s own partial-unique shape — and a caller
 *  that asks for more gets this NAMED refusal instead of the raw `UNIQUE
 *  constraint failed` the store used to let escape.
 *
 *  C2 (fix round 2): the type system will NOT stop a caller from discarding
 *  this return value outright. Reading `.epoch` without narrowing `.ok` is a
 *  compile error, but `store.setAccountPools(input, log);` with the result
 *  unbound compiles clean and silent — a refusal then reads as a success at
 *  the call site, because nothing ran. THE RESULT MUST BE BOUND AND ITS `.ok`
 *  DISCRIMINATED before any effect is drawn from a call to this method. */
export type SetAccountPoolsResult =
  | { ok: true; epoch: number }
  | { ok: false; error: SetAccountPoolsRefuseCode; pools: readonly string[] };

/** Design 2026-09-20 §7 (W2). One element of a release listing, in the shape
 *  the catalogue poller (`update/catalogue.ts`) has already parsed and
 *  defensively validated; `applyReleaseListing` re-checks what the TABLE needs
 *  (a tag, a channel, an integer `publishedAt`) and refuses the whole listing
 *  otherwise. `draft` is GitHub's own flag: a draft is stored `yanked = 1`,
 *  never offered. `tarballUrl` is `null` (fix round 1, D-3216, F10) when the
 *  poller's own parse refused the listed download URL — a scheme other than
 *  `https:`, a non-ASCII or control byte, userinfo, or a length over
 *  `DOWNLOAD_URL_MAX` — because a release itself is real even when its one
 *  untrusted field is not; the release stays listed and this column alone
 *  goes NULL, never `''`, which the table's `NOT NULL` column cannot hold
 *  directly (`schema.ts`'s `tarballUrl TEXT NOT NULL` — untouched this wave):
 *  `''` is the ONE on-disk sentinel for "no url", written and read back at
 *  this single seam (the `INSERT` and `releases()` below) and never handed to
 *  a caller as anything but `null`. */
export interface ReleaseListingRow {
  tag: string; channel: UpdateChannel; publishedAt: number; commitSha: string | null;
  tarballUrl: string | null; bundleListed: boolean; notes: string | null; draft: boolean;
}

/** What the listing COVERS (D-3185). `complete` = the listing is
 *  the whole catalogue (GitHub answered fewer elements than a page), so
 *  every known row missing from it was yanked. `newest-page` = a full page:
 *  only a known row published at or after the oldest LISTED one can have been
 *  observed missing; an older row fell off the page, it was not yanked.
 *  `single` (fix round 1, D-3215) = ONE release upserted with NO absence
 *  judgment at all — the `/releases/latest` probe, which names one release
 *  outside any window and proves nothing about any other row's presence;
 *  the yank `UPDATE` below never runs under it. A listing of any length
 *  other than 1 under `single` is refused outright (`single-not-one`) —
 *  the coverage name is a promise about its own argument, not just about
 *  what happens next (fix round 1, review round 2, minor). `withdrawn`
 *  (fix round 1, item 5, ruling A, D-3215) = an EMPTY listing that yanks
 *  EXACTLY the one tag named by `withdrawTag`, and nothing else — the
 *  poller's own targeted `GET /releases/tags/{K}` answered 404, confirming
 *  the kept tag K itself is gone (never inferred from its mere absence off
 *  `/releases/latest` or off a listing page, which prove nothing about a
 *  release outside their own window). */
export type ListingCoverage = 'complete' | 'newest-page' | 'single' | 'withdrawn';

/** `applyReleaseListing`'s answers. `yanked` counts rows THIS listing newly
 *  marked absent; `unyanked` counts rows that were yanked and are listed again,
 *  not as drafts. Every refusal is decided before the transaction opens, so a
 *  refused listing writes nothing at all — not even its valid rows. */
export type ApplyReleaseListingResult =
  | { ok: true; upserted: number; yanked: number; unyanked: number }
  | { ok: false; why: 'bad-tag'; tag: string }
  | { ok: false; why: 'duplicate-tag'; tag: string }
  | { ok: false; why: 'bad-row'; tag: string; field: 'channel' | 'publishedAt' | 'tarballUrl' }
  | { ok: false; why: 'empty-listing'; known: number }
  | { ok: false; why: 'single-not-one'; count: number }
  | { ok: false; why: 'withdrawn-not-empty'; count: number };

/** One `releases` row on the way OUT. `channel` is `null` for a stored token
 *  outside `UpdateChannel` — the ClaimState stance (`ClaimEndResult`, below):
 *  no we-do-not-know member, so nothing, never the fleet default
 *  (D-3181). `refused` is a DISPLAY roll-up of
 *  `node_release_refusals` for live nodes — never an eligibility predicate;
 *  the resolver asks `refusalsFor(nodeId)` about the one node it resolves.
 *  `tarballUrl` is `null` for the on-disk `''` sentinel (D-3216, F10) — the
 *  one place that folds it back, so nothing outside this file ever reads the
 *  sentinel value itself. */
export interface ReleaseRow {
  tag: string; version: string; channel: UpdateChannel | null; publishedAt: number; commitSha: string | null;
  tarballUrl: string | null; bundleListed: boolean; notes: string | null; yanked: boolean; observedAt: number;
  notifiedAt: number | null;
  refused: { by: string; at: number }[];
}

export interface RefusalRow { nodeId: string; tag: string; at: number; detail: string }

/** `inserted: false` = this node had already refused this tag: its FIRST
 *  verdict (time and detail) stands. */
export type RefuseReleaseResult =
  | { ok: true; inserted: boolean }
  | { ok: false; why: 'bad-tag' }
  | { ok: false; why: 'unknown-node' };

export type ClearRefusalsResult =
  | { ok: true; cleared: number }
  | { ok: false; why: 'unknown-node' };

/** Design 2026-09-20 §13 (W3). `markReleaseNotified`'s answers. `bad-tag` is
 *  decided before any SQL. `already-notified` carries the value that STANDS —
 *  the first marker's, which this call did not change — so a caller that lost
 *  the race knows when the tag was announced; `unknown-release` means no
 *  catalogue row carries the tag. Both are read back after the zero-change
 *  write, inside its transaction. The C2 warning `setAccountPools` carries
 *  applies: the type system will NOT stop a caller discarding this value, so
 *  bind it and discriminate `.ok` before anything is sent. */
export type MarkReleaseNotifiedResult =
  | { ok: true; notifiedAt: number }
  | { ok: false; why: 'bad-tag'; tag: string }
  | { ok: false; why: 'unknown-release'; tag: string }
  | { ok: false; why: 'already-notified'; notifiedAt: number };

/** The columns `releases()` reads, as SQLite hands them back. */
interface RawReleaseRow {
  tag: string; version: string; channel: string; publishedAt: number; commitSha: string | null;
  tarballUrl: string; bundleListed: number; notes: string | null; yanked: number; observedAt: number;
  notifiedAt: number | null;
}

/** Design 2026-09-20 §8 (W2). A node's `~/.ccrc/update.json`, validated by the
 *  inventory sweep. Times are epoch MS here — the sweep converts the file's
 *  unix seconds (×1000, the second's FIRST ms) at its one validator, so this
 *  store holds ms in every column. */
export interface NodeReport {
  phase: UpdatePhase; target: string | null; startedAt: number | null; updatedAt: number | null; detail: string | null;
  /** R37 (D-8386): the supervisor sweep's record (`update.json`'s `sweep` key, `isUpdateSweepWord`); null = not
   *  measured. Stored beside the five, never read by the phase table. */
  sweep: string | null;
}

/** One sweep's measurement of one node: the MEASUREMENT and REPORT column
 *  groups (§6) and nothing else — which is what makes `upsertNodeMeasurement`
 *  the writer that can never move a lease, a resolution, a request or an
 *  identity. `nodeId` is a measured node-id (`NODE_ID_RE`), or the connection
 *  label when none was measured (a pre-W1 node, keyed by label, §8). */
export interface NodeMeasurement {
  nodeId: string;
  role: NodeRole; label: string;
  currentVersion: string | null; currentSha: string | null; currentRef: string | null;
  currentBuiltAt: string | null; currentDirty: boolean | null;
  stampRead: StampRead; installState: InstallState; provenance: ProvenanceState;
  /** Validated words (`validCapWords`); `[]` is stored as `''`. */
  caps: readonly string[];
  /** `null` = no agent by construction (the server's own row, decision 11);
   *  `[]` = an agent too old to say. Stored NULL and `''` — never folded. */
  agentOps: readonly string[] | null;
  highestVersion: string | null; previousVersion: string | null;
  /** fix round 1, D-3213 (re-review N-1): the STORED read state of the
   *  floor/previous files — a fact about the ROW, not just about the sweep
   *  that last touched it. `highestVersion`/`previousVersion` NULL means "no
   *  floor" only when the matching `*Read` is `absent`; `unmeasured` means
   *  NEVER MEASURED — no sweep, this one or an earlier one, has read this
   *  file — because `applyMeasurement` carries the PAIR (value AND state)
   *  forward from the row when THIS sweep's own raw read comes back
   *  `unmeasured` and the row already held something better, rather than
   *  overwrite a floor a past sweep did measure with `unmeasured`/NULL. */
  floorRead: TagFileRead; previousRead: TagFileRead;
  os: NodeOs;
  measuredAt: number;
  /** `null` = no `update.json` on the node. */
  report: NodeReport | null;
}

/** One `nodes` row on the way OUT. Every enum column reads through its L0 guard
 *  to the fallback §6 names (D-3181): `role`, `channel`,
 *  `requestedKind` → `null`; `stampRead` → `unreadable`; `installState`,
 *  `provenance`, `os`, `updateState` and a non-NULL `reportedPhase` →
 *  `unknown`. `measuredAt: null` = never measured; `reportedPhase: null` = no
 *  report file, distinct from `unknown` = a phase this build cannot name. */
export interface NodeRow {
  nodeId: string; role: NodeRole | null; label: string;
  currentVersion: string | null; currentSha: string | null; currentRef: string | null;
  currentBuiltAt: string | null; currentDirty: boolean | null;
  stampRead: StampRead; installState: InstallState; provenance: ProvenanceState;
  caps: string[]; agentOps: string[] | null; highestVersion: string | null; previousVersion: string | null;
  floorRead: TagFileRead; previousRead: TagFileRead; os: NodeOs;
  measuredAt: number | null; reachable: boolean; unreachableSince: number | null;
  reportedPhase: UpdatePhase | null; reportedTarget: string | null; reportedStartedAt: number | null;
  reportedUpdatedAt: number | null; reportedDetail: string | null;
  /** R37 (D-8386): null = not measured, and any stored text this build cannot read as a sweep word. */
  reportedSweep: string | null;
  updateState: UpdateState; updateTarget: string | null; updateStartedAt: number | null; updateDetail: string | null;
  channel: UpdateChannel | null; desiredTag: string | null; resolveDetail: string | null;
  requestedTag: string | null; requestedKind: RequestKind | null; requestedAt: number | null;
  supersededBy: string | null;
}

/** The resolved group (§6) — the resolver's answer for one node, and
 *  `Resolution`'s first three fields structurally (Task 12). */
export interface NodeResolvedColumns { channel: UpdateChannel | null; desiredTag: string | null; resolveDetail: string | null }

export type UpsertNodeResult =
  | { ok: true; created: boolean }
  | { ok: false; why: 'superseded'; supersededBy: string };

/** `how` says what happened to the LABEL-keyed row; `retired` counts OTHER live
 *  rows carrying the same label under a different node id, now superseded by
 *  this one — a box uninstalled and re-installed mints a new id, and its old
 *  identity must not stay live beside the new one for ever
 *  (D-3193). `revived` is true only when the `nodeId` row itself was
 *  superseded and this call cleared it — a retired identity that comes back
 *  is revived, never left to close a cycle with the id that superseded it. */
export type RekeyNodeResult =
  | { ok: true; how: 'rekeyed' | 'superseded' | 'no-label-row'; retired: number; revived: boolean }
  | { ok: false; why: 'bad-node-id' };

/** `label-key-taken` = no live row carries the label AND the label-keyed
 *  placeholder cannot be written, because a row already holds that key —
 *  superseded (`supersededBy` names its heir) or, `null`, live under another
 *  label. Never folded into success: the caller would report a row that is
 *  not there. */
export type MarkUnreachableResult =
  | { ok: true; nodeId: string; created: boolean; since: number }
  | { ok: false; why: 'label-key-taken'; supersededBy: string | null };

export type ReleaseLeaseResult =
  | { ok: true; state: SettledUpdateState }
  | { ok: false; why: 'unknown-node' }
  | { ok: false; why: 'superseded'; supersededBy: string }
  | { ok: false; why: 'not-busy'; state: UpdateState }
  | { ok: false; why: 'stale-report'; updateStartedAt: number };

export type SettleNodeResult =
  /** D-7678: `keptRequest` — a request written beside the running lease survived it (see `settleNode`). */
  | { ok: true; clearedRequest: boolean; keptRequest: boolean }
  | { ok: false; why: 'unknown-node' }
  | { ok: false; why: 'superseded'; supersededBy: string }
  | { ok: false; why: 'halted'; state: 'failed' | 'reverted' }
  | { ok: false; why: 'stale-report'; updateStartedAt: number };

export type ResolveNodeResult =
  | { ok: true; changed: boolean }
  | { ok: false; why: 'unknown-node' }
  | { ok: false; why: 'superseded'; supersededBy: string };

export type AckNodeResult =
  | { ok: true; clearedRequest: boolean; clearedRefusals: number }
  | { ok: false; why: 'unknown-node' }
  | { ok: false; why: 'superseded'; supersededBy: string }
  | { ok: false; why: 'busy'; state: BusyUpdateState };

/** Design 2026-09-20 §6/§12 (programme wave 5). `requestNode`'s answers.
 *  `replaced` is the request that stood before this one and is now
 *  overwritten — `null` when none stood; its `kind` is `null` when the stored
 *  word is one this build cannot name (the reader's fallback, D-3181), never
 *  folded into a word it is not. `bad-tag`/`bad-kind` are decided before any
 *  SQL; `unknown-node`/`superseded` are read back after the zero-change
 *  write. The C2 warning `setAccountPools` carries applies: bind the value and
 *  discriminate `.ok` before answering the operator. */
export type RequestNodeResult =
  | { ok: true; replaced: { tag: string; kind: RequestKind | null } | null }
  | { ok: false; why: 'unknown-node' }
  | { ok: false; why: 'superseded'; supersededBy: string }
  | { ok: false; why: 'bad-tag' }
  | { ok: false; why: 'bad-kind' };

/** `dispatchNode`'s answers — THE lease acquire (design §10). `busy` names
 *  the first live row holding a lease (`heldBy`, by nodeId) — this node's own
 *  or another's: one node at a time, fleet-wide. `no-request` is a rollback
 *  with no matching operator rollback request
 *  (D-3376). Every refusal writes nothing. */
export type DispatchNodeResult =
  | { ok: true }
  | { ok: false; why: 'busy'; heldBy: string }
  | { ok: false; why: 'no-request' }
  | { ok: false; why: 'unknown-node' }
  | { ok: false; why: 'superseded'; supersededBy: string }
  | { ok: false; why: 'bad-tag' }
  | { ok: false; why: 'bad-kind' };

/** `noteDispatchRefusal`'s answers (D-3375).
 *  `changed: false` = the row already said this, and nothing was written.
 *  `not-idle` carries the state that refused the note: a `failed`/`reverted`
 *  row's detail is the verdict the halt reads, and a busy row's is its
 *  lease's — neither is the dispatcher's to overwrite. */
export type NoteDispatchRefusalResult =
  | { ok: true; changed: boolean }
  | { ok: false; why: 'unknown-node' }
  | { ok: false; why: 'superseded'; supersededBy: string }
  | { ok: false; why: 'not-idle'; state: UpdateState };

/** `noteLeaseDetail`'s answers (D-3413). `stale-report` = the row holds a busy lease that is not the one the caller
 *  acquired (`updateStartedAt` names the one it holds); `not-busy` = a report or the deadline already settled the row,
 *  and its verdict is not the dispatcher's to overwrite. Every refusal writes nothing. */
export type NoteLeaseDetailResult =
  | { ok: true }
  | { ok: false; why: 'unknown-node' }
  | { ok: false; why: 'superseded'; supersededBy: string }
  | { ok: false; why: 'not-busy'; state: UpdateState }
  | { ok: false; why: 'stale-report'; updateStartedAt: number | null };

/** `handOffLease`'s answers (D-3412). The heir's arms are read back first: `unknown-node`, `superseded` (the heir
 *  itself was retired again) and `halted` (a row that HALTS — `reverted`, or `failed` whose detail does not begin
 *  `provenance:` — keeps its verdict; a lease is never written over one). `no-lease-to-hand` = the donor is not a BUSY row of the heir's label that was retired TOWARD the heir
 *  (absent, live, settled, retired toward another node, or another box's row). Every refusal writes nothing. */
export type HandOffLeaseResult =
  | { ok: true }
  | { ok: false; why: 'unknown-node' }
  | { ok: false; why: 'superseded'; supersededBy: string }
  | { ok: false; why: 'halted'; state: UpdateState }
  | { ok: false; why: 'no-lease-to-hand' };

/** A partial intent write. `undefined` = leave the field as it stands;
 *  `pinnedTag: null` = CLEAR the pin — two different requests, never folded. */
export interface UpdateIntentPatch { channel?: UpdateChannel; pinnedTag?: string | null; auto?: AutoMode; notify?: NotifyMode }

/** One `update_intent` row as the READ side sees it (D-3181):
 *  an out-of-vocabulary `channel` reads `null` (spec §6's ClaimState stance —
 *  never the fleet default, which would be fail-open), `auto` reads `'off'`
 *  (nothing unattended), `notify` reads `'channel'` (the operator hears of more,
 *  never of nothing). `pinnedTag` is returned as stored: a malformed pin is
 *  still a pin, and the resolver finds it ineligible rather than reading it as
 *  "unpinned, so newest". */
export interface UpdateIntentRow {
  scope: string; channel: UpdateChannel | null; pinnedTag: string | null; auto: AutoMode; notify: NotifyMode;
  setAt: number; setBy: string;
}

/** `setIntent`'s answer. Every refusal is its own arm, each word a member of
 *  the ONE update-store vocabulary (`UpdateStoreRefuseCode`, `shared/api.ts`,
 *  ruling R5), and every one but the two journal arms is decided before the
 *  transaction opens, so a refused write leaves no journal line.
 *
 *  `setAccountPools`'s C2 warning applies verbatim: the type system will NOT
 *  stop a caller discarding this value — `store.setIntent(…);` unbound compiles
 *  clean — so THE RESULT MUST BE BOUND AND ITS `.ok` DISCRIMINATED before any
 *  effect is drawn from the call. */
export type SetIntentResult =
  | { ok: true; row: UpdateIntentRow; epoch: number }
  | { ok: false; why: 'empty-patch' }
  | { ok: false; why: 'bad-field'; field: keyof UpdateIntentPatch }
  | { ok: false; why: 'unknown-scope'; scope: string }
  | { ok: false; why: 'no-channel'; scope: string; base: string }
  | { ok: false; why: 'journal-unreadable'; detail: string }
  | { ok: false; why: 'journal-unwritable'; detail: string };

/** The columns `NODE_COLUMNS` names, as SQLite hands them back. */
interface RawNodeRow {
  nodeId: string; role: string; label: string;
  currentVersion: string | null; currentSha: string | null; currentRef: string | null;
  currentBuiltAt: string | null; currentDirty: number | null;
  stampRead: string; installState: string; provenance: string; caps: string; agentOps: string | null;
  highestVersion: string | null; previousVersion: string | null; floorRead: string; previousRead: string; os: string;
  measuredAt: number | null; reachable: number; unreachableSince: number | null;
  reportedPhase: string | null; reportedTarget: string | null; reportedStartedAt: number | null;
  reportedUpdatedAt: number | null; reportedDetail: string | null; reportedSweep: string | null;
  updateState: string; updateTarget: string | null; updateStartedAt: number | null; updateDetail: string | null;
  channel: string | null; desiredTag: string | null; resolveDetail: string | null;
  requestedTag: string | null; requestedKind: string | null; requestedAt: number | null;
  supersededBy: string | null;
}

/** A stored word list back to words: `null` stays `null` (agentOps: no agent),
 *  `''` is `[]`, and anything that no longer passes `validCapWords` reads `[]`
 *  — §8's one-bad-word-drops-the-file rule, applied again on the way out. */
function wordsOf(text: string | null): string[] | null {
  if (text === null) return null;
  return validCapWords(text === '' ? [] : text.split(' ')) ?? [];
}

function nodeRowOf(r: RawNodeRow): NodeRow {
  return {
    nodeId: r.nodeId, role: isNodeRole(r.role) ? r.role : null, label: r.label,
    currentVersion: r.currentVersion, currentSha: r.currentSha, currentRef: r.currentRef,
    currentBuiltAt: r.currentBuiltAt, currentDirty: r.currentDirty === null ? null : r.currentDirty === 1,
    stampRead: isStampRead(r.stampRead) ? r.stampRead : 'unreadable',
    installState: isInstallState(r.installState) ? r.installState : 'unknown',
    provenance: isProvenanceState(r.provenance) ? r.provenance : 'unknown',
    caps: wordsOf(r.caps) ?? [], agentOps: wordsOf(r.agentOps),
    highestVersion: r.highestVersion, previousVersion: r.previousVersion,
    // fix round 1, D-3213: an out-of-vocabulary token reads `unmeasured` — the
    // direction that never licenses a floor this build cannot vouch for.
    floorRead: isTagFileRead(r.floorRead) ? r.floorRead : 'unmeasured',
    previousRead: isTagFileRead(r.previousRead) ? r.previousRead : 'unmeasured',
    os: isNodeOs(r.os) ? r.os : 'unknown',
    measuredAt: r.measuredAt, reachable: r.reachable === 1, unreachableSince: r.unreachableSince,
    reportedPhase: r.reportedPhase === null ? null : (isUpdatePhase(r.reportedPhase) ? r.reportedPhase : 'unknown'),
    reportedTarget: r.reportedTarget, reportedStartedAt: r.reportedStartedAt,
    reportedUpdatedAt: r.reportedUpdatedAt, reportedDetail: r.reportedDetail,
    reportedSweep: isUpdateSweepWord(r.reportedSweep) ? r.reportedSweep : null,
    updateState: isUpdateState(r.updateState) ? r.updateState : 'unknown',
    updateTarget: r.updateTarget, updateStartedAt: r.updateStartedAt, updateDetail: r.updateDetail,
    channel: isUpdateChannel(r.channel) ? r.channel : null, desiredTag: r.desiredTag, resolveDetail: r.resolveDetail,
    requestedTag: r.requestedTag, requestedKind: isRequestKind(r.requestedKind) ? r.requestedKind : null,
    requestedAt: r.requestedAt, supersededBy: r.supersededBy,
  };
}

/** A read-back state that halts (`settleNode`'s refusal arm), or `null`. */
function haltedOf(s: UpdateState): Exclude<SettledUpdateState, 'idle'> | null {
  return (HALTED_UPDATE_STATES as readonly string[]).includes(s) ? (s as Exclude<SettledUpdateState, 'idle'>) : null;
}

/** A read-back state that is busy (`ackNode`'s refusal arm), or `null`. */
function busyOf(s: UpdateState): BusyUpdateState | null {
  return (BUSY_UPDATE_STATES as readonly string[]).includes(s) ? (s as BusyUpdateState) : null;
}

/** The reclaim's three answers. `kind`, not `error`, because these are not
 *  `advance`'s arms and folding them into `AdvanceResult` would put two
 *  vocabularies behind one discriminant. `unknown-run` is spelled the way its
 *  `MailRejectCode` twin is (shared/api.ts:4260); `no-claimant` is this wave's
 *  own word, admitted to `mail-routes.test.ts`'s scanner through the exported
 *  `isReclaimRefuseCode` guard rather than an allowlist entry — the standing
 *  remedy that file states for every union after the first. */
export type ReclaimProgramResult =
  | { ok: true; program: string; runIds: number[]; from: string }
  | { ok: false; kind: 'unknown-run' }
  | { ok: false; kind: 'no-claimant' }
  /** Programme lifecycle W1 (R11 rule 4, D-8993): the heir owns another live real programme, or claims an open run in a
   *  programme other than this one that it does not own. `by` names it. Nothing was written. */
  | { ok: false; kind: 'owns-another-programme'; by: string };

/** What one rebind of a session's programme binding decided and wrote (D-9495): the policy's
 *  decision and, for each move it asked, the writer's answer. `session` is null only when the generation's own row could not be
 *  read, which refuses as unmeasured. */
/** The registry's reading of one session at a generations pass, as the go-live rebind asks it (D-9495): the row's conversation
 *  uuid, and its current incarnation, which the stranding reads (`continuityStore.ts#registryRowOfSession`). */
export interface RegistryReading { readonly uuid: RegistryUuidRead; readonly incarnation: IncarnationRead }

export interface SessionRebind {
  readonly session: string | null;
  readonly decision: RebindDecision;
  readonly results: readonly { readonly slug: string; readonly result: lifecycle.RebindResult }[];
}

/** Thrown inside the tick's transaction when the tick's rebind is refused (`tickRebindVerdict`, review A4), so the whole tick
 *  rolls back and the item stays open for the operator to tick again: a tick that stood with its rebind refused would leave the
 *  item in `checking`, where it can be ticked no more, and the coordinator still refused. Caught by `CoordStore#tickWithMail`. */
class TickRebindRefused extends Error {
  constructor(readonly rebound: SessionRebind, readonly verdict: Extract<TickRebindVerdict, { kind: 'refuse' }>) { super(verdict.why); }
}

/** The actor a go-live rebind records: the continuity lane, a system act. */
const RENEWAL_ACTOR: lifecycle.ProgrammeActor = { kind: 'system', id: 'renewal' };

/** The move's attribution (programme lifecycle W1 review, S8): who moved the binding, recorded on its `coordinator` event,
 *  and the heir's measured uuid, the incarnation the binding names (D-8985). Absent: `system`/`unmeasured`, a null uuid. */
export interface ReclaimMoveOpts {
  readonly toUuid?: string | null;
  readonly actor?: lifecycle.ProgrammeActor;
  readonly why?: string;
  /** Programme lifecycle W2 review: runs inside the move's transaction after it, handed every session whose OPEN run the move
   *  took (`holding`, the heir excluded), so a door's mail to them is queued with the move or not at all. */
  readonly onMoved?: (moved: { readonly holding: readonly string[] }) => void;
  /** Programme lifecycle W3 (spec §13): the hand-over door's, so a conflict's party may be given a programme whose runs it holds. */
  readonly party?: boolean;
  /** The operator's hand-over door alone (D-9495, B2): handed to the SAME session id, the
   *  binding takes `toUuid`, the heir's measured registry uuid, when it differs from the bound one (a renewed coordinator).
   *  Absent, the identity path keeps the binding's own uuid (W1 review S3; `incarnationRebindPolicy.ts#identityPathUuid`). */
  readonly rebindIncarnation?: boolean;
}

/** The three terminal members, ONCE (spec §3.2). The SQL literal in
 *  `setWorkItemState`'s `WHERE` is BUILT from this list and `settleItems`'
 *  pre-pass READS it, so the guard and the precheck cannot drift — and
 *  `single-definition.test.ts` pins that this is the only place the trio is
 *  spelled as one adjacent list under any of the four roots. */
export const TERMINAL_ITEM_STATES = ['done', 'failed', 'abandoned'] as const satisfies
  readonly WorkItemState[];

/** `setWorkItemState` stops returning `void` — the exact defect
 *  `architecture:25-30` names for `markDelivered`. A refusal that the caller
 *  cannot see is a refusal that reads as a success. */
export type SetWorkItemResult =
  | { ok: true; state: WorkItemState }
  | { ok: false; why: 'unknown-item' }
  | { ok: false; why: 'terminal'; state: WorkItemState };

export interface SettleItem { id: number; state: WorkItemState; claimedBy: string | null }

/** A batch is all-or-nothing, so its refusal names WHICH id refused it —
 *  "partial success on a ledger write is how tallies drift" (spec §3.2), and
 *  a caller told only that something in its body was bad cannot fix it. */
export type SettleItemsResult =
  | { ok: true; items: RunItemTally }
  | { ok: false; itemId: number; why: 'unknown-item' }
  | { ok: false; itemId: number; why: 'terminal'; state: WorkItemState };

/** Build 9 wave 7 (D12). The failure arms are `decideClaim`'s own, verbatim —
 *  the store adds nothing to a refusal and takes nothing from it (the payloads
 *  pass through untouched; only the `ok`/`why` discriminant is the store's,
 *  so this union reads like its `SetWorkItemResult` neighbours). */
export type ClaimAttemptResult =
  /** `lapsedSince` (D-8392): the caller's own claims that lapsed within the last `CLAIM_LEASE_MS` on paths this
   *  attempt took again, read inside the same transaction as the grant (`ownLapsesUnder`); empty when none.
   *  `rechained` (D-8395): the caller's own claims this attempt carried into a new window, each `{from, to}`; empty
   *  when none was. */
  | { ok: true; claims: ClaimSummary[]; lapsedSince: readonly ClaimLapse[]; rechained: readonly ClaimRechain[] }
  | { ok: false; why: 'bad-path'; paths: readonly string[] }
  | { ok: false; why: 'conflict'; conflicts: readonly ClaimConflict[] };

/** Release and break share this shape — `setWorkItemState`'s refusal family:
 *  a caller must be able to see that ITS call was not the one that landed.
 *  `state` on the not-live arm is `null` for exactly ONE condition, a stored
 *  token this build cannot model (a newer build's word — coord/db.ts rule 3:
 *  a rollback must be able to READ, and reading is `isClaimState`, never a
 *  cast; `ClaimState` has no designated we-do-not-know member to degrade to,
 *  by the L0 pin). */
export type ClaimEndResult =
  | { ok: true; state: 'released' | 'broken' }
  | { ok: false; why: 'unknown-claim' }
  | { ok: false; why: 'not-live'; state: ClaimState | null };

/** One `ledger_alloc` row on the way OUT — the L0 wire row's own fields
 *  (`DeviationAllocation`) minus `stale`, which is DERIVED by the READER
 *  from a clock this store does not own (`allocatedAt + LEDGER_STALE_MS`,
 *  the watcher's and the route's policy, never stored) — and with `state`
 *  read through the same we-do-not-know rule as every enum column in this
 *  file: `DeviationAllocState` has no designated unknown member (the L0 pin
 *  stores exactly two words), so the store's row widens it rather than
 *  degrading a token a newer build wrote to a guess. */
export interface LedgerRow extends Omit<DeviationAllocation, 'state' | 'stale'> {
  state: DeviationAllocState | 'unknown';
}

/** The ok payload of `allocateDeviations` — one allocated BLOCK. The L0
 *  wire row is one row PER NUMBER; the allocator decides per BLOCK
 *  (contiguous `numbers` from one floor read), so the ok arm carries the
 *  block's shared identity plus the numbers, not N copies of a row. */
export interface AllocatedBlock extends Pick<DeviationAllocation,
  'project' | 'title' | 'allocatedTo' | 'runId' | 'allocatedAt'> {
  numbers: readonly number[];
  floor: number;
}

/** The failure arms are `decideAllocation`'s own (`ledger.js`), re-keyed to
 *  this file's `ok`/`why` house shape — the `ClaimAttemptResult` stance: the
 *  store adds nothing to a refusal and takes nothing from it. */
export type AllocateResult =
  | { ok: true; allocation: AllocatedBlock }
  | { ok: false; why: 'not-seeded' }
  | { ok: false; why: 'bad-count' };

/** One `asks` row, options JSON-decoded and `state` read through `isAskState`
 *  — never a bare cast, the same we-do-not-know rule every enum column in
 *  this file follows (schema.ts's own comment on the column). */
export interface AskRow {
  id: number; at: number; childId: string; parentId: string; runId: number | null;
  askKey: string; askAt: number; dialogId: string;
  question: string; options: string[];
  state: AskState;
  answeredBy: string | null; answer: string | null;
  answeredAt: number | null; releasedAt: number | null;
  /** D-5290: why the row was MINTED `released`; `null` for every row the hold
   *  minted, whatever happened to it after. Read through `isAskReleaseReason`. */
  releaseReason: AskReleaseReason | null;
  /** The row's revision (Overlord W2): raised by each write that changes what an answer acts on, 0 at insert. */
  revision: number;
  /** The class the parent released it with (the ask list, collaboration spec §4.3): O1 to O8, `unclassed` in shadow, `unknown`
   *  for a word this build cannot read, NULL for an ask its parent never released or one from before the column. Its proof is
   *  O7's `notInferable` or O8's `reservedBy`. One writer: `declineAsk`. */
  releaseClass: StoredClass | 'unknown' | null;
  releaseClassProof: string | null;
}
/** The class `declineAsk` writes with the parent's release, as `askClass.ts#classToStore` answers it. */
export interface AskReleaseClass { readonly cls: StoredClass; readonly proof: string | null }

/** `takeAskForAnswer`'s two refusals are DIFFERENT conditions a caller acts on
 *  differently (D-2170/D-2171): `not-held` means THE ROW IS NO LONGER
 *  PRE-EMPTIBLE; `ask-moved` is the child repainting an identical question,
 *  so the menu on screen may be a different instance. Collapsing them would
 *  be an overloaded value at a seam.
 *
 *  `not-held` is NOT "another principal already took this row" — this
 *  docstring said exactly that for a wave, and the gloss SPREAD from here
 *  into the shipped coordinator contract (whole-branch review M3, corrected
 *  in `ccd/coordinator-skill/references/wave-lifecycle.md` too). Since D-5289
 *  (late answer wins) the CAS source is `'held'` OR `'released'` (a lapse
 *  leaves the row answerable until a principal acts), and the two terminal
 *  decisions are named apart: `declined` (the parent released the question
 *  itself) and `already-answered` (someone already ruled). What still answers
 *  `not-held` is `answering` (the lost race the old sentence described, the
 *  one refusal a retry can win), `stale` (the dialog is gone) and `unknown`
 *  — which is precisely why the false gloss mattered on a surface a
 *  coordinator reads. */
export type AskTakeResult =
  | { ok: true; row: AskRow; from: AskTakeSource }
  | { ok: false; why: 'unknown-ask' | 'not-held' | 'ask-moved' | 'declined' | 'already-answered' };

/** The two states a principal may take a row from (D-5289, late answer wins):
 *  `held` inside the window, `released` once the lapse has fired the
 *  operator's push but before either principal has acted. A take remembers
 *  which, so `untakeAsk`'s rollback restores the row to where it was — a
 *  refused press after the lapse must not put the row back in `held`, where
 *  the chip would claim the parent may still pre-empt a push that already
 *  fired. `declined` is NOT a source: the parent handed the question over. */
export type AskTakeSource = 'held' | 'released';

/**
 * D-2545 — THE FIVE READ ANSWERS, and the one rule that makes them worth
 * having: **ABSENT IS NOT UNREADABLE.**
 *
 * `{ ok: true, run: null }` means NO SUCH ROW. `{ ok: false, … }` means the row
 * EXISTS and one of its persisted integers is unrepresentable in JavaScript.
 * Before this, `run(id): RunRow | null` and `askById(id): AskRow | null` had no
 * slot for the second condition at all, and the naive fix — catch the
 * `RangeError` and return `null` — is precisely the **overloaded null at a
 * seam** this codebase bans
 * (`docs/superpowers/specs/2026-08-10-architecture-ddd-clean-solid.md:99-100`),
 * with `store.ts` named there as the L3 adapter bound by "an adapter may not
 * narrow a distinction it received" (`:86-89`). The two conditions travel
 * apart, all the way to every consumer.
 *
 * ALL-OR-FAILURE on the list reads: one unreadable row fails the WHOLE read.
 * Never a partial list — a board that silently drops the run an operator is
 * looking for is worse than a board that says it could not be read.
 *
 * Shaped on `HoldReasonVerdict` (`coord/rundefs.ts:97-100`) and on this file's
 * own `SetEnvelopeResult`/`MarkAckedResult`/`AskTakeResult` above. SERVER-
 * INTERNAL: none of these types reaches a wire — every consumer maps its own
 * refusal onto its own vocabulary.
 */
export type RunReadResult =
  | { ok: true; run: RunRow | null }
  | { ok: false; kind: 'run-unreadable'; detail: string };

export type RunsReadResult =
  | { ok: true; runs: RunRow[] }
  | { ok: false; kind: 'run-unreadable'; detail: string };

export type BindingRunsResult =
  | { ok: true; runs: (BindingRun & Pick<StampedRun, 'closedAt'>)[] }
  | { ok: false; kind: 'run-unreadable'; detail: string };

export type OpenSiblingsResult =
  | { ok: true; siblings: OpenSibling[] }
  | { ok: false; kind: 'run-unreadable'; detail: string };

/** `runsNamingSession`'s row — `OpenSibling` plus `sessionId` (the session
 *  this whole read is scoped to, carried per row so a caller building
 *  `ChildReclaimHoldCandidate`s never has to remember it separately) and
 *  `state` (child-reclamation wave 4: unlike `OpenSibling`'s rows, which are
 *  non-terminal by construction, these span every state, and the hold read
 *  needs to know which ones are terminal). */
export interface ChildReclaimNamingRow {
  readonly id: number; readonly sessionId: string; readonly program: string;
  readonly wave: number; readonly waveOf: number | null; readonly state: RunState;
}

export type RunsNamingSessionResult =
  | { readonly ok: true; readonly runs: readonly ChildReclaimNamingRow[] }
  | { readonly ok: false; readonly kind: 'run-unreadable'; readonly detail: string };

/** What `insertStallObservation`/`recordStallObservation` did, said out loud
 *  (stall watch wave 1, spec 2026-09-29 §4.2 "Durable dedupe, no migration").
 *  NOT `recordRunEvent`'s `void`: that writer no-ops silently on an absent run,
 *  and a stall rung must tell "already recorded" (never send it again) from "the
 *  run is gone" (nothing left to watch) from "recorded now" (send it).
 *  `run-gone` means the run is ABSENT or NO LONGER ACTIVE, an idle or terminal
 *  state (D-3584 run-gone-includes-inactive): the spec's word meant absent only,
 *  but a run that closed while the lane awaited is just as unwatchable, and a
 *  row or mail written for it would outlive its close.
 *  `eventId` is the row's own `run_events.id`. */
export type StallObservation =
  | { recorded: true; eventId: number }
  | { recorded: false; why: StallWriteMiss };

/** The state predicate of the observation writer: a closed union of three members. `active` is the stall lane's
 *  (a run not idle and not terminal); `episode` is the checks lane's (a run waiting at `merging` whose current episode
 *  is `episode`, PR landing in ccrc stage 1); `admission` is the admission wake's (D-6095: a run still waiting for the
 *  cap in an idle state, with a claimant, whose newest refusal is still `refusedAt`). */
export type ObservationPredicate =
  | { readonly kind: 'active' } | { readonly kind: 'episode'; readonly episode: number }
  | { readonly kind: 'admission'; readonly refusedAt: number };

/** `delegationRunStamps`' answer: every stamp, or the one reason none is given (all-or-failure). */
export type DelegationRunStampsResult =
  | { ok: true; runs: DelegationProjectionRun[] }
  | { ok: false; kind: 'run-unreadable'; detail: string };

export type CoordPlacementStampsResult =
  | { ok: true; stamps: CoordPlacementStamp[] }
  | { ok: false; kind: 'run-unreadable'; detail: string };

/** `lastRunBySession`'s answer (workspace lifecycle spec §5.1): each asked session's newest run as `sessionId`,
 *  the asked sessions a non-terminal run names as `sessionId`, and every `claimedBy` of a non-terminal run. */
export type LastRunsResult =
  | {
    ok: true; last: LastRun[]; openWorkers: string[]; openClaimants: string[];
    /** D-6091 (fleet capacity W1-1), additive: each asked session's newest run whose state is not `planned` (a wave
     *  not yet dispatched uses nothing), and the asked sessions an ACTIVE run names (D-6092, W1-1b, F5 (b): outside
     *  the idle and terminal sets, the caps' predicate, so a state this build cannot name counts, and a producer's run
     *  parked at review, merge or close does not). The run-done policy's reads; `last` and `openWorkers` keep their
     *  meaning for `fleet.ts` and `watch.ts`. `parkedPlacedWorkers` (sibling-parked-run-takes-parked-clock): the asked
     *  sessions a run PARKED at review, merge or close names (the idle set without `planned`), newest or not, so the
     *  policy's parked clock is not cut short by a newer done run beside it. */
    lastPlaced: LastRun[]; openPlacedWorkers: string[]; parkedPlacedWorkers: string[];
    /** D-8790, additive: the asked sessions an ACTIVE run names that is NOT their newest placed run
     *  (the same negative predicate as `openPlacedWorkers`). A worker whose newest placed run is itself active is held
     *  by a second active run only; for every other worker this answers what `openPlacedWorkers` does. */
    otherOpenPlacedWorkers: string[];
  }
  | { ok: false; kind: 'run-unreadable'; detail: string };

export type AskReadResult =
  | { ok: true; ask: AskRow | null }
  | { ok: false; kind: 'ask-unreadable'; detail: string };

/** One `approvals` row (plan Task 16, D-5298), as `hydrateApproval` reads it back. */
export interface ApprovalRow {
  id: number; childId: string; parentId: string; runId: number | null; digest: string; nonce: string;
  agentId: string; tool: string; inputRedacted: string | null; truncated: boolean; class: string;
  state: ApprovalState; releaseReason: ApprovalReleaseReason | null; askAt: number; notifyAt: number;
  ruledAt: number | null; verdict: 'allow' | 'deny' | null; reason: string | null; ruling: string | null;
  answeredBy: string | null; toolUseId: string | null; corrected: boolean;
  /** Approvals PR 0: the child's deny digest was the managed file's current one when the row was minted. A row minted
   *  for a child under an older deny file (the installer's history named it) is `false`, and the rule door refuses its
   *  allow (`approvalAllowRefusal`). The column defaults to 1, and anything but 1 reads `false`. */
  denyCurrent: boolean;
  /** Approvals PR 3 (F1): the park's word decided at mint (`live`, `shadow`, `capped`), null on a row minted before PR 3 or
   *  released at mint; a token this build does not know reads null, which never parks. `parkKey` is the key a retry
   *  repeats (null with no word). `fetchedAt` is the ruling read's first serve of a ruling (F8-c), `wouldPark` the shadow's
   *  record that the row would have parked. */
  parkWord: ApprovalParkWord | null; parkKey: string | null; fetchedAt: number | null; wouldPark: boolean;
}
export type ApprovalReadResult = { ok: true; row: ApprovalRow | null } | { ok: false; detail: string };
export type ApprovalsReadResult = { ok: true; rows: ApprovalRow[] } | { ok: false; detail: string };

export type AsksReadResult =
  | { ok: true; asks: AskRow[] }
  | { ok: false; kind: 'ask-unreadable'; detail: string };

/** `AsksReadResult`'s KEYED sibling, for `currentAsksFor` alone — the one ask
 *  reader whose answer is a map rather than a list, because `assembleFleet`
 *  asks "the newest ask row PER CHILD" for the whole registry every tick. A
 *  sixth type rather than returning the array and re-keying at the caller:
 *  the keying is the store's own (a child with no row is ABSENT from the map,
 *  which is what the caller's `.get(id) ?? null` fold reads), and moving it out
 *  would put a store concern in `fleet.ts` to save a type alias. */
export type AsksByChildResult =
  | { ok: true; asks: Map<string, AskRow> }
  | { ok: false; kind: 'ask-unreadable'; detail: string };

/** The raw row shape common to `run(id)` and `runs()` — named columns only
 *  (no `SELECT *` anywhere in this file), joined once against `programs` for
 *  its title.
 *
 *  THE THREE `*Text` FIELDS ARE THE WHOLE OF D-2545 (see `persistedInt` below).
 *  `node:sqlite` throws a bare `RangeError` while CONVERTING a persisted
 *  INTEGER wider than `Number.MAX_SAFE_INTEGER` into a JavaScript number, so a
 *  row a newer build wrote and a rollback left behind used to crash the read
 *  before any boundary could refuse in words — and there is no
 *  `app.setErrorHandler` in `server/src` that shapes an answer (the root's only masks the message, D-5995), so that became Fastify's
 *  default bare 500. Reading them as TEXT and proving them afterwards is the
 *  idiom `openRun`'s already-protected duplicate-row arm uses (`:647`), reached
 *  here for the read surface. `CAST(NULL AS TEXT)` is `NULL`, so `waveOf`'s
 *  nullability survives unchanged. */
interface RunRowDb {
  idText: string; program: string; programTitle: string;
  waveText: string; waveOfText: string | null; reviewsText: string | null;
  homeProject: string | null;
  project: string; sessionId: string | null; workspace: string | null; branch: string | null;
  state: string; kind: string; claimedBy: string | null;
  resumed: number; clearedAt: number | null; openedAt: number;
  dispatchStartedAt: number | null; dispatchedAt: number | null; closedAt: number | null;
  handoffCommit: string | null;
  prLineage: string | null;
  briefQueued: number | null;
  clearError: string | null;
  coordProject: string | null;
  sessionBornAt: number | null;
  sessionBornFor: string | null;
  unattributed: number;
  hadChild: number;
  runTitle: string | null;
  closedBy: string | null;
  closeDetail: string | null;
  closePr: string | null;
  inPlace: number | null;
}

/** CAST-to-TEXT rather than `setReadBigInts(true)` (D-2590, a deliberate
 *  departure from the wave-1 ruling's parenthetical): `setReadBigInts` is
 *  per-STATEMENT, not per-column, so turning it on here would convert EVERY
 *  integer column of this SELECT to `bigint` — `openedAt`, `resumed`,
 *  `clearedAt`, `dispatchedAt`, `closedAt`, `briefQueued` and more — forcing a
 *  bigint->number conversion on a dozen columns outside this defect's domain.
 *  `CAST(col AS TEXT)` is surgical, and it is the spelling the store's
 *  already-protected sibling arm at `:647` already uses.
 *
 *  `ORDER BY r.id` and the `includeClosed` subquery below still order on the
 *  real INTEGER column; only the projection changes. */
const RUN_ROW_COLUMNS =
  'CAST(r.id AS TEXT) AS idText, r.program, p.title AS programTitle, p.homeProject AS homeProject, ' +
  'CAST(r.wave AS TEXT) AS waveText, CAST(r.waveOf AS TEXT) AS waveOfText, r.project, r.sessionId, ' +
  'r.workspace, r.branch, r.state, r.kind, CAST(r.reviews AS TEXT) AS reviewsText, r.claimedBy, ' +
  'r.resumed, r.clearedAt, r.openedAt, r.dispatchStartedAt, ' +
  'r.dispatchedAt, r.closedAt, ' +
  'r.handoffCommit, r.prLineage, r.briefQueued, r.clearError, r.coordProject, r.sessionBornAt, ' +
  'r.sessionBornFor, r.unattributed, r.hadChild, r.title AS runTitle, r.closedBy, r.closeDetail, r.closePr, r.inPlace';

/** ONE persisted integer, read as TEXT and proven representable.
 *
 *  A DISCRIMINATED RESULT, never a three-valued return: SQL `NULL` is decided
 *  at the CALL SITE (the nullable `waveOf` column below), so this helper only
 *  ever sees a string and never has to overload its own answer.
 *
 *  The predicate is `shared/api.ts`'s `isPositiveDecimalSafeInteger`, imported
 *  rather than respelled — `single-definition.test.ts` text-scans four roots
 *  and fails the build on a second copy of a single-source value.
 *
 *  `detail` NAMES THE COLUMN AND NOTHING ELSE. The offending value never
 *  leaves this function — not as a bigint, not as a rounded number, not in a
 *  log line and not in a reply — for `RUN_ID_MAX_DECIMAL`'s own stated reason:
 *  a value this process cannot represent cannot be quoted without being
 *  falsified in the quoting. The wording matches `openRun`'s existing details
 *  verbatim in style (`'reused run id is not a positive safe integer'`). */
type PersistedInt = { ok: true; value: number } | { ok: false; detail: string };

const persistedInt = (text: string, column: string): PersistedInt => {
  const value = Number(text);
  return isPositiveDecimalSafeInteger(value)
    ? { ok: true, value }
    : { ok: false, detail: `${column} is not a positive safe integer` };
};

/** The drift reads' answer (D-5921): the rows, or a read that failed, with its detail. */
export type DriftReadResult<T> = { ok: true; rows: T[] } | { ok: false; detail: string };
/** The findings table's read: `unknownKinds` names the stored kinds this build skipped (see `readDriftRows`). */
export type DriftFindingsRead =
  | { ok: true; rows: DriftFindingRow[]; unknownKinds: readonly string[] } | { ok: false; detail: string };

/** A drift read's integer, proven: a non-negative safe integer, or the read fails naming the column (no value). */
const driftInt = (v: unknown, column: string): number => {
  const n = typeof v === 'bigint' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) throw new Error(`${column} is not a non-negative safe integer`);
  return n;
};
const driftIntOrNull = (v: unknown, column: string): number | null => (v === null ? null : driftInt(v, column));

/** A held-set detail (`deadCoordinatorBreakerHeldDetail`'s encoding, the `run_events` record's and the typed state's
 *  snapshot alike) read back into members, ALL-OR-FAILURE: a text `splitDeadCoordinatorBreakerHeld` refuses, or an
 *  instant this process cannot prove (`persistedInt`, D-2545's rule), is a failure, never a smaller set. */
const parseBreakerHeld = (detail: string):
  { ok: true; members: DeadCoordinatorBreakerMember[] } | { ok: false; detail: string } => {
  const parts = splitDeadCoordinatorBreakerHeld(detail);
  if (parts === null) return { ok: false, detail: 'the breaker held-set row is malformed' };
  const members: DeadCoordinatorBreakerMember[] = [];
  for (const p of parts) {
    const ats: number[] = [];
    for (const text of p.texts) {
      const at = persistedInt(text, 'breaker held firstDeadAt');
      if (!at.ok) return { ok: false, detail: at.detail };
      ats.push(at.value);
    }
    members.push({ id: p.id, firstDeadAt: ats[0]!, ...(ats.length > 1 ? { instants: ats } : {}), ...(p.fallback ? { fallback: true as const } : {}) });
  }
  return { ok: true, members };
};

/** What the breaker's typed state row still carries as its snapshot (`deadCoordinatorBreakerState`'s `dirty` arm): the
 *  members of the last landed snapshot, `none` before any landed, or a text it cannot read. Three answers, never folded. */
export type DeadCoordinatorBreakerSnapshot =
  | { readonly kind: 'none' }
  | { readonly kind: 'members'; readonly members: readonly DeadCoordinatorBreakerMember[] }
  | { readonly kind: 'unreadable'; readonly detail: string };

/** `deadCoordinatorBreakerState`'s answer (D-4857). */
export type DeadCoordinatorBreakerStateRead =
  | { readonly kind: 'clean'; readonly generation: number; readonly held: readonly DeadCoordinatorBreakerMember[]; readonly writtenAt: number }
  | { readonly kind: 'sealed'; readonly generation: number; readonly held: readonly DeadCoordinatorBreakerMember[]; readonly writtenAt: number }
  | { readonly kind: 'dirty'; readonly generation: number; readonly snapshot: DeadCoordinatorBreakerSnapshot }
  | { readonly kind: 'absent' }
  | { readonly kind: 'unreadable'; readonly detail: string };

/** `setStallSettings`' answer: written, with the read before and the read after (equal on a no-op), or a conflict
 *  carrying the read it found and wrote nothing over. */
export type StallSettingsWrite =
  | { kind: 'written'; before: StallSettingsRead; after: StallSettingsRead }
  | { kind: 'conflict'; before: StallSettingsRead };

/** `stallObservationsSince`' answer: the window's rows, or a read that failed, with its detail. */
export type StallObservationsRead = { ok: true; rows: StallObservationRow[] } | { ok: false; detail: string };

/** Whether two settings reads are the same state, compared as read, before any parse, so a `bigint` meets a `bigint`:
 *  the same kind and, for a row, the same three values, `updatedAt` included. Two unreadable reads are the same
 *  kind; `setStallSettings` throws on its own unreadable read before it asks. */
const sameStallSettingsRead = (a: StallSettingsRead, b: StallSettingsRead): boolean => {
  if (a.kind === 'row' && b.kind === 'row') {
    return a.row.level === b.row.level && a.row.quietMs === b.row.quietMs && a.row.updatedAt === b.row.updatedAt;
  }
  return a.kind === b.kind;
};

/** The four persisted integers every run-shaped read carries, proven. */
interface RunNumbers { id: number; wave: number; waveOf: number | null; reviews: number | null }

type RunNumbersResult = { ok: true; nums: RunNumbers } | { ok: false; detail: string };

/** `RunRowDb`'s (and `openRunsForSession`'s narrower row's) four integers,
 *  measured together so the two reads cannot come to disagree about which
 *  columns are in the domain or how they are worded. */
const measureRunNumbers = (
  r: { idText: string; waveText: string; waveOfText: string | null; reviewsText: string | null },
): RunNumbersResult => {
  const id = persistedInt(r.idText, 'run id');
  if (!id.ok) return id;
  const wave = persistedInt(r.waveText, 'run wave');
  if (!wave.ok) return wave;
  // Same NULL rule as `waveOf`: absent is legitimate (every work run), and
  // `persistedInt` must not be asked to answer "absent" as well as "unrepresentable".
  const reviews: { ok: true; value: number | null } | { ok: false; detail: string } =
    r.reviewsText === null ? { ok: true, value: null } : persistedInt(r.reviewsText, 'run reviews');
  if (!reviews.ok) return reviews;
  // NULL IS DECIDED HERE, not inside `persistedInt` — `waveOf` is legitimately
  // absent (the two documented display forms omit it), and a helper that had to
  // answer "absent" as well as "present but unrepresentable" would be the
  // overloaded value this whole change exists to remove.
  if (r.waveOfText === null) {
    return { ok: true, nums: { id: id.value, wave: wave.value, waveOf: null, reviews: reviews.value } };
  }
  const waveOf = persistedInt(r.waveOfText, 'run waveOf');
  if (!waveOf.ok) return waveOf;
  return { ok: true, nums: { id: id.value, wave: wave.value, waveOf: waveOf.value, reviews: reviews.value } };
};

/** A `RunRowDb` whose four integers are proven — what `healthFor` and
 *  `hydrateRun` take now that the numeric ids do not exist until after
 *  validation. The order is: read rows -> validate every row -> on any failure
 *  return the refusal -> only then `healthFor` -> then hydrate. */
interface MeasuredRunRow { row: RunRowDb; nums: RunNumbers }

/**
 * Coordination's own terminal-state rule, spelled ONCE (bounded context 5:
 * "acked and rejected are terminal" — `docs/superpowers/specs/2026-08-10-
 * architecture-ddd-clean-solid.md`): the states a delivery sits in while it
 * is still "outstanding". Before fix round 1 (findings 2/4) this predicate
 * was spelled independently, in SQL, at three call sites in this file
 * (`cancelOutstandingDeliveries`, `unreadMailCount`, `hasOutstandingMail`) —
 * and a FOURTH copy, re-implemented as a JS `.filter()`, lived outside the
 * store entirely, in `sessionws.ts`'s `checkMail`, on the wrong side of
 * `mailForRecipient`'s own `LIMIT`: applied to a 100-row *history* window
 * rather than to the query that produces it, so an old unacked delivery
 * could fall out of that window and read as gone while still genuinely
 * queued. `outstandingMailFor` below is the store-side fix; this constant is
 * what lets every "is this delivery outstanding" query converge on one
 * fragment instead of independently agreeing four times.
 *
 * DERIVED, not typed (D-5997, #532): L0's `OUTSTANDING_DELIVERY_STATES` is the
 * complement of `TERMINAL_DELIVERY_STATES`, so this fragment and
 * `TERMINAL_DELIVERY_SQL` below cannot disagree about a state either names.
 */
const OUTSTANDING_STATES_SQL = `('${OUTSTANDING_DELIVERY_STATES.join("','")}')`;

/** D-6777: THE ACK DOOR'S GUARD, spelled once. A delivery is ackable when its
 *  state is not terminal, or when it is exactly the replay-ceiling park
 *  (orchestrator ruling I2(b)): `state = 'rejected'`, `rejectCode =
 *  'undeliverable'` and `lastError` equal to `MAIL_REPLAY_CEILING_ERROR`. The
 *  write (`writeDeliveries`' `'ack'` arm) has no table alias and the inbox read
 *  has `d`, so this is one builder: `prefix` is `''` for the write and `'d.'`
 *  for the read. The guard reads no run, so it admits a replay-ceiling park
 *  whatever its run's state; `inboxFor` ANDs the read predicate to hide the
 *  closed-run ones. Returns the SQL and its one bound argument. */
const ackableDeliverySql = (prefix: string): { sql: string; args: readonly string[] } => ({
  sql: `(${prefix}state NOT IN ${TERMINAL_DELIVERY_SQL} OR (${prefix}state = 'rejected' AND ${prefix}rejectCode = 'undeliverable' AND ${prefix}lastError = ?))`,
  args: [MAIL_REPLAY_CEILING_ERROR],
});

/** The WRITE-side complement of `OUTSTANDING_STATES_SQL` above, built from L0's
 *  `TERMINAL_DELIVERY_STATES` by the same `.join` interpolation
 *  `CoordStore.TERMINAL_SQL` already uses for work items. Every delivery-row
 *  `UPDATE` in this file names one of these two fragments and never a literal —
 *  pinned in both directions by `single-definition.test.ts`'s two pair scans and
 *  by `mail-hardening.test.ts`'s writer scan.
 *
 *  NOT the complement of `OUTSTANDING_STATES_SQL` for a token in NEITHER list: a
 *  row holding an out-of-vocabulary `state` is not-outstanding to the positive
 *  form and still-live to this one. That asymmetry is deliberate, unchanged by
 *  this wave, and recorded as an open design question
 *  (D-1406). */
const TERMINAL_DELIVERY_SQL = `('${TERMINAL_DELIVERY_STATES.join("','")}')`;

/** The `lastError` the mail sweep's auto-continue arm hands `backOff` (`watch.ts`,
 *  passing on `sendPrompt`'s refusal of the same spelling), read back by
 *  `autoContinueHeldUntil` for the stall watch's limit hold. Typed against the
 *  send adapter's own union, so the two cannot drift apart silently.
 *  `mail-routes.test.ts`'s kebab scan admits the word by name, as a send
 *  refusal passing through, the way it admits its `enter-ignored` sibling. */
const AUTO_CONTINUE_ARMED_LAST_ERROR: Extract<Extract<SendResult, { ok: false }>['error'], 'auto-continue-armed'> =
  'auto-continue-armed';

/** The cap's predicate, NEGATIVE over everything that is not active — the idle
 *  and terminal lists, both L0, joined the way `TERMINAL_DELIVERY_SQL` is
 *  (design 2026-09-14 §7.1 as corrected by D-2803): a raw state token this build
 *  cannot name is neither idle nor terminal and so COUNTS, which is the safe
 *  direction for a cap and the reason `unknown` sits in `ACTIVE_RUN_STATES`.
 *  `stallCandidates` reads it too (stall watch wave 1), for the same safe
 *  direction: an unnamed state is a candidate, and the lane's verdict holds it. */
const INACTIVE_RUN_STATES_SQL = `('${[...IDLE_RUN_STATES, ...TERMINAL_RUN_STATES].join("','")}')`;
/** Every "still open" predicate in this file — `runs()`, `programOpenRunCount`,
 *  `openRunsForSession`, the strands query, `advanceInner`'s `closedAt` CASE —
 *  names this fragment and never the literal pair (D-2800), except the
 *  strands query, which binds the same L0 constant as bound placeholders
 *  (D-2794). */
const TERMINAL_RUN_STATES_SQL = `('${TERMINAL_RUN_STATES.join("','")}')`;
/** One row the dispatch cap counts (`CoordStore.capsCountedRuns`, D-8792): the run and the worker it names, or null for a
 *  row with no session, which the cap always counts. */
export interface CapsCountedRun { readonly runId: number; readonly sessionId: string | null }
/** The idle list, joined the same way (sibling-parked-run-takes-parked-clock): `lastRunBySession`'s parked read takes
 *  it without `planned`, as `STOP_DONE_PARKED_STATES` does. */
const IDLE_RUN_STATES_SQL = `('${IDLE_RUN_STATES.join("','")}')`;

/** Design 2026-09-20 §6/§10 (W2): the node lease's predicates, built from L0's
 *  `SETTLED_UPDATE_STATES` by the `.join` `TERMINAL_DELIVERY_SQL` uses — never
 *  a hand-typed tuple. There is deliberately NO busy fragment: busy is spelled
 *  `NOT IN` this one, the `INACTIVE_RUN_STATES_SQL` stance above (D-2803). A
 *  stored `updateState` this build cannot name reads `unknown` on the read
 *  side, and `unknown` is busy, so the write side counts it busy too — an
 *  `IN (busy)` fragment would call that row settled for an `ack` and not-busy
 *  for a release, the one direction that is not safe. */
const SETTLED_UPDATE_SQL = `('${SETTLED_UPDATE_STATES.join("','")}')`;

/** The settled states that HALT dispatch until `ack` (design §10): every
 *  settled state but `idle`. `settleNode` refuses a row in one of them, so
 *  convergence can never silently clear a failure the operator has not seen. */
const HALTED_UPDATE_STATES = SETTLED_UPDATE_STATES.filter(
  (s): s is Exclude<SettledUpdateState, 'idle'> => s !== 'idle');
const HALTED_UPDATE_SQL = `('${HALTED_UPDATE_STATES.join("','")}')`;

/** The rows that actually HALT dispatch — `isHalting`'s (`update/dispatch.ts`) own notion, in SQL (D-3412): a settled
 *  state but `idle`, EXCEPT a `failed` row whose detail begins `PROVENANCE_DETAIL_PREFIX` (a verdict on the release,
 *  not a fault of the node). `HALTED_UPDATE_SQL` above is the STATE list only and is wider: `settleNode` refuses
 *  every `failed` row whatever its detail, which is its own rule. The prefix is compared by `substr`, byte for byte
 *  like `startsWith` — `LIKE` folds ASCII case. A NULL detail makes the comparison NULL, so the whole halting test is
 *  NULL and the guard `AND NOT` it refuses: a `failed` row with no detail halts, as `isHalting` says. Exported only so
 *  `halting-parity.test.ts` runs it beside `isHaltingUpdate` on the same rows (D-5890). */
export const haltingRowSql = (t: string): string =>
  `(${t}.updateState IN ${HALTED_UPDATE_SQL} AND NOT (${t}.updateState = 'failed' AND ` +
  `substr(${t}.updateDetail, 1, ${PROVENANCE_DETAIL_PREFIX.length}) = '${PROVENANCE_DETAIL_PREFIX}'))`;
/** The same notion over a read-back row (`handOffLease`'s `why`): the dispatcher's own halt rule, `isHaltingUpdate`
 *  (shared/update-move.ts), asked rather than restated (residue R33(a), D-8340). A state this build cannot name reads
 *  `unknown`, which is busy and never halts. */
const rowHalts = (state: UpdateState, detail: string | null): boolean => isHaltingUpdate(state, detail);

/** The shape of a node id: the lowercase uuid `_inst_node_id` mints and nothing else, so an uppercase, padded or
 *  CR-terminated `~/.ccrc/node-id` never becomes a row key. Declared ONCE in `shared/agent-protocol.ts`, beside
 *  `NODE_FILES`, so the agent's `account` op answers `fleetIdentity` with the same grammar (D-5622); re-exported
 *  here for the one writer that re-keys by it and every reader that imported it from this file. */
export { NODE_ID_RE };

/** `rekeyNode`'s release of a revived busy row that another box's lease displaces (D-3412): the request stands, and
 *  the detail names the rekey — the reader learns why a row they saw busy reads idle. */
const REKEY_RELEASE_DETAIL = 'released on a rekey: the node-id came back while another node held the lease; the request stands';

/** `ackNode`'s `updateDetail`: the row went back to idle because a person
 *  said so, not because anything converged. */
const ACK_DETAIL = 'acknowledged by the operator';

/** The columns every `nodes` read names — explicitly, never `SELECT *` (this
 *  file's rule, stated above `CoordStore`). */
const NODE_COLUMNS =
  'nodeId, role, label, currentVersion, currentSha, currentRef, currentBuiltAt, currentDirty, stampRead, ' +
  'installState, provenance, caps, agentOps, highestVersion, previousVersion, floorRead, previousRead, os, ' +
  'measuredAt, reachable, ' +
  'unreachableSince, reportedPhase, reportedTarget, reportedStartedAt, reportedUpdatedAt, reportedDetail, reportedSweep, ' +
  'updateState, updateTarget, updateStartedAt, updateDetail, channel, desiredTag, resolveDetail, ' +
  'requestedTag, requestedKind, requestedAt, supersededBy';

/** `setDeliveryEnvelope`'s answer — `SetWorkItemResult`'s shape, for
 *  `SetWorkItemResult`'s reason. `'absent'` and `'terminal'` are kept apart
 *  because the first says this transaction has already lost the row it just
 *  inserted and the second says another writer finished the delivery: no
 *  overloaded null at a seam (D-1409). */
export type SetEnvelopeResult =
  | { ok: true }
  | { ok: false; why: 'absent' }
  | { ok: false; why: 'terminal'; state: MailDeliveryState };

/** `markAcked`'s answer. The boolean it replaces collapsed the store's refusal
 *  reasons into one value, and at the HTTP seam collapsed ALREADY-ACKED with
 *  PARKED — `already: !landed` said the same thing about "somebody already
 *  acked this" and "this delivery was parked and your ack changed nothing".
 *  Worker-skill clause 3 is "Ack before you act", so the second one, read as
 *  the first, is a worker starting a wave on a brief the lane has abandoned.
 *  Same remedy as `bumpReplayCount`'s union below and `SetWorkItemResult`
 *  above: the union is the fix; the guard alone is not
 *  (D-1410). */
/** D-5997 (ARCH-15, #532): what the ONE delivery-row writer decided about one
 *  row. `changed` is whether the guarded `UPDATE` wrote it; `state` is the row's
 *  state AFTER the attempt, read back in the same synchronous call, so a refused
 *  write names what refused it (`acked`, `rejected`, or `delivered` for a park
 *  writer) and a row that is gone says `absent`. Every one-row writer of
 *  `mail_deliveries` returns this, or a union built from it. */
export interface DeliveryWrite { changed: boolean; state: MailDeliveryState | 'absent' }

/** D-5998 (ARCH-15, #532): a SCOPED bulk write (a run's, a recipient's, a
 *  reclaim's deliveries) answers how many rows it changed. It has no one row whose
 *  state it could name, so it carries no `state`. */
export interface DeliveryBulkWrite { changed: number }

/** Which rows the one writer may touch: `'outstanding'` (the positive form,
 *  `OUTSTANDING_STATES_SQL`), `'non-terminal'` (the negative form,
 *  `TERMINAL_DELIVERY_SQL`), or `'ack'` — the negative form plus `markAcked`'s one
 *  named exception, the replay-ceiling park (orchestrator ruling I2(b)). */
type DeliveryGuard = 'outstanding' | 'non-terminal' | 'ack';

/** A value the one delivery writer binds: every column it writes is one of these. */
type SqlArg = string | number | null;

export type MarkAckedResult =
  | { ok: true; state: 'acked' }
  | { ok: false; why: 'absent' }
  | { ok: false; why: 'already-acked'; state: MailDeliveryState }
  | { ok: false; why: 'parked'; state: MailDeliveryState; lastError: string | null };

/** WHOSE undelivered mail a re-queue is moving, and to which scope. A
 *  CORRELATED union rather than two loose parameters: the coordinator arm is
 *  scoped to a PROGRAMME (a chair is a programme's), the worker arm to a RUN (a
 *  worker is a run's), and a `role` beside an independent scope would admit two
 *  combinations that mean nothing. */
export type RequeueRole =
  | { role: 'coordinator'; program: string }
  | { role: 'worker'; runId: number };

/** One heir `reviveParkedDeliveries` queued (D-5914): `from` is the parked delivery it revives, `heir` the new one. */
export interface RevivedDelivery { readonly from: number; readonly heir: number; readonly mailId: number; readonly toId: string }
/** One park `reviveParkedDeliveries` closed (D-8282): `from` is the park, `closing` its heir born closed. */
export interface ClosedPark { readonly from: number; readonly closing: number; readonly mailId: number; readonly toId: string }
/** `reviveParkedDeliveries`'s answer: every heir it queued and every park it closed, `[]` for none. Never `void`. */
export interface ReviveParkedResult { readonly revived: readonly RevivedDelivery[]; readonly closed: readonly ClosedPark[] }

/** What an heir is rendered from: the mail's own columns and its run's (`queueHeir`). Selected by the re-queue and
 *  the revive alike, through `HEIR_SOURCE_COLUMNS` below, so the two selects cannot disagree about an envelope. */
interface HeirSource {
  mailId: number; fromId: string; kind: string; subject: string; body: string;
  artifacts: string; runId: number; program: string; wave: number; waveOf: number | null;
}
const HEIR_SOURCE_COLUMNS =
  'm.id AS mailId, m.fromId AS fromId, m.kind AS kind, m.subject AS subject, ' +
  'm.body AS body, m.artifacts AS artifacts, m.runId AS runId, ' +
  'rr.program AS program, rr.wave AS wave, rr.waveOf AS waveOf';

/** `?,?,?` for an `IN (...)` bound to a JS array (D-1141). `node:sqlite` has no
 *  array bind, so the list has to be BUILT — and a built SQL fragment is exactly
 *  where a value would slip into the statement text. One home, and it can emit
 *  nothing but question marks whatever it is handed: every value still travels as
 *  a positional bind. Callers guard `n > 0` themselves — an empty `IN ()` is a
 *  syntax error in SQLite, and a helper that silently returned a
 *  matches-nothing fragment would hide the caller's own missing guard. */
const placeholders = (n: number): string => new Array(n).fill('?').join(',');

/** The three lifecycle acts `runSignals`' window arithmetic reads (§6), spelled
 *  ONCE: the in-window scan and the unstamped-row count below it ask about the
 *  same rows from two directions, and a second hand-written act list is how the
 *  two would come to disagree about what "the window" contained. Bound
 *  positionally through `placeholders`, never interpolated. */
const LIFECYCLE_WINDOW_ACTS = ['swap', 'hold', 'release'] as const;

/** The replay-ceiling park's own `lastError`: defined in `coord/delivery.ts`, beside `decideReplayCeiling`, its one
 *  writer (ARCH-19), and read back by exactly one other (`markAcked` below, deviation D-67-b / orchestrator ruling I2).
 *  Re-exported for the readers that import it from this module. */
export { MAIL_REPLAY_CEILING_ERROR };

/** `cancelOutstandingDeliveries`'s own park sentence, promoted to a constant on
 *  `MAIL_REPLAY_CEILING_ERROR`'s exact argument (D-1143). It was already typed
 *  twice — once by the writer at `cancelOutstandingDeliveries`, once by the
 *  READ-side exclusion in `OUTSTANDING_OR_ABANDONED_SQL` below — which is the
 *  drift the constant above exists to forbid: the day one of the two is reworded
 *  the park silently stops being recognised as deliberate and every closed run's
 *  cancelled mail reappears as "still needs a human's attention". Two literals
 *  that MUST match are one definition, wherever they happen to live. */
export const MAIL_RUN_CLOSED_ERROR = 'run closed';

/**
 * The reclaim's own park sentence (D-1143), and the second member of the pair
 * below. Written by `reclaimProgram`'s kickoff cancellation and read back by the
 * same READ-side exclusion — the identical writer/reader pair the constant above
 * describes, minted as a constant from the start rather than as two literals a
 * later fix round has to notice.
 *
 * IT IS NOT `MAIL_RUN_CLOSED_ERROR`, and reusing that string would have been the
 * cheap way to inherit the exclusion for free: no run closed here. A reclaim
 * moves the chair while every run of the program stays exactly as open as it
 * was, and `lastError` is free text a maintainer greps for the ROW's own history
 * — a park that lies about why it happened is worse than a park nobody
 * excluded. Contains no apostrophe, deliberately: it is interpolated into the
 * SQL fragment below, where the surrounding quotes are the only escaping there
 * is.
 */
export const MAIL_RECLAIM_CANCELLED_ERROR = 'coordinator reclaimed';

/** The insert met `mail_client_key_once` (Overlord wave 164, review 2725 F5): another send stored this sender's key between
 *  the ingress's read and its insert. The route then reads the stored mail and asks `mailKeyVerdict` again, so the loser of
 *  that race answers `same` or `key-conflict`, never a 500. Any other error is not this one. */
export const isMailClientKeyClash = (e: unknown): boolean =>
  e instanceof Error && /UNIQUE constraint failed: mail\.fromId, mail\.clientKey/.test(e.message);

/**
 * The occupant-change park (design 2026-09-08 §4), and it is its OWN sentence
 * rather than a reuse of the two above. `MAIL_RECLAIM_CANCELLED_ERROR` reads
 * `'coordinator reclaimed'`, which is FALSE of a worker whose run was re-bound,
 * and `lastError` reaches an operator's eye through `MailSummary.lastError`; a
 * park that lies about why it parked is worse than no park. Same shape, same
 * exclusion, different fact.
 *
 * A DELIBERATE cancel, so it joins `DELIBERATE_CANCEL_ERRORS_SQL` below: the
 * predecessor is not being abandoned, it is being SUPERSEDED — the heir already
 * holds a freshly rendered delivery of the same mail — and a row that stayed
 * visible as "this park still needs a human" would ask a human to act on a
 * message that has already been re-sent.
 */
export const MAIL_REBIND_SUPERSEDED_ERROR = 'recipient rebound';

/**
 * The child-reclaim park (child-reclamation spec 2026-09-22 §5.6): every
 * outstanding delivery ADDRESSED TO a child workspace the server has just
 * reclaimed, parked by `cancelDeliveriesTo`. Its OWN sentence, for
 * `MAIL_REBIND_SUPERSEDED_ERROR`'s reason: `'run closed'` is false of a
 * delivery from an earlier wave's run or from a peer (no run at all), and
 * `lastError` reaches an operator's eye through `MailSummary.lastError`.
 *
 * A DELIBERATE cancel, so it joins `DELIBERATE_CANCEL_ERRORS_SQL` below — and
 * it is not "a purged recipient", the abandonment park that set must never
 * hold. That park (`watch.ts`'s `sweepMail`) is the lane DISCOVERING a
 * recipient gone from under it, ~26 minutes after the fact, which is worth a
 * human's look. This one is the server's own act, taken the instant the
 * reclaim it caused succeeded: the recipient was removed ON PURPOSE because
 * its run had closed, and a row that stayed visible as "this still needs a
 * human" would ask a human to act on mail to a workspace that, by rule 4, no
 * human was ever meant to open. It is also what ends the recycled-slug hazard
 * `sweepMail`'s own comment names: `_ws_slug_new` re-mints a purged id, and a
 * delivery left outstanding would be typed into the stranger that inherits
 * it. No apostrophe: it is interpolated into the SQL fragment below.
 */
export const MAIL_CHILD_RECLAIMED_ERROR = 'child workspace reclaimed';

/** D-8282: the CLOSING HEIR's sentence. A lifecycle park whose recipient reads live again (a later incarnation) and
 *  which the revive declines (an earlier wave, a notice its owner re-sends, the role moved on, another copy carries the
 *  mail) gets one heir born closed with this `lastError`, naming the park in `revivedFrom`. A decision, not
 *  abandonment, so it joins `DELIBERATE_CANCEL_ERRORS_SQL`; the park keeps its own reason beside it. No apostrophe. */
export const MAIL_RECIPIENT_BACK_CLOSED_ERROR = 'recipient came back, mail not re-sent';

/** D-9423: a newer turn report on the run rejects a still-`queued` older one (`supersedeTurnReports`). A decision, not
 *  abandonment, so it joins `DELIBERATE_CANCEL_ERRORS_SQL`. No apostrophe. */
export const MAIL_TURN_REPORT_SUPERSEDED_ERROR = 'turn report superseded';

/** The five parks that are DECISIONS rather than abandonment — a run closing
 *  (`closeRun`), a chair changing hands (`reclaimProgram`), an occupant
 *  changing (`bindSession`), a child workspace reclaimed
 *  (`cancelDeliveriesTo`, child-reclamation wave 3) and a declined park closed
 *  on its recipient's return (`closeDeclinedParks`, D-8282) — as one SQL list, so the
 *  read-side exclusion below names a set rather than growing a second
 *  hand-written `!=` per writer. Every future "this delivery was cancelled on
 *  purpose" park joins HERE and inherits the exclusion; a park that means "we
 *  gave up" (the replay ceiling, the attempt ceiling, a purged recipient)
 *  must never be added, because those are exactly the rows that predicate
 *  exists to keep visible. */
const DELIBERATE_CANCEL_ERRORS_SQL =
  `('${MAIL_RUN_CLOSED_ERROR}','${MAIL_RECLAIM_CANCELLED_ERROR}','${MAIL_REBIND_SUPERSEDED_ERROR}','${MAIL_CHILD_RECLAIMED_ERROR}','${MAIL_RECIPIENT_BACK_CLOSED_ERROR}','${MAIL_TURN_REPORT_SUPERSEDED_ERROR}')`;

/** D-5914 (spec 2026-10-20 §3.2, #125): THE ONE "this park has an heir" fragment. A delivery some later delivery
 *  names as its parent (`revivedFrom`, migration 40) is not abandoned: its heir carries the attention now, and counts
 *  while it is outstanding as any queued mail does. Keyed on `revivedFrom`, never on `mailId`/`toId`:
 *  `repointCoordinatorMail` rewrites an heir's `toId` when a coordinator is displaced, and a clause keyed on the
 *  recipient would lose the repointed heir and count the parent again beside it. Read in two places, both `AND NOT` it:
 *  `ABANDONED_PARK_SQL` below, which `reviveParkedDeliveries` composes, so the read's "retired by an heir" and the
 *  revive's "no heir yet" are one spelling and cannot drift; and `runHealth`'s `parked` count, which spells its own park
 *  (it measures a closed run too, so `ABANDONED_PARK_SQL`'s open-run clause cannot serve it) and would otherwise go on
 *  saying a revived mail was never received. `d` is the caller's `mail_deliveries` alias; `h` is this fragment's own.
 *  Served by the partial index `mail_deliveries_by_revived`. */
const HAS_HEIR_SQL = 'EXISTS (SELECT 1 FROM mail_deliveries h WHERE h.revivedFrom = d.id)';

/** The ABANDONMENT half of the predicate below, lifted into its own name because
 *  it has readers beyond it: `requeueAbandonedMail` selects exactly the rows a
 *  mailbox shows as an abandoned park, `reviveParkedDeliveries` (D-5914) selects
 *  the lifecycle parks among them, and a re-queue
 *  that respelled these clauses would drift from the thing it is meant to
 *  mirror — the same argument `DELIBERATE_CANCEL_ERRORS_SQL` above makes about
 *  its two literals, one level up. Pinned by `single-definition.test.ts`'s
 *  "spells the abandonment predicate ONCE".
 *
 *  THE ALIASES ARE THE CALLER'S: `d` is `mail_deliveries` and `rr` is the
 *  delivery's own run, joined on `m.runId`. `COALESCE(rr.state, '')` is what
 *  makes the fragment indifferent to the JOIN KIND the caller brings, which is
 *  the whole reason a read path may reach it through a LEFT join and a write
 *  path through an inner one. */
const ABANDONED_PARK_SQL =
  "(d.state = 'rejected' " +
  `AND COALESCE(d.lastError, '') NOT IN ${DELIBERATE_CANCEL_ERRORS_SQL} ` +
  `AND COALESCE(rr.state, '') NOT IN ${TERMINAL_RUN_STATES_SQL} ` +
  `AND NOT ${HAS_HEIR_SQL})`;

/**
 * The READ-side "still needs a human's attention" predicate (fix, review
 * finding 2) — `OUTSTANDING_STATES_SQL` above, unioned with a `rejected`
 * delivery THIS BUILD gave up retrying before anyone ever acted on it: the
 * replay-ceiling park (`coord/delivery.ts`'s `MAIL_REPLAY_MAX_ATTEMPTS`), a delivery
 * that never sent at all past `MAIL_MAX_ATTEMPTS`, or a recipient the
 * registry no longer lists. `renderEnvelope`'s own ack line promises
 * replay "until you ack" — true only up to that ceiling, never past it —
 * and before this fix, the moment a park landed, the row vanished from
 * every reader built on `OUTSTANDING_STATES_SQL` alone: `RunSummary.unreadMail`
 * silently dropped to 0, `MailStrip` unmounted itself, and only a full
 * `?all=1` history read still knew. A message that was never acked and
 * never acted on does not stop being a fact worth surfacing just because
 * the lane stopped trying to hand it over.
 *
 * DELIBERATELY EXCLUDES `cancelOutstandingDeliveries`'s own park
 * (`MAIL_RUN_CLOSED_ERROR`): that one is not abandonment, it is the run
 * closing making the delivery moot BY DESIGN — surfacing it as "still needs
 * attention" would be exactly the false alarm this predicate exists to
 * avoid on the other end.
 *
 * …AND, SINCE D-1143, `MAIL_RECLAIM_CANCELLED_ERROR` BESIDE IT — the same
 * argument, measured rather than assumed. `reclaimProgram`'s kickoff
 * cancellation writes a `rejected` row whose `mail.runId` IS NULL (the program
 * kickoff names no run, by construction — `kickoff.ts`'s own docstring), so the
 * `LEFT JOIN runs rr` arm two paragraphs down cannot help: `rr.state` is NULL,
 * `COALESCE(rr.state,'')` is `''`, and the row would have stayed abandoned-and-
 * visible FOREVER, on the corpse's own `toId`. Every reader was walked before
 * this clause was written, and the answer differs per reader — which is why the
 * fix is here and not in a writer:
 *   `outstandingMailFor(toId)` — the one that breaks. `GET /api/mail?to=<dead
 *     id>` and `sessionws.ts`'s `checkMail` both read it, and `checkMail` is
 *     keyed on the SESSION's own id. A reclaimed workspace id is not gone for
 *     good: `ccd start` / `ws-restore` bring the same id back, and `_ws_slug_new`
 *     recycles a purged slug outright (through `_ws_slug_free`) — so the returning
 *     session's mail strip would open on a kickoff briefing it to coordinate a
 *     program somebody else now holds. That is MINOR 9's own two-coordinator
 *     hazard, re-entered through the READ side after the write side closed it.
 *   `unreadMailCount(runId, sessionId)` — unaffected, and not by luck: its
 *     `WHERE m.runId = ?` cannot match a NULL `runId` at all, so no
 *     `RunSummary.unreadMail` ever counted the kickoff, before or after the
 *     cancellation.
 *   `mailForRecipient` (`?all=1`) — unaffected ON PURPOSE. It is the history
 *     read; a cancelled kickoff is exactly the kind of fact an operator
 *     inspecting `/mail` should still find.
 *   `hasOutstandingMail` / `dueDeliveries` / the peer-quota reads — all built on
 *     the narrower `OUTSTANDING_STATES_SQL`, for which `rejected` is simply
 *     terminal. The lane stops replaying and the dedupe slot frees up, which is
 *     the correct consequence: the cancelled kickoff no longer blocks a fresh
 *     one to that same id.
 *
 * `COALESCE(d.lastError, '')` (nit I7): SQLite's `!=` — and `NOT IN`, which
 * D-1143 widened it to for the second member, on the identical NULL rule —
 * is NULL, not true, against a NULL `lastError` (a delivery rejected for a
 * reason that never wrote one), and NULL is FALSY in a `WHERE` — the bare
 * comparison silently dropped exactly that row out of the whole OR chain
 * instead of counting it as abandoned.
 *
 * ALSO EXCLUDES an abandoned row whose OWN run has since reached a terminal
 * state (orchestrator ruling I2, part (a) — "run close clears by
 * derivation, not mutation"): before this clause, an abandoned delivery
 * (parked at the replay ceiling, `MAIL_REPLAY_CEILING_ERROR` above) was
 * permanently outstanding — `cancelOutstandingDeliveries` only ever matches
 * `queued`/`delivered` rows, so a run's close never touches a delivery that
 * was already `rejected` for a DIFFERENT reason, and `markAcked` refused
 * every `rejected` row outright. The MailStrip row and `unreadMail` count
 * survived both acking and run close, forever. Rather than teach a writer to
 * chase this (another mutation, another race with the same close-time park
 * this file's other comments spend so many words guarding against), the
 * READ derives it: `rr.state` (via the `runs rr ON rr.id = m.runId` join each
 * caller of this fragment brings — LEFT in the read paths, INNER in
 * `requeueAbandonedMail`, and `COALESCE` below is what makes the
 * predicate indifferent to which) is checked directly,
 * and `COALESCE(rr.state, '')` — not a bare `rr.state NOT IN (...)` — is
 * deliberate: SQLite's `IN` against a NULL `rr.state` (no run named at all,
 * `m.runId IS NULL`, or a runId the `runs` table has no row for) is NULL,
 * and `NOT NULL` is NULL, not TRUE, which would silently exclude a
 * NULL-runId abandoned row instead of leaving it visible until acked —
 * exactly the outcome the ruling's own text calls out. Written entirely on the
 * READ, in SQL, and now in two composed definitions — `ABANDONED_PARK_SQL`
 * above is the abandonment half, and this constant is that half unioned with
 * `OUTSTANDING_STATES_SQL`. Neither is a writer: no park restamped, every
 * existing park-immutability guard in this file (`markDelivered`/
 * `backOff`/`rejectDelivery`'s own `NOT IN ${TERMINAL_DELIVERY_SQL}` guards)
 * unchanged.
 *
 * DELIBERATELY NOT threaded through `hasOutstandingMail` (the dedupe guard
 * on `queueSystemMail`'s own retry loop) or `dueDeliveries`/`markDelivered`/
 * `rejectDelivery`'s own `NOT IN ${TERMINAL_DELIVERY_SQL}` write-guards — this
 * predicate answers "is this worth a human's attention", a UI-facing
 * question, not "should the delivery lane act on this again", which stays
 * exactly `'rejected'`-is-terminal (bounded context 5) for every one of
 * those.
 */
const OUTSTANDING_OR_ABANDONED_SQL =
  `(d.state IN ${OUTSTANDING_STATES_SQL} OR ${ABANDONED_PARK_SQL})`;

/** THE INBOX SET'S PREDICATE, named once (mid-turn mail, plan Task 2.1; spec §3.2): the ack door's guard
 *  (`ackableDeliverySql`) AND the mailbox's read predicate (`OUTSTANDING_OR_ABANDONED_SQL`), over `d` (mail_deliveries)
 *  and `rr` (the mail's run, LEFT JOINed), so it has no prefix: the read predicate is spelled over those two aliases.
 *  `inboxFor`, `abandonedCount` and the urgent hold (`urgentHolds`, `urgentOutstanding`) read it, so the hold is the
 *  urgent part of the set `mail inbox` prints, never a second copy of the rule. */
const ACKABLE_OUTSTANDING_SQL: { readonly sql: string; readonly args: readonly string[] } = (() => {
  const ack = ackableDeliverySql('d.');
  return { sql: `${ack.sql} AND ${OUTSTANDING_OR_ABANDONED_SQL}`, args: ack.args };
})();

/** The joined row shape `mailForRecipient` and `outstandingMailFor` both
 *  read — they differ only in their WHERE clause, never in these columns.
 *
 *  `d.id AS deliveryId` ALONGSIDE `m.id AS id` (blocking review finding,
 *  re-opened D-41): `m.id` (`mail.id`) and `d.id` (`mail_deliveries.id`) are
 *  two independent `AUTOINCREMENT` sequences (`schema.ts`) that only walk
 *  together while every mail resolves to exactly one delivery. Both
 *  `GET /api/mail/:id` (`deliveryEnvelope`) and `POST /api/mail/:id/ack`
 *  (`coord.delivery`) key on the DELIVERY id, and the reference-nudge
 *  protocol (`renderMailNudge`, `coord/envelope.ts`) sends a worker straight
 *  from this listing into both of those routes — without this column the
 *  only id on offer was `mail.id`, which resolves the WRONG row (or 404s)
 *  the moment one mail fans out to more than one recipient. */
const MAIL_ROW_COLUMNS =
  'm.id AS id, d.id AS deliveryId, m.at AS at, m.fromId AS fromId, d.toId AS toId, m.runId AS runId, ' +
  'm.kind AS kind, m.subject AS subject, m.artifacts AS artifacts, d.state AS state, ' +
  // Task 408: the two columns the lane has always WRITTEN and nothing ever
  // read. `state` alone cannot tell a delivery blocked against a dirty input
  // box from one merely waiting for its next attempt window.
  'd.attempts AS attempts, d.lastError AS lastError, ' +
  // D-792: WHAT refused it, and for how long. Both mail reads share this
  // one list, so the gate reaches every consumer through a single reader
  // (`hydrateMail`) rather than being added to each query in turn.
  'd.lastGate AS lastGate, d.gateCount AS gateCount, ' +
  'd.gateSince AS gateSince, d.gateAt AS gateAt, ' +
  // D-5838: when the park began, for the strip's `parked` line.
  'd.parkedAt AS parkedAt, ' +
  // Mid-turn mail PR 1: the three stored times and the replay count, as TEXT (D-2545's reason: a wider integer throws).
  'CAST(d.deliveredAt AS TEXT) AS deliveredAtText, CAST(d.ingestedAt AS TEXT) AS ingestedAtText, ' +
  'CAST(d.ackedAt AS TEXT) AS ackedAtText, CAST(d.replayCount AS TEXT) AS replayCountText';

interface MailRowDb {
  id: number; deliveryId: number; at: number; fromId: string; toId: string; runId: number | null;
  kind: string; subject: string; artifacts: string; state: string;
  attempts: number; lastError: string | null;
  lastGate: string | null; gateCount: number; gateSince: number | null; gateAt: number | null;
  parkedAt: number | null;
  deliveredAtText: string | null; ingestedAtText: string | null; ackedAtText: string | null; replayCountText: string | null;
}

/** One stored delivery number onto the wire (mid-turn mail PR 1): present only when its text is the one canonical
 *  spelling of a positive safe integer (`parseCanonicalPositiveSafeInteger`), so a missing, fractional, textual,
 *  hexadecimal, zero or unsafe value is absent, never zero. `replayCount` alone may also be zero, its column's default:
 *  a first delivery not yet replayed. */
const mailNumber = (key: 'deliveredAt' | 'ingestedAt' | 'ackedAt' | 'replayCount', text: string | null): Partial<MailSummary> => {
  const v = key === 'replayCount' && text === '0' ? 0 : parseCanonicalPositiveSafeInteger(text);
  return v === null ? {} : { [key]: v };
};

/** A route argument can never ask either mail read to walk more history (or
 *  more outstanding rows) than is reasonable to JSON-stringify into one
 *  response — the same clamp `mailForRecipient` has always applied, now
 *  shared with `outstandingMailFor`. */
const clampMailLimit = (limit: number): number =>
  Number.isFinite(limit) && limit > 0 ? Math.min(Math.floor(limit), 500) : 100;

/** One row of `lifecycle_generations`. `retired` is a boolean here and an
 *  INTEGER in the column — the narrowing happens once, in
 *  `journalGenerations`, so no caller ever sees SQLite's 0/1. */
export interface JournalGeneration {
  gen: string; firstSeenAt: number; lastSweepAt: number;
  cursor: number; size: number; retired: boolean;
}

/**
 * One `(observed class, declared surface)` pair off a lifecycle row — the only
 * type that crosses the L1/L3 seam carrying two of the three identity
 * families, and the one place their two legitimate spellings are reconciled.
 *
 * THE WIRE/JOURNAL FIELDS ARE `obs.cg` AND `dec.surface`; the DERIVED PAIR is
 * `obsClass`/`decSurface`, matching `corroboration(obsClass, decSurface)`'s own
 * parameter names. Both spellings are correct at their own layer; this
 * docstring is what stops a later reader "fixing" either one. Likewise `id`:
 * the COLUMN is `sessionId` (because `id` is `lifecycle_events`' autoincrement
 * key) and the SQL below aliases it back.
 *
 * Both strings are RAW. Narrowing them is `corroboration`'s job and
 * `divergence.ts`'s call, and this type must not pre-empt it by claiming they
 * are members of anything.
 */
export interface ProvenancePair {
  readonly id: string;
  readonly at: number | null;
  readonly obsClass: string;
  readonly decSurface: string;
}

/** JSON text out of a column back to `unknown`, or null. Never throws: a
 *  column this process wrote can still be a column an older build wrote. */
const jsonOrNull = (s: string | null): unknown => {
  if (s === null) return null;
  try { return JSON.parse(s); } catch { return null; }
};

/** `update_intent`'s read-side fallbacks (D-3181), ONCE: the
 *  row reader and `setIntent`'s merge base both name them. */
const INTENT_AUTO_FALLBACK: AutoMode = 'off';
const INTENT_NOTIFY_FALLBACK: NotifyMode = 'channel';
/** Who `setIntent` records (spec §6 DDL: `'pwa' | 'migration'`). Its one caller
 *  is the PWA's intent route; the migration writes the other word. */
const INTENT_SET_BY = 'pwa';
const INTENT_COLUMNS_SQL = 'scope, channel, pinnedTag, auto, notify, setAt, setBy';

interface IntentRowDb {
  scope: string; channel: string; pinnedTag: string | null; auto: string; notify: string; setAt: number; setBy: string;
}

const intentOfDb = (r: IntentRowDb): UpdateIntentRow => ({
  scope: r.scope,
  channel: isUpdateChannel(r.channel) ? r.channel : null,
  pinnedTag: r.pinnedTag,
  auto: isAutoMode(r.auto) ? r.auto : INTENT_AUTO_FALLBACK,
  notify: isNotifyMode(r.notify) ? r.notify : INTENT_NOTIFY_FALLBACK,
  setAt: r.setAt,
  setBy: r.setBy,
});

/** The first named patch field whose value is outside its vocabulary, in a
 *  fixed order, or null. Reads the values as `unknown`: the route hands over
 *  parsed JSON, and `UpdateIntentPatch` is a claim about the caller, not a
 *  measurement of it. `pinnedTag: null` is a valid value (clear the pin). */
const badIntentField = (patch: UpdateIntentPatch): keyof UpdateIntentPatch | null => {
  const p: { [K in keyof UpdateIntentPatch]?: unknown } = patch;
  if (p.channel !== undefined && !isUpdateChannel(p.channel)) return 'channel';
  if (p.pinnedTag !== undefined && p.pinnedTag !== null && !isReleaseTag(p.pinnedTag)) return 'pinnedTag';
  if (p.auto !== undefined && !isAutoMode(p.auto)) return 'auto';
  if (p.notify !== undefined && !isNotifyMode(p.notify)) return 'notify';
  return null;
};

/** A journal failure inside `setIntent`'s transaction, carried OUT of `tx()` as
 *  a throw — so `tx` rolls the transaction back — and turned into a result arm
 *  at the method's edge. Module-private: nothing but `setIntent` throws or
 *  catches it, and any other error still propagates as itself. */
class IntentJournalFault extends Error {
  constructor(readonly why: 'journal-unreadable' | 'journal-unwritable', cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause));
  }
}

/** Every id that may be the `from` of one `reclaimProgram` row, or `null`
 *  for a row the writer cannot have produced. The writer emits
 *  `reclaim:<from> -> <to>` (below, `this.recordRunEvent(m.id, 'operator',
 *  \`reclaim:${m.claimedBy} -> ${to}\`, at)`, one call per row the UPDATE just
 *  rewrote). A row the reader cannot use makes it throw, and `run_events`
 *  rows are never deleted, so one such row stops every automatic
 *  reclamation for good: this must accept EVERY string the writer can emit.
 *
 *  Neither side has a shape it can be split on. `from` is `runs.claimedBy`
 *  as sqlite reads it back. Before path-identity W1a, `POST /api/runs`
 *  checked a claimant only with `claimedBy.trim() === ''`; it now refuses
 *  one `isRegistryId` (`shared/api.ts`) refuses, but a `from` stored before
 *  the gate may still hold whitespace, a line terminator beside other
 *  characters, its own ` -> `, or nothing at all — `trim` keeps NUL, and
 *  node:sqlite reads `"\u0000demo"` back truncated to `""`. `to` is the
 *  trimmed id `reclaimRun` (`reclaim.ts`) found as `<to>.uuid` in the
 *  registry listing: never empty, but a filename, so it may hold a space, a
 *  tab, a line feed or a ` -> ` of its own, or start with `-> `. With an
 *  arrow on both sides, `reclaim:<from> -> <to>` has more than one reading,
 *  and no single split recovers `from` in every case.
 *
 *  So this does not pick a split. It returns the prefix before EVERY
 *  occurrence of ` -> ` in the text after `reclaim:`, overlapping ones
 *  included (the search resumes one character past each hit, so `a -> -> b`
 *  yields both `a` and `a ->`). The writer's own separator is one of those
 *  occurrences, so the true `from` is always among the prefixes, whatever
 *  either side contains. THE COST IS OVER-PROTECTION: the extra prefixes
 *  join the set of ids that have coordinated, so a session whose id happens
 *  to equal one of them — `demo` beside a displaced `demo -> x`, say — is
 *  never reclaimed automatically. That is the fail-shut direction (it can
 *  only leave a workspace for a human to clean up), where choosing one split
 *  could silently drop the real `from` and let the displaced coordinator's
 *  workspace be reclaimed. A well-shaped row (`demo-a -> heir-x`) has one
 *  occurrence and yields exactly its `from`.
 *
 *  `null` — which the one reader, `childReclaimCoordinatorClaims`, below, turns
 *  into a THROW rather than a silent drop — only for text that does not
 *  start with `reclaim:` or holds no ` -> ` at all: the writer always emits
 *  the prefix and one separator, so such a row is hand-written or a future
 *  reword of the writer. The SQL selection below is case-SENSITIVE
 *  (`substr(detail, 1, 8) = 'reclaim:'`, wave 4's fix — SQLite's `LIKE` is
 *  case-insensitive for ASCII by default and would have handed this reader a
 *  row it can never attribute, such as an operator's own `RECLAIM:x -> y`
 *  note, which is exactly the "hand-written" case this function throws on.
 *
 *  THE LENGTH BOUND. A candidate longer than
 *  `TMPROOT_ID_MAX_CHARS` (255) is never returned, and the
 *  search stops at the first occurrence past that offset. Safe because a
 *  session id is a FILENAME component — the registry holds `<id>.uuid`, and
 *  no filesystem this runs on takes a component over 255 bytes, which no
 *  string over 255 characters can fit in — so no longer id can ever be a
 *  reclaimable child: dropping such a candidate can only fail to protect a
 *  session that cannot exist. Every `from` of 255 characters or fewer is
 *  still among the prefixes, exactly as before. Necessary because `from`
 *  is unbounded upstream (the Fastify body limit is its only cap): a
 *  megabyte `claimedBy` built of repeated ` -> ` yielded one prefix per
 *  occurrence, up to a megabyte each, and every pass inserted them all into
 *  a `Set` — seconds of synchronous event-loop stall per call, on every
 *  sweep pass and every close. The bound makes the work per row
 *  proportional to 255, not to the row. `null` still means "no ` -> ` at
 *  all"; a row whose every candidate is too long parses to `[]`. */
/* The bound is L0's `TMPROOT_ID_MAX_CHARS` (spec §5.10), the one temp-root id cap, imported above. */
function childReclaimDisplacedCandidates(detail: string): string[] | null {
  const prefix = 'reclaim:';
  if (!detail.startsWith(prefix)) return null;
  const body = detail.slice(prefix.length);
  const first = body.indexOf(' -> ');
  if (first === -1) return null;
  const out: string[] = [];
  for (let i = first; i !== -1 && i <= TMPROOT_ID_MAX_CHARS; i = body.indexOf(' -> ', i + 1)) {
    out.push(body.slice(0, i));
  }
  return out;
}

/** Every id that may be the `to` of one `reclaimProgram` row — the HEIR the
 *  row's chair moved to — or `null` exactly when `childReclaimDisplacedCandidates`
 *  answers `null` (text that does not start with `reclaim:`, or holds no ` -> `).
 *  The mirror of that parser, for its reason: neither side can be split on, so
 *  this returns the suffix after EVERY occurrence of ` -> `, overlapping ones
 *  included, and the writer's own separator is always one of them. It searches
 *  from the END (`lastIndexOf`, resuming one character before each hit), so the
 *  suffixes come shortest first, and it stops at the first one longer than
 *  `TMPROOT_ID_MAX_CHARS` — every later one is longer still, and
 *  no session id can be (that bound's own docstring, above). The extra readings
 *  over-protect, which is the fail-shut direction. */
function childReclaimDisplacedHeirCandidates(detail: string): string[] | null {
  const prefix = 'reclaim:';
  if (!detail.startsWith(prefix)) return null;
  const body = detail.slice(prefix.length);
  const last = body.lastIndexOf(' -> ');
  if (last === -1) return null;
  const out: string[] = [];
  for (let i = last; i !== -1 && body.length - (i + 4) <= TMPROOT_ID_MAX_CHARS;
    i = i === 0 ? -1 : body.lastIndexOf(' -> ', i - 1)) {
    out.push(body.slice(i + 4));
  }
  return out;
}

/** D-8199: the id a `reclaimProgram` RELEASE row displaced (`release:<from>`, written when the chair is left to nobody),
 *  or `null` for text that does not start with `release:`. There is no heir and no separator to split on, so the whole
 *  rest is `from`; a `from` longer than `TMPROOT_ID_MAX_CHARS` is dropped (`[]`) for the bound's own reason above. */
function childReclaimReleasedCandidates(detail: string): string[] | null {
  const prefix = 'release:';
  if (!detail.startsWith(prefix)) return null;
  const body = detail.slice(prefix.length);
  return body.length <= TMPROOT_ID_MAX_CHARS ? [body] : [];
}

/** The acts the birth read returns (spec §5.7: a creation is placed, or it is doubt). `create` opens a generation,
 *  and `purge` is the one removal. Every removal of a row ends in ccd's `_reg_purge`, which journals `purge done`
 *  BEFORE it unlinks the row's files, and that line carries the row's `meas.uuid`. `collect` never purges: it
 *  removes the leftover temp root of a row that is already gone. So it is not here, by construction. The
 *  runtime list derives from the map. */
export type LifecycleBirthAct = Extract<LifecycleAct, 'create' | 'purge'>;
const LIFECYCLE_BIRTH_ACT: Readonly<Record<LifecycleBirthAct, true>> = { create: true, purge: true };
const LIFECYCLE_BIRTH_ACTS = Object.keys(LIFECYCLE_BIRTH_ACT) as LifecycleBirthAct[];
const isLifecycleBirthAct = (v: string): v is LifecycleBirthAct =>
  Object.prototype.hasOwnProperty.call(LIFECYCLE_BIRTH_ACT, v);

/** One row of the birth read: a `done` `create` or `done` `purge` of one session. `id` is the mirror's own row id
 *  (ingest order, never ccd's clock). `at` is ccd's clock. `uuid` is the line's `meas.uuid`, or null when the
 *  line carried none. */
export interface LifecycleBirthEvent {
  readonly id: number;
  readonly act: LifecycleBirthAct;
  readonly at: number | null;
  readonly uuid: string | null;
}

/** D-5860: the stored form of a notice's once-only key (`feed_events.dedupe_key`): SHA-256 hex, so a key carrying a
 *  token-shaped run (a compaction uuid) is neither archived in the clear nor masked into a collision. */
const feedDedupeHash = (key: string): string => createHash('sha256').update(key).digest('hex');

/** One ask row to mint (`CoordStore.insertAsk`). */
type AskMint = {
  childId: string; parentId: string; runId: number | null; askKey: string;
  askAt: number; dialogId: string; question: string; options: string[]; now: number;
  /** D-5290: present, the row is minted `released` at `now` with this reason,
   *  never `held`. D-5530: one of the fail-closed words (`AskMintReleaseReason`);
   *  `parent-project-mismatch` is read-only and never written again. */
  releaseReason?: AskMintReleaseReason;
};

/** D-6096: the `run_events.detail` of both hops of an in-place bind (`CoordStore.bindInPlace`), the plan's word. */
export const IN_PLACE_EVENT = 'in-place';

/**
 * Every read and every write of the coordination database, in one class, and
 * SYNCHRONOUS throughout — `DatabaseSync` has no async surface, so a whole
 * transaction runs without yielding the event loop and nothing can interleave
 * inside one. That is why there is no `KeyedQueue` here and no lock: the
 * serialisation the `KeyedQueue` gives injection (`server/src/inject/queue.ts`)
 * is already given here by the runtime.
 *
 * NO `SELECT *` ANYWHERE IN THIS FILE. Columns are named explicitly on every
 * read, which is exactly what makes "an older build ignores unknown columns"
 * (spec:78-81) true rather than aspirational.
 */
export class CoordStore {
  /** Landing order wave 5f: null open; `replay` closed until `replayLandingJournal` proves the history; `restart` closed for good. */
  private landingFence: 'replay' | 'restart' | null;
  /** D-7972: the run ids whose absent `runs` row this process has already warned about, so the warning is one line per run. */
  private readonly lineageRunsWarned = new Set<number>();
  constructor(readonly db: DatabaseSync, private readonly landing: { landingJournal?: LandingJournalPort; onUnusableConnection?: () => never } = {}) {
    this.landingFence = landing.landingJournal === undefined ? null : 'replay';
  }

  readDocsSettings(): DocsSettingsStored {
    try {
      const statement = this.db.prepare('SELECT body, updatedAt FROM docs_settings WHERE id = 1');
      statement.setReadBigInts(true);
      const row = statement.get();
      return row === undefined ? { kind: 'absent' } : { kind: 'row', body: row.body, updatedAt: row.updatedAt };
    } catch (err) {
      return { kind: 'unreadable', detail: err instanceof Error ? err.message : 'docs_settings read failed' };
    }
  }

  /** Compare with the stored row, authorize a widening and persist in one synchronous transaction. */
  writeDocsSettings(settings: DocsSettings, at: number, authorizeWidening: () => boolean): DocsSettingsStoreWrite {
    try {
      return tx(this.db, () => {
        const before = docsSettingsFromStored(this.readDocsSettings());
        if (!before.ok) return { kind: 'unreadable' };
        if (settingsWidening(before.settings, settings) && !authorizeWidening()) return { kind: 'denied' };
        this.db.prepare(`
          INSERT INTO docs_settings (id, body, updatedAt) VALUES (1, ?, ?)
          ON CONFLICT(id) DO UPDATE SET body = excluded.body, updatedAt = excluded.updatedAt
        `).run(JSON.stringify(settings), at);
        return { kind: 'written' };
      });
    } catch {
      return { kind: 'unreadable' };
    }
  }

  // ── programs & runs ────────────────────────────────────────────────────────

  openRun(input: {
    program: string; title: string; project: string;
    wave: number; waveOf: number | null; claimedBy: string;
    /** The title a NEW programme row takes (D-8071). Used on the row's first insert only; absent, the slug as words.
     *  `title` above is this RUN's own and is stored on the run. */
    programmeTitle?: string;
    /** The project whose repository holds this programme's ledger (design §3
     *  F2). Written on the programme row's FIRST insert ONLY — the `ON
     *  CONFLICT` arm below does nothing — so a later open
     *  can never silently re-home a programme. Backfilling a stored NULL is
     *  `setProgramHome`'s job, deliberately a second, narrower write.
     *  OPTIONAL: during the legacy generation an open carries none, and the
     *  column then stays NULL rather than taking a guess. */
    homeProject?: string;
    /** Design 2026-09-14 §5.1. Absent means `'work'` — every caller that
     *  predates review runs. `'unknown'` is refused at the route; the store
     *  writes only the two real kinds. */
    kind?: Extract<RunKind, 'work' | 'review'>;
    /** The work run a review run reads. Required by the ROUTE when
     *  `kind:'review'`; written as-is here. MUST name an existing run — the
     *  route proves it before calling (400 `reviews names no run`); the FK
     *  is enforced at runtime, so a dangling id here would throw SQLite's
     *  constraint error rather than answer in words, which is why no other
     *  caller may pass one. */
    reviews?: number | null;
    /** The project of the session in `claimedBy`, measured by the CALLER from
     *  the registry and stamped here for the run's whole life. Optional, and
     *  its absence is a real answer: an older row, or an open where the
     *  coordinator's registry record could not be read. */
    coordProject?: string;
    /** D-5298: the open carried no `claimedByUuid` and the fleet did not yet
     *  carry the client that sends it, so it was accepted unattributed and is
     *  journaled here (migration 22). Absent is `false`. */
    unattributed?: boolean;
    /** D-8181: the plan ticket this work run attaches to, in the same transaction that inserts it (`attachTicketInTx`
     *  re-checks the plan facts). Absent: a review run, or a programme with no plan that does not require one. */
    ticket?: planStore.OpenRunTicket | null;
    /** The attributed claimant's uuid (D-5298), null or absent for an unattributed open: the incarnation the binding names. */
    claimedByUuid?: string | null;
    /** The Overlord's request this run serves (Overlord W2, request ids A), written in the runs INSERT. Absent or null: names no request. */
    requestId?: number | null;
  }): OpenRunResult {
    try {
      return tx(this.db, () => {
        // Programme lifecycle W1 (D-8985, D-8993; spec §5's dispatch and first-run rows, R11 rule 8): the programme's
        // decision and its one coordinator decide the open, read from the binding, never from the runs' `claimedBy`. A
        // run never changes who owns a programme, except the first run of a programme that does not exist yet.
        const ownership = lifecycle.openRunOwnershipOf(this.db, input.program, input.claimedBy, input.claimedByUuid ?? null);
        if (ownership !== null) return ownership;
        // Overlord W2, request ids A (review 4246 F1): once ownership admits HERE, the request is checked here too, on
        // purpose. The run door's gate checks it only when ownership admits at the gate, and the route awaits between that
        // ask and this one, so an operator's resume or end can turn the gate's refusal into this admit. A second check
        // against a changed fact, not a second definition: the gate's reader (`requestOwnerOf`) and its rule
        // (`programmeRequestVerdict`), through `openRunRequestRefusalOf`. After ownership, so a non-owner still gets only the
        // ownership refusal (no oracle).
        const request = input.requestId == null ? null : openRunRequestRefusalOf(this.db, input.requestId, input.program);
        if (request !== null) return request;
        // Idempotent retry (fix — review findings 19/32): a run already open,
        // `planned`, and claimed by the SAME coordinator for this exact
        // (program, wave, waveOf) is REUSED rather than duplicated. Without
        // this, an HTTP retry after a client timeout on a successful open, or
        // after a transient `ws-hold` 501/502 on the wave N>=2 reclaim path
        // below (the row is already committed by the time that call runs),
        // minted a SECOND `planned` row pointing at the same claim — two
        // dispatchable runs for one piece of work, and (finding 32)
        // `programOpenRunCount` counting the orphan forever, wedging
        // `soleActiveCoordinator()`'s "exactly one active program" guard the
        // same way D-26/D-51 were filed to prevent. Scoped to `state =
        // 'planned'`: a run that has already dispatched, closed, or failed is
        // never a stand-in for a fresh open call naming the same wave.
        const dup = this.db.prepare(
          "SELECT CAST(id AS TEXT) AS idText, state FROM runs " +
          "WHERE program = ? AND wave = ? AND (waveOf IS ?) " +
          "AND claimedBy = ? AND state = 'planned' AND kind = ? ORDER BY id LIMIT 1",
        ).get(input.program, input.wave, input.waveOf, input.claimedBy, input.kind ?? 'work') as
          { idText: string; state: string } | undefined;
        if (dup) {
          // Read as TEXT first: node:sqlite otherwise throws while converting an
          // out-of-safe-range INTEGER, before this boundary can return its typed
          // refusal. A retry reuses the exact persisted decimal only after it is
          // proven representable in the run-id domain.
          const id = Number(dup.idText);
          const hold = isPositiveDecimalSafeInteger(id)
            ? holdReasonVerdict(input.program, input.wave, input.waveOf, id)
            : {
                ok: false as const,
                kind: 'hold-invalid' as const,
                detail: 'reused run id is not a positive safe integer',
              };
          if (!hold.ok) return hold;
          // D-8181: a retried open attaches only when the run has no ticket yet, so it never makes a second one.
          if (input.ticket != null) {
            const attached = planStore.attachTicketInTx(this.db, id, input.ticket, Date.now());
            if (!attached.ok) return { refused: attached.refused };
          }
          return {
            id,
            program: input.program,
            state: isRunState(dup.state) ? dup.state : 'unknown',
            holdReason: hold.reason,
          };
        }
        // Design 2026-09-14 §5.1: one review run per work run at a time. Inside
        // the transaction so two opens cannot both pass the read; AFTER the dup
        // arm so a retried open of the same planned review row stays idempotent.
        if (input.kind === 'review') {
          const inflight = this.reviewInFlightFor(input.reviews ?? -1);
          if (inflight !== null) return { refused: 'review-in-flight' as const, by: String(inflight) };
          // D-6795: the Nth+1 round is refused unless the operator lifted the cap for this work run. `by` is the count.
          const rounds = this.reviewRounds(input.reviews ?? -1);
          const gate = this.reviewCapGate(input.reviews ?? -1);
          if (reviewCapRefuses(rounds, gate.liftedAt !== null, gate.granted)) {
            return { refused: 'cap-review-rounds' as const, by: String(rounds) };
          }
        }
        const now = Date.now();
        // The first run of a new programme (spec §5): minted through the one writer, its claimant bound, and the
        // claimant's unfiled placeholder, if any, cleared first and filed into it, all in this transaction.
        if (lifecycle.programmeRowOf(this.db, input.program) === null) {
          const bound = lifecycle.startOwnedInTx(this.db, { slug: input.program,
            title: input.programmeTitle ?? programmeNameFromSlug(input.program), homeProject: input.homeProject ?? null,
            actor: { kind: 'coordinator', id: input.claimedBy }, why: 'first run opened',
            session: input.claimedBy, uuid: input.claimedByUuid ?? null }, now);
          if (!bound.ok) throw new OpenRunPlanRefused(bound.kind, bound.by);
        }
        const insertRun = this.db.prepare(
          'INSERT INTO runs (program, wave, waveOf, project, state, claimedBy, openedAt, kind, reviews, coordProject, unattributed, title, requestId) ' +
          'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        );
        // Keep SQLite's exact INTEGER result until the safe-integer check below;
        // converting first can round an out-of-domain id into another number.
        insertRun.setReadBigInts(true);
        const res = insertRun.run(
          input.program, input.wave, input.waveOf, input.project, 'planned', input.claimedBy, now,
          input.kind ?? 'work', input.reviews ?? null, input.coordProject ?? null, input.unattributed === true ? 1 : 0, input.title,
          input.requestId ?? null,
        );
        const exactId = res.lastInsertRowid;
        const id = Number(exactId);
        // AUTOINCREMENT's exact value is part of the serialized hold. Validate
        // only after SQLite assigns it: conversion alone does not prove the
        // bigint stayed exact in JavaScript, and the sentinel rolls both inserts
        // back on either an invalid number or an invalid complete hold.
        const hold = typeof exactId === 'bigint'
          && exactId <= BigInt(RUN_HOLD_NUMBER_MAX)
          && exactId >= 1n
          && isPositiveDecimalSafeInteger(id)
          ? holdReasonVerdict(input.program, input.wave, input.waveOf, id)
          : {
              ok: false as const,
              kind: 'hold-invalid' as const,
              detail: 'generated run id is not a positive safe integer',
            };
        if (!hold.ok) throw new OpenRunHoldRefused(hold);
        if (input.ticket != null) {
          const attached = planStore.attachTicketInTx(this.db, id, input.ticket, now);
          if (!attached.ok) throw new OpenRunPlanRefused(attached.refused);
        }
        // Programme lifecycle W2 (spec §8): a run opened withdraws the programme's open end proposal, in this transaction.
        acts.settleEndProposalInTx(this.db, input.program, `run ${id} opened`, now);
        return {
          id,
          program: input.program,
          state: 'planned' as const,
          holdReason: hold.reason,
        };
      });
    } catch (err) {
      if (err instanceof OpenRunHoldRefused) return err.refusal;
      if (err instanceof OpenRunPlanRefused) {
        return err.refused === 'owns-another-programme' ? { refused: err.refused, by: err.by ?? '' } : { refused: err.refused };
      }
      throw err;
    }
  }

  /**
   * WHICH PROJECT A REUSED SESSION BELONGS TO, measured from this store's own
   * history: the project of the FIRST run that ever named it.
   *
   * `ORDER BY id LIMIT 1` and not "the newest row", deliberately. The question
   * is which repository this session's WORKSPACE is a worktree of, and a ccd
   * workspace is created once, in one project, by the `ws-add` that minted it
   * (`dispatch.ts`'s `CCD_ARGV.wsAddWorker(run.project, …)`). No later run can
   * re-home it — the whitelisted verbs cannot re-point a workspace and will not
   * learn to (design §6) — so the earliest claim is the true one and a later
   * disagreeing row is the very defect the caller refuses.
   *
   * NULL IS AN ANSWER, NOT A FAILURE, and the caller must treat it as one: a
   * session no run has ever named is every wave-1 open that adopts an
   * operator-made workspace. Absence permits. There is no third condition here
   * to collapse — this is one indexed read of one local table
   * (`runs_by_session`, migration 2), never an I/O that can fail halfway; the
   * registry-backed rung that CAN fail lives at the dispatch resume arm and
   * answers `registry-unmeasurable` in its own words.
   */
  sessionProject(sessionId: string): string | null {
    const row = this.db.prepare(
      'SELECT project FROM runs WHERE sessionId = ? ORDER BY id LIMIT 1',
    ).get(sessionId) as { project: string } | undefined;
    return row?.project ?? null;
  }

  /**
   * The series `coord/runBinding.ts` derives a binding from (ARCH-60, #795): every run `id` works on (`sessionId`) or
   * claims (`claimedBy`), ANY state, by id, with the columns the binding and `claimantAt` read (D-8042). The two roles are ONE read
   * because the binding's queries ask both ("whose worker is this?", "whose children are these?") of the same series,
   * and `runsTouching`'s reason for the OR holds. ALL-OR-FAILURE like every session-keyed read here (D-2545): an `id`
   * this process cannot represent fails the whole read, so a partial series never reads as "nothing else is bound".
   *
   * `ids: 'ordinal'` answers the same series with each `id` the row's ORDINAL in it (1, 2, ...; the series is by id, so
   * the order is the id order exactly) and proves no integer, so it never fails on one: the projection `parentOfSession`
   * and `openClaimantsOf` made before the fold (`bindingRows.ts`'s reason). For a caller whose answer is a claimant, never
   * a run id (`claimantsOfSession`, a child's parent when the proven series fails). An ordinal is not a run id.
   */
  bindingRunsOf(id: string, ids: 'proven' | 'ordinal' = 'proven'): BindingRunsResult {
    const runs: (BindingRun & Pick<StampedRun, 'closedAt'>)[] = [];
    for (const [i, r] of this.seriesRows('either', id).entries()) {
      const n = ids === 'ordinal' ? { ok: true as const, value: i + 1 } : persistedInt(r.idText, 'run id');
      if (!n.ok) return { ok: false, kind: 'run-unreadable', detail: n.detail };
      runs.push({ id: n.value, sessionId: r.sessionId, claimedBy: r.claimedBy,
        state: isRunState(r.state) ? r.state : 'unknown', openedAt: r.openedAt,
        sessionBornAt: r.sessionBornAt, sessionBornFor: r.sessionBornFor, dispatchStartedAt: r.dispatchStartedAt, closedAt: r.closedAt });
    }
    return { ok: true, runs };
  }

  /**
   * "Is this session bound by coordination, and by whom?" (ARCH-42, #777): the ONE query every unit outside the binding
   * asks it through. A view of five lazy answers over this store's own binding readers (`bindingsOver`,
   * `coord/bindingReads.ts`), so the rule stays in `coord/runBinding.ts` and each answer reads only when it is asked.
   */
  bindingsOf(sessionId: string): SessionBindings {
    return bindingsOver(this, sessionId);
  }

  /**
   * The ONE SQL reader of the run↔session link (ARCH-62, #797): the runs `id` works on (`'sessionId'`), claims
   * (`'claimedBy'`) or either (`'either'`), ANY state, by id, with every column a binding decision or a reader's row
   * needs, raw. Every session-keyed reader below projects this through `coord/bindingRows.ts`, so the rule for which run
   * is a session's is written once, in `coord/runBinding.ts`. Synchronous, like every read on this store.
   */
  private seriesRows(column: 'sessionId' | 'claimedBy' | 'either', id: string): (SeriesRow & { readonly closedAt: number | null })[] {
    const where = column === 'either' ? 'sessionId = ? OR claimedBy = ?' : `${column} = ?`;
    return this.db.prepare(
      'SELECT CAST(id AS TEXT) AS idText, program, CAST(wave AS TEXT) AS waveText, ' +
      'CAST(waveOf AS TEXT) AS waveOfText, CAST(reviews AS TEXT) AS reviewsText, state, sessionId, claimedBy, ' +
      `openedAt, sessionBornAt, sessionBornFor, dispatchStartedAt, closedAt FROM runs WHERE ${where} ORDER BY id`,
    ).all(...(column === 'either' ? [id, id] : [id])) as unknown as (SeriesRow & { readonly closedAt: number | null })[];
  }

  /**
   * The whole reclaim commit, as ONE transaction — `dispatchRun`/`closeRun`'s
   * shape (D-277's argument applied to a batch instead of a sequence). It is
   * ONE `tx()` and it calls no public method that opens its own:
   * `DatabaseSync` transactions do not nest, the rule `advanceInner`'s
   * docstring (:514-520) states in full. `recordRunEvent` is safe here for the
   * same reason `cancelOutstandingDeliveries` is safe inside `closeRun` — it
   * holds no `tx()`.
   *
   * EVERY RUN OF THE PROGRAM IS REWRITTEN, TERMINAL ONES INCLUDED (operator
   * ruling R1, D-1123). Both readers of this column — `openRun`'s
   * one-coordinator guard (:381-383) and `soleActiveCoordinator()`
   * (:1282-1284) — run the identical
   * `SELECT claimedBy FROM runs WHERE program = ? AND claimedBy IS NOT NULL
   * ORDER BY id LIMIT 1`, with NO state predicate and lowest id first. On a
   * program standing at wave 5 the lowest claimed id IS wave 1's closed run, so
   * a rewrite scoped to non-terminal runs leaves both readers answering the dead
   * session and the wedge outlives the door built to clear it. Terminality is
   * about what may still HAPPEN to a run; this column is about who is driving
   * the program, and those are not the same question.
   *
   * SO THIS `WHERE` CARRIES NO STATE PREDICATE AT ALL, and the omission is a
   * decision rather than an oversight (D-1135): this file used to hold two
   * disagreeing answers to "terminal" — a private derivation from
   * `RUN_TRANSITIONS` that yielded three words, while eight SQL predicates
   * here hand-wrote two — and a method that needed the word would have had to
   * pick one. Since design 2026-09-14 §7.1 (D-2794) `TERMINAL_RUN_STATES` is
   * L0's own pair (`shared/api.ts`), imported rather than derived, and it
   * agrees with the hand-written predicates by construction. Ruling R1 means
   * this method still carries no state predicate at all, so it does not
   * inherit whatever `TERMINAL_RUN_STATES` names.
   *
   * A row whose `claimedBy` IS NULL STAYS NULL. `reconstruct` mints rebuilt runs
   * that way because it cannot know who will resume the program, and D-12's
   * clause exists to skip them; writing a claimant into one here would hand the
   * guard a row it was deliberately taught to ignore.
   *
   * `causedBy` is the literal `operator`, hardcoded at this one call site and
   * never read from a request body. Attribution, not authentication
   * (spec:26-30) — and on an operator door that carries no box token, a
   * body-supplied `causedBy` is a free-text field writing the audit trail.
   *
   * THE MAIL MOVES WITH THE CHAIR, IN THIS SAME TRANSACTION (D-1141/D-1143,
   * blocking review MAJOR 1 and MINOR 9). Until this round the reclaim rewrote
   * `runs.claimedBy` and NOTHING else, and `mail_deliveries.toId` is frozen to
   * the RESOLVED id at queue time — `coord/routes.ts` resolves `coordinator` once
   * through `coordinatorOfRun` and hands the answer to `queueDelivery`, which
   * is the only writer of that column in the tree. `GET /api/mail` is
   * recipient-scoped. So a wave-done the worker sent minutes before the reclaim
   * stayed addressed to the corpse while `coordinatorOfRun(runId)` answered the
   * heir: the heir's box read empty, the sweep walked the report to
   * `rejected('undeliverable')`, and the wave's own report was lost — with the
   * coordinator corpus (`ccd/coordinator-skill/references/resume.md`) sending the
   * heir to that empty box in as many words, "read outstanding mail before
   * deciding anything".
   *
   * `mail.toId` DECIDES, because it already records the addressing. It keeps the
   * PRE-resolution recipient — the literal role `coordinator`, or a literal
   * session id — beside `mail_deliveries.toId`'s resolved answer, which is
   * exactly the distinction this fix turns on and the reason no new column is
   * needed for it:
   *   (a) role-addressed (`mail.toId = 'coordinator'`), naming a run of THIS
   *       program, still outstanding, addressed to a displaced claimant ->
   *       REPOINTED. Mail sent to a ROLE follows the role.
   *   (b) addressed to a literal session id -> LEFT. It was sent to a session,
   *       not to a chair, and the session is the same session it always was.
   *   (c) already `acked` or otherwise terminal -> NEVER MOVED. That is
   *       `OUTSTANDING_STATES_SQL`, the constant, not a fourth hand-written pair
   *       of words.
   *   (d) role-addressed with `mail.runId` NULL -> LEFT. See D-1142 on
   *       `repointCoordinatorMail` below: it cannot be PROVEN to be this
   *       program's, and the fold is recorded rather than opened.
   *   (e) role-addressed, naming a run of THIS program, ABANDONED against a
   *       displaced claimant — a park this lane GAVE UP on, never a deliberate
   *       cancel, on a run that is not itself terminal -> the heir is queued a
   *       NEW delivery for the same `mail` row. Arm (c) stands exactly as
   *       written and is not weakened by this: the parked row is not moved and
   *       not reopened. What the heir gets is a SECOND delivery of one mail,
   *       which is what two delivery attempts to two recipients have always
   *       looked like in this schema — `mail` and `mail_deliveries` are separate
   *       tables for exactly that reason. The set is not hand-written here
   *       either: it is `ABANDONED_PARK_SQL`, the same predicate
   *       `outstandingMailFor(<corpse>)` uses to decide a park still needs a
   *       human, so "what the heir inherits" and "what the corpse's box was
   *       showing" cannot drift apart. (D-1425,
   *       `requeueAbandonedMail` below.)
   * …and, in the opposite direction, an outstanding `program-kickoff` to a
   * displaced claimant is CANCELLED rather than repointed (D-1143,
   * `cancelKickoffsTo`): a re-kickoff queued minutes before a reclaim would
   * otherwise still brief the session the reclaim just displaced, which is two
   * coordinators — the exact state the skill's clause 8 exists to prevent.
   *
   * THE COUNTERS ARE NOT TOUCHED, measured rather than assumed. A repointed row
   * keeps its `attempts`, its `nextAttemptAt` and its gate columns, all of them
   * accumulated against the corpse. That reads wrong and is not: `attempts` only
   * ever ratchets on a SEND FAILURE or a provably-dead recipient (`watch.ts`'s
   * two dead rungs) — every gate (`not-idle`, `not-quiet`, `pending-ask`,
   * cooldown) `continue`s without touching it — so against a LIVE heir the very
   * next due sweep delivers and the ratchet stops. The whole cost is one backoff
   * step of delay, at most `MAIL_BACKOFF_BASE_MS * 2^4` = 8 minutes, and the
   * benefit of resetting them would be to erase the row's own record of what
   * already happened to it. What DOES bound this fix is arm (c) and it is worth
   * knowing: `MAIL_MAX_ATTEMPTS` is 6 on a 30 s doubling, so a never-delivered
   * mail to a provably-dead coordinator parks itself `undeliverable` about
   * fifteen and a half minutes after it was queued. Past that window there is
   * nothing outstanding left to repoint and the report stays on the corpse,
   * visible to `outstandingMailFor(<corpse>)` and to nobody else — and that is
   * now arm (e)'s half of the job rather than a hole:
   * `requeueAbandonedMail` queues the heir a NEW delivery for exactly
   * the parks that mailbox was showing. Reopening the parked row is still a
   * decision this store does not make. The row stays `rejected`, and the reason
   * it parked stays readable on it.
   *
   * THE ENVELOPE IS NOT RE-RENDERED, deliberately (D-1142). `renderEnvelope`
   * runs exactly ONCE, at queue time (spec:174-177, "verbatim, never
   * re-rendered"; `setDeliveryEnvelope`'s own docstring calls itself the second
   * half of that one INSERT and not a second render). A repointed delivery
   * therefore still carries a `to:` line naming the OUTGOING id, and that is
   * accepted rather than papered over: it is a TRUE record of who held the chair
   * when the message was queued, the `ack:` line names the DELIVERY id — which
   * this statement does not change — and the nudge the lane actually types is
   * `renderMailNudge(d.toId)`, a function of the row's CURRENT recipient, so the
   * heir is nudged correctly and finds the stale `to:` only inside the body it
   * fetches. Re-rendering it here would trade a true historical line for a
   * violation of the one rule the mail body has.
   */
  reclaimProgram(runId: number, to: string | null, at: number, coordProject: string | null, opts: ReclaimMoveOpts = {}): ReclaimProgramResult {
    return tx(this.db, () => {
      const run = this.db.prepare('SELECT program, claimedBy FROM runs WHERE id = ?')
        .get(runId) as { program: string; claimedBy: string | null } | undefined;
      if (!run) return { ok: false as const, kind: 'unknown-run' as const };
      // Refused BEFORE the UPDATE, so a refusal writes nothing at all: an
      // unclaimed run names no handover to make, and rewriting its siblings off a
      // row that never had a claimant is a reassignment nobody asked for.
      if (run.claimedBy === null) return { ok: false as const, kind: 'no-claimant' as const };
      return this.reclaimProgrammeInTx(run.program, run.claimedBy, to, at, coordProject, opts);
    });
  }

  /**
   * Programme lifecycle W1 (spec §3, D-8985; W1 review): the same move keyed on the programme, for the programme `from` is
   * bound to when it claims no open run there (an Idle programme's coordinator archived or stopped with a claims choice):
   * every claimed run of the programme, finished ones included, and the binding, or the binding alone when no run is
   * claimed. `unknown-programme` when there is no such row; `no-claimant` when `from` is not its bound coordinator, so a
   * stale caller never moves a programme somebody else now owns.
   */
  reclaimProgramme(slug: string, from: string | null, to: string | null, at: number, coordProject: string | null,
    opts: ReclaimMoveOpts = {}): ReclaimProgramResult | { ok: false; kind: 'unknown-programme' } {
    return tx(this.db, () => {
      const row = lifecycle.programmeRowOf(this.db, slug);
      if (row === null) return { ok: false as const, kind: 'unknown-programme' as const };
      // W2: the hand-over door passes the binding it read (null for none), so a stale door never moves a programme it
      // did not see; rung 2 is otherwise skipped there (spec §3's ladder table).
      if (row.coordinator !== from) return { ok: false as const, kind: 'no-claimant' as const };
      return this.reclaimProgrammeInTx(slug, from ?? '', to, at, coordProject, opts);
    });
  }

  /** The move's body, inside the caller's transaction: `program`'s claims and binding go from `from` to `to` (null: released). */
  private reclaimProgrammeInTx(
    program: string, from: string, to: string | null, at: number, coordProject: string | null, opts: ReclaimMoveOpts,
  ): ReclaimProgramResult {
    const run = { program, claimedBy: from };
    // Re-naming the programme's current coordinator never changes its incarnation (D-1136's identity path, W1 review S3): a
    // new incarnation under a reused id that names itself the heir is handed nothing; the binding keeps its own uuid. The one
    // exception is the operator's hand-over door (`rebindIncarnation`, D-9495): the operator
    // names the session, so its current conversation, measured by the ladder, takes the binding.
    const current = lifecycle.programmeRowOf(this.db, program);
    const toUuid = to !== null && current !== null && current.coordinator === to
      ? identityPathUuid(current.coordinatorUuid, opts.toUuid ?? null, opts.rebindIncarnation === true)
      : opts.toUuid ?? null;
    {
      // Programme lifecycle W1 (R11 rule 4, D-8993): an heir that owns another live real programme, or claims an open run
      // in a programme other than this one that it does not own, is refused before anything is written. Its unfiled
      // placeholder does not count: it is withdrawn below, in this transaction. By the hand-over door (`party`), a
      // conflict's party may be given a programme whose runs it holds, its claims in its other programmes standing (§13).
      if (to !== null) {
        const owned = lifecycle.heirOwnsAnotherOf(this.db, to, toUuid, run.program, opts.party === true);
        if (owned !== null) return { ok: false as const, kind: 'owns-another-programme' as const, by: owned };
      }
      // Read before the write, and excluding rows ALREADY naming `to`: the
      // attribution rows record a CHANGE, so re-running the same reclaim writes
      // none rather than a second identical trail. `ORDER BY id` so `runIds` is
      // the same list twice — the query planner may reach these rows through
      // `runs_by_program` (schema.ts:88) rather than by rowid.
      // D-8199: `to === null` is a RELEASE — the operator archiving or stopping the claimant chose to leave the chair to
      // nobody. Every claimed row moves (there is no `to` to exclude), by the same R1 rule as a hand-over: `openRun`'s
      // guard reads the lowest claimed id with no state predicate, so a terminal row left naming the released session
      // would refuse the coordinator that picks the programme up.
      const moved = (to === null
        ? this.db.prepare('SELECT id, claimedBy, state FROM runs WHERE program = ? AND claimedBy IS NOT NULL ORDER BY id')
          .all(run.program)
        : this.db.prepare(
          'SELECT id, claimedBy, state FROM runs WHERE program = ? AND claimedBy IS NOT NULL ' +
          'AND claimedBy != ? ORDER BY id',
        ).all(run.program, to)) as { id: number; claimedBy: string; state: string }[];
      // D-2922: `claimedBy` and `coordProject` move TOGETHER, under one WHERE.
      // They are two facts about the same coordinator — who holds the chair,
      // and which card that chair's workers render on — and rewriting only the
      // first left every row of the program boarding on the coordinator this
      // statement had just displaced, until wave N+1 opened (days, on a real
      // programme). Spec section 7 rules this move CORRECT: "Reclaim moves
      // every worker of a programme at once, because the programme genuinely
      // has a new coordinator."
      //
      // NOT a contradiction of section 4's "stamped at open time, never
      // re-derived from a live read of the coordinator's registry record":
      // that rule forbids re-deriving a placement on every READ, so a worker
      // keeps its card when its coordinator dies. This writes at the other
      // moment the coordinator is DECIDED. The stamp still never chases a
      // live record.
      //
      // `coordProject` is the caller's MEASUREMENT or null — the store does not
      // read the registry and does not guess. Null over the displaced
      // coordinator's project is deliberate: a null stamp places the row at
      // home (`boardPlacement`'s own contract), while the stale value would
      // have the board assert a coordinator this very statement retired.
      this.db.prepare('UPDATE runs SET claimedBy = ?, coordProject = ? WHERE program = ? AND claimedBy IS NOT NULL')
        .run(to, to === null ? null : coordProject, run.program);
      // D-8073 (spec §11.7): the programme's untold rows go to the heir with its runs, in this same transaction. A
      // release (D-8199) has no heir to tell, so they stay on the displaced claimant, where its outstanding reads find them.
      if (to !== null) {
        this.db.prepare('UPDATE run_close_untold SET claimant = ? WHERE program = ? AND claimant != ?').run(to, run.program, to);
      }
      for (const m of moved) {
        // One `at` for N rows (D-1134): the operator acted once, and a trail that
        // reads five clock samples describes five acts. A release journals
        // `release:<from>` (D-8199), which the child-reclaim fence reads as a
        // displacement beside `reclaim:` (`childReclaimCoordinatorClaims`).
        this.recordRunEvent(m.id, 'operator', to === null ? `release:${m.claimedBy}` : `reclaim:${m.claimedBy} -> ${to}`, at);
      }
      // EVERY id THIS RECLAIM DISPLACED, not just `run.claimedBy`. The result's
      // `from` names one row's claimant; `moved` is the set the UPDATE above
      // actually rewrote, and on a program whose rows somehow disagree (a
      // hand-recovered row, a `reconstruct` a human finished by hand) that set
      // has more than one member. The runs half already rewrites all of them —
      // the mail half addressed to only one of them would leave the others'
      // reports on corpses the same rewrite just declared displaced. `to` is
      // never in this set: the `claimedBy != ?` selection above excludes it.
      const displaced = [...new Set(moved.map((m) => m.claimedBy))];
      // Programme lifecycle W1 (D-8985): the binding moves with the claims, in this transaction, through its one writer.
      // The actor is the caller's (W1 review, S8): the reclaim door, the archive or stop door, never assumed.
      lifecycle.moveBindingInTx(this.db, { program: run.program, from: run.claimedBy, to, toUuid, actor: opts.actor, why: opts.why }, at);
      // A release cancels the displaced claimant's kickoffs too — the chair it was told to take is left — and repoints
      // no mail: there is no heir, so role-addressed reports stay on the displaced claimant's box (D-8199).
      if (displaced.length > 0) this.cancelKickoffsTo(displaced);
      if (displaced.length > 0 && to !== null) {
        this.repointCoordinatorMail(run.program, to, displaced);
        // LAST, and the position is LOAD-BEARING — but not for `cancelKickoffsTo`'s
        // reason above, which is about a narrowing statement running before a
        // widening one and does not apply here. This statement's `NOT EXISTS`
        // clause reads `mail_deliveries` as the two above left it, so a mail the
        // repoint just moved to `to` is SEEN and skipped. Run first, that row
        // would still name the corpse, the guard would miss it, and the heir
        // would be handed two copies of one report.
        this.requeueAbandonedMail({ role: 'coordinator', program: run.program }, to, displaced);
      }
      if (opts.onMoved !== undefined) {
        const terminal: readonly string[] = TERMINAL_RUN_STATES;
        opts.onMoved({ holding: [...new Set(moved.filter((m) => !terminal.includes(m.state)).map((m) => m.claimedBy))] });
      }
      return {
        ok: true as const, program: run.program,
        runIds: moved.map((m) => m.id), from: run.claimedBy,
      };
    }
  }

  /**
   * D-1143 (blocking review MINOR 9) — the reclaim's OPPOSITE verb, and the
   * reason it is a second statement rather than a widening of the repoint below.
   *
   * `queueProgramKickoff` addresses the kickoff to a LITERAL session id with
   * `runId: null` (`coord/kickoff.ts`: "It names NO run, because there is none"),
   * so the repoint's own `mail.toId = 'coordinator'` filter already declines it —
   * arm (b). Left at that, a re-kickoff queued minutes before a reclaim goes on
   * briefing the session the reclaim just displaced: two sessions each told they
   * coordinate this program, which is precisely the state
   * `ccd/coordinator-skill/SKILL.md`'s clause 8 exists to prevent. A kickoff is
   * not a report that needs a new reader; it is an INSTRUCTION to take a chair
   * that has just been given to somebody else, and the only honest thing to do
   * with it is to end it.
   *
   * THE PARK IS `cancelOutstandingDeliveries`'s, precedent for precedent:
   * `rejected` + `undeliverable` + a `lastError` of its own
   * (`MAIL_RECLAIM_CANCELLED_ERROR`, excluded from the read-side "needs
   * attention" predicate by `DELIBERATE_CANCEL_ERRORS_SQL` — see that constant
   * and `OUTSTANDING_OR_ABANDONED_SQL`'s own docstring for the reader-by-reader
   * measurement). Not a DELETE: nothing in this tree deletes from
   * `mail_deliveries` ("bound the producer, never the record").
   *
   * THE KEY IS `queueProgramKickoff`'S DEDUPE KEY, three quarters of it: the same
   * `(fromId, runId, subject)` triple `hasOutstandingMail` reads, with `toId`
   * bound to each displaced claimant instead of to one recipient. Written that
   * way on purpose and not as `subject = ?` alone — peer `subject` is
   * caller-chosen free text (D-1041's own finding), so a peer mail that happened
   * to carry this subject would otherwise be parked by an act that has nothing to
   * do with it. The pleasant consequence of matching the key exactly: once these
   * rows are terminal the dedupe slot is free, so a fresh kickoff to that same id
   * is no longer swallowed by the one this cancelled.
   *
   * IT RUNS BEFORE THE REPOINT, and the order is a deliberate choice about
   * MEASURABILITY rather than about behaviour. The two statements are disjoint by
   * construction — this one matches only `mail.runId IS NULL`, the repoint only
   * rows that JOIN a `runs` row — so on correct code the order cannot change the
   * outcome. On INCORRECT code it can: an over-broad cancel running first
   * swallows the row the repoint was supposed to move, and the repoint's own
   * `state IN` guard then leaves it visibly parked. Run second, the same
   * over-broad cancel would find that row already repointed to `to` (never a
   * member of `displaced`) and quietly miss it — a mutation that cannot go red.
   * Narrowing statement first, so a widened one is caught by the suite instead of
   * by a program.
   */
  private cancelKickoffsTo(displaced: readonly string[]): DeliveryBulkWrite {
    return { changed: this.writeDeliveries(
      "state = 'rejected', rejectCode = 'undeliverable', lastError = ?", [MAIL_RECLAIM_CANCELLED_ERROR], 'outstanding',
      `toId IN (${placeholders(displaced.length)}) ` +
      'AND mailId IN (SELECT id FROM mail WHERE runId IS NULL AND fromId = ? AND subject = ?)',
      [...displaced, 'operator', PROGRAM_KICKOFF_SUBJECT]) };
  }

  /**
   * D-1141 (blocking review MAJOR 1) — role-addressed mail follows the role.
   *
   * Every arm of the ruling is one clause of this one statement, and none of them
   * is a branch in TypeScript:
   *   `state IN OUTSTANDING_STATES_SQL` is arm (c) — an `acked` delivery, or one
   *     already parked by any writer, is never moved. The CONSTANT, so this query
   *     agrees with `cancelOutstandingDeliveries`, `hasOutstandingMail` and the
   *     read-side predicate by construction rather than by four texts matching.
   *   `d.toId IN (<displaced>)` scopes it to the ids this reclaim actually took
   *     the chair from — never a delivery already addressed to `to`, and never
   *     one addressed to a third session that has nothing to do with this act.
   *   `m.toId = 'coordinator'` is arm (b), and it is the whole reason no new
   *     column is needed: `mail.toId` keeps the PRE-resolution addressing while
   *     `mail_deliveries.toId` carries the resolved answer, so "sent to the
   *     chair" and "sent to that session" are already two distinguishable facts
   *     in this schema.
   *   `JOIN runs r ON r.id = m.runId` scopes it to THIS program — and, being an
   *     inner join, drops every `m.runId IS NULL` row on the way, which is arm
   *     (d) falling out of the SQL rather than needing a branch of its own.
   *
   * D-1142 — THE `runId IS NULL` FOLD, RECORDED AND DELIBERATELY LEFT CLOSED,
   * beside D-1132's own entry in this wave (`coord-kickoff.test.ts`'s
   * `THE FOLD (D-1132)` and the plan's ledger) and for the same shape of reason.
   * A mail addressed to the ROLE with no run named IS reachable: `POST /api/mail`
   * accepts `{toId:'coordinator', runId:null}` and resolves it through
   * `soleActiveCoordinator()`, the single-active-program arm. Once queued,
   * nothing about that row records WHICH program the sender meant — the
   * resolution is spent, `mail.runId` is NULL, and `soleActiveCoordinator()`'s
   * own answer is a function of the fleet's state at the moment it ran, not a
   * fact stored anywhere. Measured: no column, no join and no read in this store
   * can recover it. So repointing such a row would be this method GUESSING that a
   * message with no program on it belonged to the program being reclaimed, on a
   * door whose entire discipline is refusing to guess (`soleActiveCoordinator()`'s own
   * "no guessing", `measureClaimant`'s "doubt is not evidence"). It stays on the
   * outgoing claimant, outstanding and visible at `outstandingMailFor(<that
   * id>)` — the honest outcome, since the party that can tell which program it
   * meant is the human reading it. Recorded here rather than opened; an operator
   * door that re-points one by id is a decision somebody makes on purpose.
   *
   * THE OVERLORD'S URGENT MAIL TO A DISPLACED CLAIMANT MOVES TOO, by session id (mid-turn mail, review 2833 F3): the rule
   * marks a mail `overlord` only when its recipient claims the run it names (`urgentMail.ts`, the Overlord arm), and the
   * hold derives from the delivery (`urgentHolds`). So it is a mail to the CHAIR of a run in this programme, whatever its
   * `toId` says; left on the displaced id, it would hold a session that is no longer the chair and never hold the heir.
   * Its run names the programme (`r.program`), so nothing is guessed. A `coordinator` urgent mail is a run's worker's,
   * and never moves, even when that worker later becomes the claimant and is displaced (review 3069 F3). An abandoned
   * urgent park stays where it is, as every park does (slug `urgent-park-not-moved`).
   */
  private repointCoordinatorMail(program: string, to: string, displaced: readonly string[]): DeliveryBulkWrite {
    return { changed: this.writeDeliveries('toId = ?', [to], 'outstanding',
      `toId IN (${placeholders(displaced.length)}) AND mailId IN (` +
      'SELECT m.id FROM mail m JOIN runs r ON r.id = m.runId ' +
      "WHERE (m.toId = 'coordinator' OR m.urgentAs = 'overlord') AND r.program = ?)",
      [...displaced, program]) };
  }

  /** Designation B (the designation plan, question 7): a rebind that goes live moves the outstanding deliveries of mail
   *  addressed to the role `overlord` from the old body to the new one, inside `goLive`'s transaction. A parked delivery stays
   *  on the old id, visible, and no envelope is re-rendered, as `repointCoordinatorMail` leaves a reclaim's (D-1142). */
  private repointOverlordMail(to: string, from: string): DeliveryBulkWrite {
    return { changed: this.writeDeliveries('toId = ?', [to], 'outstanding', "toId = ? AND mailId IN (SELECT id FROM mail WHERE toId = 'overlord')", [from]) };
  }

  /**
   * D-1425 — the arm (a) could not reach. A role-addressed report the
   * lane had ALREADY GIVEN UP on is delivered to the heir as a NEW row.
   *
   * WHY A SECOND DELIVERY AND NOT AN UN-PARK. Un-parking is one statement and
   * three problems. It would be the first writer in this tree to return a
   * terminal row to a NON-TERMINAL state — not the first to reopen a terminal
   * row, which `markAcked` below already does for one park, and the broader
   * sentence would itself be a false claim. It would force a ruling on
   * `deliveredAt` that has no true answer: `sweepMail` branches on it (the
   * replay bump and the session-dead rung both read it), so keeping the corpse's
   * value counts the HEIR's first receipt as a replay, and nulling it denies a
   * delivery that happened — one column carrying two conditions a consumer
   * handles differently. And it would falsify arm (c) here, the bound paragraph
   * above, and `ccd/coordinator-skill/references/mail-envelope.md`'s "the park
   * is terminal for that delivery". A new row makes every one of those sentences
   * stay true, and its zeroed counters are TRUE OF IT rather than reset.
   *
   * NOT A RE-RENDER OF A REPLAY. spec:176-177 is "Until acked, the delivery
   * replays — verbatim, never re-rendered". That binds a DELIVERY replaying;
   * this is a second delivery, so it renders its own envelope, naming the heir
   * in `to:` and its own id in `ack:` — the `queueDelivery(…, '') ->
   * renderEnvelope(delivery.id) -> setDeliveryEnvelope` pair `routes.ts` and
   * `rundefsTx.ts` already use, for the same reason (the delivery id does not
   * exist until the row does).
   *
   * THE PREDICATE IS NOT HAND-WRITTEN. `ABANDONED_PARK_SQL` is the mailbox's own
   * "this park still needs a human" clause, so the deliberate-cancel parks (a
   * run closing, a chair changing hands) and the parks whose own run has since
   * finished are excluded BY THE CONSTANT rather than by three more words here.
   * The rest are the repoint's clauses, unchanged in meaning: `d.toId IN
   * (<displaced>)` (never `to`, never a bystander), `m.toId = 'coordinator'`
   * (arm (b)), the INNER join to `runs` (arm (d) — every `m.runId IS NULL` row
   * drops out on the way), and `rr.program = ?`.
   *
   * TWO CLAUSES ARE THIS METHOD'S OWN, and they exist because this is the FIRST
   * writer in the tree to give one `mail` row a second delivery. Nothing else
   * ever did — `queueDelivery` has exactly two other call sites and each follows
   * an `insertMail` — and `mail_deliveries` carries no unique key on
   * `(mailId, toId)` to fall back on (`schema.ts`: neither of its indexes,
   * `mail_deliveries_due` and `mail_deliveries_by_mail`, is unique). So:
   *   `GROUP BY m.id` — a program whose rows disagree about the claimant (the
   *     hand-recovered row the caller's own comment describes) puts TWO
   *     displaced ids in `displaced`, and one mail parked against both would
   *     otherwise be queued to the heir twice. SQLite's bare-column rule makes
   *     the selected `m.*`/`rr.*` values well defined here: `m.id` is the
   *     grouping key and `rr` joins it one-to-one on `m.runId`.
   *   `NOT EXISTS (… x.toId = ? AND x.state IN OUTSTANDING_STATES_SQL)` — the
   *     heir may ALREADY be able to read this message, most often because
   *     `repointCoordinatorMail` handed it to them one statement ago. This is
   *     why this call is last: run before the repoint, the guard would look at a
   *     row still naming the corpse and mint a duplicate.
   *   `ORDER BY MIN(d.id)` is NOT a third dedupe clause, and it is deliberately
   *     NOT pinned. SQLite promises no row order for a `GROUP BY`, and this loop
   *     mints one delivery id per row it walks, so without it the heir's new ids
   *     would come back in whatever order the planner chose. No test can red on
   *     its removal, because on REACHABLE state there is nothing to observe:
   *     `insertMail` and `queueDelivery` are adjacent at every call site in this
   *     tree, so `m.id` order and `MIN(d.id)` order are the same order, and a
   *     fixture that pulled them apart would exist only to be ordered. Said out
   *     loud rather than guarded by a test that would be green either way.
   *
   * THE READERS OF BOTH PREDICATES WERE WALKED, as `OUTSTANDING_OR_ABANDONED_SQL`'s
   * own docstring does for D-1143 — and the walk is DERIVED, not typed.
   * `single-definition.test.ts`'s "the re-queue's reader walk names every holder
   * the file actually has" scans this file for both interpolations, maps each hit
   * to the declaration it sits in, and reds if any name is missing from the list
   * below: the same move as the two cases beside it, one level up from a
   * duplicated VALUE to a duplicated CLAIM. It is derived because the hand-typed
   * first version was WRONG (D-1426) — it claimed "all four", named a reader on
   * the narrow side (`dueDeliveries`) that does not use the constant at all, and
   * omitted `runHealth`, which is the single reader whose OUTPUT this arm moves.
   *
   * On the composed `OUTSTANDING_OR_ABANDONED_SQL` — four readers, plus the mail inbox's two (D-6777):
   *   `outstandingMailFor(<heir>)` — the point. Reached from `GET /api/mail?to=`
   *     and from `sessionws.ts`'s `checkMail`, so the heir's live socket shows
   *     it with no wire change.
   *   `unreadMailCount(runId, sessionId)` — NOT reached, and not by luck:
   *     `hydrateRun` calls it with `row.sessionId`, the run's WORKER, never with
   *     `claimedBy`. A delivery to the heir CHAIR therefore leaves
   *     `RunSummary.unreadMail` — the badge the MailStrip renders — exactly
   *     where it was. Measured by "the re-queue leaves the wave unread badge
   *     alone" in `coord-store.test.ts`.
   *   `runHealth`'s coordinator-kickoff-wedge query — unreachable: it is
   *     `m.runId IS NULL`-scoped, and every row this method inserts belongs to a
   *     mail that survived an INNER join on `m.runId`. (The hand-typed version
   *     put this query in `healthFor`, which only CALLS `runHealth`.)
   *   `mailForProgram(<program>)` (cross-repo programmes wave 1, Task 7) — a
   *     NEW holder, joining `m.runId` to `runs rr` INNER rather than LEFT, so
   *     `OUTSTANDING_OR_ABANDONED_SQL`'s `COALESCE(rr.state, '')` reads a
   *     non-NULL state on every row it can select. It is `GET
   *     /api/mail?program=`'s default, non-`all`, arm.
   *   `inboxFor(<id>)` and `abandonedCount(<id>)` (mail inbox, D-6777) — read-only
   *     and keyed on the CALLER's own id, never an heir's: they join `runs rr`
   *     LEFT exactly as `outstandingMailFor` does and move no row, so the re-queue
   *     cannot reach them any way it cannot reach `outstandingMailFor`.
   *
   * On the narrower `OUTSTANDING_STATES_SQL` — the holders below, in file order
   * (the count is the scan's, not this list's):
   *   `OUTSTANDING_OR_ABANDONED_SQL`'s own definition — the composed constant,
   *     no reader of its own.
   *   `writeDeliveries` — the ONE delivery-row writer (D-5997, #532). The
   *     writers below that take its `'outstanding'` guard (`cancelKickoffsTo`,
   *     `repointCoordinatorMail`, `parkSupersededDeliveries`,
   *     `cancelOutstandingDeliveries`, `cancelDeliveriesTo`) no longer spell the
   *     fragment themselves, so the scan finds them here; each is still walked
   *     below by name, because what each one does to a re-queued row is its own.
   *   `cancelKickoffsTo` and `repointCoordinatorMail` — both run BEFORE this
   *     method inside the one `reclaimProgram` transaction, so neither can see a
   *     row it inserted; that ordering is argued above and at each of their own
   *     definitions. A LATER reclaim is the reachable case, and both stay right:
   *     the cancel matches `mail.runId IS NULL` kickoffs only and every row here
   *     has a run, and the repoint moving a still-outstanding re-queued row on
   *     to the NEXT heir is arm (a) doing exactly its job.
   *   `requeueAbandonedMail` — this method's own `NOT EXISTS` dedupe, above,
   *     and its `source` ternary's worker branch: two interpolations inside
   *     this same method body, so the derived scan still reports ONE holder
   *     for it, not two.
   *   `parkSupersededDeliveries` — the worker arm's park, split into its own
   *     single-line-signature method (D-2338; see `requeueAbandonedMail`'s
   *     call site) rather than inlined, and therefore a THIRD, separate
   *     holder: its own `WHERE state IN` guards exactly which outstanding
   *     rows the predecessor loses. This whole bullet, and the tenth holder
   *     counted above, is itself a consequence of D-2338 — the brief's own
   *     verbatim replacement text for this docstring (Step 7) named nine and
   *     said nothing about this method, because it assumed the inline shape.
   *   `cancelOutstandingDeliveries` — reached, and correctly. A new row belongs
   *     to a mail with a run, so when that run closes the row is parked like any
   *     other outstanding delivery, with `MAIL_RUN_CLOSED_ERROR` — a DELIBERATE
   *     cancel, which `ABANDONED_PARK_SQL` excludes, so it cannot come back
   *     round through this arm on a later reclaim.
   *   `heldDeliveryIdsOfRun` (Overlord W2, request ids A, review 4216 F1) — a
   *     READ inside that cancel, never a writer: the run's outstanding rows the
   *     fixed-line table holds until acked, which the cancel then leaves alone.
   *     A re-queued row reaches it, and is not held: this arm re-queues mail to
   *     the coordinator role, and a held report's mail row names the Overlord's
   *     role, so no re-queued row is ever one. The cancel parks it as above.
   *   `cancelDeliveriesTo` (child reclamation, wave 3) — reached only if an
   *     operator named a CHILD workspace as the heir chair, and correct then
   *     too: it runs after that child has been reclaimed, so the re-queued row
   *     is parked like every other delivery to it, with
   *     `MAIL_CHILD_RECLAIMED_ERROR` — a DELIBERATE cancel, which
   *     `ABANDONED_PARK_SQL` excludes, so it cannot come back round through
   *     this arm either.
   *   `runHealth`'s outstanding-vs-parked count — THE ONE READER WHOSE OUTPUT
   *     THIS ARM CHANGES, and the one the hand-typed walk omitted. Both halves
   *     of that query are per-DELIVERY, exactly as `RunHealth.mailOutstanding`
   *     and `mailParked` are documented (`shared/api.ts`), so for a single
   *     re-queued report the run's `mailOutstanding` goes 0 -> 1 while
   *     `mailParked` stays 1, and `pwa/src/fleet/runWords.ts` renders
   *     "1 parked ... (1 still outstanding)" about ONE message. Nothing here is
   *     wrong: the park is still a park, the new delivery is still outstanding,
   *     each field says what it is documented to say, and the outstanding half
   *     clears on the heir's ack. It is written down because the sentence an
   *     operator READS counts one message twice, and a walk that skipped this
   *     reader would have shipped that surprise unannounced. A REVIVE's heir is
   *     the other half of that sentence and does not share it (D-5914): it names
   *     its parent, the `parked` count below is `AND NOT HAS_HEIR_SQL`, so a
   *     revived park moves `mailParked` 1 -> 0 as `mailOutstanding` goes 0 -> 1.
   *     This arm's heir names no parent, and its count stays as written here.
   *   `hasOutstandingMail` — its slot cannot be swallowed, but NOT for the
   *     reason this walk first gave. That version said the slot is "keyed by
   *     SENDER" and then argued from `queueSystemMail`'s ADDRESSEE ("no call
   *     site addressing the ROLE") — two different axes, so a true premise sat
   *     under a conclusion it did not carry. The key is
   *     `(m.fromId, m.runId, d.toId, m.subject)`; `m.toId`, the column THIS
   *     query selects on, is not in it at all. What protects the slot is that a
   *     re-queued row is the opposite of a system mail on BOTH keyed axes.
   *     RECIPIENT: `queueSystemMail`'s four call sites (`dispatch.ts:783`,
   *     `close.ts:261`, `routes.ts:1554`, `kickoff.ts:157` — re-measured; the
   *     census is the FOUR, and the line numbers drift with every edit above
   *     them) each pass a WORKER
   *     session id — `run.sessionId`, or the id the kickoff route was given —
   *     never the chair, while `d.toId` here is `to`, the heir CHAIR. SENDER:
   *     the probe's `fromId` is a `SystemMailSender`, the role pair, whereas
   *     every row this method can select arrived through `POST /api/mail`, which
   *     refuses a `fromId` with no registry row (`routes.ts:543-558`) — so
   *     `m.fromId` on it is a session id. The SENDER axis is the load-bearing
   *     one: `to` is operator-typed free text (`POST /api/runs/:id/reclaim`
   *     reads `claimedBy` off the body), so nothing structurally stops an
   *     operator naming a run's own worker as the heir, and the recipient axis
   *     alone would then be resting on `m.subject` happening to differ.
   *   `hasOutstandingPeerDuplicate` and `outstandingPeerCount` are
   *     `m.runId IS NULL`-scoped and therefore unreachable too.
   *   `autoContinueHeldUntil` (stall watch wave 1) is a READ, never a writer:
   *     the latest `nextAttemptAt` among one session's outstanding deliveries
   *     held back by an armed auto-continue. A re-queued row reaches it only
   *     after that row is itself refused by an armed auto-continue on its NEW
   *     recipient's pane, and it is correct then too: the heir's pane really is
   *     waiting out a limit, which is the fact the stall lane's limit hold
   *     reads. A terminal row never counts, so an acked or parked refusal
   *     cannot keep a worker's limit hold alive.
   *   `parkDelivery`, `holdParked`, `wakeParked`, `markParkEscalated`,
   *     `baselineParkBox` and `parkedDeliveries` (D-5838, the PARKED state) — the mail sweep's
   *     writers and read for a never-delivered row whose live recipient's box
   *     will not take the nudge. A re-queued row reaches them only by failing to
   *     land on its NEW recipient, and is parked there like any other row; the
   *     park keeps it outstanding, so nothing this arm counts moves. `runHealth`
   *     gains a second narrow-predicate count beside the one above,
   *     `mailParkedLive`, which a re-queued row joins only while parked.
   *   `absorbParkEscalation` (D-5841, the brief watch) — writes only
   *     `parkEscalatedAt` on a wave brief's own delivery, which a re-queued row
   *     never is (it belongs to a `POST /api/mail` mail, not a `coordinator`
   *     brief); nothing this arm counts moves.
   *
   * BOUNDED by the role-addressed reports of ONE program that parked while its
   * coordinator was dead, at most one new row per `mail` row, and deliberately
   * NOT capped beyond that: a cap here would drop mail silently, which is the
   * failure this method exists to end.
   */
  // THIS SIGNATURE IS MULTI-LINE, AND THAT IS A DECLARED EXEMPTION, NOT AN
  // OVERSIGHT. Task 24 requires delivery-row WRITERS to keep their signature on
  // one line, because Task 26's writer census walks back from each prepared
  // statement to the nearest single-line signature and a wrapped one silently
  // mis-attributes. This method is not such a writer: it prepares a SELECT and
  // reaches the delivery rows only through `queueDelivery` and
  // `setDeliveryEnvelope`, each of which carries its own one-line signature and
  // is named by the census in its own right. The exemption is stated rather
  // than relied on: `mail-hardening.test.ts` — Task 26's census, which landed
  // earlier in this wave — is re-run AFTER this method exists, so if the walk
  // ever does reach back past this signature, it reds here rather than in the
  // field.
  /**
   * PARAMETERISED BY ROLE (design 2026-09-08 §4), and the role varies FOUR
   * things, which is more than the spec's "one method, parameterised by role"
   * suggests and is what its own two sentences require:
   *   `m.toId` — the literal the mail was addressed to.
   *   the SCOPE clause — `rr.program = ?` for a chair, `m.runId = ?` for a
   *     worker. A chair belongs to a programme; a worker belongs to one run.
   *   the SOURCE predicate — `ABANDONED_PARK_SQL` for the coordinator (arm (e)
   *     of `reclaimProgram`'s ruling: the parks the lane had already given up
   *     on, because `repointCoordinatorMail` has already moved the outstanding
   *     ones), and `OUTSTANDING_STATES_SQL` for the worker (there is no
   *     repoint on that path, so the outstanding rows are exactly what a
   *     replacement must inherit).
   *   whether the predecessor's row is PARKED — no for the coordinator, whose
   *     source rows are already terminal and stay exactly as they are; yes for
   *     the worker, because an outstanding row left naming the predecessor
   *     would have the sweep go on injecting a superseded message.
   * The name still says "Abandoned", which is true of the coordinator arm only.
   */
  private requeueAbandonedMail(
    role: RequeueRole, to: string, displaced: readonly string[],
  ): number {
    const source = role.role === 'coordinator'
      ? ABANDONED_PARK_SQL : `d.state IN ${OUTSTANDING_STATES_SQL}`;
    const scope = role.role === 'coordinator' ? 'rr.program = ?' : 'm.runId = ?';
    const scopeArg: string | number = role.role === 'coordinator' ? role.program : role.runId;
    const rows = this.db.prepare(
      `SELECT ${HEIR_SOURCE_COLUMNS} ` +
      'FROM mail_deliveries d JOIN mail m ON m.id = d.mailId ' +
      'JOIN runs rr ON rr.id = m.runId ' +
      `WHERE ${source} AND d.toId IN (${placeholders(displaced.length)}) ` +
      `AND m.toId = '${role.role}' AND ${scope} ` +
      'AND NOT EXISTS (SELECT 1 FROM mail_deliveries x ' +
      `WHERE x.mailId = m.id AND x.toId = ? AND x.state IN ${OUTSTANDING_STATES_SQL}) ` +
      'GROUP BY m.id ORDER BY MIN(d.id)',
    ).all(...displaced, scopeArg, to) as unknown as HeirSource[];
    // A re-queue's heir names no parent (`revivedFrom` NULL): the corpse's park stays abandoned on the corpse's own
    // mailbox, exactly as before D-5914. Only a revive retires its parent.
    for (const r of rows) this.queueHeir(r, to, null);
    // THE PREDECESSOR'S ROWS, PARKED — worker only. The coordinator arm's
    // source rows are already terminal (`ABANDONED_PARK_SQL`), and arm (c) of
    // `reclaimProgram`'s ruling says a park is never moved or reopened; this
    // arm's source rows are OUTSTANDING, and one left naming the predecessor
    // would have `sweepMail` go on injecting a message the heir has already
    // been sent a fresh copy of. Scoped to the mails this call actually
    // re-issued, so a row it declined to move (the `NOT EXISTS` dedupe) is not
    // parked by a statement that did nothing for it. Split into its own
    // single-line-signature method (below) rather than inlined here — a
    // departure from the brief's own text, which put this `UPDATE` inline;
    // recorded as **D-2338**, because D-1425 (above) and D-2059 (below) argue
    // the SQL and the role-generalisation, not this method's existence: this
    // method's own signature is a DECLARED multi-line exemption on the
    // premise that it reaches delivery rows only through `queueDelivery` and
    // `setDeliveryEnvelope` — an `UPDATE mail_deliveries` inlined here would
    // have Task 26's writer census walk back past this multi-line signature
    // and mis-attribute the write to whatever method happens to sit above it
    // in the file, exactly the failure the exemption comment above warns
    // about. Measured: it does, `mail-hardening.test.ts`'s "crossed a method
    // close" the moment this statement is inlined.
    if (role.role === 'worker' && rows.length > 0) {
      this.parkSupersededDeliveries(displaced, rows.map((r) => r.mailId));
    }
    return rows.length;
  }

  /** `requeueAbandonedMail`'s worker-arm park, split out so it carries its OWN
   *  single-line signature (Task 24's rule for delivery-row writers) — see the
   *  comment at its one call site above for why inlining it there is unsafe.
   *  This EXTRACTION itself is **D-2338** — Task 6's brief put this `UPDATE`
   *  inline in `requeueAbandonedMail`'s own body; the split is a departure
   *  from that verbatim text, not from anything the plan's D-2059 decided.
   *  `mailIds` is always `rows.map(r => r.mailId)` from that call's own
   *  re-queue, so a row the `NOT EXISTS` dedupe declined to move is never
   *  reached by this statement either. */
  private parkSupersededDeliveries(displaced: readonly string[], mailIds: readonly number[]): DeliveryBulkWrite {
    return { changed: this.writeDeliveries(
      "state = 'rejected', rejectCode = 'undeliverable', lastError = ?", [MAIL_REBIND_SUPERSEDED_ERROR], 'outstanding',
      `toId IN (${placeholders(displaced.length)}) AND mailId IN (${placeholders(mailIds.length)})`,
      [...displaced, ...mailIds]) };
  }

  /**
   * The ONE heir loop body (D-5914), extracted from `requeueAbandonedMail` so the revive below shares it: a NEW delivery
   * of `r`'s mail to `to`, with its own envelope rendered now that its id exists (`queueDelivery(…, '')` ->
   * `renderEnvelope` -> `setDeliveryEnvelope`, the pair `routes.ts` and `rundefsTx.ts` use), naming `revivedFrom` as
   * its parent (NULL for a re-queue, the parked delivery's id for a revive). Answers the heir's id. Like
   * `requeueAbandonedMail`, it reaches delivery rows only through `queueDelivery` and `setDeliveryEnvelope`.
   */
  private queueHeir(r: HeirSource, to: string, revivedFrom: number | null): number {
    const delivery = this.queueDelivery(r.mailId, to, '', revivedFrom);
    // THE RESULT IS READ, NOT DROPPED. Task 24 gave `setDeliveryEnvelope` a
    // `SetEnvelopeResult` precisely because "a writer whose safety rests on its
    // two callers' shape breaks silently the day a third one appears" — this IS
    // that third caller, and TypeScript does not complain about a discarded
    // return, so dropping it here would re-mint the defect one task after it was
    // fixed. Same handling as the other two: unstampable is a bug, not a state.
    const stamped = this.setDeliveryEnvelope(delivery.id, renderEnvelope({
      id: delivery.id, fromId: r.fromId, toId: to, runId: r.runId,
      program: r.program, wave: r.wave, waveOf: r.waveOf,
      // Narrowed the way `hydrateMail` narrows it, not cast: `kind` is a
      // CLOSED union and `'unknown'` is a real member. The branch is dead in
      // practice (`insertMail`'s parameter is already `MailKind`), and a cast
      // would have been this method quietly asserting what it did not check.
      kind: isMailKind(r.kind) ? r.kind : 'unknown',
      subject: r.subject, body: r.body,
      artifacts: JSON.parse(r.artifacts) as string[],
    }));
    if (!stamped.ok) {
      throw new Error(`delivery ${delivery.id} unstampable: ${stamped.why}`);
    }
    return delivery.id;
  }

  /**
   * D-5914 (spec 2026-10-20 §3.1, #125): a parked mail comes back with its recipient. Each delivery below gets ONE heir,
   * a new delivery of the same mail to the same recipient naming it in `revivedFrom`; the parked row itself is never
   * written (no terminal row goes back to `queued`, which `mail-hardening.test.ts`'s writer scan holds), and its
   * retirement is derived in the read (`HAS_HEIR_SQL`). A delivery qualifies when all of these hold:
   *  - it is an abandoned park: `ABANDONED_PARK_SQL`, composed rather than respelled, which carries the open-run clause
   *    (`COALESCE(rr.state, '')` against the terminal run states), the deliberate-cancel exclusion and `NOT HAS_HEIR_SQL`
   *    (a parent is revived once; a heir that parks again is its own parent, revived once in its turn);
   *  - it was rejected `undeliverable` with a `lastError` in `REVIVABLE_PARK_ERRORS` (`coord/mailRevive.ts`: the
   *    lifecycle park and the two legacy live-recipient parks; never #853's 24 h reject, the replay ceiling or a purged
   *    recipient);
   *  - it is CURRENT: its mail was sent at or after its run's `dispatchedAt` (`m.at >= rr.dispatchedAt`, both the
   *    server's clock; a delivery row has no time of its own). A run never dispatched revives nothing;
   *  - it is not a system notice: its sender is none of `REVIVE_SKIPPED_SENDERS` (the watcher's `operator` voice) and
   *    its subject starts with none of `REVIVE_SKIPPED_SUBJECT_HEADS` (the done-claim answers among them);
   *  - a ROLE-addressed mail is revived only to the session that still holds the role on its run (D-7901): a
   *    coordinator report only to `rr.claimedBy`, a worker brief only to `rr.sessionId`. A displaced chair or a
   *    rebound worker that comes back is not the role any more; `requeueAbandonedMail` already handed the role's mail
   *    to its successor, and a revive to the corpse would deliver it twice;
   *  - NO OTHER COPY of the mail is live or acked (every delivery of it reads `rejected`). The role bound alone does
   *    not hold this: a chair displaced and reinstated IS the role again, while the mail it parked was re-queued to its
   *    successor meanwhile. That copy is repointed back to it (a revive would queue a second delivery beside it) or was
   *    acked (the role has read the message, and a revive would hand it the mail again). `requeueAbandonedMail`'s
   *    `NOT EXISTS` is the outstanding half of the same rule; a mail has one addressee, so any recipient's ack answers;
   *  - its recipient is in `liveIds`, the ids the mail pass read live this tick (`coord/mailRevive.ts#revivable`).
   *
   * ONE heir per mail per sweep (`GROUP BY m.id`, the re-queue's own shape, the older park naming it): a chair's park
   * and the re-queued copy that parked at it are two parks of one message, and the `NOT EXISTS` reads rows the same
   * statement has not written yet. The newer park gets no heir and stays a park, as a re-queue's corpse does.
   *
   * One transaction, so a sweep racing another sees each parent with or without its heir, never half. Answers every
   * heir it queued, in parent-id order; `[]` when nothing qualified. Never `void`.
   *
   * D-8282: then, in the same transaction, every lifecycle park to a live recipient that is STILL without an heir is
   * one this revive declined, and each reason above is permanent, so it is closed (`closeDeclinedParks`) rather than
   * left counting in `unreadMail` for the recipient's later incarnation.
   */
  reviveParkedDeliveries(liveIds: readonly string[]): ReviveParkedResult {
    if (liveIds.length === 0) return { revived: [], closed: [] };
    const heads = REVIVE_SKIPPED_SUBJECT_HEADS;
    return tx(this.db, () => {
      const rows = this.db.prepare(
        `SELECT MIN(d.id) AS deliveryId, d.toId AS toId, ${HEIR_SOURCE_COLUMNS} ` +
        'FROM mail_deliveries d JOIN mail m ON m.id = d.mailId ' +
        'JOIN runs rr ON rr.id = m.runId ' +
        `WHERE ${ABANDONED_PARK_SQL} AND d.rejectCode = 'undeliverable' ` +
        `AND d.lastError IN (${placeholders(REVIVABLE_PARK_ERRORS.length)}) ` +
        'AND m.at >= rr.dispatchedAt ' +
        `AND m.fromId NOT IN (${placeholders(REVIVE_SKIPPED_SENDERS.length)}) ` +
        `AND NOT (${heads.map(() => 'substr(m.subject, 1, length(?)) = ?').join(' OR ')}) ` +
        "AND (m.toId != 'coordinator' OR d.toId = rr.claimedBy) " +
        "AND (m.toId != 'worker' OR d.toId = rr.sessionId) " +
        "AND NOT EXISTS (SELECT 1 FROM mail_deliveries x WHERE x.mailId = m.id AND x.state != 'rejected') " +
        `AND d.toId IN (${placeholders(liveIds.length)}) ` +
        'GROUP BY m.id ORDER BY MIN(d.id)',
      ).all(...REVIVABLE_PARK_ERRORS, ...REVIVE_SKIPPED_SENDERS, ...heads.flatMap((h) => [h, h]), ...liveIds) as unknown as
        (HeirSource & { deliveryId: number; toId: string })[];
      const revived = rows.map((r) => ({
        from: r.deliveryId, heir: this.queueHeir(r, r.toId, r.deliveryId), mailId: r.mailId, toId: r.toId,
      }));
      return { revived, closed: this.closeDeclinedParks(liveIds) };
    });
  }

  /** D-8282: `reviveParkedDeliveries`' second half, inside its transaction and after its heirs exist. A lifecycle park
   *  (`LIFECYCLE_PARK_ERRORS`) on an open run whose recipient is in `liveIds` and has no heir was declined, so it gets
   *  ONE closing heir: a new delivery of the mail naming it in `revivedFrom` (`queueDelivery`, the parent's envelope
   *  kept verbatim), parked at once with `MAIL_RECIPIENT_BACK_CLOSED_ERROR`. The park is never written; `HAS_HEIR_SQL`
   *  retires it in every read, the deliberate-cancel list retires the closing heir, and both stay in the history. */
  private closeDeclinedParks(liveIds: readonly string[]): ClosedPark[] {
    const rows = this.db.prepare(
      'SELECT d.id AS id, d.mailId AS mailId, d.toId AS toId, d.envelope AS envelope ' +
      'FROM mail_deliveries d JOIN mail m ON m.id = d.mailId JOIN runs rr ON rr.id = m.runId ' +
      `WHERE ${ABANDONED_PARK_SQL} AND d.rejectCode = 'undeliverable' ` +
      `AND d.lastError IN (${placeholders(LIFECYCLE_PARK_ERRORS.length)}) ` +
      `AND d.toId IN (${placeholders(liveIds.length)}) ORDER BY d.id`,
    ).all(...LIFECYCLE_PARK_ERRORS, ...liveIds) as unknown as { id: number; mailId: number; toId: string; envelope: string }[];
    return rows.map((r) => {
      const closing = this.queueDelivery(r.mailId, r.toId, r.envelope, r.id).id;
      const w = this.closeHeirDelivery(closing);
      if (!w.changed) throw new Error(`closing heir ${closing} of delivery ${r.id} did not park (row is ${w.state})`);
      return { from: r.id, closing, mailId: r.mailId, toId: r.toId };
    });
  }

  /** D-8282: the closing heir's one write, on the deliberate parks' shape (`parkSupersededDeliveries`). */
  private closeHeirDelivery(id: number): DeliveryWrite {
    return this.writeDelivery(id, "state = 'rejected', rejectCode = 'undeliverable', lastError = ?", [MAIL_RECIPIENT_BACK_CLOSED_ERROR], 'outstanding');
  }

  /**
   * The ONLY way a run's state changes, and the only place a `run_events` row
   * naming a TRANSITION is written — one call, so "every transition records
   * who caused it" (spec:126) is a property of the code rather than of
   * everyone remembering. (Amended for §1.5: `recordRunEvent` below writes the
   * same table for facts that are NOT transitions, and cannot reach `state`.)
   *
   * `causedBy` is `'coordinator' | 'operator' | <session id>` and is NOT
   * validated against the registry: it is attribution, not authentication
   * (spec:26-30), and pretending otherwise in a column comment would be the
   * kind of claim this repo has already had to retract elsewhere.
   *
   * The table consulted is the run's KIND's (`transitionsFor`, design
   * 2026-09-14 §5.2) — this is the LAST gate; the routes' checks are the
   * first, and both read one table.
   */
  advance(runId: number, to: RunState, causedBy: string, detail?: string): AdvanceResult {
    return tx(this.db, () => this.advanceInner(runId, to, causedBy, detail));
  }

  /** `advance`'s body, WITHOUT its own `tx()` wrapper — split out (fix,
   *  review finding 25/D-25's own wedge, reached a second way) so `closeRun`
   *  below can commit `closing` and the final state as ONE transaction
   *  instead of two independent ones. `DatabaseSync`'s transactions do not
   *  nest (a second `BEGIN` while one is open throws), so a caller that needs
   *  atomicity across more than one state write must call THIS, inside its
   *  own single `tx()`, never the public `advance` twice. */
  private advanceInner(runId: number, to: RunState, causedBy: string, detail?: string): AdvanceResult {
    const row = this.db.prepare('SELECT state, kind FROM runs WHERE id = ?').get(runId) as
      { state: string; kind: string } | undefined;
    if (!row) return { ok: false as const, error: 'unknown-run' as const };
    const from = isRunState(row.state) ? row.state : 'unknown';
    const kind = isRunKind(row.kind) ? row.kind : 'unknown';
    if (!(transitionsFor(kind)[from] as readonly string[]).includes(to)) {
      return { ok: false as const, error: 'bad-transition' as const, from, to };
    }
    const now = Date.now();
    // D-8071: the close columns ride the statement that writes `closedAt`. A `causedBy` outside the three words stores
    // no `closedBy`, and the detail is stored whenever the run ends.
    const closer = isRunClosedBy(causedBy) ? causedBy : null;
    this.db.prepare(
      `UPDATE runs SET state = ?, closedAt = CASE WHEN ? IN ${TERMINAL_RUN_STATES_SQL} THEN ? ELSE closedAt END, ` +
      `closedBy = CASE WHEN ? IN ${TERMINAL_RUN_STATES_SQL} THEN ? ELSE closedBy END, ` +
      `closeDetail = CASE WHEN ? IN ${TERMINAL_RUN_STATES_SQL} THEN ? ELSE closeDetail END ` +
      'WHERE id = ?',
    ).run(to, to, now, to, closer, to, detail ?? null, runId);
    this.db.prepare(
      'INSERT INTO run_events (runId, at, fromState, toState, causedBy, detail) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(runId, now, from, to, causedBy, detail ?? null);
    this.settleEndRequests(runId, from, to, causedBy, detail, now);
    planStore.onRunAdvancedInTx(this.db, runId, from, to, now);   // D-8181: the run's ticket and epic follow it, in this transaction
    this.clearAdmissionWait(runId);   // D-6095: any move ends the wait for the cap
    return { ok: true as const, from, to };
  }

  /** D-8076 (spec 2026-11-04 §10): a planned run starting or any run ending handles the run's open end requests, in the
   *  transition's own transaction, so no seam that moves a run (close, abandon, a sweep, a dispatch) can leave one behind.
   *  The operator's own act (`abandon:requested:<item>`) is left to the act, which closes its item itself. */
  private settleEndRequests(runId: number, from: string, to: RunState, causedBy: string, detail: string | undefined, now: number): void {
    const ended = (TERMINAL_RUN_STATES as readonly string[]).includes(to);
    if (!ended && !(from === 'planned' && to !== 'planned')) return;
    if (detail?.startsWith(ABANDON_REQUESTED_PREFIX) === true || detail?.startsWith(ABANDON_REFUSED_PREFIX) === true) return;
    const note = ended
      ? (causedBy === 'operator' ? 'The run was closed by you.' : causedBy === 'coordinator' ? 'Handled by its coordinator.' : 'The run closed.')
      : 'Handled by its coordinator.';
    ledgers.settleEndRequestsInTx(this.db, runId, note, now);
  }

  /**
   * A `run_events` row for something that HAPPENED TO a run without changing
   * its state — §1.5's `dispatch-refused:…`, the first such fact this build
   * has. `advance` above stays "the only place a run's state changes"; it is
   * no longer the only place `run_events` is WRITTEN, and that sentence in its
   * docstring has been amended rather than quietly left wrong.
   *
   * `fromState` and `toState` are both the run's CURRENT state, which is the
   * honest encoding of "no transition occurred" — not a sentinel, and not a
   * fabricated hop the `RUN_TRANSITIONS` table would refuse. Unknown run: a
   * silent no-op, because the column is `REFERENCES runs(id)` and the caller
   * (a refusal path) has nothing better to do with the failure than the row
   * itself was going to record.
   *
   * ON THE NOTIFY LANE (amended, wave 2 F2 — the future this paragraph warned
   * about arrived): `FleetWatcher.pushNewRuns` skips any `run_events` row whose
   * run carries no `sessionId`, and §1.5's two callers record BEFORE
   * `coord.setSession` on a wave-1 run, so those still write to the feed and
   * push nothing.
   *
   * The skill preflight (`dispatch.ts`) is the first caller on a BOUND run, and
   * it did exactly what was predicted here: a second `▸ <state>` naming a state
   * the run was already resting in, tagged identically to the transition's own
   * push and carrying none of the preflight fact that motivated the row. The
   * tray collapsed it by tag; the NotifyLog ring and the durable feed did not.
   *
   * So the notify lane now SKIPS any row where `fromState === toState` — every
   * row this method writes, by construction. A non-transition is not a
   * transition notification. The row still lands in `run_events`, which is the
   * trail callers want; what it no longer does is impersonate a state change.
   *
   * `at` IS THE CALLER'S NOW (wave 5, D-1134). The `markDispatchStarted`/
   * `markDispatched` precedent, said there in full: "the caller owns the moment
   * being recorded." Defaulted, so every existing call site (`dispatch.ts:370`,
   * `:409`, `:615`) is unchanged — one call site, one fact, one clock read. The
   * reason it had to become a parameter: a batch that writes N attribution rows
   * for ONE operator act must stamp them with ONE moment, or the trail says the
   * operator acted N times. `reclaimProgram` above is that batch.
   */
  recordRunEvent(runId: number, causedBy: string, detail: string, at: number = Date.now()): void {
    const row = this.db.prepare('SELECT state FROM runs WHERE id = ?').get(runId) as
      { state: string } | undefined;
    if (!row) return;
    this.db.prepare(
      'INSERT INTO run_events (runId, at, fromState, toState, causedBy, detail) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(runId, at, row.state, row.state, causedBy, detail);
  }

  /**
   * The stall watch's observation row (spec 2026-09-29 §4.2 "Durable dedupe, no
   * migration"): one `run_events` row per rung, with `detail` the rung's
   * `stallDetail` and `fromState = toState` = the run's current state, so
   * `pushNewRuns` skips it as a non-transition, as it does every
   * `recordRunEvent` row. `causedBy` is `operator`, the role the watch speaks for.
   *
   * NOT `recordRunEvent`: that writer returns `void` and no-ops on an absent run.
   * This one answers `StallObservation` and refuses a second row with the same
   * `(runId, detail)`, which is the dedupe that survives a restart: the ladder
   * reads its rung times back from these rows, never from memory.
   *
   * `run-gone` covers a run that is absent or no longer active (D-3584, the
   * comment in the body), so a close that landed after the lane's candidate read
   * is never given a row or a mail.
   *
   * OPENS NO TRANSACTION, so `queueStallNotice` (`rundefsTx.ts`) can hold this
   * row and its mail in ONE. `tx` is not re-entrant. A caller with no
   * transaction of its own uses `recordStallObservation` below, so the check and
   * the insert are never split by another writer.
   */
  insertStallObservation(runId: number, detail: string, at: number): StallObservation {
    return this.insertObservation(runId, detail, at, { kind: 'active' });
  }

  /** The observation writer, generalised (PR landing in ccrc, stage 1): `insertStallObservation`'s body with the state
   *  predicate a parameter. `{kind: 'active'}` is the stall lane's, exactly as before (D-3584: `state NOT IN
   *  INACTIVE_RUN_STATES_SQL`, so an absent or no-longer-active run is `run-gone`). `{kind: 'episode', episode}` is the
   *  checks lane's: the run waits at `merging` AND its newest transition row into `merging` is `episode`, so a run that
   *  left `merging`, or re-entered it as a new episode, between the lane's read and this write is `run-gone` too. The
   *  `(runId, detail)` dedupe is the same for both. OPENS NO TRANSACTION (`insertStallObservation`'s rule). */
  insertObservation(runId: number, detail: string, at: number, when: ObservationPredicate): StallObservation {
    // D-3584 run-gone-includes-inactive: "gone" is absent OR no longer active. The
    // lane awaits between `stallCandidates` and this write (the pane pid, the live
    // file, `measureClaimant`), so a close can land in that window, and a stall mail
    // queued after close's `cancelOutstandingDeliveries` would be delivered on a
    // closed run (`dueDeliveries` does not filter on run state). The fragment is
    // `stallCandidates`' own, so the candidate and the write cannot disagree about
    // which states are live, and `unknown` still counts as active.
    const run = when.kind === 'active'
      ? this.db.prepare(
        `SELECT state FROM runs WHERE id = ? AND state NOT IN ${INACTIVE_RUN_STATES_SQL}`,
      ).get(runId) as { state: string } | undefined
      : when.kind === 'admission'
        // D-6095: the admission waiters' own predicate (`admissionWaiters`), narrowed to the refusal being woken, so a run
        // that moved, was refused again or lost its claimant since the lane read it is `run-gone` and gets no mail.
        ? this.db.prepare(
          `SELECT state FROM runs WHERE id = ? AND state IN ${IDLE_RUN_STATES_SQL} AND admissionWaitSince IS NOT NULL ` +
          "AND lastRefusedAt = ? AND claimedBy <> ''",
        ).get(runId, when.refusedAt) as { state: string } | undefined
        : this.db.prepare(
          "SELECT state FROM runs WHERE id = ? AND state = 'merging' AND " +
          "(SELECT MAX(id) FROM run_events WHERE runId = ? AND toState = 'merging' AND fromState <> 'merging') = ?",
        ).get(runId, runId, when.episode) as { state: string } | undefined;
    if (run === undefined) return { recorded: false, why: 'run-gone' };
    const seen = this.db.prepare('SELECT 1 AS x FROM run_events WHERE runId = ? AND detail = ? LIMIT 1').get(runId, detail);
    if (seen !== undefined) return { recorded: false, why: 'duplicate' };
    const res = this.db.prepare(
      'INSERT INTO run_events (runId, at, fromState, toState, causedBy, detail) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(runId, at, run.state, run.state, 'operator', detail);
    return { recorded: true, eventId: Number(res.lastInsertRowid) };
  }

  /** `insertStallObservation` in exactly one transaction: the stall lane's shadow
   *  rows and its push-only rungs (r3 and the three caps), each recorded BEFORE
   *  it is pushed. */
  recordStallObservation(runId: number, detail: string, at: number): StallObservation {
    return this.recordObservation(runId, detail, at, { kind: 'active' });
  }

  /** `insertObservation` in exactly one transaction, for a caller with none of its own. */
  recordObservation(runId: number, detail: string, at: number, when: ObservationPredicate): StallObservation {
    return tx(this.db, () => this.insertObservation(runId, detail, at, when));
  }

  /** The checks lane's owed-set source (PR landing in ccrc, stage 1; spec §3.2): every run waiting at `merging` that
   *  names a worker session. Open by construction (`merging` is neither idle nor terminal). */
  mergingRuns(): { id: number; sessionId: string; project: string; program: string; wave: number; waveOf: number | null }[] {
    return this.db.prepare(
      "SELECT id, sessionId, project, program, wave, waveOf FROM runs WHERE state = 'merging' AND sessionId IS NOT NULL ORDER BY id",
    ).all() as unknown as { id: number; sessionId: string; project: string; program: string; wave: number; waveOf: number | null }[];
  }

  /** The run's current episode (PR landing in ccrc, stage 1; spec §3.1): its newest transition row into `merging`
   *  (`fromState <> 'merging'`; observation rows have `fromState = toState` and are never one), read through
   *  `readMergingAtDetail`. Null when the run has no such row or the row carries no `merging-at:` detail. */
  currentEpisode(runId: number): { e: number; at: number; head: string; pr: number | null; mode: ChecksMode } | null {
    const row = this.db.prepare(
      "SELECT id, at, detail FROM run_events WHERE runId = ? AND toState = 'merging' AND fromState <> 'merging' " +
      'ORDER BY id DESC LIMIT 1',
    ).get(runId) as { id: number; at: number; detail: string | null } | undefined;
    if (row === undefined || row.detail === null) return null;
    const m = readMergingAtDetail(row.detail);
    return m === null ? null : { e: row.id, at: row.at, head: m.head, pr: m.pr, mode: m.mode };
  }

  /** The episode's checks rows (`landing:checks:<e>:` and `landing-shadow:checks:<e>:`), through the one reader, in
   *  write order. A detail the reader does not know is not a row. */
  checksRows(runId: number, e: number): { id: number; at: number; row: ChecksRowRead }[] {
    const out: { id: number; at: number; row: ChecksRowRead }[] = [];
    const rows = this.db.prepare(
      'SELECT id, at, detail FROM run_events WHERE runId = ? AND (detail LIKE ? OR detail LIKE ?) ORDER BY id',
    ).all(runId, `${CHECKS_ROW_PREFIX}${e}:%`, `${CHECKS_SHADOW_ROW_PREFIX}${e}:%`) as { id: number; at: number; detail: string }[];
    for (const r of rows) {
      const row = readChecksRowDetail(r.detail);
      if (row !== null && row.e === e) out.push({ id: r.id, at: r.at, row });
    }
    return out;
  }

  /**
   * The WHOLE dispatch commit, as ONE transaction (D-277 (was D-B4-4)). Before this, the
   * dispatch route ran `markDispatched`, `setClearedAt` and `advance` as three
   * independent `tx()`s — the identical split `closeRun` below was created to
   * close (review finding 25). The work items make it load-bearing rather than
   * merely tidy: spec §3.1 requires that "a refused or failed dispatch leaves
   * no orphan rows", and rows inserted by a fourth independent statement after
   * a crashed third are exactly such orphans — a `planned` run carrying a
   * ledger nothing ever dispatched.
   *
   * Items are inserted AFTER the transition succeeds and INSIDE the same
   * transaction: `advanceInner`'s write is visible to the reads that follow it
   * within one `tx()`, and a refused transition returns before any INSERT
   * runs. What the ONE transaction buys over four independent ones is the
   * THROW case, not the refusal case (both shapes return early on a refused
   * transition): a `node:sqlite` write failure part-way through the ledger
   * rolls the session binding and the `dispatched` state back with it, so the
   * coordinator's retry gets a genuinely fresh dispatch rather than a
   * dispatched run carrying half a ledger. `run-routes.test.ts`'s "rolls the
   * WHOLE dispatch back when an item INSERT throws" is the test that can see
   * the difference; the refusal-shaped cases cannot, and do not claim to.
   */
  dispatchRun(input: {
    runId: number; sessionId: string; workspace: string | null; branch: string | null;
    resumed: boolean; clearedAt: number | null; items: readonly string[]; detail?: string;
    /** F7 (D-1298): what this dispatch DECIDED about the brief, and the
     *  `sendPrompt` refusal that made it false. OPTIONAL on the input so the
     *  disaster-recovery and test callers that know neither may omit both — an
     *  omitted pair leaves the columns NULL, which is exactly the "no dispatch
     *  decided anything here" reading migration 7 reserves for null. */
    briefQueued?: boolean; clearError?: string | null;
    /** Landing intents (wave 5g): written after the items, in this transaction, from the run's own row. The store does
     *  not parse them: a repeated key throws on the primary key and rolls the whole dispatch back. */
    intents?: readonly string[];
    /** Overlord W2 forecasts B, fix round 1 (F3): the conversation id the run was dispatched into, after its `/clear`
     *  (`runs.dispatchConversation`). Written on every dispatch, NULL when omitted, so a later dispatch never keeps an
     *  earlier one's conversation; the spend reads count a reading only in it. */
    conversation?: string | null;
  }): AdvanceResult {
    return tx(this.db, () => {
      this.markDispatched(input.runId, input.sessionId, input.workspace, input.branch, input.resumed);
      this.db.prepare('UPDATE runs SET dispatchConversation = ? WHERE id = ?').run(input.conversation ?? null, input.runId);
      if (input.clearedAt !== null) this.setClearedAt(input.runId, input.clearedAt);
      // Written UNCONDITIONALLY once `briefQueued` is given, both columns
      // together: recording only the interesting branch would make an older row
      // and a dispatch that queued its brief cleanly indistinguishable, which is
      // the same overloaded null the column's nullability exists to prevent.
      if (input.briefQueued !== undefined) {
        this.db.prepare('UPDATE runs SET briefQueued = ?, clearError = ? WHERE id = ?')
          .run(input.briefQueued ? 1 : 0, input.clearError ?? null, input.runId);
      }
      const adv = this.advanceInner(input.runId, 'dispatched', 'coordinator', input.detail);
      if (!adv.ok) return adv;
      for (const title of input.items) this.addWorkItem(input.runId, title, []);
      for (const key of input.intents ?? []) this.holdLandingIntent(input.runId, key, null);
      return adv;
    });
  }

  /** The ONE writer of `landing_intents` (D-7614 wave 5g; D-6096 gave it a second caller, `bindInPlace`): a hold on `key`
   *  for the run's project, set by the run's claimant at `at`, or at the run's own `dispatchedAt` when `at` is null. A
   *  repeated key throws on the primary key, so the caller's transaction rolls back. */
  private holdLandingIntent(runId: number, key: string, at: number | null): void {
    this.db.prepare(
      'INSERT INTO landing_intents (runId, project, key, setBy, takenAt) ' +
      'SELECT id, project, ?, claimedBy, COALESCE(?, dispatchedAt) FROM runs WHERE id = ?',
    ).run(key, at, runId);
  }

  /** The landing intents held in a project for these keys: every row whose run is not terminal, ordered by key then run
   *  id. A raw `state` outside the vocabulary holds, because only the terminal states are excluded. */
  heldLandingIntents(project: string, keys: readonly string[]): readonly LandingIntentHold[] {
    if (keys.length === 0) return [];
    return this.db.prepare(
      'SELECT i.key AS key, i.runId AS runId, r.program AS program FROM landing_intents i JOIN runs r ON r.id = i.runId ' +
      `WHERE i.project = ? AND i.key IN (${keys.map(() => '?').join(',')}) AND r.state NOT IN ${TERMINAL_RUN_STATES_SQL} ` +
      'ORDER BY i.key, i.runId',
    ).all(project, ...keys) as unknown as LandingIntentHold[];
  }

  /**
   * The WHOLE close-time commit, as ONE transaction (fix — review finding 25,
   * D-25's wedge reached through a different door than the one D-25 itself
   * closed): the close route used to run `advance(id,'closing')` and
   * `advance(id, state)` as two INDEPENDENT transactions. A crash, a
   * `node:sqlite` write failure on a full disk, or a SIGTERM landing between
   * the two left the run wedged in `closing` PERMANENTLY — `RUN_TRANSITIONS.
   * closing = ['done','failed']` has no self-edge, no route in this build
   * exposes `POST /api/runs/:id/advance`'s `to:'closing'`, and every retried
   * close 409s at the route's own precondition before touching anything —
   * verbatim the harm D-48 already named for the OTHER ordering bug. Folding
   * both `advance` calls, the handoff-commit write, the outstanding-delivery
   * cancellation (review findings 8/14 — a run's own queued/delivered-unacked
   * mail must not survive its close and replay into the NEXT wave's freshly
   * `/clear`ed context) and the program-retirement check into one `tx()`
   * means a crash between any two of these statements rolls the WHOLE close
   * back to the run's PRE-close state — still `dispatched`/`working`/
   * `awaiting-review`/`merging` (widened, scoped-verify H5: the other two
   * gained their own direct `closing` edge in `RUN_TRANSITIONS` — see that
   * table's own docstring, "D-9's own text no longer describes this tree" —
   * so a crash mid-close can now roll back to either of them too), legally
   * retryable — rather than to a state with no way out.
   */
  closeRun(input: {
    runId: number; finalState: 'done' | 'failed'; causedBy: string;
    handoffCommit: string | null; program: string; viaClosing: boolean;
    /** THE COMPARE-AND-SET (workspace lifecycle spec 2026-09-24 §5.4, "No successor"): when given, the close commits
     *  only while the run's `claimedBy` still equals it, read INSIDE this transaction; otherwise `claimant-changed`
     *  and nothing is written. The dead-coordinator lane passes the crashed id; every other caller passes nothing. */
    expectClaimedBy?: string;
    /** Why the run ended (D-8071): the final advance's `detail`, stored as `closeDetail`. The abandon arm passes
     *  `abandon:<reason>`; every other caller passes nothing. */
    detail?: string;
    /** The close's own bound PR (DT7): `closeWorkRun` passes `closePrFactsOf(line, claim.prNumber)`. ONE writer of
     *  `runs.closePr`, in this transaction; absent or null writes nothing, so the column stays NULL. */
    closePr?: ClosePrFacts | null;
  }): AdvanceResult {
    return tx(this.db, () => {
      if (input.expectClaimedBy !== undefined) {
        const row = this.db.prepare('SELECT claimedBy FROM runs WHERE id = ?').get(input.runId) as
          { claimedBy: string | null } | undefined;
        if (row === undefined) return { ok: false, error: 'unknown-run' };
        if (row.claimedBy !== input.expectClaimedBy) return { ok: false, error: 'claimant-changed', claimedBy: row.claimedBy };
      }
      // `viaClosing: false` is the ABANDON of a `planned` run (D-281 (was D-B4-8)).
      // `RUN_TRANSITIONS.planned` has a `failed` edge and deliberately no
      // `closing` one (`shared/api.ts`'s own docstring), and that table is NOT
      // edited here — clients read it as a refusal vocabulary. So the hop is
      // skipped rather than the table widened; every other statement in this
      // transaction (the handoff write, the delivery cancellation, the
      // program-retirement check) is unchanged and still one commit.
      //
      // No default, for the D-279 (was D-B4-6) reason applied to this parameter: a default
      // is exactly how the abandon path would silently take the ordinary hop
      // and 409 on every wedged `planned` run.
      if (input.viaClosing) {
        const closingAdv = this.advanceInner(input.runId, 'closing', input.causedBy);
        if (!closingAdv.ok) return closingAdv;
      }
      const finalAdv = this.advanceInner(input.runId, input.finalState, input.causedBy, input.detail);
      if (!finalAdv.ok) return finalAdv;
      // Only a SHAPE-VALID handoff commit is ever written (fix — review
      // findings 6/18): the caller (the close route) runs the same 40-hex
      // `SHA` test `verifyDone` uses, independent of whether `verifyDone`
      // itself ran (it is skipped entirely on an explicit abandon, D-49) —
      // `null` is left standing rather than writing a claim this database has
      // never measured or even shape-checked.
      if (input.handoffCommit !== null) this.setHandoffCommit(input.runId, input.handoffCommit);
      if (input.closePr != null) this.db.prepare('UPDATE runs SET closePr = ? WHERE id = ?').run(JSON.stringify(input.closePr), input.runId);
      // Review findings 8/14: cancel this run's own outstanding mail rather
      // than leave it to replay into whatever session (this run's own, next
      // wave, or — once a purged workspace slug is re-minted — an unrelated
      // program entirely) next satisfies `dueDeliveries`'s gate.
      this.cancelOutstandingDeliveries(input.runId);
      // Build 9 D12: the run's claims are released in the SAME transaction as
      // the close — after the final advance succeeded (a refused close
      // releases nothing), beside the delivery cancellation it mirrors. The
      // watcher's `divergence.claim-orphan` is the alarm for the close that
      // never got here.
      this.releaseClaimsForRun(input.runId, Date.now());
      // D-8073 (spec §11.7): an operator or sweep close owes its claimant one word, written here so it cannot be lost to a
      // crash and deleted only by the transaction that queues the notice (`untoldPass`).
      if (input.causedBy === 'operator' || input.causedBy === 'sweep') this.writeUntold(input.runId, input.causedBy, input.detail ?? null);
      // Programme lifecycle W1 (D-8983): D-51's retirement at zero open runs is deleted. A finished last run leaves the
      // programme stored `active`, which `lifecycleOf` shows as Idle; only a decision ends it (`decideInTx`).
      return finalAdv;
    });
  }

  /** The `untold` row of a run just closed by `causedBy`, from the run's own claimant; none for a run with no claimant. Runs
   *  inside `closeRun`'s transaction and opens none. */
  private writeUntold(runId: number, cause: string, detail: string | null): void {
    const r = this.db.prepare('SELECT program, wave, waveOf, claimedBy FROM runs WHERE id = ?').get(runId) as
      { program: string; wave: number; waveOf: number | null; claimedBy: string | null } | undefined;
    if (r === undefined || r.claimedBy === null) return;
    this.db.prepare('INSERT OR REPLACE INTO run_close_untold (runId, program, wave, waveOf, claimant, cause, detail, at) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(runId, r.program, r.wave, r.waveOf, r.claimedBy, cause, detail, Date.now());
  }

  /** A refused close owes the run's claimant one word too (spec §12.2, "Told"): the same `untold` row, with cause `refused` and the
   *  reason as its detail. Opens no transaction. A run with no claimant has nobody to tell. */
  tellRefusal(runId: number, reason: string): void { this.writeUntold(runId, 'refused', reason); }

  /** Every closed run whose claimant has not been told, oldest close first (D-8073, spec §11.7). */
  untoldRows(): UntoldRow[] {
    return this.db.prepare('SELECT runId, program, wave, waveOf, claimant, cause, detail, at FROM run_close_untold ORDER BY at, runId')
      .all() as unknown as UntoldRow[];
  }

  /** One claimant's drain in ONE transaction: re-reads the claimant's rows (a row an heir's rewrite moved away is not its now),
   *  hands them to `send`, which queues the notice, and deletes them. No rows, no call. */
  drainUntold(claimant: string, send: (rows: UntoldRow[]) => void): void {
    tx(this.db, () => {
      const rows = this.untoldRows().filter((r) => r.claimant === claimant);
      if (rows.length === 0) return;
      send(rows);
      this.deleteUntold(rows.map((r) => r.runId));
    });
  }

  /** Delete the `untold` rows of these runs. Opens no transaction: the notice's own holds it (D-8073). */
  deleteUntold(runIds: readonly number[]): void {
    const del = this.db.prepare('DELETE FROM run_close_untold WHERE runId = ?');
    for (const id of runIds) del.run(id);
  }

  /**
   * The landing line's one composite write (landing order wave 5e, D-7614): the run's advance and its line entry in ONE
   * `tx()`, the way `dispatchRun` and `closeRun` compose theirs. It is the ONE writer of `landing_entries.pinnedSha`
   * and `.ejections`. It decides the edge first, so a refused advance writes no entry and no event; it builds the
   * `merging-at:` detail itself from the same head it writes as `pinnedSha`, so the two cannot disagree. The choice of
   * what to write is `decideLandingWrite`'s (L1). The advance is never refused on the line's account (D-7618), and an
   * ejection body on a run not at `merging` is the one refusal of its own (D-7619). A `LandingAdvance` that pairs
   * wrongly with the ACTUAL transition (a `plain` merging -> working included) is a programming error and throws,
   * before any effect. Wave 5f: a pin or a retreat from `merging` that names a PR goes through the landing fence and
   * the recovery hold; its own effects phase (`none`, `applying`, `committing`) says what an exception left uncertain,
   * and an uncertain one fences the line and answers `mayApply`. A verified pin also writes its witness, atomically.
   */
  advanceLanding<I extends LandingRunAdvance | LandingLand>(input: I): AdvanceLandingResultOf<I> {
    const land: LandingLand | null = 'kind' in input && input.kind === 'land' ? input : null;
    const run: LandingRunAdvance | null = land === null ? (input as LandingRunAdvance) : null;
    let effects: 'none' | 'applying' | 'committing' = 'none';
    let touched = false;
    let began = false;
    try {
      return tx(this.db, (): LandingAdvanceResult | LandingLandResult => {
        began = true;
        if (land !== null) {
          // The land arm (wave 5h): a mark takes one entry out of the line and moves no run. Same guard, facts, gate,
          // effects phases and catch as the pin; the mark is one UPDATE of state and detail.
          const marked = ((): LandingLandResult => {
            const fenced = this.landingGuard();
            if (fenced !== null) return { ok: false as const, ...fenced };
            touched = true;
            const read = this.landingFactsInner(land.project);
            if (!read.ok) return read;
            const current = read.facts.entries.find((e) => e.pr === land.pr) ?? null;
            const projection = read.facts.projections.find((p) => p.id === current?.id)?.value ?? null;
            const gate = landingHoldGate(read.facts.recovery, 'land', { project: land.project, pr: land.pr }, projection);
            if (!gate.ok) return { ok: false as const, error: gate.error };
            // Amendment B (D-8626): the verdict of THIS read, inside this transaction, so a repair token the reader carried is
            // compared against the evidence as it stands now. The verdict is no readability: `projection` is passed as read.
            const terminalRepair = read.facts.terminalRepairs.find((r) => r.id === current?.id)?.value;
            const decision = decideLandingLand({ land, current, projection, ...(terminalRepair === undefined ? {} : { terminalRepair }) });
            if (decision.act === 'none') return { ok: true as const, landing: decision.write };
            effects = 'applying';
            this.db.prepare('UPDATE landing_entries SET state = ?, detail = ? WHERE id = ?').run(decision.state, decision.detail, decision.id);
            const after = this.landingFactsInner(land.project);
            const entry = after.ok ? after.facts.entries.find((e) => e.pr === land.pr) ?? null : null;
            if (entry === null) throw new Error('advanceLanding: the entry it just marked reads back absent');
            return { ok: true as const, landing: { kind: decision.state, entry } };
          })();
          if (effects === 'applying') effects = 'committing';
          return marked;
        }
        if (run === null) throw new Error('advanceLanding: an input of neither arm');
        const { runId, to, causedBy, landing } = run;
        const out = ((): LandingAdvanceResult => {
          const row = this.db.prepare('SELECT state, kind, project FROM runs WHERE id = ?').get(runId) as
            { state: string; kind: string; project: string } | undefined;
          if (!row) return { ok: false as const, error: 'unknown-run' as const };
          const from = isRunState(row.state) ? row.state : 'unknown';
          const kind = isRunKind(row.kind) ? row.kind : 'unknown';
          if (!(transitionsFor(kind)[from] as readonly string[]).includes(to)) {
            return { ok: false as const, error: 'bad-transition' as const, from, to };
          }
          if ((landing.kind === 'pin') !== (to === 'merging') || (landing.kind === 'retreat' && to !== 'working')
            || (from === 'merging' && to === 'working' && landing.kind !== 'retreat')) {
            throw new Error(`advanceLanding: a ${landing.kind} advance does not pair with a move to ${to}`);
          }
          if (landing.kind === 'retreat' && landing.ejection !== null && from !== 'merging') {
            return { ok: false as const, error: 'ejection-not-merging' as const, from };
          }
          const episode = landing.kind === 'retreat' ? this.currentEpisode(runId) : null;
          const pr = landing.kind === 'pin' ? landing.pr : episode?.pr ?? null;
          let facts: LandingMutationFacts | null = null;
          let reserved: number | null = null;
          if (pr !== null && (landing.kind === 'pin' || from === 'merging')) {
            const fenced = this.landingGuard();
            if (fenced !== null) return { ok: false as const, ...fenced };
            touched = true;
            const read = this.landingFactsInner(row.project);
            if (!read.ok) return read;
            facts = read.facts;
          }
          const current = facts?.entries.find((e) => e.pr === pr) ?? null;
          const projection = facts?.projections.find((p) => p.id === current?.id)?.value ?? null;
          if (facts !== null && landing.kind !== 'plain') {
            const gate = landingHoldGate(facts.recovery, landing.kind, { project: row.project, pr: pr! }, projection);
            if (!gate.ok) return { ok: false as const, error: gate.error };
            reserved = gate.own?.id ?? facts.nextId;
          }
          const storedState = facts?.stateWords.find((w) => w.id === current?.id)?.value ?? null;
          const decision = decideLandingWrite({ landing, from, runId, current, projection, episode, storedState });
          if (decision.act === 'refuse') return decision.failure;
          if (decision.act === 'insert' && reserved === null) return { ok: false as const, error: 'landing-id-overflow' as const };
          effects = 'applying';
          const adv = this.advanceInner(runId, to, causedBy,
            landing.kind === 'pin' ? mergingAtDetail(landing.head, landing.pr, landing.mode) : undefined);
          if (!adv.ok) return adv;
          if (decision.act === 'none') return { ...adv, landing: decision.write };
          const pinned: LandingEntryState = 'pinned';
          const ejected: LandingEntryState = 'ejected';
          let entryId = reserved;
          if (landing.kind === 'pin' && decision.act === 'insert') {
            this.db.prepare('INSERT INTO landing_entries (id, project, pr, pinnedSha, handoffCommit, runId, state, setBy, pinnedAt) ' +
              'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(reserved, row.project, landing.pr, landing.head, landing.handoffCommit, runId, pinned, causedBy, Date.now());
          } else if (landing.kind === 'pin' && decision.act === 'repin') {
            // A verified re-pin also clears the stale-head marker (a quarantined row re-pins only on a readable projection).
            this.db.prepare('UPDATE landing_entries SET pinnedSha = ?, handoffCommit = ?, runId = ?, state = ?, baseSha = NULL, ' +
              'ejectionKind = NULL, quarantineKind = NULL, detail = NULL, pinnedAt = ? WHERE id = ?').run(landing.head, landing.handoffCommit, runId, pinned, Date.now(), decision.id);
            entryId = decision.id;
          } else if (decision.act === 'eject') {
            // The count is the decider's (bounded at the safe-integer ceiling), never `ejections + 1` in SQL.
            this.db.prepare('UPDATE landing_entries SET state = ?, baseSha = ?, ejectionKind = ?, ejections = ? WHERE id = ?')
              .run(ejected, decision.base, decision.kind, decision.ejections, decision.id);
          } else if (decision.act === 'quarantine') {
            // A stale entry head is not an ejection: only the state and its one marker move (no base, count or notice).
            this.db.prepare("UPDATE landing_entries SET state = 'unknown', quarantineKind = 'stale-episode-head' WHERE id = ?").run(decision.id);
            return { ...adv, landing: { kind: 'kept' as const, state: 'unknown' as const } };
          }
          if (landing.kind === 'pin') {
            // The witness of this verified pin, bound to the subject's latest observation (0 when it has none): the ONLY writer.
            const seen = this.bigReads('SELECT observedSeq FROM landing_subjects WHERE project = ? AND pr = ?')
              .get(row.project, landing.pr) as { observedSeq: bigint } | undefined;
            this.db.prepare('INSERT OR REPLACE INTO landing_projection_witness (entryId, project, pr, observedSeq, runId, pinnedSha, handoffCommit) ' +
              'VALUES (?, ?, ?, ?, ?, ?, ?)').run(entryId, row.project, landing.pr, Number(seen?.observedSeq ?? 0n), runId, landing.head, landing.handoffCommit);
          }
          const after = this.landingFactsInner(row.project);
          const entry = after.ok ? after.facts.entries.find((e) => e.pr === pr) ?? null : null;
          if (entry === null) throw new Error('advanceLanding: the entry it just wrote reads back absent');
          return { ...adv, landing: decision.act === 'eject' ? { kind: 'ejected' as const, entry }
            : { kind: 'pinned' as const, entry, created: decision.act === 'insert' } };
        })();
        if (effects === 'applying') effects = 'committing';
        return out;
      }) as AdvanceLandingResultOf<I>;
    } catch (err) {
      // A plain advance, and a pin or retreat that began but never reached the line (the run read, the pairing
      // programming error, a retreat with no PR or not from merging), carry no landing contract: the failure propagates
      // as it always did. A pin or retreat whose BEGIN threw is the line's own db-unavailable; once the line was
      // reached, a failure is the line's, by its effects phase.
      if ((run !== null && run.landing.kind === 'plain') || (began && !touched)) throw err;
      const recovery = this.landingBoundary();
      if (effects === 'none') return { ok: false, error: 'landing-db-unavailable', recovery } as AdvanceLandingResultOf<I>;
      this.landingFence = recovery;
      return { ok: false, error: effects === 'applying' ? 'landing-db-apply' : 'landing-db-commit', recovery, mayApply: true } as AdvanceLandingResultOf<I>;
    }
  }

  /** The projects the landed reader walks (wave 5h, widened in 5i): the sorted union of the projects holding a row whose
   *  state is not terminal (a word this build does not know included, so no positive pinned/ejected list filters it away),
   *  the projects any recovered subject names, and the projects with a persisted main-red hold. A project of terminal rows
   *  alone needs no read. Behind the landing guard like every landing read; a failure stays typed. */
  landingReadProjects(): { ok: true; projects: string[] } | ({ ok: false } & LandingBoundaryFailure) {
    const fenced = this.landingGuard();
    if (fenced !== null) return { ok: false, ...fenced };
    try {
      const rows = this.db.prepare(
        `SELECT project FROM landing_entries WHERE state NOT IN (${LANDING_TERMINAL_STATES.map((w) => `'${w}'`).join(', ')}) ` +
        'UNION SELECT project FROM landing_subjects ' +
        'UNION SELECT project FROM landing_projects WHERE mainRedHold IS NOT 0 ORDER BY project').all() as { project: string }[];
      return { ok: true, projects: rows.map((r) => r.project) };
    } catch { return { ok: false, error: 'landing-db-unavailable', recovery: this.landingBoundary() }; }
  }

  /** Wave 5i: apply one measured control bundle to the project's `mainRedHold` and queue the exact next-to-land cue, in ONE
   *  owned transaction (`landingControlTx.ts` holds the body). No journal record is written. A failure once a write began
   *  fences the landing entrances exactly as `writeLandingAuthority` does, and a replay or restart alone reopens them. */
  applyLandingControl(input: LandingControlInput): LandingControlApplyResult {
    const fenced = this.landingGuard();
    if (fenced !== null) return { kind: 'failure', failure: fenced };
    const phase: { at: LandingControlPhase } = { at: 'decide' };
    try { return tx(this.db, () => applyLandingControlTx(this, () => this.landingFactsInner(input.project), input, phase)); }
    catch {
      const recovery = this.landingBoundary();
      if (phase.at === 'decide') return { kind: 'failure', failure: { error: 'landing-db-unavailable', recovery } };
      this.landingFence = recovery;
      return { kind: 'failure', failure: { error: phase.at === 'apply' ? 'landing-db-apply' : 'landing-db-commit', recovery, mayApply: true } };
    }
  }

  /** The landing entrances' guard: unavailable without a journal port, `landing-fenced` while the fence stands. */
  private landingGuard(): LandingBoundaryFailure | null {
    if (this.landing.landingJournal === undefined) return { error: 'landing-journal-unavailable', recovery: 'restart' };
    return this.landingFence === null ? null : { error: 'landing-fenced', recovery: this.landingFence };
  }

  /** After a caught landing failure: `replay` only when the connection PROVABLY sits at a clean transaction boundary. An
   *  open handle in a transaction, or one whose state cannot be measured, is closed (and the fence made restart-only); a
   *  close that cannot be proved calls the L5 fail-stop. `tx` suppresses ROLLBACK errors, so a caught throw proves nothing. */
  private landingBoundary(): 'replay' | 'restart' {
    try { if (this.db.isOpen && !this.db.isTransaction) return 'replay'; } catch { /* unprovable: closed below */ }
    this.landingFence = 'restart';
    try { if (this.db.isOpen) this.db.close(); } catch { /* proved below */ }
    let closed = false;
    try { closed = !this.db.isOpen; } catch { /* not proved */ }
    if (!closed) {
      this.landing.onUnusableConnection?.();
      throw new Error('landing: the database connection cannot be proved closed');
    }
    return 'restart';
  }

  /** A landing SELECT: it reads bigints, so an oversized INTEGER reaches the strict reader whole, never rounded. */
  private bigReads(sql: string): StatementSync { const st = this.db.prepare(sql); st.setReadBigInts(true); return st; }

  /** The guarded inner read: every landing SELECT reads bigints, and one project's rows fold into its coherent facts. */
  private landingFactsInner(project: string): LandingReadResult {
    const all = (sql: string, ...p: string[]): Record<string, unknown>[] => this.bigReads(sql).all(...p) as Record<string, unknown>[];
    const entries = all('SELECT id, project, pr, pinnedSha, handoffCommit, runId, state, baseSha, ejectionKind, ejections, afterIds, fixesMain, ' +
      'setBy, pinnedAt, quarantineKind FROM landing_entries WHERE project = ? ORDER BY pinnedAt, id', project);
    const subjects = all('SELECT id, project, pr, bindingKind, observedRunId, observedSeq, creationSeq, creationClaim FROM landing_subjects');
    const authorities = all('SELECT subjectId, afterIds, fixesMain, setBy, seq FROM landing_authority');
    const witnesses = all('SELECT entryId, project, pr, observedSeq, runId, pinnedSha, handoffCommit FROM landing_projection_witness');
    return landingFactsOf(project, {
      entries,
      foreign: all('SELECT id, project, pr FROM landing_entries WHERE project <> ? ORDER BY pinnedAt, id', project),
      subjects, authorities, witnesses,
      flags: all('SELECT operatorPaused, mainRedHold FROM landing_projects WHERE project = ?', project)[0],
      runs: all('SELECT id, claimedBy FROM runs WHERE id IN (SELECT runId FROM landing_entries WHERE project = ? AND runId IS NOT NULL)', project),
      terminalTokens: this.terminalRepairTokens(entries, subjects, authorities, witnesses),
    });
  }

  /**
   * The ONE builder of a terminal repair token (wave 5i, D-8626, Amendment B). One full SHA-256 per entry over, in this fixed
   * order, the row's fifteen retained columns, then the matching subject, authority and witness rows (each, or an explicit
   * absent tag). Every raw value is tagged by its SQLite kind: `["string",s]`, `["bigint","<decimal>"]` (an INTEGER is read
   * as a bigint, so none is rounded), `["number","<text>"]`, `["null"]`, and `["bytes","<lowercase hex of every byte>"]` for a
   * BLOB, so bytes `[0,255]` and the text `00ff` differ, and so do an empty BLOB, the empty string and null. A kind SQLite
   * never returns is not stringified and not dropped: that entry gets NO token, and the fold reads it as retained-fields. L1
   * sees only the string. The land arm calls this again inside its own transaction before it writes.
   */
  private terminalRepairTokens(entries: Record<string, unknown>[], subjects: Record<string, unknown>[], authorities: Record<string, unknown>[],
    witnesses: Record<string, unknown>[]): { id: number; token: string }[] {
    const tag = (v: unknown): unknown[] | null => v === undefined ? ['absent'] : v === null ? ['null'] : typeof v === 'string' ? ['string', v]
      : typeof v === 'bigint' ? ['bigint', v.toString()] : typeof v === 'number' ? ['number', Object.is(v, -0) ? '-0' : String(v)]
      : v instanceof Uint8Array ? ['bytes', Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('hex')] : null;
    const part = (r: Record<string, unknown> | undefined, names: string): unknown[] | null => {
      if (r === undefined) return ['absent'];
      const tags = names.split(' ').map((n) => tag(r[n]));
      return tags.includes(null) ? null : tags;
    };
    const out: { id: number; token: string }[] = [];
    for (const row of entries) {
      const id = typeof row.id === 'bigint' ? Number(row.id) : NaN;
      const subject = subjects.find((s) => s.id === row.id && s.project === row.project && s.pr === row.pr);
      const authority = subject === undefined ? undefined : authorities.find((a) => a.subjectId === subject.id);
      const witness = witnesses.find((w) => w.entryId === row.id && w.project === row.project && w.pr === row.pr);
      const parts = [part(row, 'id project pr pinnedSha handoffCommit runId state baseSha ejectionKind ejections afterIds fixesMain setBy pinnedAt quarantineKind'),
        part(subject, 'id project pr bindingKind observedRunId observedSeq creationSeq creationClaim'), part(authority, 'subjectId afterIds fixesMain setBy seq'),
        part(witness, 'entryId project pr observedSeq runId pinnedSha handoffCommit')];
      if (Number.isSafeInteger(id) && !parts.includes(null)) {
        out.push({ id, token: createHash('sha256').update(JSON.stringify(['ccrc-landing-terminal-repair-v1', ...parts])).digest('hex') });
      }
    }
    return out;
  }

  /** One project's guarded landing facts (entries, flags, recovery and the inner inventories): a synchronous read
   *  transaction behind the fence. The ONLY public landing read. */
  readLanding(project: string): LandingReadResult {
    const fenced = this.landingGuard();
    if (fenced !== null) return { ok: false, ...fenced };
    // An AMBIENT transaction is the caller's: this read neither owns its rollback nor can prove it, so a SQL failure inside it
    // THROWS to the caller (wave 5i, M18), who rolls back and whose own landing entrance, if any, proves the boundary. The catch
    // below owns only the transaction this read opened itself; reaching `landingBoundary` from inside a caller's transaction
    // would find `isTransaction` true and close the shared connection under it.
    let ambient: boolean;
    try { ambient = this.db.isTransaction; } catch { return { ok: false, error: 'landing-db-unavailable', recovery: this.landingBoundary() }; }
    if (ambient) return this.landingFactsInner(project);
    try { return tx(this.db, () => this.landingFactsInner(project)); }
    catch { return { ok: false, error: 'landing-db-unavailable', recovery: this.landingBoundary() }; }
  }

  /** The whole journal, validated, against the DB cursor: `fail` is the typed refusal (never raw text), `snapshot` the
   *  adapter's evidence the caller must release. Absence is bootstrap only with cursor 0 and no overlay rows. */
  private landingHistory(log: LandingJournalPort): { fail: LandingBoundaryFailure | null; snapshot: LandingJournalSnapshot | null;
    records: LandingJournalRecord[]; lastSeq: number; cursor: number; text: string } {
    const r = log.read();
    if (!r.ok) return { fail: { error: 'landing-journal-unreadable', recovery: 'replay' }, snapshot: null, records: [], lastSeq: 0, cursor: 0, text: '' };
    try { return this.landingHistoryOf(r); } catch (err) { r.snapshot.release(); throw err; }
  }

  /** `landingHistory`'s body after a successful read: a throw out of it is released by the caller. `text` is the journal's
   *  text (`''` when absent), for the writer's parse before the append (wave 5j-b). */
  private landingHistoryOf(r: Extract<ReturnType<LandingJournalPort['read']>, { ok: true }>): { fail: LandingBoundaryFailure | null;
    snapshot: LandingJournalSnapshot | null; records: LandingJournalRecord[]; lastSeq: number; cursor: number; text: string } {
    const c = this.bigReads('SELECT appliedSeq AS cursor, (SELECT COUNT(*) FROM landing_subjects) + (SELECT COUNT(*) FROM landing_authority) AS overlay ' +
      'FROM landing_journal_cursor WHERE id = 1').get() as { cursor: bigint; overlay: bigint } | undefined;
    if (c === undefined) throw new Error('landing_journal_cursor has no row');
    const cursor = Number(c.cursor);
    const base = { snapshot: r.snapshot, cursor, records: [] as LandingJournalRecord[], lastSeq: 0, text: r.kind === 'absent' ? '' : r.text };
    if (r.kind === 'absent') {
      return { ...base, fail: cursor !== 0 || c.overlay !== 0n ? { error: 'landing-journal-missing', recovery: 'replay' } : null };
    }
    const p = parseLandingJournal(r.text);
    if (!p.ok) return { ...base, fail: { error: 'landing-journal-invalid', recovery: 'replay', invalid: { reason: p.reason, record: p.record } } };
    const ok = { ...base, records: p.records, lastSeq: p.lastSeq };
    return { ...ok, fail: cursor > p.lastSeq ? { error: 'landing-journal-cursor', recovery: 'replay' } : null };
  }

  /** The ONE SQL writer of `landing_subjects`, `landing_authority` and the cursor, for live writes and replay alike. A
   *  first mention registers a subject, a later one replaces its latest observation; an `entry` record keeps its claim.
   *  The operator's door records (wave 5j, D-9045, D-9046): a `withdraw` is a mention and never touches `landing_authority`,
   *  since a withdrawal writes no order; a `pause` names no subject. Their statements are `applyLandingDoorRecordTx`'s. */
  private applyLandingRecord(r: LandingJournalRecord): void {
    if (r.kind !== 'pause') {
      const ref = this.db.prepare('INSERT INTO landing_subjects (id, project, pr, bindingKind, observedRunId, observedSeq, creationSeq, creationClaim) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET bindingKind = excluded.bindingKind, observedRunId = excluded.observedRunId, ' +
        'observedSeq = excluded.observedSeq');
      const claim = r.kind === 'entry' ? JSON.stringify({ at: r.at, setBy: r.setBy, pinnedSha: r.claim.pinnedSha, handoffCommit: r.claim.handoffCommit }) : null;
      [r.subject, ...(r.kind === 'order' ? r.after : [])].forEach((s, i) => ref.run(s.id, s.project, s.pr, s.binding.kind,
        s.binding.kind === 'run' ? s.binding.observedRunId : null, r.seq, i === 0 && claim !== null ? r.seq : null, i === 0 ? claim : null));
      if (r.kind !== 'withdraw') {
        this.db.prepare('INSERT INTO landing_authority (subjectId, afterIds, fixesMain, setBy, seq) VALUES (?, ?, ?, ?, ?) ON CONFLICT(subjectId) ' +
          'DO UPDATE SET afterIds = excluded.afterIds, fixesMain = excluded.fixesMain, setBy = excluded.setBy, seq = excluded.seq')
          .run(r.subject.id, JSON.stringify(r.kind === 'order' ? r.after.map((a) => a.id) : []), r.kind === 'order' && r.fixesMain ? 1 : 0, r.setBy, r.seq);
      }
    }
    if (r.kind === 'pause' || r.kind === 'withdraw') applyLandingDoorRecordTx(this.db, r);
    this.db.prepare('UPDATE landing_journal_cursor SET appliedSeq = ? WHERE id = 1').run(r.seq);
  }

  /**
   * The ONLY in-process reopen of the landing fence (shared contract §6): needs a provably clean connection, validates the
   * WHOLE history, checks the cursor and any missing history, confirms the exact snapshot is durable (even at an equal
   * cursor), then applies only the suffix and the cursor in ONE transaction. It writes one projection column word, the
   * operator's `withdrawn` (with its `detail` and the cleared marker, `landingDoorsTx.ts`, D-9046), and no pin, landed
   * state, association or witness, and it never notices. Any failure keeps the fence; there is no retry timer.
   */
  replayLandingJournal(): LandingJournalReplay {
    const log = this.landing.landingJournal;
    if (log === undefined) return { ok: false, error: 'landing-journal-unavailable', recovery: 'restart' };
    if (this.landingFence === 'restart') return { ok: false, error: 'landing-fenced', recovery: 'restart' };
    let held: LandingJournalSnapshot | null = null;
    // Which database step a throw interrupted: a failed read or BEGIN is db-unavailable, a failed record db-apply, a
    // failed COMMIT db-commit. (Asserted, not annotated: the closure's assignments are invisible to narrowing.)
    let phase = 'read' as 'read' | 'apply' | 'commit';
    // Called with the fence OPEN, a failed replay closes it (the more severe restart fence a boundary proof sets stays).
    const wasOpen = this.landingFence === null;
    const refuse = (f: LandingBoundaryFailure): LandingJournalReplay => {
      if (wasOpen) this.landingFence = this.landingFence ?? f.recovery;
      return { ok: false, ...f };
    };
    try {
      if (this.landingBoundary() === 'restart') return { ok: false, error: 'landing-fenced', recovery: 'restart' };
      const hist = this.landingHistory(log);
      held = hist.snapshot;
      if (hist.fail !== null) return refuse(hist.fail);
      const confirmed = log.confirmDurable(held!);
      if (!confirmed.ok) {
        return refuse({ recovery: 'replay', error: confirmed.error === 'durability' ? 'landing-journal-durability'
          : confirmed.error === 'changed' ? 'landing-journal-changed' : 'landing-journal-unreadable' });
      }
      const suffix = hist.records.filter((r) => r.seq > hist.cursor);
      tx(this.db, () => { phase = 'apply'; suffix.forEach((r) => this.applyLandingRecord(r)); phase = 'commit'; });
      this.landingFence = null;
      return { ok: true, applied: suffix.length, lastSeq: hist.lastSeq };
    } catch {
      const error = phase === 'commit' ? 'landing-db-commit' : phase === 'apply' ? 'landing-db-apply' : 'landing-db-unavailable';
      return refuse({ error, recovery: this.landingBoundary() });
    } finally { held?.release(); }
  }

  /**
   * The ONE authoritative landing write: an entry for a PR with no run, a PR's order edges and flag, and (wave 5j-b) the
   * operator's pause or resume of a project's line and withdrawal of one entry. Validate the complete journal and cursor,
   * gather the guarded facts in the same transaction, decide (L1), build the record and PARSE it after the journal's text
   * with the journal's own parser (`landingAppendParses`, every kind: a line the next read would refuse answers
   * `landing-record-unparseable` and appends nothing), append, apply it to the overlay (a creation to its projection too, a
   * withdrawal with its notices, queued in this transaction), COMMIT. A no-op and an unchanged pause append nothing. A
   * failure once the append was entered fences every landing entrance and answers `mayApply` with the phase that failed; a
   * refusal before it appends nothing and fences nothing. Typed by its command (`LandingAuthorityWriteOf`).
   */
  writeLandingAuthority<C extends LandingAuthorityCommand>(command: C, at: number): LandingAuthorityWriteOf<C> {
    const answer = (w: LandingAnyWrite): LandingAuthorityWriteOf<C> => w as LandingAuthorityWriteOf<C>;
    const log = this.landing.landingJournal;
    const fenced = this.landingGuard();
    if (log === undefined || fenced !== null) return answer({ ok: false, ...(fenced ?? { error: 'landing-journal-unavailable' as const, recovery: 'restart' as const }) });
    const phase: { at: JournalPhase } = { at: 'decide' };
    let held: LandingJournalSnapshot | null = null;
    try {
      return answer(tx(this.db, (): LandingAnyWrite => appendThenApply<{ snapshot: LandingJournalSnapshot; record: LandingJournalRecord;
        mutation: Parameters<typeof landingRecordOf>[1] }, LandingAnyWrite, LandingAnyWrite>({
        decide: () => {
          const hist = this.landingHistory(log);
          held = hist.snapshot;
          const stop = (f: LandingBoundaryFailure): { stop: LandingAnyWrite } => { this.landingFence ??= 'replay'; return { stop: { ok: false, ...f } }; };
          if (hist.fail !== null) return stop(hist.fail);
          if (hist.lastSeq !== hist.cursor) return stop({ error: 'landing-journal-cursor', recovery: 'replay' });
          const read = this.landingFactsInner(command.project);
          if (!read.ok) return { stop: read };
          const decision = decideLandingMutation(command, read.facts);
          if (!decision.ok) {
            return { stop: decision.error === 'landing-projection-unreadable' ? { ok: false, error: decision.error, recovery: 'repair' }
              : { ok: false, error: decision.error } };
          }
          const m = decision.mutation;
          if (m.kind === 'noop') return { stop: { ok: true, entry: m.entry, previous: m.entry, changed: false, seq: null, coordinator: m.coordinator, released: [] } };
          if (m.kind === 'unchanged') return { stop: { ok: true, project: m.project, operatorPaused: m.operatorPaused, changed: false, seq: null } };
          if (hist.lastSeq >= Number.MAX_SAFE_INTEGER) return { stop: { ok: false, error: 'landing-sequence-overflow' } };
          const record = landingRecordOf(command, m, hist.lastSeq + 1, at);
          // The exact bytes the adapter appends (`landingJournal.ts`: one `JSON.stringify(record)` plus LF).
          if (!landingAppendParses(hist.text, record, `${JSON.stringify(record)}\n`)) return { stop: { ok: false, error: 'landing-record-unparseable' } };
          return { go: { snapshot: held!, mutation: m, record } };
        },
        append: ({ snapshot, record }) => {
          const appended = log.append(snapshot, record);
          if (!appended.ok) throw new Error('landing journal append failed');
        },
        apply: ({ record, mutation }) => {
          this.applyLandingRecord(record);
          if (mutation.kind === 'entry') {
            this.db.prepare('INSERT INTO landing_entries (id, project, pr, pinnedSha, handoffCommit, runId, state, setBy, pinnedAt) ' +
              "VALUES (?, ?, ?, ?, ?, NULL, 'pinned', ?, ?)").run(mutation.id, mutation.project, mutation.pr, mutation.pinnedSha, mutation.handoffCommit, mutation.setBy, at);
          }
          const after = this.landingFactsInner(command.project);
          if (!after.ok) throw new Error('landing write reads back unreadable');
          if (mutation.kind === 'pause') return { ok: true, project: mutation.project, operatorPaused: after.facts.flags.operatorPaused, changed: true, seq: record.seq };
          const pr = mutation.kind === 'entry' ? mutation.pr : mutation.entry.pr;
          const entry = after.facts.entries.find((e) => e.pr === pr);
          if (entry === undefined) throw new Error('landing write reads back absent');
          if (mutation.kind === 'withdraw') {
            const notices = queueLandingDoorNoticesTx(this, mutation, landingWithdrawNoticesOf({ project: mutation.entry.project, mutation, seq: record.seq, at }));
            return { ok: true, entry, previous: mutation.entry, changed: true, seq: record.seq, notices, coordinator: mutation.coordinator };
          }
          // The order's association is the decision's (readable only); a creation is a no-run entry by construction.
          return mutation.kind === 'order'
            ? { ok: true, entry, previous: mutation.entry, changed: true, seq: record.seq, coordinator: mutation.coordinator, released: mutation.released }
            : { ok: true, entry, previous: null, changed: true, seq: record.seq, coordinator: { kind: 'no-run' }, released: [] };
        },
      }, phase)));
    } catch {
      const recovery = this.landingBoundary();
      if (phase.at === 'decide') return answer({ ok: false, error: 'landing-db-unavailable', recovery });
      this.landingFence = recovery;
      return answer({ ok: false, recovery, mayApply: true,
        error: phase.at === 'append' ? 'landing-journal-append' : phase.at === 'apply' ? 'landing-db-apply' : 'landing-db-commit' });
    } finally { (held as LandingJournalSnapshot | null)?.release(); }
  }

  /** Review findings 8/14: every `queued` or `delivered`-but-unacked delivery
   *  of this run's OWN mail, parked `rejected('undeliverable')` — the same
   *  typed park `sweepMail` already uses for a delivery that cannot be
   *  completed. Called from `closeRun`'s own transaction, but plain enough
   *  (no nested `tx()`) to also call standalone, which `mail-sweep.test.ts`'s
   *  unit-level coverage of this method does. An already-`acked` row is left
   *  alone — it is not outstanding, and this is not the ack-race guard
   *  `markDelivered`/`rejectDelivery` carry for THEIR own callers.
   *
   *  A delivery the fixed-line table holds until acked (a report to the Overlord that names this run; Overlord W2, request ids
   *  A, review 4216 F1) is NOT cancelled: only the inbox's ack ends it. The hold is asked of its one definition
   *  (`heldDeliveryIdsOf`, envelope.ts), never restated here in SQL. */
  cancelOutstandingDeliveries(runId: number): DeliveryBulkWrite {
    const held = this.heldDeliveryIdsOfRun(runId);
    return { changed: this.writeDeliveries(
      "state = 'rejected', rejectCode = 'undeliverable', lastError = ?", [MAIL_RUN_CLOSED_ERROR], 'outstanding',
      `mailId IN (SELECT id FROM mail WHERE runId = ?)${held.length === 0 ? '' : ` AND id NOT IN (${placeholders(held.length)})`}`,
      [runId, ...held]) };
  }

  /** D-9423: every still-`queued` turn report on `runId` but `keepMailId`, rejected `MAIL_TURN_REPORT_SUPERSEDED_ERROR`.
   *  Keyed on the run, not the worker; a `delivered` report is never touched (`state = 'queued'`). */
  supersedeTurnReports(runId: number, keepMailId: number): DeliveryBulkWrite {
    return { changed: this.writeDeliveries(
      "state = 'rejected', rejectCode = 'undeliverable', lastError = ?", [MAIL_TURN_REPORT_SUPERSEDED_ERROR], 'outstanding',
      "state = 'queued' AND mailId IN (SELECT id FROM mail WHERE runId = ? AND fromId = 'operator' AND subject = 'turn-report' AND id <> ?)",
      [runId, keepMailId]) };
  }

  /** How many of the run's turn reports still wait `queued`: what the next send supersedes. */
  queuedTurnReports(runId: number): number {
    return Number((this.db.prepare("SELECT COUNT(*) AS n FROM mail m JOIN mail_deliveries d ON d.mailId = m.id WHERE m.runId = ? AND m.fromId = 'operator' " +
      "AND m.subject = 'turn-report' AND d.state = 'queued'").get(runId) as { n: number }).n);
  }

  /** The run's turn reports superseded since the newest one that reached the coordinator or parked for another reason. */
  turnReportsSupersededSince(runId: number): number {
    const mine = "m.runId = ? AND m.fromId = 'operator' AND m.subject = 'turn-report'";
    return Number((this.db.prepare(
      `SELECT COUNT(*) AS n FROM mail m JOIN mail_deliveries d ON d.mailId = m.id WHERE ${mine} AND d.lastError = ? AND d.state = 'rejected' ` +
      `AND m.id > COALESCE((SELECT MAX(m.id) FROM mail m JOIN mail_deliveries d ON d.mailId = m.id WHERE ${mine} AND d.state <> 'queued' ` +
      "AND COALESCE(d.lastError, '') <> ?), 0)",
    ).get(runId, MAIL_TURN_REPORT_SUPERSEDED_ERROR, runId, MAIL_TURN_REPORT_SUPERSEDED_ERROR) as { n: number }).n);
  }

  /** The ids of this run's outstanding deliveries that the fixed-line table holds until acked (`heldDeliveryIdsOf`). */
  private heldDeliveryIdsOfRun(runId: number): number[] {
    const rows = this.db.prepare(
      'SELECT d.id AS id, d.mailId AS mailId, d.toId AS toId, m.fromId AS fromId, m.subject AS subject, m.toId AS mailToId ' +
      `FROM mail_deliveries d JOIN mail m ON m.id = d.mailId WHERE m.runId = ? AND d.state IN ${OUTSTANDING_STATES_SQL}`,
    ).all(runId) as unknown as { id: number; mailId: number; toId: string; fromId: string; subject: string; mailToId: string }[];
    return [...heldDeliveryIdsOf(rows.map((r) => ({ id: r.mailId, fromId: r.fromId, subject: r.subject, toId: r.mailToId })), rows)];
  }

  /** Child reclamation (spec 2026-09-22 §5.6): every outstanding delivery
   *  ADDRESSED TO `toId`, parked `rejected('undeliverable')` with
   *  `MAIL_CHILD_RECLAIMED_ERROR` — called by `reclaimChild` ONLY once the
   *  child is gone: after `ws-reclaim` answered `reclaimed`, or when its own
   *  registry read MEASURED the row absent — confirmed by a second listing
   *  naming no `.uuid`/`.child` for the id (an earlier attempt's box half
   *  finished without reaching this call). Never before, and never on a
   *  refusal or a failure — those leave a live recipient that may still read
   *  its mail.
   *
   *  KEYED ON THE RECIPIENT, and that is why it is its own writer rather than
   *  `cancelOutstandingDeliveries` above: that one is keyed on `mail.runId`, so
   *  it cannot reach a delivery from an EARLIER wave's run that the child never
   *  acked, nor peer mail with no run at all. `mail_deliveries.toId` is the
   *  RESOLVED session, never the `'coordinator'`/`'worker'` role `mail.toId`
   *  may carry, so this parks exactly what was sent to the child.
   *
   *  RETURNS the number of rows it parked, never `void` — so it is not one of
   *  the writers CLAUDE.md lists as returning `void`, and a caller can tell a
   *  park from a no-op. An already-`acked` or already-parked row is left
   *  alone: `OUTSTANDING_STATES_SQL` is the whole guard. Plain enough (no
   *  nested `tx()`) to call standalone, like its sibling. */
  cancelDeliveriesTo(toId: string): DeliveryBulkWrite {
    return { changed: this.writeDeliveries(
      "state = 'rejected', rejectCode = 'undeliverable', lastError = ?", [MAIL_CHILD_RECLAIMED_ERROR], 'outstanding',
      'toId = ?', [toId]) };
  }

  /**
   * THE ONE WRITER that can RE-BIND `runs.sessionId` (design 2026-09-08 §4).
   *
   * The other writer of this column, named honestly rather than hidden:
   * `reconstruct`'s `INSERT INTO` statement for `runs` lists `sessionId` and
   * makes a FRESH row off the registry, with no predecessor and no mail to
   * inherit, so it is not a
   * re-bind and the funnel has nothing to do for it. `coord-store.test.ts`'s
   * one-writer scan counts BOTH shapes and argues the second. Two writers
   * existed before this method: `setSession`
   * (the open route's wave-N>=2 reclaim, and the fresh-spawn arm of dispatch)
   * and `markDispatched`. Each was an unconditional UPDATE, so the day a
   * recovery re-binds a live run — a held workspace reaped, a fresh `ws-add`
   * into the same run — the mail already addressed to the outgoing occupant
   * would sit in a mailbox nobody reads, and `sweepMail` would go on
   * injecting it there.
   *
   * MEASURED, NOT ASSUMED: a route DOES re-bind a live run today. The open
   * route (`routes.ts`, `POST /api/runs`) calls `setSession` whenever the
   * request names a `sessionId` AND its `ws-hold` has succeeded, and
   * `openRun`'s dup arm keys its reuse on `(program, wave, waveOf, claimedBy,
   * state = 'planned')` — NOT on `sessionId`. So a second
   * open of the same still-`planned` wave, naming a DIFFERENT sessionId than
   * the first, finds the dup row, returns it unchanged, and — once the hold
   * on the new session's workspace holds — the open route's `setSession` call
   * re-binds it, re-issuing (or parking) whatever worker mail the predecessor
   * session was owed, and records a `session-rebound: <predecessor> ->
   * <heir>, <n> re-issued` event naming both occupants. The `rebound` branch
   * below is reached by this live path, not only by the store test that
   * drives it directly.
   *
   * NO `tx()` OF ITS OWN. `DatabaseSync` transactions do not nest, so both
   * callers own the transaction around this funnel. `markDispatched` reaches
   * it from inside the `tx()` of the store method whose docstring opens "The
   * WHOLE dispatch commit, as ONE transaction" (`dispatchRun` — there is no
   * `commitDispatch` in this file). The open route performs `ws-hold` first,
   * then wraps its predecessor read, `setSession` call and rebound event in one
   * `tx()`. Thus a refused external hold makes no database write, while any
   * later SQLite failure rolls the binding, re-issued delivery and event back
   * together (D-2505).
   */
  bindSession(runId: number, sessionId: string, bornAt?: number | null): { rebound: boolean; reissued: number } {
    const row = this.db.prepare('SELECT sessionId FROM runs WHERE id = ?')
      .get(runId) as { sessionId: string | null } | undefined;
    const predecessor = row?.sessionId ?? null;
    // Asked once: both the birth clear and the occupant stamp below act only when this bind changes the occupant.
    const changesOccupant = predecessor !== sessionId;
    this.db.prepare('UPDATE runs SET sessionId = ? WHERE id = ?').run(sessionId, runId);
    // The child's BIRTH is write-once PER BOUND SESSION, never a first stamp
    // per run (child-reclamation spec §5.1, §5.3 — `childBirthOf` reads these
    // two columns, `coord/childSpent.ts`). An EXPLICIT `bornAt` — only the
    // fresh-spawn dispatch arm passes one, because it alone knows whether this
    // spawn is genuinely new or an adoption of an earlier attempt's workspace —
    // wins outright: a real stamp writes `sessionBornFor = sessionId` beside
    // it, and an explicit `null` (the adopted arm) writes `sessionBornFor =
    // NULL` too — there is no birth to attribute, so nothing is attributed.
    // Omitting the argument means this bind is not the moment of birth: a
    // same-session re-statement leaves BOTH columns untouched (this call is
    // outside a `tx()` on the fresh-spawn arm — see below — so the invariant
    // `sessionId IS NULL ⇒ sessionBornAt IS NULL` is what keeps a crash
    // between the two UPDATEs fail-closed: the predecessor there is always
    // NULL, never a bound session whose birth this branch could leave
    // orphaned), and an occupant change nulls both, because a birth dated to
    // a session that no longer holds this run is not this session's birth —
    // `sessionBornFor` is how `childBirthOf` catches a birth an OLDER build
    // left stale across a rollback (a build that predates this column rebinds
    // `sessionId` through `clearSession`/two-argument `setSession` without
    // touching either). Neither statement below names `sessionId` in its SET
    // list, so the one-writer scan above still counts exactly one write of
    // that column per statement.
    if (bornAt !== undefined) {
      this.db.prepare('UPDATE runs SET sessionBornAt = ?, sessionBornFor = ? WHERE id = ?')
        .run(bornAt, bornAt === null ? null : sessionId, runId);
    } else if (changesOccupant) {
      this.db.prepare('UPDATE runs SET sessionBornAt = NULL, sessionBornFor = NULL WHERE id = ?').run(runId);
    }
    // The bound incarnation (ARCH-62, #1407): a bind that names no birth of its own (a later wave bound to a worker that
    // already exists) records the birth of the occupant it binds to, so `bindsRun` answers it exactly. No stamp, and
    // today's answers, where the session never had a placeable birth.
    // Only when the bind changes the occupant: a same-session re-statement (markDispatched after an adopted bind's
    // explicit null) must not date the run to an earlier occupant's birth.
    if (bornAt === undefined && changesOccupant) this.stampOccupantBirth(runId, sessionId);
    // A later wave bound to a child held a child too (D-8068): the run its mark names is not the only row it ends.
    if (changesOccupant) this.inheritHadChild(runId, sessionId);
    // NULL is a FIRST bind, not a re-bind, and it re-issues nothing: there is no
    // predecessor to inherit from, and every wave-1 dispatch on the box lands
    // here. The same-session case is a re-statement, not a change of occupant.
    if (predecessor === null || predecessor === sessionId) return { rebound: false, reissued: 0 };
    const reissued = this.requeueAbandonedMail({ role: 'worker', runId }, sessionId, [predecessor]);
    return { rebound: true, reissued };
  }

  /** Stamp run `runId` (just bound to `sessionId`, with no birth of its own) with the birth of `sessionId`'s newest
   *  placeable occupant: the newest run recording a birth FOR this session that `childBirthOf` places (the birth equals
   *  the run's `dispatchStartedAt`). Write-once: a run that carries a birth keeps it. A session with no such run is a
   *  coordinator, a manual workspace or an adopted one: it stays unstamped and keeps the id-string rule. On a worker
   *  alive across migration 16 the newest placeable birth can be a backfilled wave-N row, not the minting run: the
   *  legacy exception `runBinding.ts` names (WHICH RUNS BIND A BORN INCARNATION). */
  private stampOccupantBirth(runId: number, sessionId: string): void {
    this.db.prepare(
      'UPDATE runs SET sessionBornAt = b.at, sessionBornFor = ? FROM ' +
      '(SELECT sessionBornAt AS at FROM runs WHERE sessionBornFor = ? AND sessionBornAt = dispatchStartedAt ' +
      'ORDER BY sessionBornAt DESC LIMIT 1) AS b WHERE runs.id = ? AND runs.sessionBornAt IS NULL',
    ).run(sessionId, sessionId, runId);
  }

  /** Run `runId`, just bound to `sessionId`, had a child when an earlier run bound to that session did (D-8068). This
   *  can read true of a workspace that is no child: a recycled name, or a mark that outlived its attempt
   *  (`markHadChild`, sticky) on a row that then bound another session, and later waves inherit either.
   *  `RunSummary.hadChild` says what that costs. */
  private inheritHadChild(runId: number, sessionId: string): void {
    this.db.prepare(
      'UPDATE runs SET hadChild = 1 WHERE id = ? AND EXISTS (SELECT 1 FROM runs m WHERE m.sessionId = ? AND m.hadChild = 1)',
    ).run(runId, sessionId);
  }

  /**
   * Deviation (found while executing Task 9; not in the plan's own Task 9
   * File Structure entry, which named only `routes.ts` — see the plan's D-45):
   * `POST /api/runs`'s body may name an existing workspace (`sessionId?`,
   * wave N>=2 reclaiming the workspace it held since wave 1) and the OPEN
   * route places the hold immediately — spec:120-123, "When sessionId names
   * an existing workspace, places the hold immediately." Task 9's dispatch
   * route then needs to read `run.sessionId` back OFF THE ROW to decide
   * `CCD_ARGV.wsAdd` vs `CCD_ARGV.ensure` (D-1: "No sessionId on the run ->
   * ws-add; otherwise -> ensure") — but `openRun`'s own signature never took
   * a `sessionId`, and no writer of the column existed for anything but
   * `markDispatched` (a DISPATCH-time write that also stamps
   * `dispatchedAt`/`resumed`, both false of an open-time claim). This is the
   * matching open-time write, on `foldPrLineage`/`setHandoffCommit`'s single-
   * column-`UPDATE` pattern, deliberately NOT touching `dispatchedAt` or
   * `resumed` — a run whose wave N>=2 open just reclaimed its workspace has
   * not been dispatched yet, and must not read as though it had.
   *
   * AMENDED (design 2026-09-08 §4): the single-column `UPDATE` moved into
   * `bindSession` above, which is now the one writer of this column. Every
   * sentence in the paragraph above is still true of what this method DOES;
   * what changed is only where the statement lives.
   */
  setSession(runId: number, sessionId: string, bornAt?: number | null): { rebound: boolean; reissued: number } {
    // Delegated, not re-implemented: `bindSession` above is the writer of this
    // column. Its answer is RETURNED, not dropped (D-2351; PR #75 review
    // round 1, store-2): the open route is a live RE-bind path — a retried open of a
    // still-`planned` wave naming a different session reaches it with a
    // predecessor — and records what it was told on the run's trail. The
    // fresh-spawn arm (`dispatch.ts`) binds a run that names no session yet,
    // where the answer is always `{rebound:false, reissued:0}` and is ignored.
    //
    // `bornAt` (migration 16) is forwarded as-is, undefined included:
    // `bindSession` is where the write-once-birth logic lives, on both the
    // explicit and the omitted arm, so this method adds nothing of its own.
    // The open route (`routes.ts`) calls the two-argument form, never naming a
    // birth — it re-binds an already-dispatched wave, not a fresh spawn.
    return this.bindSession(runId, sessionId, bornAt);
  }

  /**
   * THE ONE UNBIND (child-reclamation wave 2, spec §5.4): `runs.sessionId`
   * back to NULL on a `planned` run, with `workspace`/`branch` beside it, and
   * the act attributed on the run's own trail — ONE transaction, so a run is
   * never unbound without its `session-unbound` event, nor the reverse.
   *
   * Its one caller is dispatch's resume arm, AFTER the fleet act (D-48's
   * order): the spent child's claim is released, or handed to a surviving
   * sibling, first, and only a fleet act that succeeded unbinds the row. The
   * run stays `planned` — where a run awaiting dispatch already sits — so no
   * backwards transition is invented, and the next dispatch takes the
   * fresh-spawn arm and mints a new child.
   *
   * NOT A RE-BIND, which is why it is not `bindSession` and why
   * `coord-store.test.ts`'s one-writer scan names it separately: it binds no
   * value to the column, so it can hand the run to nobody. What it does NOT
   * do, stated rather than hidden: worker mail this run's worker was sent on
   * the spent child stays addressed to the spent child — the next
   * `bindSession` sees a NULL predecessor and re-issues nothing. On the one
   * path that calls this (a `planned` run whose dispatch never queued its
   * brief) that set is empty unless a coordinator mailed the run's worker
   * before dispatching it.
   *
   * `pr` rides in for the event's words only: the store holds no PR for a run
   * that has not closed. `cleared: false` — and nothing written — when no
   * `planned` row with a binding matched: an unknown id, a run that has left
   * `planned`, or one already unbound.
   */
  clearSession(runId: number, pr: number): { ok: true; cleared: boolean } {
    return tx(this.db, () => {
      const row = this.db.prepare("SELECT sessionId FROM runs WHERE id = ? AND state = 'planned'")
        .get(runId) as { sessionId: string | null } | undefined;
      if (row === undefined || row.sessionId === null) return { ok: true as const, cleared: false };
      // `sessionBornAt`/`sessionBornFor` clear alongside `sessionId` (migration
      // 15): the spent occupant's birth belongs to nobody once the run names no
      // session, and the next dispatch's fresh-spawn arm mints a fresh birth
      // for whichever session it binds.
      this.db.prepare(
        "UPDATE runs SET sessionId = NULL, workspace = NULL, branch = NULL, " +
        "sessionBornAt = NULL, sessionBornFor = NULL WHERE id = ? AND state = 'planned'",
      ).run(runId);
      this.recordRunEvent(runId, 'coordinator', `session-unbound: ${row.sessionId} (workspace-spent #${pr})`);
      return { ok: true as const, cleared: true };
    });
  }

  /**
   * `runs.clearedAt` — the proof D-1's post-resume `/clear` actually
   * committed (`RunSummary.clearedAt`'s own docstring; the column landed in
   * Task 2's v1 DDL, unwritten, per D-1's own amendment). Mirrors
   * `foldPrLineage`/`setHandoffCommit`: a single-column `UPDATE`, called once,
   * by the dispatch route, and ONLY when the injected `/clear` actually
   * verified — a refused send (dialog open, draft present) leaves this
   * column honestly null, never called with a guess. */
  setClearedAt(runId: number, at: number): void {
    this.db.prepare('UPDATE runs SET clearedAt = ? WHERE id = ?').run(at, runId);
  }

  /**
   * Did a LIVE run's dispatch record that it typed `/clear` into this
   * session's box and never had it taken? (Task 407.)
   *
   * The provenance half of `sendPrompt`'s `ownStrandedClear` gate, and the
   * only thing in this system that can answer it. `dispatch.ts` types the
   * literal `/clear` into a resumed worker before its wave brief; when the
   * Enter is swallowed it writes `clear-refused:enter-ignored` onto the run
   * (D-47). That row is the record — the text in the box is not, because
   * `/clear` is four characters a human plausibly types and leaves sitting,
   * and nothing about the STRING distinguishes ours from theirs. No row, no
   * permission: `sendPrompt` refuses `draft-present` exactly as it does today,
   * which is the default rather than a fallback (operator ruling).
   *
   * THREE NARROWINGS, all deliberate:
   *  - `CLEAR_REFUSED_STRANDS_TEXT` only — see its own docstring for why
   *    `verify-failed`, which since Build 8 also leaves text in the box, is
   *    NOT proof of what is in it.
   *  - a run in a TERMINAL state grants nothing: a run nobody is waiting on
   *    is not a run whose box anyone is about to read.
   *  - AND THE PROOF IS SPENT BY THE FIRST DELIVERY THAT LANDS (review, W4c
   *    finding 1). Without this the row licensed a C-u at that box on EVERY
   *    later delivery for the whole life of the run — `run_events` rows are
   *    durable forever — so one strand, once, permanently defeated the
   *    operator ruling for that session: refuse-only EXCEPT where the lane
   *    can prove it typed THAT text. A proof that outlives the text it is
   *    about is not a proof of it.
   *
   * WHAT SPENDS IT, and why that fact and not a clock. `sweepMail` calls
   * `markDelivered` only on `sendPrompt`'s `ok`, which means the box echoed
   * our text and was EMPTY after Enter — so a delivery landed in this session
   * at or after the strand is durable, server-MEASURED evidence that the
   * stranded `/clear` is no longer in that box. Anything typed there since is
   * somebody else's, and gets the ordinary `draft-present` refusal. A time or
   * attempt bound was the alternative and is strictly worse here: the wedge
   * survives untouched for as long as no mail is due, so a clock would revoke
   * a proof that is still exactly true, and grant one that is not, purely on
   * how busy the program happened to be. `>=`, not `>`: a same-millisecond
   * tie retires the proof, biasing the ambiguous case toward the refusal. A
   * row still QUEUED carries a null `deliveredAt` and fails that comparison
   * on its own (SQLite's three-valued logic), so there is deliberately no
   * separate null check — it would be a conjunct no mutation could turn red.
   *
   * WHAT IT DOES NOT COVER, stated rather than discovered: a box emptied by
   * something this store cannot see — a later dispatch's own `/clear`, or an
   * operator (or the PWA composer) sending a turn by hand — leaves the proof
   * standing, because none of those write a durable row here. The terminal-
   * state narrowing above is the only backstop for that case. Closing it
   * properly means a fact about the BOX, which nothing in this system records
   * today.
   *
   * SYNCHRONOUS, like everything here, and a dedicated one-row read: it runs
   * only for a delivery that has already cleared every gate and is about to
   * be typed, never over every due row on every sweep. The `mail_deliveries`
   * arm has no index to use (`toId` carries none — `mailForRecipient` scans
   * it too), which is affordable at exactly that call rate and would not be
   * on a per-row one.
   */
  strandedClear(sessionId: string): boolean {
    // D-2794: the pair is L0's; an `unknown` row is LIVE here, as everywhere.
    const row = this.db.prepare(
      'SELECT 1 AS x FROM run_events e JOIN runs r ON r.id = e.runId ' +
      `WHERE r.sessionId = ? AND e.detail = ? AND r.state NOT IN (${TERMINAL_RUN_STATES.map(() => '?').join(', ')}) ` +
      'AND NOT EXISTS (SELECT 1 FROM mail_deliveries d ' +
      'WHERE d.toId = r.sessionId AND d.deliveredAt >= e.at) ' +
      'LIMIT 1',
    ).get(sessionId, CLEAR_REFUSED_STRANDS_TEXT, ...TERMINAL_RUN_STATES);
    return row !== undefined;
  }

  /** Stamped immediately BEFORE the `ws-add` that mints a fresh workspace —
   *  the one moment the run knows a dispatch is in flight and the session id
   *  does not exist yet (the server learns that id by registry diff, after the
   *  call returns). A MEASUREMENT, not a mode flag: nothing clears it, `state`
   *  moving to `dispatched` is what ends the "dispatching" render, and
   *  `dispatchedAt - dispatchStartedAt` is then how long the spawn took. A
   *  retry overwrites it with the new attempt's start, which is the honest
   *  answer to "when did the dispatch that is running now begin".
   *
   *  ONE CALL SITE, AND IT IS THE FRESH-SPAWN ARM: the wave N>=2 resume (D-1)
   *  deliberately does not call this, so NULL means "no fresh-spawn dispatch
   *  has started" and not "nothing has been dispatched" — see
   *  `RunSummary.dispatchStartedAt`, which names both conditions, and the pin
   *  in `run-routes.test.ts` that makes the scope cost a test to change.
   *
   *  `setClearedAt`/`setHandoffCommit`'s single-column `UPDATE`, and
   *  deliberately touching NOTHING else — least of all `state`, which is a
   *  separate write with its own `run_events` attribution. Takes `at` rather
   *  than reading a clock, on `markDispatched`'s precedent: the caller owns the
   *  moment being recorded. */
  markDispatchStarted(runId: number, at: number): void {
    this.db.prepare('UPDATE runs SET dispatchStartedAt = ? WHERE id = ?').run(at, runId);
  }

  /** The moment `dispatchRun` last ANSWERED for this run, whatever it answered (migration 48, D-8077; the run-close lane's
   *  R4): a proceed, a pause, a cap, a refusal. It counts as the programme's activity, so a coordinator that keeps trying to
   *  dispatch a wave is not quiet. ONE CALL SITE, `dispatchRun`'s wrapper; one `UPDATE`, touching nothing else. */
  noteDispatchAttempt(runId: number, at: number): void {
    this.db.prepare('UPDATE runs SET lastDispatchAttemptAt = ? WHERE id = ?').run(at, runId);
  }

  /** This run's dispatch is asking ccd for a child (migration 41, D-8068). Written BEFORE `ws-add --child`, beside
   *  `markDispatchStarted`, for that method's reason: a `ws-add` that comes back after the dispatch stopped reading is
   *  still this run's child, and the dead-dispatch pass binds it with no further word from this arm. Sticky: a retry on
   *  a box that lost `child-argv-v1` can still adopt the marked workspace of the attempt before it. `hydrateRun` answers
   *  false until a session is bound, so an attempt that minted nothing says nothing. */
  markHadChild(runId: number): void {
    this.db.prepare('UPDATE runs SET hadChild = 1 WHERE id = ?').run(runId);
  }

  /** Dispatch's write: the workspace a run landed in, and whether it was a
   *  fresh spawn or D-1's resume+`/clear`. Does NOT itself advance `state` —
   *  the caller (Task 9's dispatch route) calls `advance` separately, so the
   *  two writes stay independently attributable in `run_events`.
   *
   *  `workspace`/`branch` are nullable, matching the column (`runs.workspace`/
   *  `runs.branch`, both `TEXT` with no `NOT NULL`) and `RunSummary`'s own
   *  wire type — Task 9's dispatch route resolves both from the live
   *  registry (falling back to the run row on wave N>=2, the identical
   *  fallback `fingerprint.ts`'s `verifyDone` uses), which can genuinely come
   *  back empty for a registry row `readRegistry` otherwise accepted. */
  markDispatched(runId: number, sessionId: string, workspace: string | null, branch: string | null,
                 resumed: boolean, at: number = Date.now()): void {
    // The session goes through the funnel; the other four columns are this
    // method's own single UPDATE, exactly as before. Splitting the statement is
    // what makes `bindSession` the ONE writer of `sessionId` — a claim
    // `coord-store.test.ts` scans this file for rather than trusting.
    this.bindSession(runId, sessionId);
    this.db.prepare(
      'UPDATE runs SET workspace = ?, branch = ?, resumed = ?, dispatchedAt = ? WHERE id = ?',
    ).run(workspace, branch, resumed ? 1 : 0, at, runId);
  }

  /**
   * D-6096 (fleet-capacity W1-4b): the IN-PLACE bind. A coordinator whose wave the concurrency cap refused takes that wave as
   * the run's own worker, in a sibling worktree on `branch`: `planned` -> `dispatched` -> `working` in ONE transaction (the
   * machine has no `planned` -> `working` edge and is not widened), the run's session the claimant (through `bindSession`,
   * the one writer of that column), `branch` the sibling worktree's, `resumed` 0 and `inPlace` 1.
   *
   * `dispatchedAt` IS LEFT NULL, and that is the point: an in-place run starts no process, so `capsUsage().running` and
   * `capsCountedRuns` (both read `dispatchedAt IS NOT NULL`) charge it to neither cap. `workspace` is
   * left null too: the sibling worktree is not a registry workspace. Two `run_events` rows, one per hop, both detail
   * `in-place` (the plan's word); the admission stamp is cleared by the hops (`advanceInner`). `at` stamps the landing
   * intents it holds, since `dispatchedAt` is null here.
   *
   * The first hop is taken BEFORE any column is written, so a run not `planned` (or not a work run) refuses
   * `bad-transition` with nothing changed. The caller (`bindRunInPlace`, `dispatch.ts`) has already decided WHO may bind.
   */
  bindInPlace(runId: number, sessionId: string, branch: string, intents: readonly string[] = [], at: number = Date.now()): AdvanceResult {
    return tx(this.db, () => {
      const first = this.advanceInner(runId, 'dispatched', 'coordinator', IN_PLACE_EVENT);
      if (!first.ok) return first;
      this.bindSession(runId, sessionId);
      this.db.prepare('UPDATE runs SET branch = ?, resumed = 0, inPlace = 1 WHERE id = ?').run(branch, runId);
      // Landing intents (D-8086), as `dispatchRun` writes them, stamped `at`: `dispatchedAt` is null for an in-place run.
      for (const key of intents) this.holdLandingIntent(runId, key, at);
      return this.advanceInner(runId, 'working', 'coordinator', IN_PLACE_EVENT);
    });
  }

  /** `runs.prLineage`, written once at close from a `.prhistory` read
   *  (`coord/prhistory.ts`). Stored as JSON (spec:92-95's fold), never
   *  reconstructed lazily on read — the same "store the render, don't defer
   *  it" reasoning `mail_deliveries.envelope`'s own column comment states. */
  foldPrLineage(runId: number, lineage: readonly PrLineageEntry[]): void {
    this.db.prepare('UPDATE runs SET prLineage = ? WHERE id = ?').run(JSON.stringify(lineage), runId);
  }

  /**
   * `runs.handoffCommit`, written once at close (fix, found in a later Task 3
   * review — D-25): before this method the column had exactly one writer in
   * the whole tree, `reconstruct`'s disaster-recovery INSERT, so every run
   * this build actually closed could only ever read `handoffCommit: null` on
   * the wire — silently disagreeing with the fingerprint the close route
   * re-measures and rejects a claim over (`fingerprint.ts`'s `no-handoff-
   * commit`, D-2). Mirrors `foldPrLineage`'s shape on purpose: a single-
   * column UPDATE, called once, at close. `closeRun` above is the caller
   * (fix, review finding 28: this docstring called Task 9's close route
   * "not yet written in this tree" for two fix rounds after it was — the
   * same staleness D-51 was filed against a neighbouring comment for, not
   * caught here at the time).
   */
  setHandoffCommit(runId: number, handoffCommit: string): void {
    this.db.prepare('UPDATE runs SET handoffCommit = ? WHERE id = ?').run(handoffCommit, runId);
  }

  /** ONE run, or the two answers that are not one run (D-2545). `{ok:true,
   *  run:null}` is "no such row"; `{ok:false}` is "the row is there and this
   *  process cannot represent its integers". See `RunReadResult`. */
  run(id: number): RunReadResult {
    const row = this.db.prepare(
      `SELECT ${RUN_ROW_COLUMNS} FROM runs r JOIN programs p ON p.slug = r.program WHERE r.id = ?`,
    ).get(id) as RunRowDb | undefined;
    if (!row) return { ok: true, run: null };
    const m = measureRunNumbers(row);
    if (!m.ok) return { ok: false, kind: 'run-unreadable', detail: m.detail };
    const measured: MeasuredRunRow = { row, nums: m.nums };
    return { ok: true, run: this.hydrateRun(measured, this.healthFor([measured]).get(m.nums.id)!,
      this.reviewCapStates([m.nums.id])) };
  }

  /** The one read of a request's runs (Overlord W2, request ids A): every run of `program` that names `requestId`, in id
   *  order, through the row mapper `run()` uses; `[]` when none. Done tests B, the follow-up, the operator's request doors
   *  and forecasts read it through a `Pick` port. It does not catch: a throw (an unreadable run) reaches the caller. */
  runsForRequest(requestId: number, program: string): readonly RunRow[] {
    const rows = this.db.prepare(
      `SELECT ${RUN_ROW_COLUMNS} FROM runs r JOIN programs p ON p.slug = r.program WHERE r.requestId = ? AND r.program = ? ORDER BY r.id`,
    ).all(requestId, program) as unknown as RunRowDb[];
    const read = this.hydrateRuns(rows);
    if (!read.ok) throw new Error(`runsForRequest: ${read.detail}`);
    return read.runs;
  }

  /** Rows -> the whole answer, ALL-OR-FAILURE. The order is forced by the
   *  CAST: `healthFor` reads `id` and `claimedBy`, and the numeric ids do not
   *  exist until every row has been validated, so validation runs over the
   *  whole batch BEFORE the four health statements are spent on it. */
  private hydrateRuns(rows: readonly RunRowDb[]): RunsReadResult {
    const measured: MeasuredRunRow[] = [];
    for (const row of rows) {
      const m = measureRunNumbers(row);
      if (!m.ok) return { ok: false, kind: 'run-unreadable', detail: m.detail };
      measured.push({ row, nums: m.nums });
    }
    const health = this.healthFor(measured);
    const caps = this.reviewCapStates(measured.map((m) => m.nums.id));
    return { ok: true, runs: measured.map((m) => this.hydrateRun(m, health.get(m.nums.id)!, caps)) };
  }

  /**
   * `includeClosed` (fix, review finding 24): the archive half was the one
   * read on this whole branch with no clamp on either side — `?closed=1`
   * walked the entire `runs` table, forever, with no LIMIT and no
   * retention, unlike every sibling read this build added or touched
   * (`feedEvents` clamps into `FEED_RETENTION`; `mailForRecipient`/
   * `outstandingMailFor` clamp at `clampMailLimit`'s 500). After a year of
   * programs this was every run ever recorded, rendered into one unbounded
   * DOM list, plus a per-row `unreadMailCount` subquery apiece.
   *
   * The clamp is asymmetric ON PURPOSE: an ACTIVE run (`state NOT IN
   * TERMINAL_RUN_STATES_SQL`) is never dropped by it, however old — the live
   * board's whole job is showing every run still moving, and a program that
   * has been open for a year is exactly the one an operator most needs to
   * see, not the one to hide behind a LIMIT. Only the FINISHED half — which
   * grows without bound and is read-once-per-mount archive material, not a
   * live signal — is capped, to the newest `closedLimit` rows by id (a
   * closed run's id only ever moves forward). `runsFrameSeen`+the live
   * `{type:'runs'}` frame is what proves an active run "still there" isn't
   * silently truncated: this method's own `includeClosed:false` branch
   * (used by that frame) carries no LIMIT at all, clamped or otherwise.
   */
  runs(opts: { includeClosed?: boolean; closedLimit?: number } = {}): RunsReadResult {
    if (!opts.includeClosed) {
      return this.hydrateRuns(this.db.prepare(
        `SELECT ${RUN_ROW_COLUMNS} FROM runs r JOIN programs p ON p.slug = r.program ` +
        `WHERE r.state NOT IN ${TERMINAL_RUN_STATES_SQL} ORDER BY r.id`,
      ).all() as unknown as RunRowDb[]);
    }
    const n = clampMailLimit(opts.closedLimit ?? 500);
    return this.hydrateRuns(this.db.prepare(
      `SELECT ${RUN_ROW_COLUMNS} FROM runs r JOIN programs p ON p.slug = r.program ` +
      `WHERE r.state NOT IN ${TERMINAL_RUN_STATES_SQL} OR r.id IN ` +
      `(SELECT id FROM runs WHERE state IN ${TERMINAL_RUN_STATES_SQL} ORDER BY id DESC LIMIT ?) ` +
      'ORDER BY r.id',
    ).all(n) as unknown as RunRowDb[]);
  }

  /** Every work run of one programme, each with its ticket's key (`runs.ticketId` joined to `plan_tickets.key`, null for
   *  none), in id order, ALL-OR-FAILURE as `runs()`: the work map's one run read (programme work map WM2, D-8779; spec §5.1,
   *  "Bound": every work run, not the closed-runs read's clamp). A failed run keeps its `ticketId`, so it names its ticket. */
  programmeWorkRuns(program: string): { ok: true; runs: (RunRow & { ticketKey: string | null })[] } | Extract<RunsReadResult, { ok: false }> {
    const rows = this.db.prepare(
      `SELECT ${RUN_ROW_COLUMNS}, t.key AS ticketKey FROM runs r JOIN programs p ON p.slug = r.program ` +
      "LEFT JOIN plan_tickets t ON t.id = r.ticketId WHERE r.program = ? AND r.kind = 'work' ORDER BY r.id",
    ).all(program) as unknown as (RunRowDb & { ticketKey: string | null })[];
    const read = this.hydrateRuns(rows);
    if (!read.ok) return read;
    return { ok: true, runs: read.runs.map((run, i) => ({ ...run, ticketKey: rows[i]!.ticketKey ?? null })) };
  }

  /** `GET /api/runs/find` (D-8071, spec §11.4): the lookup and the close-order list, over stored columns. The query is
   *  `runFind.ts`'s; this delegate hands it the terminal-state list. */
  /** The runs that review run `id`, as hits (D-8071; spec §11.5 `reviewedBy`). */
  runsReviewing(id: number): RunHit[] {
    return runsReviewing(this.db, id);
  }

  findRuns(parsed: RunFindParsed): RunFindAnswer {
    return runFindQuery(this.db, parsed, { terminalStatesSql: TERMINAL_RUN_STATES_SQL });
  }

  /** `GET /api/programmes` (D-8075, spec §11.6): one row per programme from one aggregate statement. The query is
   *  `programmesRead.ts`'s; this delegate hands it the terminal-state list and the last-moves read. */
  readProgrammes(opts: { since: number; now: number }, verdicts: RunVerdicts): ProgrammesAnswer {
    return readProgrammesQuery(this.db, opts, {
      terminalStatesSql: TERMINAL_RUN_STATES_SQL, verdicts, runLastMoves: (ids) => this.runLastMoves(ids),
    });
  }

  setPortfolioRank(w: portfolio.RankWrite, actor: string, now: number): portfolio.RankWriteResult { return portfolio.setPortfolioRank(this.db, w, actor, now); }
  portfolioFacts(now: number, liveAsk: portfolio.LiveAskRead, usage: portfolio.SpendUsageRead): portfolio.PortfolioFacts { return portfolio.portfolioFacts(this.db, now, TERMINAL_RUN_STATES_SQL, liveAsk, usage); }
  recordAnswerMark(w: answerMarks.AnswerMarkWrite, actor: string, now: number): answerMarks.AnswerMarkWriteResult { return answerMarks.recordAnswerMark(this.db, w, actor, now); }
  // Flows (spec 2026-11-19 §7): one-line delegates; `flows/flowsStore.ts` is the tables' one writer.
  listFlows(): flows.FlowsRead<flows.FlowSummary[]> { return flows.listFlows(this.db); }
  readFlow(id: number): flows.FlowsRead<flows.FlowRecord | null> { return flows.readFlow(this.db, id); }
  readFlowVersion(id: number, v: number): ReturnType<typeof flows.readFlowVersion> { return flows.readFlowVersion(this.db, id, v); }
  createFlow(doc: FlowDoc, source: flows.FlowSource | null, now: number): number { return flows.createFlow(this.db, doc, source, now); }
  saveFlowDraft(id: number, doc: FlowDoc, now: number): { changed: boolean } { return flows.saveFlowDraft(this.db, id, doc, now); }
  publishFlow(id: number, doc: FlowDoc, now: number): ReturnType<typeof flows.publishFlow> { return flows.publishFlow(this.db, id, doc, now); }
  deleteFlow(id: number): ReturnType<typeof flows.deleteFlow> { return flows.deleteFlow(this.db, id); }
  readDefaultFlow(): number | null { return flows.readDefaultFlow(this.db); }
  setDefaultFlow(id: number | null): ReturnType<typeof flows.setDefaultFlow> { return flows.setDefaultFlow(this.db, id); }
  flowPinnedBy(id: number): number { return flows.flowPinnedBy(this.db, id); }
  readProgrammeFlowPin(slug: string): flows.FlowPin | null { return flows.readProgrammeFlowPin(this.db, slug); }
  recordFlowOutcome(r: Omit<flows.FlowOutcomeRow, 'id'>): number { return flows.recordFlowOutcome(this.db, r); }
  lastFlowOutcome(program: string, flowId: number): flows.FlowsRead<flows.FlowLastOutcome | null> { return flows.lastFlowOutcome(this.db, program, flowId); }
  flowProgrammes(flowId: number): flows.FlowsRead<flows.FlowProgrammeFacts[]> { return flows.flowProgrammes(this.db, flowId, TERMINAL_RUN_STATES_SQL); }
  // Kit wave 15 (plan `2026-12-03-kit-flows-engine-live.md` B2): the outcome and its entry in one transaction, the mail
  // through `insertSystemMailTx` with this store as its port (review 4868 N2); the one programme's run facts the entry reads;
  // the shadow sends the `flows-engine` row's floor counts.
  recordFlowEntry(row: flows.FlowEntryRow, entry: flows.FlowEntryWriteInput): flows.FlowEntryWrite { return flows.recordFlowEntry(this.db, this, row, entry); }
  flowEntryFacts(slug: string): flows.FlowsRead<flows.FlowEntryFacts | null> { return flows.flowEntryFacts(this.db, slug, TERMINAL_RUN_STATES_SQL); }
  flowShadowSends(): flows.FlowsRead<number> { return flows.countShadowSends(this.db); }
  answerMarksOf(kind: answerMarks.AnswerMarkKind, ids: readonly number[]): answerMarks.AnswerMarksRead { return answerMarks.answerMarksOf(this.db, kind, ids); }
  askMarkTargets(now: number, liveAsk: portfolio.LiveAskRead): answerMarks.AskMarkTargetsRead { return answerMarks.askMarkTargets(this.db, now, liveAsk); }
  askMarkRead(id: number, now: number, liveAsk: portfolio.LiveAskRead): answerMarks.AskMarkRead { return answerMarks.askMarkRead(this.db, id, now, liveAsk); }
  /** `runs({includeClosed:true})` as one page (console speed S2): the query is `runsPage.ts`'s. */
  runsPage(opts: { limit: number; before?: number; pinned: readonly number[] }): RunsPage {
    return runsPageQuery(this.db, opts, { columns: RUN_ROW_COLUMNS, terminalStatesSql: TERMINAL_RUN_STATES_SQL },
      (rows) => this.hydrateRuns(rows as RunRowDb[]));
  }

  /**
   * `runs({includeClosed:true})`'s narrow sibling, for `fleet.ts`'s
   * `readCoordPlacements` alone. `runs()` prices a full read at "~3,000 [SQL
   * statements] for one [on-demand] board load" (this docstring's own
   * estimate, `:2521-2524` below) — `itemTally` (two statements),
   * `unreadMailCount` (one), batch health and a `prLineage` JSON parse, PER
   * ROW, over every open run and up to 500 closed. That is an on-demand-load
   * price. `readCoordPlacements` runs on `FleetWatcher`'s 2s tick and every
   * `/ws/fleet` connect, so paying it there would be roughly 200-1,500
   * statements every couple of seconds to obtain three columns — `OpenSibling`
   * and `openCoordinatorIds` above make the identical trade for the identical
   * reason.
   *
   * `claimedBy` rides in the SAME row as `coordProject` (D-2921), never as a
   * second read: they are two facts about one coordinator, and the walk that
   * consumes them is a chain of "who coordinates THIS session" — whose answer
   * is a project (where the row renders) and a session id (the next question).
   * Splitting them would let a stamp and a claimant disagree about which
   * coordinator a run has. `runs.project` is deliberately NOT selected: it is
   * the WORKER's project — the column `POST /api/runs`' `project-mismatch`
   * rung compares `sessionProject(sessionId)` against — and keying a hop on it
   * is the defect D-2921 repairs.
   *
   * `WHERE coordProject IS NOT NULL` is pushed into SQL, not left to the
   * caller: an unstamped run can never change a placement (`boardPlacement`'s
   * own contract — a session whose lookup answers null degrades to
   * `ownProject`), so filtering it out here is strictly narrower than filtering
   * it out in `fleet.ts`, at no cost to correctness.
   *
   * Closed runs stay visible (same `includeClosed:true` shape as `runs()`,
   * same `closedLimit` clamp) — DELIBERATE, not a narrowing this method may
   * drop: a placement keyed on open runs alone would bounce a worker between
   * cards at the close-then-open wave boundary (Task 3's own brief).
   *
   * `id` rides CAST to TEXT and proven by `persistedInt`, D-2545's reason:
   * `foldCoordPlacements` (`coord/placement.ts`) uses it to pick the NEWEST
   * stamp per session regardless of which order these rows arrive in — this
   * method still orders by `id` for determinism, but that ordering is not a
   * contract the caller may rely on (that fold's own ruling). ALL-OR-FAILURE on an unrepresentable id, the
   * same rule `openRunsForSession` follows: a partial stamp set is how a
   * session's card could silently jump to the wrong coordinator.
   */
  coordPlacementStamps(closedLimit?: number): CoordPlacementStampsResult {
    const n = clampMailLimit(closedLimit ?? 500);
    const rows = this.db.prepare(
      'SELECT CAST(id AS TEXT) AS idText, sessionId, claimedBy, coordProject FROM runs ' +
      `WHERE coordProject IS NOT NULL AND (state NOT IN ${TERMINAL_RUN_STATES_SQL} OR id IN ` +
      `(SELECT id FROM runs WHERE state IN ${TERMINAL_RUN_STATES_SQL} ORDER BY id DESC LIMIT ?)) ` +
      'ORDER BY id',
    ).all(n) as unknown as { idText: string; sessionId: string | null; claimedBy: string | null; coordProject: string }[];
    const stamps: CoordPlacementStamp[] = [];
    for (const r of rows) {
      const id = persistedInt(r.idText, 'run id');
      if (!id.ok) return { ok: false, kind: 'run-unreadable', detail: id.detail };
      stamps.push({ id: id.value, sessionId: r.sessionId, claimedBy: r.claimedBy, coordProject: r.coordProject });
    }
    return { ok: true, stamps };
  }

  /**
   * Delegation broker wave 4 (PR1): the `delegation` frame's R9 read, `coordPlacementStamps`' narrow sibling and legitimately
   * different from it: R9 asks whose run was live at an instant, so it needs each run's interval (`openedAt`, `closedAt`) and every
   * claimed run, stamped or not. Five columns over the open runs and the newest `closedLimit` closed ones; never `runs()`' per-row
   * hydration (a periodic lane must not pay it). Same clamp, same `persistedInt` proof and the same ALL-OR-FAILURE rule.
   */
  delegationRunStamps(closedLimit?: number): DelegationRunStampsResult {
    const rows = this.db.prepare(
      'SELECT CAST(id AS TEXT) AS idText, sessionId, claimedBy, CAST(openedAt AS TEXT) AS openedText, CAST(closedAt AS TEXT) AS closedText ' +
      `FROM runs WHERE state NOT IN ${TERMINAL_RUN_STATES_SQL} OR id IN ` +
      `(SELECT id FROM runs WHERE state IN ${TERMINAL_RUN_STATES_SQL} ORDER BY id DESC LIMIT ?) ORDER BY id`,
    ).all(clampMailLimit(closedLimit ?? 500)) as unknown as { idText: string; sessionId: string | null; claimedBy: string | null; openedText: string; closedText: string | null }[];
    const runs: DelegationProjectionRun[] = [];
    for (const r of rows) {
      const id = persistedInt(r.idText, 'run id');
      const opened = persistedInt(r.openedText, 'openedAt');
      const closed = r.closedText === null ? null : persistedInt(r.closedText, 'closedAt');
      if (!id.ok || !opened.ok || (closed !== null && !closed.ok)) {
        return { ok: false, kind: 'run-unreadable', detail: [id, opened, closed].flatMap((x) => (x !== null && !x.ok ? [x.detail] : [])).join('; ') };
      }
      runs.push({ id: id.value, sessionId: r.sessionId, claimedBy: r.claimedBy, openedAt: opened.value, closedAt: closed === null ? null : closed.value });
    }
    return { ok: true, runs };
  }

  /**
   * "Which OPEN runs name this session?" — the question the hold file
   * structurally cannot answer, asked at three destructive decision points.
   *
   * SYNCHRONOUS, like the rest of `CoordStore`. DO NOT WRAP IT ASYNC: the
   * store's synchrony is a stated concurrency invariant, and this read sits
   * OUTSIDE any transaction, so it neither lengthens one nor introduces an
   * `await` inside one — wrapping it is the only move that would threaten
   * the invariant.
   *
   * NO `AND dispatchedAt IS NOT NULL`. It looks like D-13's predicate on
   * `capsUsage`, but D-13 guards a GLOBAL, SESSION-LESS count whose problem
   * class is `planned` rows with no session — already excluded here by
   * `WHERE sessionId = ?`. Importing it would REINTRODUCE F9, because
   * `POST /api/runs` places the wave-N+1 hold at OPEN time, before any
   * dispatch, so a live claim legitimately belongs to a run with
   * `dispatchedAt IS NULL`. This sentence exists so a later reviewer does
   * not "fix" it.
   *
   * Nothing at this layer prevents two open runs naming one session
   * (`bindSession`/`markDispatched` are bare UPDATEs with no uniqueness
   * constraint) and that is CORRECT — the coordinator protocol deliberately
   * creates that state by opening wave N+1 before closing wave N.
   *
   * `excludeRunId` defaults to `-1`, an id AUTOINCREMENT never mints, so the
   * "no exclusion" call and the excluding call are ONE query, not two.
   *
   * ARCH-62 (#797): the ONE open-only reader. `role: 'claimant'` asks the question of the OTHER column (workspace
   * lifecycle spec §5.2): every non-terminal run whose `claimedBy` is `sessionId`, session-less planned runs included,
   * in id order, for the archive door's `coordinator-has-open-runs` refusal, its `{programme:'end'}` act and the
   * sweeps that ask whether a session coordinates anything. It takes no incarnation (a claimant is not a birth). Its
   * predicate and its row are the worker's: `state NOT IN` the terminal set, a state this build cannot name counting as
   * open, and `OpenSibling`'s four integers CAST and proven, ALL-OR-FAILURE (D-2545).
   */
  openRunsForSession(
    sessionId: string, excludeRunId?: number, incarnation?: Incarnation, role: 'worker' | 'claimant' = 'worker',
  ): OpenSiblingsResult {
    // The rows this returns are proven (D-2545), `RUN_ROW_COLUMNS`'s reason: its consumers are DESTRUCTIVE decision
    // points, so an unrepresentable row refuses in words rather than throwing out of a sweep or a fleet act.
    const siblings: OpenSibling[] = [];
    const series = this.seriesRows(role === 'claimant' ? 'claimedBy' : 'sessionId', sessionId);
    for (const r of role === 'claimant' ? openRows(series) : boundRows(series, sessionId, 'open', incarnation)) {
      if (r.idText === String(excludeRunId ?? -1)) continue;
      const m = measureRunNumbers(r);
      // ALL-OR-FAILURE (`RunReadResult`'s own docstring): a partial sibling list is how "nothing else claims this
      // workspace" gets asserted about a workspace something else claims.
      if (!m.ok) return { ok: false, kind: 'run-unreadable', detail: m.detail };
      siblings.push({ id: m.nums.id, program: r.program, wave: m.nums.wave, waveOf: m.nums.waveOf });
    }
    return { ok: true, siblings };
  }

  /** D-6639: the newest activity the SERVER holds of a child, for the stale arm's idle test. `runAt` is the newest
   *  `run_events.at` of the minting run or of any run naming the session; `mailAt` the newest mail to or from the
   *  session and the newest delivery or ack to it. `null`: that kind never happened. Any read that fails answers
   *  `ok: false`, never a `null` (an unread table is not an idle one). */
  childStaleActivity(sessionId: string, mintingRunId: number):
    { readonly ok: true; readonly runAt: number | null; readonly mailAt: number | null }
    | { readonly ok: false; readonly detail: string } {
    try {
      const t = (sql: string, ...args: (string | number)[]): number | null => {
        const row = this.db.prepare(sql).get(...args) as Record<string, unknown> | undefined;
        const v = Object.values(row ?? {}).filter((x): x is number => typeof x === 'number' && Number.isFinite(x));
        return v.length === 0 ? null : Math.max(...v);
      };
      const runAt = t('SELECT MAX(at) AS t FROM run_events WHERE runId = ? OR runId IN (SELECT id FROM runs WHERE sessionId = ?)',
        mintingRunId, sessionId);
      // One MAX per column, each with its `> 0`: that term is what lets the read use migration 164's partial indexes, which
      // no other statement can (`child-reclaim-stale.test.ts` pins the plans). A time at or below zero is no real time.
      const mails = [
        t('SELECT MAX(at) AS t FROM mail WHERE fromId = ? AND at > 0', sessionId),
        t('SELECT MAX(at) AS t FROM mail WHERE toId = ? AND at > 0', sessionId),
        t('SELECT MAX(deliveredAt) AS t FROM mail_deliveries WHERE toId = ? AND deliveredAt > 0', sessionId),
        t('SELECT MAX(ackedAt) AS t FROM mail_deliveries WHERE toId = ? AND ackedAt > 0', sessionId),
      ].filter((x): x is number => x !== null);
      return { ok: true, runAt, mailAt: mails.length === 0 ? null : Math.max(...mails) };
    } catch (err) {
      return { ok: false, detail: err instanceof Error ? err.message : String(err) };
    }
  }

  /** `openRunsForSession`'s shape, with its `state NOT IN …` filter REMOVED
   *  (child-reclamation wave 4, spec §5.7's "no hold" conjunct): every run
   *  naming `sessionId`, in ANY state, TERMINAL included. `openRunsForSession`
   *  answers "is this workspace still claimed?" and deliberately excludes a
   *  terminal run; the hold read needs the OPPOSITE population — a run that
   *  has FINISHED, because only a terminal run's own claim can be what a held
   *  child's text renders. `state` rides on every row (`openRunsForSession`'s
   *  narrower row omits it — every row it returns is non-terminal by
   *  construction, so its caller never needs to ask): the hold read compares
   *  each candidate's `state` itself. ALL-OR-FAILURE, `openRunsForSession`'s
   *  own rule: a partial candidate list is how a hold this build did write can
   *  read as one it never wrote. */
  runsNamingSession(sessionId: string, incarnation?: Incarnation): RunsNamingSessionResult {
    const runs: ChildReclaimNamingRow[] = [];
    for (const r of boundRows(this.seriesRows('sessionId', sessionId), sessionId, 'any', incarnation)) {
      const m = measureRunNumbers(r);
      if (!m.ok) return { ok: false, kind: 'run-unreadable', detail: m.detail };
      runs.push({ id: m.nums.id, sessionId, program: r.program, wave: m.nums.wave, waveOf: m.nums.waveOf,
        state: isRunState(r.state) ? r.state : 'unknown' });
    }
    return { ok: true, runs };
  }

  /**
   * The stall watch's candidates (spec 2026-09-29 §4.2 "Candidates"): every run
   * in an ACTIVE state that names a worker, of both kinds, with the columns the
   * lane's verdict and its notices read. `state NOT IN ${INACTIVE_RUN_STATES_SQL}`
   * is the dispatch cap's own predicate, reused and never respelled, so a run in
   * `unknown`, or in a state this build cannot name, IS a candidate, and the
   * verdict holds it rather than this read hiding it. `openRunsForSession` is not
   * reused: its predicate also returns `planned` and idle runs, and it carries no
   * `state`, `kind` or `dispatchedAt`.
   *
   * CAST AND PROVEN (D-2545's idiom, `openRunsForSession`'s shape): `id`, `wave`,
   * `waveOf` and `reviews` through `measureRunNumbers`, so the two reads cannot
   * disagree about the domain, and `dispatchedAt` through `persistedInt`.
   * ALL-OR-FAILURE: one unrepresentable row refuses the whole read, and the lane
   * holds every worker that tick. A partial list is how a silent worker would go
   * unwatched with nothing said. The row shape is `StallRunRow`, declared by its
   * consumer (`stall.ts`).
   */
  stallCandidates(): { ok: true; runs: StallRunRow[] } | { ok: false; kind: Extract<StallReadFailure, 'run-unreadable'>; detail: string } {
    const rows = this.db.prepare(
      'SELECT CAST(id AS TEXT) AS idText, kind, state, sessionId, claimedBy, ' +
      'CAST(dispatchedAt AS TEXT) AS dispatchedAtText, program, CAST(wave AS TEXT) AS waveText, ' +
      'CAST(waveOf AS TEXT) AS waveOfText, CAST(reviews AS TEXT) AS reviewsText, project, workspace, inPlace FROM runs ' +
      `WHERE state NOT IN ${INACTIVE_RUN_STATES_SQL} AND sessionId IS NOT NULL ORDER BY id`,
    ).all() as unknown as
      { idText: string; kind: string; state: string; sessionId: string; claimedBy: string | null;
        dispatchedAtText: string | null; program: string; waveText: string; waveOfText: string | null;
        reviewsText: string | null; project: string; workspace: string | null; inPlace: number | null }[];
    const runs: StallRunRow[] = [];
    for (const r of rows) {
      const nums = measureRunNumbers(r);
      if (!nums.ok) return { ok: false, kind: 'run-unreadable', detail: nums.detail };
      let dispatchedAt: number | null = null;
      if (r.dispatchedAtText !== null) {
        const at = persistedInt(r.dispatchedAtText, 'run dispatchedAt');
        if (!at.ok) return { ok: false, kind: 'run-unreadable', detail: at.detail };
        dispatchedAt = at.value;
      }
      runs.push({ id: nums.nums.id, kind: r.kind, state: r.state, sessionId: r.sessionId, claimedBy: r.claimedBy,
        dispatchedAt, program: r.program, wave: nums.nums.wave, waveOf: nums.nums.waveOf,
        project: r.project, workspace: r.workspace, ...(r.inPlace === 1 ? { inPlace: true as const } : {}) });
    }
    return { ok: true, runs };
  }

  /** The sessions COORDINATING something live: every distinct `claimedBy` of a
   *  run this build calls non-terminal. NOT `openRunsForSession`'s question one
   *  method up — that one keys on `sessionId`, the WORKER column, which is the
   *  opposite fact about the same row (D-1241).
   *
   *  Two columns, no JOIN and no `hydrateRun`, for `OpenSibling`'s own stated
   *  reason (`:53-57`): dragging `prLineage` JSON and a `programs` join through
   *  a question that turns on one column is a cost this file does not pay.
   *  `runs({includeClosed:false})` would answer and would pay it, per row, on
   *  the box's busiest loop.
   *
   *  The predicate is `programOpenRunCount`'s (`:1284`), COPIED rather than
   *  re-derived. `RUN_TRANSITIONS` would answer differently — it gives
   *  `'unknown'` an empty target list, so a table-derived predicate would call
   *  an `'unknown'` row terminal while every shipped query here counts it open.
   *  That divergence is latent (this build never writes `'unknown'`; it is what
   *  a newer build's row degrades to on read), and it stays latent only while
   *  new predicates copy the SQL spelling instead of re-deriving one.
   *
   *  A row whose `claimedBy` was rewritten onto a TERMINAL run by
   *  `reclaimProgram` (`:620-660`) does not appear here, and must not: that
   *  rewrite deliberately covers every run of a programme, so appearing in some
   *  `claimedBy` is not evidence of coordinating anything live.
   *
   *  Synchronous, like every other read on this store — its synchrony is a
   *  stated concurrency invariant, not an oversight to be wrapped. */
  openCoordinatorIds(): string[] {
    return (this.db.prepare(
      'SELECT DISTINCT claimedBy FROM runs ' +
      `WHERE claimedBy IS NOT NULL AND state NOT IN ${TERMINAL_RUN_STATES_SQL}`,
    ).all() as { claimedBy: string }[]).map((r) => r.claimedBy);
  }

  /** The dead-coordinator lane's durable anchors (`dead_claimants`, migration 18; workspace lifecycle spec §5.4) —
   *  EVERY row, one statement. Both integers ride CAST to TEXT and are proven, ALL-OR-FAILURE (D-2545's rule): an
   *  anchor misread is how an hour gets counted that nobody measured, so one bad row fails the read and the lane acts
   *  on nothing that pass. */
  deadAnchors(): { ok: true; anchors: Map<string, DeadAnchor> } | { ok: false; detail: string } {
    const rows = this.db.prepare(
      'SELECT claimantId, CAST(firstDeadAt AS TEXT) AS firstText, CAST(lastDeadAt AS TEXT) AS lastText FROM dead_claimants',
    ).all() as unknown as { claimantId: string; firstText: string; lastText: string }[];
    const anchors = new Map<string, DeadAnchor>();
    for (const r of rows) {
      const first = persistedInt(r.firstText, 'firstDeadAt');
      if (!first.ok) return { ok: false, detail: first.detail };
      const last = persistedInt(r.lastText, 'lastDeadAt');
      if (!last.ok) return { ok: false, detail: last.detail };
      anchors.set(r.claimantId, { firstDeadAt: first.value, lastDeadAt: last.value });
    }
    return { ok: true, anchors };
  }

  /** Write one claimant's anchor — the lane's crashed pass. One statement, an upsert keyed by the claimant, and NO
   *  transaction of its own: the lane writes anchors only inside `commitDeadCoordinatorBreakerState`, with the breaker's
   *  exact snapshot and its state turning clean (D-4857). */
  setDeadAnchor(claimantId: string, a: DeadAnchor): void {
    this.db.prepare(
      'INSERT INTO dead_claimants (claimantId, firstDeadAt, lastDeadAt) VALUES (?, ?, ?) ' +
      'ON CONFLICT(claimantId) DO UPDATE SET firstDeadAt = excluded.firstDeadAt, lastDeadAt = excluded.lastDeadAt',
    ).run(claimantId, a.firstDeadAt, a.lastDeadAt);
  }

  /** Delete one claimant's anchor — an alive, unmeasurable or non-crash answer, or a claimant that left the
   *  population. Deleting a row that is not there is a no-op. Like `setDeadAnchor`, the lane calls it only inside
   *  `commitDeadCoordinatorBreakerState` (D-4857): a delete never lands without the snapshot that still holds it. */
  deleteDeadAnchor(claimantId: string): void {
    this.db.prepare('DELETE FROM dead_claimants WHERE claimantId = ?').run(claimantId);
  }

  /** The stuck verdict's own anchors (`gone_since`, migration 45; D-8071, spec 2026-11-04 §7, A63) — EVERY row, one
   *  statement, ALL-OR-FAILURE like `deadAnchors`: an integer it cannot prove throws, and the verdict's pass gives no
   *  verdict that pass rather than count an hour nobody measured. */
  goneSince(): ReadonlyMap<string, GoneAnchor> {
    const rows = this.db.prepare(
      'SELECT personId, CAST(firstGoneAt AS TEXT) AS firstText, CAST(lastGoneAt AS TEXT) AS lastText FROM gone_since',
    ).all() as unknown as { personId: string; firstText: string; lastText: string }[];
    const out = new Map<string, GoneAnchor>();
    for (const r of rows) {
      const first = persistedInt(r.firstText, 'firstGoneAt');
      if (!first.ok) throw new Error(first.detail);
      const last = persistedInt(r.lastText, 'lastGoneAt');
      if (!last.ok) throw new Error(last.detail);
      out.set(r.personId, { firstGoneAt: first.value, lastGoneAt: last.value });
    }
    return out;
  }

  /** Write one person's `gone_since` row — an upsert keyed by the person. The verdict's pass is the pair's one caller. */
  setGoneSince(personId: string, a: GoneAnchor): void {
    this.db.prepare(
      'INSERT INTO gone_since (personId, firstGoneAt, lastGoneAt) VALUES (?, ?, ?) ' +
      'ON CONFLICT(personId) DO UPDATE SET firstGoneAt = excluded.firstGoneAt, lastGoneAt = excluded.lastGoneAt',
    ).run(personId, a.firstGoneAt, a.lastGoneAt);
  }

  /** Delete one person's `gone_since` row: alive or asleep now, or holding no open run. A no-op when absent. */
  deleteGoneSince(personId: string): void {
    this.db.prepare('DELETE FROM gone_since WHERE personId = ?').run(personId);
  }

  /** Per programme with NO open run and a close at or after `sinceMs`: the claimant of its newest run (D-8071, spec §7,
   *  A55). The verdict's pass reads each claimant's `coordinatorGone` for a closed run's header. A programme whose newest
   *  run names no claimant is left out. */
  closedProgrammeClaimants(sinceMs: number): { program: string; claimedBy: string }[] {
    const programmes = this.db.prepare(
      'SELECT program FROM runs GROUP BY program ' +
      `HAVING SUM(CASE WHEN state NOT IN ${TERMINAL_RUN_STATES_SQL} THEN 1 ELSE 0 END) = 0 AND MAX(COALESCE(closedAt, 0)) >= ?`,
    ).all(sinceMs) as unknown as { program: string }[];
    const newest = this.db.prepare('SELECT claimedBy FROM runs WHERE program = ? ORDER BY id DESC LIMIT 1');
    const out: { program: string; claimedBy: string }[] = [];
    for (const { program } of programmes) {
      const row = newest.get(program) as { claimedBy: string | null } | undefined;
      if (row !== undefined && row.claimedBy !== null) out.push({ program, claimedBy: row.claimedBy });
    }
    return out;
  }

  /** The first moment any LATER wave of `program` (wave above `afterWave`, work runs) left `planned`, from `run_events`, or
   *  null when none has (D-8071, spec §7 row 4: what `overtaken` and its `since` read). */
  programmeLeftPlannedAt(program: string, afterWave: number): number | null {
    const row = this.db.prepare(
      'SELECT MIN(e.at) AS at FROM run_events e JOIN runs r ON r.id = e.runId ' +
      "WHERE r.program = ? AND r.wave > ? AND r.kind = 'work' AND e.fromState = 'planned' AND e.toState <> 'planned'",
    ).get(program, afterWave) as { at: number | bigint | null } | undefined;
    return row === undefined || row.at === null ? null : Number(row.at);
  }

  // ── the run-close lane's reads and writes (D-8077; spec 2026-11-04 §7, §12; the ruled plan's W1, R4 and R5) ──────────────
  // They read what R4 and R5 name and write the lane's two tables. They decide nothing (`runClose.ts` does) and close nothing
  // (`closeRun` does). A statement that throws is the caller's failure arm: the lane answers "not this pass" (R2).

  /** Every open run, as the lane reads it, in id order. */
  runCloseRuns(): LaneRun[] {
    const rows = this.db.prepare(
      'SELECT id, program, wave, kind, state, reviews, claimedBy, sessionId, openedAt, dispatchStartedAt, lastDispatchAttemptAt, project, branch ' +
      `FROM runs WHERE state NOT IN ${TERMINAL_RUN_STATES_SQL} ORDER BY id`,
    ).all() as Record<string, unknown>[];
    return rows.map((r) => ({
      id: driftInt(r.id, 'runs id'), program: String(r.program), wave: driftInt(r.wave, 'runs wave'),
      kind: r.kind === 'review' ? 'review' as const : 'work' as const, state: String(r.state),
      reviews: driftIntOrNull(r.reviews ?? null, 'runs reviews'), claimedBy: (r.claimedBy as string | null) ?? null,
      sessionId: (r.sessionId as string | null) ?? null, openedAt: driftInt(r.openedAt, 'runs openedAt'),
      dispatchStartedAt: driftIntOrNull(r.dispatchStartedAt ?? null, 'runs dispatchStartedAt'),
      lastDispatchAttemptAt: driftIntOrNull(r.lastDispatchAttemptAt ?? null, 'runs lastDispatchAttemptAt'),
      project: String(r.project), branch: (r.branch as string | null) ?? null,
    }));
  }

  /** R4's store half for ONE programme: the newest act row on its runs (drift's definition, which leaves out the lanes' own
   *  `operator` rows and stall observations, MINUS `causedBy 'sweep'` rows, so the lane's own closes never reset its clock),
   *  the newest `openedAt`, the newest dispatch attempt and the newest mail from each run's claimant naming one of its runs.
   *  The claimant's busy turn and the warning's delivery are the lane's, not the store's. */
  programmeActivity(program: string): {
    lastActAt: number | null; lastOpenedAt: number | null; lastDispatchAttemptAt: number | null; lastClaimantMailAt: number | null;
  } {
    const sums = this.db.prepare('SELECT MAX(openedAt) AS opened, MAX(lastDispatchAttemptAt) AS attempt FROM runs WHERE program = ?')
      .get(program) as { opened: unknown; attempt: unknown };
    const mail = this.db.prepare(
      'SELECT MAX(m.at) AS at FROM mail m JOIN runs r ON r.id = m.runId WHERE r.program = ? AND m.fromId = r.claimedBy',
    ).get(program) as { at: unknown };
    let lastActAt: number | null = null;
    const events = this.db.prepare(
      'SELECT e.at AS at, CAST(e.detail AS TEXT) AS detail FROM run_events e JOIN runs r ON r.id = e.runId ' +
      "WHERE r.program = ? AND e.causedBy <> 'operator' AND e.causedBy <> 'sweep' ORDER BY e.at DESC, e.id DESC",
    );
    for (const e of events.iterate(program) as Iterable<{ at: unknown; detail: string | null }>) {
      if (parseStallDetail(e.detail) !== null) continue;
      lastActAt = driftInt(e.at, 'run_events at');
      break;
    }
    return {
      lastActAt, lastOpenedAt: driftIntOrNull(sums.opened ?? null, 'runs openedAt'),
      lastDispatchAttemptAt: driftIntOrNull(sums.attempt ?? null, 'runs lastDispatchAttemptAt'),
      lastClaimantMailAt: driftIntOrNull(mail.at ?? null, 'mail at'),
    };
  }

  /** The first moment a later review of `reviewed` (a work run), opened after run `afterRunId`, reached `working` or `done`
   *  (E1r's `later-review` arm and its `since`), or null. */
  laterReviewMovedAt(reviewed: number, afterRunId: number): number | null {
    const row = this.db.prepare(
      'SELECT MIN(e.at) AS at FROM run_events e JOIN runs r ON r.id = e.runId ' +
      "WHERE r.kind = 'review' AND r.reviews = ? AND r.id > ? AND e.toState IN ('working', 'done')",
    ).get(reviewed, afterRunId) as { at: unknown } | undefined;
    return row === undefined ? null : driftIntOrNull(row.at ?? null, 'run_events at');
  }

  /** The runs the sweep closed in `[fromMs, toMs)`, grouped by the close's detail (D-8077; the daily digest's line). The
   *  detail's first word names the lane row (`expired:never-started`); a sweep close with no detail is the crash row's or the
   *  dead-dispatch lane's. */
  sweepClosesBetween(fromMs: number, toMs: number): { detail: string | null; n: number }[] {
    const rows = this.db.prepare(
      "SELECT closeDetail AS detail, COUNT(*) AS n FROM runs WHERE closedBy = 'sweep' AND closedAt >= ? AND closedAt < ? GROUP BY closeDetail",
    ).all(fromMs, toMs) as { detail: string | null; n: unknown }[];
    return rows.map((r) => ({ detail: r.detail, n: driftInt(r.n, 'closes n') }));
  }

  // ── the run-close lanes' arming (D-8077; spec 2026-11-04 §12.3; Task 26) ────────────────────────────────────
  /** `run_close_settings` (migration 49), read: both groups' choices (a lost row, or a token this build does not know, reads
   *  shadow, which arms nothing) and the write time; `unreadable` with the driver's detail when the read failed. Never throws. */
  runCloseSetting(): { kind: 'row'; neverStarted: RunCloseChoice; claimantCrashed: RunCloseChoice; claimantGone: RunCloseChoice; updatedAt: number | null }
    | { kind: 'unreadable'; detail: string } {
    try {
      const r = this.db.prepare('SELECT neverStarted, claimantCrashed, claimantGone, CAST(updatedAt AS TEXT) AS updatedText FROM run_close_settings WHERE id = 1')
        .get() as { neverStarted: unknown; claimantCrashed: unknown; claimantGone: unknown; updatedText: unknown } | undefined;
      const at = r !== undefined && typeof r.updatedText === 'string' ? Number(r.updatedText) : NaN;
      return { kind: 'row', neverStarted: runCloseChoiceOf(r?.neverStarted), claimantCrashed: runCloseChoiceOf(r?.claimantCrashed),
        claimantGone: runCloseChoiceOf(r?.claimantGone), updatedAt: Number.isSafeInteger(at) ? at : null };
    } catch (err) {
      return { kind: 'unreadable', detail: err instanceof Error ? err.message : String(err) };
    }
  }

  /** One group's choice. An unreadable row reads shadow: a doubt arms nothing (the lane's callers also keep their markers). */
  runCloseChoice(group: RunCloseGroup): RunCloseChoice {
    const s = this.runCloseSetting();
    return s.kind === 'row' ? s[RUN_CLOSE_GROUP_FIELD[group]] : runCloseChoiceOf(null);
  }

  /** The switch's one writer, called only by `POST /api/coord/run-close`: an upsert of the one row's group column. */
  setRunCloseChoice(group: RunCloseGroup, choice: RunCloseChoice, at: number): void {
    const col = RUN_CLOSE_GROUP_FIELD[group];
    this.db.prepare(
      `INSERT INTO run_close_settings (id, neverStarted, claimantCrashed, claimantGone, updatedAt) VALUES (1, 'shadow', 'shadow', 'shadow', ?) ` +
      `ON CONFLICT(id) DO UPDATE SET ${col} = ?, updatedAt = ?`,
    ).run(at, choice, at);
  }

  /** A close a group's arm refused: one row per (group, run, reason), its time moved to the latest. A failed write is dropped. */
  recordRunCloseRefusal(group: RunCloseGroup, runId: number, why: string, at: number): void {
    try {
      this.db.prepare(
        'INSERT INTO run_close_refusals (groupName, runId, why, at) VALUES (?, ?, ?, ?) ' +
        'ON CONFLICT(groupName, runId, why) DO UPDATE SET at = excluded.at',
      ).run(group, runId, why, at);
    } catch { /* a refusal that cannot be recorded is not worth stopping the pass for */ }
  }

  /** How many (run, reason) refusals each group met at or after `sinceMs`. */
  runCloseRefusalCounts(sinceMs: number): Record<RunCloseGroup, number> {
    const out: Record<RunCloseGroup, number> = { 'never-started': 0, 'claimant-crashed': 0, 'claimant-gone': 0 };
    try {
      const rows = this.db.prepare('SELECT groupName, COUNT(*) AS n FROM run_close_refusals WHERE at >= ? GROUP BY groupName')
        .all(sinceMs) as { groupName: string; n: unknown }[];
      for (const r of rows) if (isRunCloseGroup(r.groupName)) out[r.groupName] = driftInt(r.n, 'refusals n');
    } catch { /* an unreadable tally reads zero */ }
    return out;
  }

  /** R5's anchors of one lane row, by key (a programme slug or a run id). */
  runCloseAnchors(laneRow: string): Map<string, GraceAnchor> {
    const rows = this.db.prepare('SELECT key, firstAt, lastAt FROM run_close_anchors WHERE laneRow = ?').all(laneRow) as Record<string, unknown>[];
    return new Map(rows.map((r) => [String(r.key), { firstAt: driftInt(r.firstAt, 'anchor firstAt'), lastAt: driftInt(r.lastAt, 'anchor lastAt') }]));
  }

  setRunCloseAnchor(laneRow: string, key: string, a: GraceAnchor): void {
    this.db.prepare(
      'INSERT INTO run_close_anchors (laneRow, key, firstAt, lastAt) VALUES (?, ?, ?, ?) ' +
      'ON CONFLICT(laneRow, key) DO UPDATE SET firstAt = excluded.firstAt, lastAt = excluded.lastAt',
    ).run(laneRow, key, a.firstAt, a.lastAt);
  }

  deleteRunCloseAnchor(laneRow: string, key: string): void {
    this.db.prepare('DELETE FROM run_close_anchors WHERE laneRow = ? AND key = ?').run(laneRow, key);
  }

  /** A programme's E1 warning with its delivery's own stamp (`deliveredAt` only for a `delivered` or `acked` delivery). */
  runCloseWarning(programme: string): WarningRow | null {
    const r = this.db.prepare(
      'SELECT w.programme AS programme, w.claimant AS claimant, w.warnedAt AS warnedAt, w.deliveryId AS deliveryId, ' +
      "CASE WHEN d.state IN ('delivered', 'acked') THEN d.deliveredAt END AS deliveredAt " +
      'FROM run_close_warnings w LEFT JOIN mail_deliveries d ON d.id = w.deliveryId WHERE w.programme = ?',
    ).get(programme) as Record<string, unknown> | undefined;
    if (r === undefined) return null;
    return {
      programme: String(r.programme), claimant: String(r.claimant), warnedAt: driftInt(r.warnedAt, 'warning warnedAt'),
      deliveryId: driftInt(r.deliveryId, 'warning deliveryId'), deliveredAt: driftIntOrNull(r.deliveredAt ?? null, 'delivery deliveredAt'),
    };
  }

  /** Queue the warning and record it in ONE transaction: `send` queues the mail and answers its delivery id (the
   *  `drainUntold` pattern), and the row follows it, so a crash between the two leaves neither. */
  queueRunCloseWarning(programme: string, claimant: string, at: number, send: () => number): number {
    return tx(this.db, () => {
      const deliveryId = send();
      this.db.prepare(
        'INSERT INTO run_close_warnings (programme, claimant, warnedAt, deliveryId) VALUES (?, ?, ?, ?) ' +
        'ON CONFLICT(programme) DO UPDATE SET claimant = excluded.claimant, warnedAt = excluded.warnedAt, deliveryId = excluded.deliveryId',
      ).run(programme, claimant, at, deliveryId);
      return deliveryId;
    });
  }

  /** Delete a programme's warning: any activity after `warnedAt` invalidates it (the next close needs a fresh one). */
  deleteRunCloseWarning(programme: string): void {
    this.db.prepare('DELETE FROM run_close_warnings WHERE programme = ?').run(programme);
  }

  /** The programmes that hold a warning row, so one that left the candidates loses its row. */
  runCloseWarningProgrammes(): string[] {
    return (this.db.prepare('SELECT programme FROM run_close_warnings').all() as { programme: string }[]).map((r) => r.programme);
  }

  /** The RECORD of the dead-coordinator breaker's held set (review 381, F1; since D-4857 the typed state,
   *  `deadCoordinatorBreakerState`, is the authority and this row records each change of it) — the stall watch's
   *  "Durable dedupe" shape: ONE `run_events` observation row, `fromState = toState` = the carrier run's current state (so
   *  `pushNewRuns` skips it), `causedBy` `operator`, `detail` `deadCoordinatorBreakerHeldDetail`'s encoding. NO dedupe
   *  on `(runId, detail)`: a held set can recur after a clear, and the LATEST row is the truth
   *  (`deadCoordinatorBreakerHeldLatest`). The carrier is ANY existing run, whatever its state — the detail carries the
   *  whole set. Ids are percent-escaped and the encoding is total (a lone surrogate included, D-4857), so every claimant
   *  id is carried. `run-gone` is an absent run; `invalid` is a set no pass builds (an instant that is not a positive safe
   *  integer, or two members with one id): nothing is written then. NO transaction of its own: the lane writes this row
   *  only inside `commitDeadCoordinatorBreakerState`, so it is a RECORD of the typed state's snapshot, never the truth
   *  itself. Synchronous, like every write on this store. */
  recordDeadCoordinatorBreakerHeld(
    runId: number, held: readonly DeadCoordinatorBreakerMember[], at: number,
  ): { recorded: true; eventId: number } | { recorded: false; why: 'run-gone' | 'invalid' } {
    const detail = deadCoordinatorBreakerHeldDetail(held);
    if (detail === null) return { recorded: false, why: 'invalid' };
    const run = this.db.prepare('SELECT state FROM runs WHERE id = ?').get(runId) as { state: string } | undefined;
    if (run === undefined) return { recorded: false, why: 'run-gone' };
    const res = this.db.prepare(
      'INSERT INTO run_events (runId, at, fromState, toState, causedBy, detail) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(runId, at, run.state, run.state, 'operator', detail);
    return { recorded: true, eventId: Number(res.lastInsertRowid) };
  }

  /** The LATEST held-set row (`ORDER BY id DESC LIMIT 1` over the head): the members and the run that carries it. No row
   *  at all is `{ ok: true, held: [], runId: null }`; a row this build cannot parse, or whose integers it cannot prove
   *  (`persistedInt`, D-2545's rule), is `{ ok: false }` — ALL-OR-FAILURE like `deadAnchors`, never an empty set and
   *  never an older row's. Since D-4857 the lane reads it only beside the typed state: for the run an empty set is written
   *  on (its `runId`, readable or not), and, under a state that is not clean, for the members, instants and flags it still
   *  carries, which the conservative seed keeps. The unreadable answer carries the row it could not read, `eventId`
   *  (`null` for a read that threw before any row was found) and the `runId` it sits on (`null` when none, or when the run
   *  id itself cannot be proved). A member the fallback held carries a
   *  `*` after its complete `+` list of instants and reads back `fallback: true`. NO RELEASED BUILD READS THIS RECORD AT ALL (the build that
   *  first had a reader, before the flag, never shipped), so a rollback to a released build starts with no hold: the
   *  restart hole, failing OPEN — the spec's §12 says to disarm the lane before rolling back. A thrown statement is
   *  `{ ok: false }` too. */
  deadCoordinatorBreakerHeldLatest():
    { ok: true; held: DeadCoordinatorBreakerMember[]; runId: number | null }
    | { ok: false; detail: string; eventId: number | null; runId: number | null } {
    let eventId: number | null = null;
    let runId: number | null = null;
    try {
      const row = this.db.prepare(
        'SELECT CAST(id AS TEXT) AS idText, CAST(runId AS TEXT) AS runText, CAST(detail AS TEXT) AS detail FROM run_events ' +
        "WHERE causedBy = 'operator' AND substr(detail, 1, ?) = ? ORDER BY id DESC LIMIT 1",
      ).get(DEAD_COORDINATOR_BREAKER_HELD_HEAD.length, DEAD_COORDINATOR_BREAKER_HELD_HEAD) as
        { idText: string; runText: string; detail: string } | undefined;
      if (row === undefined) return { ok: true, held: [], runId: null };
      const ev = persistedInt(row.idText, 'run_events id');
      if (ev.ok) eventId = ev.value;
      const run = persistedInt(row.runText, 'run_events runId');
      if (!run.ok) return { ok: false, detail: run.detail, eventId, runId };
      runId = run.value;
      const parsed = parseBreakerHeld(row.detail);
      if (!parsed.ok) return { ok: false, detail: parsed.detail, eventId, runId };
      return { ok: true, held: parsed.members, runId: run.value };
    } catch (err) {
      return { ok: false, detail: err instanceof Error ? err.message : String(err), eventId, runId };
    }
  }

  /** THE BREAKER'S TYPED STATE (`dead_coordinator_breaker_state`, migration 19; the operator's ruling 4286, D-4857):
   *  the one row, as the lane reads it at its first pass. FIVE answers, never folded:
   *   - `sealed` (D-4916): the server's shutdown handler wrote it over a `clean` state, and `held` is that state's EXACT
   *     snapshot, written at `writtenAt` (the write-time clock) in the one transaction that also wrote every anchor change
   *     that pass made. ONLY this answer is seeded as it reads;
   *   - `clean`: the last commit (or the first pass's unseal) landed, and `held` is the exact snapshot. A start that finds
   *     it did not end through a clean shutdown (a kill, a crash, a stop that outlived its timeout), so it seeds
   *     conservatively, keeping what it reads;
   *   - `dirty`: a pass marked the state before changing anchors and its commit has not landed (or a process died
   *     between the two). `snapshot` is what the row still carries — the last landed one, `none` before any landed, or
   *     `unreadable` — and the lane keeps whatever of it it can read;
   *   - `absent`: no row: a database no lane of this release has written yet (the deploy that creates the table);
   *   - `unreadable`: a row this build cannot read — an integer it cannot prove, a state word it does not know, a clean
   *     row with no readable snapshot — or a read that threw.
   *  The last four (clean, dirty, absent, unreadable) FAIL SHUT the same way (the lane flags every claimant the pass does
   *  not release and holds them only when two or more stand unreleased), and keep their own words. Nothing is cleared by comparing timestamps. Synchronous, like every read on this store. */
  deadCoordinatorBreakerState(): DeadCoordinatorBreakerStateRead {
    try {
      const row = this.db.prepare(
        'SELECT CAST(generation AS TEXT) AS genText, CAST(state AS TEXT) AS state, CAST(held AS TEXT) AS held, ' +
        'CAST(writtenAt AS TEXT) AS atText FROM dead_coordinator_breaker_state WHERE id = 1',
      ).get() as { genText: string | null; state: string | null; held: string | null; atText: string | null } | undefined;
      if (row === undefined) return { kind: 'absent' };
      const gen = persistedInt(row.genText ?? '', 'breaker state generation');
      if (!gen.ok) return { kind: 'unreadable', detail: gen.detail };
      const at = persistedInt(row.atText ?? '', 'breaker state writtenAt');
      if (!at.ok) return { kind: 'unreadable', detail: at.detail };
      const parsed = row.held === null ? null : parseBreakerHeld(row.held);
      const snapshot: DeadCoordinatorBreakerSnapshot = parsed === null ? { kind: 'none' }
        : parsed.ok ? { kind: 'members', members: parsed.members } : { kind: 'unreadable', detail: parsed.detail };
      if (row.state === 'dirty') return { kind: 'dirty', generation: gen.value, snapshot };
      if (row.state !== 'clean' && row.state !== 'sealed') return { kind: 'unreadable', detail: 'the breaker state word is not one this build knows' };
      if (snapshot.kind !== 'members') {
        return { kind: 'unreadable', detail: snapshot.kind === 'none' ? 'a clean breaker state carries no snapshot' : snapshot.detail };
      }
      return { kind: row.state, generation: gen.value, held: snapshot.members, writtenAt: at.value };
    } catch (err) {
      return { kind: 'unreadable', detail: err instanceof Error ? err.message : String(err) };
    }
  }

  /** SEAL THE BREAKER'S STATE (D-4916, the operator's choice of 2026-10-13, "Seal on clean shutdown"): ONE statement, one
   *  generation-checked write that turns a `clean` row into `sealed` over the SAME snapshot (`held` and `writtenAt` are
   *  untouched) with the generation moved on. It writes nothing unless the row reads `clean` at exactly `generation`: a
   *  dirty, sealed, absent or foreign-moved row refuses it. The caller (`FleetWatcher.sealDeadCoordinatorBreaker`)
   *  decides WHETHER to seal; this only never seals what it did not see clean. */
  sealDeadCoordinatorBreakerState(generation: number): { ok: true; generation: number } | { ok: false; detail: string } {
    return this.moveBreakerState('clean', 'sealed', generation);
  }

  /** UNSEAL THE BREAKER'S STATE (D-4916): the mirror of the seal. The lane's first pass of a process that read `sealed`
   *  writes `clean` back, generation-checked over the same snapshot, so a process that dies later leaves a state no start
   *  trusts. Writes nothing unless the row reads `sealed` at exactly `generation`. */
  unsealDeadCoordinatorBreakerState(generation: number): { ok: true; generation: number } | { ok: false; detail: string } {
    return this.moveBreakerState('sealed', 'clean', generation);
  }

  private moveBreakerState(from: 'clean' | 'sealed', to: 'clean' | 'sealed', generation: number): { ok: true; generation: number } | { ok: false; detail: string } {
    try {
      const row = this.db.prepare(
        `UPDATE dead_coordinator_breaker_state SET state = '${to}', generation = generation + 1 ` +
        `WHERE id = 1 AND state = '${from}' AND generation = ? AND held IS NOT NULL RETURNING CAST(generation AS TEXT) AS genText`,
      ).get(generation) as { genText: string } | undefined;
      if (row === undefined) return { ok: false, detail: `the breaker state is not ${from} at generation ${generation}` };
      const gen = persistedInt(row.genText, 'breaker state generation');
      return gen.ok ? { ok: true, generation: gen.value } : { ok: false, detail: gen.detail };
    } catch (err) {
      return { ok: false, detail: err instanceof Error ? err.message : String(err) };
    }
  }

  /** MARK THE BREAKER'S STATE DIRTY (D-4857), ALONE, before the lane changes any anchor: ONE statement, its own
   *  transaction, so it is durable when it returns. It creates the row (generation 1, no snapshot) or moves the
   *  generation on and keeps the snapshot it carries. Its answer is the generation the commit must find, or a failure —
   *  and on a failure the lane changes no anchor and acts on nothing that pass. A malformed generation is overwritten
   *  by a dirty one, which fails shut. */
  markDeadCoordinatorBreakerDirty(at: number): { ok: true; generation: number } | { ok: false; detail: string } {
    try {
      const row = this.db.prepare(
        "INSERT INTO dead_coordinator_breaker_state (id, generation, state, held, writtenAt) VALUES (1, 1, 'dirty', NULL, ?) " +
        "ON CONFLICT(id) DO UPDATE SET generation = CAST(generation AS INTEGER) + 1, state = 'dirty', writtenAt = excluded.writtenAt " +
        'RETURNING CAST(generation AS TEXT) AS genText',
      ).get(at) as { genText: string } | undefined;
      const gen = persistedInt(row?.genText ?? '', 'breaker state generation');
      return gen.ok ? { ok: true, generation: gen.value } : { ok: false, detail: gen.detail };
    } catch (err) {
      return { ok: false, detail: err instanceof Error ? err.message : String(err) };
    }
  }

  /** THE COMMIT (D-4857): in ONE synchronous `BEGIN IMMEDIATE` transaction, the breaker's EXACT held snapshot, every
   *  anchor change of the pass (`upserts`, then the staged `deletes`) and the state turned `clean` with the generation
   *  moved on — and, when `record` names carrier runs and one still exists, the `run_events` record of the set
   *  (`recordDeadCoordinatorBreakerHeld`; the first carrier that exists takes it, and with none the table alone carries
   *  the snapshot). It commits only over the dirty mark it was handed: the row must read `dirty` at `generation`, so a
   *  mark it did not make (another writer's) refuses it. ANY failure — that refusal, a set no pass builds, a statement
   *  that throws, a COMMIT that throws — rolls the whole of it back: no anchor moved, the snapshot and the run_events
   *  record as they were, the state still dirty. Only `{ ok: true }` lets the lane update what it knows was committed,
   *  or act. */
  commitDeadCoordinatorBreakerState(c: {
    readonly generation: number;
    readonly upserts: readonly (readonly [string, DeadAnchor])[];
    readonly deletes: readonly string[];
    readonly held: readonly DeadCoordinatorBreakerMember[];
    readonly at: number;
    readonly record: readonly number[] | null;
  }): { ok: true; generation: number; recordedOn: number | null } | { ok: false; detail: string } {
    const detail = deadCoordinatorBreakerHeldDetail(c.held);
    if (detail === null) return { ok: false, detail: 'the held set is not one a pass builds' };
    try {
      return tx(this.db, () => {
        const row = this.db.prepare(
          'SELECT CAST(generation AS TEXT) AS genText, CAST(state AS TEXT) AS state FROM dead_coordinator_breaker_state WHERE id = 1',
        ).get() as { genText: string | null; state: string | null } | undefined;
        if (row === undefined || row.state !== 'dirty' || row.genText !== String(c.generation)) {
          throw new Error('the breaker state is not the dirty mark this pass made');
        }
        this.db.prepare(
          "UPDATE dead_coordinator_breaker_state SET generation = ?, state = 'clean', held = ?, writtenAt = ? WHERE id = 1",
        ).run(c.generation + 1, detail, c.at);
        for (const [id, a] of c.upserts) this.setDeadAnchor(id, a);
        let recordedOn: number | null = null;
        for (const runId of c.record ?? []) {
          const w = this.recordDeadCoordinatorBreakerHeld(runId, c.held, c.at);
          if (w.recorded) { recordedOn = runId; break; }
        }
        for (const id of c.deletes) this.deleteDeadAnchor(id);
        return { ok: true as const, generation: c.generation + 1, recordedOn };
      });
    } catch (err) {
      return { ok: false, detail: err instanceof Error ? err.message : String(err) };
    }
  }

  /** Per session id, the LATEST instant it held a coordinator's chair. This is
   *  what the coordination fence reads (spec §1 rule 4, with spec §5.6's
   *  recycled slugs: "ever coordinated" means this incarnation of the
   *  workspace).
   *  - `'open'` while any run naming it `claimedBy` is not terminal. This is
   *    `programOpenRunCount`'s predicate, copied, so `'unknown'` counts as open.
   *  - `'unplaced'` when none is open but a claim carries no readable instant:
   *    a terminal run with no `closedAt`, as a reconstructed or legacy row has,
   *    or a `closedAt` or displacement `at` that is not the canonical decimal
   *    spelling of a positive safe integer. Both columns are INTEGER affinity,
   *    so SQLite already stores any spelling it can read as an integer as an
   *    INTEGER on write (`'1e3'`, `' 5'`, `'+5'`, `'05'` and `'5.0'` read back
   *    as 1000, 5, 5, 5 and 5). The parse guards what stays TEXT or REAL
   *    (`'0x10'`, `'0b1'`, `''`, `5.5`, `1e20`, ±Infinity), and it also refuses
   *    an INTEGER outside 1..2^53−1 (`'-5'`, `'0'`, `'1e18'`,
   *    `'9007199254740993'`): CAST to TEXT, because the schema is not STRICT,
   *    then `parseCanonicalPositiveSafeInteger`, never `Number()`, which reads
   *    a TEXT `0x10` as 16, an instant before any workspace's birth, and would
   *    let the fence call a coordinator "not coordinated". No writer in this
   *    tree stores any of them.
   *  - Otherwise, the greatest of: each terminal run's `closedAt` that names it
   *    today; and the `at` of every `reclaim:` displacement row naming it on
   *    EITHER side. The `from` side (`childReclaimDisplacedCandidates`) is a
   *    claim that ended at that instant, which no run names any more. The `to`
   *    side (`childReclaimDisplacedHeirCandidates`) is a claim on
   *    already-terminal runs that began then, after their `closedAt`.
   *
   *  The parsers' extra readings over-protect, which is the fail-shut
   *  direction. An unparseable row THROWS. `reclaimProgram` is the only
   *  writer of a `causedBy = 'operator'` row whose detail starts `reclaim:`
   *  (the stall lane's operator rows start `stall:` or `stall-shadow:`, and
   *  `closeRun`'s carry a NULL detail), so an unparseable such row — which
   *  throws, and so keeps every child — can come from no other writer in this
   *  tree. An id absent from the map has never held a chair. The residual is unchanged: a lost or rebuilt `coord.db`
   *  loses this history, and every minting run with it.
   *
   *  Synchronous, like every other read on this store — see
   *  `openRunsForSession`'s own docstring for why that is not an oversight to
   *  be wrapped. */
  childReclaimCoordinatorClaims(): ReadonlyMap<string, ChildReclaimCoordinatorClaim> {
    const claims = new Map<string, ChildReclaimCoordinatorClaim>();
    // THE FOLD, per id: `'open'` over everything, then `'unplaced'` over any
    // number, then the greatest number.
    const note = (id: string, c: ChildReclaimCoordinatorClaim): void => {
      const had = claims.get(id);
      if (had === 'open' || had === c) return;
      if (had === undefined || c === 'open' || c === 'unplaced') { claims.set(id, c); return; }
      if (had !== 'unplaced' && c > had) claims.set(id, c);
    };
    // The runs read. `closedAt` rides CAST to TEXT and is parsed by
    // `parseCanonicalPositiveSafeInteger`: the schema is not STRICT, and SQLite
    // ranks TEXT above INTEGER, so a raw read could hand this fold a string or
    // a fraction. The column's INTEGER affinity already turns a spelling SQLite
    // reads as an integer (`'1e3'`, `' 5'`, `'+5'`, `'05'`, `'5.0'`) into an
    // INTEGER on write; what the parse guards is what stays TEXT or REAL
    // (`'0x10'`, `'0b1'`, `''`, `5.5`, `1e20`, ±Infinity), and an INTEGER outside
    // 1..2^53−1 (`'-5'`, `'0'`, `'1e18'`, `'9007199254740993'`). Canonical only,
    // never `persistedInt`'s `Number()`: that reads `'0x10'` as an instant no
    // writer wrote (16, before any birth: fail-OPEN), where `'unplaced'` keeps
    // the child.
    const runs = this.db.prepare(
      `SELECT claimedBy, CASE WHEN state NOT IN ${TERMINAL_RUN_STATES_SQL} THEN 1 ELSE 0 END AS open, ` +
      'CAST(closedAt AS TEXT) AS closedAtText FROM runs WHERE claimedBy IS NOT NULL',
    ).all() as { claimedBy: string; open: number; closedAtText: string | null }[];
    for (const r of runs) {
      if (r.open === 1) { note(r.claimedBy, 'open'); continue; }
      const closed = r.closedAtText === null ? null : parseCanonicalPositiveSafeInteger(r.closedAtText);
      note(r.claimedBy, closed ?? 'unplaced');
    }
    // The displacement read. `substr(...) = 'reclaim:'`, never `LIKE
    // 'reclaim:%'` (child-reclamation wave 4): SQLite's `LIKE` is
    // case-insensitive for ASCII by default, so an unrelated OPERATOR note that
    // merely starts `RECLAIM:…` would have matched and then reached the
    // parsers, whose own `startsWith('reclaim:')` is case-SENSITIVE — a
    // mismatch they read as "not this writer's row", which this read throws on.
    // One hand-written note in the wrong case would have broken automatic
    // reclamation fleet-wide. `substr` selects only what the writer's own
    // `reclaim:${…}` template can produce.
    // `DISTINCT`: `reclaimProgram` writes one identical row (one `at` for the
    // act) per run of the programme it moves, so N runs would otherwise parse
    // the same text N times; the candidate length bound is the parsers' own
    // (`TMPROOT_ID_MAX_CHARS`, whose docstring states why dropping
    // a longer one is safe). There is no SQL `MAX`: each row's instant is
    // proven before the fold compares it.
    // D-8199: a RELEASE row (`release:<from>`, the same writer with no heir) is a displacement too — its `from` held
    // a chair until that instant and no run names it any more — read with the same case-sensitive `substr`.
    const displacements = this.db.prepare(
      'SELECT DISTINCT detail, CAST(at AS TEXT) AS atText FROM run_events ' +
      "WHERE causedBy = 'operator' AND substr(detail, 1, 8) IN ('reclaim:', 'release:')",
    ).all() as { detail: string; atText: string | null }[];
    for (const row of displacements) {
      const released = childReclaimReleasedCandidates(row.detail);
      const froms = released ?? childReclaimDisplacedCandidates(row.detail);
      const heirs = released === null ? childReclaimDisplacedHeirCandidates(row.detail) : [];
      if (froms === null || heirs === null) {
        throw new Error(`run_events carries an unparseable reclaim-displacement row: ${JSON.stringify(row.detail)}`);
      }
      // Parsed canonically, for the runs read's reason above.
      const at = row.atText === null ? null : parseCanonicalPositiveSafeInteger(row.atText);
      const instant: ChildReclaimCoordinatorClaim = at ?? 'unplaced';
      for (const id of froms) note(id, instant);
      for (const id of heirs) note(id, instant);
    }
    return claims;
  }

  /**
   * The run facts `FleetSession.releasedFrom` is decided from (workspace lifecycle spec §5.1), for the sessions
   * one fleet assembly describes — ONE call per assembly, never one per row, beside `coordPlacementStamps`.
   * That read cannot answer this: it filters to `coordProject IS NOT NULL` and carries no state.
   * `openRunsForSession` is per-session and reserved for destructive decision points.
   *
   * Five statements (the two placed reads are D-6091's), one synchronous call: nothing else writes `coord.db` between
   * them. The claimant set is `openCoordinatorIds`' own read, reused rather than respelled.
   *
   * `id` rides CAST to TEXT and proven, ALL-OR-FAILURE (D-2545's rule, `openRunsForSession`'s): a partial list
   * is how a session's newest run could silently read as an older, terminal one. `closedAt` is proven PER ROW
   * instead: an unreadable close time makes that one session's `LastRun.closedAt` null, which `releasedFrom`
   * reads as doubt, and costs no other row its answer.
   */
  lastRunBySession(sessionIds: readonly string[]): LastRunsResult {
    if (sessionIds.length === 0) {
      return {
        ok: true, last: [], openWorkers: [], openClaimants: [], lastPlaced: [], openPlacedWorkers: [], parkedPlacedWorkers: [],
        otherOpenPlacedWorkers: [],
      };
    }
    const ph = placeholders(sessionIds.length);
    const planned: RunState = 'planned';
    // `placedOnly` adds ONE clause to the newest-run subquery; the statement is otherwise the one `last` has always read.
    // D-6096 (review 2993 F4): an in-place run is never its coordinator's run "as worker", so neither newest read counts
    // one, and a coordinator whose last in-place run closed does not read released.
    const newest = (placedOnly: boolean): LastRun[] | { detail: string } => {
      const rows = this.db.prepare(
        'SELECT CAST(r.id AS TEXT) AS idText, r.sessionId, r.state, r.program, p.title AS programTitle, ' +
        'r.claimedBy, CAST(r.closedAt AS TEXT) AS closedAtText FROM runs r ' +
        'LEFT JOIN programs p ON p.slug = r.program ' +
        `WHERE r.id IN (SELECT MAX(id) FROM runs WHERE sessionId IN (${ph}) AND inPlace IS NOT 1${placedOnly ? ' AND state <> ?' : ''} ` +
        'GROUP BY sessionId) ORDER BY r.id',
      ).all(...sessionIds, ...(placedOnly ? [planned] : [])) as unknown as {
        idText: string; sessionId: string; state: string; program: string; programTitle: string | null;
        claimedBy: string | null; closedAtText: string | null;
      }[];
      const out: LastRun[] = [];
      for (const r of rows) {
        const id = persistedInt(r.idText, 'run id');
        if (!id.ok) return { detail: id.detail };
        const closed = r.closedAtText === null ? null : persistedInt(r.closedAtText, 'closedAt');
        out.push({
          sessionId: r.sessionId, runId: id.value, state: r.state, program: r.program,
          programTitle: r.programTitle, claimedBy: r.claimedBy, closedAt: closed !== null && closed.ok ? closed.value : null,
        });
      }
      return out;
    };
    const last = newest(false);
    if (!Array.isArray(last)) return { ok: false, kind: 'run-unreadable', detail: last.detail };
    const lastPlaced = newest(true);
    if (!Array.isArray(lastPlaced)) return { ok: false, kind: 'run-unreadable', detail: lastPlaced.detail };
    // D-6092: the run-done policy's "another run still uses it" is the ACTIVE set, read by the caps' own negative
    // predicate (`INACTIVE_RUN_STATES_SQL`, which leaves `planned` out too); `openWorkers` keeps the non-terminal one.
    const open = (activeOnly: boolean): string[] => (this.db.prepare(
      `SELECT DISTINCT sessionId FROM runs WHERE sessionId IN (${ph}) AND state NOT IN ` +
      (activeOnly ? INACTIVE_RUN_STATES_SQL : TERMINAL_RUN_STATES_SQL),
    ).all(...sessionIds) as { sessionId: string }[]).map((r) => r.sessionId);
    // sibling-parked-run-takes-parked-clock: the idle set without `planned` — the parked states.
    const parked = (this.db.prepare(
      `SELECT DISTINCT sessionId FROM runs WHERE sessionId IN (${ph}) AND state IN ${IDLE_RUN_STATES_SQL} AND state <> ?`,
    ).all(...sessionIds, planned) as { sessionId: string }[]).map((r) => r.sessionId);
    // D-8790: an active run beside the newest placed one (`planned` is never active, so the newest
    // placed run is the newest whose state is not `planned`). Unlike `newest(true)`, this subquery counts an in-place
    // run, which here only ever holds a session awake (review 3023 F4-a).
    const other = (this.db.prepare(
      `SELECT DISTINCT r.sessionId FROM runs r WHERE r.sessionId IN (${ph}) AND r.state NOT IN ${INACTIVE_RUN_STATES_SQL} ` +
      'AND r.id <> (SELECT MAX(n.id) FROM runs n WHERE n.sessionId = r.sessionId AND n.state <> ?)',
    ).all(...sessionIds, planned) as { sessionId: string }[]).map((r) => r.sessionId);
    return {
      ok: true, last, openWorkers: open(false), openClaimants: this.openCoordinatorIds(),
      lastPlaced, openPlacedWorkers: open(true), parkedPlacedWorkers: parked, otherOpenPlacedWorkers: other,
    };
  }

  /** `detail` joins the SELECT (fix, found in Task 9 review — D-47): `advance`
   *  has always taken a `detail` parameter, but until the dispatch route's
   *  refused-`/clear` fix started passing one, nothing in this file ever
   *  wrote a non-null value, so no reader had ever needed the column back.
   *  Widening the return type is additive-only — every existing caller reads
   *  a subset of these fields, never the whole shape by positional index. */
  runEvents(runId: number): { at: number; fromState: string; toState: string; causedBy: string; detail: string | null }[] {
    return this.db.prepare(
      'SELECT at, fromState, toState, causedBy, detail FROM run_events WHERE runId = ? ORDER BY id',
    ).all(runId) as { at: number; fromState: string; toState: string; causedBy: string; detail: string | null }[];
  }

  /** Routing spec 2026-09-14 §6 "Arms" — this run's OWN event trail, parsed
   *  into the writer's `arm:`/`route:` vocabulary (`parseArmEventDetail`/
   *  `parseRouteEventDetail`, `shared/api.ts`). Read-only, callable on its
   *  own so a caller that only wants the routing trail can get it without
   *  reaching for `runSignals`' whole shape. Delegates to the private
   *  `routingFromEvents` (fix round 2, finding #3) so `runSignals`, which
   *  already holds this run's `runEvents(runId)` result, can compute the
   *  same trail from that ARRAY rather than this method re-issuing the
   *  identical SELECT a second time per `runSignals` call. */
  runRoutingEvents(runId: number): { arm: RouteFields | null; armUnparsed: number; routing: RoutingEvent[]; routingUnparsed: number } {
    return this.routingFromEvents(this.runEvents(runId));
  }

  /** The actual walk `runRoutingEvents` and `runSignals` share (fix round 2,
   *  finding #3) — takes an already-fetched `runEvents(runId)` array so
   *  neither caller issues the SELECT twice.
   *
   *  `arm` is the FIRST WELL-FORMED `arm:` event's fields, by position in
   *  the trail (fix round 2, finding #2, controller ruling S5-R9): a
   *  malformed `arm:` row no longer collapses to the same `null` a run with
   *  NO arm at all reports — two conditions a reader handles differently
   *  ("no routing was seeded" vs "the arm event could not be parsed") must
   *  not share a value. Every malformed `arm:` row encountered before the
   *  first well-formed one is counted in `armUnparsed`; once a well-formed
   *  `arm:` is found, later `arm:` rows are ignored entirely (a
   *  dispatcher-written `arm:` is never rewritten by design — §6's
   *  first-wins rule — so nothing after the first well-formed one is worth
   *  reading). A trail with no well-formed `arm:` row at all answers
   *  `arm: null, armUnparsed: <every malformed arm: row seen>`.
   *
   *  `routing` is every `route:` event in order; a detail that starts
   *  `route:` but does not parse is skipped and counted in
   *  `routingUnparsed`, never thrown — the same never-crash-the-signals
   *  contract `runSignals` keeps everywhere else. */
  private routingFromEvents(
    events: { at: number; fromState: string; toState: string; causedBy: string; detail: string | null }[],
  ): { arm: RouteFields | null; armUnparsed: number; routing: RoutingEvent[]; routingUnparsed: number } {
    let arm: RouteFields | null = null;
    let armFound = false;
    let armUnparsed = 0;
    const routing: RoutingEvent[] = [];
    let routingUnparsed = 0;
    for (const e of events) {
      if (e.detail === null) continue;
      if (!armFound && e.detail.startsWith('arm:')) {
        const parsed = parseArmEventDetail(e.detail);
        if (parsed === null) { armUnparsed++; continue; }
        arm = parsed;
        armFound = true;
        continue;
      }
      if (e.detail.startsWith('route:')) {
        const parsed = parseRouteEventDetail(e.detail);
        if (parsed === null) { routingUnparsed++; continue; }
        // `parsed.session` (routing slice 6, Task 1) rides the spread below
        // unchanged — this walk needs no session-aware branch of its own,
        // because it is `runSignals`'s per-RUN trail, not the routing
        // door's per-SESSION one (`routes.ts`'s own walk over
        // `runsTouching`); `RoutingEvent.session` is simply carried through
        // for whoever reads a run's `routing` array off the wire.
        routing.push({ at: e.at, causedBy: e.causedBy, ...parsed });
      }
    }
    return { arm, armUnparsed, routing, routingUnparsed };
  }

  /** Routing spec 2026-09-14 §6 — speed and quality per run, read-only. The
   *  worker is `runs.sessionId` (never `claimedBy`, the coordinator). Holds
   *  pair `hold done` with the next `release done`; a swap is ONE `done` row
   *  in ccd's journal (no intent, no landing pair — `cmd_swap`'s `_lc_done swap`), so it is
   *  COUNTED and flagged, never timed. Refused wave-dones are the
   *  `mail_rejections` rows `closeRun` records with a `DONE_REFUSAL_CODES` code
   *  (the authority codes less `lineage-unmeasured`),
   *  counted through `doneRejectCount` — the SAME private statement
   *  `runHealth`'s `doneRejects` rides, so `GET /api/runs` and
   *  `GET /api/runs/:id/signals` cannot drift apart (R7-3).
   *
   *  `excludedUnmeasured` is TRUE UNLESS THE WINDOW WAS SCANNED AND EVERYTHING
   *  IN IT PAIRED — see the flag's own paragraph below for the three windows
   *  nobody scans and for the open-run ruling. It is the field that keeps
   *  `activeMs` honest: a ceiling flagged as one, never a total. */
  runSignals(runId: number): RunSignals | null {
    const run = this.db.prepare('SELECT sessionId FROM runs WHERE id = ?').get(runId) as
      { sessionId: string | null } | undefined;
    if (!run) return null;
    const events = this.runEvents(runId);
    const transition = (to: (s: string) => boolean) => events.find((e) => e.fromState !== e.toState && to(e.toState));
    const dispatchedAt = transition((s) => s === 'dispatched')?.at ?? null;
    const final = transition((s) => s === 'done' || s === 'failed');
    const closedAt = final?.at ?? null;
    const finalState = final ? (final.toState as 'done' | 'failed') : null;
    const closeRefusals = this.doneRejectCount([runId]).get(runId)?.count ?? 0;
    const wallMs = dispatchedAt !== null && closedAt !== null ? closedAt - dispatchedAt : null;
    let holdMs = 0;
    let swaps = 0;
    // TRUE UNTIL THE WINDOW IS ACTUALLY SCANNED (R7-1, D-2785).
    // `holdMs: 0, swaps: 0, excludedUnmeasured: false` is an affirmative claim
    // that the lifecycle window WAS read and held nothing — and the three
    // conditions below reach the `return` without reading a single row: a run
    // whose `sessionId` is still null, a RECONSTRUCTED run (rebuilt from ccd's
    // flat files, so it has no `run_events` and therefore no `dispatched`
    // transition), and every OPEN run. Initialising the flag `false` collapsed
    // "measured, nothing to exclude" into "never examined", which is the
    // overloaded-null defect this codebase refuses at a seam, and §6's
    // arm-attribution is precisely the consumer that would average an
    // unexamined run into an arm's mean.
    //
    // AN OPEN RUN COUNTS AS UNSCANNED — the choice R7-1 left to this fix, made
    // here and not left implicit. The flag is NOT scoped to closed runs: it
    // answers one question, "was this window measured", and an open run's
    // window has no end to scan to, so its `holdMs`/`swaps` zeroes are
    // initialisers, not readings. A closed-runs-only flag would have made the
    // zeroes honest only for a reader that ALSO tested `closedAt`, i.e. a
    // second condition every consumer must remember — the same defect one
    // field along. `run-signals.test.ts`'s open-run case asserts `true`.
    let excludedUnmeasured = true;
    if (run.sessionId !== null && dispatchedAt !== null && closedAt !== null) {
      excludedUnmeasured = false;
      const acts = placeholders(LIFECYCLE_WINDOW_ACTS.length);
      const rows = this.db.prepare(
        'SELECT at, act FROM lifecycle_events ' +
        `WHERE sessionId = ? AND outcome = 'done' AND at IS NOT NULL AND at >= ? AND at <= ? AND act IN (${acts}) ` +
        'ORDER BY at, id',
      ).all(run.sessionId, dispatchedAt, closedAt, ...LIFECYCLE_WINDOW_ACTS) as { at: number; act: string }[];
      let holdOpenAt: number | null = null;
      for (const r of rows) {
        if (r.act === 'swap') swaps += 1;
        // A SECOND `hold` WHILE ONE IS OPEN is not a no-op (R7-2): ccd pairs
        // `hold done` with the next `release done`, so a second open hold means
        // the journal is telling us something this pairing cannot model — the
        // first hold's end is unknown, and the second's whole span is
        // unaccounted. Keeping the first `holdOpenAt` keeps `holdMs` a floor;
        // the flag is what stops the floor being read as a total. Dropping the
        // row silently, as this arm did, left `activeMs` looking measured.
        else if (r.act === 'hold') { if (holdOpenAt === null) holdOpenAt = r.at; else excludedUnmeasured = true; }
        else if (r.act === 'release') {
          if (holdOpenAt === null) excludedUnmeasured = true;
          else { holdMs += r.at - holdOpenAt; holdOpenAt = null; }
        }
      }
      if (holdOpenAt !== null) excludedUnmeasured = true;
      // ROWS THE WINDOW QUERY COULD NOT SEE (R7-2, the other direction). `at`
      // is NULL when ccd could not stamp the line (`schema.ts`: "NULL = the
      // line carried no readable `at`"), and `at IS NOT NULL` above filters
      // those out — so an unstampable swap inside this window reported
      // `swaps: 0` and read as measured. COUNTED, never inferred from the
      // filtered result set, because absence from a filtered set says nothing
      // about why a row is missing.
      //
      // DELIBERATELY UNBOUNDED BY THE WINDOW: a row with no `at` cannot be
      // placed in time at all, and `ingestedAt` is the SERVER's clock, never
      // read as an event time (D8). So any unstamped hold/release/swap this
      // worker session carries makes the window unmeasurable — conservative by
      // construction, which is the direction R7 chose.
      const unstamped = (this.db.prepare(
        'SELECT COUNT(*) AS n FROM lifecycle_events ' +
        `WHERE sessionId = ? AND outcome = 'done' AND at IS NULL AND act IN (${acts})`,
      ).get(run.sessionId, ...LIFECYCLE_WINDOW_ACTS) as { n: number }).n;
      if (unstamped > 0) excludedUnmeasured = true;
    }
    if (swaps > 0) excludedUnmeasured = true;
    // The worker's own done-claims, in order. `fromId = runs.sessionId` is the
    // filter, not `toId`: the coordinator role resolves per run, and any
    // session on the box can name a runId (attribution, not authentication).
    const waveDone = run.sessionId === null ? [] : this.db.prepare(
      "SELECT body FROM mail WHERE runId = ? AND fromId = ? AND kind = 'status' AND subject = ? ORDER BY id",
    ).all(runId, run.sessionId, WAVE_DONE_SUBJECT) as { body: string }[];
    const last = waveDone[waveDone.length - 1];
    const routingInfo = this.routingFromEvents(events);
    return {
      runId, dispatchedAt, closedAt, finalState, wallMs, holdMs, swaps, excludedUnmeasured,
      activeMs: wallMs === null ? null : Math.max(0, wallMs - holdMs),
      closeRefusals,
      firstSubmission: finalState === 'done' ? closeRefusals === 0 : null,
      waveDoneMails: waveDone.length,
      signals: last === undefined ? null : parseWaveDoneSignals(last.body),
      arm: routingInfo.arm, armUnparsed: routingInfo.armUnparsed,
      routing: routingInfo.routing, routingUnparsed: routingInfo.routingUnparsed,
    };
  }

  /** Can the programme still take a run: its row is present and its decision has not ended it (programme lifecycle W1,
   *  D-8983: `isEnded(state)`, the one end predicate; D-8558 read `planEnd` because D-51 wrote `done` over a live
   *  programme, and D-51 is gone). A programme with no row cannot. The refused-close lane asks it before offering "Hand
   *  to a coordinator". */
  programmeLive(slug: string): boolean {
    const r = lifecycle.programmeRowOf(this.db, slug);
    return r !== null && !isEnded(r.state);
  }

  /** Has the programme's end been DECIDED (programme lifecycle W1 review, C1): no row, or an end `decideInTx` recorded
   *  (`endRecorded`). A D-51 end the migration kept (spec §13 step 4, `planEnd` null) is not, until the operator decides,
   *  so the timers lane, whose cancel no reopen undoes, cancels nothing for it, as on `main`. Every gate reads
   *  `programmeLive`. */
  programmeEndDecided(slug: string): boolean {
    const r = lifecycle.programmeRowOf(this.db, slug);
    return r === null || endRecorded(r.state, r.planEnd);
  }

  /** The programme lifecycle's reads and the boot re-measure, delegates over `programmeLifecycleStore.ts`. */
  programmeLifecycleRow(slug: string): lifecycle.ProgrammeLifecycleRow | null { return lifecycle.programmeRowOf(this.db, slug); }
  programmeOf(session: string, uuid: string | null): { slug: string; placeholder: string | null } | null { return lifecycle.programmeOf(this.db, session, uuid); }
  /** One stored-decision edge through `decideInTx`, in its own transaction (a door that holds none). */
  /** One stored-decision edge through `decideInTx`, in its own transaction (a door that holds none). `onReleased` (W2) runs
   *  inside it with the coordinator an end released, so its mail is queued with the end or not at all. */
  decideProgramme(input: Parameters<typeof lifecycle.decideInTx>[1], now: number, onReleased?: (session: string) => void): lifecycle.DecideResult {
    return tx(this.db, () => { const d = lifecycle.decideInTx(this.db, input, now); if (d.ok && d.released !== null) onReleased?.(d.released); return d; });
  }
  /** Programme lifecycle W2's acts and reads (`programmeLifecycleActs.ts`), each act in one transaction with its mail. */
  startProgramme(input: Parameters<typeof acts.startNamedInTx>[1], now: number): ReturnType<typeof acts.startNamedInTx> { return tx(this.db, () => acts.startNamedInTx(this.db, input, now)); }
  openEndProposalOf(slug: string): ItemRow | null { return lifecycle.openEndProposalOf(this.db, slug); }
  proposeProgrammeEnd(input: Parameters<typeof acts.proposeEndInTx>[1], now: number): number { return tx(this.db, () => acts.proposeEndInTx(this.db, input, now)); }
  confirmProgrammeEnd(itemId: number, actor: lifecycle.ProgrammeActor, now: number, mail: (r: Extract<acts.ConfirmEndResult, { ok: true }>) => void): acts.ConfirmEndResult {
    return tx(this.db, () => { const r = acts.confirmEndInTx(this.db, itemId, actor, now); if (r.ok) mail(r); return r; });
  }
  declineProgrammeEnd(itemId: number, actor: lifecycle.ProgrammeActor, why: string, now: number, dark: Readonly<Record<string, unknown>>,
    mail: (r: { slug: string; coordinator: string | null }) => void): ReturnType<typeof acts.declineEndInTx> {
    return tx(this.db, () => { const r = acts.declineEndInTx(this.db, itemId, actor, why, now, dark); if (r.ok) mail(r); return r; });
  }
  withdrawProgrammeEnd(item: ItemRow, by: string, now: number): boolean { return tx(this.db, () => acts.withdrawEndInTx(this.db, item, by, now)); }
  programmeHistory(slug: string): ReturnType<typeof acts.historyOf> { return acts.historyOf(this.db, slug); }
  programmeOpenRunIds(slug: string): number[] { return acts.openRunIdsOf(this.db, slug); }
  programmeLifecycleRows(): ReturnType<typeof acts.lifecycleRowsOf> { return acts.lifecycleRowsOf(this.db); }
  coordinatorsWithoutProgramme(): ReturnType<typeof acts.coordinatorsWithoutProgrammeOf> { return acts.coordinatorsWithoutProgrammeOf(this.db); }
  remeasureProgrammesAtBoot(now: number): lifecycle.RemeasureReport { return tx(this.db, () => lifecycle.remeasureAtBootInTx(this.db, now)); }

  // Overlord W2 overlaps (plan w2-overlaps.md Task 3): one-line delegates over `claimCollisions.ts` and `programmePairsStore.ts`.
  collisionsSince(since: number): collisions.CollisionsRead { return collisions.collisionsSince(this.db, since); }
  applyPairMoves(moves: Parameters<typeof pairs.applyPairMoves>[1], now: number): number[] { return pairs.applyPairMoves(this.db, moves, now); }
  standingPairs(): pairs.StandingPairsRead { return pairs.standingPairs(this.db); }
  newestEpisodes(): pairs.NewestEpisodesRead { return pairs.newestEpisodes(this.db); }
  claimHistory(since: number, cap: number): pairs.ClaimHistoryRead { return pairs.claimHistory(this.db, since, cap); }
  goalsStamp(slug: string): string { return pairs.goalsStamp(this.db, slug); }
  programmeLandedSince(slug: string, at: number): boolean | 'unmeasured' { return pairs.programmeLandedSince(this.db, slug, at); }
  // Overlaps B (plan Task 7): the ruling door's one writer and the firing rate's rows.
  rulePair(id: number, choice: Parameters<typeof pairs.rulePair>[2], actor: string, now: number): ReturnType<typeof pairs.rulePair> { return pairs.rulePair(this.db, id, choice, actor, now); }
  pairsOpenedSince(since: number): pairs.PairsOpenedRead { return pairs.pairsOpenedSince(this.db, since); }

  /** Count of this program's runs still in a NON-terminal state — the
   *  question `setProgramState`'s caller (the close route, D-51) needs
   *  answered to know whether the run it just closed was the LAST one: zero
   *  remaining means nothing under this program can dispatch, mail, or hold
   *  a workspace open any more, so `soleActiveCoordinator()`'s "exactly one
   *  active program" guard (D-26) must stop counting it. NOT the same
   *  question `capsUsage().running` asks since design 2026-09-14 §7.1 (as
   *  corrected by D-2803): that one now names `INACTIVE_RUN_STATES_SQL`
   *  (idle ∪ terminal, dispatched/working/unknown sessions only survive it),
   *  while this one still names `TERMINAL_RUN_STATES_SQL`'s complement
   *  (every non-terminal state, IDLE included) — a program with every run
   *  parked at `awaiting-review` is still open, and must stay so.
   *
   *  `excludeRunId` (child reclamation, wave 3) asks the SAME question with one
   *  run set aside: "would closing THIS run retire the program?", which
   *  `closeRun` in `coord/close.ts` must answer BEFORE its fleet act, while the
   *  closing run is still non-terminal. One predicate, two askers — the
   *  retirement check above passes no exclusion, because by then the closing
   *  run already reads terminal inside its own transaction. `-1` when absent,
   *  an id AUTOINCREMENT never mints, so both are ONE query —
   *  `openRunsForSession`'s own idiom. */
  programOpenRunCount(program: string, excludeRunId?: number): number {
    return (this.db.prepare(
      `SELECT count(*) AS c FROM runs WHERE program = ? AND state NOT IN ${TERMINAL_RUN_STATES_SQL} AND id != ?`,
    ).get(program, excludeRunId ?? -1) as { c: number }).c;
  }

  /** The one NON-TERMINAL review run naming `workRunId`, or null (design
   *  2026-09-14 §5.1 — "one review run per work run at a time"). Read fresh at
   *  both decision points that need it: the review OPEN (inside `openRun`'s own
   *  transaction) and the send-back ADVANCE (routes). `TERMINAL_RUN_STATES_SQL`
   *  is L0's pair; an `unknown`-state review run is LIVE here (D-2794).
   *
   *  An unrepresentable id answers null — D-2545's family; the route's `run()`
   *  read of the same row will refuse first on every path that reaches it. */
  reviewInFlightFor(workRunId: number): number | null {
    const row = this.db.prepare(
      `SELECT CAST(id AS TEXT) AS idText FROM runs WHERE reviews = ? AND state NOT IN ${TERMINAL_RUN_STATES_SQL} ORDER BY id LIMIT 1`,
    ).get(workRunId) as { idText: string } | undefined;
    if (!row) return null;
    const id = Number(row.idText);
    return isPositiveDecimalSafeInteger(id) ? id : null;
  }

  /** D-6922: the newest review of `reviewedId` that closed `done` and opened after
   *  `afterRunId`, or null. A failed or abandoned round left no report, so it supersedes nothing. */
  laterReviewClosedFor(reviewedId: number, afterRunId: number): number | null {
    const row = this.db.prepare("SELECT CAST(id AS TEXT) AS idText FROM runs WHERE kind = 'review' AND reviews = ? AND id > ? AND state = 'done' ORDER BY id DESC LIMIT 1")
      .get(reviewedId, afterRunId) as { idText: string } | undefined;
    const id = row === undefined ? NaN : Number(row.idText);
    return isPositiveDecimalSafeInteger(id) ? id : null;
  }

  /** D-6795: how many review runs name this work run, in any state (a failed or abandoned round still spent one).
   *  Read through `reviewCapStates`, so the round predicate is written once (D-6909). */
  reviewRounds(workRunId: number): number {
    return this.reviewCapStates([workRunId]).get(workRunId)?.rounds ?? 0;
  }

  /** Overlord §10.5: each case signature's newest openedAt (`practiceCasesStore.ts`). */
  practiceCaseNewest(): PracticeCaseNewestRead { return practiceCaseNewest(this.db); }
  /** Overlord §10.5: the table's one writer, a compare-and-set open (`practiceCasesStore.ts`). */
  openPracticeCase(due: CaseDue, seenNewest: number | null, at: number): PracticeCaseOpen { return openPracticeCase(this.db, due, seenNewest, at); }
  /** Overlord §3.1 C2, H27 (`overlordDesignationStore.ts`): the designation row's one read and its writers; the ones that
   *  move authority (the Settings doors' two among them) take the journal, which appends in the row's own transaction. */
  designationRead(): DesignationRead { return designation.designationRead(this.db); }
  designatePending(j: designation.AuthorityAppender, i: designation.DesignateInput): designation.DesignateResult { return designation.designatePending(this.db, j, i); }
  bindPendingGeneration(sessionId: string, generation: string, at: number): designation.BindResult { return designation.bindPendingGeneration(this.db, sessionId, generation, at); }
  rebindPending(i: designation.RebindInput): designation.RebindResult { return designation.rebindPending(this.db, i); }
  goLive(j: designation.AuthorityAppender, sessionId: string, generation: string, at: number): designation.GoLiveResult { return designation.goLive(this.db, j, sessionId, generation, at, (to, from) => this.repointOverlordMail(to, from)); }
  failPending(sessionId: string, outcome: AttemptOutcome, at: number, owesStop: boolean, hold?: { readonly lane: string; readonly startId: number }): designation.FailResult { return designation.failPending(this.db, sessionId, outcome, at, owesStop, hold); }
  retire(j: designation.AuthorityAppender, i: designation.RetireInput): designation.RetireResult { return designation.retire(this.db, j, i); }
  stopDone(sessionId: string): designation.StopDoneResult { return designation.stopDone(this.db, sessionId); }
  setModelClass(j: designation.AuthorityAppender, i: Parameters<typeof designation.setModelClass>[2]): designation.SettingResult { return designation.setModelClass(this.db, j, i); }
  setAccountSet(j: designation.AuthorityAppender, i: Parameters<typeof designation.setAccountSet>[2]): designation.SettingResult { return designation.setAccountSet(this.db, j, i); }
  /** Overlord §3.2.1, C83 to C85 (auto-start PR 1; `overlordConsentStore.ts`, `overlordAutoStartStore.ts`): the start consent's
   *  read and its one writer module, the start lane's boot record, and the lane's arm under the consent actor. */
  consentRead(): ConsentRead { return consent.consentRead(this.db); }
  /** PR 2: the start lane's row, and one pass's record of it (one transaction; refuses over a consent that changed since the pass read it). */
  autoStartRow(): AutoStartRowSeen { return consent.autoStartRowRead(this.db); }
  /** PR 3 (D-9340, D-9341, D-9344): one pass's record, its second decision, its act's intent and the lane's one item, in one
   *  transaction; a restart's answer and the item after the act (review 4992 F1); and Try again consumed only under the consent key
   *  the pass read. `reach` is the watcher's item reach: the item a stop raises pushes once (review 4992 F3). */
  recordActIntent(i: autostart.RecordActIntentInput, reach?: outbox.ItemReachOf): autostart.RecordActIntentResult {
    return tx(this.db, () => autostart.recordActIntentInTx(this.db, i, this.laneItemPorts(reach)));
  }
  recordRestartOutcome(i: autostart.RecordRestartOutcomeInput, reach?: outbox.ItemReachOf): autostart.RecordRestartOutcomeResult {
    return tx(this.db, () => autostart.recordRestartOutcomeInTx(this.db, i, this.laneItemPorts(reach)));
  }
  consumeTryAgainUnderKey(i: { readonly consentSeen: string; readonly at: number }): ReturnType<typeof autostart.consumeTryAgainUnderKeyInTx> {
    return tx(this.db, () => autostart.consumeTryAgainUnderKeyInTx(this.db, i));
  }
  /** The lane's item writes, inside the lane's own transaction (`ledgersStore.ts#raiseItemCheckedInTx`, `#settleItemCheckedInTx`);
   *  a raise writes its reach in the same transaction when one is given. */
  private laneItemPorts(reach?: outbox.ItemReachOf): autostart.LaneItemPorts {
    return {
      raise: (input, at) => ledgers.raiseItemCheckedInTx(this.db, input, at, 'ccrc',
        reach && ((id) => { outbox.reachInTx(this.db, 'item', id, reach({ title: input.title, neededBy: input.neededBy })(id), at); })),
      settle: (id, note, at) => { ledgers.settleItemCheckedInTx(this.db, id, note, at); },
    };
  }
  /** An `off` lifts the start lane's stops in the consent write's own transaction (auto-start PR 3, Task 7; D-9343). */
  setConsent(j: designation.AuthorityAppender, i: Parameters<typeof consent.setConsent>[2]): consent.ConsentSetResult {
    return consent.setConsent(this.db, j, i, (db, at) => { autostart.liftStopsInTx(db, this.laneItemPorts(), at); });
  }
  /** Retire's own lift, in a transaction of its own, when Retire wrote no consent row (the consent already off; D-9343). */
  liftStops(at: number): { readonly lifted: boolean; readonly repaired: boolean } { return tx(this.db, () => autostart.liftStopsInTx(this.db, this.laneItemPorts(), at)); }
  requestTryAgain(i: Parameters<typeof consent.requestTryAgain>[1]): consent.TryAgainResult { return consent.requestTryAgain(this.db, i); }
  recordLaneBoot(thisEpoch: number | 'unwritten', at: number): string[] { return autostart.recordLaneBoot(this.db, thisEpoch, at); }
  armLaneUnderConsent(i: { lane: LaneArmLane; actor: RecordedActor; at: number }): autostart.ArmUnderConsentResult {
    return tx(this.db, () => autostart.armLaneUnderConsentInTx(this.db, {
      read: (lane) => this.laneArmSetting(lane),
      write: (lane, choice, at) => { this.setLaneArm(lane, choice, at); },
      baseline: () => { const b = quizBaselineRead(this.db); return b.ok ? { ok: true, exists: b.exists } : { ok: false, detail: b.detail }; },
      recorded: () => this.flowShadowSends(),
    }, i));
  }
  /** Overlord §7.5, H25 (`overlordLadderStore.ts`): the ladder's reads and writers; the three door writers open their own `tx()`
   *  through the journal's `txWithAuthorityReceipt`, so a throw after a durable append fences the guard (review 3646 F4). */
  ladderRows(): ladder.LadderRowsRead { return ladder.ladderRows(this.db); }
  ladderRungRead(): ladder.LadderRungRead { return ladder.ladderRungRead(this.db); }
  setRung(j: designation.AuthorityAppender, move: ladder.RungMoveInput): ladder.LadderWrite {
    const actor = ladder.rungActorBefore(move); if (!actor.ok) return actor;
    return txWithAuthorityReceipt(this.db, j, (held) => ladder.setRungInTx(this.db, held, move));
  }
  raiseLatch(j: designation.AuthorityAppender, latch: ladder.LatchRaiseInput): ReturnType<typeof ladder.raiseLatchInTx> {
    const actor = ladder.ladderActor(latch.raisedBy, 'brake'); if (!actor.ok) return actor;
    return txWithAuthorityReceipt(this.db, j, (held) => ladder.raiseLatchInTx(this.db, held, latch));
  }
  clearLatch(j: designation.AuthorityAppender, clear: ladder.LatchClearInput): ladder.LadderWrite {
    const actor = ladder.ladderActor(clear.actor, 'widen'); if (!actor.ok) return actor;
    return txWithAuthorityReceipt(this.db, j, (held) => ladder.clearLatchInTx(this.db, held, clear));
  }
  /** Overlord §10.4 (`overlordSequenceStore.ts`): the sequence's reads, prune, and the Inbox's post-commit exception. */
  sequenceAfter(after: number, limit: number): ReturnType<typeof sequence.sequenceAfter> { return sequence.sequenceAfter(this.db, after, limit); }
  sequenceOldest(limit: number): ReturnType<typeof sequence.sequenceOldest> { return sequence.sequenceOldest(this.db, limit); }
  pruneSequenceThrough(through: number, keep: readonly number[]): ReturnType<typeof sequence.pruneSequenceThrough> { return sequence.pruneSequenceThrough(this.db, through, keep); }
  recordInboxAcknowledgement(id: number, at: number): sequence.StampAnswer { return sequence.stampInboxAcknowledgement(this.db, id, at); }
  /** Comments on a document section (D-9227): the erase lane's one pass, `docCommentsStore.ts#eraseDueInTx`, so no lane holds the handle. */
  eraseDocComments(now: number): DocCommentsErasePass { return eraseDueInTx(this.db, now); }
  /** IN-TX seam: Confirm calls this inside its existing transaction after appending the Confirm record. */
  applyRestore(stricter: ladder.StricterLadder, confirmSequence: number, at: number): void { ladder.applyRestoreInTx(this.db, stricter, confirmSequence, at); }
  /** Overlord §3.3.11: the start report's one writer, idempotent on the hook's report id (`continuityStore.ts`). */
  insertStart(row: StartInsert): StartInsertResult { return insertStart(this.db, row); }
  insertStartLoads(sessionId: string, r: StartLoadsReport, receivedAt: number): StartLoadsInsertResult { return insertStartLoads(this.db, sessionId, r, receivedAt); }
  startLoadsOfNewestStart(sessionId: string): NewestStartLoadsRead { return startLoadsOfNewestStart(this.db, sessionId); }
  /** Overlord §3.3.11: every reported start after an id, the generations lane's read (`continuityStore.ts`). */
  startsSince(sinceId: number, limit?: number): StartsRead { return startsSince(this.db, sinceId, limit); }
  startsOf(sessionId: string, limit: number): StartsRead { return startsOf(this.db, sessionId, limit); }
  startById(id: number): StartRead { return startById(this.db, id); }
  /** Overlord W1 door process B1: the session's reported model switches since its generation's start, by the server's clock (the off-model input's read). */
  modelSwitchesOf(sessionId: string, startId: number): HookStoreRead<ModelSwitchRow[]> { return modelSwitchesSinceStart(this.db, sessionId, startId); }
  /** Overlord W1 renewal readings PR E: the session's reader events since its generation's start, with that floor, by the server's clock. */
  readerEventsOf(sessionId: string, startId: number): HookStoreRead<{ readonly since: number; readonly events: ReaderEvent[] }> { return readerEventsSinceStart(this.db, sessionId, startId); }
  /** Overlord §3.3.11, H12: the generations, written only by the generations lane through `continuityStore.ts`. */
  liveGenerations(): GenerationsRead { return liveGenerations(this.db); }
  mintGeneration(i: MintInput, e: GenExpect | null, live: boolean, c: CursorAdvance | null = null): MintResult { return mintGeneration(this.db, i, e, live, c); }
  /** One step of a generation's walk (`continuityStore.ts#stepGeneration`). `registryOf`, given by the generations lane, is the
   *  registry's reading of a session at this pass: with it, a live step that proves the generation's conversation (`probing` to
   *  `active`) carries the session's programme binding to that conversation in the step's own transaction
   *  (D-9495, proof `proven-generation`), and `rebound` says what it decided and wrote. */
  stepGeneration(id: number, e: GenExpect, next: GenView, live: boolean, now: number, card: { hash: string; snapshotId: string } | null = null,
    registryOf?: (sessionId: string) => RegistryReading): StepResult & { readonly rebound?: SessionRebind } {
    let rebound: SessionRebind | undefined;
    const onProven = registryOf === undefined ? null : (): void => {
      rebound = this.goLiveRebindInTx(id, registryOf, now, (n) => `went live (generation ${n} read its card and passed its probes)`);
    };
    const r = stepGeneration(this.db, id, e, next, live, now, card, onProven);
    return r.changed && rebound !== undefined ? { ...r, rebound } : r;
  }

  /** The go-live rebind again, for a generation that is `active` (review A5): a pass whose registry read was unmeasured, or
   *  whose rebind was refused, at the step that made it active left its programme on an earlier conversation; each later pass
   *  asks again, in its own transaction. In shadow, where no walk goes live, it is the only ask (the proof is the
   *  conversation's own card read, not the walk mode). Idempotent: a binding already on the registry's conversation reads `none`, and
   *  every move is a compare-and-set on the uuid the policy read. A throw rolls the pass back and answers `null` (logged). */
  retryGoLiveRebind(id: number, registryOf: (sessionId: string) => RegistryReading, now: number): SessionRebind | null {
    try {
      return tx(this.db, () => this.goLiveRebindInTx(id, registryOf, now, (n) => `is live (generation ${n}, asked on a later pass)`));
    } catch (e) {
      console.warn(`ccrc-server: continuity: generation ${id}'s go-live rebind was rolled back: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    }
  }

  /** The go-live rebind's one composition (D-9495, review A1): the generation's lineage (`continuityStore.ts#generationLineageOf`),
   *  the registry's reading, the policy's decision under `proven-generation`, and each move through the one writer. A row that
   *  cannot be read refuses `lineage-unreadable` with a null session; a lineage that cannot be read under a known session is
   *  the policy's to refuse, so a binding it leaves behind is stranded. */
  private goLiveRebindInTx(id: number, registryOf: (sessionId: string) => RegistryReading, now: number,
    what: (n: number | null) => string): SessionRebind {
    const l = timers.generationLineageOf(this.db, id);
    if (l.sessionId === null) {
      const detail = l.lineage.kind === 'unreadable' ? l.lineage.detail : `generation ${id}'s lineage cannot be read`;
      return { session: null, decision: { kind: 'refuse', why: 'lineage-unreadable', detail }, results: [] };
    }
    const reg = registryOf(l.sessionId);
    const proof: RebindProof = { kind: 'proven-generation', lineage: l.lineage,
      registryRow: timers.registryRowOfSession(this.db, l.sessionId, reg.incarnation) };
    return this.rebindSessionInTx(l.sessionId, reg.uuid, proof, RENEWAL_ACTOR,
      `its new conversation ${what(l.n)}`, { generation: id }, now);
  }

  /** The rebind's one composition (D-9495), inside the caller's transaction: the session's live
   *  bindings, the policy's decision over them, and each move through the one writer (`rebindIncarnationInTx`). */
  private rebindSessionInTx(session: string, registry: RegistryUuidRead, proof: RebindProof, actor: lifecycle.ProgrammeActor, why: string,
    cause: Readonly<Record<string, unknown>>, now: number): SessionRebind {
    const decision = decideIncarnationRebind({ session, registry, bound: lifecycle.liveBindingsOfSession(this.db, session), proof });
    const results = decision.kind !== 'rebind' ? [] : decision.moves.map((m) => ({ slug: m.slug,
      result: lifecycle.rebindIncarnationInTx(this.db, { program: m.slug, session, fromUuid: m.fromUuid, toUuid: decision.toUuid, actor, why, cause }, now) }));
    return { session, decision, results };
  }
  /** The sessions among `sessions` that hold a live programme binding (D-9495): the generations lane reads the registry row's
   *  current incarnation for these only, which the go-live rebind's stranding reads (`RegistryReading`). */
  boundSessionsOf(sessions: readonly string[]): string[] { return sessions.filter((s) => lifecycle.liveBindingsOfSession(this.db, s).length > 0); }
  clearShadowWalk(id: number, e: GenExpect, now: number): { changed: boolean } { return clearShadowWalk(this.db, id, e, now); }
  setGenerationDue(id: number, e: GenExpect, due: DueWrite, blind: readonly RenewalTrigger[], c: CursorAdvance | null = null): { changed: boolean } { return setGenerationDue(this.db, id, e, due, blind, c); }
  advanceObserved(id: number, e: GenExpect, o: Observed): { changed: boolean } { return advanceObserved(this.db, id, e, o); }
  setHoldOff(id: number, e: GenExpect): { changed: boolean } { return setHoldOff(this.db, id, e); }
  generationsCursor(lane: string): CursorRead { return generationsCursor(this.db, lane); }
  advanceCursor(c: CursorAdvance): { changed: boolean } { return advanceCursor(this.db, c); }
  /** Overlord §3.3.3 (the card piece, `continuityStore.ts`): the card door's two writers, the generations lane's read of a
   *  generation's card read, and the card's read of declared coordinator intent. */
  insertSnapshot(s: SnapshotInsert): { ok: true; fresh: boolean } | { ok: false } { return insertSnapshot(this.db, s); }
  insertCardRead(r: CardReadInsert): { ok: true; id: number } | { ok: false } { return insertCardRead(this.db, r); }
  cardReadOfStart(startId: number): CardReadRead { return cardReadOfStart(this.db, startId); }
  /** Overlord §3.3.12 (the timers piece, `continuityStore.ts`): one writer per move of `TIMER_TRANSITIONS`, and the reads. */
  insertTimer(row: timers.TimerInsert): { ok: true; id: number } | { ok: false; kind: 'write-failed' } { return timers.insertTimer(this.db, row); }
  cancelTimer(id: number, actor: TimerActor, reason: TimerCancelReason, at: number): { changed: boolean } { return timers.cancelTimer(this.db, id, actor, reason, at); }
  markTimersFired(ids: readonly number[], mailId: number, at: number): { changed: boolean } { return timers.markTimersFired(this.db, ids, mailId, at); }
  pendingTimersOf(setter: string): timers.TimersRead { return timers.pendingTimersOf(this.db, setter); }
  pendingTimers(): timers.TimersRead { return timers.pendingTimers(this.db); }
  timerById(id: number): timers.TimerByIdRead { return timers.timerById(this.db, id); }
  timerHoldFacts(setter: string, firedSince: number): timers.TimerHoldRead { return timers.timerHoldFacts(this.db, setter, firedSince); }
  setsSince(setter: string, since: number): number { return timers.setsSince(this.db, setter, since); }
  purgeTimers(before: number): { removed: number } { return timers.purgeTimers(this.db, before); }
  firedTimersOf(setter: string, stamp: string, since: number): timers.TimersRead { return timers.firedTimersOf(this.db, setter, stamp, since); }
  recordTimerRefusal(r: timers.TimerRefusalCount): { ok: boolean } { return timers.recordTimerRefusal(this.db, r); }
  timerRefusalCounts(sinceDay: string): timers.TimerRefusalCountsRead { return timers.timerRefusalCounts(this.db, sinceDay); }
  purgeTimerRefusals(beforeDay: string): { removed: number } { return timers.purgeTimerRefusals(this.db, beforeDay); }
  /** Overlord §3.3.2 C37 (the notes piece, `continuityStore.ts`): the note door's two writers, append-only, and the reads
   *  the door and the card's gatherer make. */
  appendNote(n: NoteInsert): { ok: true; id: number } | { ok: false; kind: 'superseded' | 'write-failed' } { return appendNote(this.db, n); }
  liveNotes(identity: string): NotesRead { return liveNotes(this.db, identity); }
  noteById(id: number): NoteByIdRead { return noteById(this.db, id); }
  putHandover(h: { generationId: number; note: HandoverNote; dropped: number; at: number }): { ok: true; fresh: boolean; dropped: number } | { ok: false } { return putHandover(this.db, h); }
  handoverBefore(identity: string, liveGenerationId: number): HandoverRead { return handoverBefore(this.db, identity, liveGenerationId); }
  handoverOf(generationId: number): HandoverRead { return handoverOf(this.db, generationId); }
  softRenewalsOf(identity: string, term: number): ReturnType<typeof softRenewalsOf> { return softRenewalsOf(this.db, identity, term); }
  recordSoftRenewal(g: { id: number; identity: string; term: number }, observedMs: number): { ok: boolean } { return recordSoftRenewal(this.db, g, observedMs); }
  /** Overlord §3.3.9 C50, §3.3.11 (the hand-offs piece, `continuityStore.ts`): the Renew now door's request and the lane's read
   *  of it, the prompt route's mark and the lane's quiet of it, and the Setting "when soft renewals happen". */
  insertRenewRequest(r: { sessionId: string; actor: string; at: number; live: boolean }): ReturnType<typeof timers.insertRenewRequest> { return timers.insertRenewRequest(this.db, r); }
  renewRequestsAfter(afterId: number, limit: number, sessionId?: string): timers.RenewRequestsRead { return timers.renewRequestsAfter(this.db, afterId, limit, sessionId); }
  putOperatorMark(programme: string, at: number): { ok: boolean } { return timers.putOperatorMark(this.db, programme, at); }
  operatorMarks(): timers.OperatorMarksRead { return timers.operatorMarks(this.db); }
  advanceMarkQuiet(programme: string, readAt: number, quiet: Observed): { changed: boolean } { return timers.advanceMarkQuiet(this.db, programme, readAt, quiet); }
  renewalModeSetting(): timers.RenewalModeRead { return timers.renewalModeSetting(this.db); }
  setRenewalMode(mode: RenewalMode, at: number): ReturnType<typeof timers.setRenewalMode> { return timers.setRenewalMode(this.db, mode, at); }
  /** Overlord §3.3.2 C37, §3.3.11 H12 (the renewal act, `continuityStore.ts`): the generations lane's checkpoint and renew-call writers, and the reads. */
  putCheckpoint(c: CheckpointInsert): ReturnType<typeof putCheckpoint> { return putCheckpoint(this.db, c); }
  checkpointBefore(identity: string, liveGenerationId: number): CheckpointRead { return checkpointBefore(this.db, identity, liveGenerationId); }
  claimRenewCall(k: RenewCallKey, at: number): ReturnType<typeof claimRenewCall> { return claimRenewCall(this.db, k, at); }
  answerRenewCall(k: RenewCallKey, answer: string): ReturnType<typeof answerRenewCall> { return answerRenewCall(this.db, k, answer); }
  renewCallsOf(generationId: number, episode: number): RenewCallsRead { return renewCallsOf(this.db, generationId, episode); }
  rulingRowsOf(sessionId: string, limit: number): RulingsRead { return rulingRowsOf(this.db, sessionId, limit); }
  /** Overlord §3.3.5 C41 (the probes piece, `continuityStore.ts`): the lane's round writer, the probe door's answer writer, the
   *  card and note GETs' read stamp, and the reads. */
  openRound(r: probes.RoundInsert): ReturnType<typeof probes.openRound> { return probes.openRound(this.db, r); }
  answerRound(roundId: string, sessionId: string, answers: readonly probes.ProbeAnswerWrite[], book: BookState, at: number): ReturnType<typeof probes.answerRound> { return probes.answerRound(this.db, roundId, sessionId, answers, book, at); }
  probeRows(generationId: number): probes.ProbeRowsRead { return probes.probeRows(this.db, generationId); }
  openProbeRound(sessionId: string): probes.ProbeRowsRead { return probes.openProbeRound(this.db, sessionId); }
  probeRoundRows(roundId: string, sessionId: string): probes.ProbeRowsRead { return probes.probeRoundRows(this.db, roundId, sessionId); }
  stampContinuityRead(sessionId: string, door: ContinuityReadDoor, at: number): { ok: boolean } { return probes.stampContinuityRead(this.db, sessionId, door, at); }
  lastContinuityRead(sessionId: string): ReturnType<typeof probes.lastContinuityRead> { return probes.lastContinuityRead(this.db, sessionId); }
  snapshotFacts(id: string): ReturnType<typeof probes.snapshotFacts> { return probes.snapshotFacts(this.db, id); }
  closedSpotProbes(modelClass: string): ReturnType<typeof probes.closedSpotProbes> { return probes.closedSpotProbes(this.db, modelClass); }
  backstopRead(): ReturnType<typeof probes.backstopRead> { return probes.backstopRead(this.db); }
  setBackstop(b: { hour: number; zone: string; at: number }): { ok: boolean } { return probes.setBackstop(this.db, b); }
  /** Renewal readings PR H (§3.6): the account holds' two writers (the generations pass, the operator's door) and two reads. */
  holdAccount(h: { lane: string; startId: number; at: number }): holds.HoldWrite { return holds.holdAccount(this.db, h); }
  clearAccountHold(c: { lane: string; by: string; at: number }): holds.HoldWrite { return holds.clearAccountHold(this.db, c); }
  standingHolds(): holds.StandingHoldsRead { return holds.standingHolds(this.db); }
  accountHolds(): ReturnType<typeof holds.accountHolds> { return holds.accountHolds(this.db); }
  /** Overlord W1, the readiness word: its reads (the rows' one writer, `overlordReadinessStore.ts`, is called by the readiness lane
   *  alone, so the writers have no delegate) and the two generation readers it gathers through. */
  readinessNow(): ReturnType<typeof readiness.readinessNow> { return readiness.readinessNow(this.db); }
  readinessChanges(sinceMs: number, untilMs: number): ReturnType<typeof readiness.readinessChanges> { return readiness.readinessChanges(this.db, sinceMs, untilMs); }
  restartsSince(identity: string, sinceMs: number): ReturnType<typeof probes.restartsSince> { return probes.restartsSince(this.db, identity, sinceMs); }
  liveGenerationOfIdentity(identity: string): ReturnType<typeof probes.liveGenerationOfIdentity> { return probes.liveGenerationOfIdentity(this.db, identity); }
  /** Overlord W1 (the push outbox, `pushOutboxStore.ts`): the sender's moves and the reads. The bound-row writers and the
   *  reach stamp run inside a caller's transaction, so they take the handle and have no delegate. */
  insertUnboundRow(row: { pushId: string; payload: outbox.OutboxPayload; at: number; pushSource?: string }, response?: responses.PushResponseOf): ReturnType<typeof outbox.insertUnboundRow> { return outbox.insertUnboundRow(this.db, row, response); }
  claimOutboxRow(id: number, at: number, response?: responses.PushResponseOf): ReturnType<typeof outbox.claimOutboxRow> { return outbox.claimOutboxRow(this.db, id, at, response); }
  silenceOutboxRow(id: number, why: PushSilentWhy, at: number): ReturnType<typeof outbox.silenceOutboxRow> { return outbox.silenceOutboxRow(this.db, id, why, at); }
  supersededUnbound(id: number): boolean { return outbox.supersededUnbound(this.db, id); }
  markOutboxVerdict(id: number, claimSeq: number, move: outbox.OutboxVerdictMove, at: number): ReturnType<typeof outbox.markOutboxVerdict> { return outbox.markOutboxVerdict(this.db, id, claimSeq, move, at); }
  dueOutboxRows(now: number): outbox.OutboxRead { return outbox.dueOutboxRows(this.db, now); }
  openOutboxRows(): outbox.OutboxRead { return outbox.openOutboxRows(this.db); }
  sealAtBoot(id: number, to: 'unknown' | 'failed', at: number): ReturnType<typeof outbox.sealAtBoot> { return outbox.sealAtBoot(this.db, id, to, at); }
  heldItemsReached(now: number, firstBootAt: number): outbox.ItemsRead { return outbox.heldItemsReached(this.db, now, firstBootAt); }
  purgeOutbox(before: number): { removed: number } { return outbox.purgeOutbox(this.db, before); }
  markFirstBoot(at: number): number { return outbox.markFirstBoot(this.db, at); }
  firstBootAt(): number | null { return outbox.firstBootAt(this.db); }
  reachHeldItem(id: number, pushId: string, why: PushSilentWhy, at: number, stamp?: Parameters<typeof outbox.reachHeldItem>[5]): { changed: boolean } { return outbox.reachHeldItem(this.db, id, pushId, why, at, stamp); }
  /** Overlord W1 (the response record, `responsesStore.ts`): the boot's record and the receipts door's one transaction. The
   *  push row's writers run inside the outbox's transactions, so they take the handle and have no delegate. */
  recordResponseBoot(buildSha: string | null, at: number): ReturnType<typeof responses.recordResponseBoot> { return responses.recordResponseBoot(this.db, buildSha, at); }
  receiveReceipts(receipts: Parameters<typeof responses.receiveReceipts>[1], at: number, verdictOf: Parameters<typeof responses.receiveReceipts>[3]):
    ReturnType<typeof responses.receiveReceipts> { return responses.receiveReceipts(this.db, receipts, at, verdictOf); }
  /** Responses B: the digest lines (inside `claimDigestDay`'s callback, so in its transaction), the lane's reads and seal, the
   *  deleter by time in a transaction of its own, and the handled and retention doors' reads and writes. */
  insertDigestResponses(d: Parameters<typeof responses.insertDigestResponsesInTx>[1]): { readonly inserted: number } { return responses.insertDigestResponsesInTx(this.db, d); }
  openResponseRows(): responses.OpenRowsRead { return responses.openResponseRows(this.db); }
  responseReceipts(id: number): ReturnType<typeof responses.receiptsOf> { return responses.receiptsOf(this.db, id); }
  responseReplacedOn(row: Parameters<typeof responses.replacedOnOf>[1], windowEnd: number): string[] { return responses.replacedOnOf(this.db, row, windowEnd); }
  responseBootsInWindow(after: number, through: number): number { return responses.bootsInWindowOf(this.db, after, through); }
  sealResponse(id: number, d: Parameters<typeof responses.sealResponse>[2], at: number): { readonly changed: boolean } { return responses.sealResponse(this.db, id, d, at); }
  deleteResponsesThrough(at: number): ReturnType<typeof responses.deleteResponsesThrough> { return responses.deleteResponsesThrough(this.db, at); }
  responseRetention(): responses.RetentionRead { return responses.responseRetention(this.db); }
  setResponseRetention(days: number, at: number): { readonly changed: boolean } { return responses.setResponseRetention(this.db, days, at); }
  markResponseHandled(id: number, at: number): ReturnType<typeof responses.markResponseHandled> { return responses.markResponseHandled(this.db, id, at); }
  responsesForRef(ref: Parameters<typeof responses.responsesForRef>[1]): responses.ResponseRowsRead { return responses.responsesForRef(this.db, ref); }

  /** D-6909: the review-cap state of a batch of runs (`reviewCapStore.ts`). */
  reviewCapStates(ids: readonly number[]): Map<number, ReviewCapState> {
    return reviewCapStatesOf(this.db, ids);
  }

  /** D-8125: the operator's lift time and the coordinator's grant for one work run. */
  reviewCapGate(workRunId: number): { liftedAt: number | null; granted: number } {
    return reviewCapGate(this.db, workRunId);
  }

  /** D-6795: record that the cap's ask is raised, once per cap level (`reviewCapStore.ts`). */
  raiseReviewCapAsk(workRunId: number, now: number): boolean {
    return raiseReviewCapAsk(this.db, workRunId, now);
  }

  /** D-8955: the disk cleanup lanes' journal rows since `atMs`, oldest first, at most `limit` (`lifecycleLaneRows.ts`). */
  lifecycleLaneRowsSince(atMs: number, acts: readonly string[], limit: number): LifecycleLaneRow[] {
    return lifecycleLaneRowsSince(this.db, atMs, acts, limit);
  }

  /** D-8125: a coordinator allows three more review rounds (`reviewCapStore.ts`). */
  liftReviewCapByCoordinator(i: Parameters<typeof liftReviewCapByCoordinator>[1]): CoordLiftResult {
    return liftReviewCapByCoordinator(this.db, i);
  }

  /** D-8147: the operator's team key and override for a project (`linkingStore.ts`). */
  setLinking(project: string, w: LinkingWriteBody, by: string, at: number): void {
    setLinking(this.db, project, w, by, at);
  }

  /** D-8147: the sweep's visibility reading for a project (`linkingStore.ts`). */
  recordLinkingReading(project: string, r: ProjectLinkingWire['measured']): void {
    recordReading(this.db, project, r);
  }

  /** D-8147: one project's linking facts; a project with no row reads unmeasured. */
  linkingOf(project: string): ProjectLinkingWire {
    return linkingOf(this.db, project);
  }

  /** D-8147: every stored project's linking facts in one query. */
  linkingAll(): Map<string, ProjectLinkingWire> {
    return linkingAll(this.db);
  }

  /** D-8405: the automatic pass's link of a project's team; false when a key or the operator's decision stands. */
  linkTeamAuto(project: string, link: Parameters<typeof linkTeamAuto>[2], at: number): boolean {
    return linkTeamAuto(this.db, project, link, at);
  }

  /** D-8809: the Overlord's link and the call that records it, in one transaction: the call's id, or null when refused. */
  linkTeamOverlord(project: string, link: Parameters<typeof linkTeamOverlord>[2], call: Parameters<typeof linkTeamOverlord>[3], at: number): number | null { return linkTeamOverlord(this.db, project, link, call, at); }

  /** D-8808: a coordinator's suggested team for a project with no key: written, `team-set` or `no-project`. */
  recordTeamSuggestion(project: string, s: Parameters<typeof recordTeamSuggestion>[2]): ReturnType<typeof recordTeamSuggestion> { return recordTeamSuggestion(this.db, project, s); }

  /** D-8405: the automatic pass's one-tap candidates for a project with no key. */
  recordTeamCandidates(project: string, candidates: Parameters<typeof recordTeamCandidates>[2]): void {
    recordTeamCandidates(this.db, project, candidates);
  }

  /** D-6795: the operator's lift, per work run. Idempotent; false when the run is not a work run on file. */
  liftReviewCap(workRunId: number, now: number): boolean {
    const run = this.db.prepare("SELECT 1 AS x FROM runs WHERE id = ? AND kind = 'work'").get(workRunId);
    if (run === undefined) return false;
    this.db.prepare(
      'INSERT INTO review_cap (workRunId, askedAt, liftedAt) VALUES (?, NULL, ?) '
      + 'ON CONFLICT(workRunId) DO UPDATE SET liftedAt = COALESCE(liftedAt, excluded.liftedAt)',
    ).run(workRunId, now);
    return true;
  }

  /** D-6795: the newest `review-done` mail of a review run naming this work run: its run, the paragraph after the
   *  fingerprint line, and the first artifact (the report's path). Nulls when no review has reported. */
  lastReviewReport(workRunId: number): LastReviewReport {
    const row = this.db.prepare(
      "SELECT m.runId AS runId, m.body AS body, m.artifacts AS artifacts FROM mail m JOIN runs r ON r.id = m.runId "
      + "WHERE r.kind = 'review' AND r.reviews = ? AND m.subject = ? ORDER BY m.id DESC LIMIT 1",
    ).get(workRunId, REVIEW_DONE_SUBJECT) as { runId: number; body: string; artifacts: string } | undefined;
    if (row === undefined) return { reviewRunId: null, summary: null, report: null };
    const nl = row.body.indexOf('\n');
    const text = cutWhole(redactCommand((nl < 0 ? '' : row.body.slice(nl + 1)).trim()), REVIEW_CAP_SUMMARY_MAX);
    let report: string | null = null;
    try {
      const a: unknown = JSON.parse(row.artifacts);
      if (Array.isArray(a) && typeof a[0] === 'string') report = a[0];
    } catch { /* an unreadable list names no report */ }
    return {
      reviewRunId: Number(row.runId),
      summary: text === '' ? null : text,
      report,
    };
  }

  programs(): { slug: string; title: string; state: ProgramState }[] {
    // D-8181: the reserved `linear-sync` row (migration 59) is the sync's own item home, not a programme anyone runs.
    const rows = this.db.prepare('SELECT slug, title, state FROM programs WHERE slug <> ? ORDER BY slug')
      .all(LINEAR_SYNC_PROGRAMME) as { slug: string; title: string; state: string }[];
    // D-8: read through the guard, never a cast — the same rule `run()` below
    // holds for `RunState`.
    return rows.map((r) => ({ slug: r.slug, title: r.title, state: isProgramState(r.state) ? r.state : 'unknown' }));
  }

  /**
   * The project whose repository holds this programme's ledger, spec and plan —
   * or `null` when the row stores none (design §3 F2).
   *
   * TWO CONDITIONS ANSWER NULL and the caller must not fold them: a programme
   * row whose `homeProject` IS NULL, and a slug with no programme row at all.
   * The open route establishes existence first (`programs()`) and only then
   * asks this method, because it records `home-project-backfilled` for the
   * first and nothing for the second. Stated here rather than encoded in the
   * return type, which is a compromise this build wrote down rather than hid.
   */
  programHome(slug: string): string | null {
    const row = this.db.prepare('SELECT homeProject FROM programs WHERE slug = ?')
      .get(slug) as { homeProject: string | null } | undefined;
    return row?.homeProject ?? null;
  }

  /**
   * Backfill a programme's home — and ONLY a backfill (design §3 F2, "first
   * writer wins").
   *
   * `WHERE homeProject IS NULL` is the whole method. A programme's home is a
   * fact it carries forever, and an unconditional UPDATE here would make
   * `home-mismatch` decorative: the route refuses a differing home, and a write
   * that could overwrite one would be a second, quieter path to the same move.
   * The predicate is in SQL rather than in a route branch so it holds for every
   * future caller, not just today's one.
   */
  setProgramHome(slug: string, home: string): void {
    this.db.prepare('UPDATE programs SET homeProject = ? WHERE slug = ? AND homeProject IS NULL')
      .run(home, slug);
  }

  /** `MeasuredRunRow` -> `RunRow`. The one place a raw `runs` row becomes the
   *  typed shape everything else in this class and its callers use — every enum
   *  column goes through its guard here, never a cast, so this is also the
   *  one place that rule could be forgotten for a future column.
   *
   *  It takes a MEASURED row rather than a raw one (D-2545) so that the four
   *  persisted integers cannot arrive here unproven: the proof is a
   *  precondition of the type, not a step a future caller could skip. */
  private hydrateRun(m: MeasuredRunRow, health: RunHealth,
    caps: ReadonlyMap<number, { rounds: number; askedAt: number | null; liftedAt: number | null }>): RunRow {
    const row = m.row;
    const kind = isRunKind(row.kind) ? row.kind : 'unknown';
    return {
      // The four PROVEN integers (D-2545), never `Number(row.…)` here: this
      // method is handed a row whose id, wave, waveOf and reviews have already
      // been measured, precisely so it cannot be the place the proof is
      // forgotten.
      id: m.nums.id, program: row.program, programTitle: row.programTitle,
      // Straight off the `programs` join, on `programTitle`'s idiom: a free-form
      // project name, no vocabulary to read it through. NULL means the programme
      // row stores no home — never a value this build could not read.
      homeProject: row.homeProject,
      wave: m.nums.wave, waveOf: m.nums.waveOf, project: row.project,
      sessionId: row.sessionId, workspace: row.workspace, branch: row.branch,
      state: isRunState(row.state) ? row.state : 'unknown',
      kind,
      reviews: m.nums.reviews,
      // `runs.claimedBy` — TEXT, nullable — read straight through on
      // `sessionId`/`workspace`/`branch`'s idiom two lines up, with no guard
      // of its own: it is a free-form tmux-derived session id, not an enum, so
      // there is no vocabulary to read it through. NULL means no owner was
      // recorded (an older row, a hand-inserted recovery row), never a value
      // this build could not read; `RunSummary.claimedBy` says what a reader
      // does with that.
      claimedBy: row.claimedBy,
      resumed: row.resumed !== 0,
      // A real column (`runs.clearedAt`), read straight through — not a
      // placeholder. `setClearedAt` is Task 9's dispatch route's own write
      // (fix, review finding 28: this comment called that route "Task 9's"
      // as future tense for two fix rounds after it landed and started
      // calling `setClearedAt`) — null still means exactly what it always
      // did for a run that has not resumed-and-cleared: "nothing has
      // cleared anything," never a stand-in for a missing column.
      clearedAt: row.clearedAt,
      // A real column too (`runs.dispatchStartedAt`, migration 5), read
      // straight through on `clearedAt`'s idiom directly above. NULL means no
      // FRESH-SPAWN dispatch has started — which is two named conditions, not
      // one: nobody has dispatched this run, OR every dispatch it has had was a
      // wave N>=2 resume (D-1), which mints no workspace and stamps nothing.
      // Both are stated on `RunSummary.dispatchStartedAt`; neither is ever a
      // stand-in for a column this build could not read.
      dispatchStartedAt: row.dispatchStartedAt,
      openedAt: row.openedAt, dispatchedAt: row.dispatchedAt, closedAt: row.closedAt,
      handoffCommit: row.handoffCommit,
      items: this.itemTally(m.nums.id),
      unreadMail: this.unreadMailCount(m.nums.id, row.sessionId),
      // F7. Passed IN rather than measured here, and that is the whole design:
      // `hydrateRun` runs once per row, and four more per-row reads would cost
      // the board 2,000 more statements on a `?closed=1` load. `runHealth` answers
      // for the whole batch in four (D-1299). A REQUIRED parameter, so a caller
      // cannot forget it and quietly ship a zeroed health object.
      health,
      // Child-reclamation wave 5: NOT composed here. See `RunSummary.childReclaim`:
      // the answer needs the registry's child marker and the sweep's in-memory
      // defer, and this class sees neither. `GET /api/runs` replaces this for
      // every row it ships; every other emitter carries only non-terminal runs,
      // for which the derivation answers null as well.
      childReclaim: null,
      // D-6909: from the batch's one read, passed in on `health`'s idiom and for its reason. REQUIRED, so no caller
      // ships a row whose cap reads as never asked when it was.
      reviewCap: reviewCapStatus(kind, caps.get(m.nums.id)?.rounds ?? 0, caps.get(m.nums.id)),
      prLineage: row.prLineage ? (JSON.parse(row.prLineage) as PrLineageEntry[]) : [],
      // Read straight through, on `homeProject`'s idiom: a free-form project
      // name stamped once at open time (migration 12), never re-derived here.
      // NULL means "not stamped" — an older row, or an open whose registry
      // read came back absent/unlistable — and `RunRow`'s own docstring says
      // this stays off the wire (`toRunSummary` strips it alongside
      // `prLineage`).
      coordProject: row.coordProject,
      // The child's BIRTH (migration 16, child-reclamation spec §5.1, §5.3),
      // read straight through on `coordProject`'s idiom directly above: a
      // server-side measurement, `bindSession`'s one writer of a NON-NULL
      // value, stripped off the wire by `toRunSummary` the same way. NULL
      // means no fresh-spawn bind has ever stamped a birth for the CURRENT
      // occupant of `sessionId` — an unbound run, an adopted spawn
      // (deliberately unplaceable), or a predecessor's birth nulled by a
      // later re-bind.
      sessionBornAt: row.sessionBornAt,
      // The session the birth above was recorded FOR (migration 16), read
      // through on the same idiom. `childBirthOf` refuses to place a birth
      // unless this equals `sessionId` — the guard against a cross-build
      // rollback leaving a stale birth on a row an older build has since
      // rebound (spec §5.3's recycled-slug hazard, extended across a
      // rollback).
      sessionBornFor: row.sessionBornFor,
      closePr: row.closePr,
      // Migration 23's journal (D-5298), read through on the same idiom; 1 is
      // "accepted unattributed", every other value (0, the column default every
      // older row carries) is not. D-5531 reads it in the ask lane.
      unattributed: row.unattributed === 1,
      // Migration 41 (D-8068). The column says a child was asked for or inherited, and the session says one was bound:
      // a spawn that never bound, or a spent run `clearSession` emptied, held no child and has no chip to wait for.
      hadChild: row.hadChild === 1 && row.sessionId !== null,
      // Migration 43 (D-8071): the title the run was opened with, null for a run opened before it.
      runTitle: row.runTitle,
      // Migration 44 (D-8071): who closed the run and why, from the columns `advanceInner` writes beside `closedAt`. A
      // stored word outside the three is no `closedBy`; the detail is the redacted form.
      closedBy: isRunClosedBy(row.closedBy) ? row.closedBy : null,
      closeDetail: row.closeDetail === null ? null : redactCommand(row.closeDetail),
      // Migration 117 (D-6096): present exactly for a run its coordinator took in place, absent for every other.
      ...(row.inPlace === 1 ? { inPlace: true } : {}),
    };
  }

  private unreadMailCount(runId: number, sessionId: string | null): number {
    if (sessionId === null) return 0;
    return (this.db.prepare(
      'SELECT count(*) AS c FROM mail_deliveries d JOIN mail m ON m.id = d.mailId ' +
      'LEFT JOIN runs rr ON rr.id = m.runId ' +
      `WHERE m.runId = ? AND d.toId = ? AND ${OUTSTANDING_OR_ABANDONED_SQL}`,
    ).get(runId, sessionId) as { c: number }).c;
  }

  /** `runHealth` for a batch of rows already read AND MEASURED — the shape
   *  `runs()`/`run()` hold. Keeps the id/coordinator extraction in one place so
   *  the two call sites cannot disagree about which sessions count as
   *  coordinators. `MeasuredRunRow`, not `RunRowDb`: it reads `id`, and with
   *  the id read as TEXT (D-2545) the number does not exist until validation
   *  has run — which is why validation now precedes this call rather than
   *  following it. */
  private healthFor(rows: readonly MeasuredRunRow[]): Map<number, RunHealth> {
    const coords = [...new Set(rows.map((r) => r.row.claimedBy).filter((c): c is string => c !== null))];
    return this.runHealth(rows.map((r) => r.nums.id), coords);
  }

  /**
   * THE ONE COUNT of a run's refused wave-dones — the `mail_rejections` rows
   * `closeRun` writes through `recordRejection` with a `DONE_REFUSAL_CODES`
   * code (the done-authority codes less `lineage-unmeasured`, which is the
   * radar's timing and no refusal, D-7107) — and, riding the same statement,
   * the newest one's code.
   *
   * Private because it is a measurement two PUBLIC surfaces must agree on, not
   * a surface of its own: `runHealth`'s `doneRejects`/`lastRejectCode` (what
   * `GET /api/runs` ships) and `runSignals`' `closeRefusals` (what
   * `GET /api/runs/:id/signals` ships, and what `firstSubmission` is derived
   * from). Those were TWO hand-written `SELECT COUNT(*) … code IN (…)`
   * statements over the same rows (R7-3), which is the shape this file spends
   * its own doctrine on: a later edit to either predicate — an `outcome`
   * filter, a deliberate-cancel exclusion of the kind statement (1) already
   * carries — would have moved one surface and not the other, and
   * `single-definition.test.ts` cannot see it, because it scans for KNOWN
   * fragments, not for a second count of one table. `run-signals.test.ts`
   * holds the two surfaces equal for a run with a refusal, which is the
   * mechanism this comment would otherwise only be requesting.
   *
   * The correlated subquery orders by `at` and then `id`, because
   * `recordRejection` stamps its own `Date.now()` and a retried close can write
   * two rows inside one millisecond.
   *
   * ONE statement, whatever the row count — `runHealth`'s "at most four
   * statements TOTAL" budget is stated in terms of this being one of them.
   * A run with no refusals gets NO entry (the `GROUP BY` emits none); both
   * callers supply their own zero, as they always did.
   */
  private doneRejectCount(runIds: readonly number[]): Map<number, { count: number; lastCode: string | null }> {
    const out = new Map<number, { count: number; lastCode: string | null }>();
    // The caller's guard, here: `placeholders(0)` is an empty `IN ()`, a SQLite
    // syntax error.
    if (runIds.length === 0) return out;
    const ph = placeholders(runIds.length);
    const codes = placeholders(DONE_REFUSAL_CODES.length);
    for (const row of this.db.prepare(
      'SELECT r.runId AS runId, count(*) AS c, ' +
      '(SELECT x.code FROM mail_rejections x WHERE x.runId = r.runId ' +
      `AND x.code IN (${codes}) ORDER BY x.at DESC, x.id DESC LIMIT 1) AS lastCode ` +
      `FROM mail_rejections r WHERE r.runId IN (${ph}) AND r.code IN (${codes}) GROUP BY r.runId`,
    ).all(...DONE_REFUSAL_CODES, ...runIds, ...DONE_REFUSAL_CODES) as unknown as
      { runId: number; c: number; lastCode: string | null }[]) {
      out.set(row.runId, { count: row.c, lastCode: row.lastCode });
    }
    return out;
  }

  /**
   * F7: every health fact for a set of runs, in FOUR statements TOTAL — not four
   * per row.
   *
   * The cost is the design (D-1299). `hydrateRun` already spends two statements per
   * row (`itemTally`, `unreadMailCount`), and `runs({includeClosed:true})` returns
   * every open run — deliberately uncapped — plus up to 500 closed ones. Four naive
   * per-row health reads would make six statements per row: ~3,000 for one board
   * load. This spends AT MOST FOUR in total, whatever the row count.
   *
   * At most, not exactly: statement (4) runs only when some run names a
   * coordinator, so the real count is three or four. The first version of this
   * sentence said "FOUR TOTAL" and issued FIVE whenever a kickoff was actually
   * outstanding — the one case the facet exists for — because it re-read `runs` a
   * second time for `claimedBy`. That read now rides statement (3), which was
   * already selecting from the same table by the same key.
   *
   * EVERY id in `runIds` gets a row, including a run with no mail at all. A caller
   * forced to supply a default for a missing key is where an overloaded null is
   * born, and this method exists to remove those, not to add one.
   *
   * SYNCHRONOUS, like the rest of this class. Reads only; writes nothing.
   */
  runHealth(runIds: readonly number[], coordIds: readonly string[]): Map<number, RunHealth> {
    const out = new Map<number, RunHealth>();
    for (const id of runIds) {
      out.set(id, { mailOutstanding: 0, mailParked: 0, mailParkedLive: 0, mailReplayMax: 0, doneRejects: 0,
                    lastRejectCode: null, briefQueued: null, clearError: null,
                    coordKickoffPendingSince: null });
    }
    // `placeholders` refuses nothing, but an empty `IN ()` is a SQLite syntax
    // error and the guard is the caller's — this method's own, here.
    if (runIds.length === 0) return out;
    const ph = placeholders(runIds.length);

    // (1) outstanding vs parked, and the replay high-water. The deliberate-cancel
    //     exclusion reuses DELIBERATE_CANCEL_ERRORS_SQL rather than respelling the
    //     two literals, because a second copy is how the two lists would come to
    //     disagree — and `single-definition.test.ts`'s "spells the deliberate-cancel
    //     pair ONCE" is what stops one, in both directions: a hand-written SQL list
    //     of the pair anywhere in the four source roots, and a reader that drops the
    //     exclusion instead of copying it.
    //
    //     THAT SENTENCE NAMED A GUARD THAT DID NOT EXIST (D-1319). It shipped one
    //     wave earlier reading "`single-definition.test.ts` forbids the second copy"
    //     while that file had never mentioned this pair; the review measured a
    //     respelled list in this very query passing the whole suite green. The
    //     doctrine is the wave's own — a comment is a request, a red suite is a
    //     mechanism — and it was broken in the wave that restated it.
    for (const row of this.db.prepare(
      'SELECT m.runId AS runId, ' +
      `SUM(CASE WHEN d.state IN ${OUTSTANDING_STATES_SQL} THEN 1 ELSE 0 END) AS outstanding, ` +
      "SUM(CASE WHEN d.state = 'rejected' AND " +
      `COALESCE(d.lastError, '') NOT IN ${DELIBERATE_CANCEL_ERRORS_SQL} ` +
      // D-5914: a revived park is not a message nobody received; its heir carries the count now (`HAS_HEIR_SQL`).
      `AND NOT ${HAS_HEIR_SQL} ` +
      'THEN 1 ELSE 0 END) AS parked, ' +
      // D-5838: outstanding AND parked — alive, waiting on its recipient's box.
      `SUM(CASE WHEN d.state IN ${OUTSTANDING_STATES_SQL} AND d.parkedAt IS NOT NULL THEN 1 ELSE 0 END) AS parkedLive, ` +
      'MAX(d.replayCount) AS replayMax ' +
      'FROM mail_deliveries d JOIN mail m ON m.id = d.mailId ' +
      `WHERE m.runId IN (${ph}) GROUP BY m.runId`,
    ).all(...runIds) as unknown as
      { runId: number; outstanding: number; parked: number; parkedLive: number; replayMax: number | null }[]) {
      const h = out.get(row.runId);
      if (h === undefined) continue;
      out.set(row.runId, { ...h, mailOutstanding: row.outstanding, mailParked: row.parked,
                           mailParkedLive: row.parkedLive,
                           mailReplayMax: row.replayMax ?? 0 });
    }

    // (2) done-claim refusals: how many, and the newest one's code — through
    //     `doneRejectCount` above, which is where the statement itself lives
    //     (R7-3). It is STILL ONE statement, so the budget this method's own
    //     docstring states is unchanged; what moved is the ownership of the
    //     predicate, because `runSignals` counts the very same rows for
    //     `closeRefusals` and used to spell its own.
    for (const [id, rej] of this.doneRejectCount(runIds)) {
      const h = out.get(id);
      if (h === undefined) continue;
      out.set(id, { ...h, doneRejects: rej.count, lastRejectCode: rej.lastCode });
    }

    // (3) what the last committed dispatch decided, straight off the run row.
    //     `briefQueued === null` is carried through as null, never coerced: the
    //     column is nullable precisely so "no dispatch committed" and "queued no
    //     brief" stay two facts (migration 7, D-1298).
    const claimedBy = new Map<number, string>();
    for (const row of this.db.prepare(
      `SELECT id, briefQueued, clearError, claimedBy FROM runs WHERE id IN (${ph})`,
    ).all(...runIds) as unknown as
      { id: number; briefQueued: number | null; clearError: string | null;
        claimedBy: string | null }[]) {
      const h = out.get(row.id);
      if (h === undefined) continue;
      // `claimedBy` rides this pass rather than earning a fifth statement of its
      // own: the first draft re-read it below, which made this method's own
      // "four statements" sentence false exactly when the kickoff facet was
      // doing its job (review finding).
      if (row.claimedBy !== null) claimedBy.set(row.id, row.claimedBy);
      out.set(row.id, { ...h,
        briefQueued: row.briefQueued === null ? null : row.briefQueued !== 0,
        clearError: row.clearError });
    }

    // (4) the un-briefed coordinator: an OUTSTANDING operator kickoff addressed to
    //     a run's `claimedBy`.
    //
    //     `MIN(m.at)` — WHEN IT WAS FIRST SENT, which is what the wire field
    //     promises and the only one of the three available instants that is never
    //     rewritten. The first draft wrote
    //     `MIN(COALESCE(d.ingestedAt, d.deliveredAt, m.at))`, borrowing
    //     `dueDeliveries`' shape, and that made the whole facet DEAD — measured,
    //     not argued. `ingestedAt` is stamped only on an observed
    //     `UserPromptSubmit` edge, so it stays NULL for exactly the population this
    //     fact exists to name (a chair nobody ever sat in); the COALESCE then fell
    //     through to `deliveredAt`, which `markDelivered` re-stamps on EVERY
    //     replay, every `MAIL_REPLAY_MS` (600 000 ms). Against a
    //     `KICKOFF_UNACKED_MS` of 900 000 the reported age topped out at 599 999
    //     and the warning fired ZERO times across 25 replays — then the row parked
    //     at the replay ceiling, left `OUTSTANDING_STATES_SQL`, and the fact went
    //     null forever, indistinguishable from "acked, healthy".
    //
    //     The borrowed idiom was also the wrong precedent: `dueDeliveries` answers
    //     "when may this be sent again", and its own docstring records
    //     `COALESCE(ingestedAt, deliveredAt)` as a review-found defect it was fixed
    //     AWAY from, for freezing the very clock this one needs to keep moving.
    //
    //     "THEN THE ROW PARKED … AND THE FACT WENT NULL FOREVER" — the clause two
    //     paragraphs up, written as part of a DEFEATED first draft — WAS STILL TRUE
    //     OF THE FIX, and the review is what said so (D-1318).
    //     `MIN(m.at)` corrected WHEN the warning starts; it did nothing about the
    //     warning STOPPING. A kickoff nobody ever acked parks at the replay ceiling
    //     (or on a registry-absent recipient), leaves `OUTSTANDING_STATES_SQL`, and
    //     the fact goes null — and null on this field already means "acked" and
    //     "no coordinator", so the one caller renders identical silence for the
    //     wedge, which is the overloaded null this wave forbids. Statement (1)
    //     cannot compensate: a `program-kickoff` carries `m.runId IS NULL` by
    //     construction, so it is not in any run's mail at all and `mailParked`
    //     stays 0. The whole `RunHealth` came back byte-identical to a run nobody
    //     ever mailed.
    //
    //     So the predicate is `OUTSTANDING_OR_ABANDONED_SQL`, which this file
    //     already owns and whose docstring states the principle in the general
    //     case: "A message that was never acked and never acted on does not stop
    //     being a fact worth surfacing just because the lane stopped trying to hand
    //     it over." It brings the `LEFT JOIN runs rr` its `rr.state` arm needs —
    //     INERT here, and provably so rather than incidentally: `m.runId IS NULL`
    //     is in this WHERE clause, so the join matches nothing, `rr.state` is NULL
    //     and `COALESCE(rr.state,'')` is `''`. What the predicate DOES bring is the
    //     deliberate-cancel exclusion, and that arm is live and wanted:
    //     `reclaimProgram` parks the dead coordinator's kickoff with
    //     `MAIL_RECLAIM_CANCELLED_ERROR` and sends a fresh one to the new chair
    //     (D-1143's own worked example), so a reclaimed program must NOT keep
    //     drawing the corpse's wedge.
    if (coordIds.length > 0) {
      const since = new Map<string, number>();
      for (const row of this.db.prepare(
        'SELECT d.toId AS toId, MIN(m.at) AS since ' +
        'FROM mail_deliveries d JOIN mail m ON m.id = d.mailId ' +
        'LEFT JOIN runs rr ON rr.id = m.runId ' +
        "WHERE m.fromId = 'operator' AND m.runId IS NULL AND m.subject = ? " +
        `AND d.toId IN (${placeholders(coordIds.length)}) ` +
        `AND ${OUTSTANDING_OR_ABANDONED_SQL} GROUP BY d.toId`,
      ).all(PROGRAM_KICKOFF_SUBJECT, ...coordIds) as unknown as
        { toId: string; since: number }[]) {
        since.set(row.toId, row.since);
      }
      for (const [id, h] of out) {
        const owner = claimedBy.get(id);
        const at = owner === undefined ? undefined : since.get(owner);
        if (at !== undefined) out.set(id, { ...h, coordKickoffPendingSince: at });
      }
    }
    return out;
  }

  // ── caps ───────────────────────────────────────────────────────────────────

  /** THE RETIRED COLUMN (D-7068, operator ruling 2026-10-26). `coordinator_state` still carries
   *  `maxSessionsPerDay`, the daily dispatch brake's limit: migration 1 created it `NOT NULL` and seeded it, and it
   *  STAYS — no destructive migration drops a column a rollback to an older build would read. Nothing here reads or
   *  writes it any more: `caps()` selects the concurrency cap alone, and `setCaps` updates that column and
   *  `updatedAt`, so the stored daily value keeps whatever it last held and governs nothing. */
  caps(): CoordCaps {
    const row = this.db.prepare(
      'SELECT maxConcurrentWorkers FROM coordinator_state WHERE id = 1',
    ).get() as { maxConcurrentWorkers: number };
    return { maxConcurrentWorkers: row.maxConcurrentWorkers };
  }

  /** D-1169. `at` IS THE CALLER'S NOW, the rule `recordRunEvent` states in full
   *  and `markDispatched` already follows: the caller owns the moment being recorded. `setCaps` was the
   *  lone exception in its own neighbourhood, and the cost was concrete rather
   *  than aesthetic: a fixture that needed to pin a caps timestamp could not.
   *
   *  The clock stays where it already was, in L4 — `routes.ts` reads it INSIDE
   *  `coordMutex.run`, which `dispatch-mutex-gate.test.ts` requires of every
   *  `coord.setCaps` call site. Nothing moves into `caps.ts`, so its purity scan
   *  is untouched; the red that scan warns about is for a DEFAULTED clock
   *  parameter inside `decideCaps`, which this is not. */
  /** D-8920: `mode` is written in the same statement, so this stays the ONE writer of the stored number
   *  and of what it is (`coordinator_state.capMode`, migration 121). `override`: `next` is the operator's number, and it
   *  is the cap. `automatic`: the cap is derived from the fleet host, and `next` is only the number used while the host
   *  is unmeasured. It defaults to `override` because writing a number IS setting one: the route always says which
   *  (`decideCaps`'s `mode`), and the default is what a fixture that sets a cap means. */
  setCaps(next: CoordCaps, at: number = Date.now(), mode: CapMode = 'override'): void {
    this.db.prepare(
      'UPDATE coordinator_state SET maxConcurrentWorkers = ?, capMode = ?, updatedAt = ? WHERE id = 1',
    ).run(next.maxConcurrentWorkers, mode, at);
  }

  /** D-8920: what the stored number is, `coordinator_state.capMode`'s ONE reader. The column's CHECK
   *  holds it to the two words; migration 121 made a row somebody had set `override` and left an untouched seed
   *  `automatic`. Read beside `caps()` by `dispatch.ts#capNow` alone. */
  capMode(): CapMode {
    const row = this.db.prepare('SELECT capMode FROM coordinator_state WHERE id = 1').get() as { capMode: CapMode };
    return row.capMode;
  }

  /** D-1169's read half. `coordinator_state.updatedAt` has been written since
   *  migration 1 and read by NOTHING — `caps()`'s SELECT does not even list the
   *  column. It rides `CoordCapsView`, the read-side shape, rather than
   *  `CoordCaps`, which is the stored value and which wave 6 declined to widen
   *  for good reason: a timestamp is not a cap.
   *
   *  `0` is the seed migration 1 writes, and it is returned as `null` here —
   *  "nobody has ever moved these caps" is a different fact from "they were moved
   *  at the epoch", and the column has no way to say the second. */
  capsUpdatedAt(): number | null {
    const row = this.db.prepare('SELECT updatedAt FROM coordinator_state WHERE id = 1')
      .get() as { updatedAt: number } | undefined;
    return row === undefined || row.updatedAt === 0 ? null : row.updatedAt;
  }

  /**
   * The COUNT, derived. `spec:201` says "rows in `coordinator_state`",
   * and the limits ARE rows there — but a stored counter beside them would be a
   * second copy of what `runs` already knows, and the copy is always the one
   * that drifts (`server/src/limits.ts:34-40` states the same lesson about
   * mirroring `_ws_least_loaded`: "put the authority in one place and let the
   * other predict"). Here there is no second box to predict for, so there is no
   * excuse for a second copy at all.
   *
   * ONE count since D-7068: the rolling 24 h dispatch count, `dispatchedIn24h`, existed only for
   * the daily brake, and nothing else read it, so it is no longer computed. With it went the clock parameter, which
   * only that count's window used: `running` is a property of the runs' states, not of the time of asking.
   */
  capsUsage(): CoordCapsUsage {
    // `dispatchedAt IS NOT NULL` (deviation D-13, found in Task 3 review):
    // a bare "state is not terminal" predicate alone also matched `planned` —
    // the state `openRun` writes and Task 9's `ambiguous-dispatch` refusal
    // deliberately leaves a run in, with no session and no workspace. Three
    // botched dispatches on one program would otherwise pin `running` at the
    // default `maxConcurrentWorkers` forever. In normal dispatch flow
    // `dispatchedAt` is the one column only `markDispatched` ever sets, so it
    // names the runs that actually hold a session rather than every
    // non-terminal state; `reconstruct`'s `working` wave (below) is the one
    // other writer, and for the same reason — it too holds a live session,
    // just one the database lost track of rather than one `markDispatched`
    // just minted.
    //
    // Since design 2026-09-14 §7.1 (as corrected by D-2803) the predicate
    // excludes the IDLE and TERMINAL lists — `state NOT IN idle ∪ terminal`
    // — so a run at `awaiting-review`, `merging` or `closing` stops counting
    // the moment it gets there: the session beneath those states is idle by
    // contract, and an idle worker holding a fleet slot is what blocked
    // wave 6 of account-pools on 2026-09-14 (runs 39/40, 110 h at
    // awaiting-review). D-13's principle is kept and sharpened: this names
    // the runs whose session is WORKING.
    //
    // D-8792 (waiting workers spec 2026-11-19 Part 3): the count is the length of `capsCountedRuns`, the ONE statement
    // that names the counted rows, so the cap reader's waiting subset (`dispatch.ts#capsMeasured`) is taken over exactly
    // these rows and never over a second copy of the predicate.
    return { running: this.capsCountedRuns().length };
  }

  /**
   * D-8792: the rows `capsUsage().running` counts, one per run, with the worker each names, oldest first. The ONE
   * statement of the cap's counted-row predicate: `capsUsage` counts these rows, and the cap reader
   * (`dispatch.ts#capsMeasured`) reads which of them have a worker measured waiting. A `planned` row and a row whose
   * `dispatchedAt` is null are not here.
   */
  capsCountedRuns(): readonly CapsCountedRun[] {
    return this.db.prepare(
      `SELECT id AS runId, sessionId FROM runs WHERE dispatchedAt IS NOT NULL AND state NOT IN ${INACTIVE_RUN_STATES_SQL} ORDER BY id`,
    ).all() as unknown as CapsCountedRun[];
  }

  // ── the admission wait (D-6095) ───────────────────────────────────────────

  /** A refusal by the concurrency cap, stamped on the run (inside the coordination serialiser): `admissionWaitSince` keeps
   *  the OLDEST refusal (set only while null), `lastRefusedAt` always moves to `at`. Only a run still waiting (`planned`,
   *  or parked in another idle state) takes a stamp. */
  stampAdmissionWait(runId: number, at: number): void {
    this.db.prepare(
      `UPDATE runs SET admissionWaitSince = COALESCE(admissionWaitSince, ?), lastRefusedAt = ? WHERE id = ? AND state IN ${IDLE_RUN_STATES_SQL}`,
    ).run(at, at, runId);
  }

  /** The `admissionWake` lane's mail for the run's newest refusal went out (or was already out): the only writer of
   *  `admissionWokenAt`. A run with no stamp is left alone. */
  markAdmissionWoken(runId: number, at: number): boolean {
    const r = this.db.prepare('UPDATE runs SET admissionWokenAt = ? WHERE id = ? AND admissionWaitSince IS NOT NULL').run(at, runId);
    return Number(r.changes) === 1;
  }

  /** All three columns to NULL. Called by `advanceInner` for every state move, so a dispatch, a send-back that proceeds, a
   *  close and an abandon each end the wait. */
  clearAdmissionWait(runId: number): void {
    this.db.prepare(
      'UPDATE runs SET admissionWaitSince = NULL, lastRefusedAt = NULL, admissionWokenAt = NULL WHERE id = ? AND admissionWaitSince IS NOT NULL',
    ).run(runId);
  }

  /** The runs waiting on the cap, oldest refusal first: stamped, still `planned` or parked in an idle state (`sendBack`: a
   *  refused send-back, not a refused dispatch), with a claimant, and ELIGIBLE: never woken, or refused again since the
   *  wake (`lastRefusedAt` newer than `admissionWokenAt`). */
  admissionWaiters(): { runId: number; program: string; claimedBy: string; since: number; lastRefusedAt: number; sendBack: boolean }[] {
    const rows = this.db.prepare(
      `SELECT id AS runId, program, claimedBy, admissionWaitSince AS since, lastRefusedAt, state FROM runs
       WHERE admissionWaitSince IS NOT NULL AND lastRefusedAt IS NOT NULL AND state IN ${IDLE_RUN_STATES_SQL}
         AND claimedBy <> '' AND (admissionWokenAt IS NULL OR admissionWokenAt < lastRefusedAt)
       ORDER BY admissionWaitSince, id`,
    ).all() as { runId: number; program: string; claimedBy: string; since: number; lastRefusedAt: number; state: string }[];
    return rows.map((r) => ({ runId: r.runId, program: r.program, claimedBy: r.claimedBy, since: r.since, lastRefusedAt: r.lastRefusedAt, sendBack: r.state !== 'planned' }));
  }

  /** The adaptive cap's demand (collaboration spec 2026-12-01 §5.2): whether any run still waits on the cap, stamped and
   *  parked in an idle state, woken or not (a woken coordinator that has not dispatched yet still waits). Wider than
   *  `admissionWaiters`, which leaves out a run already woken. Read by `adaptiveCapLane.ts` alone. */
  admissionDemand(): boolean {
    return this.db.prepare(
      `SELECT 1 AS one FROM runs WHERE admissionWaitSince IS NOT NULL AND state IN ${IDLE_RUN_STATES_SQL} LIMIT 1`,
    ).get() !== undefined;
  }

  // ── the adaptive cap's row (collaboration spec 2026-12-01 §5.3) ───────────

  /** `adaptive_cap_state`, read: the one row, `absent` (the cap has never moved: it is at the ceiling), or `unreadable`
   *  with a detail, never a throw. A row holding a value its writer never writes (a count below 1, a move or signal word
   *  this build does not know) is `unreadable`, and its reader (`adaptiveCap.ts#adaptiveInForce`) answers the ceiling. */
  adaptiveCapRead(): AdaptiveCapRead {
    try {
      const r = this.db.prepare(
        'SELECT effective, ceiling, movedAt, move, signals, lastLowerAt, lastRaiseAt FROM adaptive_cap_state WHERE id = 1',
      ).get() as Record<string, unknown> | undefined;
      if (r === undefined) return { kind: 'absent' };
      const int = (v: unknown, min: number): number | null => {
        const n = typeof v === 'number' || typeof v === 'bigint' ? Number(v) : NaN;
        return Number.isSafeInteger(n) && n >= min ? n : null;
      };
      const stamp = (v: unknown): number | null | undefined => (v === null ? null : int(v, 0) ?? undefined);
      const effective = int(r['effective'], 1), ceiling = int(r['ceiling'], 1), movedAt = int(r['movedAt'], 0);
      const lastLowerAt = stamp(r['lastLowerAt']), lastRaiseAt = stamp(r['lastRaiseAt']);
      const move = r['move'], text = r['signals'];
      const words: unknown[] | null = typeof text === 'string' ? (text === '' ? [] : text.split(',')) : null;
      if (effective === null || ceiling === null || movedAt === null || lastLowerAt === undefined || lastRaiseAt === undefined
        || !isCapAdaptiveMove(move) || words === null || !words.every(isCapSignal)) {
        return { kind: 'unreadable', detail: 'adaptive_cap_state holds a value its writer never writes' };
      }
      return { kind: 'row', row: { effective, ceiling, movedAt, move, signals: words as CapSignal[], lastLowerAt, lastRaiseAt } };
    } catch (err) {
      return { kind: 'unreadable', detail: err instanceof Error ? err.message : String(err) };
    }
  }

  /** THE ONE WRITER of `adaptive_cap_state`: an upsert of the one row, in one statement. Its one caller is the adaptive
   *  cap lane (`adaptiveCapLane.ts`), whenever a step changed the row (a move, a hold that brought the ceiling up to date,
   *  or a hold that re-stamped a row stamped in the future to now); `adaptive-cap-store` pins the one SQL writer and
   *  `adaptive-cap-lane` the one caller. */
  setAdaptiveCap(row: AdaptiveState): void {
    this.db.prepare(
      'INSERT INTO adaptive_cap_state (id, effective, ceiling, movedAt, move, signals, lastLowerAt, lastRaiseAt) '
      + 'VALUES (1, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET effective = excluded.effective, '
      + 'ceiling = excluded.ceiling, movedAt = excluded.movedAt, move = excluded.move, signals = excluded.signals, '
      + 'lastLowerAt = excluded.lastLowerAt, lastRaiseAt = excluded.lastRaiseAt',
    ).run(row.effective, row.ceiling, row.movedAt, row.move, row.signals.join(','), row.lastLowerAt, row.lastRaiseAt);
  }

  // ── the automatic roll's setting (D-7453) ─────────────────────────────────

  /** The "Roll idle sessions" row as read: a row, no row, or a read that failed, never one `null`. Nothing is decided
   *  here: `rollTargetsOf` (L1, `coord/rollTarget.ts`) decides what the stored word means. `seeded` (D-8276): the row's
   *  `updatedAt` is still the migration seed's 0, so no operator has written it (every write stamps its own time). */
  rollSettings(): RollSettingsRead {
    try {
      const r = this.db.prepare('SELECT targets, updatedAt FROM roll_settings WHERE id = 1').get() as { targets: unknown; updatedAt: unknown } | undefined;
      return r === undefined ? { kind: 'absent' } : { kind: 'row', targets: r.targets, seeded: r.updatedAt === 0 };
    } catch (err) {
      return { kind: 'unreadable', detail: err instanceof Error ? err.message : String(err) };
    }
  }

  /** The one writer of `roll_settings`, in one `tx()`: the row before, then the write (an insert for a lost row), then
   *  the row after. It validates nothing: the route has narrowed `targets`. A write that changes nothing runs no
   *  `UPDATE`, so `updatedAt` stays, except over the untouched seed (D-8276), which the write stamps: the seed reads as
   *  the default, so writing its own word is a change the operator made. */
  setRollTargets(targets: ClaudeRollTargets, at: number): { before: RollSettingsRead; after: RollSettingsRead } {
    return tx(this.db, () => {
      const before = this.rollSettings();
      if (before.kind === 'unreadable') throw new Error(`roll settings unreadable inside the write: ${before.detail}`);
      if (before.kind === 'absent') {
        this.db.prepare('INSERT INTO roll_settings (id, targets, updatedAt) VALUES (1, ?, ?)').run(targets, at);
      } else if (before.targets !== targets || before.seeded) {
        this.db.prepare('UPDATE roll_settings SET targets = ?, updatedAt = ? WHERE id = 1').run(targets, at);
      }
      return { before, after: this.rollSettings() };
    });
  }

  // ── auto memory for plain sessions (Overlord W1a, launch profiles PR B; spec §3.3.7 H14) ──────────────

  /** The row as read: a row, no row, or a read that failed. Nothing is decided here: `plainAutoMemoryOf` (L1,
   *  `continuity/profileFor.ts`) decides what the stored word means. */
  plainAutoMemorySettings(): PlainAutoMemoryRead {
    try {
      const r = this.db.prepare('SELECT choice FROM plain_memory_settings WHERE id = 1').get() as { choice: unknown } | undefined;
      return r === undefined ? { kind: 'absent' } : { kind: 'row', choice: r.choice };
    } catch (err) {
      return { kind: 'unreadable', detail: err instanceof Error ? err.message : String(err) };
    }
  }

  /** The one writer of `plain_memory_settings`, in one `tx()`: the row before, then the write (an insert for a lost row),
   *  then the row after. It validates nothing: the route has narrowed `choice`. A write that changes nothing runs no
   *  `UPDATE`, so `updatedAt` stays. */
  setPlainAutoMemory(choice: PlainAutoMemoryChoice, at: number): { before: PlainAutoMemoryRead; after: PlainAutoMemoryRead } {
    return tx(this.db, () => {
      const before = this.plainAutoMemorySettings();
      if (before.kind === 'unreadable') throw new Error(`plain auto memory setting unreadable inside the write: ${before.detail}`);
      if (before.kind === 'absent') {
        this.db.prepare('INSERT INTO plain_memory_settings (id, choice, updatedAt) VALUES (1, ?, ?)').run(choice, at);
      } else if (before.choice !== choice) {
        this.db.prepare('UPDATE plain_memory_settings SET choice = ?, updatedAt = ? WHERE id = 1').run(choice, at);
      }
      return { before, after: this.plainAutoMemorySettings() };
    });
  }

  // ── the operator's character choice (the Overlord face plan, Task 6) ─────

  /** The chosen character. A word `isCharacter` refuses (a newer build's) or a lost row reads `DEFAULT_CHARACTER`, and
   *  so does the seeded row nobody chose (`updatedAt` 0): the seed's word is the default of its day, not a choice, so a
   *  new default reaches only someone who never chose (the rebrand to Overlord, design 2026-11-29 §2.3). */
  faceSettings(): { character: Character; updatedAt: number } {
    const r = this.db.prepare('SELECT character, updatedAt FROM face_settings WHERE id = 1').get() as
      { character: unknown; updatedAt: unknown } | undefined;
    if (r === undefined) return { character: DEFAULT_CHARACTER, updatedAt: 0 };
    const updatedAt = Number(r.updatedAt);
    if (updatedAt === 0 || !isCharacter(r.character)) return { character: DEFAULT_CHARACTER, updatedAt };
    return { character: r.character, updatedAt };
  }

  /** The one writer of `face_settings`; it validates nothing: the route has narrowed `c`. An upsert, so a lost row returns. */
  setFaceCharacter(c: Character, at: number): void {
    this.db.prepare('INSERT INTO face_settings (id, character, updatedAt) VALUES (1, ?, ?) ' +
      'ON CONFLICT(id) DO UPDATE SET character = excluded.character, updatedAt = excluded.updatedAt').run(c, at);
  }

  // ── the character's name (delegated rulings design 2026-12-02 section 4.4; plan `2026-12-03-dr-naming.md` Task 2) ──

  /** The saved names and the one-time card's end. `names` holds one key per named character: a row whose character
   *  `isCharacter` refuses (a newer build's) or whose name `parseCharacterName` no longer accepts reads as never named.
   *  `nameCardEnded` is true once the card's Save or "Not now" was recorded, whatever happened to the name since. */
  faceNames(): { names: FaceNames; nameCardEnded: boolean } {
    const names: FaceNames = {};
    const rows = this.db.prepare('SELECT character, name FROM face_names').all() as { character: unknown; name: unknown }[];
    for (const r of rows) {
      const parsed = parseCharacterName(r.name);
      if (isCharacter(r.character) && parsed.kind === 'name') names[r.character] = parsed.value;
    }
    const s = this.db.prepare('SELECT nameCardEndedAt FROM face_settings WHERE id = 1').get() as
      { nameCardEndedAt: unknown } | undefined;
    return { names, nameCardEnded: s !== undefined && s.nameCardEndedAt !== null };
  }

  /** The one writer of `face_names`; it validates nothing: the face door's decider has parsed the value. A `clear` deletes
   *  the row, so a cleared name reads as never named. Called inside `writeFace`'s transaction. */
  setFaceName(c: Character, parsed: ParsedCharacterName & { kind: 'name' | 'clear' }, actor: string, at: number): void {
    if (parsed.kind === 'clear') {
      this.db.prepare('DELETE FROM face_names WHERE character = ?').run(c);
      return;
    }
    this.db.prepare('INSERT INTO face_names (character, name, updatedAt, actor) VALUES (?, ?, ?, ?) ' +
      'ON CONFLICT(character) DO UPDATE SET name = excluded.name, updatedAt = excluded.updatedAt, actor = excluded.actor')
      .run(c, parsed.value, at, actor);
  }

  /** The one writer of `face_settings.nameCardEndedAt`: the first stamp stands (`COALESCE`), so the card never returns. A
   *  lost row is put back with the default's seed word and `updatedAt` 0, which reads as never chosen. */
  endNameCard(at: number): void {
    this.db.prepare("INSERT INTO face_settings (id, character, updatedAt, nameCardEndedAt) VALUES (1, 'orb', 0, ?) " +
      'ON CONFLICT(id) DO UPDATE SET nameCardEndedAt = COALESCE(face_settings.nameCardEndedAt, excluded.nameCardEndedAt)').run(at);
  }

  /** One `POST /api/face`, decided by `face/faceBody.ts#decideFacePost`, written in one transaction: the character, the
   *  name, the card's end and a pool name's used mark (the name pool, delegated rulings PR 13), each only when the decision
   *  carries it. A `poolUsed` row the pool does not hold unused, for that character under `poolGeneration` (the private-name
   *  list's generation in force; `'unreadable'`, the default, while the list cannot be read, so no mark lands), rolls the whole
   *  body back and answers `unknown-pool-name`. */
  writeFace(change: FaceChange, actor: string, at: number, poolGeneration: number | 'unreadable' = 'unreadable'):
    { ok: true } | { ok: false; error: 'unknown-pool-name' } {
    const unknownPoolName = new Error('unknown-pool-name');
    try {
      tx(this.db, () => {
        if (change.poolUsed !== undefined) {
          const { id, character } = change.poolUsed;
          if (poolGeneration === 'unreadable'
            || !namePool.writeNamePoolInTx(this.db, { op: 'mark-used', id, character, generation: poolGeneration, at }).ok) {
            throw unknownPoolName;
          }
        }
        if (change.character !== undefined) this.setFaceCharacter(change.character, at);
        if (change.name !== undefined) this.setFaceName(change.name.character, change.name.parsed, actor, at);
        if (change.nameCard === 'ended') this.endNameCard(at);
      });
    } catch (err) {
      if (err === unknownPoolName) return { ok: false, error: 'unknown-pool-name' };
      throw err;
    }
    return { ok: true };
  }

  // ── the name pool (delegated rulings PR 13; `coord/namePoolStore.ts`, whose functions own the SQL) ──

  /** The pool's one writer, one transaction per op. */
  writeNamePool(op: namePool.NamePoolOp): namePool.NamePoolWrite { return namePool.writeNamePool(this.db, op); }
  /** One ask by its id, or null. */
  namePoolAsk(askId: number): PoolAskRow | null { return namePool.namePoolAsk(this.db, askId); }
  /** Every open ask, oldest first. */
  namePoolOpenAsks(): { askId: number; character: Character; askedAt: number }[] { return namePool.namePoolOpenAsks(this.db); }
  /** When the character's newest batch was answered, or null. */
  namePoolLastAnswer(c: Character): number | null { return namePool.namePoolLastAnswer(this.db, c); }
  /** Every name the character's pool has held, used or not. */
  namePoolHeld(c: Character): { joined: string; folded: string }[] { return namePool.namePoolHeld(this.db, c); }
  /** The character's unused rows, with the generation each was checked under. */
  namePoolUnused(c: Character): PoolServedRow[] { return namePool.namePoolUnused(this.db, c); }

  // ── the trusted set of Claude Code builds (D-8289) ─────────────────────────

  /** Every `claude_builds` row, newest build first (`coord/claudeBuildsStore.ts`). Throws when the table cannot be read. */
  claudeBuilds(): ClaudeBuildRecord[] { return builds.claudeBuildRecords(this.db); }
  /** C57's history of limits (`coord/limitSamplesStore.ts`): the sampler's insert and prune, and the runway's read. */
  insertLimitSamples(rows: readonly LimitSample[], sampledAt: number): number { return limitSamples.insertLimitSamples(this.db, rows, sampledAt); }
  pruneLimitSamples(beforeS: number): number { return limitSamples.pruneLimitSamples(this.db, beforeS); }
  limitSamplesSince(accounts: readonly string[], sinceS: number): LimitSample[] { return limitSamples.limitSamplesSince(this.db, accounts, sinceS); }
  /** The produced clock's tip row (`coord/runTipStore.ts`, collaboration 6.1 A): notes the tip a sweep measured and answers
   *  when it was first seen. Throws when the table cannot be written. */
  noteRunTip(runId: number, tip: string, now: number): { changed: boolean; seenAt: number } { return runTip.noteRunTip(this.db, runId, tip, now); }
  /** One `queued` row per build that has none; answers the builds recorded. */
  noteClaudeBuildsSeen(seen: readonly string[], now: number): string[] { return builds.noteClaudeBuildsSeen(this.db, seen, now); }
  /** The queue tried a `queued` build: a job went out, or why none could. */
  markClaudeBuildAttempt(build: string, now: number, tried: BuildCaptureTry): boolean { return builds.markClaudeBuildAttempt(this.db, build, now, tried); }
  /** A capture's verdict, on a `queued` row only. */
  recordClaudeBuildVerdict(r: BuildCaptureResult, now: number): boolean { return builds.recordClaudeBuildVerdict(this.db, r, now); }
  /** The operator's **Capture again** on a failed build. */
  requeueClaudeBuild(build: string, opts?: builds.ClaudeBuildRequeueOptions): builds.ClaudeBuildRequeue { return builds.requeueClaudeBuild(this.db, build, opts); }

  // ── the paste delivery recipe's results (Desktop polish wave 178; `coord/claudeBuildDeliveriesStore.ts`) ──

  /** Every `claude_build_deliveries` row, newest build first, by part. Throws when the table cannot be read. */
  claudeBuildDeliveries(): DeliveryRow[] { return deliveries.claudeBuildDeliveries(this.db); }
  /** The capture lane tried one part: a job went out, or why none could. Never touches `claude_builds`. */
  markDeliveryAttempt(build: string, part: number, now: number, tried: 'sent' | DeliveryNotSent): boolean { return deliveries.markDeliveryAttempt(this.db, build, part, now, tried); }
  /** One part's current result (the caller has judged it current), replacing an older version's. */
  recordDelivery(r: DeliveryCaptureResult, now: number): boolean { return deliveries.recordDelivery(this.db, r, now); }

  // ── the box frames recipe's results (Desktop polish wave 187; `coord/claudeBuildFramesStore.ts`) ──

  /** Every `claude_build_frames` row, newest build first, by part. Throws when the table cannot be read. */
  claudeBuildFrames(): FramesRow[] { return framesStore.claudeBuildFrames(this.db); }
  /** The capture lane tried one frames part: a job went out, or why none could. */
  markFramesAttempt(build: string, part: number, now: number, tried: 'sent' | DeliveryNotSent): boolean { return framesStore.markFramesAttempt(this.db, build, part, now, tried); }
  /** One part's current result with the receiver's word and its shape (wave 198), and the texts of `drop` set aside, in one
   *  savepoint. */
  recordFrames(r: FramesCaptureResult, checked: 'clear' | FramesRefusal, now: number, drop: readonly string[], shape: FramesStoredShape | null): boolean {
    return framesStore.recordFrames(this.db, r, checked, now, drop, shape);
  }
  /** The status read's text-free rows of `builds` only, with their shapes (wave 198). Throws when the table cannot be read. */
  claudeBuildFrameShapes(builds: readonly string[]): FramesShapeRow[] { return framesStore.claudeBuildFrameShapes(this.db, builds); }

  // ── stall watch settings (design 2026-10-05 §8, §11) ───────────────────────

  /** The settings row, every value as read: a row, no row, or a read that failed, three words and never one `null`.
   *  The statement is prepared AND run inside the `try`, so a missing table or a driver throw is `unreadable` with the
   *  driver's detail, never a throw. `setReadBigInts(true)`: without it an oversize INTEGER makes `.get()` throw
   *  `ERR_OUT_OF_RANGE`, so one bad field would cost every field's own state; with it, that field arrives as a `bigint`
   *  and only it parses unreadable (measured on node 22.13.0 and 24.14.1). Nothing is decided here:
   *  `parseStallSettings` (L1) decides what each value means, `updatedAt` included. */
  stallSettings(): StallSettingsRead {
    try {
      const st = this.db.prepare('SELECT level, quietMs, updatedAt FROM stall_settings WHERE id = 1');
      st.setReadBigInts(true);
      const r = st.get() as { level: unknown; quietMs: unknown; updatedAt: unknown } | undefined;
      return r === undefined ? { kind: 'absent' } : { kind: 'row', row: { level: r.level, quietMs: r.quietMs, updatedAt: r.updatedAt } };
    } catch (err) {
      return { kind: 'unreadable', detail: err instanceof Error ? err.message : String(err) };
    }
  }

  /** The settings write, in ONE `tx()`: read, compare, write, read again. It validates nothing; the route has decided
   *  (the `setCaps` division of labour).
   *  - A read that is itself unreadable takes neither arm: the store cannot tell an insert from an update, so it
   *    THROWS inside the `tx()`, which rolls back. The route refuses on its own unreadable read first; this is the
   *    second guard.
   *  - It writes only over the row the route measured: a read that differs from `expected` (another kind, or any of a
   *    row's three values as read, `updatedAt` included, since a hand edit need not move it) writes nothing and answers
   *    `conflict` with the read it found (departure `server-decides-the-confirm` (D-4033)).
   *  - A lost row takes the insert arm: `STALL_SETTINGS_SEED`, overridden only by the named fields.
   *  - A patch that changes nothing in a stored row (`stallPatchIsNoOp`, after the `bigint` conversion) runs no
   *    `UPDATE`, so `updatedAt` stays and `before` is `after` (departure `no-op-write-records-no-feed-event` (D-4031)).
   *  - Otherwise the update arm sets only the named fields and `updatedAt`, so a quiet-only write keeps a stored level
   *    as it is, an unreadable one included.
   *  `stallSettingsAfter` (L1) is the projection of these arms; `stall-settings-store.test.ts` pins that they agree. */
  setStallSettings(patch: StallSettingsPatch, at: number, expected: StallSettingsRead): StallSettingsWrite {
    return tx(this.db, () => {
      const before = this.stallSettings();
      if (before.kind === 'unreadable') throw new Error(`stall settings unreadable inside the write: ${before.detail}`);
      if (!sameStallSettingsRead(before, expected)) return { kind: 'conflict', before };
      const quietMs = (q: NonNullable<StallSettingsPatch['quiet']>): number | null => (q.kind === 'default' ? null : q.ms);
      if (before.kind === 'absent') {
        this.db.prepare('INSERT INTO stall_settings (id, level, quietMs, updatedAt) VALUES (1, ?, ?, ?)').run(
          patch.level ?? STALL_SETTINGS_SEED.level,
          patch.quiet === undefined ? STALL_SETTINGS_SEED.quietMs : quietMs(patch.quiet),
          at,
        );
      } else if (stallPatchIsNoOp(before.row, patch)) {
        return { kind: 'written', before, after: before };
      } else {
        const sets: string[] = [];
        const binds: (string | number | null)[] = [];
        if (patch.level !== undefined) { sets.push('level = ?'); binds.push(patch.level); }
        if (patch.quiet !== undefined) { sets.push('quietMs = ?'); binds.push(quietMs(patch.quiet)); }
        sets.push('updatedAt = ?');
        binds.push(at);
        this.db.prepare(`UPDATE stall_settings SET ${sets.join(', ')} WHERE id = 1`).run(...binds);
      }
      return { kind: 'written', before, after: this.stallSettings() };
    });
  }

  // ── the dead-dispatch act's switch and candidates (D-7319) ─────────────────────────────────────────────────
  /** `dispatch_abandon_settings` (migration 33), read: the row's raw choice and write time, `absent` for a lost row, or
   *  `unreadable` with the driver's detail. `stallSettings()`'s shape: prepared and run inside the `try`, never a throw.
   *  Nothing is decided here: only an exact `on` arms the act, and `isDispatchAbandonChoice` says so at the reader. */
  dispatchAbandonSetting(): DispatchAbandonRead {
    try {
      const r = this.db.prepare('SELECT choice, CAST(updatedAt AS TEXT) AS updatedText FROM dispatch_abandon_settings WHERE id = 1')
        .get() as { choice: unknown; updatedText: unknown } | undefined;
      if (r === undefined) return { kind: 'absent' };
      const at = typeof r.updatedText === 'string' ? Number(r.updatedText) : NaN;
      return { kind: 'row', choice: r.choice, updatedAt: Number.isSafeInteger(at) ? at : null };
    } catch (err) {
      return { kind: 'unreadable', detail: err instanceof Error ? err.message : String(err) };
    }
  }

  /** The switch's one writer, called only by `POST /api/coord/dispatch-abandon`: an upsert of the one row, in one
   *  statement, then the read back. The route has validated `choice`. */
  setDispatchAbandon(choice: DispatchAbandonChoice, at: number): DispatchAbandonRead {
    this.db.prepare(
      'INSERT INTO dispatch_abandon_settings (id, choice, updatedAt) VALUES (1, ?, ?) ' +
      'ON CONFLICT(id) DO UPDATE SET choice = excluded.choice, updatedAt = excluded.updatedAt',
    ).run(choice, at);
    return this.dispatchAbandonSetting();
  }

  // ── the Shadow lanes card's rows (D-8274; spec 2026-10-28 R-6) ────────────────────────────────────────────────
  /** `lane_arm_settings` (migration 56), read: one lane's raw choice, write time and import columns, `absent` for a lost
   *  row, or `unreadable` with the driver's detail. `dispatchAbandonSetting()`'s shape: never a throw. Nothing is decided
   *  here: only an exact `live` arms a lane, and `laneArmRowViewOf` says so at the reader. */
  laneArmSetting(lane: LaneArmLane): LaneArmRead {
    try {
      const r = this.db.prepare('SELECT choice, CAST(updatedAt AS TEXT) AS updatedText, CAST(importedAt AS TEXT) AS importedText, imported '
        + 'FROM lane_arm_settings WHERE lane = ?')
        .get(lane) as { choice: unknown; updatedText: unknown; importedText: unknown; imported: unknown } | undefined;
      if (r === undefined) return { kind: 'absent' };
      const num = (v: unknown): number | null => {
        const n = typeof v === 'string' ? Number(v) : NaN;
        return Number.isSafeInteger(n) ? n : null;
      };
      return { kind: 'row', choice: r.choice, updatedAt: num(r.updatedText), importedAt: num(r.importedText), imported: r.imported };
    } catch (err) {
      return { kind: 'unreadable', detail: err instanceof Error ? err.message : String(err) };
    }
  }

  /** A row's one choice writer: an upsert of the lane's row, in one statement, then the read back. Its callers are
   *  `POST /api/coord/lane-arm`, the replay quiz's Live door, and the start lane's arm under the consent
   *  (`armLaneUnderConsent`, through `overlordAutoStartStore.ts#armLaneUnderConsentInTx`); each has validated `lane` and
   *  `choice`. The import columns are left as they are. */
  setLaneArm(lane: LaneArmLane, choice: LaneArmChoice, at: number): LaneArmRead {
    this.db.prepare(
      'INSERT INTO lane_arm_settings (lane, choice, updatedAt) VALUES (?, ?, ?) '
      + 'ON CONFLICT(lane) DO UPDATE SET choice = excluded.choice, updatedAt = excluded.updatedAt',
    ).run(lane, choice, at);
    return this.laneArmSetting(lane);
  }

  /** THE ONE-TIME IMPORT of a lane's retired marker (R-6), called only by the watcher with a registry listing it measured:
   *  in one transaction, the row is read, `decideLaneArmImport` decides, and the import columns (and, for a never-written
   *  row whose marker stood, the choice) are written. Answers what it recorded, or null when there was nothing to do (the
   *  import already ran, or there is no row). A throw propagates; the watcher logs it and tries again on a later pass. */
  importLaneArmMarker(lane: LaneArmLane, stood: boolean, at: number): LaneArmImport | null {
    return tx(this.db, () => {
      const decided = decideLaneArmImport(this.laneArmSetting(lane), stood);
      if (decided === null) return null;
      if (decided.setLive) {
        this.db.prepare("UPDATE lane_arm_settings SET choice = 'live', updatedAt = ?, importedAt = ?, imported = ? WHERE lane = ?")
          .run(at, at, decided.result, lane);
      } else {
        this.db.prepare('UPDATE lane_arm_settings SET importedAt = ?, imported = ? WHERE lane = ?').run(at, decided.result, lane);
      }
      return decided.result;
    });
  }

  /** The act's candidates (D-7319): every `planned` run with no session whose dispatch stamp is at or before
   *  `startedAtOrBefore`, oldest stamp first. D-8126: also a planned run with no session whose newest `run_events` row at
   *  or after its stamp begins `DISPATCH_ORPHANED_EVENT` (the dispatch said a spawn may exist that no run owns), whatever
   *  the stamp: a later re-dispatch restamps, which puts the older event before the stamp and hides it. Ids only: the
   *  executor reads each run whole (`run(id)`) and decides on it, so this query is economy, never a permission. */
  stalledDispatchRunIds(startedAtOrBefore: number): number[] {
    return (this.db.prepare(
      "SELECT CAST(id AS TEXT) AS idText FROM runs WHERE state = 'planned' AND sessionId IS NULL " +
      'AND dispatchStartedAt IS NOT NULL AND (dispatchStartedAt <= ? OR substr(COALESCE((' +
      'SELECT e.detail FROM run_events e WHERE e.runId = runs.id AND e.at >= runs.dispatchStartedAt ' +
      "ORDER BY e.id DESC LIMIT 1), ''), 1, ?) = ?) ORDER BY dispatchStartedAt, id",
    ).all(startedAtOrBefore, DISPATCH_ORPHANED_EVENT.length, DISPATCH_ORPHANED_EVENT) as { idText: string }[])
      .map((r) => Number(r.idText)).filter((n) => Number.isSafeInteger(n));
  }

  // ── the drift decider's reads (coordinator-durability tail spec §4.2, D-5921) ─────────────────────────────
  // Each is `{ ok: true, rows } | { ok: false, detail }`: a thrown statement or a value this process cannot prove is a
  // failure with its detail, never a throw and never an overloaded null. They read; the decider (`drift.ts`) judges.

  /** Every non-terminal run, with the `at` of its newest ACT row: a `run_events` row that is neither a stall
   *  observation (`parseStallDetail` reads it) nor caused by `'operator'` (the lanes write as the operator), or null
   *  when there is none. */
  driftOpenRuns(): DriftReadResult<DriftRunRow> {
    try {
      const runs = this.db.prepare(
        `SELECT id, program, state, claimedBy, openedAt FROM runs WHERE state NOT IN ${TERMINAL_RUN_STATES_SQL} ORDER BY id`,
      ).all() as { id: unknown; program: string; state: string; claimedBy: string | null; openedAt: unknown }[];
      const lastActAt = this.lastActReader();
      const out: DriftRunRow[] = [];
      for (const r of runs) {
        out.push({ id: driftInt(r.id, 'runs id'), program: r.program, state: r.state, claimedBy: r.claimedBy,
          openedAt: driftInt(r.openedAt, 'runs openedAt'), lastActAt: lastActAt(r.id as number) });
      }
      return { ok: true, rows: out };
    } catch (err) {
      return { ok: false, detail: err instanceof Error ? err.message : String(err) };
    }
  }

  /** The ACT rule, written once: `driftOpenRuns` and `runLastMoves` (D-7334) both read a run's newest act through it.
   *  The answer for one run is the `at` of its newest `run_events` row that is neither caused by `'operator'` nor a stall
   *  observation (`parseStallDetail` reads it), or null when there is none. Prepared once per read; it throws as the
   *  statement does, and its callers turn that into their failure arm. The rows are walked newest first and the walk
   *  stops at the first act (`iterate`, fix round 1, F5): the runs frame asks this for every open run on every tick, so
   *  its cost follows the stall rows above the newest act, not the run's whole history. */
  private lastActReader(): (runId: number) => number | null {
    const events = this.db.prepare(
      "SELECT at, causedBy, CAST(detail AS TEXT) AS detail FROM run_events WHERE runId = ? AND causedBy <> 'operator' " +
      'ORDER BY at DESC, id DESC',
    );
    return (runId) => {
      for (const e of events.iterate(runId) as Iterable<{ at: unknown; causedBy: string; detail: string | null }>) {
        if (parseStallDetail(e.detail) !== null) continue;
        return driftInt(e.at, 'run_events at');
      }
      return null;
    };
  }

  /** One run's newest ACT by the act rule above (F7: the follow-up reads a linked run's movement through it); null when it has none. Throws as the read does. */
  runLastActAt(runId: number): number | null { return this.lastActReader()(runId); }

  /** `RunSummary.lastMoveAt` for each of `runIds` (D-7334; programme-boxes spec §2.5): the newer of the run's newest act
   *  (`lastActReader`, the drift reader's rule) and its newest mail naming it from the run's worker, its reviewer or its
   *  coordinator session — the run's `sessionId`, the `sessionId` of a review run whose `reviews` is this run, or its
   *  `claimedBy` — never a role sender (`MAIL_ROLE_IDS`: the brief, rejections, close notices and stall checks move
   *  nothing), and never another session's (fix round 1, F3), or null when it has neither. Every asked id is in the
   *  answer. Two indexed statements a run (`run_events_by_run`; `mail_by_run`, its senders by the runs key and
   *  `runs_by_reviews`), so its caller reads it once per frame, for the open runs only. A thrown statement or an
   *  unprovable value is the failure arm. */
  runLastMoves(runIds: readonly number[]): RunLastMovesRead {
    try {
      const lastActAt = this.lastActReader();
      const roles = [...MAIL_ROLE_IDS];
      const mail = this.db.prepare(
        `SELECT MAX(at) AS at FROM mail WHERE runId = ? AND fromId NOT IN (${roles.map(() => '?').join(', ')}) ` +
        'AND fromId IN (SELECT sessionId FROM runs WHERE id = ? UNION ALL SELECT claimedBy FROM runs WHERE id = ? ' +
        'UNION ALL SELECT sessionId FROM runs WHERE reviews = ?)',
      );
      const moves = new Map<number, number | null>();
      for (const id of runIds) {
        const act = lastActAt(id);
        const sent = driftIntOrNull((mail.get(id, ...roles, id, id, id) as { at: unknown }).at, 'mail at');
        moves.set(id, act === null ? sent : sent === null ? act : Math.max(act, sent));
      }
      return { ok: true, moves };
    } catch (err) {
      return { ok: false, detail: err instanceof Error ? err.message : String(err) };
    }
  }

  /** Every QUEUED delivery with its gate columns and D1's park columns (#853): both mail kinds are about a row never
   *  delivered (a parked row stays `queued`), so a `delivered` one is not read. The literal `'queued'`, not
   *  `OUTSTANDING_STATES_SQL`: this read is not a holder of the outstanding predicate the re-queue's walk counts. */
  driftOutstandingDeliveries(): DriftReadResult<DriftDeliveryRow> {
    try {
      const rows = this.db.prepare(
        'SELECT id, toId, state, lastGate, gateSince, parkedAt, parkEscalatedAt FROM mail_deliveries ' +
        "WHERE state = 'queued' ORDER BY id",
      ).all() as { id: unknown; toId: string; state: string; lastGate: string | null; gateSince: unknown;
        parkedAt: unknown; parkEscalatedAt: unknown }[];
      return { ok: true, rows: rows.map((r) => ({
        id: driftInt(r.id, 'mail_deliveries id'), toId: r.toId, state: r.state, lastGate: r.lastGate,
        gateSince: driftIntOrNull(r.gateSince, 'mail_deliveries gateSince'),
        parkedAt: driftIntOrNull(r.parkedAt, 'mail_deliveries parkedAt'),
        parkEscalatedAt: driftIntOrNull(r.parkEscalatedAt, 'mail_deliveries parkEscalatedAt'),
      })) };
    } catch (err) {
      return { ok: false, detail: err instanceof Error ? err.message : String(err) };
    }
  }

  /** Every run at `awaiting-review`: when it ENTERED that state (its newest transition row into it from another
   *  state; null when no row says) and its claimant's newest mail naming the run (null: none). */
  driftAwaitingReview(): DriftReadResult<DriftReviewRow> {
    try {
      const rows = this.db.prepare(
        'SELECT r.id AS id, r.program AS program, r.claimedBy AS claimedBy, ' +
        "(SELECT MAX(e.at) FROM run_events e WHERE e.runId = r.id AND e.toState = 'awaiting-review' " +
        "AND e.fromState <> 'awaiting-review') AS enteredAt, " +
        '(SELECT MAX(m.at) FROM mail m WHERE m.runId = r.id AND m.fromId = r.claimedBy) AS lastClaimantMailAt ' +
        "FROM runs r WHERE r.state = 'awaiting-review' ORDER BY r.id",
      ).all() as { id: unknown; program: string; claimedBy: string | null; enteredAt: unknown; lastClaimantMailAt: unknown }[];
      return { ok: true, rows: rows.map((r) => ({
        id: driftInt(r.id, 'runs id'), program: r.program, claimedBy: r.claimedBy,
        enteredAt: driftIntOrNull(r.enteredAt, 'run_events at'),
        lastClaimantMailAt: driftIntOrNull(r.lastClaimantMailAt, 'mail at'),
      })) };
    } catch (err) {
      return { ok: false, detail: err instanceof Error ? err.message : String(err) };
    }
  }

  /** Every `held` or `answering` asks row. */
  driftHeldQuestions(): DriftReadResult<DriftAskRow> {
    try {
      const rows = this.db.prepare(
        "SELECT id, at, childId, state FROM asks WHERE state IN ('held', 'answering') ORDER BY id",
      ).all() as { id: unknown; at: unknown; childId: string; state: string }[];
      return { ok: true, rows: rows.map((r) => ({
        id: driftInt(r.id, 'asks id'), at: driftInt(r.at, 'asks at'), childId: r.childId, state: r.state,
      })) };
    } catch (err) {
      return { ok: false, detail: err instanceof Error ? err.message : String(err) };
    }
  }

  // ── the drift reconciler's table (coordinator-durability tail spec §4.3, D-5922) ──────────────────────────
  // Three writers, one module: `recordDriftPass`, `markDriftPushed` and `markDriftShadowed`. A finding clears ONLY
  // because a later pass measured the fact gone. The reads are result unions, never an overloaded null.

  /** One pass, one transaction: upsert every found key (`lastSeenAt = now`; `firstSeenAt`, `pushedAt` and `shadowAt`
   *  kept; a key returning after a clear is re-opened and keeps its stamps), clear every open key not found, and prune
   *  rows cleared more than 30 days ago. `detail` passes `redactCommand` here, the one door in. */
  recordDriftPass(findings: readonly DriftFinding[], now: number): void {
    tx(this.db, () => {
      const up = this.db.prepare(
        'INSERT INTO drift_findings (key, kind, subject, detail, factAt, runId, sessionId, firstSeenAt, lastSeenAt) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET kind = excluded.kind, ' +
        'subject = excluded.subject, detail = excluded.detail, factAt = excluded.factAt, runId = excluded.runId, ' +
        'sessionId = excluded.sessionId, lastSeenAt = excluded.lastSeenAt, clearedAt = NULL',
      );
      for (const f of findings) up.run(f.key, f.kind, f.subject, redactCommand(f.detail), f.factAt, f.runId, f.sessionId, now, now);
      const seen = new Set(findings.map((f) => f.key));
      const open = this.db.prepare('SELECT key FROM drift_findings WHERE clearedAt IS NULL').all() as { key: string }[];
      const clear = this.db.prepare('UPDATE drift_findings SET clearedAt = ? WHERE key = ? AND clearedAt IS NULL');
      for (const o of open) if (!seen.has(o.key)) clear.run(now, o.key);
      this.db.prepare('DELETE FROM drift_findings WHERE clearedAt IS NOT NULL AND clearedAt < ?').run(now - 30 * 86_400_000);
    });
  }

  /** Compare-and-set: stamps `pushedAt` and `pushedVia` only where `pushedAt` is NULL, and answers the keys it changed. */
  markDriftPushed(keys: readonly string[], now: number, via: 'item' | 'summary'): string[] {
    return tx(this.db, () => {
      const set = this.db.prepare('UPDATE drift_findings SET pushedAt = ?, pushedVia = ? WHERE key = ? AND pushedAt IS NULL');
      return keys.filter((k) => Number(set.run(now, via, k).changes) === 1);
    });
  }

  /** The unarmed lane's once-only: stamps `shadowAt` where it is NULL, answers the keys it changed. */
  markDriftShadowed(keys: readonly string[], now: number): string[] {
    return tx(this.db, () => {
      const set = this.db.prepare('UPDATE drift_findings SET shadowAt = ? WHERE key = ? AND shadowAt IS NULL');
      return keys.filter((k) => Number(set.run(now, k).changes) === 1);
    });
  }

  /** Every stored row, open or cleared (the lane's push choice reads the open ones, and an empty table is the first-pass
   *  rule's trigger). `kind` is narrowed through `isDriftKind`. A row this build cannot name (a kind a later build
   *  wrote, then rolled back) is SKIPPED and its kind named in `unknownKinds`, never a failed read: the pass still
   *  records, so that row clears like any key the pass did not find and is pruned 30 days on (a rollback stays a
   *  plain revert). */
  private readDriftRows(where: string, params: number[]): DriftFindingsRead {
    try {
      const rows = this.db.prepare(
        'SELECT key, kind, subject, detail, factAt, runId, sessionId, firstSeenAt, lastSeenAt, clearedAt, pushedAt, ' +
        `pushedVia, shadowAt FROM drift_findings ${where} ORDER BY firstSeenAt, key`,
      ).all(...params) as { key: string; kind: string; subject: string; detail: string; factAt: unknown; runId: unknown;
        sessionId: string | null; firstSeenAt: unknown; lastSeenAt: unknown; clearedAt: unknown; pushedAt: unknown;
        pushedVia: string | null; shadowAt: unknown }[];
      const unknownKinds = new Set<string>();
      const out: DriftFindingRow[] = [];
      for (const r of rows) {
        if (!isDriftKind(r.kind)) { unknownKinds.add(String(r.kind)); continue; }
        out.push({ key: r.key, kind: r.kind, subject: r.subject, detail: r.detail,
          factAt: driftIntOrNull(r.factAt, 'drift_findings factAt'), runId: driftIntOrNull(r.runId, 'drift_findings runId'),
          sessionId: r.sessionId, firstSeenAt: driftInt(r.firstSeenAt, 'drift_findings firstSeenAt'),
          lastSeenAt: driftInt(r.lastSeenAt, 'drift_findings lastSeenAt'),
          clearedAt: driftIntOrNull(r.clearedAt, 'drift_findings clearedAt'),
          pushedAt: driftIntOrNull(r.pushedAt, 'drift_findings pushedAt'),
          pushedVia: r.pushedVia === 'item' || r.pushedVia === 'summary' ? r.pushedVia : null,
          shadowAt: driftIntOrNull(r.shadowAt, 'drift_findings shadowAt') });
      }
      return { ok: true, rows: out, unknownKinds: [...unknownKinds] };
    } catch (err) {
      return { ok: false, detail: err instanceof Error ? err.message : String(err) };
    }
  }

  /** Every stored row, open or cleared (an empty table is the first-pass rule's trigger). */
  driftFindingRows(): DriftFindingsRead { return this.readDriftRows('', []); }

  /** The rows no pass has cleared. */
  openDriftFindings(): DriftFindingsRead { return this.readDriftRows('WHERE clearedAt IS NULL', []); }

  /** The rows that stood open at `ms`: first seen before it and not cleared until at or after it (the digest's read). */
  driftFindingsOpenAt(ms: number): DriftFindingsRead {
    return this.readDriftRows('WHERE firstSeenAt < ? AND (clearedAt IS NULL OR clearedAt >= ?)', [ms, ms]);
  }

  /** How many findings were pushed as their own push since `dayStartMs` (the daily cap's count): `pushedVia = 'item'`
   *  alone, so a first-pass summary spends nothing. Read from the table, so a restart keeps it. */
  driftPushesOnDay(dayStartMs: number): number {
    const r = this.db.prepare("SELECT COUNT(*) AS n FROM drift_findings WHERE pushedVia = 'item' AND pushedAt >= ?")
      .get(dayStartMs) as { n: unknown };
    return Number(r.n);
  }

  // ── the unarmed disk lanes' shadow journal (D-6861): one writer, `recordShadowVerdict` ────────

  /** Once per key (`INSERT OR IGNORE`, so a restart does not write it twice), then prune by age and keep the newest
   *  `SHADOW_JOURNAL_MAX_ROWS`. Answers whether a new row landed. `detail` and `path` pass `redactCommand`, and the key
   *  is built from the REDACTED path, so nothing redaction removes reaches the file through `key`. */
  recordShadowVerdict(v: ShadowVerdictInput, now: number): boolean {
    return tx(this.db, () => {
      const storedPath = v.path === null ? null : redactCommand(v.path);
      const put = this.db.prepare(
        'INSERT OR IGNORE INTO shadow_journal (key, lane, subject, path, rung, bytes, inodes, detail, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(shadowVerdictKey({ ...v, path: storedPath }), v.lane, v.subject, storedPath, v.rung, v.bytes, v.inodes,
        redactCommand(v.detail), now);
      this.db.prepare('DELETE FROM shadow_journal WHERE at < ?').run(now - SHADOW_JOURNAL_MAX_AGE_MS);
      this.db.prepare('DELETE FROM shadow_journal WHERE key IN (SELECT key FROM shadow_journal ORDER BY at DESC, rowid DESC LIMIT -1 OFFSET ?)')
        .run(SHADOW_JOURNAL_MAX_ROWS);
      return Number(put.changes) === 1;
    });
  }

  /** Newest first, and none older than `SHADOW_JOURNAL_MAX_AGE_MS` at `now` (the prune runs only on a write, and the
   *  lanes may stop writing). A row whose lane this build cannot name (a later build wrote it) is skipped, never a
   *  failed read. */
  shadowVerdicts(q: { readonly lane: ShadowLane | null; readonly subject: string | null; readonly limit: number }, now: number): ShadowVerdictRow[] {
    const rows = this.db.prepare(
      'SELECT key, lane, subject, path, rung, bytes, inodes, detail, at FROM shadow_journal WHERE (?1 IS NULL OR lane = ?1) ' +
      'AND (?2 IS NULL OR subject = ?2) AND at >= ?4 ORDER BY at DESC, rowid DESC LIMIT ?3',
    ).all(q.lane, q.subject, q.limit, now - SHADOW_JOURNAL_MAX_AGE_MS) as { key: string; lane: string; subject: string;
      path: string | null; rung: string; bytes: number | null; inodes: number | null; detail: string; at: number }[];
    return rows.flatMap((r): ShadowVerdictRow[] => (isShadowLane(r.lane) ? [{ ...r, lane: r.lane }] : []));
  }

  /** The runs and deliveries a stall OPERATOR rung already told the operator about, in mode `live` (a `shadow` row never
   *  reached the operator): runs with a quiet-arm rung 3, deliveries with a mail-stuck rung (keyed on the delivery). */
  driftStallToldRows(): DriftReadResult<{ readonly runId: number; readonly arm: string; readonly key: number }> {
    try {
      const rows = this.db.prepare(
        "SELECT runId, CAST(detail AS TEXT) AS detail FROM run_events WHERE CAST(detail AS TEXT) LIKE 'stall%'",
      ).all() as { runId: unknown; detail: string }[];
      const out: { runId: number; arm: string; key: number }[] = [];
      for (const r of rows) {
        const p = parseStallDetail(r.detail);
        if (p === null || p.mode !== 'live') continue;
        if ((p.arm === 'quiet' && p.rung === 3) || p.arm === 'mail-stuck') {
          out.push({ runId: driftInt(r.runId, 'run_events runId'), arm: p.arm, key: p.key });
        }
      }
      return { ok: true, rows: out };
    } catch (err) {
      return { ok: false, detail: err instanceof Error ? err.message : String(err) };
    }
  }

  /** The notice-count read (§11), which also serves the case lane (D-8230: one window read, no second): every
   *  `run_events` row at or after `since`, each naming its event id and run id, unordered (the counts are order-free,
   *  and an `ORDER BY id` would invite a rowid scan on a database that never sees ANALYZE). It plans a SEARCH on
   *  `run_events_by_at`, which `stall-settings-store.test.ts` pins. It spells no detail head: L1's
   *  `stallNoticeCounts` classifies (`mail-stuck-decided-in-l1`'s discipline). `id`, `runId` and `at` are CAST and proven
   *  (D-2545's idiom), ALL-OR-FAILURE, the detail naming the column and no value; `detail` is CAST so a hand-edited non-text
   *  value arrives as its text, which no stall detail matches. A thrown statement is `{ ok: false }`, never a throw. */
  stallObservationsSince(since: number): StallObservationsRead {
    try {
      const rows = this.db.prepare(
        'SELECT CAST(id AS TEXT) AS idText, CAST(runId AS TEXT) AS runIdText, CAST(at AS TEXT) AS atText, '
        + 'CAST(detail AS TEXT) AS detail FROM run_events WHERE at >= ?',
      ).all(since) as unknown as { idText: string; runIdText: string; atText: string; detail: string | null }[];
      const out: StallObservationRow[] = [];
      for (const r of rows) {
        const id = persistedInt(r.idText, 'run_events id');
        if (!id.ok) return { ok: false, detail: id.detail };
        const runId = persistedInt(r.runIdText, 'run_events runId');
        if (!runId.ok) return { ok: false, detail: runId.detail };
        const at = persistedInt(r.atText, 'run_events at');
        if (!at.ok) return { ok: false, detail: at.detail };
        out.push({ eventId: id.value, runId: runId.value, at: at.value, detail: r.detail });
      }
      return { ok: true, rows: out };
    } catch (err) {
      return { ok: false, detail: err instanceof Error ? err.message : String(err) };
    }
  }

  // ── work items ─────────────────────────────────────────────────────────────

  addWorkItem(runId: number, title: string, blockedBy: readonly number[]): { id: number } {
    const res = this.db.prepare(
      'INSERT INTO work_items (runId, title, state, blockedBy) VALUES (?, ?, ?, ?)',
    ).run(runId, title, 'pending', JSON.stringify(blockedBy));
    return { id: Number(res.lastInsertRowid) };
  }

  /** Work items have ONE invariant — `done`/`failed`/`abandoned` are terminal —
   *  and per `architecture:145-147` it gets one enforcement point rather than a
   *  `WORK_ITEM_TRANSITIONS` table (`RUN_TRANSITIONS` earns its place by
   *  encoding ~15 edges clients read as refusals; this encodes one).
   *
   *  THE GUARD IS IN THE `WHERE`, not in a read above it. A read-then-write
   *  would answer `ok` for a row a concurrent writer settled between the two
   *  statements — and, worse under a careless edit, would MOVE the row and then
   *  report the refusal. `changes === 0` past a successful lookup means exactly
   *  one thing: the row was already terminal. Mutant duty: deleting the
   *  `state NOT IN` clause, and moving the guard after the UPDATE, each go red
   *  (`coord-store.test.ts`'s two `setWorkItemState` refusal cases, which call
   *  this method DIRECTLY — `settleItems` below refuses earlier, so only a
   *  direct call can discriminate this clause).
   *
   *  RUN-SCOPED (D-278 (was D-B4-5)): `unknown-item` is spec §3.2's "an item id that is not
   *  THIS RUN's", so `runId` is part of both statements and an item of another
   *  run is unknown here, never moved. */
  private static readonly TERMINAL_SQL = `('${TERMINAL_ITEM_STATES.join("','")}')`;

  setWorkItemState(runId: number, id: number, state: WorkItemState,
                   claimedBy: string | null): SetWorkItemResult {
    const row = this.db.prepare('SELECT state FROM work_items WHERE id = ? AND runId = ?')
      .get(id, runId) as { state: string } | undefined;
    if (!row) return { ok: false, why: 'unknown-item' };
    const res = this.db.prepare(
      'UPDATE work_items SET state = ?, claimedBy = ? WHERE id = ? AND runId = ? ' +
      `AND state NOT IN ${CoordStore.TERMINAL_SQL}`,
    ).run(state, claimedBy, id, runId);
    if (Number(res.changes) === 0) {
      return { ok: false, why: 'terminal', state: isWorkItemState(row.state) ? row.state : 'unknown' };
    }
    return { ok: true, state };
  }

  /**
   * The settle batch, as ONE transaction (D-289 (was D-B4-16)) — the third member of the
   * family `dispatchRun` and `closeRun` already belong to (D-277, review
   * finding 25), and here for the same reason plus one more: spec §3.2
   * requires that "a body naming one bad id settles nothing", because
   * "partial success on a ledger write is how tallies drift".
   *
   * WHY THE PRE-PASS AND NOT A THROW. `tx` rolls back on a throw and only on a
   * throw (`db.ts`), so an in-flight refusal would otherwise need a private
   * sentinel class to travel out — in an L1 file that has no business holding
   * this handle at all (D-289). It does not need one HERE: `tx` takes the
   * write lock at `BEGIN IMMEDIATE` and `DatabaseSync` never yields the event
   * loop mid-transaction (`db.ts`'s own `tx` docstring: "no route, sweep or
   * socket can interleave inside one"), so a read taken in the pre-pass cannot
   * be overtaken before the writes below it. A refusal therefore returns
   * BEFORE anything is written, and there is nothing to roll back.
   *
   * The pre-pass carries the batch's OWN effect forward in `effective`: a body
   * naming the same id twice sees the first settle, so a second write onto a
   * now-terminal row is refused — the refusal it would earn from the `WHERE`
   * clause anyway, reached before the first write instead of after it.
   *
   * `setWorkItemState`'s `WHERE` guard stays exactly where it is and is still
   * the invariant's one home. This pass is a PRECHECK, not a second guard, and
   * it reads `TERMINAL_ITEM_STATES` — the same list the SQL literal is built
   * from — so the two cannot drift. If they somehow do, the write loop throws
   * rather than half-writing, and `tx` rolls the whole batch back.
   */
  settleItems(runId: number, items: readonly SettleItem[]): SettleItemsResult {
    return tx(this.db, () => {
      const effective = new Map<number, string>();
      for (const it of items) {
        const current = effective.get(it.id) ?? (this.db
          .prepare('SELECT state FROM work_items WHERE id = ? AND runId = ?')
          .get(it.id, runId) as { state: string } | undefined)?.state;
        if (current === undefined) return { ok: false as const, itemId: it.id, why: 'unknown-item' as const };
        if ((TERMINAL_ITEM_STATES as readonly string[]).includes(current)) {
          return { ok: false as const, itemId: it.id, why: 'terminal' as const,
            state: isWorkItemState(current) ? current : 'unknown' };
        }
        effective.set(it.id, it.state);
      }
      for (const it of items) {
        const res = this.setWorkItemState(runId, it.id, it.state, it.claimedBy);
        if (!res.ok) {
          throw new Error(
            `settleItems: item ${it.id} refused '${res.why}' inside its own transaction — ` +
            'the pre-pass and the WHERE guard disagree, which is a bug, not a refusal',
          );
        }
      }
      return { ok: true as const, items: this.itemTally(runId) };
    });
  }

  /** One run's ledger, in insertion order. Every enum read through
   *  `isWorkItemState`, never a cast — `hydrateRun`'s rule a few hundred lines
   *  up, and for its reason: a token this build does not know (a newer
   *  server's, a rolled-back binary's) reads as the designated `unknown`
   *  member rather than as a raw string nothing downstream can narrow. */
  workItems(runId: number): { id: number; title: string; state: WorkItemState; claimedBy: string | null }[] {
    const rows = this.db.prepare(
      'SELECT id, title, state, claimedBy FROM work_items WHERE runId = ? ORDER BY id',
    ).all(runId) as { id: number; title: string; state: string; claimedBy: string | null }[];
    return rows.map((r) => ({
      id: Number(r.id), title: r.title,
      state: isWorkItemState(r.state) ? r.state : 'unknown',
      claimedBy: r.claimedBy,
    }));
  }

  itemTally(runId: number): RunItemTally {
    const total = (this.db.prepare('SELECT count(*) AS c FROM work_items WHERE runId = ?')
      .get(runId) as { c: number }).c;
    const done = (this.db.prepare("SELECT count(*) AS c FROM work_items WHERE runId = ? AND state = 'done'")
      .get(runId) as { c: number }).c;
    return { done, total };
  }

  // ── mail (rows only; ingress validation is routes.ts, delivery is watch.ts) ─

  /** `answersMail` (#2726, schema 65): the MAIL id of the mail this one was admitted as the invited reply to, which
   *  only the mail ingress passes, on `peerMailVerdict`'s `invited`; absent or null for every other mail. This is the
   *  column's one writer, and `mail_answers_once` refuses a second row answering the same mail. `clientKey` (Overlord
   *  wave 164): the sender's idempotency key, which only the mail ingress passes, on `mailKeyVerdict`'s `new`; absent or
   *  null for every other mail. This is that column's one writer too, and `mail_client_key_once` refuses a second row
   *  with the same sender and key (`isMailClientKeyClash` names that refusal). `inReplyTo`: the delivery id the send
   *  named, as sent, which the key compares (review 2725 F1); absent or null when it named none. `urgentAs` (mid-turn
   *  mail, plan Task 2.2): the sender's role for an urgent mail, on `urgentSenderVerdict`'s `allowed`; absent or null for
   *  every other mail. This is that column's one writer too. Only the mail ingress will pass it, and no caller passes it
   *  until that ingress lands (`ingress-waits-for-routes`), so every row stays not urgent. */
  insertMail(m: { fromId: string; fromUuid: string; toId: string; runId: number | null;
                  kind: MailKind; subject: string; body: string;
                  artifacts: readonly string[]; answersMail?: number | null; clientKey?: string | null;
                  inReplyTo?: number | null; urgentAs?: UrgentRole | null;
                  /** The Overlord's request this mail belongs to (Overlord W2, request ids A); absent or null: names none. */
                  requestId?: number | null }): { id: number } {
    const res = this.db.prepare(
      'INSERT INTO mail (at, fromId, fromUuid, toId, runId, kind, subject, body, artifacts, answersMail, clientKey, inReplyTo, ' +
      'urgentAs, requestId) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(Date.now(), m.fromId, m.fromUuid, m.toId, m.runId, m.kind, m.subject, m.body,
      JSON.stringify(m.artifacts), m.answersMail ?? null, m.clientKey ?? null, m.inReplyTo ?? null, m.urgentAs ?? null,
      m.requestId ?? null);
    return { id: Number(res.lastInsertRowid) };
  }

  /** The mail `fromId` stored under `clientKey` (Overlord wave 164), as `mailKeyVerdict` compares it, or null when this
   *  sender stored none under that key. `mail_client_key_once` makes the row unique. A stored `kind` outside the sendable
   *  vocabulary cannot equal a request's, so it is read as it is; `artifacts` that do not parse as a list of strings read as
   *  `['']`, which no request carries (the ingress admits absolute paths only), so the decider answers `conflict`, never
   *  `same`, on a row it cannot read. `urgent` is whether `mail.urgentAs` is set (mid-turn mail, ruling N10). */
  mailByClientKey(fromId: string, clientKey: string): KeyedMail | null {
    const row = this.db.prepare(
      'SELECT id, toId, runId, kind, subject, body, artifacts, inReplyTo, urgentAs FROM mail WHERE fromId = ? AND clientKey = ?',
    ).get(fromId, clientKey) as { id: number; toId: string; runId: number | null; kind: string; subject: string;
      body: string; artifacts: string; inReplyTo: number | null; urgentAs: string | null } | undefined;
    if (row === undefined) return null;
    const UNREADABLE: readonly string[] = [''];
    let artifacts: readonly string[] = UNREADABLE;
    try {
      const parsed: unknown = JSON.parse(row.artifacts);
      if (Array.isArray(parsed) && parsed.every((a) => typeof a === 'string')) artifacts = parsed;
    } catch { /* UNREADABLE stands */ }
    return { id: row.id, toId: row.toId, runId: row.runId, kind: row.kind as MailKind, subject: row.subject,
      body: row.body, artifacts, inReplyTo: row.inReplyTo, urgent: row.urgentAs !== null };
  }

  /** The urgent hold (mid-turn mail, spec §3.2, plan Task 2.5): per recipient, the urgent deliveries `mail inbox` would
   *  print and the ack door would accept (`ACKABLE_OUTSTANDING_SQL`), in delivery-id order, each with the role its mail
   *  stored. Derived, never stored: an ack, a run's close and a child's reclaim release a delivery by leaving that set.
   *  `mail.urgentAs` is CHECKed to the two role words, so the read casts it. A recipient with nothing held is absent. */
  urgentHolds(): ReadonlyMap<string, readonly { readonly deliveryId: number; readonly role: UrgentRole }[]> {
    const rows = this.urgentRows('', []) as { toId: string; deliveryId: number; role: UrgentRole }[];
    const holds = new Map<string, { deliveryId: number; role: UrgentRole }[]>();
    for (const r of rows) holds.set(r.toId, [...(holds.get(r.toId) ?? []), { deliveryId: r.deliveryId, role: r.role }]);
    return holds;
  }

  /** Whether `fromId` has an urgent mail to `toId` (the resolved recipient) still on the hold's set: the fact behind
   *  `urgent-outstanding` (spec §3.1, plan P4). */
  urgentOutstanding(fromId: string, toId: string): boolean {
    return this.urgentRows('AND m.fromId = ? AND d.toId = ? ', [fromId, toId]).length > 0;
  }

  /** Whether `fromId` may mark its mail to `toId` (the resolved recipient) about run `runId` urgent now (spec §3.1, plan
   *  P2 to P4). This store reads the facts once, as run ids from the binding's one view, and `urgentSenderVerdict` (L1)
   *  decides. The recipient's runs are those that bind its INCARNATION, built from its registry mark (`mark`, which the
   *  caller reads) as `heldFor` and the drift lane build it (`incarnationOfMark`), so a reused worker name never lets an
   *  earlier occupant's coordinator through; a mark that cannot be read is `urgent-unmeasured`. Every fact read sits in
   *  one try: a read that throws, or a series that cannot be represented, is `urgent-unmeasured`, never an empty answer.
   *  The ingress (which waits for its own PR, `ingress-waits-for-routes`) asks with no `await` between this read and its
   *  insert, so two sends cannot both pass. */
  urgentVerdict(fromId: string, toId: string, runId: number | null, mark: ChildMark): UrgentVerdict {
    const ids = (r: OpenSiblingsResult): UrgentRunIds => (r.ok ? r.siblings.map((s) => s.id) : 'unmeasured');
    let facts: UrgentFacts;
    try {
      const recipient = this.bindingsOf(toId);
      const d = this.designationRead();
      facts = { senderId: fromId, recipientId: toId, runId,
        recipientWorksOn: mark.kind === 'unreadable' ? 'unmeasured'
          : ids(recipient.worker({ incarnation: incarnationOfMark(this, toId, mark) })),
        senderClaims: ids(this.bindingsOf(fromId).claimant()),
        recipientClaims: ids(recipient.claimant()),
        designation: d.kind === 'designated' ? { kind: d.kind, sessionId: d.sessionId } : { kind: d.kind },
        outstanding: this.urgentOutstanding(fromId, toId) };
    } catch (e) {
      return { kind: 'refused', code: 'urgent-unmeasured',
        detail: `the facts for an urgent mail to ${toId} could not be read: ${e instanceof Error ? e.message : String(e)}` };
    }
    return urgentSenderVerdict(facts);
  }

  private urgentRows(and: string, args: readonly string[]): unknown[] {
    return this.db.prepare(
      'SELECT d.toId AS toId, d.id AS deliveryId, m.urgentAs AS role FROM mail m JOIN mail_deliveries d ON d.mailId = m.id ' +
      `LEFT JOIN runs rr ON rr.id = m.runId WHERE m.urgentAs IS NOT NULL ${and}AND ${ACKABLE_OUTSTANDING_SQL.sql} ` +
      'ORDER BY d.toId, d.id',
    ).all(...args, ...ACKABLE_OUTSTANDING_SQL.args);
  }

  /**
   * The LOWEST id of a mail on `runId` from `fromId` to `toId` (the mail's own
   * addressee column) whose subject begins with `prefix`, or null. Stall watch
   * wave 1: `pushNewMail`'s reply bind reads the first stall-check to a worker,
   * so a reply older than every check is never bound. PREFIX BY `substr`, NEVER
   * `LIKE`: `LIKE` folds ASCII case and reads `_` and `%` in the prefix as
   * wildcards, so it would widen what counts as a check.
   */
  firstMailIdWithPrefix(runId: number, fromId: string, toId: string, prefix: string): number | null {
    const row = this.db.prepare(
      'SELECT MIN(id) AS id FROM mail WHERE runId = ? AND fromId = ? AND toId = ? ' +
      'AND substr(subject, 1, length(?)) = ?',
    ).get(runId, fromId, toId, prefix, prefix) as { id: number | null } | undefined;
    return row?.id ?? null;
  }

  /**
   * One read per stall candidate (stall watch wave 2, `one-mail-read-per-candidate` (D-3641)): every mail the lane's
   * verdicts judge, and the delivery rows of exactly those mails, in two statements.
   *
   * Statement 1: the mail rows, oldest id first. A row is selected when it is on one of `runIds` (the run
   * verdict's history, UNBOUNDED, because the ladder keys on the run's whole exchange), or when it touches the
   * session inside the horizon: sent by it, addressed to it by the row's own `toId`, or delivered to it (a mail
   * to the coordinator ROLE carries the role in `toId`, and the session only on its delivery row). The horizon
   * is `at >= sinceAt` (`stall-mail-read-time-bounded` (D-3651)), and the lane passes `now - BACKLOG_HORIZON_MS`.
   * PLANNED ON INDEXES, NEVER A TABLE SCAN (schema.ts's stall-read entry; `stall-store.test.ts` pins each plan): the
   * run clause reads `mail_by_run`, the horizon `mail_by_at`, and both delivery reads `mail_deliveries_by_mail`. Two
   * shapes here exist for the planner, and neither changes an answer. The delivered-to subquery is bounded by the
   * horizon too: the outer row it selects must pass `at >= sinceAt` anyway, so the bound only lets the subquery walk
   * `mail_by_at` instead of every delivery (there is deliberately no index led by `toId`; schema.ts says why).
   * Statement 1 is MATERIALIZED before its ORDER BY, because this server never runs ANALYZE and the planner
   * otherwise prefers a rowid-order scan of all of `mail` to an index read and a sort. An empty `runIds` drops the
   * run clause rather than binding an empty list.
   *
   * The read is a SUPERSET of the run's mail. The lane therefore narrows the run verdict's `StallInput.mail`
   * through L1's `stallRunMail` (`run-mail-filtered-in-l1` (D-3650)), and only the session verdicts see the whole read.
   *
   * Statement 2: those mails' delivery rows, oldest delivery id first. A re-queued mail has two, and the newest
   * is the live one. Its predicate is statement 1's own, as a subquery, bound with the same values, so it binds
   * a handful of values however long the run's history is. The two statements run back to back on this one
   * synchronous handle with no await between them, so they see the same mail. The gate columns are SELECTED as
   * plain values and never filter, order or group (D-792: a diagnostic is not a scheduling input). L1 decides
   * mail-stuck from them, and `watch.ts` passes the rows through whole without naming a field
   * (`delivery-and-deaf-facts-ride-the-mail-read` (D-3648)).
   *
   * Every integer is CAST and proven (D-2545), `runId` included: an off-run row's `runId` equals none of the
   * bound ids, so it cannot be read raw the way wave 1's run-only read did. SQL NULL is decided here, at the call
   * site, never inside `persistedInt`. ALL-OR-FAILURE: one unrepresentable value refuses the whole read, the
   * kind names its table (`mail-unreadable` or `delivery-unreadable`), and the detail names the column and no value.
   * `kind`, `state` and `lastGate` are the raw columns: L1 compares
   * them with words, and an unnamed token matches none.
   */
  stallMailFor(sessionId: string, runIds: readonly number[], sinceAt: number): { ok: true; mail: StallMailRow[]; deliveries: StallDeliveryRow[] } | { ok: false; kind: Extract<StallReadFailure, 'mail-unreadable' | 'delivery-unreadable'>; detail: string } {
    const onRuns = runIds.length === 0 ? '' : `runId IN (${placeholders(runIds.length)}) OR `;
    const where = `${onRuns}((fromId = ? OR toId = ? OR id IN (SELECT mailId FROM mail_deliveries WHERE toId = ? ` +
      'AND mailId IN (SELECT id FROM mail WHERE at >= ?))) AND at >= ?)';
    const binds = [...runIds, sessionId, sessionId, sessionId, sinceAt, sinceAt];
    const rows = this.db.prepare(
      'WITH sel AS MATERIALIZED (SELECT id, CAST(id AS TEXT) AS idText, CAST(at AS TEXT) AS atText, ' +
      `CAST(runId AS TEXT) AS runIdText, fromId, toId, kind, subject FROM mail WHERE ${where}) ` +
      'SELECT idText, atText, runIdText, fromId, toId, kind, subject FROM sel ORDER BY id',
    ).all(...binds) as unknown as
      { idText: string; atText: string; runIdText: string | null; fromId: string; toId: string; kind: string; subject: string }[];
    const mail: StallMailRow[] = [];
    for (const r of rows) {
      const id = persistedInt(r.idText, 'mail id');
      if (!id.ok) return { ok: false, kind: 'mail-unreadable', detail: id.detail };
      const at = persistedInt(r.atText, 'mail at');
      if (!at.ok) return { ok: false, kind: 'mail-unreadable', detail: at.detail };
      let runId: number | null = null;
      if (r.runIdText !== null) {
        const onRun = persistedInt(r.runIdText, 'mail runId');
        if (!onRun.ok) return { ok: false, kind: 'mail-unreadable', detail: onRun.detail };
        runId = onRun.value;
      }
      mail.push({ id: id.value, at: at.value, runId, fromId: r.fromId, toId: r.toId, kind: r.kind, subject: r.subject });
    }
    if (mail.length === 0) return { ok: true, mail, deliveries: [] };
    const drows = this.db.prepare(
      'SELECT CAST(id AS TEXT) AS idText, CAST(mailId AS TEXT) AS mailIdText, toId, state, ' +
      'CAST(deliveredAt AS TEXT) AS deliveredAtText, CAST(ackedAt AS TEXT) AS ackedAtText, lastGate, ' +
      'CAST(gateSince AS TEXT) AS gateSinceText, CAST(replayCount AS TEXT) AS replayCountText ' +
      `FROM mail_deliveries WHERE mailId IN (SELECT id FROM mail WHERE ${where}) ORDER BY id`,
    ).all(...binds) as unknown as
      { idText: string; mailIdText: string; toId: string; state: string; deliveredAtText: string | null;
        ackedAtText: string | null; lastGate: string | null; gateSinceText: string | null; replayCountText: string }[];
    const nullable = (text: string | null, column: string): { ok: true; value: number | null } | { ok: false; detail: string } =>
      text === null ? { ok: true, value: null } : persistedInt(text, column);
    const deliveries: StallDeliveryRow[] = [];
    for (const d of drows) {
      const id = persistedInt(d.idText, 'delivery id');
      if (!id.ok) return { ok: false, kind: 'delivery-unreadable', detail: id.detail };
      const mailId = persistedInt(d.mailIdText, 'delivery mailId');
      if (!mailId.ok) return { ok: false, kind: 'delivery-unreadable', detail: mailId.detail };
      const deliveredAt = nullable(d.deliveredAtText, 'delivery deliveredAt');
      if (!deliveredAt.ok) return { ok: false, kind: 'delivery-unreadable', detail: deliveredAt.detail };
      const ackedAt = nullable(d.ackedAtText, 'delivery ackedAt');
      if (!ackedAt.ok) return { ok: false, kind: 'delivery-unreadable', detail: ackedAt.detail };
      const gateSince = nullable(d.gateSinceText, 'delivery gateSince');
      if (!gateSince.ok) return { ok: false, kind: 'delivery-unreadable', detail: gateSince.detail };
      // NOT NULL DEFAULT 0, and zero is decided here as NULL is for the nullable columns, because `persistedInt` proves a
      // positive count (`gate-held-mail-is-not-stuck` (D-3798): coord-deaf tells a first delivery from a replay by it).
      const replayCount = d.replayCountText === '0' ? { ok: true as const, value: 0 } : persistedInt(d.replayCountText, 'delivery replayCount');
      if (!replayCount.ok) return { ok: false, kind: 'delivery-unreadable', detail: replayCount.detail };
      deliveries.push({ id: id.value, mailId: mailId.value, toId: d.toId, state: d.state, deliveredAt: deliveredAt.value,
        ackedAt: ackedAt.value, lastGate: d.lastGate, gateSince: gateSince.value, replayCount: replayCount.value });
    }
    return { ok: true, mail, deliveries };
  }

  /**
   * `'coordinator'` with NO `runId` (Task 7's ingress): the claim of the ONE active program, a program-keyed read and no
   * session's binding. Ambiguous (more than one active program) or absent (no program is both active and claimed) both
   * answer `null`, which the caller turns into `unknown-recipient`: "no guessing", since an agent-to-agent message
   * delivered to the wrong session is worse than one refused with a reason. With a `runId` the role is that run's own
   * claim, read through `run(id)` (`coordinatorOfRun`, `coord/bindingReads.ts`; ARCH-62 slice 4, #797). Mirrors `openRun`'s
   * own one-coordinator guard query (`claimedBy IS NOT NULL ORDER BY id LIMIT 1`) rather than re-deriving a different
   * rule for the same fact.
   */
  soleActiveCoordinator(): string | null {
    // Programme lifecycle W1 (D-8985; spec §9 "Mail"): the bound coordinator of the one programme that SHOWS Active
    // (`lifecycleOf`: stored `active`, an open run, a run ever dispatched), and null when zero or several do. Wave N+1's
    // `planned` run, opened before wave N closes, keeps the programme Active, so run-less mail still resolves.
    const stored = this.db.prepare(
      "SELECT slug, state, placeholder, coordinator FROM programs WHERE state = 'active' AND slug != ?",
    ).all(LINEAR_SYNC_PROGRAMME) as { slug: string; state: string; placeholder: string | null; coordinator: string | null }[];
    const active = stored.filter((p) => lifecycleOf(p.state, p.placeholder, lifecycle.runFactsOf(this.db, p.slug)) === 'active');
    if (active.length !== 1) return null;   // no single active programme: ambiguous or absent
    return active[0]!.coordinator;
  }

  /** One delivery row by id, for the ack route: it must know who a delivery
   *  is ADDRESSED TO before deciding whether the acking session may touch it
   *  — `dueDeliveries` cannot answer that, it is scoped to what a SWEEP should
   *  inject, not to one row by id. */
  delivery(id: number): { id: number; mailId: number; toId: string; state: MailDeliveryState } | null {
    const row = this.db.prepare('SELECT id, mailId, toId, state FROM mail_deliveries WHERE id = ?')
      .get(id) as { id: number; mailId: number; toId: string; state: string } | undefined;
    if (!row) return null;
    return { id: row.id, mailId: row.mailId, toId: row.toId,
             state: isMailDeliveryState(row.state) ? row.state : 'unknown' };
  }

  /** The stored envelope for one delivery, for GET /api/mail/:id — the body
   *  channel the reference nudge (robust-mail-delivery spec §1.1/1.2) points
   *  at instead of a typed payload. Separate from `delivery()` so that route's
   *  hot path keeps its narrow 4-column select; this one adds only the single
   *  extra column a body-serving route needs. */
  deliveryEnvelope(id: number): { id: number; toId: string; state: MailDeliveryState; envelope: string; mailFromId: string;
    requestId: number | null } | null {
    // The mail row's sender and request id ride along (request ids B, RI12): the fetch's recipient rule and its quote read them.
    const row = this.db.prepare('SELECT d.id, d.toId, d.state, d.envelope, m.fromId AS mailFromId, m.requestId FROM mail_deliveries d '
      + 'JOIN mail m ON m.id = d.mailId WHERE d.id = ?')
      .get(id) as { id: number; toId: string; state: string; envelope: string; mailFromId: string; requestId: number | null } | undefined;
    if (!row) return null;
    return { id: row.id, toId: row.toId,
             state: isMailDeliveryState(row.state) ? row.state : 'unknown', envelope: row.envelope,
             mailFromId: row.mailFromId, requestId: row.requestId ?? null };
  }

  /**
   * Every delivery ADDRESSED TO `toId`, newest first, as `MailSummary` — the
   * read side of `GET /api/mail?to=<id>` (review finding 15: this route fell
   * in the seam between the two plans, each naming the other as its author —
   * PR I's own D-9 said "PR J's `POST /api/runs/:id/advance`", PR J's own
   * interface list named PR I as the author of this GET route, and neither
   * shipped it). Joins through `mail_deliveries.toId` — the RESOLVED
   * recipient session, never the literal `'coordinator'` role `mail.toId`
   * may still carry (the same resolution `coordinatorOfRun` already
   * performs before `queueDelivery` is ever called) — so a session reading
   * its own outstanding mail sees exactly what it was actually sent.
   * `limit` clamped the same way `feedEvents` clamps its own: a route
   * argument can never ask this table to walk more history than is
   * reasonable to JSON-stringify into one response.
   */
  mailForRecipient(toId: string, limit = 100): MailSummary[] {
    const n = clampMailLimit(limit);
    const rows = this.db.prepare(
      `SELECT ${MAIL_ROW_COLUMNS} FROM mail_deliveries d JOIN mail m ON m.id = d.mailId ` +
      'WHERE d.toId = ? ORDER BY d.id DESC LIMIT ?',
    ).all(toId, n) as unknown as MailRowDb[];
    return this.hydrateMail(rows);
  }

  /**
   * Every delivery addressed to `toId` that still needs a human's attention,
   * newest first — `checkMail`'s (`sessionws.ts`) only caller, and the fix
   * for findings 2/4 (fix round 1): unlike `mailForRecipient`, the state
   * predicate is in the WHERE clause, so `limit` bounds these rows rather
   * than history. Before this method existed, `checkMail` filtered
   * `mailForRecipient`'s own 100-row history window in JS, AFTER the cap —
   * a delivery that was still genuinely queued, but older than the newest
   * 100 deliveries to that recipient, silently fell out of the window the
   * session mail strip watches. The coordinator session is the run-of-the-
   * mill victim: every worker's mail resolves to it (`coordinatorOfRun`)
   * across every wave of a program.
   *
   * `OUTSTANDING_OR_ABANDONED_SQL`, not the narrower `OUTSTANDING_STATES_SQL`
   * (fix, review finding 2): a delivery the lane gave up retrying past its
   * own replay/attempt ceiling is `state:'rejected'` on the wire, distinct
   * from `'queued'`/`'delivered'` — a reader that cares can tell the
   * difference — but it stays in THIS list rather than disappearing from it,
   * because it was never acked and never acted on. Excludes the two
   * `'rejected'` shapes that are not abandonment (`DELIBERATE_CANCEL_ERRORS_SQL`
   * — `cancelOutstandingDeliveries`'s park, the run closing making the delivery
   * moot on purpose, and D-1143's reclaim park, the chair changing hands making
   * a kickoff moot the same way) AND, since orchestrator ruling I2(a), an abandoned row whose
   * OWN run has since reached a terminal state — see the predicate's own
   * docstring for why that is derived here, in the `LEFT JOIN runs rr` below,
   * rather than written by any mutation.
   */
  outstandingMailFor(toId: string, limit = 100): MailSummary[] {
    const n = clampMailLimit(limit);
    const rows = this.db.prepare(
      `SELECT ${MAIL_ROW_COLUMNS} FROM mail_deliveries d JOIN mail m ON m.id = d.mailId ` +
      'LEFT JOIN runs rr ON rr.id = m.runId ' +
      `WHERE d.toId = ? AND ${OUTSTANDING_OR_ABANDONED_SQL} ORDER BY d.id DESC LIMIT ?`,
    ).all(toId, n) as unknown as MailRowDb[];
    return this.hydrateMail(rows);
  }

  /**
   * D-6777 (mail inbox, spec §3.3 step 3): the caller's INBOX SET, oldest first
   * — the deliveries a session can print AND ack, still shown by its mailbox.
   * It is the ack door's guard (`ackableDeliverySql`, the same fragment
   * `writeDeliveries` uses) AND `OUTSTANDING_OR_ABANDONED_SQL`, over
   * `outstandingMailFor`'s own join (`LEFT JOIN runs rr`), so `ABANDONED_PARK_SQL`
   * reads the same run.
   *
   * Neither predicate alone is the rule. The ack guard alone reads no run, so it
   * would print a closed run's replay-ceiling park as live (ruling I2(a) hides
   * that row from the mailbox, while ruling I2(b) still lets it be acked). The
   * read predicate alone would print a park-ceiling rejection that the ack door
   * refuses, forever. Pure read: no row changes.
   */
  inboxFor(toId: string): { deliveryId: number; envelope: string; mailFromId: string; requestId: number | null }[] {
    return this.db.prepare(
      'SELECT d.id AS deliveryId, d.envelope, m.fromId AS mailFromId, m.requestId FROM mail_deliveries d JOIN mail m ON m.id = d.mailId ' +
      'LEFT JOIN runs rr ON rr.id = m.runId ' +
      `WHERE d.toId = ? AND ${ACKABLE_OUTSTANDING_SQL.sql} ORDER BY d.id ASC`,
    ).all(toId, ...ACKABLE_OUTSTANDING_SQL.args) as unknown as { deliveryId: number; envelope: string; mailFromId: string; requestId: number | null }[];
  }

  /** D-6777: how many deliveries `outstandingMailFor`'s predicate admits that
   *  `inboxFor` does not (the park-ceiling rejection and its kin). `inboxFor` is
   *  a subset of that predicate by construction, so this is a plain difference. */
  abandonedCount(toId: string): number {
    const base = this.db.prepare(
      'SELECT COUNT(*) AS n FROM mail_deliveries d JOIN mail m ON m.id = d.mailId ' +
      `LEFT JOIN runs rr ON rr.id = m.runId WHERE d.toId = ? AND ${OUTSTANDING_OR_ABANDONED_SQL}`,
    ).get(toId) as { n: number };
    const inbox = this.db.prepare(
      'SELECT COUNT(*) AS n FROM mail_deliveries d JOIN mail m ON m.id = d.mailId ' +
      'LEFT JOIN runs rr ON rr.id = m.runId ' +
      `WHERE d.toId = ? AND ${ACKABLE_OUTSTANDING_SQL.sql}`,
    ).get(toId, ...ACKABLE_OUTSTANDING_SQL.args) as { n: number };
    return base.n - inbox.n;
  }

  /**
   * Every delivery of a mail belonging to THIS PROGRAMME (design §4), newest
   * first — the read side of `GET /api/mail?program=<slug>`.
   *
   * The join is the one `coordinatorOfRun` already walks: `mail.runId` →
   * `runs.program`. An INNER join, deliberately, and it is the whole filter: a
   * mail with no `runId` cannot be PROVEN to belong to any programme — the
   * resolution that placed it is spent, and no column records which programme
   * the sender meant (D-1142's own measurement on `repointCoordinatorMail`) —
   * so it drops out here and appears only in the unfiltered reads. Guessing it
   * into a programme would be this store deciding a thing it cannot measure.
   *
   * `all` mirrors `GET /api/mail?to=`'s own flag exactly, so one word means one
   * thing on both filters: default is "still needs a human's attention"
   * (`OUTSTANDING_OR_ABANDONED_SQL`), `all` is the unfiltered history. The
   * `JOIN runs rr` the predicate needs is the SAME join the filter uses —
   * `ABANDONED_PARK_SQL` reads `COALESCE(rr.state, '')` precisely so it is
   * indifferent to the join kind its caller brings — so this query needs one
   * join, not two.
   */
  mailForProgram(program: string, opts: { limit?: number; all?: boolean }): MailSummary[] {
    const n = clampMailLimit(opts.limit ?? 100);
    const where = opts.all === true
      ? 'rr.program = ?' : `rr.program = ? AND ${OUTSTANDING_OR_ABANDONED_SQL}`;
    const rows = this.db.prepare(
      `SELECT ${MAIL_ROW_COLUMNS} FROM mail_deliveries d JOIN mail m ON m.id = d.mailId ` +
      'JOIN runs rr ON rr.id = m.runId ' +
      `WHERE ${where} ORDER BY d.id DESC LIMIT ?`,
    ).all(program, n) as unknown as MailRowDb[];
    return this.hydrateMail(rows);
  }

  /** Who sent a mail, under which run, and about what — the three fields a
   *  SENDER-SIDE notification needs and `dueDeliveries` deliberately does not
   *  select — and its body, which only the mail lane's fixed line of the wake
   *  reads (`envelope.ts#FIXED_LINE_MAIL`). A dedicated one-row read rather than a JOIN widening
   *  `dueDeliveries`: that query runs over every due row on every sweep, and
   *  this runs only when a notification is actually about to be raised.
   *  SYNCHRONOUS, like everything here.
   *
   *  `fromId` is returned RAW, including the literal `'coordinator'`, which is
   *  a ROLE rather than a session id. Resolving it is the caller's job
   *  (`coordinatorOfRun`, `soleActiveCoordinator()`) because only the caller knows whether it is about
   *  to push, and resolving here would hide the unresolvable case behind a
   *  value that looks like an id. */
  mailOrigin(mailId: number): { fromId: string; toId: string; runId: number | null; subject: string; body: string } | null {
    const row = this.db.prepare('SELECT fromId, toId, runId, subject, body FROM mail WHERE id = ?')
      .get(mailId) as { fromId: string; toId: string; runId: number | null; subject: string; body: string } | undefined;
    return row ?? null;
  }

  /** `MailRowDb` -> `MailSummary`: the one place a raw joined mail/delivery
   *  row becomes the typed shape, shared by `mailForRecipient` and
   *  `outstandingMailFor` — they differ only in their WHERE clause, never in
   *  how a row is read. */
  private hydrateMail(rows: readonly MailRowDb[]): MailSummary[] {
    return rows.map((r) => ({
      id: r.id, deliveryId: r.deliveryId, at: r.at, fromId: r.fromId, toId: r.toId, runId: r.runId,
      kind: isMailKind(r.kind) ? r.kind : 'unknown', subject: r.subject,
      artifacts: JSON.parse(r.artifacts) as string[],
      state: isMailDeliveryState(r.state) ? r.state : 'unknown',
      // RAW, both of them. `lastError` is free text — see
      // `MailSummary.lastError`'s own docstring for the rule every client owes
      // it; narrowing it HERE would be this store deciding
      // a display question on the reader's behalf, and would drop exactly the
      // detail a maintainer greps the column for.
      attempts: r.attempts, lastError: r.lastError,
      // The gate half is NARROWED here and `lastError` above is not, and the
      // difference is the point: `lastGate` is a CLOSED union, so an
      // unrecognised token is a server/client version mismatch that must not
      // reach a client as a `MailGate` it will key a total record off. It
      // degrades to null — "nothing to say about a gate" — which is the same
      // thing absence means on the wire.
      lastGate: isMailGate(r.lastGate) ? r.lastGate : null,
      gateCount: r.gateCount, gateSince: r.gateSince, gateAt: r.gateAt,
      // D-5838: a park is a fact about an OUTSTANDING row only. A rejected row
      // keeps its park columns as history, and the wire must not call it parked.
      parkedAt: r.state === 'queued' ? r.parkedAt : null,
      ...mailNumber('deliveredAt', r.deliveredAtText), ...mailNumber('ingestedAt', r.ingestedAtText),
      ...mailNumber('ackedAt', r.ackedAtText), ...mailNumber('replayCount', r.replayCountText),
    }));
  }

  /** Whether an OUTSTANDING (`queued` or `delivered`, unacked) mail already
   *  exists for this (runId, toId, subject) — review finding 33: a retried
   *  close re-entering the SAME done-claim rejection queued a fresh mail +
   *  delivery row, and a fresh non-collapsing push (spec:236-237), on EVERY
   *  retry, with no dedupe and no rate limit. `subject` alone identifies
   *  "the same fact restated" for the two system-mail subjects this build
   *  ever sends on a retry loop (`wave-brief`, `wave-done-rejected`) —
   *  `queueSystemMail`'s own call sites are the only run-mail callers.
   *
   *  `m.runId IS ?`, not `= ?` (Build 9b wave 0, D10 hole 1): `runId` is
   *  nullable — peer mail is `runId:null` by definition — and a bound NULL
   *  under `=` equals nothing, so for exactly the traffic Wave 7 adds a
   *  second producer for, the dedupe guard structurally could not fire.
   *  SQLite's `IS` is null-safe on both arms, so a number still matches its
   *  own rows and ONLY a null matches the null ones: one query, one reader,
   *  no second method.
   *
   *  `m.fromId = ?` since program-leverage wave 4 (D-1041). The paragraph above
   *  used to end "…keyed WITHOUT the sender, because the coordinator is its only
   *  sender", and that premise was true only while every system mail carried a
   *  RUN. Wave 4 queues one that does not — the program kickoff, sent before the
   *  coordinator has opened anything to be the coordinator OF — so system mail
   *  and PEER mail now share the `runId IS NULL` key space, and peer `subject` is
   *  caller-chosen free text bounded only in bytes. Un-scoped, a peer mail that
   *  happened to carry the kickoff's subject would have made `queueSystemMail`
   *  return with no row, no error and no record. The collision was one-way, which
   *  is why nothing had caught it: `hasOutstandingPeerDuplicate` below was
   *  sender-scoped from the start, so a kickoff never blocked a peer — only a
   *  peer could swallow a kickoff. */
  hasOutstandingMail(fromId: string, runId: number | null, toId: string, subject: string): boolean {
    const row = this.db.prepare(
      'SELECT 1 AS x FROM mail m JOIN mail_deliveries d ON d.mailId = m.id ' +
      'WHERE m.fromId = ? AND m.runId IS ? AND d.toId = ? AND m.subject = ? ' +
      `AND d.state IN ${OUTSTANDING_STATES_SQL} LIMIT 1`,
    ).get(fromId, runId, toId, subject);
    return row !== undefined;
  }

  /** Whether ANY mail with this exact (fromId, runId, toId, subject) was ever
   *  queued — in EVERY delivery state, which is the whole difference from
   *  `hasOutstandingMail` above. Two readers. `queueStallNotice`'s run-less arm
   *  (stall watch wave 2, `run-less-stall-notice` (D-3640)): a session notice has no
   *  `run_events` row to dedupe on, so this is its durable "already sent", and
   *  its subject names the episode to the day and minute
   *  (`self-mail-subjects-carry-the-date` (D-3668)). And `sweepLanding`'s durable
   *  "already told" read (landing-order wave 2, which finds this method here
   *  and adds no second copy: `has-mail-with-subject-lands-here-first` (D-3639)): its
   *  latch is in memory, `queueSystemMail`'s dedupe sees outstanding rows only,
   *  and a PR that stays dequeued through a fix round would otherwise be mailed
   *  again after every server restart once its first notice was acked. `mail`
   *  is never pruned, so this answer does not decay. `toId` is the mail row's
   *  own, which for system mail is the resolved session id `queueSystemMail`
   *  was handed. It reads `mail` alone and names no delivery table, so the
   *  delivery-writer census does not see it. It answers a bare `boolean`, not
   *  a result union, deliberately: landing-order wave 2's plan inserts this
   *  exact method, and byte-identity with it wins over the rule that a new
   *  store member answers a union. There is no third condition to carry
   *  either: a failed read throws to its caller, and never folds into
   *  `false`. */
  hasMailWithSubject(fromId: string, runId: number | null, toId: string, subject: string): boolean {
    const row = this.db.prepare(
      'SELECT 1 AS x FROM mail WHERE fromId = ? AND runId IS ? AND toId = ? AND subject = ? LIMIT 1',
    ).get(fromId, runId, toId, subject);
    return row !== undefined;
  }

  /** Whether a mail with this (fromId, toId, subject) has a delivery ACKED, over every delivery state of the others (the boot
   *  pass's check that a queued operator message's nudge was typed and acked; F3). */
  hasAckedMailWithSubject(fromId: string, toId: string, subject: string): boolean {
    return this.db.prepare("SELECT 1 AS x FROM mail m JOIN mail_deliveries d ON d.mailId = m.id WHERE m.fromId = ? AND m.toId = ? AND m.subject = ? AND d.state = 'acked' LIMIT 1")
      .get(fromId, toId, subject) !== undefined;
  }

  /** The largest `n` of any `operator-message:<n>` mail from `operator`, over every delivery state, or `none` (the boot
   *  pass's check against the private store's highest id, Overlord W1 private store B). */
  highestOperatorMessageMail(): number | 'none' {
    const rows = this.db.prepare("SELECT subject FROM mail WHERE fromId = 'operator' AND subject LIKE 'operator-message:%'").all() as { subject: string }[];
    return rows.reduce<number | 'none'>((hi, r) => { const n = operatorMessageIdOf(r.subject); return n !== null && (hi === 'none' || n > hi) ? n : hi; }, 'none');
  }

  /** Whether an OUTSTANDING peer mail with this exact (fromId, toId, subject)
   *  triple exists — the 409 'duplicate' probe (Build 9b wave 0, D10 hole 2).
   *  `runId IS NULL` no longer scopes it to the peer lane by construction —
   *  program-leverage wave 4 (D-1041) put a run-less SYSTEM mail in that space,
   *  the program kickoff — but `m.fromId = ?` still does, and always did. System
   *  mail has its own dedupe (`hasOutstandingMail` above, via `queueSystemMail`),
   *  now keyed by sender for the same reason this one always was. `toId`
   *  here is the RESOLVED recipient — the id `mail_deliveries.toId` actually
   *  carries — never the pre-resolution role. */
  hasOutstandingPeerDuplicate(fromId: string, toId: string, subject: string): boolean {
    const row = this.db.prepare(
      'SELECT 1 AS x FROM mail m JOIN mail_deliveries d ON d.mailId = m.id ' +
      'WHERE m.runId IS NULL AND m.fromId = ? AND d.toId = ? AND m.subject = ? AND m.toId <> ? ' +
      `AND d.state IN ${OUTSTANDING_STATES_SQL} LIMIT 1`,
    ).get(fromId, toId, subject, OVERLORD_IDENTITY);
    return row !== undefined;
  }

  /** How many peer mails from `fromId` to `toId` are OUTSTANDING (`queued` or
   *  `delivered`, unacked) — the pair arm of the 429 'peer-quota' bound. An
   *  ack or a park frees the slot: the bound is on standing pressure against
   *  one recipient, not on history (the hourly arm below is the one history
   *  bound, and it deliberately uses a different denominator). */
  outstandingPeerCount(fromId: string, toId: string): number {
    // `answersMail IS NULL` (#2726): an invited reply holds no slot. A report to the Overlord (the mail row's `toId` its role
    // word) holds none either: reports skip the peer quotas (C14; request ids A, RI8), and a held report stays outstanding.
    return (this.db.prepare(
      'SELECT COUNT(*) AS n FROM mail m JOIN mail_deliveries d ON d.mailId = m.id ' +
      `WHERE m.runId IS NULL AND m.fromId = ? AND d.toId = ? AND d.state IN ${OUTSTANDING_STATES_SQL} ` +
      'AND m.answersMail IS NULL AND m.toId <> ?',
    ).get(fromId, toId, OVERLORD_IDENTITY) as { n: number }).n;
  }

  /** The `at` of every peer mail `fromId` has had ACCEPTED in the sliding
   *  hour before `now`, ascending — the per-sender arm of the 429 'peer-quota'
   *  bound: its length is the count, and its oldest rows say when the arm
   *  frees (#2726 (c), `peerMailVerdict`'s `retry`). Reads `mail` ROWS
   *  (inserts), not deliveries and not delivery state: a refusal inserts no
   *  row and charges nothing; an ack does not refund the hour. An invited
   *  reply (`answersMail` set, #2726) is not charged. `now` is the caller's
   *  clock, passed in rather than read here — the same
   *  policy-stays-with-the-caller reason `dueDeliveries`/`capsUsage` already
   *  take theirs. A report to the Overlord (`toId` its role word) is not
   *  charged either: it meets its own quota, `reportAtsInLastHour`, in place
   *  of this one (C14 "Reports skip the peer quotas"; request ids A, RI8). */
  peerMailAtsInLastHour(fromId: string, now: number): number[] {
    return (this.db.prepare(
      'SELECT at FROM mail WHERE runId IS NULL AND fromId = ? AND at > ? AND answersMail IS NULL AND toId <> ? ORDER BY at, id',
    ).all(fromId, now - PEER_MAIL_WINDOW_MS, OVERLORD_IDENTITY) as { at: number }[]).map((r) => r.at);
  }

  /** One request's owner and whether it is open (Overlord W2, request ids A): the doors' one read of it, so no door
   *  outside the store names the database handle. Throws as `requestOwnerOf` does; each caller reads a throw as unmeasured. */
  requestOwner(id: number): RequestOwnerRead { return requestOwnerOf(this.db, id); }
  /** One request's cited messages and hashes (request ids B, the quote's input): `requestCitationsOf`, thrown as it throws. */
  requestCitations(id: number): readonly { readonly messageId: number; readonly sha256: string }[] { return requestCitationsOf(this.db, id); }

  /** Whether `openRun`'s ownership rungs (`openRunOwnershipOf`, the rule its transaction applies) admit this claimant to the
   *  programme, read outside that transaction for the run door's request gate (Overlord W2, request ids A, review 4216 F2).
   *  Throws as the read does; the route reads a throw as unmeasured. */
  openRunOwnershipAdmits(program: string, claimedBy: string, uuid: string | null): boolean {
    return lifecycle.openRunOwnershipOf(this.db, program, claimedBy, uuid) === null;
  }

  /** The `at` of every mail `fromId` has sent to the Overlord (`toId` is its role word) in the hour before `now`, ascending
   *  (Overlord W2, request ids A): the report rate's count is its length. Same window and bound as `peerMailAtsInLastHour`
   *  (`at > now - PEER_MAIL_WINDOW_MS`); `now` is the caller's clock. */
  reportAtsInLastHour(fromId: string, now: number): number[] {
    return (this.db.prepare(
      'SELECT at FROM mail WHERE fromId = ? AND toId = ? AND at > ? ORDER BY at, id',
    ).all(fromId, OVERLORD_IDENTITY, now - PEER_MAIL_WINDOW_MS) as { at: number }[]).map((r) => r.at);
  }

  /** The delivery `deliveryId` names, read as an invitation to reply (#2726): the mail it carries, that mail's
   *  sender, the session the delivery went to, whether that mail is itself an invited reply (it then invites nothing,
   *  review 1907 F1), and whether a mail is already recorded as that mail's invited reply.
   *  Null when no delivery has that id. Whether it IS an invitation for a given reply is `peerMailVerdict`'s call. */
  invitation(deliveryId: number): Invitation | null {
    const row = this.db.prepare(
      'SELECT m.id AS mailId, m.fromId AS inviter, d.toId AS invitee, m.answersMail IS NOT NULL AS isReply, ' +
      'EXISTS (SELECT 1 FROM mail r WHERE r.answersMail = m.id) AS answered ' +
      'FROM mail_deliveries d JOIN mail m ON m.id = d.mailId WHERE d.id = ?',
    ).get(deliveryId) as { mailId: number; inviter: string; invitee: string; isReply: number; answered: number } | undefined;
    return row === undefined ? null
      : { mailId: row.mailId, inviter: row.inviter, invitee: row.invitee, isReply: row.isReply !== 0, answered: row.answered !== 0 };
  }

  /** A new `queued` delivery. `revivedFrom` (D-5914, migration 40) is the parked delivery this one revives, written
   *  here at INSERT and never updated; only `queueHeir`, for `reviveParkedDeliveries`, passes one. */
  queueDelivery(mailId: number, toId: string, envelope: string, revivedFrom: number | null = null, wake: 'never' | null = null): { id: number } {
    const res = this.db.prepare(
      'INSERT INTO mail_deliveries (mailId, toId, state, envelope, revivedFrom, wake) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(mailId, toId, 'queued', envelope, revivedFrom, wake);
    return { id: Number(res.lastInsertRowid) };
  }

  /**
   * D-5997 (ARCH-15, #532): THE ONE WRITER of `mail_deliveries`. Every method
   * below that changes a delivery row delegates here; this is the file's single
   * `UPDATE mail_deliveries` statement, and the only place the terminality guard
   * is spelled. `guard` picks the rows it may touch — the positive form
   * (`OUTSTANDING_STATES_SQL`), the negative form (`TERMINAL_DELIVERY_SQL`), or
   * the negative form plus `markAcked`'s one named exception — and `where` only
   * NARROWS that set: it is ANDed after the guard, never ORed into it, so no
   * caller can widen what the guard admits. Both fragments are built from L0's
   * `TERMINAL_DELIVERY_STATES` (one directly, one through its derived
   * complement), so a terminal state added there moves every writer at once.
   * Answers how many rows changed; `writeDelivery` below turns that into
   * `{changed, state}` for a one-row write.
   */
  private writeDeliveries(set: string, setArgs: readonly SqlArg[], guard: DeliveryGuard, where: string, whereArgs: readonly SqlArg[]): number {
    const ack = ackableDeliverySql('');
    const guardSql = guard === 'outstanding' ? `state IN ${OUTSTANDING_STATES_SQL}`
      : guard === 'non-terminal' ? `state NOT IN ${TERMINAL_DELIVERY_SQL}`
      : ack.sql;
    const guardArgs = guard === 'ack' ? ack.args : [];
    return Number(this.db.prepare(`UPDATE mail_deliveries SET ${set} WHERE ${guardSql} AND (${where})`)
      .run(...setArgs, ...guardArgs, ...whereArgs).changes);
  }

  /** D-5997: one row by id through `writeDeliveries`, answered as `{changed,
   *  state}` — the state read back after the write, `'absent'` for no row. */
  private writeDelivery(id: number, set: string, setArgs: readonly SqlArg[], guard: DeliveryGuard, where = '1', whereArgs: readonly SqlArg[] = []): DeliveryWrite {
    const changed = this.writeDeliveries(set, setArgs, guard, `id = ? AND ${where}`, [id, ...whereArgs]) > 0;
    const row = this.db.prepare('SELECT state FROM mail_deliveries WHERE id = ?').get(id) as { state: string } | undefined;
    if (row === undefined) return { changed, state: 'absent' };
    return { changed, state: isMailDeliveryState(row.state) ? row.state : 'unknown' };
  }

  /**
   * Overwrites a delivery's stored `envelope`, once, immediately after
   * `queueDelivery`. THREE direct callers, each doing exactly that and none of
   * them a re-render: the ingress route in `routes.ts`, the system-mail queue
   * in `rundefsTx.ts` (which has called it since Build 7 — this sentence said
   * "the ingress route ONLY" for two builds while it did: D-1426), and
   * `queueHeir` in this file, the heir loop body `requeueAbandonedMail` and
   * `reviveParkedDeliveries` share (D-5914), which renders the heir's own
   * envelope for a second delivery of one mail. Pinned by `single-definition.test.ts`'s
   * "setDeliveryEnvelope names every caller it has", which derives the caller
   * set from `server/src` rather than reading this sentence. It exists to
   * close a bug fix-round finding 5 / D-41 named: the envelope's own `ack:`
   * line has to name the DELIVERY id (what `delivery(id)`/`markAcked` resolve
   * by, both above), but `mail.id` and `mail_deliveries.id` are two SEPARATE
   * `AUTOINCREMENT` sequences (`schema.ts`) that only happen to walk together
   * while every mail resolves to exactly one delivery. The delivery id does
   * not exist until the row is inserted, so each caller inserts the row with
   * an empty envelope, renders the real one now that it can name the
   * delivery's own id, and calls this to land it. This is the second half of
   * that one INSERT, not a re-render: `renderEnvelope` itself still runs
   * exactly once, at queue time (spec:176-177, "verbatim, never re-rendered"),
   * and this method never re-derives its argument — it only stores what the
   * caller already computed.
   *
   * GUARDED. The three direct callers expand to SEVEN reachable paths, all in
   * the same transaction as their `queueDelivery`: the mail route's send `tx`,
   * the system-mail queue's own `tx` and the stall watch's (`queueSystemMail`
   * and `queueStallNotice`, each around `rundefsTx.ts`'s `insertSystemMailTx`),
   * `dispatchRun`'s dispatch `tx` through
   * `markDispatched` -> `bindSession` -> `requeueAbandonedMail`,
   * `reclaimProgram`'s `tx`, the open route's post-hold `tx` through
   * `setSession` -> `bindSession` (D-2505), and the mail sweep's revive
   * (`reviveParkedDeliveries`'s own `tx`, D-5914). `tx` is `BEGIN IMMEDIATE` over a
   * synchronous `DatabaseSync`, so those paths see no concurrent writer and
   * the row this stamps is provably `'queued'`. The `state NOT IN
   * ${TERMINAL_DELIVERY_SQL}` guard and the result union still refuse and expose
   * a row that is already terminal rather than silently overwriting it. The guard is
   * here because a writer whose safety rests on its callers' shape breaks
   * silently when an unguarded path appears — as one did in this wave — and
   * because an audit with one exception in it is an audit nobody finishes. DO
   * NOT "simplify" it away: it costs one `AND`, and it is what lets
   * `mail-hardening.test.ts`'s writer scan say EVERY with no carve-out
   * (D-1409).
   *
   * The result is a union rather than `void` for the reason `bumpReplayCount`
   * states below — "the union is the fix; the guard alone is not". Adding a
   * guard and keeping `void` would have put a caller-invisible refusal into one
   * of the very methods this wave exists to fix. `'absent'` and `'terminal'`
   * are separated because they are two conditions a caller handles differently:
   * the first means the row this transaction just inserted is gone, the second
   * means someone else finished this delivery. */
  setDeliveryEnvelope(id: number, envelope: string): SetEnvelopeResult {
    const w = this.writeDelivery(id, 'envelope = ?', [envelope], 'non-terminal');
    if (w.changed) return { ok: true };
    if (w.state === 'absent') return { ok: false, why: 'absent' };
    return { ok: false, why: 'terminal', state: w.state };
  }

  /**
   * The due set for one sweep — two arms, not one (deviation, found in Task 3
   * review — see the plan's D-10). Spec:174-177 requires replay: "Until
   * acked, the delivery replays — verbatim, never re-rendered — on later
   * sweeps after cooldown." Only the `queued` arm shipped originally —
   * `markDelivered` moves a row OUT of `queued` and nothing ever moved it
   * back, so an unacked delivery could never be re-selected once injected,
   * which made replay-until-ack structurally impossible.
   *
   * `replayMs` is the caller's `MAIL_REPLAY_MS` (Task 8, `watch.ts`), passed
   * in rather than owned here: this file stores rows, it does not own mail
   * delivery POLICY — the same reason `capsUsage`/`markDispatched` take `now`
   * from the caller instead of calling `Date.now()` internally.
   *
   * The replay arm ALSO gates on `nextAttemptAt` (fix, found in Task 3
   * review — the two arms were asymmetric: `queued`'s arm always read it,
   * `delivered`'s never did). `backOff` writes `attempts`/`lastError`/
   * `nextAttemptAt` on whatever row it is given, delivered rows included —
   * it never moves a row's `state` — so a delivered row that just backed off
   * was selected again on the very next sweep regardless of the spacing
   * `backOff` had just written, making exponential backoff a no-op for
   * every replay (spec:170-172 held only for a delivery's first attempt).
   * The column defaults to 0, so a delivered row that has never backed off
   * is unaffected by this clause.
   *
   * `MAX(COALESCE(ingestedAt, 0), COALESCE(deliveredAt, 0))`, not
   * `COALESCE(ingestedAt, deliveredAt)` (fix, review findings 2/6): a REPLAY
   * calls only `markDelivered`, which writes a fresh `deliveredAt` and never
   * touches `ingestedAt` (`markIngested`'s own docstring). Under the old
   * `COALESCE`, once `ingestedAt` had ever been written once it was picked
   * forever and the new, later `deliveredAt` a replay just wrote was
   * silently ignored — so the clock froze at the FIRST `UserPromptSubmit`
   * edge and every replay after that one was due again almost immediately,
   * spaced only by the per-session `MAIL_PACE` cooldown instead of
   * `MAIL_REPLAY_MS` (a 120 s floor standing in for the intended 10
   * minutes). `MAX` always picks whichever of the two actually happened
   * last, so a fresh replay's `deliveredAt` re-dates the clock exactly the
   * way the first delivery's did. Both arguments are `COALESCE`d to `0`
   * because SQLite's multi-argument `max()` returns NULL — not the other
   * argument — the instant ANY argument is NULL, and `ingestedAt` is NULL
   * until the first edge is ever observed.
   */
  dueDeliveries(now: number, replayMs: number): { id: number; mailId: number; toId: string;
                                attempts: number; lastError: string | null; envelope: string;
                                deliveredAt: number | null; ingestedAt: number | null;
                                lastGate: string | null; gateSince: number | null;
                                parkedAt: number | null; parkReason: string | null; parkBox: string | null; wake: string | null }[] {
    return this.db.prepare(
      // `lastError` (Task 409) is the row's INCOMING failure — what it already
      // carried before this sweep touched it — which is how `sweepMail` tells
      // a NEW block from a repeat of the same one without re-reading the row
      // it is about to write and racing itself.
      // `lastGate`/`gateSince` ride along for the SAME reason `lastError` does
      // (D-792): `noteGate` must tell a repeat of the same gate from a change
      // of gate, and reading the row again at write time would race the sweep
      // against itself on exactly the rows it is deciding about.
      'SELECT id, mailId, toId, attempts, lastError, envelope, deliveredAt, ingestedAt, ' +
      'lastGate, gateSince, parkedAt, parkReason, parkBox, wake FROM mail_deliveries ' +
      "WHERE (state = 'queued' AND nextAttemptAt <= ?) " +
      "OR (state = 'delivered' AND MAX(COALESCE(ingestedAt, 0), COALESCE(deliveredAt, 0)) + ? <= ? " +
      'AND nextAttemptAt <= ?) ' +
      'ORDER BY id',
    ).all(now, replayMs, now, now) as { id: number; mailId: number; toId: string; attempts: number;
                    lastError: string | null; envelope: string;
                    deliveredAt: number | null; ingestedAt: number | null;
                    lastGate: string | null; gateSince: number | null;
                    parkedAt: number | null; parkReason: string | null; parkBox: string | null; wake: string | null }[];
  }

  /**
   * Every `delivered`, unacked row, with NO timing filter — unlike
   * `dueDeliveries` above, which only surfaces a `delivered` row once
   * `replayMs` has already elapsed since it last moved the clock. That is
   * exactly wrong for the ONE thing `ingestedAt` exists to do (review
   * finding 3): `hookstate.ts`'s own docstring calls a `UserPromptSubmit`
   * newer than delivery "the cheapest available proof that the injected
   * turn actually STARTED" — proof that is only worth anything while the
   * turn it is proving might still be running, i.e. in the minutes right
   * after delivery, not ten minutes later once `dueDeliveries` finally
   * agrees to look. A sweep that samples the edge only through
   * `dueDeliveries`'s own result can therefore never observe it before the
   * replay it was supposed to prevent. This is the set that sweep instead
   * walks EVERY tick of its own clock, independent of due-ness, purely to
   * keep `ingestedAt` current.
   */
  deliveredUnacked(): { id: number; toId: string; deliveredAt: number | null; ingestedAt: number | null }[] {
    return this.db.prepare(
      "SELECT id, toId, deliveredAt, ingestedAt FROM mail_deliveries WHERE state = 'delivered'",
    ).all() as { id: number; toId: string; deliveredAt: number | null; ingestedAt: number | null }[];
  }

  /** `WHERE state NOT IN ${TERMINAL_DELIVERY_SQL}` (fix — review finding 22,
   *  widened by a scoped-verify fix — a park must not be reopened either):
   *  `sweepMail` reads the row it is about to (re)send BEFORE
   *  `await sendPrompt(...)`, and writes the outcome AFTER — a window of
   *  several seconds to half a minute in which `POST /api/mail/:id/ack` can
   *  land on the SAME row via `markAcked`, exactly finding 22's race. The
   *  identical window also lets a PARK land on the row: `POST
   *  /api/runs/:id/close` -> `cancelOutstandingDeliveries`, or `sweepMail`'s
   *  own replay-ceiling/reaped-recipient calls to `rejectDelivery` below —
   *  all write `state='rejected'` from a SEPARATE code path than the one
   *  whose in-flight send this row belongs to. `!= 'acked'` alone let that
   *  in-flight send's `ok` resolve AFTER the park committed and overwrite it
   *  right back to `state='delivered'`, leaving the row self-contradictory
   *  (`rejectCode` non-null, `state='delivered'`) and — the harm
   *  `cancelOutstandingDeliveries` exists to prevent — re-eligible for
   *  `dueDeliveries`'s replay arm again: wave N's mail replaying into wave
   *  N+1's freshly `/clear`-ed context. `'acked'` and `'rejected'` are this
   *  build's only two states a send racing a concurrent writer must never
   *  reopen; every other three-writers-of-this-column guard
   *  (`rejectDelivery` below) carries the identical `NOT IN` list for the
   *  same reason. `markAcked` itself refuses a terminal row in its own
   *  `WHERE` for the identical reason (see its own docstring). */
  markDelivered(id: number, at: number): DeliveryWrite {
    return this.writeDelivery(id,
      // The gate columns clear IN THE SAME STATEMENT as the move (D-792), so
      // the existing `state NOT IN (...)` guard covers them too and a row the
      // guard skips keeps its gate. A second UPDATE could clear a gate off a
      // row this one declined to touch.
      // The park columns (D-5838) clear in the same statement for the same
      // reason: a delivered row is not parked, and the park's own probe and
      // escalation read `parkedAt` alone.
      "state = 'delivered', deliveredAt = ?, " +
      'lastGate = NULL, gateCount = 0, gateSince = NULL, gateAt = NULL, ' +
      'parkedAt = NULL, parkReason = NULL, parkBox = NULL, parkEscalatedAt = NULL',
      [at], 'non-terminal');
  }

  /**
   * `mail_deliveries.replayCount + 1`, answered as a STATE (review finding
   * 20; union — Build 9b wave 0, D10 hole 4). Called by the sweep AFTER
   * `markDelivered`, and ONLY when the row it read was already `delivered`
   * before this send — i.e. this send was a REPLAY, not the first delivery.
   * Kept independent of `attempts` (`MAIL_MAX_ATTEMPTS`'s own docstring:
   * SEND FAILURES only) on purpose: without a separate counter,
   * spec:174-177's replay-until-ack has no ceiling at all once a delivery
   * succeeds even once — `MAIL_PACE`'s cooldown only SPACES the injections, it
   * was never a bound on their number, and a delivery that keeps succeeding
   * can never fail its way into `MAIL_MAX_ATTEMPTS`. This is the ceiling
   * that lets a delivery no one ever acks eventually reach
   * `rejected('undeliverable')` — the spec's own terminal state, otherwise
   * structurally unreachable for exactly the deliveries that succeed.
   *
   * `AND state NOT IN ${TERMINAL_DELIVERY_SQL}` — the same guard every other
   * writer of this table carries (`markDelivered`/`backOff`/`rejectDelivery`
   * above and below), closing the same seconds-to-half-a-minute window in
   * which an ack or a park lands from a separate code path between the
   * sweep's read and this write. And the RETURN is a union, not a bare
   * number, because the guard alone would hand the caller the row's
   * unchanged count — a value that reads as "not yet at the ceiling" for a
   * row already parked: two conditions, one value, at a seam (D10: "the
   * union is the fix; the guard alone is not"). `{state:'terminal'}` also
   * answers for a row that does not exist at all — collapsed deliberately
   * and stated here rather than papered over: nothing in this tree DELETEs
   * from `mail_deliveries` (D10's own measurement — "bound the producer,
   * never the record"), and the single caller's handling of the two is
   * identical (skip the ceiling check), so the collapse is of two conditions
   * no caller distinguishes.
   */
  bumpReplayCount(id: number): { state: 'counted'; replayCount: number } | { state: 'terminal' } {
    if (!this.writeDelivery(id, 'replayCount = replayCount + 1', [], 'non-terminal').changed) return { state: 'terminal' };
    return {
      state: 'counted',
      replayCount: (this.db.prepare('SELECT replayCount FROM mail_deliveries WHERE id = ?')
        .get(id) as { replayCount: number }).replayCount,
    };
  }

  /** The `UserPromptSubmit` edge (`hookstate.ts:23-34`). Deliberately does
   *  NOT touch `deliveredAt` — a REPLAY re-dates the clock through its own
   *  fresh `markDelivered` call, and `dueDeliveries`'s `MAX(...)` above is
   *  what combines the two rather than either writer clobbering the other's
   *  column. `AND state NOT IN ${TERMINAL_DELIVERY_SQL}` (Build 9b wave 0, D10
   *  hole 3): shielded until now only by its caller's query filter
   *  (`deliveredUnacked()` selects `delivered` rows) — a filter is a
   *  courtesy of one caller, a guard is a property of the row; the same
   *  ack-or-park-lands-mid-window race every sibling writer here already
   *  guards against. */
  markIngested(id: number, at: number): DeliveryWrite {
    return this.writeDelivery(id, 'ingestedAt = ?', [at], 'non-terminal');
  }

  /** Refuses — and NAMES the refusal — when already acked, absent, or PARKED
   *  (D-1410). An ack is idempotent, but the CALLER (the ack route) needs to
   *  know whether ITS call was the one that landed, so a double-ack (or a late
   *  ack racing a park) answers honestly rather than reporting success twice;
   *  and it needs the two refusals APART, which one boolean could not give it.
   *  `'rejected'` joins `'acked'` in the refusal (fix — scoped-verify H2): a
   *  park is a DECISION that this delivery is done — undeliverable, and
   *  terminal — the same reason `markDelivered` above and `rejectDelivery`
   *  below both refuse to reopen a `'rejected'` row; an ack landing after
   *  `POST /api/runs/:id/close` ->
   *  `cancelOutstandingDeliveries` (or a replay-ceiling/reaped-recipient
   *  park) already committed had no such guard, so it flipped the row to
   *  `{state:'acked', rejectCode:'undeliverable'}` — self-contradictory, and
   *  the gap `markDelivered`'s own docstring already claimed shut ("`acked`
   *  and `rejected` are this build's only two states a concurrent writer
   *  must never reopen... `markAcked` itself refuses a terminal row in its
   *  own `WHERE` for the identical reason") before this fix made that claim
   *  true here too. Harmless for replay either way (`dueDeliveries` selects
   *  neither `acked` nor `rejected`), but a row is not allowed to claim both
   *  an ack and a park happened to it.
   *
   *  ONE NAMED EXCEPTION (orchestrator ruling I2, part (b)): a row whose
   *  rejection is EXACTLY the replay-ceiling park — `rejectCode:'undeliverable'`
   *  and `lastError:MAIL_REPLAY_CEILING_ERROR`, the two columns
   *  `watch.ts`'s `sweepMail` writes together and only there — may still be
   *  acked. D-67/H2 above refuse a LATE ack racing a park so a
   *  self-contradictory row can never appear silently; this is a DIFFERENT
   *  act, requested explicitly, well after the park already committed and
   *  nothing is racing it: the recipient FINALLY SEEING an abandoned message
   *  is exactly what "acked" means, and the resulting row — `state:'acked'`,
   *  its park still readable in `lastError` — is the honest record of both
   *  things that happened to it, in order. The match is narrow and exact
   *  (both columns, not merely `state='rejected'`) so no OTHER park —
   *  `cancelOutstandingDeliveries`'s `'run closed'`, the never-delivered
   *  `MAIL_MAX_ATTEMPTS` park, an `enter-ignored` park — is ever let back in
   *  through this door; every one of those stays refused, unchanged.
   *
   *  THE GUARD IS NOW IN THE `WHERE`, not in the two `if`s that used to precede
   *  the write, and the I2(b) exception rides in the same clause as an `OR` on
   *  both columns. The SELECT no longer DECIDES — it only LABELS a refusal the
   *  UPDATE already made, which closes the read-then-write window this method
   *  carried: in-process it was airtight (synchronous `DatabaseSync`, no
   *  `await` between the two statements), but that safety was a property of the
   *  runtime, not of the row, and one added `await` would have removed it
   *  silently. An out-of-vocabulary `state` token still passes — the negative
   *  form is true of anything that is not in `TERMINAL_DELIVERY_STATES` — which
   *  is exactly the behaviour this method had before and is deliberately NOT
   *  changed here: whether an unnameable state is terminal is an open design
   *  question (D-1406), and answering it inside a refactor
   *  would be deciding it by accident. */
  markAcked(id: number, at: number): MarkAckedResult {
    // UPDATE FIRST, then label. One statement decides; the read that follows is
    // only there to say WHICH refusal it was.
    const w = this.writeDelivery(id,
      'state = ?, ackedAt = ?, lastGate = NULL, gateCount = 0, gateSince = NULL, gateAt = NULL',
      ['acked', at], 'ack');
    if (w.changed) return { ok: true, state: 'acked' };
    const row = this.db.prepare('SELECT state, lastError FROM mail_deliveries WHERE id = ?')
      .get(id) as { state: string; lastError: string | null } | undefined;
    if (!row) return { ok: false, why: 'absent' };
    const state: MailDeliveryState = isMailDeliveryState(row.state) ? row.state : 'unknown';
    if (row.state === 'acked') return { ok: false, why: 'already-acked', state };
    return { ok: false, why: 'parked', state, lastError: row.lastError };
  }

  /** `WHERE state NOT IN ${TERMINAL_DELIVERY_SQL}` (fix — scoped-verify H1, the
   *  same guard `markDelivered`/`rejectDelivery` below carry): this is the
   *  sweep's own SEND-FAILURE path, resolving on `sendPrompt`'s own delayed
   *  timeline, so a send that was in flight when a SEPARATE park
   *  (`cancelOutstandingDeliveries` on close, or this same sweep's own
   *  replay-ceiling/reaped-recipient `rejectDelivery`) already landed on the
   *  row could still resolve after it and clobber the park's own
   *  `lastError` (and bump `attempts`) even though `rejectDelivery`'s guard
   *  already protects `state`/`rejectCode` from that identical race. Left
   *  unguarded, that was exactly the gap `rejectDelivery`'s own docstring
   *  below claims closed for "a second writer" in general — true of
   *  `rejectDelivery` itself, false of this method until this fix.
   *  `dueDeliveries` never reads `attempts`/`lastError` on a `rejected` row
   *  (selected by neither arm), so the harm before this fix was a
   *  cosmetically wrong `lastError`/`attempts` on an already-closed row,
   *  never a resurrected replay — guarded anyway, for the same reason every
   *  other writer of this column is: the row's recorded reason for its own
   *  terminal state should name the write that actually caused it.
   *
   *  `countsAsAttempt` (default `true`): `false` belongs to four refusal paths
   *  that are not send failures. The registry-unmeasurable and tmux-unknown
   *  branches never reach `sendPrompt`; D-2369's `auto-continue-armed` hold and
   *  the stall watch's `turn-running` hold reach it but refuse before any
   *  keystroke. `attempts` is SEND-FAILURE budget (`MAIL_MAX_ATTEMPTS`'s own
   *  docstring): none may march toward the park ceiling of a failed prompt. */
  backOff(id: number, lastError: string, nextAttemptAt: number, countsAsAttempt = true): DeliveryWrite {
    return this.writeDelivery(id, 'attempts = attempts + ?, lastError = ?, nextAttemptAt = ?',
      [countsAsAttempt ? 1 : 0, lastError, nextAttemptAt], 'non-terminal');
  }

  /**
   * The stall watch's hold-3 read (spec 2026-09-29 §4.2 hold 3): the LATEST
   * `nextAttemptAt` over still-outstanding deliveries to `toId` that the mail
   * sweep backed off because the recipient's pane had an auto-continue armed
   * (`AUTO_CONTINUE_ARMED_LAST_ERROR`, a `backOff` reason and never a
   * `MailGate`), or null when there is none. The lane subtracts
   * `MAIL_ARMED_HOLD_MS` in `watch.ts`, where that constant is private, to get
   * the hold's START; this read derives no time of its own. OUTSTANDING ONLY
   * (`OUTSTANDING_STATES_SQL`, named in the reader walk above): an acked or
   * parked row is not a hold on anyone. `nextAttemptAt` is CAST and proven
   * (D-2545), so an unrepresentable value answers in words rather than
   * throwing out of the lane.
   */
  autoContinueHeldUntil(toId: string): { ok: true; until: number | null } | { ok: false; kind: Extract<StallReadFailure, 'delivery-unreadable'>; detail: string } {
    const row = this.db.prepare(
      'SELECT CAST(MAX(nextAttemptAt) AS TEXT) AS untilText FROM mail_deliveries ' +
      `WHERE toId = ? AND lastError = ? AND state IN ${OUTSTANDING_STATES_SQL}`,
    ).get(toId, AUTO_CONTINUE_ARMED_LAST_ERROR) as { untilText: string | null } | undefined;
    if (row === undefined || row.untilText === null) return { ok: true, until: null };
    const until = persistedInt(row.untilText, 'delivery nextAttemptAt');
    return until.ok ? { ok: true, until: until.value } : { ok: false, kind: 'delivery-unreadable', detail: until.detail };
  }

  /**
   * D-792: WHAT REFUSED THIS DELIVERY, recorded without changing what happens
   * to it. `sweepMail` calls this at every ordinary gate; it writes four
   * columns and reads none of them back into a decision.
   *
   * NOT A BACKOFF AND NOT AN ATTEMPT. `nextAttemptAt` is untouched, so the row
   * stays due on the next sweep exactly as it did before — an ordinary gate is
   * expected to hold for a busy session and must never approach
   * `MAIL_MAX_ATTEMPTS`. `attempts` is untouched for the same reason: it is
   * SEND-FAILURE budget (its own docstring), and no send was attempted here.
   * The two gates that ALSO back off call this in ADDITION, because "when may
   * this be retried" and "what refused it" are different questions and
   * collapsing them is the defect this repo bans by name.
   *
   * `sinceIfSame` is the row's CURRENT `gateSince`, handed in by the caller
   * from `dueDeliveries` rather than re-read here: a repeat of the same gate
   * keeps it, and a CHANGE of gate restarts it, because the question is "how
   * long has THIS gate been holding it", not "how long has it been stuck at
   * anything".
   */
  noteGate(id: number, gate: MailGate, now: number, same: boolean, sinceIfSame: number | null): DeliveryWrite {
    return this.writeDelivery(id,
      'lastGate = ?, gateAt = ?, gateCount = CASE WHEN ? THEN gateCount + 1 ELSE 1 END, gateSince = ?',
      [gate, now, same ? 1 : 0, same ? (sinceIfSame ?? now) : now], 'non-terminal');
  }

  /** `WHERE state NOT IN ${TERMINAL_DELIVERY_SQL}` (fix — review finding 22, the
   *  same ack-race guard `markDelivered` above now carries, applied to this
   *  writer's own unconditional `state` overwrite, and widened for the same
   *  reason): a `sendPrompt` failure resolving after a concurrent ack landed
   *  on the same row must not turn an ACKED message into a
   *  `rejected('undeliverable')` one, and — the scoped-verify addition — two
   *  parks racing the same row (e.g. `cancelOutstandingDeliveries` on close,
   *  and this same sweep's own replay-ceiling or reaped-recipient call to
   *  THIS method, both resolving against a row already parked by the other)
   *  must not let the SECOND clobber the first's `rejectCode`/`lastError`
   *  with a different, later reason. `state != 'acked'` alone let that
   *  second write through unconditionally; a park is terminal exactly the
   *  way `'acked'` is, so it needs the identical protection. */
  rejectDelivery(id: number, code: MailRejectCode, lastError: string): DeliveryWrite {
    return this.writeDelivery(id,
      "state = 'rejected', rejectCode = ?, lastError = ?, lastGate = NULL, gateCount = 0, gateSince = NULL, gateAt = NULL",
      [code, lastError], 'non-terminal');
  }

  /**
   * PARK a never-delivered row (D-5838, #754): the recipient is alive but
   * its input box would not take the nudge. The row stays `queued` — so every
   * outstanding-state reader still counts it, and an older build retries it as
   * an ordinary row — and gains the park columns. `parkedAt` keeps the FIRST
   * park's time across re-parks (`COALESCE`), which is what the escalation and
   * the 24 h ceiling are measured from; `parkReason` and `parkBox` are always the
   * latest. `attempts` advances like a `backOff` that counts. Guarded to an
   * outstanding row never delivered: a delivered row never parks (its replay
   * backs off unbounded, `MAIL_MAX_ATTEMPTS`'s own docstring). Answers whether
   * the row was written.
   */
  parkDelivery(id: number, reason: string, box: string | null, now: number, nextAttemptAt: number): DeliveryWrite {
    return this.writeDelivery(id,
      'attempts = attempts + 1, lastError = ?, nextAttemptAt = ?, parkedAt = COALESCE(parkedAt, ?), parkReason = ?, parkBox = ?',
      [reason, nextAttemptAt, now, reason, box], 'outstanding', 'deliveredAt IS NULL');
  }

  /** Hold a parked row to its timer WITHOUT an attempt (D-5838): an
   *  `enter-ignored` park whose box still holds what it held when it parked is
   *  re-examined by every gate on the timer, but nothing is pressed or typed. */
  holdParked(id: number, nextAttemptAt: number): DeliveryWrite {
    return this.writeDelivery(id, 'nextAttemptAt = ?', [nextAttemptAt], 'outstanding',
      'parkedAt IS NOT NULL AND deliveredAt IS NULL');
  }

  /** Wake a parked row now (D-5838): the sweep's box probe saw the box change. */
  wakeParked(id: number, now: number): DeliveryWrite {
    return this.writeDelivery(id, 'nextAttemptAt = ?', [now], 'outstanding',
      'parkedAt IS NOT NULL AND deliveredAt IS NULL AND nextAttemptAt > ?', [now]);
  }

  /** Record the park's ONE operator escalation (D-5838). Answers true only for
   *  the call that wrote it, so a second sweep — or a restart — never pushes a
   *  second time. */
  markParkEscalated(id: number, at: number): DeliveryWrite {
    return this.writeDelivery(id, 'parkEscalatedAt = ?', [at], 'outstanding',
      'parkedAt IS NOT NULL AND deliveredAt IS NULL AND parkEscalatedAt IS NULL');
  }

  /** Absorb the park's operator escalation into a more specific notice
   *  (D-5841, #755): the brief-not-taken notice has told the claimant and pushed
   *  the operator about this delivery, so its park — now, or a later one —
   *  escalates nothing more. Unlike `markParkEscalated` it needs no `parkedAt`:
   *  a brief still on its failure ladder at 10 minutes parks after the notice.
   *  Writes only an outstanding, never-delivered row not yet escalated, and a
   *  delivery clears it with the other park columns. */
  absorbParkEscalation(id: number, at: number): DeliveryWrite {
    return this.writeDelivery(id, 'parkEscalatedAt = ?', [at], 'outstanding',
      'deliveredAt IS NULL AND parkEscalatedAt IS NULL');
  }

  /** Set a parked row's box baseline when the park could not read it (D-5838,
   *  verification round): `parkBox` NULL means UNKNOWN, and the first reading
   *  after the park becomes what later readings are compared against. Writes
   *  only while it is still NULL, so it never moves a known baseline. */
  baselineParkBox(id: number, box: string): DeliveryWrite {
    return this.writeDelivery(id, 'parkBox = ?', [box], 'outstanding',
      'parkedAt IS NOT NULL AND deliveredAt IS NULL AND parkBox IS NULL');
  }

  /** Every outstanding PARKED row, due or not (D-5838): the sweep probes their
   *  boxes, escalates and applies the ceiling on every pass, not only when a
   *  row's own timer comes round. Never-delivered rows only, like every park
   *  writer here: a delivered row that still carries park columns (written by
   *  an older build after a rollback) is not parked. */
  parkedDeliveries(): { id: number; mailId: number; toId: string; parkedAt: number; parkReason: string | null;
                        parkBox: string | null; parkEscalatedAt: number | null; nextAttemptAt: number }[] {
    return this.db.prepare(
      'SELECT id, mailId, toId, parkedAt, parkReason, parkBox, parkEscalatedAt, nextAttemptAt ' +
      `FROM mail_deliveries WHERE state IN ${OUTSTANDING_STATES_SQL} AND parkedAt IS NOT NULL AND deliveredAt IS NULL ORDER BY id`,
    ).all() as unknown as { id: number; mailId: number; toId: string; parkedAt: number; parkReason: string | null;
                            parkBox: string | null; parkEscalatedAt: number | null; nextAttemptAt: number }[];
  }

  /** Every UNLANDED wave brief of an ACTIVE run (D-5841, #755), for the mail
   *  sweep's brief pass: the brief's LATEST delivery has no `ingestedAt` and is
   *  not `acked`, it was queued at or after `since`, and its run carries no
   *  `brief-not-taken` row yet. `retried` is whether the run carries its
   *  `brief-retry` row. A read only; the pass's writes are its own. */
  unlandedBriefs(since: number): UnlandedBrief[] {
    const rows = this.db.prepare(
      'SELECT r.id AS runId, r.program AS program, r.wave AS wave, r.waveOf AS waveOf, ' +
      'd.id AS deliveryId, m.id AS mailId, d.toId AS toId, m.at AS queuedAt, d.state AS state, ' +
      'd.deliveredAt AS deliveredAt, d.parkedAt AS parkedAt, d.parkReason AS parkReason, ' +
      'd.lastGate AS lastGate, d.lastError AS lastError, ' +
      'EXISTS (SELECT 1 FROM run_events e WHERE e.runId = r.id AND e.detail = ?) AS retried ' +
      'FROM mail m JOIN runs r ON r.id = m.runId ' +
      'JOIN mail_deliveries d ON d.id = (SELECT MAX(x.id) FROM mail_deliveries x WHERE x.mailId = m.id) ' +
      "WHERE m.fromId = 'coordinator' AND m.subject = ? AND m.at >= ? " +
      `AND r.state NOT IN ${INACTIVE_RUN_STATES_SQL} ` +
      "AND d.ingestedAt IS NULL AND d.state != 'acked' " +
      'AND NOT EXISTS (SELECT 1 FROM run_events e WHERE e.runId = r.id AND e.detail = ?) ' +
      'ORDER BY r.id',
    ).all(BRIEF_RETRY_DETAIL, WAVE_BRIEF_SUBJECT, since, BRIEF_NOTICE_DETAIL) as unknown as
      (Omit<UnlandedBrief, 'retried'> & { retried: number })[];
    return rows.map((r) => ({ ...r, retried: Number(r.retried) === 1 }));
  }

  /** D-8292 (#119): every run at `dispatched` whose worker has TAKEN its wave brief moves to `working`, in one
   *  transaction (`briefwatch.ts`'s `BRIEF_TAKEN_START_PREFIX` says why). Taken is the brief watch's word: a delivery of
   *  a mail naming the run, with the brief's subject, addressed to the run's own session, that reached `ingestedAt` or
   *  was acked. The sender is not read, so a brief the coordinator sent by hand after a refused `/clear` counts too.
   *  The earliest such delivery is the one named. The move goes through `advanceInner`, the one state writer, as
   *  `'sweep'`; the SELECT and the writes share the transaction, so a run the coordinator moved in between is never
   *  read as `dispatched`. Answers the runs it moved, for the sweep's log line. */
  startRunsOnTakenBrief(): { runId: number; deliveryId: number; how: BriefTakenHow }[] {
    const from: RunState = 'dispatched';
    return tx(this.db, () => {
      const rows = this.db.prepare(
        'SELECT r.id AS runId, MIN(d.id) AS deliveryId FROM runs r ' +
        'JOIN mail m ON m.runId = r.id JOIN mail_deliveries d ON d.mailId = m.id ' +
        "WHERE r.state = ? AND m.subject = ? AND d.toId = r.sessionId AND (d.ingestedAt IS NOT NULL OR d.state = 'acked') " +
        'GROUP BY r.id ORDER BY r.id',
      ).all(from, WAVE_BRIEF_SUBJECT) as unknown as { runId: number; deliveryId: number }[];
      const started: { runId: number; deliveryId: number; how: BriefTakenHow }[] = [];
      for (const row of rows) {
        const d = this.db.prepare('SELECT ingestedAt FROM mail_deliveries WHERE id = ?').get(row.deliveryId) as
          { ingestedAt: number | null } | undefined;
        const how: BriefTakenHow = d?.ingestedAt != null ? 'ingested' : 'acked';
        const adv = this.advanceInner(row.runId, 'working', 'sweep', briefTakenStartDetail(row.deliveryId, how));
        if (adv.ok) started.push({ runId: row.runId, deliveryId: row.deliveryId, how });
      }
      return started;
    });
  }

  recordRejection(r: { code: MailRejectCode | Extract<OverlordRefusal, 'request-not-yours'>; fromId?: string; fromUuid?: string; toId?: string;
                       runId?: number | null; kind?: string; subject?: string;
                       detail?: string }): void {
    this.db.prepare(
      'INSERT INTO mail_rejections (at, code, fromId, fromUuid, toId, runId, kind, subject, detail) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(Date.now(), r.code, r.fromId ?? null, r.fromUuid ?? null, r.toId ?? null, r.runId ?? null,
      r.kind ?? null, r.subject ?? null, r.detail ?? null);
  }

  /** Every recorded rejection, oldest first — spec:147-148's "a rejected
   *  message is a fact about the fleet" needs a row, not necessarily a
   *  reader; this file's own tests are today's only consumer (PR J's feed is
   *  the eventual one). `code` stays a raw `string`: `mail_rejections.code`
   *  is not one of D-8's five we-do-not-know columns (it is written only from
   *  a typed `MailRejectCode` today, but nothing here re-validates it — the
   *  same honesty `RunRowDb`'s comment gives every OTHER column that IS
   *  guarded, stated instead of silently cast). */
  rejections(): { id: number; at: number; code: string; fromId: string | null; fromUuid: string | null;
                 toId: string | null; runId: number | null; kind: string | null; subject: string | null;
                 detail: string | null }[] {
    return this.db.prepare(
      'SELECT id, at, code, fromId, fromUuid, toId, runId, kind, subject, detail ' +
      'FROM mail_rejections ORDER BY id',
    ).all() as { id: number; at: number; code: string; fromId: string | null; fromUuid: string | null;
                 toId: string | null; runId: number | null; kind: string | null; subject: string | null;
                 detail: string | null }[];
  }

  // ── feed (Task 10, orchestrator-added scope: the durable archive behind ────
  //    NotifyLog's in-memory ring — PR J interface 5)

  /** Newest rows to keep. Also the upper clamp `feedEvents` enforces on its
   *  own `limit` argument, so a route can never be made to walk (and
   *  JSON-stringify) more history than the table is ever allowed to hold. */
  private static readonly FEED_RETENTION = 2000;

  /**
   * Append one notify event to the durable feed, beside `NotifyLog.record`
   * (`FleetWatcher.pushOne`'s own call — see that method's docstring). ALL
   * kinds land here, not just `mail`/`run`: a scrollback that silently
   * dropped `ask`/`done`/`merged` would not be a scrollback. `epoch`/`seq`
   * are `NotifyLog`'s own pair AT RECORD TIME, mirrored for correlation —
   * this table's own `id` is what orders `feedEvents`, since `seq` alone
   * cannot: it resets to 0 on every epoch rotation (a restart with an
   * unreadable watermark file), so two rows from different epochs can carry
   * the same `seq`.
   *
   * Retention (newest `FEED_RETENTION`) is pruned in the SAME transaction as
   * the insert, so a reader can never observe more rows than the retention
   * promise, even mid-write.
   */
  recordFeedEvent(epoch: string, e: NotifyEvent, dedupeKey?: string): void {
    tx(this.db, () => {
      this.db.prepare(
        'INSERT INTO feed_events (epoch, seq, at, kind, sessionId, title, body, runId, dedupe_key) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      // D-5298 (spec §6.7): every body is redacted before it is archived — a child's command or question can carry a
      // token, and the feed outlives the push. The in-memory ring is the push's own copy; this is the durable one.
      // D-5860: the once-only key is stored HASHED, never redacted (departure `dedupe-key-unmasked`). It REFUSES
      // NOTHING: a key already present is archived again, because the archive never decides the ring (O11 (a)).
      ).run(epoch, e.seq, e.at, e.kind, e.sessionId, e.title, redactCommand(e.body), e.runId,
        dedupeKey === undefined ? null : feedDedupeHash(dedupeKey));
      this.db.prepare(
        'DELETE FROM feed_events WHERE id NOT IN (SELECT id FROM feed_events ORDER BY id DESC LIMIT ?)',
      ).run(CoordStore.FEED_RETENTION);
    });
  }

  /**
   * `GET /api/feed`'s reader — oldest-first (the route's own promise), `limit`
   * clamped into `(0, FEED_RETENTION]` so neither an absent/non-positive
   * value nor one past the table's own retention ceiling can be asked for.
   * `kind` is read back through `isNotifyKind` (review finding 2), degrading
   * an unrecognised token to `'unknown'` — the same guard `isRunState`/
   * `isProgramState`/`isMailDeliveryState` already give the other we-do-not-
   * know columns in this file, never a bare cast. `coord/schema.ts`'s header
   * comment used to exempt this column on the grounds that it is "written
   * only from a value this server itself already typed" — true only until a
   * rollback (`shared/api.ts`'s own rollback paragraph) puts this server
   * behind a store a NEWER build already wrote `feed_events.kind` into.
   */
  feedEvents(limit: number): NotifyEvent[] {
    const n = Number.isFinite(limit) && limit > 0
      ? Math.min(Math.floor(limit), CoordStore.FEED_RETENTION)
      : CoordStore.FEED_RETENTION;
    const rows = this.db.prepare(
      'SELECT seq, at, kind, sessionId, title, body, runId FROM ' +
      '(SELECT * FROM feed_events ORDER BY id DESC LIMIT ?) ORDER BY id ASC',
    ).all(n) as { seq: number; at: number; kind: string; sessionId: string; title: string;
                  body: string; runId: number | null }[];
    return rows.map((r) => ({
      seq: r.seq, at: r.at, kind: isNotifyKind(r.kind) ? r.kind : 'unknown', sessionId: r.sessionId,
      // Straight through, on `claimedBy`'s idiom in `hydrateRun`: an integer
      // column with no vocabulary has nothing to read it through, and NULL from
      // a row written before migration 10 means exactly what NULL means for a row
      // written after it — this event is about no run.
      title: r.title, body: r.body, runId: r.runId,
    }));
  }

  /**
   * D-5860 `notice-dedupe-key` (W1a plan, Task C1f; ARCH-55 #790): whether the feed archive holds a notice of this kind,
   * about this session, carrying this once-only key — the read-before-write "already sent" answer for a notice whose
   * wording may change while its event does not (OA-C3, ruled A: the label decides). The key is compared hashed, as
   * `recordFeedEvent` stored it, never through the body's redactor (departure `dedupe-key-unmasked`).
   *
   * `legacyBody`, when given, also matches a row written BEFORE the key existed (`dedupe_key IS NULL`) by its body, as
   * the body read this replaced did (departure `dedupe-key-legacy-text`), so the deploy itself re-sends nothing. The
   * body is compared in the form `recordFeedEvent` stored it, redacted (D-5298): a body carrying a token-shaped run is
   * archived masked, and a raw comparison would never match it. A keyed row is never matched by its body. Bounded by
   * `FEED_RETENTION` like every feed read: a row pruned out of the archive reads as never recorded.
   */
  hasNotice(kind: string, sessionId: string, dedupeKey: string, legacyBody?: string): boolean {
    const byKey = this.db.prepare(
      'SELECT 1 AS x FROM feed_events WHERE kind = ? AND sessionId = ? AND dedupe_key = ? LIMIT 1',
    ).get(kind, sessionId, feedDedupeHash(dedupeKey));
    if (byKey !== undefined) return true;
    if (legacyBody === undefined) return false;
    const byBody = this.db.prepare(
      'SELECT 1 AS x FROM feed_events WHERE kind = ? AND sessionId = ? AND dedupe_key IS NULL AND body = ? LIMIT 1',
    ).get(kind, sessionId, redactCommand(legacyBody));
    return byBody !== undefined;
  }

  /**
   * `GET /api/feed?program=<slug>`'s reader — the events of one programme,
   * oldest-first and clamped exactly as `feedEvents` clamps its own, through
   * the `feed_events.runId` migration 10 added.
   *
   * The subquery against `runs` — `runId IN (SELECT id FROM runs WHERE program
   * = ?)` — is the filter, and it is why a programless event —
   * an `ask`, a `done`, a `merged`, a `coord`, every kind that is about a
   * SESSION rather than a run — never appears here. That is not a gap: those
   * events belong to no programme, and the unfiltered `feedEvents` above is
   * where they live. A row whose `runId` names a run that has since been
   * deleted would drop too; nothing in this tree deletes a run.
   */
  feedEventsForProgram(program: string, limit: number): NotifyEvent[] {
    const n = Number.isFinite(limit) && limit > 0
      ? Math.min(Math.floor(limit), CoordStore.FEED_RETENTION)
      : CoordStore.FEED_RETENTION;
    const rows = this.db.prepare(
      'SELECT f.seq AS seq, f.at AS at, f.kind AS kind, f.sessionId AS sessionId, ' +
      'f.title AS title, f.body AS body, f.runId AS runId FROM (' +
      'SELECT * FROM feed_events WHERE runId IN (SELECT id FROM runs WHERE program = ?) ' +
      'ORDER BY id DESC LIMIT ?) f ORDER BY f.id ASC',
    ).all(program, n) as { seq: number; at: number; kind: string; sessionId: string;
                           title: string; body: string; runId: number | null }[];
    return rows.map((r) => ({
      seq: r.seq, at: r.at, kind: isNotifyKind(r.kind) ? r.kind : 'unknown', sessionId: r.sessionId,
      title: r.title, body: r.body, runId: r.runId,
    }));
  }

  // ── notify lanes (Task 10): what FleetWatcher polls to raise `mail`/`run` ──
  //    NotifyEvent pushes — level-triggered watermarks, the same shape every
  //    other lane in this build uses for "what is new since I last looked".

  /** `mail_deliveries`'s current high-water id — `FleetWatcher`'s priming read
   *  (its own `tick()`'s "no storm on boot" rule, extended to the mail lane
   *  per spec's restart semantics), so a restart does not re-notify for every
   *  delivery already queued before this process started. */
  maxMailDeliveryId(): number {
    return (this.db.prepare('SELECT COALESCE(MAX(id), 0) AS m FROM mail_deliveries').get() as { m: number }).m;
  }

  /**
   * Every `mail_deliveries` row with `id > sinceId`, oldest first — mail
   * queued since `FleetWatcher` last looked, regardless of whether the
   * delivery lane (`sweepMail`) has attempted injection yet: spec:243-244's
   * push fires "at queue time (the message exists and is a record then), not
   * at injection — otherwise a message that never becomes deliverable is a
   * fact nothing recorded."
   *
   * `mailId` (for the push's non-collapsing tag, spec:236-237) and
   * `deliveryId` (the watermark's own unit) are deliberately BOTH returned —
   * two independent `AUTOINCREMENT` sequences, the same D-41 reason
   * `setDeliveryEnvelope`'s own comment gives for never assuming they walk
   * together. `workspace`/`project` come from the delivery's RUN when one is
   * named (`mail.runId`, nullable) — the common case, worker<->coordinator
   * mail inside a wave — and are `null` for ad-hoc mail with no run context;
   * the caller degrades both (`workspace ?? toId` for the title, same as
   * `pushOne`'s own fallback chains elsewhere in this file's callers).
   *
   * `fromId` and `runId` (fix round 1, item 1) ride beside `kind`/`subject`
   * for the identical reason: the caller (`FleetWatcher.pushNewMail`) needs
   * them to run `isAskNudgeMail` (`coord/rundefs.ts`) per row — the ask
   * pre-emption lane's own nudge mail must record but never push, and that
   * predicate's shape is exactly `fromId`/`runId`/`subject`. `runId` here is
   * the RAW column (nullable), never coalesced through the `LEFT JOIN` the
   * way `project`/`workspace` are — those degrade because they have no
   * meaning without a run; `runId` itself is the fact the predicate needs
   * verbatim, null included.
   *
   * `runSessionId` (stall watch wave 1) is the RUN's worker, `runs.sessionId`
   * off the same `LEFT JOIN`: null for run-less mail and for a run not yet
   * dispatched. `pushNewMail`'s stall reply bind needs it, because a reply's own
   * `fromId` is only a CLAIM to be the worker, and the bind checks that claim
   * against the run. Additive: every existing reader ignores it.
   */
  mailQueuedSince(sinceId: number): { deliveryId: number; mailId: number; toId: string; fromId: string;
                                       /** The MAIL row's own `toId` (a role word for a role-addressed mail), beside the delivery's `toId`. */
                                       mailToId: string;
                                       runId: number | null; kind: string; subject: string;
                                       project: string | null; workspace: string | null;
                                       runSessionId: string | null }[] {
    return this.db.prepare(
      'SELECT d.id AS deliveryId, m.id AS mailId, d.toId, m.toId AS mailToId, m.fromId, m.runId, m.kind, m.subject, ' +
      'r.project, r.workspace, r.sessionId AS runSessionId ' +
      'FROM mail_deliveries d JOIN mail m ON m.id = d.mailId LEFT JOIN runs r ON r.id = m.runId ' +
      'WHERE d.id > ? ORDER BY d.id',
    ).all(sinceId) as { deliveryId: number; mailId: number; toId: string; fromId: string; mailToId: string; runId: number | null;
                         kind: string; subject: string; project: string | null; workspace: string | null;
                         runSessionId: string | null }[];
  }

  /** `run_events`'s current high-water id — same priming role as
   *  `maxMailDeliveryId`, over the run-transition notify lane. */
  maxRunEventId(): number {
    return (this.db.prepare('SELECT COALESCE(MAX(id), 0) AS m FROM run_events').get() as { m: number }).m;
  }

  /**
   * Every `run_events` row with `id > sinceId`, oldest first, joined back to
   * the run it belongs to — spec:243-244's `run` push copy needs `state`,
   * `workspace ?? project`, `program:<slug> wave <n>/<of>`, all of which live
   * on `runs` already (`program` IS the slug — `runs.program REFERENCES
   * programs(slug)`; the copy names the slug, never the program's title, so
   * no join to `programs` is needed here, unlike `RUN_ROW_COLUMNS`'s own
   * join for `programTitle`).
   *
   * `sessionId` rides straight off `runs.sessionId` (nullable — a run can
   * transition, e.g. `planned` -> `failed`, before dispatch ever mints one);
   * the caller (`FleetWatcher`) skips a row with no session rather than
   * guess one, since presence-gating and the push's own target both need a
   * real session id.
   */
  runEventsSince(sinceId: number): { eventId: number; runId: number; fromState: string; toState: string;
                                      sessionId: string | null;
                                      project: string; workspace: string | null; program: string;
                                      wave: number; waveOf: number | null;
                                      /** D-8077: who caused the move and its detail, so the push lane can tell a lane's
                                       *  `expired:*` close (record-only) from a person's. */
                                      causedBy: string; detail: string | null }[] {
    return this.db.prepare(
      'SELECT re.id AS eventId, re.runId, re.fromState, re.toState, r.sessionId, r.project, r.workspace, ' +
      'r.program, r.wave, r.waveOf, re.causedBy, re.detail ' +
      'FROM run_events re JOIN runs r ON r.id = re.runId ' +
      'WHERE re.id > ? ORDER BY re.id',
    ).all(sinceId) as { eventId: number; runId: number; fromState: string; toState: string;
                         sessionId: string | null;
                         project: string; workspace: string | null; program: string;
                         wave: number; waveOf: number | null; causedBy: string; detail: string | null }[];
  }

  // ── disaster recovery (spec:82-85) ─────────────────────────────────────────

  /**
   * Rebuild a program's runs from the three artefacts that survive the database:
   * the markdown ledger (`docs/superpowers/programs/<slug>.md`, parsed by the
   * CALLER — nothing machine-reads it in ccrc, and this signature is what keeps
   * that true: it takes a parsed shape, never a path), the registry row, and
   * `.prhistory`.
   *
   * The drill is a TEST, not an operator tool, and its value is a constraint on
   * future columns: a column that cannot be reconstructed from these three
   * turns `coord-store.test.ts` red and has to justify itself in the diff.
   *
   * Two judgment calls the input does not fully pin, since the registry names
   * only the CURRENT state of one workspace, not each wave's own history:
   *  - every rebuilt run shares the registry's `sessionId`/`workspace`/
   *    `branch` — true by construction under D-1 (a session id is stable
   *    across waves; only its harness uuid rotates on `/clear`).
   *  - `.prhistory` entries fold onto the LAST wave that closed with this
   *    branch, not distributed across every closed wave — the honest
   *    approximation of "whatever `foldPrLineage` would have stored at THAT
   *    close" when the close-time snapshots themselves were lost with the
   *    database. A wave that has not closed gets `[]`, and that is NOT a
   *    stand-in: nothing has folded into it yet (`_reg_read`'s
   *    three-answer ladder).
   *
   * A THIRD rule (deviation D-11, found in Task 3 review — the plan's own
   * Step-4 rule 2, dropped on first landing): the LAST wave's state is read
   * from the hold, not guessed from the ledger alone. A wave with no handoff
   * commit is `working` ONLY while `registry.held` says the workspace is
   * still claimed for it; if the hold is gone too, nothing backs a live
   * session and calling it `working` would fabricate one — `spec:82-85`'s
   * "nothing is invented" for the DB-lost path applies to the STATE column
   * exactly as much as to any other field. Such a wave is `failed`: the
   * honest "this did not complete and nothing is running it", not a silent
   * default that also keeps counting against `capsUsage().running` forever.
   * Every wave BEFORE the last one is expected to already carry a handoff
   * commit (the ledger is append-only); the fallback below only ever matters
   * for the last one.
   *
   * A FOURTH rule (fix, found in Task 3 review): the `working` wave — and
   * ONLY that one — gets `dispatchedAt` bound to the reconstruction time,
   * the same honest-approximation reasoning `openedAt` already uses. Without
   * this, `capsUsage().running`'s `dispatchedAt IS NOT NULL` predicate
   * (below) could never count a rebuilt run no matter its state, so the very
   * run a disaster rebuild most needs the cap to see — a live session
   * surviving the database loss — was invisible to it; the THIRD rule's own
   * justification above ("keeps counting against `capsUsage().running`
   * forever" as the reason a hold-less last wave is `failed` rather than a
   * silently-defaulted `working`) only became true once this bound
   * `dispatchedAt` for `working`. A `done` or `failed` wave stays
   * `dispatchedAt = null`: it holds no live session for the cap to count,
   * and stamping the reconstruction time on a wave that in reality
   * dispatched long ago would falsify its dispatch time.
   *
   * A FIFTH thing this does NOT carry (D-2352): `programs.homeProject`. None of the
   * three artefacts this rebuilds from names a
   * home — the ledger header carries the slug and title, the registry a
   * project, `.prhistory` a branch — so the programme row this INSERT writes
   * stores a NULL home, exactly like a programme that never had one.
   * `setProgramHome`'s `WHERE homeProject IS NULL` then backfills whatever the
   * NEXT open is told, and `home-mismatch` cannot fire until then: a DB loss
   * forgets the home, and the recovery is the coordinator naming the right one
   * on that next open, not something this procedure can parse from what
   * survives. Named in `reconstruction-drill.test.ts`'s `UNRECOVERABLE`.
   */
  reconstruct(input: {
    ledger: { slug: string; title: string;
              waves: { wave: number; of: number; handoffCommit: string | null }[] };
    registry: { sessionId: string; project: string; workspace: string;
                branch: string; held: string | null };
    prHistory: readonly PrLineageEntry[];
  }): RunRow[] {
    return tx(this.db, () => {
      const now = Date.now();
      // D-8181: a rebuilt programme is a legacy one, so it opens runs with no plan (`planRequired` 0). Minted through the
      // lifecycle's one writer with no coordinator (spec §3: `reconstruct` has no claimant to bind), and no flow pin (Flows wave 2).
      lifecycle.mintInTx(this.db, { slug: input.ledger.slug, title: input.ledger.title, state: 'active', planRequired: 0,
        actor: { kind: 'system', id: 'reconstruct' }, why: 'rebuilt from the ledger', flowPin: 'none' }, now);

      const doneWaves = input.ledger.waves.filter((w) => w.handoffCommit !== null);
      const lastDoneWave = doneWaves.length > 0 ? doneWaves[doneWaves.length - 1] : null;
      const matchingLineage = input.prHistory.filter((e) => e.branch === input.registry.branch);
      const lastWave = input.ledger.waves[input.ledger.waves.length - 1];

      const ids: number[] = [];
      for (const wave of input.ledger.waves) {
        // The hold-based rule (D-11, above) applies ONLY to the last wave; a
        // done wave is always `done` regardless of position, matching the
        // original formula for every wave that HAS a handoff commit.
        const state: RunState = wave.handoffCommit !== null
          ? 'done'
          : wave === lastWave && input.registry.held === null
            ? 'failed'
            : 'working';
        const prLineage = wave === lastDoneWave ? matchingLineage : [];
        // Fix, found in Task 3 review (see the fourth rule in this method's
        // docstring): ONLY the `working` wave carries a live session, so only
        // it gets `dispatchedAt` bound — the reconstruction time stands in
        // for the real dispatch time nothing in the ledger preserves.
        const dispatchedAt = state === 'working' ? now : null;
        // `coordProject` is deliberately NOT reconstructed: it is a measurement
        // taken at open time from a registry record that may no longer exist,
        // and inventing one here would be a placement nobody measured. A
        // reconstructed run reads as unstamped, which the policy already handles.
        const res = this.db.prepare(
          'INSERT INTO runs (program, wave, waveOf, project, sessionId, workspace, branch, state, ' +
          'dispatchedAt, claimedBy, openedAt, handoffCommit, prLineage) ' +
          'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ).run(
          input.ledger.slug, wave.wave, wave.of, input.registry.project,
          input.registry.sessionId, input.registry.workspace, input.registry.branch,
          state, dispatchedAt, null, now, wave.handoffCommit, JSON.stringify(prLineage),
        );
        ids.push(Number(res.lastInsertRowid));
      }
      // Rows this transaction just inserted, read back through the measured
      // read (D-2545). A row the rebuild itself produced that cannot be read
      // back must ROLL THE WHOLE RECONSTRUCTION BACK rather than be returned
      // half-typed — the throw is inside `tx()`, which is what makes that true.
      // Unreachable by construction (AUTOINCREMENT has just assigned these ids
      // in this same transaction); it exists so a drift fails loudly.
      return ids.map((id) => {
        const read = this.run(id);
        if (!read.ok) throw new Error(`reconstruct: ${read.detail}`);
        if (read.run === null) throw new Error('reconstruct: a row this transaction inserted read back absent');
        return read.run;
      });
    });
  }

  /* ── the lifecycle journal mirror (build 9) ────────────────────────────── */

  /**
   * Every generation this mirror has ever seen, retired ones included — the
   * retired rows are what make "this generation was rotated away with N bytes
   * undrained" answerable a year later.
   */
  journalGenerations(): JournalGeneration[] {
    const rows = this.db.prepare(
      'SELECT gen, firstSeenAt, lastSweepAt, cursor, size, retired ' +
      'FROM lifecycle_generations ORDER BY gen',
    ).all() as (Omit<JournalGeneration, 'retired'> & { retired: number })[];
    return rows.map((r) => ({ ...r, retired: r.retired !== 0 }));
  }

  /**
   * ONE TRANSACTION FOR THE ROWS AND THE CURSOR, and that is the whole of D6's
   * "the cursor is an optimisation, never a correctness input": it is advanced
   * only inside the same `tx()` as the rows it covers, so it can never move
   * past uncommitted data. A cursor hoisted out of here — even one line above
   * the loop, in its own transaction — is the mutant `lifecycle-store.test.ts`
   * exists to kill.
   *
   * `INSERT OR IGNORE` against the two partial unique indexes is what makes
   * idempotency INTRINSIC rather than positional: a parsed line dedupes on its
   * own `uid`, and a uid-less one on its bytes within its generation. Neither
   * is a function of where in the file the line happened to sit, so re-reading
   * a generation from offset 0 is always no-op-or-catch-up.
   *
   * Returns how many rows actually LANDED — the caller logs nothing on 0,
   * which is the ordinary answer for a sweep that only advanced a cursor.
   *
   * `badoutcome` rides alongside `badact` in the column list — added to
   * `MIGRATIONS[2]` and `JournalRow` by a fix round after this brief was
   * written, because ccd writes it today and `LifecycleEvent.badoutcome`
   * already requires it on every `MirroredLifecycleEvent`. Dropping it here
   * would silently lie on every row where ccd wrote one.
   */
  ingestJournal(input: {
    readonly gen: string;
    readonly rows: readonly JournalRow[];
    readonly cursor: number;
    readonly size: number;
    readonly at: number;
  }): number {
    return tx(this.db, () => {
      const ins = this.db.prepare(
        'INSERT OR IGNORE INTO lifecycle_events ' +
        '(uid, gen, at, ingestedAt, act, badact, outcome, badoutcome, verb, sessionId, tx, refusal, ' +
        'detail, truncated, obsJson, decJson, measJson, raw) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      );
      let inserted = 0;
      for (const r of input.rows) {
        const res = ins.run(
          r.uid, input.gen, r.at, input.at, r.act, r.badact, r.outcome, r.badoutcome, r.verb,
          r.sessionId, r.tx, r.refusal, r.detail, r.truncated ? 1 : 0,
          r.obs === null ? null : JSON.stringify(r.obs),
          r.dec === null ? null : JSON.stringify(r.dec),
          r.meas === null ? null : JSON.stringify(r.meas),
          r.raw,
        );
        inserted += Number(res.changes);
      }
      this.db.prepare(
        'INSERT INTO lifecycle_generations (gen, firstSeenAt, lastSweepAt, cursor, size, retired) ' +
        'VALUES (?, ?, ?, ?, ?, 0) ' +
        'ON CONFLICT(gen) DO UPDATE SET lastSweepAt = excluded.lastSweepAt, ' +
        'cursor = excluded.cursor, size = excluded.size, retired = 0',
      ).run(input.gen, input.at, input.at, input.cursor, input.size);
      return inserted;
    });
  }

  /** A hole in the mirror, recorded rather than skipped (D6). Never pruned:
   *  the gap outlives the generation it is about, which is the only reason it
   *  is worth writing down.
   *
   *  `lostFrom`/`lostTo` are taken AS GIVEN, never constructed here: the
   *  coupling invariant (both null, or both numbers) is `mirrorplan.ts`'s
   *  private `coupledLoss` helper's job, at the one call site that builds a
   *  `PlannedGap`. This method is a pure write of whatever pair its caller
   *  already produced, so it does not re-derive — and cannot drift from —
   *  that invariant. */
  recordGap(g: {
    readonly at: number; readonly gen: string; readonly reason: LifecycleGapReason;
    readonly detail: string; readonly lostFrom: number | null; readonly lostTo: number | null;
  }): void {
    this.db.prepare(
      'INSERT INTO lifecycle_gaps (at, gen, reason, detail, lostFrom, lostTo) ' +
      'VALUES (?, ?, ?, ?, ?, ?)',
    ).run(g.at, g.gen, g.reason, g.detail, g.lostFrom, g.lostTo);
  }

  /** RETIRE, NEVER DELETE. A retired generation's cursor and size are the
   *  evidence behind its gap row; destroying them would destroy the record of
   *  what was lost, which is the same mistake `ws-restore` made until wave 3. */
  retireGeneration(gen: string, at: number): void {
    this.db.prepare(
      'UPDATE lifecycle_generations SET retired = 1, lastSweepAt = ? WHERE gen = ?',
    ).run(at, gen);
  }

  /** Bounded like `FEED_RETENTION` is, and for the same reason: a route that
   *  can be asked for the whole table is a route that can be asked for 90 MB. */
  static readonly LIFECYCLE_PAGE_MAX = 500;

  /** The column list, named ONCE. `SELECT *` is banned in this directory —
   *  naming every column is exactly what makes "an older build ignores unknown
   *  columns" true rather than aspirational. Includes `badoutcome`, added to
   *  the schema by a fix round after this brief was written — omitting it
   *  here would silently drop the outcome-side degrade token on every read. */
  private static readonly LC_COLS =
    'id, uid, gen, at, ingestedAt, act, badact, outcome, badoutcome, verb, sessionId, tx, refusal, ' +
    'detail, truncated, obsJson, decJson, measJson, raw';

  /**
   * One session's past tense, oldest-first, newest-`limit` window.
   *
   * ORDERED BY THIS TABLE'S OWN `id`, NEVER BY `at`. `at` is CCD's clock and is
   * nullable; `id` is monotonic across a generation rotation. `feed_events`
   * already relies on the identical argument for `GET /api/feed`.
   */
  lifecycleFor(q: { readonly sessionId?: string | null; readonly limit?: number }): MirroredLifecycleEvent[] {
    const raw = q.limit ?? CoordStore.LIFECYCLE_PAGE_MAX;
    const n = Number.isFinite(raw) && raw > 0
      ? Math.min(Math.floor(raw), CoordStore.LIFECYCLE_PAGE_MAX)
      : CoordStore.LIFECYCLE_PAGE_MAX;
    const c = CoordStore.LC_COLS;
    const rows = (q.sessionId
      ? this.db.prepare(
          `SELECT ${c} FROM (SELECT ${c} FROM lifecycle_events WHERE sessionId = ? ` +
          'ORDER BY id DESC LIMIT ?) ORDER BY id ASC',
        ).all(q.sessionId, n)
      : this.db.prepare(
          `SELECT ${c} FROM (SELECT ${c} FROM lifecycle_events ORDER BY id DESC LIMIT ?) ` +
          'ORDER BY id ASC',
        ).all(n)) as {
          uid: string | null; gen: string; at: number | null; ingestedAt: number;
          act: string; badact: string | null; outcome: string; badoutcome: string | null;
          verb: string | null; sessionId: string | null; tx: string | null;
          refusal: string | null; detail: string | null; truncated: number;
          obsJson: string | null; decJson: string | null; measJson: string | null; raw: string;
        }[];
    return rows.map((r) => CoordStore.reviveLifecycleRow(r));
  }

  /** One session's `create` rows ALONE, oldest-first, UNCAPPED by `LIFECYCLE_PAGE_MAX` (child-reclamation wave 4,
   *  spec §5.9).
   *  - Why uncapped: a failing child's ordinary window (`lifecycleFor`, 500 rows) scrolls past its own opening
   *    `create` in days of retried refusals, and the attention list's generation needs that row for the LIFE
   *    of the workspace.
   *  - Its one caller is the sweep's attention rows (`childReclaimAttentionGenerationRows`), which merge it into
   *    the window. The birth reads `lifecycleBirthEventsFor` instead, which adds the `purge` rows
   *    (spec §5.7).
   *  - Cost: bounded to one ACT. `lifecycle_by_session` is `(sessionId, id)`, so this still walks every row of
   *    the session (it filters `act` after the index narrows to the session), not a narrower index on `act`.
   *    The bound is on the SESSION, never the whole table.
   *  - It never answers the oldest `create`, which would skip every recycled slug (spec §5.7).
   *    `childReclaimGeneration` cuts "every create this session ever had" down to the CURRENT generation.
   *  - Same column set and same reviver as `lifecycleFor`: `reviveLifecycleRow` is the one definition both share. */
  lifecycleCreatesFor(sessionId: string): MirroredLifecycleEvent[] {
    const c = CoordStore.LC_COLS;
    const act: LifecycleAct = 'create';
    const rows = this.db.prepare(
      `SELECT ${c} FROM lifecycle_events WHERE sessionId = ? AND act = ? ORDER BY id ASC`,
    ).all(sessionId, act) as {
      uid: string | null; gen: string; at: number | null; ingestedAt: number;
      act: string; badact: string | null; outcome: string; badoutcome: string | null;
      verb: string | null; sessionId: string | null; tx: string | null;
      refusal: string | null; detail: string | null; truncated: number;
      obsJson: string | null; decJson: string | null; measJson: string | null; raw: string;
    }[];
    return rows.map((r) => CoordStore.reviveLifecycleRow(r));
  }

  /** THE ONE SPELLING of `lifecycleBirthEventsFor`'s statement. It is public so that its test reads the text this
   *  method runs: the hint is present, and the plan seeks. `INDEXED BY lifecycle_by_session` is
   *  `childReclaimEventsSql`'s idiom: the table is never pruned, so this read costs one session's own history. */
  static readonly LIFECYCLE_BIRTH_EVENTS_SQL =
    'SELECT id, act, at, measJson FROM lifecycle_events INDEXED BY lifecycle_by_session ' +
    `WHERE sessionId = ? AND act IN (${placeholders(LIFECYCLE_BIRTH_ACTS.length)}) AND outcome = ? ` +
    'ORDER BY id ASC';

  /** The birth's rows for one session (spec §5.7): every `done` `create` and every `done` `purge`, oldest
   *  first by the mirror's own `id`.
   *  - UNCAPPED, like `lifecycleCreatesFor` and for its reason: the opening create must stay findable for the
   *    life of the workspace.
   *  - A refused or intent row of either act is not returned. A refused ws-add minted nothing, and an intent
   *    without its done never completed.
   *  - It decides nothing. Which create opens the generation, and which purge follows it, is
   *    `childReclaimBornAt`'s decision.
   *  - It throws when the statement returns an act it never asked for. Every caller already reads a throw as
   *    unreadable. */
  lifecycleBirthEventsFor(sessionId: string): readonly LifecycleBirthEvent[] {
    const done: LifecycleOutcome = 'done';
    const rows = this.db.prepare(CoordStore.LIFECYCLE_BIRTH_EVENTS_SQL).all(sessionId, ...LIFECYCLE_BIRTH_ACTS, done) as
      { id: number; act: string; at: number | null; measJson: string | null }[];
    return rows.map((r) => {
      if (!isLifecycleBirthAct(r.act)) {
        throw new Error(`lifecycleBirthEventsFor: the statement returned act ${JSON.stringify(r.act)}, which it never asks for`);
      }
      return { id: r.id, act: r.act, at: r.at, uuid: reviveMeas(jsonOrNull(r.measJson))?.uuid ?? null };
    });
  }

  /** The reviver `lifecycleFor` and `lifecycleCreatesFor` share, extracted so
   *  a column gaining a field lands in both readers or neither — never one and
   *  not the other. Private and static: it touches no instance state. */
  private static reviveLifecycleRow(r: {
    uid: string | null; gen: string; at: number | null; ingestedAt: number;
    act: string; badact: string | null; outcome: string; badoutcome: string | null;
    verb: string | null; sessionId: string | null; tx: string | null;
    refusal: string | null; detail: string | null; truncated: number;
    obsJson: string | null; decJson: string | null; measJson: string | null; raw: string;
  }): MirroredLifecycleEvent {
    return {
      uid: r.uid, gen: r.gen, at: r.at, ingestedAt: r.ingestedAt,
      // Through the guards, never a cast — the same discipline `feedEvents`
      // gives `kind` and `programs()` gives `state`. A token a NEWER build
      // wrote lands somewhere honest, and `raw` still carries the bytes.
      act: isLifecycleAct(r.act) ? r.act : LC_ACT_UNKNOWN,
      badact: r.badact,
      outcome: isLifecycleOutcome(r.outcome) ? r.outcome : LC_OUTCOME_UNKNOWN,
      // `badact`'s twin. Same shape as `badact` above: a free-text echo of
      // whatever ccd (or this build's own degrade) wrote, never re-narrowed
      // here — narrowing already happened once, on the way in.
      badoutcome: r.badoutcome,
      verb: r.verb,
      // The COLUMN is `sessionId`; the WIRE event is `id`. One rename,
      // declared in `journalparse.ts` and undone here — see `ProvenancePair`.
      id: r.sessionId,
      tx: r.tx, refusal: r.refusal, detail: r.detail,
      truncated: r.truncated !== 0,
      // The SAME revivers the parser used on the way in: one definition, both
      // directions, and each returns a literal so a family gaining a field is
      // a compile error rather than a silently-dropped one.
      obs: reviveObs(jsonOrNull(r.obsJson)),
      dec: reviveDec(jsonOrNull(r.decJson)),
      meas: reviveMeas(jsonOrNull(r.measJson)),
      raw: r.raw,
    };
  }

  /** Every session id the lifecycle mirror holds a `reclaim` row for
   *  (child-reclamation wave 4, spec §5.9) — the NARROWING read before the
   *  sweep's per-session history reads: it asks `lifecycleFor`/
   *  `lifecycleCreatesFor` only for the listed rows in this set, so a registry
   *  full of non-children costs one statement a sweep, not one per row. A
   *  SUPERSET on purpose: it names ids whose only `reclaim` rows belong to an
   *  EARLIER workspace under a recycled slug (spec §5.6), and the generation
   *  fence (`childReclaimGeneration`) is what drops those — this method
   *  decides nothing about generations. The act is BOUND, typed against its
   *  union, so it is not a second hand-spelled literal. */
  childReclaimSessionIds(): Set<string> {
    const act: LifecycleAct = 'reclaim';
    const rows = this.db.prepare(
      'SELECT DISTINCT sessionId FROM lifecycle_events WHERE act = ? AND sessionId IS NOT NULL',
    ).all(act) as { sessionId: string }[];
    return new Set(rows.map((r) => r.sessionId));
  }

  /** The acts the reclaim chip's read returns (child-reclamation wave 5):
   *  `reclaim`, the act itself, and `create`, which fences one workspace
   *  generation from the next when ws-add hands a recycled slug out again
   *  (wave 4's `childReclaimGeneration`). Typed, so a rename in `LifecycleAct` is a
   *  compile error here rather than a silently empty read. */
  private static readonly CHILD_RECLAIM_EVENT_ACTS: readonly LifecycleAct[] = ['reclaim', 'create'];

  /** THE ONE SPELLING of `childReclaimEvents`' statement. Public so the test
   *  (`child-reclaim-events-store.test.ts`) reads the text this method runs, not
   *  a copy that could keep a hint the source dropped. It pins two things over
   *  that one text: the hint is PRESENT (a string assertion, because today's
   *  planner picks the index unhinted, so EXPLAIN alone cannot see the hint
   *  go), and the plan SEEKS rather than scans (EXPLAIN, which `NOT INDEXED`
   *  would turn into a scan).
   *
   *  `INDEXED BY lifecycle_by_session`, `recentProvenance`'s idiom: the table
   *  is NEVER PRUNED, so this read's cost must be bounded by the requested
   *  sessions' own histories, never by the table's. Today's planner picks the
   *  index unhinted. The hint keeps that independent of `ANALYZE` statistics. */
  static childReclaimEventsSql(sessions: number): string {
    return `SELECT ${CoordStore.LC_COLS} FROM lifecycle_events INDEXED BY lifecycle_by_session ` +
      `WHERE sessionId IN (${placeholders(sessions)}) ` +
      `AND act IN (${placeholders(CoordStore.CHILD_RECLAIM_EVENT_ACTS.length)}) ` +
      'ORDER BY sessionId, id';
  }

  /**
   * Every `reclaim` and `create` row of each requested session, oldest-first by
   * this table's own `id` (never `at`, which is ccd's nullable clock), for the
   * reclaim chip on `GET /api/runs` (child-reclamation wave 5, spec §5.9).
   *
   * ONE STATEMENT, WHATEVER THE ROW COUNT. The board read already spends
   * several statements per row (`runHealth`'s docstring prices a per-row read
   * at ~3,000 for one load), and a per-session loop here would add hundreds
   * more. Measured at planning: one `IN` statement was the cheapest of three
   * shapes at 100k and 500k rows.
   *
   * EVERY requested id gets an entry, `[]` included. A caller forced to supply
   * a default for a missing key is where an overloaded null is born
   * (`runHealth`'s rule). Duplicate ids are asked once.
   *
   * The GENERATION is not decided here. Which of these rows belong to a given
   * run's workspace is wave 4's `childReclaimGeneration`, the ONE fence
   * (spec §5.6: slugs recycle), a pure function with its own pin, because a
   * SQL fence costs three index walks per run where this read costs one per
   * session. Which of them decides is wave 4's `childReclaimLatest`, likewise.
   *
   * Rows revive through `reviveLifecycleRow`, the one mapper `lifecycleFor`
   * and `lifecycleCreatesFor` already share.
   */
  childReclaimEvents(sessionIds: readonly string[]): Map<string, MirroredLifecycleEvent[]> {
    const ids = [...new Set(sessionIds)];
    const out = new Map<string, MirroredLifecycleEvent[]>(ids.map((id) => [id, []]));
    // An empty request answers without a statement: nothing to ask the mirror.
    if (ids.length === 0) return out;
    const rows = this.db.prepare(CoordStore.childReclaimEventsSql(ids.length))
      .all(...ids, ...CoordStore.CHILD_RECLAIM_EVENT_ACTS) as unknown as Parameters<typeof CoordStore.reviveLifecycleRow>[0][];
    for (const r of rows) {
      if (r.sessionId !== null) out.get(r.sessionId)?.push(CoordStore.reviveLifecycleRow(r));
    }
    return out;
  }

  /** THE ONE SPELLING of `lifecycleReclaimRowsSince`'s statement, public so its test runs EXPLAIN over the
   *  text this method runs. `INDEXED BY lifecycle_by_at`, `recentProvenance`'s idiom and its reason: the
   *  table is NEVER PRUNED, and the planner prefers a scan that orders by `id` for free over a seek plus a
   *  sort. `at >= ?` also excludes an undated row, which the horizon cannot place. */
  static lifecycleReclaimRowsSinceSql(): string {
    return `SELECT ${CoordStore.LC_COLS} FROM lifecycle_events INDEXED BY lifecycle_by_at ` +
      'WHERE at >= ? AND act = ? AND sessionId IS NOT NULL ' +
      `AND (outcome = ? OR (outcome = ? AND refusal IN (${placeholders(CHILD_RECLAIM_LEAF_FAILED_TOKENS.length)}))) ` +
      'AND (measJson IS NOT NULL OR truncated = 1) ORDER BY id';
  }

  /**
   * The kept-leaf item's SOURCE (child-reclamation spec §5.6, §5.9): every `reclaim` row ccd dated at or
   * after `atMs` that may carry the two kept-leaf keys. These are a `done`, or a failure whose token is one
   * of `CHILD_RECLAIM_LEAF_FAILED_TOKENS` (the act completed, then only the purge failed), carrying a `meas`
   * or cut to fit. ONE statement, bounded by the window and never by the table. Oldest first, by this
   * table's own `id`.
   *
   * Nothing is decided here: which row of an id stands, what it kept and what ends it are L1's
   * (`childReclaimLeafKept`). Each row keeps `meas` and `truncated` exactly as the mirror holds them, so a
   * cut line and a line with nothing measured never collapse into one value.
   */
  lifecycleReclaimRowsSince(atMs: number): ChildReclaimLeafSourceRow[] {
    const act: LifecycleAct = 'reclaim';
    const done: LifecycleOutcome = 'done';
    const failed: LifecycleOutcome = 'failed';
    const rows = this.db.prepare(CoordStore.lifecycleReclaimRowsSinceSql())
      .all(atMs, act, done, failed, ...CHILD_RECLAIM_LEAF_FAILED_TOKENS) as unknown as
        ({ id: number } & Parameters<typeof CoordStore.reviveLifecycleRow>[0])[];
    return rows.flatMap((r) => {
      // The WHERE excludes both; the row type cannot know it.
      if (r.sessionId === null || r.at === null) return [];
      const e = CoordStore.reviveLifecycleRow(r);
      return [{ id: r.id, sessionId: r.sessionId, at: r.at, outcome: e.outcome, refusal: e.refusal,
        truncated: e.truncated, meas: e.meas, detail: e.detail }];
    });
  }

  /** THE ONE SPELLING of `lifecycleLeafEndsFor`'s statement. `INDEXED BY lifecycle_by_session`, as
   *  `childReclaimEventsSql` is: the cost is bounded by the asked sessions' own histories. */
  static lifecycleLeafEndsSql(sessions: number): string {
    return 'SELECT id, sessionId, act, at, truncated, measJson FROM lifecycle_events INDEXED BY lifecycle_by_session ' +
      `WHERE sessionId IN (${placeholders(sessions)}) AND act IN (?, ?) AND outcome = ? ORDER BY sessionId, id`;
  }

  /** What may END a kept-leaf item (spec §5.9): each asked id's `done` `create` and `collect` rows, oldest
   *  first, with the mirror's id and ccd's nullable `at`. ONE statement whatever the id count. EVERY asked
   *  id gets an entry, `[]` included (`childReclaimEvents`' rule). Whether a row FOLLOWS an item's source,
   *  and whether a create is placed, are L1's.
   *
   *  A `collect` row's line goes to L1 RAW (path-identity spec §3.4): the stored `measJson` and the cut flag are
   *  handed to `childReclaimLeafEndRead`, never a value revived from them, because the reader needs the cut flag
   *  beside the text. The store decides nothing: what the line says of the leaf, and whether that ends the item,
   *  are L1's. The two acts are L1's one spelling, `CHILD_RECLAIM_LEAF_END_ACTS`. */
  lifecycleLeafEndsFor(sessionIds: readonly string[]): Map<string, ChildReclaimLeafEndRow[]> {
    const ids = [...new Set(sessionIds)];
    const out = new Map<string, ChildReclaimLeafEndRow[]>(ids.map((id) => [id, []]));
    if (ids.length === 0) return out;
    const { create, collect } = CHILD_RECLAIM_LEAF_END_ACTS;
    const done: LifecycleOutcome = 'done';
    const rows = this.db.prepare(CoordStore.lifecycleLeafEndsSql(ids.length))
      .all(...ids, create, collect, done) as
        { id: number; sessionId: string; act: string; at: number | null; truncated: number; measJson: string | null }[];
    for (const r of rows) {
      if (r.act === create) out.get(r.sessionId)?.push({ id: r.id, act: create, at: r.at });
      else if (r.act === collect) {
        out.get(r.sessionId)?.push({ id: r.id, act: collect, at: r.at, leaf: childReclaimLeafEndRead(r.measJson, r.truncated !== 0) });
      }
    }
    return out;
  }

  /** THE JOURNAL CLAUSE'S ONE READ (workspace lifecycle spec 2026-09-24 §5.4, the dead-coordinator lane): for each
   *  asked claimant, its rows of the acts the clause reads (`DEAD_COORDINATOR_JOURNAL_ACTS`), in this table's own id
   *  order (INGEST order — the clause itself orders them by generation, then this id), and whether the mirror holds
   *  ANY row for it — "no history at all" is a fact the clause turns on (an absent row with none is unmeasured), and it is not the same fact as "none of the clause's acts". TWO
   *  statements whatever the claimant count, each `INDEXED BY lifecycle_by_session` (`recentProvenance`'s idiom: the
   *  table is never pruned). EVERY asked id gets an entry. A failing read THROWS, and the lane reads that as
   *  `unreadable` — never as no history. */
  deadCoordinatorJournalRows(sessionIds: readonly string[]): Map<string, { rows: DeadCoordinatorJournalRow[]; hasHistory: boolean }> {
    const ids = [...new Set(sessionIds)];
    const out = new Map<string, { rows: DeadCoordinatorJournalRow[]; hasHistory: boolean }>(
      ids.map((id) => [id, { rows: [], hasHistory: false }]));
    if (ids.length === 0) return out;
    const rows = this.db.prepare(
      `SELECT ${CoordStore.LC_COLS} FROM lifecycle_events INDEXED BY lifecycle_by_session ` +
      `WHERE sessionId IN (${placeholders(ids.length)}) AND act IN (${placeholders(DEAD_COORDINATOR_JOURNAL_ACTS.length)}) ` +
      'ORDER BY sessionId, id',
    ).all(...ids, ...DEAD_COORDINATOR_JOURNAL_ACTS) as unknown as Parameters<typeof CoordStore.reviveLifecycleRow>[0][];
    for (const r of rows) {
      const e = r.sessionId === null ? undefined : out.get(r.sessionId);
      if (e === undefined) continue;
      const ev = CoordStore.reviveLifecycleRow(r);
      e.rows.push({ act: ev.act, outcome: ev.outcome, at: ev.at, gen: ev.gen, dec: ev.dec, meas: ev.meas, raw: ev.raw });
    }
    const any = this.db.prepare(
      'SELECT DISTINCT sessionId FROM lifecycle_events INDEXED BY lifecycle_by_session ' +
      `WHERE sessionId IN (${placeholders(ids.length)})`,
    ).all(...ids) as { sessionId: string }[];
    for (const r of any) { const e = out.get(r.sessionId); if (e !== undefined) e.hasHistory = true; }
    return out;
  }

  /** EVERY generation the mirror recorded lost bytes in, distinct, one statement — the dead-coordinator lane's journal
   *  trust (workspace lifecycle spec §5.4, the departure `journal-loss-reads-as-unmeasured`): a gap in a generation
   *  that is not older than a claimant's last successful spawn may have lost a deliberate act. Never limited: a gap
   *  the read did not return is a gap the lane would trust past. A failing read THROWS, and the lane trusts nothing. */
  lifecycleGapGens(): string[] {
    return (this.db.prepare('SELECT DISTINCT gen FROM lifecycle_gaps').all() as { gen: string }[]).map((r) => r.gen);
  }

  /** The holes, newest-first — a timeline with a hole in it says so. */
  lifecycleGaps(limit = 100): LifecycleGap[] {
    const n = Number.isFinite(limit) && limit > 0
      ? Math.min(Math.floor(limit), CoordStore.LIFECYCLE_PAGE_MAX)
      : 100;
    const rows = this.db.prepare(
      'SELECT at, gen, reason, detail, lostFrom, lostTo FROM lifecycle_gaps ORDER BY id DESC LIMIT ?',
    ).all(n) as {
      at: number; gen: string; reason: string; detail: string;
      lostFrom: number | null; lostTo: number | null;
    }[];
    return rows.map((r) => ({
      at: r.at, gen: r.gen,
      reason: isLifecycleGapReason(r.reason) ? r.reason : 'unknown',
      detail: r.detail, lostFrom: r.lostFrom, lostTo: r.lostTo,
    }));
  }

  /** What `/api/fleet/health` reports so the operator sees the growth coming
   *  (D8). `oldestAt` IS the reconstruction horizon: below it the mirror holds
   *  history the flat file no longer does. `AS n` and not `AS rows` — `ROWS`
   *  is a SQLite window-frame keyword and only parses here as a fallback
   *  identifier. */
  lifecycleStats(): {
    rows: number; oldestAt: number | null; newestAt: number | null;
    generations: number; gaps: number;
  } {
    const e = this.db.prepare(
      'SELECT count(*) AS n, MIN(at) AS oldestAt, MAX(at) AS newestAt FROM lifecycle_events',
    ).get() as { n: number; oldestAt: number | null; newestAt: number | null };
    const g = this.db.prepare('SELECT count(*) AS c FROM lifecycle_generations').get() as { c: number };
    const p = this.db.prepare('SELECT count(*) AS c FROM lifecycle_gaps').get() as { c: number };
    return { rows: e.n, oldestAt: e.oldestAt, newestAt: e.newestAt, generations: g.c, gaps: p.c };
  }

  /**
   * The pairs `divergence.provenance-mismatch` weighs — rows carrying BOTH a
   * kernel-observed actor class and a declared surface. NOTHING IS DECIDED
   * HERE: `corroboration()` (L0) is the only function allowed to relate the
   * families, and `divergence.ts` is where it is called. This is a read.
   *
   * `json_extract` rather than a second column pair: the families ride as JSON
   * precisely because they never merge, and two more columns would be two more
   * places for a newer ccd's field to be dropped.
   *
   * MAPPED, NOT CAST. `json_extract` answers whatever the JSON held — a
   * number, a boolean, a null — and `as unknown as ProvenancePair[]` would
   * launder that past the only narrowing door there is. A row whose class or
   * surface is not a string cannot be modelled AS A PAIR, and an unmodellable
   * value is not a disagreement, so it is dropped here rather than raised
   * downstream.
   */
  recentProvenance(sinceAt: number, limit: number): ProvenancePair[] {
    const n = Number.isFinite(limit) && limit > 0 ? Math.min(Math.floor(limit), 1000) : 500;
    const rows = this.db.prepare(
      "SELECT sessionId AS id, at, json_extract(obsJson, '$.cg') AS obsClass, " +
      // `INDEXED BY lifecycle_by_at`, FORCED rather than left to the planner
      // (Tasks 40/41 review, F1). Measured on an in-memory `node:sqlite` with
      // 500,000 rows over 30 days (~1.5-2yr of growth at schema.ts's own ~90
      // MB/year — this table is NEVER PRUNED): a bare `CREATE INDEX
      // lifecycle_by_at ON lifecycle_events(at)`, with NO hint, is not enough
      // -- SQLite still chose `SCAN lifecycle_events` (confirmed with and
      // without `ANALYZE`), because the WHERE column (`at`) and the ORDER BY
      // column (`id`) differ and the planner prefers the scan order that
      // satisfies `ORDER BY id DESC` for free over paying for an explicit
      // sort, even when that scan is the more expensive plan by orders of
      // magnitude. `INDEXED BY` does not change what this query MEANS —
      // `ORDER BY lifecycle_events.id DESC` below is untouched, byte for
      // byte, so every existing behaviour (the alias-shadowing note two
      // lines down included) still holds. It only forces the ACCESS PATH:
      // seek the `at` index to the window's lower bound (`SEARCH … USING
      // INDEX lifecycle_by_at (at>?)`), then sort ONLY the rows that
      // survived the WHERE (bounded by the window, never by table size) into
      // a temp b-tree for `id DESC` (`USE TEMP B-TREE FOR ORDER BY`).
      // Verified array-order-IDENTICAL to the unindexed query, row for row,
      // on three datasets: a realistic under-limit window, an out-of-order
      // two-generation case built specifically to prove `at` and `id` order
      // can diverge, and that same case pushed past the `limit` where a
      // reshaped `ORDER BY at DESC` (the alternative considered and
      // rejected) would have picked a DIFFERENT top-N.
      "json_extract(decJson, '$.surface') AS decSurface " +
      'FROM lifecycle_events INDEXED BY lifecycle_by_at ' +
      'WHERE sessionId IS NOT NULL AND obsJson IS NOT NULL AND decJson IS NOT NULL ' +
      // `lifecycle_events.id`, QUALIFIED: `id` is now an output alias for
      // `sessionId`, and SQLite resolves a bare `ORDER BY id` to the alias —
      // which would order this window by session name instead of by arrival.
      'AND at IS NOT NULL AND at >= ? ORDER BY lifecycle_events.id DESC LIMIT ?',
    ).all(sinceAt, n) as {
      id: string; at: number | null; obsClass: unknown; decSurface: unknown;
    }[];
    return rows.flatMap((r) => (
      typeof r.obsClass === 'string' && typeof r.decSurface === 'string'
        ? [{ id: r.id, at: r.at, obsClass: r.obsClass, decSurface: r.decSurface }]
        : []
    ));
  }

  /* ── claims (build 9 wave 7, D11/D12) ──────────────────────────────────── */

  /** The column list, named ONCE — `SELECT *` is banned in this directory. */
  private static readonly CLAIM_COLS =
    'id, project, heldBy, heldByUuid, intent, runId, state, ' +
    'createdAt, renewedAt, expiresAt, hardExpiresAt, endedAt, endedBy, chainedFrom';

  /** One raw row + its path set -> the typed shape. `state` goes through
   *  `isClaimState`, never a cast — the same rule `hydrateRun`/`feedEvents`
   *  hold. `ClaimState` has no designated we-do-not-know member (the L0 pin:
   *  exactly four stored words), so a token a newer build wrote cannot be
   *  modelled AS A SUMMARY at all — `null`, and the list readers drop the row
   *  (`recentProvenance`'s rule: an unmodellable value is not a disagreement). */
  private hydrateClaim(r: {
    id: number; project: string; heldBy: string; heldByUuid: string | null;
    intent: string; runId: number | null; state: string; createdAt: number;
    renewedAt: number; expiresAt: number; hardExpiresAt: number;
    endedAt: number | null; endedBy: string | null; chainedFrom: number | null;
  }, paths: readonly string[]): ClaimSummary | null {
    if (!isClaimState(r.state)) return null;
    return {
      id: r.id, project: r.project, paths, heldBy: r.heldBy, heldByUuid: r.heldByUuid,
      intent: r.intent, runId: r.runId, state: r.state,
      createdAt: r.createdAt, renewedAt: r.renewedAt,
      expiresAt: r.expiresAt, hardExpiresAt: r.hardExpiresAt,
      endedAt: r.endedAt, endedBy: r.endedBy, chainedFrom: r.chainedFrom,
    };
  }

  /** A claim's path set, fixed at insert — `claim_paths.live` mirrors the
   *  parent's state, it never shrinks the set, so the read is by claimId
   *  alone and an ended claim keeps answering "held ON WHAT until it died". */
  private claimPaths(claimId: number): string[] {
    return (this.db.prepare(
      'SELECT path FROM claim_paths WHERE claimId = ? ORDER BY rowid',
    ).all(claimId) as { path: string }[]).map((r) => r.path);
  }

  private claimRow(id: number): ClaimSummary {
    const row = this.db.prepare(
      `SELECT ${CoordStore.CLAIM_COLS} FROM claims WHERE id = ?`,
    ).get(id) as Parameters<CoordStore['hydrateClaim']>[0] | undefined;
    if (row === undefined) throw new Error(`claims row ${id} vanished inside its own transaction`);
    const hydrated = this.hydrateClaim(row, this.claimPaths(id));
    // A row THIS transaction wrote carries this build's own state word.
    if (hydrated === null) throw new Error(`claims row ${id} unmodellable inside its own transaction`);
    return hydrated;
  }

  /**
   * Acquire (or renew) a set of path claims, as ONE transaction (D11) —
   * the two mechanisms IN THIS ORDER, so a reviewer does not read either
   * as redundant:
   *
   *  1. THE IN-TRANSACTION READ IS THE CAS. `tx()` is `BEGIN IMMEDIATE` and
   *     `DatabaseSync` has no async surface, so nothing can interleave
   *     between the read below and the inserts under it. `decideClaim` (L1)
   *     owns the conflict rule — exact match AND directory-prefix containment
   *     both ways (`shared` vs `shared/api.ts`), which no index can express.
   *  2. THE PARTIAL UNIQUE INDEX `claim_one_owner` IS THE BACKSTOP: if a
   *     future refactor ever loses the transaction, the failure is a LOUD
   *     constraint violation, never a silent duplicate.
   *
   * All-or-nothing (D12): five paths, one conflict ⇒ zero acquired, and the
   * refusal names EVERY conflicting path. A live claim this session already
   * holds on the exact path is RENEWED — intent re-written, lease re-armed,
   * never past the hard cap ("an intent can be written every ten minutes").
   *
   * `holderDeliverable` is the per-holder measurement the CALLER made
   * (`peerDeliverable` over records the route already holds) — the store
   * cannot measure the fleet, so when the caller did not either, the answer
   * on every conflict is the honest `'unknown'` (D9: unknown is not no).
   *
   * `callerLiveness` (D-8395) is the CALLER's own verdict, measured by the route the way the watcher's renew lane
   * measures a holder (`claimLivenessProbe`). Measured `running`, an own live claim inside its last `CLAIM_LEASE_MS`
   * before the hard cap that the request overlaps is RE-CHAINED (`rechainTargets`): the old row is released with
   * `endedBy 'rechained'` and a new row holds the same paths with a fresh lease and a fresh hard cap and
   * `chainedFrom` naming the old id. Any other verdict, or no measurement, is today's renewal, clipped at the cap.
   */
  claimAttempt(input: {
    project: string; paths: readonly string[]; sessionId: string; uuid: string;
    runId: number | null; intent: string; now?: number;
    holderDeliverable?: (sessionId: string) => PeerDeliverable;
    callerLiveness?: LivenessVerdict;
  }): ClaimAttemptResult {
    const now = input.now ?? Date.now();
    const callerLiveness = input.callerLiveness ?? 'unmeasurable';
    const deliverable = input.holderDeliverable ?? ((): PeerDeliverable => 'unknown');
    const answer = tx(this.db, () => {
      // 1 — expire lapsed rows IN THE SAME TX, then read, then insert (D11).
      this.expireLapsedInner(now);
      const liveRows = this.db.prepare(
        'SELECT id, heldBy, heldByUuid, intent, runId, expiresAt, hardExpiresAt FROM claims ' +
        "WHERE project = ? AND state = 'live' ORDER BY id",
      ).all(input.project) as { id: number; heldBy: string; heldByUuid: string;
                                intent: string; runId: number | null; expiresAt: number; hardExpiresAt: number }[];
      const livePaths = this.db.prepare(
        'SELECT claimId, path FROM claim_paths WHERE project = ? AND live = 1 ORDER BY rowid',
      ).all(input.project) as { claimId: number; path: string }[];
      const pathsOf = new Map<number, string[]>();
      for (const p of livePaths) {
        const list = pathsOf.get(p.claimId);
        if (list === undefined) pathsOf.set(p.claimId, [p.path]); else list.push(p.path);
      }
      // Object literals against the L1 interface — a `ClaimRow` member this
      // file forgets, or invents, is a compile error (the reviveFleetSession
      // mechanism, `decideClaim`'s own conflict literal holds it too).
      const live: ClaimRow[] = liveRows.map((c) => ({
        id: c.id, project: input.project, paths: pathsOf.get(c.id) ?? [],
        heldBy: c.heldBy, heldByUuid: c.heldByUuid, intent: c.intent, runId: c.runId,
        expiresAt: c.expiresAt, holderDeliverable: deliverable(c.heldBy),
      }));
      const decision = decideClaim(live, {
        project: input.project, paths: input.paths, sessionId: input.sessionId,
      });
      if ('refused' in decision) {
        return { ok: false as const, why: 'bad-path' as const, paths: decision.paths };
      }
      if ('conflict' in decision) {
        return { ok: false as const, why: 'conflict' as const, conflicts: decision.conflict };
      }
      // decideClaim's ok arm carries the NORMALIZED, deduped set — the only
      // spelling that may reach `claim_paths` (`normalizeClaimPath`, the
      // schema's own comment on the column).
      const paths = decision.paths;
      // The holder's own live claims: a requested path an own claim already
      // holds EXACTLY renews that whole claim (D12 ruling 3 — re-POSTing the
      // same paths re-writes intent AND re-arms the lease); only the paths no
      // own claim holds become a new row, so the backstop index never fires
      // on a legitimate re-declaration.
      //
      // D-8395 first: the own claims this attempt re-chains hold the requested paths equal to or inside theirs, so
      // those ride the chained row and neither renew nor become fresh.
      const mine = live.filter((c) => c.heldBy === input.sessionId);
      const hardOf = new Map(liveRows.map((c) => [c.id, c.hardExpiresAt]));
      const chain = rechainTargets(
        mine.map((c) => ({ ...c, hardExpiresAt: hardOf.get(c.id)! })), paths, now, callerLiveness);
      const chainIds = new Set(chain.map((c) => c.id));
      const renewIds: number[] = [];
      const fresh: string[] = [];
      for (const p of paths) {
        if (chain.some((c) => heldWithin(p, c.paths))) continue;
        const own = mine.find((c) => !chainIds.has(c.id) && c.paths.includes(p));
        if (own !== undefined) { if (!renewIds.includes(own.id)) renewIds.push(own.id); }
        else fresh.push(p);
      }
      const out: ClaimSummary[] = [];
      const rechained: ClaimRechain[] = [];
      const insertClaim = (chainedFrom: number | null, claimPaths: readonly string[]): number => {
        const res = this.db.prepare(
          'INSERT INTO claims (project, heldBy, heldByUuid, intent, runId, state, ' +
          'createdAt, renewedAt, expiresAt, hardExpiresAt, chainedFrom) ' +
          'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ).run(input.project, input.sessionId, input.uuid, input.intent, input.runId,
          'live', now, now, now + CLAIM_LEASE_MS, now + CLAIM_HARD_CAP_MS, chainedFrom);
        const claimId = Number(res.lastInsertRowid);
        const ins = this.db.prepare(
          'INSERT INTO claim_paths (claimId, project, path, live) VALUES (?, ?, ?, 1)');
        for (const p of claimPaths) ins.run(claimId, input.project, p);
        return claimId;
      };
      const RECHAINED: ClaimRechainEnd = 'rechained';
      for (const c of chain) {
        // The old row ends FIRST, mirror bit with it (`endClaim`'s pair), so the backstop index never sees two live
        // owners of one path; then the new row takes the old row's whole path set.
        this.db.prepare(
          "UPDATE claims SET state = 'released', endedAt = ?, endedBy = ? WHERE id = ? AND state = 'live'",
        ).run(now, RECHAINED, c.id);
        this.db.prepare('UPDATE claim_paths SET live = 0 WHERE claimId = ?').run(c.id);
        const to = insertClaim(c.id, c.paths);
        rechained.push({ from: c.id, to });
        out.push(this.claimRow(to));
      }
      for (const id of renewIds) {
        this.db.prepare(
          'UPDATE claims SET heldByUuid = ?, runId = ?, intent = ?, renewedAt = ?, ' +
          "expiresAt = MIN(?, hardExpiresAt) WHERE id = ? AND state = 'live'",
        ).run(input.uuid, input.runId, input.intent, now, now + CLAIM_LEASE_MS, id);
        out.push(this.claimRow(id));
      }
      if (fresh.length > 0) out.push(this.claimRow(insertClaim(null, fresh)));
      // D-8392: after the expiry above, so a lease that ran out unswept is already the lapse it is.
      const lapsedSince = ownLapsesUnder(
        this.lapsedClaimsSince(input.project, lapseWindowStart(now), input.sessionId),
        input.sessionId, paths, now);
      return { ok: true as const, claims: out, lapsedSince, rechained };
    });
    // Overlord W2 overlaps (plan w2-overlaps.md question 4, review F5): a refusal's collisions are recorded AFTER the claim's
    // own transaction committed, in one of their own, and a failed record is swallowed there, so this answer never changes.
    if (!answer.ok && answer.why === 'conflict') collisions.recordCollisionsAfterRefusal(this.db, input, answer.conflicts, now);
    return answer;
  }

  /** THE GUARD IS IN THE `WHERE`, not in the read above it — `setWorkItemState`'s
   *  exact shape and reason: `changes === 0` past a successful lookup means
   *  exactly one thing, the row was not live. One `tx()` for the state word
   *  AND the `claim_paths.live` mirror bit — the schema's own contract: the
   *  bit is written in the SAME transaction as every `claims.state`
   *  transition, or the partial index answers for a claim that no longer is. */
  private endClaim(id: number, state: 'released' | 'broken', by: string,
                   now: number): ClaimEndResult {
    return tx(this.db, () => {
      const row = this.db.prepare('SELECT state FROM claims WHERE id = ?').get(id) as
        { state: string } | undefined;
      if (!row) return { ok: false as const, why: 'unknown-claim' as const };
      const res = this.db.prepare(
        "UPDATE claims SET state = ?, endedAt = ?, endedBy = ? WHERE id = ? AND state = 'live'",
      ).run(state, now, by, id);
      if (Number(res.changes) === 0) {
        return { ok: false as const, why: 'not-live' as const,
                 state: isClaimState(row.state) ? row.state : null };
      }
      this.db.prepare('UPDATE claim_paths SET live = 0 WHERE claimId = ?').run(id);
      return { ok: true as const, state };
    });
  }

  /** Expire in the same transaction as every claim attempt — the
   *  `feed_events` prune-on-write idiom (D12): a claim route never sees a
   *  stale row even if the watcher is wedged. Hard cap FIRST, so a row past
   *  both bounds records the harder word. LAPSE, NEVER DELETE. Each lane
   *  flips the `claim_paths.live` mirror bit under the SAME predicate before
   *  re-wording the parent — one transition, one transaction, or the partial
   *  index answers for a claim that no longer is. */
  private expireLapsedInner(now: number): void {
    this.db.prepare(
      'UPDATE claim_paths SET live = 0 WHERE claimId IN ' +
      "(SELECT id FROM claims WHERE state = 'live' AND hardExpiresAt <= ?)",
    ).run(now);
    this.db.prepare(
      "UPDATE claims SET state = 'lapsed', endedAt = ?, endedBy = 'hard-cap' " +
      "WHERE state = 'live' AND hardExpiresAt <= ?",
    ).run(now, now);
    this.db.prepare(
      'UPDATE claim_paths SET live = 0 WHERE claimId IN ' +
      "(SELECT id FROM claims WHERE state = 'live' AND expiresAt <= ?)",
    ).run(now);
    this.db.prepare(
      "UPDATE claims SET state = 'lapsed', endedAt = ?, endedBy = 'expired' " +
      "WHERE state = 'live' AND expiresAt <= ?",
    ).run(now, now);
  }

  claimRelease(id: number, by: string, now: number = Date.now()): ClaimEndResult {
    return this.endClaim(id, 'released', by, now);
  }

  /** `POST /api/claims/:id/break` — a door the CLAIMANT is not the one to walk
   *  through (the `abandon` shape). Same mechanics as release; a different
   *  word, because "I am done" and "someone pried this open" are different
   *  facts a `?all=1` reader needs to tell apart. */
  claimBreak(id: number, by: string, now: number = Date.now()): ClaimEndResult {
    return this.endClaim(id, 'broken', by, now);
  }

  activeClaims(): ClaimSummary[] {
    const rows = this.db.prepare(
      `SELECT ${CoordStore.CLAIM_COLS} FROM claims WHERE state = 'live' ORDER BY id`,
    ).all() as Parameters<CoordStore['hydrateClaim']>[0][];
    return rows.flatMap((r) => this.hydrateClaim(r, this.claimPaths(r.id)) ?? []);
  }

  /** The no-project `?all=1` arm: every project's rows, ended included — the
   *  same verbatim read `claimsForProject(project, true)` gives one project,
   *  for the PWA's whole-fleet history call (`api.claims({all:true})`). */
  allClaims(): ClaimSummary[] {
    const rows = this.db.prepare(
      `SELECT ${CoordStore.CLAIM_COLS} FROM claims ORDER BY id`,
    ).all() as Parameters<CoordStore['hydrateClaim']>[0][];
    return rows.flatMap((r) => this.hydrateClaim(r, this.claimPaths(r.id)) ?? []);
  }

  /** `all` includes lapsed/released/broken rows — `?all=1`'s "held by X until
   *  it died" (D12: a destroyed claim is destroyed history). */
  claimsForProject(project: string, all = false): ClaimSummary[] {
    const rows = (all
      ? this.db.prepare(
          `SELECT ${CoordStore.CLAIM_COLS} FROM claims WHERE project = ? ORDER BY id`)
      : this.db.prepare(
          `SELECT ${CoordStore.CLAIM_COLS} FROM claims WHERE project = ? AND state = 'live' ORDER BY id`)
    ).all(project) as Parameters<CoordStore['hydrateClaim']>[0][];
    return rows.flatMap((r) => this.hydrateClaim(r, this.claimPaths(r.id)) ?? []);
  }

  /** D-8392: one project's `lapsed` rows that ended after `since` (`lapseWindowStart`), optionally one holder's — the
   *  recent-lapse readers' bounded read (`recentlyLapsedClaims` re-applies the window). */
  lapsedClaimsSince(project: string, since: number, heldBy?: string): ClaimSummary[] {
    const rows = (heldBy === undefined
      ? this.db.prepare(
          `SELECT ${CoordStore.CLAIM_COLS} FROM claims WHERE project = ? AND state = 'lapsed' AND endedAt > ? ORDER BY id`,
        ).all(project, since)
      : this.db.prepare(
          `SELECT ${CoordStore.CLAIM_COLS} FROM claims WHERE project = ? AND state = 'lapsed' AND endedAt > ? ` +
          'AND heldBy = ? ORDER BY id',
        ).all(project, since, heldBy)) as Parameters<CoordStore['hydrateClaim']>[0][];
    return rows.flatMap((r) => this.hydrateClaim(r, this.claimPaths(r.id)) ?? []);
  }

  /** The watcher's renew write (D12: no session-side heartbeat — the SERVER
   *  renews off records it already read). `MIN(?, hardExpiresAt)` is the 8 h
   *  bound no renewal can move; the `state = 'live'` guard keeps a racing
   *  lapse from being silently reopened. No `claim_paths` write: the state
   *  word does not change, so the mirror bit already tells the truth. */
  renewClaimRow(id: number, expiresAt: number, at: number): void {
    this.db.prepare(
      "UPDATE claims SET renewedAt = ?, expiresAt = MIN(?, hardExpiresAt) " +
      "WHERE id = ? AND state = 'live'",
    ).run(at, expiresAt, id);
  }

  /** LAPSE, NEVER DELETE (D12): the row survives with endedAt/endedBy, so
   *  `?all=1` can answer "held by X until it died". A destroyed claim is
   *  destroyed history. One `tx()` for the state word AND the
   *  `claim_paths.live` mirror bit — the schema's own contract, `endClaim`'s
   *  exact shape: the bit is written in the SAME transaction as every
   *  `claims.state` transition, or the partial index answers for a claim
   *  that no longer is. */
  lapseClaimRow(id: number, endedBy: string, at: number): void {
    tx(this.db, () => {
      const res = this.db.prepare(
        "UPDATE claims SET state = 'lapsed', endedAt = ?, endedBy = ? " +
        "WHERE id = ? AND state = 'live'",
      ).run(at, endedBy, id);
      if (Number(res.changes) > 0) {
        this.db.prepare('UPDATE claim_paths SET live = 0 WHERE claimId = ?').run(id);
      }
    });
  }

  /** Run close releases that run's claims IN THE CLOSE TRANSACTION (D12) —
   *  called from `closeRun` only, after the final advance has succeeded,
   *  beside the delivery cancellation it mirrors — and like that method it
   *  takes no `tx()` of its own, because it runs inside `closeRun`'s. The
   *  mirror-bit flip reads the parents through a subquery FIRST
   *  (`expireLapsedInner`'s idiom — it must see them while they still read
   *  live), then the parents take the released word. */
  releaseClaimsForRun(runId: number, at: number): void {
    this.db.prepare(
      'UPDATE claim_paths SET live = 0 WHERE claimId IN ' +
      "(SELECT id FROM claims WHERE runId = ? AND state = 'live')",
    ).run(runId);
    this.db.prepare(
      "UPDATE claims SET state = 'released', endedAt = ?, endedBy = 'run-closed' " +
      "WHERE runId = ? AND state = 'live'",
    ).run(at, runId);
  }

  /* ── the deviation ledger (build 9 wave 7, D8/D13) ─────────────────────── */

  ledgerFloor(project: string): { floor: number; evidence: string; updatedAt: number } | null {
    const row = this.db.prepare(
      'SELECT floor, evidence, updatedAt FROM ledger_floor WHERE project = ?',
    ).get(project) as { floor: number; evidence: string; updatedAt: number } | undefined;
    return row ?? null;
  }

  /** THE FLOOR ONLY EVER RISES (D13) — the conflict arm's WHERE clause is the
   *  mechanism, not caller discipline: a lower scan later (a plan deleted, a
   *  worktree's partial docs) can never walk allocation backward into numbers
   *  already handed out. */
  raiseLedgerFloor(project: string, floor: number, evidence: string, at: number): void {
    this.db.prepare(
      'INSERT INTO ledger_floor (project, floor, evidence, updatedAt) VALUES (?, ?, ?, ?) ' +
      'ON CONFLICT(project) DO UPDATE SET floor = excluded.floor, ' +
      'evidence = excluded.evidence, updatedAt = excluded.updatedAt ' +
      'WHERE excluded.floor > ledger_floor.floor',
    ).run(project, floor, evidence, at);
  }

  /**
   * Allocate `count` contiguous deviation numbers, as ONE transaction — and
   * the ORDER inside it is the design (D8):
   *
   *   THE FILE FIRST, THE COMMIT SECOND. `log.append` runs before the
   *   INSERTs, inside the same synchronous flow, so a crash — or the
   *   `PRIMARY KEY (project, n)` backstop firing under a future refactor
   *   that loses this transaction — leaves numbers in the file that the
   *   database never committed. Recovery is MAX(file, db): those numbers
   *   are SKIPPED, NEVER REISSUED. Gaps cost nothing; a reissue is the
   *   bb47c9e incident (394 D-ref lines rewritten under merge pressure).
   *
   * Fails shut until seeded (`409 not-seeded` at the route) — `openCoordDb`'s
   * own "refuse to start rather than open empty", one level up. The route
   * owns the 3× in-request retry on a thrown constraint violation.
   *
   * `log` is a PARAMETER, not a constructor field: the route holds the
   * process's one `LedgerLog` (`defaultLedgerLogPath()`), and tests hand in
   * fixture-homed ones — the same reason `dueDeliveries` takes `replayMs`
   * from its caller instead of owning policy here.
   */
  allocateDeviations(input: {
    project: string; count: number; title: string; allocatedTo: string;
    runId: number | null; now?: number;
  }, log: LedgerLog): AllocateResult {
    const now = input.now ?? Date.now();
    // D-7058: the floor is `journalFloor`, the journal-first order `appendThenApply`; a journal error propagates.
    return tx(this.db, () => appendThenApply<{ readonly numbers: readonly number[]; readonly floor: number }, AllocateResult, AllocateResult>({
      decide: () => {
        const floorRow = this.ledgerFloor(input.project);
        const dbMax = (this.db.prepare(
          'SELECT MAX(n) AS m FROM ledger_alloc WHERE project = ?',
        ).get(input.project) as { m: number | null }).m;
        // `decideAllocation` (L1) only compares — the store MEASURES maxIssued,
        // and the file's half is what makes recovery MAX(file, db).
        const d = decideAllocation(floorRow, journalFloor(dbMax, log.maxAllocated(input.project)), input.count);
        return 'ok' in d ? { go: d } : { stop: { ok: false as const, why: d.refused } };
      },
      append: (d) => log.append(d.numbers.map((n) => ({
        project: input.project, n, title: input.title,
        allocatedTo: input.allocatedTo, at: now,
      }))),
      apply: (d) => {
        for (const n of d.numbers) {
          this.db.prepare(
            'INSERT INTO ledger_alloc (project, n, title, allocatedTo, runId, allocatedAt, state) ' +
            "VALUES (?, ?, ?, ?, ?, ?, 'allocated')",
          ).run(input.project, n, input.title, input.allocatedTo, input.runId, now);
        }
        return {
          ok: true as const,
          allocation: {
            project: input.project, numbers: d.numbers, floor: d.floor,
            title: input.title, allocatedTo: input.allocatedTo,
            runId: input.runId, allocatedAt: now,
          },
        };
      },
    }));
  }

  private static readonly LEDGER_COLS =
    'project, n, title, allocatedTo, runId, allocatedAt, state, landedAt, landedIn';

  private hydrateLedger(r: {
    project: string; n: number; title: string; allocatedTo: string; runId: number | null;
    allocatedAt: number; state: string; landedAt: number | null; landedIn: string | null;
  }): LedgerRow {
    // "Read back through the L0 guard, never a cast" — the schema's own rule.
    return { ...r, state: isDeviationAllocState(r.state) ? r.state : 'unknown' };
  }

  ledgerAllocations(project: string): LedgerRow[] {
    const rows = this.db.prepare(
      `SELECT ${CoordStore.LEDGER_COLS} FROM ledger_alloc WHERE project = ? ORDER BY n`,
    ).all(project) as Parameters<CoordStore['hydrateLedger']>[0][];
    return rows.map((r) => this.hydrateLedger(r));
  }

  /** Every not-yet-landed allocation across every project — what
   *  `sweepLedgerReconcile` walks. */
  openAllocations(): LedgerRow[] {
    const rows = this.db.prepare(
      `SELECT ${CoordStore.LEDGER_COLS} FROM ledger_alloc WHERE state = 'allocated' ` +
      'ORDER BY project, n',
    ).all() as Parameters<CoordStore['hydrateLedger']>[0][];
    return rows.map((r) => this.hydrateLedger(r));
  }

  /** Every project the allocator has ever issued a number for. The reconcile
   *  sweep's own project list used to be derived from OPEN allocations alone,
   *  which is the right corpus for "did this number land" and the wrong one for
   *  "was this number ever asked for" — a fully-landed project has no open rows
   *  and would never be audited. */
  ledgerProjects(): string[] {
    return (this.db.prepare('SELECT DISTINCT project FROM ledger_alloc ORDER BY project')
      .all() as unknown as { project: string }[]).map((r) => r.project);
  }

  /** Every number ever ISSUED for a project, in any state — the set
   *  `unallocatedDefinitions` measures a plan's definitions against. */
  ledgerIssued(project: string): Set<number> {
    return new Set((this.db.prepare('SELECT n FROM ledger_alloc WHERE project = ?')
      .all(project) as unknown as { n: number }[]).map((r) => r.n));
  }

  /** allocated -> landed, once. `landed` means the number was seen DEFINED in a
   *  plan file of the main checkout's working tree (D13) — not proof of a merge —
   *  and the `state = 'allocated'` guard makes it TERMINAL, so a re-scan never
   *  re-stamps the date and a wrong stamp is never re-decided. */
  markLanded(project: string, n: number, landedIn: string, at: number): void {
    this.db.prepare(
      "UPDATE ledger_alloc SET state = 'landed', landedAt = ?, landedIn = ? " +
      "WHERE project = ? AND n = ? AND state = 'allocated'",
    ).run(at, landedIn, project, n);
  }

  /** Allocated at or before `cutoff`, never landed — REPORTED, never
   *  reclaimed (D13). The cutoff is the CALLER's (the watcher owns the
   *  7-day policy), the `dueDeliveries(replayMs)` pattern. */
  staleAllocations(cutoff: number): LedgerRow[] {
    const rows = this.db.prepare(
      `SELECT ${CoordStore.LEDGER_COLS} FROM ledger_alloc ` +
      "WHERE state = 'allocated' AND allocatedAt <= ? ORDER BY project, n",
    ).all(cutoff) as Parameters<CoordStore['hydrateLedger']>[0][];
    return rows.map((r) => this.hydrateLedger(r));
  }

  /* ── asks (ask pre-emption lane, D-2169..D-2171) ─────────────────────── */

  /** D-2545, the ask half. `id` and `runId` — the two columns in the RUN-ID
   *  DOMAIN (`isPositiveDecimalSafeInteger`) — are CAST to TEXT and proven,
   *  exactly as `RUN_ROW_COLUMNS` does for its four.
   *
   *  THE BOUNDARY, said out loud because the next reader will ask: the four
   *  epoch-millisecond columns (`at`, `askAt`, `answeredAt`, `releasedAt`) are
   *  NOT cast and NOT proven. They are not in this domain — `insertAsk`'s own
   *  ruled guard names `runId` and nothing else — and giving them a
   *  positive-safe-integer guard would invent a contract for them that nothing
   *  in this tree has ruled on. The consequence is stated rather than hidden:
   *  an out-of-safe-range TIMESTAMP still throws out of this method the way
   *  every unguarded persisted read does. That wider surface is D-2560's. */
  private static readonly ASK_COLS =
    'CAST(id AS TEXT) AS idText, at, childId, parentId, CAST(runId AS TEXT) AS runIdText, ' +
    'askKey, askAt, dialogId, question, options, ' +
    'state, answeredBy, answer, answeredAt, releasedAt, releaseReason, revision, releaseClass, releaseClassProof';

  private hydrateAsk(r: {
    idText: string; at: number; childId: string; parentId: string; runIdText: string | null;
    askKey: string; askAt: number; dialogId: string; question: string; options: string;
    state: string; answeredBy: string | null; answer: string | null;
    answeredAt: number | null; releasedAt: number | null; releaseReason: string | null; revision: number;
    releaseClass: string | null; releaseClassProof: string | null;
  }): { ok: true; ask: AskRow } | { ok: false; detail: string } {
    const id = persistedInt(r.idText, 'ask id');
    if (!id.ok) return id;
    // `runId` is NULLABLE and null is LEGAL — an ask minted for a child with no
    // open run carries none. Decided at this call site, never inside
    // `persistedInt`, for `measureRunNumbers`'s stated reason.
    let runId: number | null = null;
    if (r.runIdText !== null) {
      const measured = persistedInt(r.runIdText, 'ask runId');
      if (!measured.ok) return measured;
      runId = measured.value;
    }
    const { idText: _idText, runIdText: _runIdText, ...rest } = r;
    // Read back through `isAskState`, never a bare cast — an out-of-vocabulary
    // token a newer build wrote degrades honestly to `unknown` instead of
    // being smuggled into the narrow type.
    return {
      ok: true,
      ask: {
        ...rest,
        id: id.value,
        runId,
        options: JSON.parse(r.options) as string[],
        state: isAskState(r.state) ? r.state : 'unknown',
        // D-5290, the same rule for the release reason: null stays null (the
        // hold minted it), a word this build does not know reads `unknown`.
        releaseReason: r.releaseReason === null ? null
          : isAskReleaseReason(r.releaseReason) ? r.releaseReason : 'unknown',
        // The ask list: the class through its one reader, so a newer build's word reads `unknown`, never NULL.
        releaseClass: readStoredClass(r.releaseClass),
      },
    };
  }

  /** `askById`'s private backer. Every caller across this plan names
   *  `askById`; this exists so `takeAskForAnswer` can read the row inside its
   *  own transaction without going through the public name. */
  private readAsk(id: number): AskReadResult {
    const row = this.db.prepare(
      `SELECT ${CoordStore.ASK_COLS} FROM asks WHERE id = ?`,
    ).get(id) as Parameters<CoordStore['hydrateAsk']>[0] | undefined;
    if (row === undefined) return { ok: true, ask: null };
    const h = this.hydrateAsk(row);
    return h.ok ? { ok: true, ask: h.ask } : { ok: false, kind: 'ask-unreadable', detail: h.detail };
  }

  askById(id: number): AskReadResult {
    return this.readAsk(id);
  }

  /** Minted at hold time (Task 6), state `'held'` — or, with a
   *  `releaseReason` (D-5290), `'released'` at once, for a child the hold
   *  fails closed on (D-5530: a parent not live or not measurable, a run with
   *  no claimant or of another programme). Those are the only states an ask is
   *  ever inserted in; nothing else writes a fresh row.
   *
   *  THE `runId` GUARD IS DEFENSIVE (D-2545) and unreachable by construction
   *  today: its one production call site (`watch.ts`'s `hold`) takes `runId`
   *  straight off `openRunsForSession`, which now proves it before returning
   *  it. It exists for the same reason `hold`'s own `askKey === null` throw
   *  does — so a future drift fails LOUDLY rather than writing a row nothing
   *  can read back — and it THROWS rather than widening this method's return,
   *  because the caller already try/catches into the immediate-operator-push
   *  fallback that is the ruled behaviour for exactly this abort.
   *
   *  `null` IS LEGAL and stays legal: an ask minted for a child with no open
   *  run carries none. Only a NON-NULL value outside the domain is refused —
   *  refused, never coerced. */
  /** With the push outbox's bound write (Overlord W1): a row minted released reaches the operator, its stamp and bound row in this tx (I2). */
  insertAsk(a: AskMint & { bound: outbox.BoundWrite }): { id: number; row: outbox.BoundRowRef | null };
  insertAsk(a: AskMint): number;
  insertAsk(a: AskMint & { bound?: outbox.BoundWrite }): number | { id: number; row: outbox.BoundRowRef | null } {
    if (a.runId !== null && !isPositiveDecimalSafeInteger(a.runId)) {
      // The COLUMN and nothing else — the offending value never leaves here.
      throw new Error('insertAsk: ask runId is not a positive safe integer');
    }
    const insertAsk = this.db.prepare(
      'INSERT INTO asks (at, childId, parentId, runId, askKey, askAt, dialogId, ' +
      'question, options, state, releasedAt, releaseReason) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    insertAsk.setReadBigInts(true);
    const reason = a.releaseReason ?? null;

    return tx(this.db, () => {
      const exactId = insertAsk.run(
        a.now, a.childId, a.parentId, a.runId, a.askKey, a.askAt, a.dialogId,
        a.question, JSON.stringify(a.options),
        reason === null ? 'held' : 'released', reason === null ? null : a.now, reason,
      ).lastInsertRowid;
      if (typeof exactId !== 'bigint' || exactId < 1n || exactId > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new Error('insertAsk: generated ask id is not a positive safe integer');
      }
      const id = Number(exactId);
      if (a.bound === undefined) return id;
      return { id, row: reason === null ? null : outbox.reachInTx(this.db, 'ask', id, a.bound, a.now) };
    });
  }

  /** The parent's cross-sibling read (Task 11's `GET /api/asks`) — every ask
   *  HELD for this parent, or only those in one `state` when given.
   *
   *  D-5530: `releaseReason IS NULL` is the "held for it" half. A row minted
   *  `released` (any `releaseReason`, the legacy `parent-project-mismatch`
   *  included) was never held for anyone: the operator owned it from its first
   *  tick, the parent was never mailed it and may not answer it (D-5363), so
   *  its question text is not the parent's to read. A row the LAPSE released
   *  keeps a NULL reason and stays listed, because it was held for this parent
   *  and is still its to answer (D-5289). */
  asksForParent(parentId: string, state?: AskState): AsksReadResult {
    const rows = (state === undefined
      ? this.db.prepare(
          `SELECT ${CoordStore.ASK_COLS} FROM asks WHERE parentId = ? AND releaseReason IS NULL ORDER BY id`,
        ).all(parentId)
      : this.db.prepare(
          `SELECT ${CoordStore.ASK_COLS} FROM asks WHERE parentId = ? AND state = ? AND releaseReason IS NULL ORDER BY id`,
        ).all(parentId, state)) as Parameters<CoordStore['hydrateAsk']>[0][];
    const asks: AskRow[] = [];
    for (const r of rows) {
      const h = this.hydrateAsk(r);
      // ALL-OR-FAILURE, like every other list read on this surface.
      if (!h.ok) return { ok: false, kind: 'ask-unreadable', detail: h.detail };
      asks.push(h.ask);
    }
    return { ok: true, asks };
  }

  /** Task 12's lookup when the operator answers: the row this child's live
   *  question is held under, if any. At most one `held` row per child is ever
   *  live at a time (a second mint only happens once the first has left
   *  `held`), so the newest is the right — and normally only — answer.
   *
   *  `held` OR `released` (D-5289, late answer wins): a lapsed row is still
   *  answerable until a principal acts, so the operator's answer after the
   *  lapse must take and settle it too — otherwise the parent's later attempt
   *  would find it still `released` and press into a dialog the operator
   *  already answered (the instance guard and `answerAsk`'s own re-check stop
   *  the key, but the row would not record who answered). An older released
   *  row for a dialog that has since gone is harmless here: the take's
   *  `askAt` guard refuses it, and this route never refuses the operator. */
  heldAskFor(childId: string): AskReadResult {
    const row = this.db.prepare(
      `SELECT ${CoordStore.ASK_COLS} FROM asks ` +
      "WHERE childId = ? AND state IN ('held','released') ORDER BY id DESC LIMIT 1",
    ).get(childId) as Parameters<CoordStore['hydrateAsk']>[0] | undefined;
    if (row === undefined) return { ok: true, ask: null };
    const h = this.hydrateAsk(row);
    return h.ok ? { ok: true, ask: h.ask } : { ok: false, kind: 'ask-unreadable', detail: h.detail };
  }

  /** Task 19's fleet-chip lookup: the newest ask row for this child, in ANY
   *  state — unlike `heldAskFor` above, which is scoped to `'held'` for Task
   *  12's operator-answer lookup and would answer `null` through
   *  `answering`/`answered`/`declined`/`stale` alike. This method makes no
   *  judgement about which states are worth showing; `fleet.ts`'s `fleetAsk`
   *  does that folding on the row this returns, the same "hydrate raw, let
   *  the caller fold" split `asksForParent` already keeps. Keyed on
   *  `asks_by_child` (schema.ts) — an indexed read, not a scan. `ORDER BY id
   *  DESC LIMIT 1` names the CURRENT question even once a second ask has
   *  been minted for the same child, because a fresh insert only ever
   *  happens once the previous row has left `held` (`insertAsk`'s own
   *  docstring) — there is never more than one row in flight to disambiguate
   *  by anything other than recency. */
  currentAskFor(childId: string): AskReadResult {
    const row = this.db.prepare(
      `SELECT ${CoordStore.ASK_COLS} FROM asks WHERE childId = ? ORDER BY id DESC LIMIT 1`,
    ).get(childId) as Parameters<CoordStore['hydrateAsk']>[0] | undefined;
    if (row === undefined) return { ok: true, ask: null };
    const h = this.hydrateAsk(row);
    return h.ok ? { ok: true, ask: h.ask } : { ok: false, kind: 'ask-unreadable', detail: h.detail };
  }

  /** `currentAskFor`'s BATCHED form (fix round 1, item 3 — coordinator
   *  review): `assembleFleet` needs "the newest ask row per child" for the
   *  WHOLE registry every tick, and a point lookup per child meant one
   *  `db.prepare` + one indexed `.get` PER SESSION — ~20 statement
   *  compilations every 2s tick alone, before the `/ws/fleet` connect,
   *  `GET /api/fleet`, `GET /api/peers` and `POST /api/claims`-conflict
   *  call sites that each assemble the fleet again. One query instead:
   *  `MAX(id) … GROUP BY childId` names the newest id per matching child in
   *  a single pass keyed on `asks_by_child` (the same index the singular
   *  form already leans on), and the outer `WHERE id IN (…)` is a second,
   *  primary-key lookup for the full rows — cheap, and it keeps this
   *  method, like every other in this file, off `SELECT *`.
   *
   *  `placeholders` (D-1141, above) builds the `IN (...)` — never bare
   *  string interpolation of `childIds` itself, so every value still
   *  travels as a positional bind. Empty `childIds` short-circuits to an
   *  empty map without preparing a statement at all: `assembleFleet` on a
   *  registry with no rows (a fresh box) is the common case this guards,
   *  and `placeholders(0)` would otherwise emit a syntactically invalid
   *  `IN ()`. A child with no ask row at all is simply ABSENT from the
   *  returned map — the caller's `.get(id) ?? null` fold, not a `null`
   *  entry here. */
  currentAsksFor(childIds: readonly string[]): AsksByChildResult {
    const out = new Map<string, AskRow>();
    if (childIds.length === 0) return { ok: true, asks: out };
    const ph = placeholders(childIds.length);
    const rows = this.db.prepare(
      `SELECT ${CoordStore.ASK_COLS} FROM asks WHERE id IN (` +
        `SELECT MAX(id) FROM asks WHERE childId IN (${ph}) GROUP BY childId` +
      ')',
    ).all(...childIds) as Parameters<CoordStore['hydrateAsk']>[0][];
    for (const r of rows) {
      const h = this.hydrateAsk(r);
      // ALL-OR-FAILURE. One unreadable row fails the WHOLE frame rather than
      // silently removing one session's ask chip from the board.
      if (!h.ok) return { ok: false, kind: 'ask-unreadable', detail: h.detail };
      out.set(r.childId, h.ask);
    }
    return { ok: true, asks: out };
  }

  /** THE GUARD IS IN THE `WHERE` (the `endClaim` shape). Two predicates, and
   *  they are DIFFERENT refusals a caller acts on differently: `not-held`
   *  means the row has LEFT `'held'` and is no longer pre-emptible (D-2171);
   *  `ask-moved` means the child has written its hookstate again since the
   *  mint, so the menu on screen may be a DIFFERENT INSTANCE of an identical
   *  question (D-2170). Collapsing them would be an overloaded value at a
   *  seam — one is about the row, the other is a near-miss wrong answer.
   *
   *  CORRECTED (whole-branch review M3): this said `not-held` means "another
   *  principal already took this row", naming ONE of the states that answer
   *  it. Since D-5289 the CAS source is `'held'` or `'released'` (late answer
   *  wins; the take returns which as `from`), `declined` and `answered` are
   *  refused by name, and `answering` (the take it described), `stale` and
   *  `unknown` land on `not-held` — only the first a lost race a retry could
   *  win. See `AskTakeResult`'s own docstring above; the same false gloss had
   *  reached `wave-lifecycle.md`, where a coordinator reads it. */
  takeAskForAnswer(id: number, askAt: number): AskTakeResult {
    return tx(this.db, () => {
      const read = this.readAsk(id);
      // UNREADABLE IS NOT UNKNOWN, and `AskTakeResult` has no slot for it
      // (D-2545). Answering `'unknown-ask'` here would be the overloaded value
      // this whole change removes — a coordinator told "no such ask" for a row
      // that is sitting there. It THROWS instead, and it is unreachable by
      // construction from both call sites: `/answer` reads `askById` and the
      // operator's ask (`coord/questions.ts`, behind `POST /api/questions/
      // session-<id>/answer` since W7 C7p) reads `heldAskFor` immediately before,
      // each refusing the unreadable row in its own words first. Widening
      // `AskTakeResult` would put a never-wire word into the ask refusal
      // vocabulary the two routes send verbatim.
      if (!read.ok) throw new Error(`takeAskForAnswer: ${read.detail}`);
      const row = read.ask;
      if (row === null) return { ok: false as const, why: 'unknown-ask' as const };
      // D-5289: the two terminal decisions a principal acted on are named, not
      // folded onto `not-held` — `declined` (the parent handed this question
      // over) and `already-answered` (somebody ruled). Both are facts about
      // the ROW, so they answer before the instance guard does.
      if (row.state === 'declined') return { ok: false as const, why: 'declined' as const };
      if (row.state === 'answered') return { ok: false as const, why: 'already-answered' as const };
      if (row.askAt !== askAt) return { ok: false as const, why: 'ask-moved' as const };
      if (row.state !== 'held' && row.state !== 'released') {
        return { ok: false as const, why: 'not-held' as const };
      }
      const from: AskTakeSource = row.state;
      const res = this.db.prepare(
        "UPDATE asks SET state = 'answering' WHERE id = ? AND state = ? AND askAt = ?",
      ).run(id, from, askAt);
      if (Number(res.changes) === 0) return { ok: false as const, why: 'not-held' as const };
      return { ok: true as const, row, from };
    });
  }

  /** answering -> held, or -> released after a lapse (D-5289), CAS (fix round 1, finding 3).
   *  The rollback `takeAskForAnswer`'s caller reaches for when the take
   *  succeeded but the press itself was refused — a refusal there means no
   *  digit was pressed and the question is still live. CORRECTED (D-2177
   *  fix round 1): NOT because every one of `answerAsk`'s guards precedes
   *  its `sendKey` loop — since D-2177 a failed `sendKey` refuses too
   *  (`inject/ask.ts:136`, `:151`), so a refusal CAN now happen mid-send.
   *  The real reason the conclusion still holds HERE: a row only ever
   *  exists for a SINGLE-SELECT ask. `askActions` returns null whenever
   *  `multiSelect === true` (`askkey.ts:83`), and `actions !== null` is the
   *  sole eligibility gate `hold` checks before minting a row at all
   *  (`watch.ts:3452`, D-2173) — a multi-select ask never gets a row to roll
   *  back in the first place. A single-select answer makes exactly ONE
   *  `sendKey` call and no Enter, so its `false` — send-keys exiting
   *  nonzero — IS "the digit did not land," with no partial-send case a row
   *  here could ever observe. `takeAskForAnswer`'s `askAt` CAS (above) pins
   *  the live envelope to the mint-time one, so the question cannot have
   *  turned multi-select between mint and this rollback either. A DISTINCT
   *  verb from `releaseAsk` on purpose: "I abandoned my attempt" (still
   *  pre-emptible, no push) and "the window is over" (push fires) are
   *  different facts a reader of `state` needs to tell apart, and
   *  `releaseAsk`'s CAS source is `'held'` — it cannot even reach a row
   *  this call finds, which sat in `'answering'`. Returns whether THIS call
   *  moved it, the same "I did it" vs. "someone else already did" shape as
   *  `releaseAsk`/`staleAsk`. */
  untakeAsk(id: number, to: AskTakeSource): boolean {
    // D-5289: back to where the take found it (`AskTakeResult.from`). `to` is
    // required, with no `'held'` default: a caller that forgot it would send
    // a lapsed row back to `'held'` with no `heldAsks` entry, silently.
    const res = this.db.prepare(
      "UPDATE asks SET state = ? WHERE id = ? AND state = 'answering'",
    ).run(to, id);
    return Number(res.changes) > 0;
  }

  /** answering -> answered, CAS (fix round 1, finding 4: unguarded, a future
   *  caller that settles without first taking could rewrite a `released` or
   *  `stale` row to `'answered'` with a fabricated `answeredBy`/`answer`/
   *  `answeredAt` — a record asserting an answer nobody gave, in a table
   *  whose whole stated job (schema.ts's own D-2169 comment) is to BE the
   *  record. That is a silent lie, not a silent no-op, so it gets the same
   *  `WHERE` guard as every other conditional write here even though every
   *  path that reaches this method today already holds the row exclusively
   *  at `'answering'` via a preceding `takeAskForAnswer`. `void` stays: no
   *  current caller needs to distinguish "settled" from "lost the row
   *  between take and settle", and inventing that distinction here would be
   *  answering a question nobody asked rather than closing the one that was
   *  asked (a wedge, not a race, is the failure this guard closes). */
  settleAsk(id: number, by: string, answer: string, now: number): void {
    this.db.prepare(
      "UPDATE asks SET state = 'answered', answeredBy = ?, answer = ?, answeredAt = ?, revision = revision + 1 " +
      "WHERE id = ? AND state = 'answering'",
    ).run(by, answer, now, id);
  }

  /** held -> released, CAS. Returns whether THIS call applied it, so the
   *  sweep can tell "I released it" (push may proceed) from "someone beat
   *  me" (a principal already took the row; the sweep must not push a stale
   *  payload out from under an in-flight answer). */
  releaseAsk(id: number, now: number): boolean;
  /** With the push outbox's bound write (Overlord W1): the CAS, the reach stamp and the bound row in ONE tx; `false` lost. */
  releaseAsk(id: number, now: number, bound: outbox.BoundWrite): outbox.BoundRowRef | false;
  releaseAsk(id: number, now: number, bound?: outbox.BoundWrite): boolean | outbox.BoundRowRef {
    const cas = this.db.prepare("UPDATE asks SET state = 'released', releasedAt = ?, revision = revision + 1 WHERE id = ? AND state = 'held'");
    const move = (): boolean => Number(cas.run(now, id).changes) > 0;
    return bound === undefined ? move() : tx(this.db, () => move() && outbox.reachInTx(this.db, 'ask', id, bound, now));
  }

  /** held -> declined, CAS (D-5289). The parent's OWN release (`POST
   *  /api/questions/ask-<n>/release`), and a different fact from the lapse
   *  (`releaseAsk` above, the sweep's): the parent handed the question over,
   *  so the row is terminal and its later answer is refused `declined`, where
   *  a lapsed row stays answerable until a principal acts. Same "did THIS call
   *  move it" return as `releaseAsk`, and the same `releasedAt` column: the
   *  instant the operator's push was released. The class the parent released it with (collaboration spec 2026-12-01 §4.3, the
   *  ask list Task 3) rides the same CAS: this is the one writer of `asks.releaseClass` and its proof, so a decline that loses
   *  the CAS writes no class, and the lapse (`releaseAsk`) never writes one. Left out, both stay NULL, as on a row from before
   *  the columns. */
  declineAsk(id: number, now: number, bound?: undefined, cls?: AskReleaseClass): boolean;
  declineAsk(id: number, now: number, bound: outbox.BoundWrite, cls?: AskReleaseClass): outbox.BoundRowRef | false;
  declineAsk(id: number, now: number, bound?: outbox.BoundWrite, cls?: AskReleaseClass): boolean | outbox.BoundRowRef {
    const cas = this.db.prepare("UPDATE asks SET state = 'declined', releasedAt = ?, releaseClass = ?, releaseClassProof = ?, revision = revision + 1 WHERE id = ? AND state = 'held'");
    const move = (): boolean => Number(cas.run(now, cls?.cls ?? null, cls?.proof ?? null, id).changes) > 0;
    return bound === undefined ? move() : tx(this.db, () => move() && outbox.reachInTx(this.db, 'ask', id, bound, now));
  }

  /** held OR answering -> stale, CAS, keyed by the pane's own identity
   *  (`dialogId`) and the child that painted it — the dialog vanishing off
   *  the pane is the only signal `detectDialogs`' clear branch acts on. Same
   *  CAS shape as `releaseAsk`: the return says whether this call is the one
   *  that ended the hold.
   *
   *  BOTH LIVE STATES, not `'held'` alone (whole-branch review F2(a), a
   *  RULING). The narrow form stranded a row FOREVER whenever the dialog
   *  cleared while a principal sat mid-answer: the clear branch deletes its
   *  `heldAsks` entry unconditionally (so `sweepAsks`, the map's only
   *  collector, can never see the row again) while this CAS changed zero
   *  rows — and `fleet.ts`'s `fleetAsk` folds `answering` onto `held`, so the
   *  child wore a permanent "held — <parent> may answer" chip for a question
   *  that no longer exists. No restart is needed to reach it. A vanished
   *  dialog is stale whichever principal was mid-answer, so the source names
   *  both.
   *
   *  TWO STATES, NEVER ALL SIX. `answered`, `released` and `stale` are
   *  decisions that were really taken, and a late clear tick must not rewrite
   *  one — the same reasoning `settleAsk`'s own `WHERE` carries. The residual
   *  the widened arm buys, stated rather than discovered: a digit that lands
   *  and a clear tick that arrives in the microseconds BEFORE the route's
   *  `settleAsk` runs will leave that settle a no-op against a now-`stale`
   *  row, so the answer is not named on the row. That is precisely why both
   *  answer routes write their `feed_events` record BEFORE `settleAsk` and
   *  say so in their own comments: the feed entry, not this column, is the
   *  trace that survives a failure in this window. */
  staleAsk(dialogId: string, childId: string, now: number): boolean {
    const res = this.db.prepare(
      "UPDATE asks SET state = 'stale', releasedAt = ?, revision = revision + 1 " +
      "WHERE dialogId = ? AND childId = ? AND state IN ('held','answering')",
    ).run(now, dialogId, childId);
    return Number(res.changes) > 0;
  }

  /** `askAt` ADVANCED, CAS'd on the two witnesses that say the instance did
   *  not change (D-2403). The other half of D-2170's guard, and the half it
   *  shipped without.
   *
   *  `askAt` is a snapshot of the child's hookstate `updatedAt` at mint, and
   *  `takeAskForAnswer` refuses `ask-moved` unless a fresh read still equals
   *  it. `freshAskAt`'s docstring argues that correctly for SUBSTITUTION —
   *  `askKey` hashes CONTENT, so a child looping over identical questions
   *  mints the same key twice and `updatedAt` is what tells instance 1 from
   *  instance 2. What it does not say is that `updatedAt` moves for reasons
   *  that have nothing to do with the dialog: `ccd/session-hook.sh` stamped it
   *  on EVERY write, and its `SubagentStart`/`SubagentStop` arm re-read `.ask`
   *  straight back off the file (`:1227` then — D-2404: that re-read, NOT the
   *  `:1233` ask-clear exemption two reviewers named, since `state` is `waiting`
   *  on this path) and restored `prev_state`, so a subagent event on a session
   *  blocked at a dialog rewrote the identical envelope under a fresh number.
   *  Since D-4041 a MAIN-thread wait keeps its `updatedAt` and gains `aliveAt`,
   *  so that bump survives only for a wait a SUBAGENT raised (`waitBy:"subagent"`,
   *  not carried) and for any other bump. Since D-5232, behind the server's word
   *  `hook-main-state-v1`, `aliveAt` is no longer only a carried wait's: every
   *  agent event keeps the main state's stamp and writes `aliveAt`, and a
   *  subagent's own wait keeps its stamp across SubagentStart and SubagentStop
   *  (its next tool event restores the `waitPrev` it stored). Nothing re-stamped the row, so ONE
   *  such bump refused every parent answer for the row's whole life and the lane
   *  degraded, silently and greenly, to the pre-feature behaviour. Measured in
   *  `server/test/ask-instance-guard.test.ts` (its last describe: the stamp that still moves).
   *
   *  WHY THIS IS NOT A WEAKENING. The `WHERE` demands both witnesses the
   *  guard actually cares about: `dialogId` — the sha1 of the menu painted in
   *  the pane, which `detectDialogs` re-scrapes every tick and which no hook
   *  event can move — and `askKey`, the content the parent would be
   *  answering. The caller passes them from THIS tick's scrape and THIS
   *  tick's hookstate, so an advance is a positive observation that the same
   *  menu is still on screen carrying the same question, not an assumption
   *  that nothing happened. Repaint the dialog, change the question, or lose
   *  the pane, and zero rows change: the stale `askAt` stands and the CAS
   *  refuses exactly as designed. `'held'` alone, never `'answering'`: a
   *  principal mid-answer already took the row against a specific `askAt`,
   *  and moving it under them would be the race this guard exists to lose.
   *
   *  The residual, stated rather than discovered: the scrape is a 2 s poll,
   *  so a bump landing between the last re-stamp and the route's own fresh
   *  read still refuses once. That is a refusal a retry wins — which is what
   *  `wave-lifecycle.md` already tells a coordinator `ask-moved` means —
   *  rather than the permanent wedge it replaces. */
  restampAsk(a: { id: number; dialogId: string; askKey: string; askAt: number }): boolean {
    const res = this.db.prepare(
      // Row revisions (Overlord W2, question 2): this runs on every 2-second tick, most often with the `askAt` the row
      // already holds, so it raises only when `askAt` moves.
      "UPDATE asks SET askAt = ?1, revision = revision + (askAt IS NOT ?1) WHERE id = ?2 AND state = 'held' AND dialogId = ?3 AND askKey = ?4",
    ).run(a.askAt, a.id, a.dialogId, a.askKey);
    return Number(res.changes) > 0;
  }

  /** D-5925 (held questions survive a restart): every ask row a hold still owns, `held` or `answering`, oldest
   *  first. Read once, on the boot's unprimed tick (`watch.ts`'s `detectDialogs`), so the in-memory carrier
   *  (`heldAsks`, D-2169) can be re-seeded from the rows that already hold its deadline (`askNotifyAt(at)`) and its
   *  identity (`dialogId`, `askKey`). All-or-failure, like every other list read on this surface. */
  heldQuestionRows(): AsksReadResult {
    const rows = this.db.prepare(
      `SELECT ${CoordStore.ASK_COLS} FROM asks WHERE state IN ('held','answering') ORDER BY id`,
    ).all() as Parameters<CoordStore['hydrateAsk']>[0][];
    const asks: AskRow[] = [];
    for (const r of rows) {
      const h = this.hydrateAsk(r);
      if (!h.ok) return { ok: false, kind: 'ask-unreadable', detail: h.detail };
      asks.push(h.ask);
    }
    return { ok: true, asks };
  }

  /** D-5925: the main thread's (`agentId` `''`, D-5491) approval rows still `held` for a claimant, oldest first,
   *  grouped by child: the boot's snapshot `heldApprovals` is re-seeded from. `held` ONLY, never `released`:
   *  `lapseApproval` records no time and no reason, so a row lapsed and pushed before the restart cannot be told
   *  from one lapsed after it, and selecting it would push the operator twice. All-or-failure. */
  heldApprovalRowsByChild(): { ok: true; rows: Map<string, ApprovalRow[]> } | { ok: false; detail: string } {
    const read = this.approvalRows("WHERE state = 'held' AND agentId = '' AND releaseReason IS NULL ORDER BY id");
    if (!read.ok) return read;
    const out = new Map<string, ApprovalRow[]>();
    for (const r of read.rows) out.set(r.childId, [...(out.get(r.childId) ?? []), r]);
    return { ok: true, rows: out };
  }

  // ── approvals (coordinator-first routing plan Task 16, D-5298, D-5440, D-5441) ──────────────────────────────────
  //
  // One row per permission-prompt request a dispatched child's hook sent (`POST /api/approvals`). The row is the
  // journal: who it was held for, what the classifier said, who ruled and what was signed. Every state change is one
  // CAS'd UPDATE, so the row is its own mutex, as an ask row is.

  private static readonly APPROVAL_COLS =
    'CAST(id AS TEXT) AS idText, childId, parentId, CAST(runId AS TEXT) AS runIdText, digest, nonce, agentId, tool, ' +
    'inputRedacted, truncated, class, state, releaseReason, askAt, notifyAt, ruledAt, verdict, reason, ruling, ' +
    'answeredBy, toolUseId, corrected, denyCurrent, parkWord, parkKey, fetchedAt, wouldPark';

  private hydrateApproval(r: {
    idText: string; childId: string; parentId: string; runIdText: string | null; digest: string; nonce: string;
    agentId: string; tool: string; inputRedacted: string | null; truncated: number; class: string; state: string;
    releaseReason: string | null; askAt: number; notifyAt: number; ruledAt: number | null; verdict: string | null;
    reason: string | null; ruling: string | null; answeredBy: string | null; toolUseId: string | null; corrected: number;
    denyCurrent: number; parkWord: string | null; parkKey: string | null; fetchedAt: number | null; wouldPark: number | null;
  }): { ok: true; row: ApprovalRow } | { ok: false; detail: string } {
    const id = persistedInt(r.idText, 'approval id');
    if (!id.ok) return id;
    let runId: number | null = null;
    if (r.runIdText !== null) {
      const measured = persistedInt(r.runIdText, 'approval runId');
      if (!measured.ok) return measured;
      runId = measured.value;
    }
    return {
      ok: true,
      row: {
        id: id.value, childId: r.childId, parentId: r.parentId, runId, digest: r.digest, nonce: r.nonce,
        agentId: r.agentId, tool: r.tool, inputRedacted: r.inputRedacted, truncated: r.truncated === 1,
        class: r.class,
        // Read back through the vocabularies, never a bare cast: a word a newer build wrote reads `unknown`.
        state: isApprovalState(r.state) ? r.state : 'unknown',
        releaseReason: r.releaseReason === null ? null
          : isApprovalReleaseReason(r.releaseReason) ? r.releaseReason : 'unknown',
        askAt: r.askAt, notifyAt: r.notifyAt, ruledAt: r.ruledAt,
        verdict: r.verdict === 'allow' || r.verdict === 'deny' ? r.verdict : null,
        reason: r.reason, ruling: r.ruling, answeredBy: r.answeredBy, toolUseId: r.toolUseId,
        corrected: r.corrected === 1,
        denyCurrent: r.denyCurrent === 1,
        parkWord: isApprovalParkWord(r.parkWord) ? r.parkWord : null,
        parkKey: r.parkKey, fetchedAt: r.fetchedAt === null ? null : Number(r.fetchedAt), wouldPark: r.wouldPark === 1,
      },
    };
  }

  private approvalRows(sql: string, ...args: (string | number)[]): ApprovalsReadResult {
    const rows = this.db.prepare(`SELECT ${CoordStore.APPROVAL_COLS} FROM approvals ${sql}`).all(...args) as
      Parameters<CoordStore['hydrateApproval']>[0][];
    const out: ApprovalRow[] = [];
    for (const r of rows) {
      const h = this.hydrateApproval(r);
      // ALL-OR-FAILURE, like every other list read here: a partial list looks complete.
      if (!h.ok) return { ok: false, detail: h.detail };
      out.push(h.row);
    }
    return { ok: true, rows: out };
  }

  approvalById(id: number): ApprovalReadResult {
    const row = this.db.prepare(`SELECT ${CoordStore.APPROVAL_COLS} FROM approvals WHERE id = ?`).get(id) as
      Parameters<CoordStore['hydrateApproval']>[0] | undefined;
    if (row === undefined) return { ok: true, row: null };
    const h = this.hydrateApproval(row);
    return h.ok ? { ok: true, row: h.row } : { ok: false, detail: h.detail };
  }

  // The approval census (approvals plan 2026-11-18, §3.1; `approvalCensusStore.ts`): its one writer, reached only through
  // the questions owner, its retention, and the census read's three reads.
  insertCensusRow(r: census.CensusRowInsert): ReturnType<typeof census.insertCensusRow> { return census.insertCensusRow(this.db, r); }
  pruneCensusSummaries(before: number): number { return census.pruneCensusSummaries(this.db, before); }
  censusRowsIn(fromMs: number, toMs: number): census.CensusRowsResult { return census.censusRowsIn(this.db, fromMs, toMs); }
  approvalRowsForCensus(fromMs: number, toMs: number): census.ApprovalCensusSourceResult { return census.approvalRowsForCensus(this.db, fromMs, toMs); }
  approvalPushSources(fromMs: number, toMs: number): Readonly<Record<string, number>> { return census.approvalPushSources(this.db, fromMs, toMs); }
  censusRunSpans(fromMs: number, toMs: number): census.CensusRunSpansResult { return census.censusRunSpans(this.db, fromMs, toMs); }

  /** A child's rows in the given states, oldest first. */
  approvalsForChild(childId: string, states: readonly ApprovalState[]): ApprovalsReadResult {
    if (states.length === 0) return { ok: true, rows: [] };
    return this.approvalRows(`WHERE childId = ? AND state IN (${states.map(() => '?').join(',')}) ORDER BY id`,
      childId, ...states);
  }

  /** The fleet assembly's one batched read (plan Task 16, D-5296): each child's NEWEST row that is `held` for a
   *  claimant (`releaseReason IS NULL`), keyed by child. All-or-failure. */
  heldApprovalsFor(childIds: readonly string[]): { ok: true; rows: Map<string, ApprovalRow> } | { ok: false; detail: string } {
    const out = new Map<string, ApprovalRow>();
    if (childIds.length === 0) return { ok: true, rows: out };
    const read = this.approvalRows(
      `WHERE state = 'held' AND releaseReason IS NULL AND childId IN (${childIds.map(() => '?').join(',')}) ORDER BY id`,
      ...childIds);
    if (!read.ok) return read;
    for (const r of read.rows) out.set(r.childId, r);
    return { ok: true, rows: out };
  }

  /** Every row in one state, oldest first (the sweep's reads). */
  approvalsInState(state: ApprovalState): ApprovalsReadResult {
    return this.approvalRows('WHERE state = ? ORDER BY id', state);
  }

  /** Minted by `POST /api/approvals`, `held` — or, with a `releaseReason`, `released` at once (forbidden, truncated,
   *  unparseable, or held for nobody: D-5530, D-5531). Those are the only states a row is inserted in. `denyCurrent`
   *  (approvals PR 0) is optional only so the test callers that predate it, the pin files among them, run unedited: absent
   *  stores 1, current, which is open for a caller that forgets it. The raise, the one production caller, always passes
   *  it, and the approvals routes suite reds if it stops (review 2648 F3, the report's leave option). */
  insertApproval(a: {
    childId: string; parentId: string; runId: number | null; digest: string; nonce: string; agentId: string;
    tool: string; inputRedacted: string; truncated: boolean; class: string; askAt: number; notifyAt: number;
    releaseReason?: ApprovalMintReleaseReason; denyCurrent?: boolean;
    /** The census's two facts from mint (approvals plan 2026-11-18, Task 1.4): the statements' command words (null when
     *  the grammar cannot list them) and `literalInRoot`. Absent: stored NULL, as on a row minted before them. */
    commandWords?: readonly string[] | null; literalInRoot?: boolean;
  }): number {
    return this.insertApprovalAt(a).id;
  }

  /** `insertApproval` with the park's step (approvals PR 3, F1): given `park` (its key and the lane's and sign-in's state)
   *  on a held row with a run, the word is decided INSIDE this transaction from the key's slots as read here, a `live`
   *  word reserves a slot, and the row stores the word and key. Answers the id and the word (null: no park step ran). */
  insertApprovalAt(a: Parameters<CoordStore['insertApproval']>[0] & {
    park?: { key: string; runId: number; laneLive: boolean; signedIn: boolean };
  }): { id: number; parkWord: ApprovalParkWord | null } {
    if (a.runId !== null && !isPositiveDecimalSafeInteger(a.runId)) {
      throw new Error('insertApproval: approval runId is not a positive safe integer');
    }
    const stmt = this.db.prepare(
      'INSERT INTO approvals (childId, parentId, runId, digest, nonce, agentId, tool, inputRedacted, truncated, ' +
      'class, state, releaseReason, askAt, notifyAt, denyCurrent, commandWords, literalInRoot, parkWord, parkKey) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    stmt.setReadBigInts(true);
    const reason = a.releaseReason ?? null;
    return tx(this.db, () => {
      // The park's word, decided here with the slots this transaction reads (the cap race, F1): only a held row with a run.
      // The park's run is the key's (the child's live binding run, review 2889 F2), not the row's.
      const park = a.park !== undefined && reason === null && a.runId !== null ? a.park : null;
      const parkWord = park === null ? null : parks.reserveParkAtMint(this.db, {
        key: park.key, childId: a.childId, runId: park.runId, laneLive: park.laneLive, signedIn: park.signedIn, now: a.askAt,
      });
      const exactId = stmt.run(
        a.childId, a.parentId, a.runId, a.digest, a.nonce, a.agentId, a.tool, a.inputRedacted, a.truncated ? 1 : 0,
        a.class, reason === null ? 'held' : 'released', reason, a.askAt, a.notifyAt, a.denyCurrent === false ? 0 : 1,
        a.commandWords === undefined || a.commandWords === null ? null : JSON.stringify(a.commandWords),
        a.literalInRoot === undefined ? null : (a.literalInRoot ? 1 : 0),
        parkWord, park === null ? null : park.key,
      ).lastInsertRowid;
      if (typeof exactId !== 'bigint' || exactId < 1n || exactId > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new Error('insertApproval: generated approval id is not a positive safe integer');
      }
      return { id: Number(exactId), parkWord };
    });
  }

  /** The ruling, CAS'd from `held` or `released` (a lapse; the window check is the route's, before this) on a row
   *  that was HELD for someone (`releaseReason IS NULL`): the signed record is stored with its verdict, reason and
   *  principal in the same UPDATE, so a second principal finds the row moved. On a miss, `why` names the row's state:
   *  `declined` (the claimant handed it over), `already-ruled` (a principal acted), `not-held` (anything else). */
  takeApprovalForRule(id: number, r: { by: string; verdict: 'allow' | 'deny'; reason: string; ruling: string; now: number }):
    { ok: true } | { ok: false; why: 'declined' | 'already-ruled' | 'not-held' | 'unknown-approval' } {
    return tx(this.db, () => {
      const res = this.db.prepare(
        'UPDATE approvals SET state = ?, verdict = ?, reason = ?, ruling = ?, ruledAt = ?, answeredBy = ? ' +
        "WHERE id = ? AND state IN ('held','released') AND releaseReason IS NULL",
      ).run(r.verdict === 'allow' ? 'allowed' : 'denied', r.verdict, r.reason, r.ruling, r.now, r.by, id);
      // Approvals PR 3: a row ruled inside its window releases its park slot, and a coordinator's deny is recorded on the
      // key's park in this same transaction (F3), so no later allow of the key is signed for anyone.
      if (Number(res.changes) > 0) return parks.afterRulingOfRow(this.db, id, r.verdict === 'deny' && r.by !== ASK_OPERATOR_PRINCIPAL);
      const read = this.approvalById(id);
      if (!read.ok) throw new Error(`takeApprovalForRule: ${read.detail}`);
      if (read.row === null) return { ok: false as const, why: 'unknown-approval' as const };
      const s = read.row.state;
      if (s === 'declined') return { ok: false as const, why: 'declined' as const };
      if (s === 'allowed' || s === 'denied' || s === 'operator') return { ok: false as const, why: 'already-ruled' as const };
      return { ok: false as const, why: 'not-held' as const };
    });
  }

  /** The claimant's hand-over (`POST /api/questions/approval-<n>/release`): `held` -> `declined` (D-5289's word, D-5440). */
  declineApproval(id: number, by: string, now: number): boolean {
    // Approvals PR 3 (F3): the coordinator's decline is recorded on the key's park in the row's own transaction.
    return tx(this.db, () => parks.noteDeclinedIf(this.db, id, Number(this.db.prepare(
      "UPDATE approvals SET state = 'declined', ruledAt = ?, answeredBy = ? WHERE id = ? AND state = 'held'",
    ).run(now, by, id).changes) > 0));
  }

  /** The window's end (`notifyAt`, D-5441): `held` -> `released`. A row a principal acted on is untouched. */
  lapseApproval(id: number, wouldPark = false): boolean {
    // Approvals PR 3: a shadow lapse records that the row would have parked (`wouldPark`), with the lapse itself.
    const res = this.db.prepare(`UPDATE approvals SET state = 'released'${wouldPark ? ', wouldPark = 1' : ''} WHERE id = ? AND state = 'held'`).run(id);
    return Number(res.changes) > 0;
  }

  // The park (approvals PR 3): its SQL is `approvalParkStore.ts`'s, every write in this store's transaction. `parkApprovalRow`
  // is the one write of `parked`; `meetApprovalParkRuling` is the spend (F6); see each function there.
  parkApprovalRow(id: number, now: number, runClosed: (runId: number) => boolean): parks.ParkMove { return tx(this.db, () => parks.parkApprovalRow(this.db, id, now, runClosed)); }
  /** The last-poll move's read (F2): ruled rows minted `live` at or after `sinceAskAt` whose ruling the hook never fetched. */
  approvalsUnfetchedLive(sinceAskAt: number): ApprovalsReadResult {
    return this.approvalRows("WHERE state IN ('allowed','denied') AND parkWord = 'live' AND fetchedAt IS NULL AND askAt >= ? ORDER BY id", sinceAskAt);
  }
  markApprovalFetched(id: number, now: number): boolean { return parks.markApprovalFetched(this.db, id, now); }
  approvalPark(key: string): parks.ParkRow | null { return parks.parkByKey(this.db, key); }
  recordApprovalParkRuling(key: string, r: Parameters<typeof parks.recordParkRuling>[2]): boolean {
    return tx(this.db, () => parks.recordParkRuling(this.db, key, r));
  }
  meetApprovalParkRuling(...a: Parameters<typeof parks.meetParkRuling> extends [unknown, ...infer R] ? R : never): ReturnType<typeof parks.meetParkRuling> {
    return tx(this.db, () => parks.meetParkRuling(this.db, ...a));
  }

  /** The park's retention (approvals PR 3, T8-4): parks whose horizon passed before `before`. */
  pruneApprovalParks(before: number): number { return tx(this.db, () => parks.pruneParks(this.db, before)); }

  /** The operator answered the dialog, or the painted dialog closed with no ruling taken: every open row (`held` or
   *  `released`) of the child becomes `operator`, so a later ruling is `409 already-ruled`. Returns the count. */
  markApprovalOperator(childId: string, now: number): number {
    const res = this.db.prepare(
      "UPDATE approvals SET state = 'operator', ruledAt = ?, answeredBy = ? WHERE childId = ? AND state IN ('held','released')",
    ).run(now, ASK_OPERATOR_PRINCIPAL, childId);
    return Number(res.changes);
  }

  /** A cleared painted dialog (`FleetWatcher`): of these rows, the ones no principal ruled become `operator`. */
  markApprovalOperatorRows(ids: readonly number[], now: number): number {
    parks.voidParksOfParkedRows(this.db, ids);   // approvals PR 3 (F4): only the rows this cleared dialog covered (review 2889 F3)
    let n = 0;
    const stmt = this.db.prepare(
      "UPDATE approvals SET state = 'operator', ruledAt = ?, answeredBy = ? WHERE id = ? AND state IN ('held','released','parked')");
    for (const id of ids) n += Number(stmt.run(now, ASK_OPERATOR_PRINCIPAL, id).changes);
    return n;
  }

  /** The hook's ceiling passed (`askAt + APPROVAL_HOOK_WAIT_S`) with no principal: `held`/`released` -> `stale`; or a
   *  `parked` row's park reached its horizon or went void (approvals PR 3): `parked` -> `stale`. The other writers of `stale`
   *  are `approvalParkStore.ts`'s `meetParkRuling` (a met key's parked rows) and `parkApprovalRow` (a `held` row whose key's
   *  park is closed at its window's end, approvals PR 3c F-B), each inside its own transaction. */
  staleApproval(id: number): boolean {
    const res = this.db.prepare("UPDATE approvals SET state = 'stale' WHERE id = ? AND state IN ('held','released','parked')").run(id);
    return Number(res.changes) > 0;
  }

  /** The retention (spec §6.7): every row minted before `now - APPROVAL_INPUT_RETENTION_DAYS` loses its redacted
   *  input and its command words (approvals PR 1, review 2638 F11b: a command name is kept as written, so it goes with
   *  the input), and the row itself is kept as the journal. Returns the count cleared. */
  pruneApprovalInputs(now: number): number {
    const before = now - APPROVAL_INPUT_RETENTION_DAYS * 86_400_000;
    const res = this.db.prepare(
      'UPDATE approvals SET inputRedacted = NULL, commandWords = NULL WHERE askAt < ? AND (inputRedacted IS NOT NULL OR commandWords IS NOT NULL)',
    ).run(before);
    return Number(res.changes);
  }

  /** The asks' question text follows the same retention (spec §6.7): a row older than it keeps its id, its parties,
   *  its state and the label that was pressed, and loses the question and the option labels. Returns the count. */
  pruneAskQuestions(now: number): number {
    const before = now - APPROVAL_INPUT_RETENTION_DAYS * 86_400_000;
    const res = this.db.prepare(
      "UPDATE asks SET question = '', options = '[]' WHERE at < ? AND (question <> '' OR options <> '[]')",
    ).run(before);
    return Number(res.changes);
  }

  // ── the daily digest (coordinator-first routing plan Task 17, spec §10, D-5300) ────────────────────────────────
  //
  // The digest is built from the durable `asks` and `approvals` tables only (the feed ring is not a source). These
  // reads hand back every row with an instant inside `[fromMs, toMs)`; `digest.ts`'s `buildDigest` decides which of
  // them is a coordinator's decision. `digests` is the beat's once-a-day mark; `corrected` the correction's.

  /** Every ask row answered or released inside `[fromMs, toMs)`, oldest first, each with its `corrected` mark.
   *  All-or-failure, like every list read here. */
  digestAsks(fromMs: number, toMs: number):
    { ok: true; rows: { ask: AskRow; corrected: boolean }[] } | { ok: false; detail: string } {
    const rows = this.db.prepare(
      `SELECT ${CoordStore.ASK_COLS}, corrected FROM asks ` +
      'WHERE (answeredAt >= ? AND answeredAt < ?) OR (releasedAt >= ? AND releasedAt < ?) ORDER BY id',
    ).all(fromMs, toMs, fromMs, toMs) as (Parameters<CoordStore['hydrateAsk']>[0] & { corrected: number })[];
    const out: { ask: AskRow; corrected: boolean }[] = [];
    for (const r of rows) {
      const h = this.hydrateAsk(r);
      if (!h.ok) return { ok: false, detail: h.detail };
      out.push({ ask: h.ask, corrected: r.corrected === 1 });
    }
    return { ok: true, rows: out };
  }

  /** Every approval row minted, ruled or lapsed inside `[fromMs, toMs)`, oldest first. All-or-failure. */
  digestApprovals(fromMs: number, toMs: number): ApprovalsReadResult {
    return this.approvalRows(
      'WHERE (askAt >= ? AND askAt < ?) OR (notifyAt >= ? AND notifyAt < ?) OR (ruledAt >= ? AND ruledAt < ?) ORDER BY id',
      fromMs, toMs, fromMs, toMs, fromMs, toMs);
  }

  /** One ask row and its `corrected` mark, for the correction route. `null`: no such row. */
  askForCorrection(id: number):
    { ok: true; row: { ask: AskRow; corrected: boolean } | null } | { ok: false; detail: string } {
    const r = this.db.prepare(`SELECT ${CoordStore.ASK_COLS}, corrected FROM asks WHERE id = ?`).get(id) as
      (Parameters<CoordStore['hydrateAsk']>[0] & { corrected: number }) | undefined;
    if (r === undefined) return { ok: true, row: null };
    const h = this.hydrateAsk(r);
    return h.ok ? { ok: true, row: { ask: h.ask, corrected: r.corrected === 1 } } : { ok: false, detail: h.detail };
  }

  /** The correction's mark (spec §10, §11), in ONE transaction with the mail that carries it: `queue` inserts the
   *  system mail (`insertSystemMailTx`, which opens no transaction of its own), then the row is marked `corrected`,
   *  kept, and counted as a wrong ruling. A `call` is overturned instead (`overturnCallTx`, with the operator's `note`). A throw in either rolls both back, so a marked row always has its mail. */
  correctWithMail<T>(rowKind: 'ask' | 'approval' | 'call', id: number, queue: () => T, note = ''): T {
    return tx(this.db, () => {
      const queued = queue();
      // Two literal statements, never a table named by interpolation (`delegation-wave3`'s closed scope census reads
      // every UPDATE's table off its text).
      if (rowKind === 'ask') this.db.prepare('UPDATE asks SET corrected = 1 WHERE id = ?').run(id);
      else if (rowKind === 'approval') this.db.prepare('UPDATE approvals SET corrected = 1 WHERE id = ?').run(id);
      else this.overturnCallTx(id, note, Date.now());
      return queued;
    });
  }

  /** The beat's mark for one UTC day, or `null` when the beat has not run for it. */
  digestDay(day: string): { day: string; sentAt: number; count: number } | null {
    const r = this.db.prepare('SELECT day, sentAt, count FROM digests WHERE day = ?').get(day) as
      { day: string; sentAt: number; count: number } | undefined;
    return r ?? null;
  }

  /** The beat claims its day BEFORE it pushes: true only for the one call that inserted the row, so a restart, or a
   *  second beat racing this one, finds the day taken and sends nothing (spec §10, "a restart never sends two"). With
   *  `onClaim` (the digest lines' response rows, W1 responses B), the claim and the callback share one transaction and the
   *  callback runs only when the claim won, under its own savepoint: its rows go all or none, a throw from it is logged and
   *  never costs the claim, and a failure that took the whole transaction fails the claim too (`responseWriteInTx`). */
  claimDigestDay(day: string, sentAt: number, count: number, onClaim?: () => unknown): boolean {
    return tx(this.db, () => {
      const won = Number(this.db.prepare('INSERT OR IGNORE INTO digests (day, sentAt, count) VALUES (?, ?, ?)').run(day, sentAt, count).changes) > 0;
      if (won && onClaim !== undefined) {
        const w = responses.responseWriteInTx(this.db, onClaim);
        if (!w.ok) responses.warnResponseWrite(`digest:${w.detail}`, `the digest's response rows were not written (${w.detail}); the claim stands`);
      }
      return won;
    });
  }

  // ── pool edges ────────────────────────────────────────────────────────
  //
  // Account-pool membership. `setAccountPools` copies `allocateDeviations`'s
  // sequence exactly: the journal is appended INSIDE the transaction, BEFORE
  // the commit, and recovery takes MAX(file, db) so an epoch is SKIPPED,
  // NEVER REISSUED. See `pooledgelog.ts` for why a reissue is the one
  // outcome this whole design exists to prevent.

  /** T6-R4 (fix round 1): a NAMED refusal rather than the raw `UNIQUE
   *  constraint failed` `pool_edges_one_per_account` used to throw — that
   *  raw throw happened AFTER `log.append` had already committed a journal
   *  line for a membership the store went on to reject, and reached an
   *  uncaught caller as a bare exception (a 500, once a route calls this).
   *  Shaped like `AdvanceResult`/`OpenRunResult` above: a route checks `.ok`
   *  and answers structured, not a 500.
   *
   *  C2 (fix round 2, measured): the caller MUST bind the result and branch
   *  on `.ok` before acting on it — discarding the call entirely compiles
   *  clean and silent, and a refusal then reads as a success at the call
   *  site, because the type system enforces the narrowing only if a caller
   *  reads `.epoch` at all. */
  setAccountPools(input: {
    accountId: string; pools: readonly string[]; addedBy: string | null; now?: number;
  }, log: PoolEdgeLog): SetAccountPoolsResult {
    // Wave 1 is one-pool-per-account (`pool_edges_one_per_account`, migration
    // 13). Refused HERE — before `log.maxEpoch()`/`log.append()` ever run —
    // so a refused write leaves no journal line asserting a membership the
    // store never accepted, and never opens a transaction it would only roll
    // back.
    if (input.pools.length > 1) {
      return { ok: false, error: 'multi-pool-not-supported', pools: input.pools };
    }
    const now = input.now ?? Date.now();
    // D-7058: the floor is `journalFloor`, the journal-first order `appendThenApply`; a journal error propagates.
    return tx(this.db, () => appendThenApply<number, SetAccountPoolsResult, never>({
      decide: () => {
        const dbMax = (this.db.prepare('SELECT epoch AS e FROM pool_epoch WHERE id = 1')
          .get() as { e: number }).e;
        return { go: journalFloor(dbMax, log.maxEpoch()) + 1 };
      },
      append: (epoch) => log.append([{ epoch, accountId: input.accountId, pools: input.pools,
                                       addedBy: input.addedBy, at: now }]),
      apply: (epoch) => {
        this.db.prepare("DELETE FROM pool_edges WHERE subjectKind = 'account' AND subjectId = ?")
          .run(input.accountId);
        for (const p of input.pools) {
          this.db.prepare(
            'INSERT INTO pool_edges (subjectKind, subjectId, pool, addedAt, addedBy) ' +
            "VALUES ('account', ?, ?, ?, ?)",
          ).run(input.accountId, p, now, input.addedBy);
        }
        const digest = this.poolEdgeDigest();
        this.db.prepare('UPDATE pool_epoch SET epoch = ?, issuedAt = ?, digest = ? WHERE id = 1')
          .run(epoch, now, digest);
        return { ok: true as const, epoch };
      },
    }));
  }

  accountPoolEdges(): Map<string, string[]> {
    const rows = this.db.prepare(
      "SELECT subjectId, pool FROM pool_edges WHERE subjectKind = 'account' ORDER BY subjectId, pool",
    ).all() as { subjectId: string; pool: string }[];
    const out = new Map<string, string[]>();
    for (const r of rows) {
      const cur = out.get(r.subjectId);
      if (cur === undefined) out.set(r.subjectId, [r.pool]); else cur.push(r.pool);
    }
    return out;
  }

  poolEpoch(): { epoch: number; issuedAt: number; digest: string } {
    return this.db.prepare('SELECT epoch, issuedAt, digest FROM pool_epoch WHERE id = 1')
      .get() as { epoch: number; issuedAt: number; digest: string };
  }

  /** T6-R3 (fix round 1): derived FROM `accountPoolEdges()` rather than a
   *  second copy of its SELECT/WHERE/ORDER BY/cast — two copies is an
   *  ORDER BY that can drift out of step with nothing positioned to notice
   *  (F3: nothing asserted this digest at all before this round).
   *  `accountPoolEdges()`'s rows already arrive sorted by `subjectId, pool`,
   *  and `Map` iterates in insertion order, so the concatenation below stays
   *  exactly as sorted as the direct query was.
   *
   *  Purely content-derived: two epochs over identical membership collide on
   *  the same digest. Intended — the digest fingerprints WHAT is tagged, not
   *  WHEN — but stated here since nothing said it before this round.
   *
   *  PROVENANCE, NOT A MECHANISM (item 8): nothing reads `pool_epoch.digest`
   *  back out — `poolEpoch()`'s callers all consume `epoch`/`issuedAt` — so
   *  do not go looking for a consumer. It is written so a later debugging
   *  session can tell two epochs' membership apart (or confirm they match)
   *  without re-deriving this exact concatenation by hand. */
  private poolEdgeDigest(): string {
    const lines: string[] = [];
    for (const [subjectId, pools] of this.accountPoolEdges()) {
      for (const pool of pools) lines.push(`${subjectId} ${pool}`);
    }
    return bodyDigest(lines.join('\n'));
  }

  // ── update catalogue (design 2026-09-20 §6, §7; W2) ────────────────────
  //
  // `releases`' catalogue columns have ONE writer, `applyReleaseListing`
  // (D-3180): the yank mark is a statement about the
  // whole listing, which a per-row upsert cannot make without a second writer
  // on the group. `notifiedAt` is the notification group's, and only
  // `markReleaseNotified` (W3, the last public method of this section) names
  // it. A node's verdict on a release is a `node_release_refusals` row,
  // keyed by node — never a column on `releases` (decision 16). Every
  // signature below is ONE line: Task 7's writer-group scan walks back from
  // each statement to its method the way `mail-hardening.test.ts`'s `SIG`
  // does (the D-2338 precedent).

  /** The one catalogue writer. Upserts every listed row and marks `yanked = 1`
   *  every known, un-yanked row absent from the listing — all of them under
   *  `complete`, only those inside the listed window under `newest-page`
   *  (D-3185), NONE at all under `single` (D-3215: one release, no absence
   *  judgment; a `listing` of any length but 1 under `single` is refused
   *  `single-not-one` before anything else runs). NEVER deletes: a node may
   *  be running a yanked release, and rollback may target one. An empty
   *  listing while rows are known is refused rather than read as "everything
   *  was yanked". "Absent" is absent from THIS argument: an element the
   *  poller could not parse is not here, so its known row is marked too, and
   *  it unyanks on the next poll that parses it (D-3206). `keepTags` (fix
   *  round 1, review round 2, I3) is the LISTING's own exception list, never
   *  itself upserted here — the poller passes the tag its OWN last
   *  successful `single` upsert named, so a `complete`/`newest-page` listing
   *  that omits it (the off-page-stable shape D-3215 exists for) never marks
   *  it `yanked = 1` out from under the latest probe; an invalid entry is
   *  silently dropped, never a reason to refuse the whole listing. `withdrawTag`
   *  (fix round 1, item 5, ruling A) is read ONLY under `'withdrawn'` coverage:
   *  the poller's own targeted tag fetch answered 404, so this call yanks
   *  EXACTLY that one tag — never the general `since`/window judgment below,
   *  which proves nothing about a release outside its own listing. */
  applyReleaseListing(listing: readonly ReleaseListingRow[], now: number, coverage: ListingCoverage, keepTags: readonly string[] = [], withdrawTag: string | null = null): ApplyReleaseListingResult {
    if (coverage === 'single' && listing.length !== 1) {
      return { ok: false, why: 'single-not-one', count: listing.length };
    }
    if (coverage === 'withdrawn') {
      if (listing.length !== 0) return { ok: false, why: 'withdrawn-not-empty', count: listing.length };
      if (!isReleaseTag(withdrawTag ?? '')) return { ok: false, why: 'bad-tag', tag: withdrawTag ?? '' };
      const res = this.db.prepare('UPDATE releases SET yanked = 1 WHERE tag = ? AND yanked = 0').run(withdrawTag);
      return { ok: true, upserted: 0, yanked: Number(res.changes), unyanked: 0 };
    }
    const seen = new Set<string>();
    for (const r of listing) {
      if (!isReleaseTag(r.tag)) return { ok: false, why: 'bad-tag', tag: r.tag };
      if (seen.has(r.tag)) return { ok: false, why: 'duplicate-tag', tag: r.tag };
      if (!isUpdateChannel(r.channel)) return { ok: false, why: 'bad-row', tag: r.tag, field: 'channel' };
      if (!Number.isSafeInteger(r.publishedAt) || r.publishedAt < 0) {
        return { ok: false, why: 'bad-row', tag: r.tag, field: 'publishedAt' };
      }
      // D-3216 (F10): `null` is the caller's honest "no usable url" — the
      // release stays listed with this column alone withheld. `''` remains
      // refused: it is the on-disk sentinel below, never a value a caller
      // may hand in directly.
      if (r.tarballUrl !== null && (typeof r.tarballUrl !== 'string' || r.tarballUrl === '')) {
        return { ok: false, why: 'bad-row', tag: r.tag, field: 'tarballUrl' };
      }
      seen.add(r.tag);
    }
    if (listing.length === 0) {
      const known = (this.db.prepare('SELECT COUNT(*) AS n FROM releases').get() as { n: number }).n;
      return known > 0 ? { ok: false, why: 'empty-listing', known } : { ok: true, upserted: 0, yanked: 0, unyanked: 0 };
    }
    const since = coverage === 'complete' ? Number.MIN_SAFE_INTEGER : Math.min(...listing.map((r) => r.publishedAt));
    // I3: the kept tags join the listing's own in the yank exclusion, never
    // in `seen`/upserted — they are excluded from the WHERE, not written.
    const keep = keepTags.filter((t) => isReleaseTag(t) && !seen.has(t));
    const excludeTags = [...listing.map((r) => r.tag), ...keep];
    const marks = excludeTags.map(() => '?').join(', ');
    return tx(this.db, (): ApplyReleaseListingResult => {
      const wasYanked = new Set((this.db.prepare('SELECT tag FROM releases WHERE yanked = 1')
        .all() as { tag: string }[]).map((r) => r.tag));
      let unyanked = 0;
      for (const r of listing) {
        this.db.prepare(
          'INSERT INTO releases (tag, version, channel, publishedAt, commitSha, tarballUrl, bundleListed, notes, ' +
          'yanked, observedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(tag) DO UPDATE SET ' +
          'version = excluded.version, channel = excluded.channel, publishedAt = excluded.publishedAt, ' +
          'commitSha = excluded.commitSha, tarballUrl = excluded.tarballUrl, bundleListed = excluded.bundleListed, ' +
          'notes = excluded.notes, yanked = excluded.yanked, observedAt = excluded.observedAt',
        ).run(r.tag, r.tag, r.channel, r.publishedAt, r.commitSha, r.tarballUrl ?? '', r.bundleListed ? 1 : 0,
          r.notes, r.draft ? 1 : 0, now);
        if (wasYanked.has(r.tag) && !r.draft) unyanked += 1;
      }
      // D-3215: `single` names one release outside any window — it judges no
      // absence, so the yank statement never runs under it.
      if (coverage === 'single') return { ok: true, upserted: listing.length, yanked: 0, unyanked };
      const res = this.db.prepare(
        `UPDATE releases SET yanked = 1 WHERE yanked = 0 AND publishedAt >= ? AND tag NOT IN (${marks})`,
      ).run(since, ...excludeTags);
      return { ok: true, upserted: listing.length, yanked: Number(res.changes), unyanked };
    });
  }

  /** READ, not a writer — the writer-group scan governs writes only. Fix
   *  round 1, item 5 (ruling A): the poller's own reference tag K is never
   *  stored; it is derived on demand, at poller creation and whenever the
   *  poller's remembered tag has gone null (a restart, or a first ever poll),
   *  as the newest un-yanked `channel = 'stable'` release BY TAG — the same
   *  comparator (`newestTag`, `compareReleaseTags`) every other ordering in
   *  this design uses, never `publishedAt`. `null` when no such release is
   *  known yet. */
  newestUnyankedStable(): string | null {
    const rows = this.db.prepare("SELECT tag FROM releases WHERE yanked = 0 AND channel = 'stable'")
      .all() as { tag: string }[];
    return newestTag(rows.map((r) => r.tag));
  }

  /** A node's verdict on a release (§8: a changed `failed` report whose detail
   *  begins `provenance:`). The guard is the statement's own `WHERE EXISTS` —
   *  a refusal for a node that is not a row is never written — and a second
   *  verdict on the same (node, tag) keeps the first. */
  refuseRelease(nodeId: string, tag: string, at: number, detail: string): RefuseReleaseResult {
    if (!isReleaseTag(tag)) return { ok: false, why: 'bad-tag' };
    const res = this.db.prepare(
      'INSERT INTO node_release_refusals (nodeId, tag, at, detail) ' +
      'SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM nodes WHERE nodeId = ?) ON CONFLICT DO NOTHING',
    ).run(nodeId, tag, at, detail, nodeId);
    if (Number(res.changes) > 0) return { ok: true, inserted: true };
    return this.nodeRowExists(nodeId) ? { ok: true, inserted: false } : { ok: false, why: 'unknown-node' };
  }

  /** This node's verdicts, all of them — `ack` (Task 5's `ackNode`) is the
   *  operator's door; this is the store's. Another node's rows are untouched. */
  clearRefusals(nodeId: string): ClearRefusalsResult {
    const res = this.db.prepare(
      'DELETE FROM node_release_refusals WHERE nodeId = ? AND EXISTS (SELECT 1 FROM nodes WHERE nodeId = ?)',
    ).run(nodeId, nodeId);
    if (Number(res.changes) > 0) return { ok: true, cleared: Number(res.changes) };
    return this.nodeRowExists(nodeId) ? { ok: true, cleared: 0 } : { ok: false, why: 'unknown-node' };
  }

  /** The catalogue, newest first. A superseded node's verdicts are left out of
   *  the roll-up (§8: every reader excludes superseded rows); `refusalsFor`
   *  still names them, keyed by the id they were written under. */
  releases(): ReleaseRow[] {
    const refused = new Map<string, { by: string; at: number }[]>();
    const verdicts = this.db.prepare(
      'SELECT nodeId, tag, at FROM node_release_refusals ' +
      'WHERE nodeId NOT IN (SELECT nodeId FROM nodes WHERE supersededBy IS NOT NULL) ORDER BY at, nodeId',
    ).all() as { nodeId: string; tag: string; at: number }[];
    for (const v of verdicts) {
      const cur = refused.get(v.tag);
      if (cur === undefined) refused.set(v.tag, [{ by: v.nodeId, at: v.at }]);
      else cur.push({ by: v.nodeId, at: v.at });
    }
    const rows = this.db.prepare(
      'SELECT tag, version, channel, publishedAt, commitSha, tarballUrl, bundleListed, notes, yanked, observedAt, ' +
      'notifiedAt FROM releases ORDER BY publishedAt DESC, tag',
    ).all() as unknown as RawReleaseRow[];   // an interface has no index signature — `RunRowDb`'s cast (`:2121`)
    return rows.map((r) => ({
      tag: r.tag, version: r.version, channel: isUpdateChannel(r.channel) ? r.channel : null,
      publishedAt: r.publishedAt, commitSha: r.commitSha, tarballUrl: r.tarballUrl === '' ? null : r.tarballUrl,
      bundleListed: r.bundleListed === 1, notes: r.notes, yanked: r.yanked === 1, observedAt: r.observedAt,
      notifiedAt: r.notifiedAt, refused: refused.get(r.tag) ?? [],
    }));
  }

  refusalsFor(nodeId: string): RefusalRow[] {
    return this.db.prepare(
      'SELECT nodeId, tag, at, detail FROM node_release_refusals WHERE nodeId = ? ORDER BY at, tag',
    ).all(nodeId) as unknown as RefusalRow[];
  }

  /** The notification group's ONE writer (design 2026-09-20 §6, §13; W3).
   *  Stamps `notifiedAt` on one catalogue row, ONCE: the guard is the
   *  statement's own `WHERE … AND notifiedAt IS NULL`, so a second marker —
   *  the other lane in the same tick, or a restarted process over the same
   *  `coord.db` — changes nothing and is told the value that stands. The
   *  caller (`FleetWatcher.pushRelease`) starts a send only after this
   *  returns ok, which is what makes the release push at-most-once per tag
   *  (D-3295). Writes `notifiedAt` and nothing else,
   *  and no method sets it back to NULL. `at` is a caller's clock: a value
   *  that is not a non-negative safe integer throws, because SQLite binds
   *  NaN as NULL — the row would stay unmarked while this answered ok, and
   *  the next sweep would push the tag again. */
  markReleaseNotified(tag: string, at: number): MarkReleaseNotifiedResult {
    if (!Number.isSafeInteger(at) || at < 0) {
      throw new RangeError(`markReleaseNotified: at must be a non-negative integer ms timestamp, got ${String(at)}`);
    }
    if (!isReleaseTag(tag)) return { ok: false, why: 'bad-tag', tag };
    return tx(this.db, (): MarkReleaseNotifiedResult => {
      const res = this.db.prepare('UPDATE releases SET notifiedAt = ? WHERE tag = ? AND notifiedAt IS NULL')
        .run(at, tag);
      if (Number(res.changes) > 0) return { ok: true, notifiedAt: at };
      // The `why` of a zero-change write, read back after it in the same
      // IMMEDIATE transaction: a row that exists failed the IS NULL guard, so
      // its notifiedAt is the first marker's, never NULL.
      const row = this.db.prepare('SELECT notifiedAt FROM releases WHERE tag = ?')
        .get(tag) as { notifiedAt: number } | undefined;
      return row === undefined
        ? { ok: false, why: 'unknown-release', tag }
        : { ok: false, why: 'already-notified', notifiedAt: row.notifiedAt };
    });
  }

  /** Any `nodes` row with this id, superseded included — the read a
   *  zero-change refusal write takes its `why` from, AFTER the write. */
  private nodeRowExists(nodeId: string): boolean {
    return this.db.prepare('SELECT 1 AS one FROM nodes WHERE nodeId = ?').get(nodeId) !== undefined;
  }

  // ── update inventory (design 2026-09-20 §6, §8, §10; W2) ───────────────
  //
  // The node row's writer groups, one method family each (§6): measurement +
  // report (`upsertNodeMeasurement`, `markUnreachable`), identity
  // (`rekeyNode`), lease (`dispatchNode` acquires; `releaseLease`,
  // `settleNode` and `ackNode` release; `noteDispatchRefusal` notes a refusal
  // on an idle row), resolved (`resolveNode`), request (`requestNode` sets it;
  // `settleNode` and `ackNode` clear it). Every guard is in the
  // `WHERE`; a zero-change write reads its `why` back AFTER the write; every
  // signature is ONE line, so Task 7's writer-group scan can attribute each
  // statement to its method (`mail-hardening.test.ts`'s `SIG`, the D-2338
  // precedent). W2 pinned the release and settle arms on PLANTED leases;
  // programme wave 5's `dispatchNode` is the acquire that makes them real
  // (`update-store-dispatch.test.ts`).

  /** The measurement and report groups, plus `role` and `label`, and nothing
   *  else. A row whose id was superseded is never written again: the heir is
   *  the node now. `reachable = 1` on every measurement — the sweep measured
   *  it, so it was reachable on this sweep. */
  upsertNodeMeasurement(m: NodeMeasurement): UpsertNodeResult {
    const r = m.report;
    const vals: (string | number | null)[] = [
      m.role, m.label, m.currentVersion, m.currentSha, m.currentRef, m.currentBuiltAt,
      m.currentDirty === null ? null : (m.currentDirty ? 1 : 0), m.stampRead, m.installState, m.provenance,
      m.caps.join(' '), m.agentOps === null ? null : m.agentOps.join(' '), m.highestVersion, m.previousVersion,
      m.floorRead, m.previousRead,
      m.os, m.measuredAt,
      r === null ? null : r.phase, r === null ? null : r.target, r === null ? null : r.startedAt,
      r === null ? null : r.updatedAt, r === null ? null : r.detail, r === null ? null : r.sweep,
    ];
    return tx(this.db, (): UpsertNodeResult => {
      const ins = this.db.prepare(
        'INSERT INTO nodes (nodeId, role, label, currentVersion, currentSha, currentRef, currentBuiltAt, ' +
        'currentDirty, stampRead, installState, provenance, caps, agentOps, highestVersion, previousVersion, ' +
        'floorRead, previousRead, os, ' +
        'measuredAt, reachable, unreachableSince, reportedPhase, reportedTarget, reportedStartedAt, ' +
        'reportedUpdatedAt, reportedDetail, reportedSweep) VALUES (' +
        '?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, ?, ?, ?, ?, ?, ?) ON CONFLICT(nodeId) DO NOTHING',
      ).run(m.nodeId, ...vals);
      if (Number(ins.changes) > 0) return { ok: true, created: true };
      const upd = this.db.prepare(
        'UPDATE nodes SET role = ?, label = ?, currentVersion = ?, currentSha = ?, currentRef = ?, ' +
        'currentBuiltAt = ?, currentDirty = ?, stampRead = ?, installState = ?, provenance = ?, caps = ?, ' +
        'agentOps = ?, highestVersion = ?, previousVersion = ?, floorRead = ?, previousRead = ?, ' +
        'os = ?, measuredAt = ?, reachable = 1, ' +
        'unreachableSince = NULL, reportedPhase = ?, reportedTarget = ?, reportedStartedAt = ?, ' +
        'reportedUpdatedAt = ?, reportedDetail = ?, reportedSweep = ? WHERE nodeId = ? AND supersededBy IS NULL',
      ).run(...vals, m.nodeId);
      if (Number(upd.changes) > 0) return { ok: true, created: false };
      // The INSERT conflicted, so the row exists; the UPDATE's only other
      // predicate is `supersededBy IS NULL`, so the row names its heir.
      return { ok: false, why: 'superseded', supersededBy: this.nodeLeaseRow(m.nodeId)!.supersededBy! };
    });
  }

  /** A connection absent on this sweep (§8): `reachable = 0` on the live row(s)
   *  carrying its label, `unreachableSince` the FIRST sweep it was missing on.
   *  With no live row, a never-measured placeholder keyed by the label — shown,
   *  never dropped. The placeholder's `agentOps` is `''` for a fleet row (an
   *  agent connection whose ops are not yet known) and NULL for any other role
   *  (no agent by construction). A second measurement-group writer (D-3207):
   *  `upsertNodeMeasurement` cannot make this write, because there is nothing
   *  measured to upsert on the sweep a connection drops. */
  markUnreachable(label: string, role: NodeRole, at: number): MarkUnreachableResult {
    return tx(this.db, (): MarkUnreachableResult => {
      const upd = this.db.prepare(
        'UPDATE nodes SET reachable = 0, unreachableSince = COALESCE(unreachableSince, ?) ' +
        'WHERE label = ? AND supersededBy IS NULL',
      ).run(at, label);
      if (Number(upd.changes) > 0) {
        const row = this.nodeByLabel(label)!;
        return { ok: true, nodeId: row.nodeId, created: false, since: row.unreachableSince! };
      }
      const ins = this.db.prepare(
        'INSERT INTO nodes (nodeId, role, label, stampRead, installState, provenance, caps, agentOps, ' +
        'floorRead, previousRead, os, ' +
        "reachable, unreachableSince) VALUES (?, ?, ?, 'unreadable', 'unknown', 'unknown', '', ?, " +
        "'unmeasured', 'unmeasured', 'unknown', 0, ?) " +
        'ON CONFLICT(nodeId) DO NOTHING',
      ).run(label, role, label, role === 'fleet' ? '' : null, at);
      if (Number(ins.changes) > 0) return { ok: true, nodeId: label, created: true, since: at };
      return { ok: false, why: 'label-key-taken', supersededBy: this.nodeLeaseRow(label)!.supersededBy };
    });
  }

  /** The identity group (§8). A measured node-id on a connection whose label
   *  keys a row re-keys that row IN PLACE — history, lease, request and its
   *  refusal rows carried — unless a row with that id already exists, when the
   *  label row is superseded by it instead. The id measured NOW is the node's
   *  identity (D-3208): if the `nodeId` row itself is currently superseded —
   *  a retired identity has come back, e.g. a `~/.ccrc` restored from a
   *  snapshot — it is REVIVED here, before every OTHER live row carrying the
   *  label is superseded toward it; without the revive the two rows would
   *  point at each other and both read as superseded forever. Then every
   *  OTHER live row carrying the label under a different id is superseded
   *  too: the same connection answering a new id is a re-installed box, and
   *  its old identity is retired (D-3193). A REVIVED row's lease then follows
   *  the label, not its frozen columns (D-3412, `leaseFollowsLabel`): one box,
   *  one lease. One transaction; idempotent. */
  rekeyNode(label: string, nodeId: string): RekeyNodeResult {
    if (!NODE_ID_RE.test(nodeId)) return { ok: false, why: 'bad-node-id' };
    return tx(this.db, (): RekeyNodeResult => {
      let how: 'rekeyed' | 'superseded' | 'no-label-row' = 'no-label-row';
      // D-3412: the lease a revive must not lose. Read BEFORE either supersede below — the busy same-label live row
      // this rekey is about to retire (the run the box is actually doing) — and only when a revive is possible.
      const heir = this.nodeLeaseRow(nodeId);
      const donor = heir === null || heir.supersededBy === null ? undefined : this.db.prepare(
        'SELECT nodeId FROM nodes WHERE label = ? AND supersededBy IS NULL AND nodeId <> ? ' +
        `AND updateState NOT IN ${SETTLED_UPDATE_SQL} ORDER BY updateStartedAt IS NULL, updateStartedAt DESC, nodeId LIMIT 1`,
      ).get(label, nodeId) as { nodeId: string } | undefined;
      const sup = this.db.prepare(
        'UPDATE nodes SET supersededBy = ? WHERE nodeId = ? AND supersededBy IS NULL ' +
        'AND EXISTS (SELECT 1 FROM nodes WHERE nodeId = ?)',
      ).run(nodeId, label, nodeId);
      if (Number(sup.changes) > 0) {
        how = 'superseded';
      } else {
        const moved = this.db.prepare('UPDATE nodes SET nodeId = ? WHERE nodeId = ? AND supersededBy IS NULL')
          .run(nodeId, label);
        if (Number(moved.changes) > 0) {
          this.db.prepare('UPDATE node_release_refusals SET nodeId = ? WHERE nodeId = ?').run(nodeId, label);
          how = 'rekeyed';
        }
      }
      const rev = this.db.prepare(
        'UPDATE nodes SET supersededBy = NULL WHERE nodeId = ? AND supersededBy IS NOT NULL',
      ).run(nodeId);
      const revived = Number(rev.changes) > 0;
      const retired = this.db.prepare(
        'UPDATE nodes SET supersededBy = ? WHERE label = ? AND supersededBy IS NULL AND nodeId <> ? AND nodeId <> ?',
      ).run(nodeId, label, nodeId, label);
      if (revived) this.leaseFollowsLabel(label, nodeId, donor === undefined ? null : donor.nodeId);
      return { ok: true, how, retired: Number(retired.changes), revived };
    });
  }

  /** `rekeyNode`'s lease step for a REVIVED row (D-3412), AFTER every same-label row this rekey retires is
   *  retired: one box, one lease. The revived row's lease columns are frozen at the day it was retired, so they say
   *  nothing about the box's run now. Decided in this order:
   *  - a row that HALTS (`isHalting`'s notion, `haltingRowSql`: `reverted`, or `failed` whose detail does not begin
   *    `provenance:`) keeps its verdict — `handOffLease` and `releaseLease` each refuse it in their own `WHERE`, so
   *    nothing is written whatever else is busy (the halt blocks every other move until `ack`; the retired row's
   *    lease is dropped, W2's gap); every other settled row — `idle`, and a `failed: provenance:` row, whose verdict
   *    survives in `node_release_refusals` — is handed a lease but is never released;
   *  - a same-label row this rekey retired that held a busy lease HANDS it over (`handOffLease`) — it is the run the
   *    box is doing, so it is never dropped, and it replaces whatever the revived row froze;
   *  - otherwise a revived BUSY row keeps its lease unless a live row with a DIFFERENT label is busy, when it is
   *    released `idle` (`releaseLease`, its request standing) with a detail naming the rekey.
   *  It calls only the lease group's writers, and opens no `tx()` — it runs inside `rekeyNode`'s. */
  private leaseFollowsLabel(label: string, nodeId: string, donorId: string | null): void {
    const row = this.nodeLeaseRow(nodeId);
    if (row === null) return;
    if (donorId !== null && this.handOffLease(donorId, nodeId).ok) return;   // refuses a heir that halts, in its own WHERE
    const other = this.db.prepare(
      `SELECT nodeId FROM nodes WHERE label <> ? AND supersededBy IS NULL AND updateState NOT IN ${SETTLED_UPDATE_SQL} LIMIT 1`,
    ).get(label) as { nodeId: string } | undefined;
    if (other === undefined) return;
    this.releaseLease(nodeId, 'idle', `${REKEY_RELEASE_DETAIL} (${other.nodeId} holds the lease)`, row.updateStartedAt);   // refuses a settled row itself
  }

  /** A refusal, a drop, a deadline, or a `failed`/`reverted`/stamp-mismatch
   *  report (§8, §10): a BUSY lease back to a settled state. The request
   *  columns are untouched — a refusal does not consume the request (decision
   *  7). `expectedStartedAt` is the row's OWN `updateStartedAt` — the
   *  acquire's ms clock value, NOT a unique lease id — as the caller last
   *  read it, when the release is report-driven — never a report's own
   *  `startedAt` (W4 review 155, C33, D-3405: the two boxes' clocks are never
   *  ordered against each other; freshness is the report DIFFERING from what
   *  the row held AND naming this lease's own tag, both decided by the
   *  caller before this write, never a timestamp compared here) — and `null`
   *  otherwise. The guard's WHERE clause is IDENTITY: a write whose caller
   *  observed a lease that has since moved on (a newer `dispatchNode`,
   *  between that read and this write) is refused; one observing the SAME
   *  lease, or observing none (a legacy row with no recorded start), always
   *  proceeds. In practice this is DEFENCE IN DEPTH, structurally
   *  unreachable today: the caller (`applyMeasurement`, `inventory.ts`) reads
   *  `preRow` and reaches this write in one synchronous stretch with no
   *  await between them, so nothing can move the row's `updateStartedAt` in
   *  between — the clause guards against a caller shape that does not exist
   *  yet, not a race this build can produce. */
  releaseLease(nodeId: string, to: SettledUpdateState, detail: string, expectedStartedAt: number | null): ReleaseLeaseResult {
    const res = this.db.prepare(
      'UPDATE nodes SET updateState = ?, updateDetail = ? WHERE nodeId = ? AND supersededBy IS NULL ' +
      `AND updateState NOT IN ${SETTLED_UPDATE_SQL} ` +
      'AND (? IS NULL OR updateStartedAt IS NULL OR updateStartedAt IS ?)',
    ).run(to, detail, nodeId, expectedStartedAt, expectedStartedAt);
    if (Number(res.changes) > 0) return { ok: true, state: to };
    const row = this.nodeLeaseRow(nodeId);
    if (row === null) return { ok: false, why: 'unknown-node' };
    if (row.supersededBy !== null) return { ok: false, why: 'superseded', supersededBy: row.supersededBy };
    if ((SETTLED_UPDATE_STATES as readonly string[]).includes(row.updateState)) {
      return { ok: false, why: 'not-busy', state: row.updateState };
    }
    // Live and busy, and still refused: the identity clause is the only
    // predicate left, and it fails only when `updateStartedAt` is set and no
    // longer matches what the caller expected — the lease moved on.
    return { ok: false, why: 'stale-report', updateStartedAt: row.updateStartedAt! };
  }

  /** Convergence (§10): the row back to `idle` and the request THIS lease served cleared — the only path besides
   *  `ack` that clears one. Refused on a HALTED row (`failed`/`reverted` wait for the operator's `ack`); takes the
   *  same identity guard as `releaseLease` (C33, D-3405).
   *
   *  D-7678: a request written BESIDE the running lease is kept — the row was busy, the lease is dated, the
   *  request is later than the lease's start — because the lease could not have served it: it is the operator's
   *  newer tap, waiting its turn, and the dispatcher moves it next. D-7688: only an UPDATE strictly newer than the
   *  lease's target, and than what the row now runs, is such a tap. A tag at or below either is one the settled
   *  move already delivers or passes, so the dispatcher could only refuse it `not-newer` — and on a fleet row that
   *  refusal holds every server move `waiting-for-fleet` until an ack, the very split the keep exists to close.
   *  `isNewerTag` is not SQL, so the keep is decided here, in JS, inside the same IMMEDIATE transaction as the
   *  write. Both times are this server's own ms clock (`requestNode`'s `at`, `dispatchNode`'s `startedAt`), so no
   *  cross-box ordering is involved. Every other request is cleared exactly as before: one the lease served (its
   *  own tag, or written before the lease started or in its millisecond), one beside a lease nothing dated, and a
   *  met request on an idle row (the dispatcher's `met:` settle). `keptRequest` says which. */
  settleNode(nodeId: string, detail: string, expectedStartedAt: number | null): SettleNodeResult {
    return tx(this.db, (): SettleNodeResult => {
      const had = this.requestedTagOf(nodeId) !== null;
      const kept = this.requestOutlivesLease(nodeId);
      const keep = kept ? 1 : 0;
      const res = this.db.prepare(
        "UPDATE nodes SET updateState = 'idle', updateDetail = ?, " +
        'requestedTag = CASE WHEN ? = 1 THEN requestedTag ELSE NULL END, ' +
        'requestedKind = CASE WHEN ? = 1 THEN requestedKind ELSE NULL END, ' +
        'requestedAt = CASE WHEN ? = 1 THEN requestedAt ELSE NULL END ' +
        'WHERE nodeId = ? AND supersededBy IS NULL ' +
        `AND updateState NOT IN ${HALTED_UPDATE_SQL} ` +
        'AND (? IS NULL OR updateStartedAt IS NULL OR updateStartedAt IS ?)',
      ).run(detail, keep, keep, keep, nodeId, expectedStartedAt, expectedStartedAt);
      if (Number(res.changes) > 0) return { ok: true, clearedRequest: had && !kept, keptRequest: had && kept };
      const row = this.nodeLeaseRow(nodeId);
      if (row === null) return { ok: false, why: 'unknown-node' };
      if (row.supersededBy !== null) return { ok: false, why: 'superseded', supersededBy: row.supersededBy };
      const halted = haltedOf(row.updateState);
      if (halted !== null) return { ok: false, why: 'halted', state: halted };
      return { ok: false, why: 'stale-report', updateStartedAt: row.updateStartedAt! };
    });
  }

  /** The resolved group (§9): the resolver's three columns and nothing else.
   *  `changed` is decided in the `WHERE` (NULL-safe `IS`), so a resolution that
   *  says what the row already says writes nothing. */
  resolveNode(nodeId: string, r: NodeResolvedColumns): ResolveNodeResult {
    const res = this.db.prepare(
      'UPDATE nodes SET channel = ?, desiredTag = ?, resolveDetail = ? WHERE nodeId = ? AND supersededBy IS NULL ' +
      'AND NOT (channel IS ? AND desiredTag IS ? AND resolveDetail IS ?)',
    ).run(r.channel, r.desiredTag, r.resolveDetail, nodeId, r.channel, r.desiredTag, r.resolveDetail);
    if (Number(res.changes) > 0) return { ok: true, changed: true };
    const row = this.nodeLeaseRow(nodeId);
    if (row === null) return { ok: false, why: 'unknown-node' };
    if (row.supersededBy !== null) return { ok: false, why: 'superseded', supersededBy: row.supersededBy };
    return { ok: true, changed: false };
  }

  /** `POST /api/updates/ack` (§12; D-3183): in ONE transaction, a
   *  SETTLED row back to `idle`, its request cleared, and this node's refusals
   *  deleted. A busy row is refused and nothing is written — an ack never
   *  kills a live lease; `unknown` and a token this build cannot name are
   *  busy. `updateTarget` survives, so "last tried v0.0.10" stays readable. */
  ackNode(nodeId: string): AckNodeResult {
    return tx(this.db, (): AckNodeResult => {
      const had = this.requestedTagOf(nodeId) !== null;
      const res = this.db.prepare(
        "UPDATE nodes SET updateState = 'idle', updateDetail = ?, requestedTag = NULL, requestedKind = NULL, " +
        `requestedAt = NULL WHERE nodeId = ? AND supersededBy IS NULL AND updateState IN ${SETTLED_UPDATE_SQL}`,
      ).run(ACK_DETAIL, nodeId);
      if (Number(res.changes) > 0) {
        const cleared = this.db.prepare('DELETE FROM node_release_refusals WHERE nodeId = ?').run(nodeId);
        return { ok: true, clearedRequest: had, clearedRefusals: Number(cleared.changes) };
      }
      const row = this.nodeLeaseRow(nodeId);
      if (row === null) return { ok: false, why: 'unknown-node' };
      if (row.supersededBy !== null) return { ok: false, why: 'superseded', supersededBy: row.supersededBy };
      return { ok: false, why: 'busy', state: busyOf(row.updateState) ?? 'unknown' };
    });
  }

  /** The request group's SETTER (design §6, §12; programme wave 5): the
   *  `apply` and `rollback` routes write the operator's one-tap here, and it
   *  stands until convergence (`settleNode`) or the operator (`ackNode`)
   *  clears it — a refusal or a drop never does (decision 7). Writes the three
   *  request columns and nothing else, on a LIVE row. THIS WRITER does not
   *  refuse a row that holds a lease — it is written beside it, and since D-7678
   *  `settleNode` KEEPS a request written after that lease started for an update
   *  newer than its target (D-7688; it clears only the request the lease served), so `{all: true}`'s `requestAll` writes one beside a busy row and reports it `queued`. The
   *  single-node route still refuses a busy named node `409 busy` (D-3386). The
   *  previous request is read inside the same IMMEDIATE transaction only to
   *  REPORT it (`replaced`); the write's own `WHERE` is the guard. `at` is the
   *  caller's clock: a value that is not a non-negative safe integer throws,
   *  because SQLite binds NaN as NULL (`markReleaseNotified`'s reason). */
  requestNode(nodeId: string, tag: string, kind: RequestKind, at: number): RequestNodeResult {
    if (!Number.isSafeInteger(at) || at < 0) {
      throw new RangeError(`requestNode: at must be a non-negative integer ms timestamp, got ${String(at)}`);
    }
    if (!isReleaseTag(tag)) return { ok: false, why: 'bad-tag' };
    if (!isRequestKind(kind)) return { ok: false, why: 'bad-kind' };
    return tx(this.db, (): RequestNodeResult => {
      const prev = this.db.prepare('SELECT requestedTag, requestedKind FROM nodes WHERE nodeId = ?')
        .get(nodeId) as { requestedTag: string | null; requestedKind: string | null } | undefined;
      const res = this.db.prepare(
        'UPDATE nodes SET requestedTag = ?, requestedKind = ?, requestedAt = ? WHERE nodeId = ? AND supersededBy IS NULL',
      ).run(tag, kind, at, nodeId);
      if (Number(res.changes) > 0) {
        if (prev === undefined || prev.requestedTag === null) return { ok: true, replaced: null };
        return { ok: true, replaced: { tag: prev.requestedTag,
          kind: isRequestKind(prev.requestedKind) ? prev.requestedKind : null } };
      }
      const row = this.nodeLeaseRow(nodeId);
      if (row === null) return { ok: false, why: 'unknown-node' };
      // The row exists and the only other predicate is `supersededBy IS NULL`.
      return { ok: false, why: 'superseded', supersededBy: row.supersededBy! };
    });
  }

  /** THE lease acquire (design §6, §10; programme wave 5) — the ONE writer
   *  that moves a settled row to busy. One `UPDATE … WHERE` under `tx`
   *  (`BEGIN IMMEDIATE`, synchronous), so two sweeps cannot dispatch two
   *  nodes: the row must be live and settled; NO live row anywhere may hold a
   *  lease (busy is `NOT IN` settled, so `unknown` and a token this build
   *  cannot name hold it — W2's stance; a superseded row is invisible here as
   *  everywhere); and a rollback must match the operator's rollback request
   *  (D-3376 — a move down is never automatic;
   *  an update carries no such clause, since an auto-driven update has no
   *  request). The row's own `IN settled` predicate is subsumed by the
   *  `NOT EXISTS` (a live row is one of the rows it reads) and is kept as the
   *  rule's plain statement. Capability, direction and the halt are policy,
   *  decided by the pure planner (`update/dispatch.ts`) in the same
   *  synchronous stretch (D-3377). The request columns are
   *  never written here, and the row reads `pending` until the sweep settles
   *  or releases it (D-3382). A zero-change write is read
   *  back in the same transaction only to LABEL the refusal (the `markAcked`
   *  idiom). `startedAt` is the caller's clock and throws as `requestNode`'s
   *  `at` does. */
  dispatchNode(nodeId: string, target: string, kind: RequestKind, startedAt: number, detail: string): DispatchNodeResult {
    if (!Number.isSafeInteger(startedAt) || startedAt < 0) {
      throw new RangeError(`dispatchNode: startedAt must be a non-negative integer ms timestamp, got ${String(startedAt)}`);
    }
    if (!isReleaseTag(target)) return { ok: false, why: 'bad-tag' };
    if (!isRequestKind(kind)) return { ok: false, why: 'bad-kind' };
    return tx(this.db, (): DispatchNodeResult => {
      const res = this.db.prepare(
        "UPDATE nodes SET updateState = 'pending', updateTarget = ?, updateStartedAt = ?, updateDetail = ? " +
        `WHERE nodeId = ? AND supersededBy IS NULL AND updateState IN ${SETTLED_UPDATE_SQL} ` +
        `AND NOT EXISTS (SELECT 1 FROM nodes b WHERE b.supersededBy IS NULL AND b.updateState NOT IN ${SETTLED_UPDATE_SQL}) ` +
        "AND (? <> 'rollback' OR (requestedKind = 'rollback' AND requestedTag = ?))",
      ).run(target, startedAt, detail, nodeId, kind, target);
      if (Number(res.changes) > 0) return { ok: true };
      const row = this.nodeLeaseRow(nodeId);
      if (row === null) return { ok: false, why: 'unknown-node' };
      if (row.supersededBy !== null) return { ok: false, why: 'superseded', supersededBy: row.supersededBy };
      const holder = this.db.prepare(
        `SELECT nodeId FROM nodes WHERE supersededBy IS NULL AND updateState NOT IN ${SETTLED_UPDATE_SQL} ORDER BY nodeId LIMIT 1`,
      ).get() as { nodeId: string } | undefined;
      if (holder !== undefined) return { ok: false, why: 'busy', heldBy: holder.nodeId };
      // Live, settled, no lease held anywhere, and still refused: the rollback
      // clause is the only predicate left (an update cannot reach this line).
      return { ok: false, why: 'no-request' };
    });
  }

  /** A refusal the dispatcher planned, written where the operator reads it
   *  (design §9/§10/§12: a settled, non-halting refusal "shown in
   *  `updateDetail`"; D-3375). `updateDetail` ONLY, ONLY
   *  on a live `idle` row, and ONLY when the text differs — the dispatcher
   *  re-plans every node on every run, so one refusal is written once, not
   *  every sweep. It never touches a `failed`/`reverted` row, whose detail is
   *  the verdict `isHalting` reads (the `provenance:` prefix is what keeps a
   *  provenance verdict non-halting), nor a busy row, whose detail is its
   *  lease's; and it never touches the request (decision 7). */
  noteDispatchRefusal(nodeId: string, detail: string): NoteDispatchRefusalResult {
    return tx(this.db, (): NoteDispatchRefusalResult => {
      const res = this.db.prepare(
        'UPDATE nodes SET updateDetail = ? WHERE nodeId = ? AND supersededBy IS NULL ' +
        "AND updateState = 'idle' AND updateDetail IS NOT ?",
      ).run(detail, nodeId, detail);
      if (Number(res.changes) > 0) return { ok: true, changed: true };
      const row = this.nodeLeaseRow(nodeId);
      if (row === null) return { ok: false, why: 'unknown-node' };
      if (row.supersededBy !== null) return { ok: false, why: 'superseded', supersededBy: row.supersededBy };
      if (row.updateState !== 'idle') return { ok: false, why: 'not-idle', state: row.updateState };
      return { ok: true, changed: false };
    });
  }

  /** What the node said about a lease it now HOLDS (D-3413; the bound's arms B and D): `updateDetail` ONLY, ONLY on a
   *  live BUSY row, and ONLY while that row's `updateStartedAt` is the lease the caller acquired (`startedAt` — the
   *  acquire's ms clock value, the same identity `releaseLease`'s guard reads). The state stays as it is, `pending`,
   *  and the request is untouched: a hold releases nothing. It never writes over a settled row (a report or the
   *  deadline got there first, and a `failed` row's detail is the verdict the halt reads) nor over a newer lease. */
  noteLeaseDetail(nodeId: string, detail: string, startedAt: number): NoteLeaseDetailResult {
    return tx(this.db, (): NoteLeaseDetailResult => {
      const res = this.db.prepare(
        'UPDATE nodes SET updateDetail = ? WHERE nodeId = ? AND supersededBy IS NULL ' +
        `AND updateState NOT IN ${SETTLED_UPDATE_SQL} AND updateStartedAt IS ?`,
      ).run(detail, nodeId, startedAt);
      if (Number(res.changes) > 0) return { ok: true };
      const row = this.nodeLeaseRow(nodeId);
      if (row === null) return { ok: false, why: 'unknown-node' };
      if (row.supersededBy !== null) return { ok: false, why: 'superseded', supersededBy: row.supersededBy };
      if ((SETTLED_UPDATE_STATES as readonly string[]).includes(row.updateState)) {
        return { ok: false, why: 'not-busy', state: row.updateState };
      }
      return { ok: false, why: 'stale-report', updateStartedAt: row.updateStartedAt };
    });
  }

  /** The lease follows the label (D-3412; `rekeyNode` is its only caller): the four lease columns of a BUSY row
   *  this rekey RETIRED toward `toNodeId`, copied onto the heir — the row carrying the same label that was revived.
   *  Guards, all in the `WHERE`: the heir is live and does not HALT (`haltingRowSql`, `isHalting`'s own notion: a
   *  verdict is never written over, but a `failed: provenance:` row halts nothing and receives the lease); the donor is the
   *  same label's, busy, and retired toward THIS heir. The request columns are not the lease's and are not touched,
   *  and neither is the donor row. It opens no `tx()`: it runs inside `rekeyNode`'s, like `releaseLease`. */
  handOffLease(fromNodeId: string, toNodeId: string): HandOffLeaseResult {
    const res = this.db.prepare(
      'UPDATE nodes SET updateState = f.updateState, updateTarget = f.updateTarget, ' +
      'updateStartedAt = f.updateStartedAt, updateDetail = f.updateDetail FROM nodes f ' +
      'WHERE nodes.nodeId = ? AND nodes.supersededBy IS NULL ' +
      `AND NOT ${haltingRowSql('nodes')} ` +
      'AND f.nodeId = ? AND f.label = nodes.label AND f.supersededBy = nodes.nodeId ' +
      `AND f.updateState NOT IN ${SETTLED_UPDATE_SQL}`,
    ).run(toNodeId, fromNodeId);
    if (Number(res.changes) > 0) return { ok: true };
    const row = this.nodeLeaseRow(toNodeId);
    if (row === null) return { ok: false, why: 'unknown-node' };
    if (row.supersededBy !== null) return { ok: false, why: 'superseded', supersededBy: row.supersededBy };
    if (rowHalts(row.updateState, row.updateDetail)) return { ok: false, why: 'halted', state: row.updateState };
    return { ok: false, why: 'no-lease-to-hand' };
  }

  /** Every LIVE node — the inventory every reader starts from; a superseded row
   *  is invisible here (§8). */
  nodes(): NodeRow[] {
    return (this.db.prepare(`SELECT ${NODE_COLUMNS} FROM nodes WHERE supersededBy IS NULL ORDER BY label, nodeId`)
      .all() as unknown as RawNodeRow[]).map(nodeRowOf);
  }

  /** Any row by id, superseded included — so a caller holding an old id can
   *  learn its heir. `null` = no such row. */
  node(nodeId: string): NodeRow | null {
    const r = this.db.prepare(`SELECT ${NODE_COLUMNS} FROM nodes WHERE nodeId = ?`)
      .get(nodeId) as unknown as RawNodeRow | undefined;
    return r === undefined ? null : nodeRowOf(r);
  }

  /** The live row carrying this connection label, the latest measurement
   *  first (a never-measured placeholder last). `null` = none. */
  nodeByLabel(label: string): NodeRow | null {
    const r = this.db.prepare(
      `SELECT ${NODE_COLUMNS} FROM nodes WHERE label = ? AND supersededBy IS NULL ` +
      'ORDER BY measuredAt IS NULL, measuredAt DESC, nodeId LIMIT 1',
    ).get(label) as unknown as RawNodeRow | undefined;
    return r === undefined ? null : nodeRowOf(r);
  }

  /** The lease-state read a zero-change node write takes its `why` from —
   *  AFTER the write, never before it. `null` = no row with this id. */
  private nodeLeaseRow(nodeId: string): { updateState: UpdateState; updateStartedAt: number | null; updateDetail: string | null; supersededBy: string | null } | null {
    const r = this.db.prepare('SELECT updateState, updateStartedAt, updateDetail, supersededBy FROM nodes WHERE nodeId = ?')
      .get(nodeId) as { updateState: string; updateStartedAt: number | null; updateDetail: string | null; supersededBy: string | null } | undefined;
    if (r === undefined) return null;
    return { updateState: isUpdateState(r.updateState) ? r.updateState : 'unknown',
             updateStartedAt: r.updateStartedAt, updateDetail: r.updateDetail, supersededBy: r.supersededBy };
  }

  /** D-7678/D-7688: whether `settleNode` keeps this row's request — a busy row with a dated lease, a request written
   *  after the lease started, and an UPDATE strictly newer than the lease's target and than every version the row
   *  now reads (`currentVersion`, `highestVersion`: the measurement the settle follows). A tag that is not a
   *  release tag is never newer, so it is cleared. Read inside `settleNode`'s transaction. */
  private requestOutlivesLease(nodeId: string): boolean {
    const r = this.db.prepare(
      'SELECT updateState, updateTarget, updateStartedAt, requestedTag, requestedKind, requestedAt, currentVersion, highestVersion ' +
      'FROM nodes WHERE nodeId = ?',
    ).get(nodeId) as {
      updateState: string; updateTarget: string | null; updateStartedAt: number | null; requestedTag: string | null;
      requestedKind: string | null; requestedAt: number | null; currentVersion: string | null; highestVersion: string | null;
    } | undefined;
    if (r === undefined || (SETTLED_UPDATE_STATES as readonly string[]).includes(r.updateState)) return false;
    if (r.requestedKind !== 'update' || r.requestedAt === null || r.updateStartedAt === null || r.requestedAt <= r.updateStartedAt) return false;
    const tag = r.requestedTag;
    if (!isReleaseTag(tag) || !isReleaseTag(r.updateTarget) || !isNewerTag(tag, r.updateTarget)) return false;
    for (const v of [r.currentVersion, r.highestVersion]) {
      if (isReleaseTag(v) && !isNewerTag(tag, v)) return false;
    }
    return true;
  }

  /** Whether a request was outstanding, for `clearedRequest` — a report,
   *  never a guard; the writes' own `WHERE`s are the guards. */
  private requestedTagOf(nodeId: string): string | null {
    const r = this.db.prepare('SELECT requestedTag FROM nodes WHERE nodeId = ?')
      .get(nodeId) as { requestedTag: string | null } | undefined;
    return r === undefined ? null : r.requestedTag;
  }

  // ── update intent ─────────────────────────────────────────────────────
  //
  // Desired state (design 2026-09-20 §6, §9). `setIntent` copies
  // `setAccountPools`'s journal sequence above: every refusal is decided
  // BEFORE the transaction and before either journal call; inside one `tx`
  // the epoch is MAX(db, journal) + 1, the journal line is appended FIRST,
  // the intent row second and the epoch row LAST — so a crash between append
  // and commit SKIPS an epoch and never reissues one. `update_intent` and
  // `update_epoch` have no other writer (Task 7's writer-group scan).

  /** Writes one scope's intent. The merge base is the scope's own row, else —
   *  a node scope written for the first time — the `'*'` row AS IT STANDS NOW:
   *  spec §9 makes `'*'` the fallback for a node with no row, and copying it at
   *  this moment freezes what the operator saw when they made the node its own
   *  scope. A later `'*'` write does not reach a node that has a row. */
  setIntent(scope: string, patch: UpdateIntentPatch, log: UpdateIntentLog, now: number): SetIntentResult {
    // Refused HERE — before `tx()` opens and before `log.maxEpoch()`/
    // `log.append()` run — so a refused write leaves no journal line and opens
    // no transaction it would only roll back. These reads and the transaction
    // below run in one synchronous call on `DatabaseSync`: nothing interleaves.
    if (patch.channel === undefined && patch.pinnedTag === undefined
        && patch.auto === undefined && patch.notify === undefined) {
      return { ok: false, why: 'empty-patch' };
    }
    const bad = badIntentField(patch);
    if (bad !== null) return { ok: false, why: 'bad-field', field: bad };
    // A node scope is a MEASURED node-id (`NODE_ID_RE`, Task 5's one
    // declaration, above in this file) on a live row. A live label-keyed row is
    // refused: `rekeyNode` never carries an `update_intent` row, so intent under
    // a label would be orphaned when the node-id is first measured
    // (D-3194).
    if (scope !== FLEET_SCOPE && (!NODE_ID_RE.test(scope) || this.db.prepare(
      'SELECT 1 AS one FROM nodes WHERE nodeId = ? AND supersededBy IS NULL',
    ).get(scope) === undefined)) {
      return { ok: false, why: 'unknown-scope', scope };
    }
    const own = this.intentFor(scope);
    const base = own ?? this.intentFor(FLEET_SCOPE);
    const channel = patch.channel ?? base?.channel ?? null;
    if (channel === null) {
      return { ok: false, why: 'no-channel', scope, base: own !== null ? scope : FLEET_SCOPE };
    }
    const row: UpdateIntentRow = {
      scope, channel,
      pinnedTag: patch.pinnedTag !== undefined ? patch.pinnedTag : (base?.pinnedTag ?? null),
      auto: patch.auto ?? base?.auto ?? INTENT_AUTO_FALLBACK,
      notify: patch.notify ?? base?.notify ?? INTENT_NOTIFY_FALLBACK,
      setAt: now,
      setBy: INTENT_SET_BY,
    };
    try {
      // D-7058: the floor is `journalFloor`, the journal-first order `appendThenApply`; the journal faults keep this
      // method's own mapping (`IntentJournalFault`, answered below), and any other error propagates as itself.
      return tx(this.db, () => appendThenApply<number, SetIntentResult, never>({
        decide: () => {
          const dbMax = (this.db.prepare('SELECT epoch AS e FROM update_epoch WHERE id = 1')
            .get() as { e: number }).e;
          let fileMax: number | null;
          try { fileMax = log.maxEpoch(); } catch (err) { throw new IntentJournalFault('journal-unreadable', err); }
          return { go: journalFloor(dbMax, fileMax) + 1 };
        },
        append: (epoch) => {
          try {
            log.append({ epoch, scope, channel, pinnedTag: row.pinnedTag, auto: row.auto,
                         notify: row.notify, setBy: row.setBy, at: now });
          } catch (err) { throw new IntentJournalFault('journal-unwritable', err); }
        },
        apply: (epoch) => {
          this.db.prepare(
            'INSERT INTO update_intent (scope, channel, pinnedTag, auto, notify, setAt, setBy) ' +
            'VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (scope) DO UPDATE SET channel = excluded.channel, ' +
            'pinnedTag = excluded.pinnedTag, auto = excluded.auto, notify = excluded.notify, ' +
            'setAt = excluded.setAt, setBy = excluded.setBy',
          ).run(scope, channel, row.pinnedTag, row.auto, row.notify, now, row.setBy);
          this.db.prepare('UPDATE update_epoch SET epoch = ?, issuedAt = ? WHERE id = 1').run(epoch, now);
          return { ok: true as const, row, epoch };
        },
      }));
    } catch (err) {
      if (!(err instanceof IntentJournalFault)) throw err;
      return err.why === 'journal-unreadable'
        ? { ok: false, why: 'journal-unreadable', detail: err.message }
        : { ok: false, why: 'journal-unwritable', detail: err.message };
    }
  }

  /** Every intent row, `'*'` first (`ORDER BY scope`: `'*'` is 0x2A, below
   *  every character a nodeId starts with). */
  intents(): UpdateIntentRow[] {
    return (this.db.prepare(`SELECT ${INTENT_COLUMNS_SQL} FROM update_intent ORDER BY scope`)
      .all() as unknown as IntentRowDb[]).map(intentOfDb);
  }

  /** One scope's row. `null` = no row for that scope — for a node, "the fleet
   *  default applies" (spec §9) — which is a different answer from a row whose
   *  `channel` reads null. */
  intentFor(scope: string): UpdateIntentRow | null {
    const r = this.db.prepare(`SELECT ${INTENT_COLUMNS_SQL} FROM update_intent WHERE scope = ?`)
      .get(scope) as unknown as IntentRowDb | undefined;
    return r === undefined ? null : intentOfDb(r);
  }

  /** The projection's epoch — the migration seeds the one row, so no reader
   *  handles absence. */
  updateEpoch(): { epoch: number; issuedAt: number } {
    return this.db.prepare('SELECT epoch, issuedAt FROM update_epoch WHERE id = 1')
      .get() as { epoch: number; issuedAt: number };
  }

  // ── delegation broker wave 3, Task 7: the report-only coordination projection ────────────────────────────────────
  // The six `delegation_*` tables (MIGRATIONS entry 22) are REPAIRABLE OUTPUT. The journal and the checkpoint are the
  // authority (Task 8 owns both, and `delegation-model.ts` owns their shapes); these six methods (the full projection, the delta
  // projection, the event insert and its batch, the event stats and the read-back) only make SQLite say
  // what they say. The delta projection is the one per-row updater, and it never reaches a lease row: the full projection stays the
  // parity reference it falls back to and the repair that heals what the delta's checks cannot see. `CoordStore` stays synchronous
  // and holds no health and no coordinator intent as an authority: the
  // checkpoint's `observationIntervals` and `coordinatorIntentByParent` do, and the session rows below are DERIVED from that
  // map before they reach this method.
  //
  // TWO KINDS OF TABLE. The checkpoint carries sessions, attempts, activities, leases and lineage, so projecting it rebuilds
  // those five. It carries NO events: `delegation_events` is journal-derived, written only by `insertDelegationEvent` and its
  // one-transaction batch `insertDelegationEvents` (one shared row writer), and a
  // projection neither inserts nor rewrites one (ruling R20: a full delete and re-insert of the events table is O(events) on
  // this synchronous loop, about 3 s per 100K rows). A lost or damaged events table is repaired by replaying the retained
  // journal through those two, not by projecting.

  /**
   * Makes the five non-event tables say what `checkpoint` says, in ONE transaction, in this order (every step is a
   * dependency edge of the foreign keys, which the connection must enforce):
   *   1. read the current session keys; `leaving` = current minus the checkpoint's;
   *   2. DELETE `delegation_lineage`, then `delegation_leases`;
   *   3. DELETE the `delegation_events` of each LEAVING session only (`delegation_events_by_parent`, one statement each);
   *   4. DELETE `delegation_attempts`, then `delegation_activities`;
   *   5. DELETE each leaving `delegation_sessions` row;
   *   6. UPSERT `delegation_sessions` (`INSERT ... ON CONFLICT (sessionId, parentIncarnation) DO UPDATE` of every other column,
   *      so a staying session keeps its row and its events);
   *   7. INSERT activities, attempts, leases, lineage.
   * A fault at any statement rolls the whole replacement back; the previous projection survives intact. The cost is
   * O(the five tables) plus O(the events of the sessions that leave), never O(all events).
   *
   * Everything refusable is refused BEFORE the transaction opens: the checkpoint's version and applied position, the
   * lease invariants (`assertLeases`), every row's encoding, a session key repeated inside the checkpoint, and a handle that
   * does not enforce foreign keys. A row the
   * schema itself refuses (a CHECK, a unique index, a foreign key) throws SQLite's error from inside the transaction.
   */
  projectDelegationCheckpoint(checkpoint: DelegationCheckpointV1): void {
    if (checkpoint.v !== 1) throw new DelegationModelError('bad-checkpoint', `version ${String(checkpoint.v)} is not a version-1 checkpoint`);
    const applied = checkpoint.appliedJournalSequence;
    if (!Number.isSafeInteger(applied) || applied < 0) {
      throw new DelegationModelError('bad-checkpoint', `appliedJournalSequence ${String(applied)} is not a non-negative integer`);
    }
    assertLeases(checkpoint);
    // Encoded now, outside the transaction: a malformed instant or list is a refusal, not a rollback.
    const sessions = checkpoint.sessions.map((r) => delegationSessionCodec.toDb(r));
    const activities = checkpoint.activities.map((r) => delegationActivityCodec.toDb(r));
    const attempts = checkpoint.attempts.map((r) => delegationAttemptCodec.toDb(r));
    const leases = checkpoint.leases.map((r) => delegationLeaseCodec.toDb(r));
    const withheld = this.lineageWithoutRun(checkpoint.lineage);
    const lineage = checkpoint.lineage.filter((r) => !withheld.has(r.lineageId)).map((r) => delegationLineageCodec.toDb(r));
    const sessionKey = (id: unknown, incarnation: unknown): string => JSON.stringify([id, incarnation]);
    // A key repeated inside the checkpoint is refused HERE, before BEGIN. The plain INSERT used to refuse it with a UNIQUE
    // error; the upsert would take it quietly (it updates the one row twice and the last wins), narrowing a distinction the
    // checkpoint carried: two rows for one session is a corrupt checkpoint, not a session with a second opinion.
    const staying = new Set<string>();
    for (const r of sessions) {
      const key = sessionKey(r.sessionId, r.parentIncarnation);
      if (staying.has(key)) {
        throw new DelegationModelError('bad-checkpoint', `session ${String(r.sessionId)} (incarnation ${String(r.parentIncarnation)}) appears more than once`);
      }
      staying.add(key);
    }
    // `PRAGMA foreign_keys` is a no-op inside a transaction, so it is read here, before BEGIN. The statement order below is
    // a foreign-key order; on a handle that does not enforce them it would still "work" and prove nothing.
    const fk = (this.db.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number } | undefined)?.foreign_keys;
    if (fk !== 1) {
      throw new DelegationModelError('foreign-keys-off', `PRAGMA foreign_keys reads ${String(fk)}; the projection needs 1`);
    }

    tx(this.db, () => {
      const leaving = (this.db.prepare('SELECT sessionId, parentIncarnation FROM delegation_sessions').all() as
        Array<{ sessionId: string; parentIncarnation: string }>)
        .filter((k) => !staying.has(sessionKey(k.sessionId, k.parentIncarnation)));
      // Children before parents: lineage names leases and activities, leases name activities, and everything names sessions.
      this.db.prepare('DELETE FROM delegation_lineage').run();
      this.db.prepare('DELETE FROM delegation_leases').run();
      const deleteEvents = this.db.prepare('DELETE FROM delegation_events WHERE sessionId = ? AND parentIncarnation = ?');
      for (const k of leaving) deleteEvents.run(k.sessionId, k.parentIncarnation);
      this.db.prepare('DELETE FROM delegation_attempts').run();
      this.db.prepare('DELETE FROM delegation_activities').run();
      const deleteSession = this.db.prepare('DELETE FROM delegation_sessions WHERE sessionId = ? AND parentIncarnation = ?');
      for (const k of leaving) deleteSession.run(k.sessionId, k.parentIncarnation);
      const run = <Row, Col extends string>(sql: string, codec: DelegationRowCodec<Row, Col>, rows: ReadonlyArray<Readonly<Record<string, DelegationSqlValue>>>): void => {
        if (rows.length === 0) return;
        const stmt = this.db.prepare(sql);
        for (const row of rows) stmt.run(...codec.columns.map((c) => row[c]));
      };
      run(delegationUpsertSql(delegationSessionCodec, ['sessionId', 'parentIncarnation']), delegationSessionCodec, sessions);
      run(delegationInsertSql(delegationActivityCodec), delegationActivityCodec, activities);
      run(delegationInsertSql(delegationAttemptCodec), delegationAttemptCodec, attempts);
      run(delegationInsertSql(delegationLeaseCodec), delegationLeaseCodec, leases);
      run(delegationInsertSql(delegationLineageCodec), delegationLineageCodec, lineage);
    });
  }

  /**
   * The delta twin of `projectDelegationCheckpoint`: makes the five non-event tables say what `next` says, given that they say what
   * `prior` says, by writing only the rows that differ. `diffDelegationProjection` decides. When the change is only additions and
   * updates (no key leaves, no lease row and no lease-owned lineage row arrives, and a lease-owned lineage row changes only by
   * closing: wave 5's `delegation_leases` and `delegation_lineage` arms) it runs, in ONE transaction:
   *   1. each new row as a plain INSERT, parents first (sessions, activities, attempts, lineage), so an UPDATE below may point at a
   *      parent that is new in this same delta;
   *   2. each changed row as a compare-and-swap UPDATE keyed on its primary key, whose WHERE also carries every column's prior
   *      value (`IS ?`, so a NULL matches), so a row somebody edited since `prior` was projected changes nothing and the call
   *      refuses; each must change exactly one row;
   *   3. `SELECT COUNT(*)` on each of the five tables, each held to `next`'s length, on EVERY delta, a zero-row one included, so a
   *      row that went missing or turned up out of band is found at once.
   * A miss at 2 or 3 throws `projection-delta-mismatch` naming the table and the key or the two counts, the transaction rolls back,
   * and the caller repairs with the full projection. Any other change runs `projectDelegationCheckpoint(next)` and answers
   * `{ mode: 'full' }`. Values edited out of band in a row the delta does not touch wait for the next full projection.
   *
   * Everything the full projection refuses before its transaction is refused here the same way and with the same code, before
   * BEGIN and with SQLite unchanged: the version and applied position, the lease invariants, a changed or new row's
   * encoding, and a handle that does not enforce foreign keys. A `next` the diff declines (a repeated session key included) runs the
   * full projection before that last check, so the full path gives its own answer, its own foreign-keys check included.
   */
  projectDelegationCheckpointChanges(prior: DelegationCheckpointV1, next: DelegationCheckpointV1): DelegationProjectChangesResult {
    const diff = prepareDelegationProjectionChanges(prior, next);
    if (!diff.applicable || this.runLineageNeedsFull(prior, next)) { this.projectDelegationCheckpoint(next); return { mode: 'full' }; }
    const fk = (this.db.prepare('PRAGMA foreign_keys').get() as { foreign_keys: number } | undefined)?.foreign_keys;
    if (fk !== 1) throw new DelegationModelError('foreign-keys-off', `PRAGMA foreign_keys reads ${String(fk)}; the projection needs 1`);
    tx(this.db, () => {
      // Each statement is prepared at most once per call, the first time its table needs it (as the full path prepares once per table).
      const prepared = new Map<string, StatementSync>();
      const prep = (key: string, sql: () => string): StatementSync => { let st = prepared.get(key); if (st === undefined) { st = this.db.prepare(sql()); prepared.set(key, st); } return st; };
      const swap = <Row, Col extends string>(head: string, codec: DelegationRowCodec<Row, Col>, insertSql: () => string) => ({
        update: (u: DelegationProjectionUpdate): void => {
          const written = codec.columns.filter((c) => !u.keyColumns.includes(c));
          const res = prep(head, () => `${head} SET ${written.map((c) => `${c} = ?`).join(', ')} WHERE ${codec.columns.map((c) => `${c} IS ?`).join(' AND ')}`)
            .run(...written.map((c) => u.next[c] as DelegationSqlValue), ...codec.columns.map((c) => u.prior[c] as DelegationSqlValue));
          if (Number(res.changes) !== 1) throw new DelegationModelError('projection-delta-mismatch',
            `${u.table} row ${u.keyColumns.map((c) => String(u.prior[c])).join(', ')}: the compare-and-swap changed ${String(res.changes)} rows`);
        },
        insert: (i: DelegationProjectionInsert): void => { prep(i.table, insertSql).run(...codec.columns.map((c) => i.values[c] as DelegationSqlValue)); },
      });
      const at = (table: string) => {
        switch (table) {
          case delegationSessionCodec.table: return swap('UPDATE delegation_sessions', delegationSessionCodec, () => delegationInsertSql(delegationSessionCodec));
          case delegationActivityCodec.table: return swap('UPDATE delegation_activities', delegationActivityCodec, () => delegationInsertSql(delegationActivityCodec));
          case delegationAttemptCodec.table: return swap('UPDATE delegation_attempts', delegationAttemptCodec, () => delegationInsertSql(delegationAttemptCodec));
          // Wave 5 (PR5a): a lease only CHANGES in a delta (a transition, a release); a new lease is never one, so this arm has no INSERT.
          case delegationLeaseCodec.table: return swap('UPDATE delegation_leases', delegationLeaseCodec, () => { throw new DelegationModelError('projection-delta-mismatch', 'a new lease is never a delta'); });
          case delegationLineageCodec.table: return swap('UPDATE delegation_lineage', delegationLineageCodec, () => delegationInsertSql(delegationLineageCodec));
          default: throw new DelegationModelError('projection-delta-mismatch', `${table}: the delta projection has no statement for this table`);
        }
      };
      for (const i of diff.inserts) at(i.table).insert(i);
      for (const u of diff.updates) at(u.table).update(u);
      for (const c of diff.counts) {
        const held = Number((this.db.prepare(`SELECT COUNT(*) AS n FROM ${c.table}`).get() as { n: number | bigint }).n);
        if (held !== c.count) throw new DelegationModelError('projection-delta-mismatch', `${c.table} holds ${String(held)} rows after the delta, expected ${String(c.count)}`);
      }
    });
    return { mode: 'delta', rows: diff.updates.length + diff.inserts.length };
  }

  /**
   * D-7972 (review 1451 F2): the run-owned lineage rows (a promotion's, wave 5) whose run `runs` does not hold. The checkpoint is
   * authority and keeps them; the foreign key would refuse them, and every full projection with it, so the projection leaves them out,
   * warns once per run id in this process, and asks again on every projection, so a row projects once its run row is there.
   */
  private lineageWithoutRun(rows: readonly DelegationLineageRow[]): Set<string> {
    const out = new Set<string>();
    const has = this.db.prepare('SELECT 1 AS one FROM runs WHERE id = ?');
    for (const n of rows) {
      if (n.runId === null || has.get(n.runId) !== undefined) continue;
      out.add(n.lineageId);
      if (this.lineageRunsWarned.has(n.runId)) continue;
      this.lineageRunsWarned.add(n.runId);
      console.warn(`ccrc-server: delegation lineage ${n.lineageId} names run ${n.runId}, which coord.db does not hold; the projection leaves it out until the run row is there (D-7972)`);
    }
    return out;
  }

  /** D-7972, the delta's pre-check: a run-owned lineage row of `next` whose run is absent, or one of `prior` that SQLite does not hold
   *  (a full projection left it out), sends the application to the full projection, which leaves out or adds back exactly those rows. */
  private runLineageNeedsFull(prior: DelegationCheckpointV1, next: DelegationCheckpointV1): boolean {
    const owned = prior.lineage.filter((n) => n.runId !== null);
    if (owned.length === 0 && !next.lineage.some((n) => n.runId !== null)) return false;
    if (this.lineageWithoutRun(next.lineage).size > 0) return true;
    const held = new Set((this.db.prepare('SELECT lineageId FROM delegation_lineage WHERE runId IS NOT NULL').all() as Array<{ lineageId: string }>).map((r) => r.lineageId));
    return owned.some((n) => !held.has(n.lineageId));
  }

  /**
   * Appends one accepted evidence event to `delegation_events`: the ONLY writer of that table (a projection deletes the events
   * of a session that leaves and inserts none). `'duplicate'` means THIS SAME event is already there
   * (the same `eventId` and an identical row): the idempotent replay a re-read of the same bytes produces. The same
   * `eventId` with a DIFFERENT row is a conflict and throws; so does a second event on one `journalSequence`, and an event
   * whose session is not in the projection (the foreign key). The row is validated before any statement runs.
   */
  insertDelegationEvent(row: DelegationEventRow): 'inserted' | 'duplicate' {
    return writeDelegationEventRow(this.db, delegationEventCodec.toDb(row), row);
  }

  /**
   * `insertDelegationEvent` over a list, in ONE transaction: the batch the applier's port drives once per tick. Every row is
   * validated BEFORE `BEGIN` (a malformed row throws and nothing is written), then each goes through the same row writer as
   * `insertDelegationEvent`. A CONFLICT is REPORTED, never thrown, and does not stop the rows after it: the same `eventId` with a
   * different row, or another event on a `journalSequence` that a different `eventId` already holds. Anything else (an event
   * whose session is not in the projection, a failed statement) rolls the whole batch back and rethrows. The conflicting rows
   * come back in the order they were given.
   */
  insertDelegationEvents(rows: readonly DelegationEventRow[]): DelegationInsertEventsResult {
    const encoded = rows.map((row) => ({ row, values: delegationEventCodec.toDb(row) }));
    return tx(this.db, () => {
      let inserted = 0;
      let duplicate = 0;
      const conflicts: DelegationEventRow[] = [];
      const holder = this.db.prepare('SELECT eventId FROM delegation_events WHERE journalSequence = ?');
      for (const { row, values } of encoded) {
        // Another event on this sequence is a conflict SQLite would raise as a UNIQUE error mid-batch; asking first reports it
        // without sniffing an error message.
        const held = holder.get(values.journalSequence) as { eventId: string } | undefined;
        if (held !== undefined && held.eventId !== values.eventId) { conflicts.push(row); continue; }
        try {
          if (writeDelegationEventRow(this.db, values, row) === 'inserted') inserted++; else duplicate++;
        } catch (err) {
          if (err instanceof DelegationModelError && err.code === 'event-conflict') { conflicts.push(row); continue; }
          throw err;
        }
      }
      return { inserted, duplicate, conflicts };
    });
  }

  /**
   * `COUNT(*)` of `delegation_events` and its highest `journalSequence` (null when there is none, never 0): what the applier's
   * repair resumes from. SQLite's own answer about its own table, not an authority about the journal.
   */
  delegationEventStats(): { count: number; maxSequence: number | null } {
    const r = this.db.prepare('SELECT COUNT(*) AS n, MAX(journalSequence) AS m FROM delegation_events').get() as
      { n: unknown; m: unknown } | undefined;
    if (r === undefined || typeof r.n !== 'number' || !Number.isSafeInteger(r.n)) {
      throw new DelegationModelError('unreadable-row', 'delegation_events: COUNT(*) is not an integer');
    }
    if (r.m !== null && (typeof r.m !== 'number' || !Number.isSafeInteger(r.m))) {
      throw new DelegationModelError('unreadable-row', 'delegation_events: MAX(journalSequence) is not an integer');
    }
    return { count: r.n, maxSequence: r.m };
  }

  /** The retained evidence below a cut; the unique journalSequence index bounds both retention statements. */
  countDelegationEventsAtOrBelow(sequence: number): number {
    const r = this.db.prepare('SELECT COUNT(*) AS n FROM delegation_events WHERE journalSequence <= ?').get(sequence) as { n: unknown };
    if (typeof r.n !== 'number' || !Number.isSafeInteger(r.n)) throw new DelegationModelError('unreadable-row', 'delegation_events: COUNT(*) is not an integer');
    return r.n;
  }

  /** One atomic, bounded delete; carried sequences sit outside the gap the caller supplies. */
  deleteDelegationEventsBetween(afterExclusive: number, throughInclusive: number, limit: number): number {
    return tx(this.db, () => Number(this.db.prepare(
      'DELETE FROM delegation_events WHERE id IN (SELECT id FROM delegation_events WHERE journalSequence > ? AND journalSequence <= ? ORDER BY journalSequence LIMIT ?)',
    ).run(afterExclusive, throughInclusive, limit).changes));
  }

  /**
   * The projection as a checkpoint, for a DRIFT CHECK: what SQLite says, in the shape the checkpoint has. Every table is
   * read through its typed reader, so an unknown enum word, a malformed list or a wrong storage class throws an
   * `unreadable-row` `DelegationModelError` and is never cast or defaulted. Rows come back in primary-key order.
   *
   * It is NOT a read path. `activityIdsByNaturalKey` and `coordinatorIntentByParent` are derived from the activity and
   * session rows; the revision, the applied-journal anchor, the bucket cursors, the observation intervals and the pruning
   * holds are not projected and come back empty, zero or null. No caller may treat any of it as authority, and no health
   * is derived from it (Task 13 derives health from the checkpoint's `observationIntervals`).
   */
  readDelegationProjection(): DelegationCheckpointV1 {
    const read = <Row, Col extends string>(codec: DelegationRowCodec<Row, Col>, orderBy: string): Row[] =>
      this.db.prepare(delegationSelectSql(codec, orderBy)).all().map((r) => codec.fromDb(r));
    return delegationCheckpointOfProjection({
      sessions: read(delegationSessionCodec, 'sessionId, parentIncarnation'),
      attempts: read(delegationAttemptCodec, 'attemptId'),
      activities: read(delegationActivityCodec, 'activityId'),
      leases: read(delegationLeaseCodec, 'leaseId'),
      lineage: read(delegationLineageCodec, 'lineageId'),
    });
  }

  // ── the collector switch (path-identity spec 2026-10-12 §5.2, §5.3; child reclamation wave 10) ─────────────────
  //
  // `collect_lane_settings` has ONE reader, `collectLaneRow`, and ONE writer, `setCollectLane`, which only
  // `POST /api/coord/collect-lane` and the collector's one latch helper (`collectRetireLatch`) call. The journal file is
  // its adapter's (`collectLaneJournal.ts`) and reaches this section only through the port. Nothing here decides: L1's
  // `decideCollectLaneWrite` runs INSIDE the transaction, and this section orders the reads, the append and the update
  // around it.

  /** The switch row, every value as read: a row, no row, or a read that failed, never one `null` and never a throw.
   *  `stallSettings()`'s shape and for its reason: the statement is prepared AND run inside the `try`, so a missing
   *  table or a driver throw is `unreadable` with the driver's detail; `setReadBigInts(true)`, so an oversize INTEGER
   *  reaches `measureCollectLaneRow` (L1) as a `bigint` it names malformed, never a throw that would cost every field.
   *  An absent row is `absent`, and nothing here or anywhere inserts one. */
  collectLaneRow(): CollectLaneRowRead {
    try {
      const st = this.db.prepare('SELECT choice, fleetNodeId, markerRetiredAt, generation, updatedAt FROM collect_lane_settings WHERE id = 1');
      st.setReadBigInts(true);
      const r = st.get() as { choice: unknown; fleetNodeId: unknown; markerRetiredAt: unknown; generation: unknown; updatedAt: unknown } | undefined;
      return r === undefined
        ? { kind: 'absent' }
        : { kind: 'row', row: { choice: r.choice, fleetNodeId: r.fleetNodeId, markerRetiredAt: r.markerRetiredAt, generation: r.generation, updatedAt: r.updatedAt } };
    } catch (err) {
      return { kind: 'unreadable', detail: err instanceof Error ? err.message : String(err) };
    }
  }

  /** The switch's ONE writer (spec §5.2), in ONE `tx()` (`BEGIN IMMEDIATE`), in the spec's order:
   *  1. re-read the complete row; 2. read the journal (`journalBefore`); 3. L1's `decideCollectLaneWrite` (conflict,
   *  confirmation, policy, no-op); 4. append the next generation; 5. `UPDATE` the complete row to it; 6. commit; then,
   *  after the commit, 7. re-read both for the caller's proof.
   *  - A refusal or a true no-op returns from step 3: no append, no `UPDATE`, no generation consumed. Its empty
   *    transaction commits, harmlessly.
   *  - The journal is appended BEFORE the row changes, so a failure after the append leaves the journal AHEAD: a
   *    measurable mismatch, safety-stopped until a fresh operator transition repairs it, never the reverse.
   *  - It never INSERTs. An absent row is unmeasurable, the decision refuses it, and it stays absent (spec §5.2: "An
   *    absent or malformed row is not the seed and arms nothing").
   *  - Only a throw AT OR AFTER the append is a write failure: `failed`, with its phase and the error's code word, never
   *    its message, which names the journal's path. A throw before the append (the row read, the journal read, the
   *    decision, or `BEGIN` itself) is a defect or a busy database, and propagates as itself.
   *  - Synchronous, and never called from inside another `tx()`: `BEGIN IMMEDIATE` is not re-entrant. */
  setCollectLane(req: CollectLaneWriteRequest, at: number, journal: CollectLaneJournal): CollectLaneWrite {
    // D-7058: the journal-first order is `appendThenApply`, and `phase` is the kernel's, named in this answer's words by
    // `COLLECT_LANE_FAILED_PHASE`.
    const phase: { at: JournalPhase } = { at: 'decide' };
    let done: CollectLaneTxOutcome;
    try {
      done = tx(this.db, (): CollectLaneTxOutcome => appendThenApply<CollectLaneWriteGo, CollectLaneTxOutcome, CollectLaneTxOutcome>({
        decide: () => {
          const before = this.collectLaneRow();
          const journalBefore = journal.read();
          const d = decideCollectLaneWrite(req, before, journalBefore, at);
          if (d.kind === 'refuse') return { stop: { kind: 'refused', code: d.code, detail: d.detail } };
          if (d.kind === 'unchanged') return { stop: { kind: 'unchanged', before } };
          return { go: { d, before, journalBefore } };
        },
        append: ({ d }) => journal.appendGeneration(d.generation),
        apply: ({ d, before, journalBefore }) => {
          const r = this.db.prepare(
            'UPDATE collect_lane_settings SET choice = ?, fleetNodeId = ?, markerRetiredAt = ?, generation = ?, updatedAt = ? WHERE id = 1',
          ).run(d.next.choice, d.next.fleetNodeId, d.next.markerRetiredAt, d.generation, at);
          if (Number(r.changes) !== 1) throw new Error('the switch row update changed no row');
          return { kind: 'appended', generation: d.generation, before, journalBefore };
        },
      }, phase));
    } catch (err) {
      if (phase.at === 'decide') throw err;
      return { kind: 'failed', phase: COLLECT_LANE_FAILED_PHASE[phase.at], code: collectLaneFailCode(err) };
    }
    if (done.kind !== 'appended') return done;
    return { kind: 'written', generation: done.generation, before: done.before, journalBefore: done.journalBefore,
      after: this.collectLaneRow(), journalAfter: journal.read() };
  }

  // ── programme ledgers (plan PL2) ────────────────────────────────────────────────────────────────────────────────────
  //
  // The SQL lives in `ledgersStore.ts` (ARCH-01: this file takes delegates, not the god-file's next 150 lines). The moves are
  // decided by `nextItemState` and written by that module's `moveItemInTx`, the only writer of `operator_items.state`.

  /** The coordinator raises an item (open, with its `raise` event). Returns the new id. */
  raiseItem(input: RaiseItemInput, now: number, actor: 'coordinator' | 'ccrc' = 'coordinator'): number { return ledgers.raiseItem(this.db, input, now, actor); }
  /** `raiseItem` with the push outbox's bound write (Overlord W1): an item shown at its raise gets its stamp and one row in the raise's tx. */
  raiseItemReached(input: RaiseItemInput, now: number, actor: 'coordinator' | 'ccrc', bound: outbox.BoundOf): { id: number; row: outbox.BoundRowRef | null } {
    let row: outbox.BoundRowRef | null = null;
    const id = ledgers.raiseItem(this.db, input, now, actor, (itemId) => { row = outbox.reachInTx(this.db, 'item', itemId, bound(itemId), now); });
    return { id, row };
  }
  itemById(id: number): ItemRow | null { return ledgers.itemById(this.db, id); }
  /** The items still waiting and those cleared inside the 7-day window; `program === null` means every programme. */
  itemsFor(program: string | null, now: number): { open: ItemRow[]; cleared: ItemRow[] } { return ledgers.itemsFor(this.db, program, now); }
  /** A raiser's items on a programme by title prefix, in any state and held or not (`ledgersStore.ts#itemsTitledFrom`). */
  itemsTitledFrom(program: string, raisedBy: string, prefix: string): ReturnType<typeof ledgers.itemsTitledFrom> { return ledgers.itemsTitledFrom(this.db, program, raisedBy, prefix); }
  /** One move of one item, atomic with its event; the decider is `nextItemState`. */
  moveItem(id: number, act: ItemAct, actor: ItemActor, fields: { answer?: string | null; note?: string | null }, now: number, ctx: { programmeHasOpenRun: boolean }): ItemMoveResult { return ledgers.moveItem(this.db, id, act, actor, fields, now, ctx); }
  /** The operator's tick and its mail in ONE transaction (the pattern of `correctWithMail`): a throw from `queue` rolls the move back, and `queue` must open no transaction (`tx` does not nest). */
  /** The operator's tick with its mail (`ledgersStore.ts#tickWithMail`). `renewal`, given by the tick door after it read the
   *  registry for a degraded renewal's item: when the ticked item IS the server-minted item of a degraded renewal
   *  (`isDegradedRenewalItem` over its raise origin, re-read in this transaction), the renewed session's programme binding moves
   *  to the conversation the registry read (proof `operator`), in the tick's transaction, its event naming the item and the
   *  operator who ticked (`actor`, review A6). Only the item's own programme moves (A2), only while the registry row is the
   *  incarnation of the generation the item is about (A3: its `n`, read back from the server's title), and only from a
   *  conversation of that same row (R1). An item whose programme is an unfiled placeholder bound to the session refuses (F2). Any refusal, by the
   *  policy or by the writer, refuses the whole tick (`tickRebindVerdict`, A4): nothing is written and the item stays open. */
  tickWithMail<T>(id: number, answer: string | null, now: number, queue: (item: ItemRow) => T,
    renewal?: { readonly registry: RegistryUuidRead; readonly registryIncarnation: IncarnationRead; readonly actor: lifecycle.ProgrammeActor }) {
    let rebound: SessionRebind | undefined;
    let r: ReturnType<typeof ledgers.tickWithMail<T>>;
    try {
      r = ledgers.tickWithMail(this.db, id, answer, now, (item) => {
        if (renewal !== undefined && isDegradedRenewalItem({ ...item, origin: ledgers.raiseOriginOf(this.db, item.id) })) {
          const n = renewalItemGenerationOf(item.raisedBy, item.title);
          const itemLineage: IncarnationLineage = n === null
            ? { kind: 'unmeasured', detail: `item ${item.id}'s title names no generation of ${item.raisedBy}` }
            : timers.incarnationLineageOf(this.db, item.raisedBy, n);
          const row = lifecycle.programmeRowOf(this.db, item.program);
          const placeholderBound = row !== null && row.placeholder === 'unfiled' && row.coordinator === item.raisedBy;
          rebound = this.rebindSessionInTx(item.raisedBy, renewal.registry,
            { kind: 'operator', program: item.program, registryIncarnation: renewal.registryIncarnation, itemLineage, placeholderBound },
            renewal.actor,
            `the operator ticked item ${item.id}, the degraded renewal of ${item.raisedBy}: its current conversation keeps the programme`,
            { item: item.id }, now);
          const verdict = tickRebindVerdict(rebound.decision, rebound.results);
          if (verdict.kind === 'refuse') throw new TickRebindRefused(rebound, verdict);
        }
        return queue(item);
      });
    } catch (e) {
      if (e instanceof TickRebindRefused) return { ok: false as const, why: e.verdict.code, rebound: e.rebound, verdict: e.verdict };
      throw e;
    }
    return r.ok && rebound !== undefined ? { ...r, rebound } : r;
  }
  /** The actor of an item's `raise` event, its origin (`ledgersStore.ts#raiseOriginOf`). */
  raiseOriginOf(id: number): ReturnType<typeof ledgers.raiseOriginOf> { return ledgers.raiseOriginOf(this.db, id); }
  /** A raise and its mail in ONE transaction; `queue` gets the new id and inserts the system mail (it opens no transaction). Returns the id. */
  raiseItemWithMail<T>(input: RaiseItemInput, now: number, actor: 'coordinator' | 'ccrc', queue: (id: number) => T, bound?: outbox.BoundOf): number {
    return ledgers.raiseItemWithMail(this.db, input, now, actor, queue, bound && ((itemId) => { outbox.reachInTx(this.db, 'item', itemId, bound(itemId), now); })).id;
  }
  /** One move and its mail in ONE transaction (the withdraw and decline of an end request tell the asker, A22). */
  moveItemWithMail<T>(id: number, act: ItemAct, actor: ItemActor, fields: { answer?: string | null; note?: string | null }, now: number, ctx: { programmeHasOpenRun: boolean }, queue: (item: ItemRow) => T) { return ledgers.moveItemWithMail(this.db, id, act, actor, fields, now, ctx, queue); }
  /** Open end-request items whose run has closed move `settle`, with `note`: the mend for a death between the operator's act and its item. Returns how many moved. */
  settleEndRequestsOfClosedRuns(note: string, now: number): number { return ledgers.settleEndRequestsOfClosedRuns(this.db, note, now); }
  /** The run's open end request (held or not), or null; at most one is ever raised (`already-asked`). */
  openEndRequestOf(runId: number): ItemRow | null { return ledgers.openEndRequestsOf(this.db, runId)[0] ?? null; }
  /** The run's newest end request that ended in a decline or a withdraw (A24), or null. */
  lastEndedEndRequest(runId: number, askerId: string) { return ledgers.lastEndedEndRequest(this.db, runId, askerId); }
  /** The refused-close items that still wait (held or not): the lane re-measures them each pass. */
  openCloseRefusedItems(): ItemRow[] { return ledgers.openCloseRefusedItems(this.db); }
  /** D-8293: the release-review items that still wait, held or not (`ledgersStore.ts`). */
  openReleaseReviewItems(): ItemRow[] { return ledgers.openReleaseReviewItems(this.db); }
  /** Overlord wave 311: the switch items that still wait, held or not (`ledgersStore.ts`), for the raise's one-open-per-row check. */
  openLaneArmItems(): ItemRow[] { return ledgers.openLaneArmItems(this.db); }
  /** Overlord wave 311: the replay quiz's confirmed baseline, the read the Shadow lanes door and a switch item's act both decide on. */
  quizBaseline(): QuizBaselineRead { return quizBaselineRead(this.db); }
  /** D-8293: whether a release-review item was ever raised for this review run. */
  releaseReviewItemRaised(reviewRunId: number): boolean { return ledgers.releaseReviewItemRaised(this.db, reviewRunId); }
  /** D-8293: whether the operator released this review run's report (`ledgersStore.ts`, the one read of the fact). */
  reviewChildReleased(reviewRunId: number): boolean { return ledgers.reviewChildReleased(this.db, reviewRunId); }
  /** The sessions of the review runs of a run: the workers who may ask to end the run they review. */
  reviewWorkersOf(runId: number): string[] { return ledgers.reviewWorkersOf(this.db, runId); }
  /** With `bound`, a move to blocking arms the item's one outbox row in the same tx (Overlord W1, slug rearm-is-an-upsert); `row` is that row. */
  setBlocking(id: number, blocking: boolean, now: number, bound?: outbox.BoundOf) {
    let row: outbox.BoundRowRef | null = null;
    const res = ledgers.setBlocking(this.db, id, blocking, now, bound && ((itemId) => { row = outbox.armInTx(this.db, 'item', itemId, bound(itemId), now); }));
    return bound === undefined ? res : { ...res, row: row as outbox.BoundRowRef | null };
  }
  itemHistory(id: number): ItemEventRow[] { return ledgers.itemHistory(this.db, id); }
  setSpecPin(program: string, specPath: string, inShort: string, now: number, doneWhen: readonly string[] | null, source: WrittenSource): void { ledgers.setSpecPin(this.db, program, specPath, inShort, now, doneWhen, source); }
  setDoneWhen(program: string, doneWhen: readonly string[], now: number, modId: number): void { ledgers.setDoneWhen(this.db, program, doneWhen, now, modId); }
  addModification(program: string, m: { text: string; ruling: string | null; itemId: number | null; pr: number | null; doneWhen?: readonly string[] | null; requestId?: number | null }, now: number): number { return ledgers.addModification(this.db, program, m, now); }
  /** This programme's modifications that name `requestId`, with each one's `pr` and `mergedAt` (request ids A; done tests B):
   *  `ledgers.modificationsForRequest`. */
  modificationsForRequest(requestId: number, program: string): readonly ledgers.RequestModification[] { return ledgers.modificationsForRequest(this.db, requestId, program); }
  ratifyGoalsVersion(program: string, version: GoalsVersion, now: number, actor: string): ledgers.RatifyResult { return ledgers.ratifyGoalsVersion(this.db, program, version, now, actor); }
  markModificationsMerged(program: string, pr: number, mergedAt: number): number { return ledgers.markModificationsMerged(this.db, program, pr, mergedAt); }
  goalsFor(program: string): GoalsView { return ledgers.goalsFor(this.db, program); }
  /** The Docs reader's programme facts for one slug (`ledgers.programmeDocFacts`): no row is `unrecorded`, a throw `unreadable`. */
  programmeDocFacts(slug: string): DocsProgrammeFactsAnswer { return ledgers.programmeDocFacts(this.db, slug); }
  /** The newest tick mail of an item by its subject, whoever it went to, or null (the duplicate guard's and the stale label's one reader, plan PL4). */
  newestTickMail(subject: string): { state: MailDeliveryState; toId: string } | null { return ledgers.newestTickMail(this.db, subject); }
  pinnedProgrammes(): string[] { return ledgers.pinnedProgrammes(this.db); }
  /** Whether the programme has a Goals (spec) pin: R7's test for a pinned programme. */
  isPinned(program: string): boolean { return ledgers.isPinned(this.db, program); }
  /** Whether the programme holds a `blocking` item in state `open`, waiting on the operator (a `checking` one is the coordinator's). */
  programmeHasBlockingItem(program: string): boolean { return ledgers.programmeHasBlockingItem(this.db, program); }

  // ── the coordinator advisor (plan 2026-11-23-coordinator-advisor, D-8967, D-8970) ───────────────────────────────────
  // The SQL lives in `advisorStore.ts`; one writer per table (see its header).
  coordinatorAdvisorSettings(): advisor.CoordinatorAdvisorRead { return advisor.coordinatorAdvisorSettings(this.db); }
  setCoordinatorAdvisor(s: CoordinatorAdvisorSetting, at: number): { before: advisor.CoordinatorAdvisorRead; after: advisor.CoordinatorAdvisorRead } { return advisor.setCoordinatorAdvisor(this.db, s, at); }
  advisorReadState(sessionId: string): advisor.AdvisorReadState | null { return advisor.advisorReadState(this.db, sessionId); }
  recordAdvisorRead(sessionId: string, state: advisor.AdvisorReadState, rows: readonly advisor.AdvisorCallRow[], now: number, oldestDay: string): void { advisor.recordAdvisorRead(this.db, sessionId, state, rows, now, oldestDay); }
  advisorDayCounts(day: string): Map<string, advisor.AdvisorDay> { return advisor.advisorDayCounts(this.db, day); }

  // ── the coordinator call record (D-8126, wave A3) ───────────────────────────────────────────────────────────────────
  // The SQL lives in `coordCallsStore.ts`; one writer per column (see its header).
  insertCall(program: string, madeBy: string, call: NewCall, build: string | null, now: number): number { return calls.insertCall(this.db, program, madeBy, call, build, now); }
  callsForRun(runId: number): CallRow[] { return calls.callsForRun(this.db, runId); }
  bigCallsFor(program: string | null, limit: number): CallRow[] { return calls.bigCallsFor(this.db, program, limit); }
  bigCallsIn(fromMs: number, toMs: number): CallRow[] { return calls.bigCallsIn(this.db, fromMs, toMs); }
  callsForOperator(now: number): { open: CallRow[]; cleared: CallRow[] } { return calls.callsForOperator(this.db, now); }
  bigCalls(): CallRow[] { return calls.bigCalls(this.db); }
  /** The Overlord's answers made in `[from, to)` (Overlord W2 act reads, `callsFor.ts`), through the act rows' one SQL owner. */
  answerActsIn(from: number, to: number): ReturnType<typeof answerActsIn> { return answerActsIn(this.db, from, to); }
  liveBlocksOf(madeBy: string, now: number): CallRow[] { return calls.liveBlocksOf(this.db, madeBy, now); }
  blockClaimants(now: number): string[] { return calls.blockClaimants(this.db, now); }
  blocksToWake(madeBy: string, now: number): CallRow[] { return calls.blocksToWake(this.db, madeBy, now); }
  callById(id: number): CallRow | null { return calls.callById(this.db, id); }
  markCallSeen(id: number, now: number): 'seen' | 'already' | 'unknown' | 'not-big' { return calls.markCallSeen(this.db, id, now); }
  overturnCallTx(id: number, note: string, now: number): void { calls.overturnCallTx(this.db, id, note, now); }
  markBlockWoken(id: number, now: number): boolean { return calls.markBlockWoken(this.db, id, now); }
  wakeBlockTx(id: number, now: number, onWoken: () => void): boolean { return calls.wakeBlockTx(this.db, id, now, onWoken); }
  insertRemaining(program: string, byId: string, statement: programmeFacts.NewRemaining, edges: readonly programmeFacts.NewEdge[], build: string | null, now: number): programmeFacts.InsertRemainingResult { return programmeFacts.insertRemaining(this.db, program, byId, statement, edges, build, now); }
  remainingOf(program: string, limit: number): programmeFacts.RemainingStatement[] { return programmeFacts.remainingOf(this.db, program, limit); }
  openEdgesOf(programs: readonly string[]): programmeFacts.ProgrammeEdge[] { return programmeFacts.openEdgesOf(this.db, programs); }
  edgeTargetCheck(slug: string, target: programmeFacts.EdgeTarget): { ok: true } | { ok: false; detail: string } { return programmeFacts.edgeTargetCheck(this.db, slug, target); }
  openEdgesToMeasure(): programmeFacts.ProgrammeEdge[] { return programmeFacts.openEdgesToMeasure(this.db); }
  settleEdge(id: number, settle: programmeFacts.EdgeSettle, now: number): { written: boolean } { return programmeFacts.settleEdge(this.db, id, settle, now); }
  sealForecast(seal: programmeFacts.NewSeal, now: number): { written: boolean } { return programmeFacts.sealForecast(this.db, seal, now); }
  scoreForecast(id: number, outcome: 'met' | 'missed', now: number): { written: boolean } { return programmeFacts.scoreForecast(this.db, id, outcome, now); }
  forecastsOf(q: { program: string } | { dueBy: number }): programmeFacts.SealedForecast[] { return programmeFacts.forecastsOf(this.db, q); }
  unsealedClosesOf(now: number): { closes: programmeFacts.UnsealedClose[]; missed: number } { return programmeFacts.unsealedClosesOf(this.db, now, TERMINAL_RUN_STATES_SQL); }
  leadHistoryOf(program: string, asOf: number): programmeFacts.ForecastHistory { return programmeFacts.leadHistoryOf(this.db, program, asOf); }
  outcomeFactsOf(sealId: number): programmeFacts.OutcomeFacts | null { return programmeFacts.outcomeFactsOf(this.db, sealId); }
  appendHealth(program: string, verdict: programmeFacts.HealthVerdict, noticed: boolean, now: number): { id: number } { return programmeFacts.appendHealth(this.db, program, verdict, noticed, now); }
  newestHealthOf(programs: readonly string[]): programmeFacts.HealthRow[] { return programmeFacts.newestHealthOf(this.db, programs); }
  healthNoticedSince(program: string, word: string, since: number): boolean { return programmeFacts.healthNoticedSince(this.db, program, word, since); }
  recordRunSpend(row: programmeFacts.NewRunSpend, now: number): { written: boolean } { return programmeFacts.recordRunSpend(this.db, row, now); }
  unspentClosesOf(firstPassAt: number): programmeFacts.UnspentClose[] { return programmeFacts.unspentClosesOf(this.db, firstPassAt, TERMINAL_RUN_STATES_SQL); }
  spendOf(programs: readonly string[]): programmeFacts.RunSpendRow[] { return programmeFacts.spendOf(this.db, programs); }

  /** Whether the programme has a run that is not `done` or `failed`; `planned` counts as open. This is
   *  `programOpenRunCount`'s question, and the one the operator's dismiss asks (spec §3.4). */
  programmeHasOpenRun(program: string): boolean {
    return this.programOpenRunCount(program) > 0;
  }

  /** The `claimedBy` of the programme's lowest-id run that is not `done` or `failed` and was claimed by someone, or
   *  null when it has none. A run no one claimed (`reconstruct` writes those) names no coordinator, as `openRun`'s own
   *  arbitration also skips it. */
  programmeCoordinator(program: string): string | null {
    const r = this.db.prepare(
      `SELECT claimedBy FROM runs WHERE program = ? AND state NOT IN ${TERMINAL_RUN_STATES_SQL} AND claimedBy IS NOT NULL ORDER BY id LIMIT 1`,
    ).get(program) as { claimedBy: string } | undefined;
    return r?.claimedBy ?? null;
  }

  /** True iff `sessionId` is the programme's bound coordinator (`programs.coordinator`, programme lifecycle W1): the
   *  coordinator's right to write the programme's items, pin and modifications (spec §3.4). An Idle programme keeps its
   *  coordinator; an ended or unbound one has none, so this answers false for every session. */
  claimsProgramme(sessionId: string, program: string, uuid: string | null): boolean { return lifecycle.coordinatesProgramme(this.db, sessionId, program, uuid); }
}

// ── delegation broker wave 3, Task 7: the projection's two SQL spellings ─────────────────────────────────────────────
// Both name their columns from the codec, which lists the DDL's columns in the DDL's order; no statement here is
// `SELECT *`, and no position is hand-kept.

/**
 * One evidence row into `delegation_events`: the single path `insertDelegationEvent` and `insertDelegationEvents` share.
 * `'duplicate'` only for an IDENTICAL stored row; the same `eventId` with another row throws `event-conflict`; another event on
 * the row's `journalSequence` raises SQLite's own UNIQUE error (the batch asks first, so it never reaches it).
 */
function writeDelegationEventRow(
  db: DatabaseSync, values: Readonly<Record<(typeof delegationEventCodec.columns)[number], DelegationSqlValue>>, row: DelegationEventRow,
): 'inserted' | 'duplicate' {
  const columns = delegationEventCodec.columns;
  const res = db.prepare(`${delegationInsertSql(delegationEventCodec)} ON CONFLICT (eventId) DO NOTHING`)
    .run(...columns.map((c) => values[c]));
  if (Number(res.changes) === 1) return 'inserted';
  const stored = db.prepare(`SELECT ${columns.join(', ')} FROM delegation_events WHERE eventId = ?`)
    .get(values.eventId) as Record<string, unknown> | undefined;
  const differs = stored === undefined ? 'eventId' : columns.find((c) => stored[c] !== values[c]);
  if (differs !== undefined) {
    throw new DelegationModelError('event-conflict', `evidence event ${row.eventId} is already recorded with a different ${differs}`);
  }
  return 'duplicate';
}

/** `INSERT INTO <table> (<columns>) VALUES (?, ...)` for a delegation table. */
function delegationInsertSql<Row, Col extends string>(codec: DelegationRowCodec<Row, Col>): string {
  return `INSERT INTO ${codec.table} (${codec.columns.join(', ')}) VALUES (${codec.columns.map(() => '?').join(', ')})`;
}

/** `INSERT ... ON CONFLICT (<keys>) DO UPDATE SET <every other column> = excluded.<column>` for a delegation table. */
function delegationUpsertSql<Row, Col extends string>(codec: DelegationRowCodec<Row, Col>, keys: readonly Col[]): string {
  const sets = codec.columns.filter((c) => !keys.includes(c)).map((c) => `${c} = excluded.${c}`);
  return `${delegationInsertSql(codec)} ON CONFLICT (${keys.join(', ')}) DO UPDATE SET ${sets.join(', ')}`;
}

/** `SELECT <columns> FROM <table> ORDER BY <orderBy>` for a delegation table. */
function delegationSelectSql<Row, Col extends string>(codec: DelegationRowCodec<Row, Col>, orderBy: string): string {
  return `SELECT ${codec.columns.join(', ')} FROM ${codec.table} ORDER BY ${orderBy}`;
}

/** `setCollectLane`'s answer (path-identity spec 2026-10-12 §5.2). The caller binds it and discriminates every arm.
 *  - `written`: the generation appended and the row updated to it, committed. `before` and `journalBefore` are the
 *    reads the decision saw; `after` and `journalAfter` are the reads taken AFTER the commit, the caller's proof.
 *  - `unchanged`: a true no-op, with the row it found. No generation is consumed.
 *  - `refused`: the decision's refusal and its bounded detail. Nothing is written and no generation is consumed.
 *  - `failed`: a throw at or after the append, which the route answers 503 `write-failed`. `code` is the error's code
 *    word, never its message. At `append` the adapter undoes itself (path-identity spec 2026-10-12 §5.2): it cuts the
 *    journal back to its bytes before the call, or removes the file the call created, so the row and the journal are
 *    left as they stood and the lane is exactly as it stood before (a failed Off over a stored Live leaves it armed).
 *    At `update` or `commit` the journal is AHEAD of the row. Each stops the lane and arms nothing. What the undo cannot
 *    cover: (1) a process killed inside the write, or a power loss before the data is on disk, can leave a torn, empty
 *    or zero-filled tail, unmeasurable until a hand repair; (2) a kill after the write but before COMMIT, an undo that
 *    fails after a full write, or a close that throws after a durable record leaves the journal one generation AHEAD,
 *    a mismatch a fresh confirmed change repairs (Live, or Off once the latch is recorded); (3) an undo that itself
 *    fails after a short write, or on a file the call created, leaves a torn or empty file, and the same hand repair
 *    applies. */
export type CollectLaneWrite =
  | { readonly kind: 'written'; readonly generation: number; readonly before: CollectLaneRowRead;
      readonly journalBefore: CollectLaneJournalRead;
      readonly after: CollectLaneRowRead; readonly journalAfter: CollectLaneJournalRead }
  | { readonly kind: 'unchanged'; readonly before: CollectLaneRowRead }
  | { readonly kind: 'refused'; readonly code: CollectLaneWriteRefusal; readonly detail: string }
  | { readonly kind: 'failed'; readonly phase: 'append' | 'update' | 'commit'; readonly code: string };

/** What `setCollectLane`'s transaction returns before the post-commit re-read: a refusal or a no-op as answered, or
 *  the generation it appended with the two reads the decision saw. Module-private. */
type CollectLaneTxOutcome =
  | Extract<CollectLaneWrite, { kind: 'refused' | 'unchanged' }>
  | { readonly kind: 'appended'; readonly generation: number; readonly before: CollectLaneRowRead;
      readonly journalBefore: CollectLaneJournalRead };

/** What `setCollectLane`'s decide step hands its append and its apply (D-7058): the write decision and the two reads it
 *  was taken over. Module-private. */
interface CollectLaneWriteGo {
  readonly d: Extract<ReturnType<typeof decideCollectLaneWrite>, { kind: 'write' }>;
  readonly before: CollectLaneRowRead;
  readonly journalBefore: CollectLaneJournalRead;
}

/** `failed.phase` for each position `appendThenApply` can stop at past `decide` (D-7058): its `append` is `append`, its
 *  `apply` (the `UPDATE`) is `update`, and its `done` (the callback returned, `COMMIT` not yet run) is `commit`. A
 *  position the kernel gains is a compile error here, never a silent `commit`. */
const COLLECT_LANE_FAILED_PHASE = { append: 'append', apply: 'update', done: 'commit' } as const satisfies
  Record<Exclude<JournalPhase, 'decide'>, Extract<CollectLaneWrite, { kind: 'failed' }>['phase']>;

/** `failed.code`: the thrown error's code word as Node or `node:sqlite` set it (`ENOSPC`, `EACCES`, `ERR_SQLITE_ERROR`),
 *  never its message, which for a filesystem error names the journal's path (spec §5.6). An error with no such word
 *  answers `UNKNOWN`. */
const collectLaneFailCode = (err: unknown): string => {
  const code = typeof err === 'object' && err !== null ? (err as { code?: unknown }).code : undefined;
  return typeof code === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(code) ? code : 'UNKNOWN';
};
