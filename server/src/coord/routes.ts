import path from 'node:path';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Deps } from '../server.js';
import { SHAPE_ONLY_MASKER } from '../accounts/mask.js';
import { decideShadowJournalQuery } from './shadowJournal.js';
import type { Bus } from '../bus.js';
import type { FleetWatcher } from '../watch.js';
import {
  fieldMeasured, measuredIdentity, readRegistryMeasured, readSessionRecord,
} from '../registry.js';
import { fleetCarriesRunsAttribution } from '../fleetstate.js';
import { answerAsk, readAskAnswer, type AskDeps } from '../inject/ask.js';
import { clearSender } from '../inject/send.js';
import { assembleFleet, fleetNow } from '../fleet.js';
import { conversationAfterClearFor, turnReadDeps, turnVerdictFor } from '../turnverdict.js';
import { workerFactsFor } from '../turnverdict.js';
import type { TurnVerdict } from './archiveDoor.js';
import { configDirFor } from '../config.js';
import { peerDeliverable, archiveContradicted } from './peers.js';
import { peerMailVerdict, reportMailVerdict } from './peerBound.js';
import { stampRequestNewsInTx } from './overlordRequestStore.js';
import { MAIL_FETCH_DETAIL, isRecipientOnlyMail, mailDesignationOf, mailFetchVerdict, requestMailVerdict, type RequestRefusal } from './requestMail.js';
import { NO_PRIVATE_STORE, quoteFor, quotedInboxPage, quoteReadsOf, type QuoteSources } from './mailFetch.js';
import { readPrivateNameList } from '../operatorModel/nameListRead.js';
import { mailKeyVerdict, type MailKeyVerdict } from './mailKey.js';
import { claimLivenessProbe, claimMailHint, lapseWindowStart, normalizeClaimPath, rechainTargets, recentlyLapsedClaims, type LivenessVerdict } from './claims.js';
import { CCD_ARGV, ccdCan, deviceActor, sweepDec } from '../ccdargv.js';
import { decideRoute, parseRouteRequest } from './route.js';
import { CAPS_FEED_TITLE, capAutomaticNotice, capNowWord, decideCaps } from './caps.js';
import type { CoordCapNow } from '../../../shared/runCap.js';
import { tx } from './db.js';
import { LEDGER_ALLOC_MAX } from './ledger.js';
import { landingLineRead } from './landingRead.js';
import { landingCommandOf, parseLandingDoor, parseLandingReadQuery, parseLandingWrite } from './landingWrites.js';
import { actLandingWrite, type LandingWritePorts } from './landingWritesAct.js';
import { measureLedgerFloor, type FloorMeasurement } from './ledgerseed.js';
import { LedgerLog, defaultLedgerLogPath } from './ledgerlog.js';
import { RUNS_PAGE_LIMIT_MAX, reclaimAttentionRunIds } from './runsPage.js';
import { parseRunFind } from './runFind.js';
import { runRecordTrail } from './runRecord.js';
import { withLastMoves, withVerdicts, withWorkerSeen } from './runWire.js';
import { createRunVerdicts } from './runVerdicts.js';
import { isMailClientKeyClash, toRunSummary, type ClaimEndResult, type CoordStore, type RunRow, type StallSettingsWrite } from './store.js';
import type { WatcherCoordPort } from './ports.js';
import { coordinatorOfRun, runsTouching, workerOfRun } from './bindingReads.js';
import { readSessionSpendMeasured } from '../shares.js';
import { boundSessionsOf, joinRunSpend } from './runSpend.js';
import { renderEnvelope, renderInboxEntry } from './envelope.js';
import { MAIL_TOKEN_HEADER, checkMailToken } from './token.js';
import { attributionVerdict } from './attribution.js';
import { childReclaimGenerationRead } from './childReclaim.js';
import { childReclaimUnlessDisabled } from './childReclaimDisabled.js';
import { retireExecutor } from '../retireExecutor.js';
import { DelegationCheckpointError } from './delegation-checkpoint.js';
import { type DelegationDurability } from './delegation-durability.js';
import { COORDINATOR_INTENT_ACTIONS, COORDINATOR_INTENT_REFUSALS, declareCoordinatorIntent, formatDelegationInstant } from './delegation-model.js';
import { readParentGenerations, settleParentIncarnations } from './gitref.js';
import { operatorRetainLease, resolveLease, retainLease, runStampsOfSeries, type LeaseDoorDeps } from './delegationLeaseDoor.js';
import { parseOperatorRetainRequest, parseResolveRequest, parseRetainRequest } from './delegation-lease-acts.js';
import { NO_SESSION, type GateDecision } from '../auth/gate.js';
import { BASE_ONLY_MERGE, verifyDone, type DoneClaim } from './fingerprint.js';
import { doneRunOf } from './fingerprint.js';   // D-6096: an in-place run's done-claim is measured on its recorded branch
import { doneRejectionMail } from './closeDecide.js';
import { advanceGate, advanceRequest, landingAdvanceReject, type AdvanceBody } from './advance.js';
import { REVIEW_ROUND_CAP, reviewCapAsk, reviewCapNotice, reviewFindingsOf } from './reviewcap.js';
import { dispatchRun, stampDispatchAttempt, type DispatchOutcome, type DispatchRunDeps, capsMeasured } from './dispatch.js';
import { bindRunInPlace, type InPlaceOutcome } from './dispatch.js';   // D-6096: the in-place bind
import { kitRouteForDispatch } from '../kit/kitDispatch.js';   // Kit W2 (D-9193): the kit a review dispatch mints
import { inPlaceRequest } from './dispatchDecide.js';   // D-6096: the in-place body, shaped in L1 (review 2993 F8)
import { capCountsWorkingArmed, capNow, sendBackCapCheck, workerReadings, type CapPorts } from './dispatch.js';
import { waitOnSendBackRefusal } from './dispatch.js';   // D-6095: a send-back the cap refused waits (capacity Task 4)
import { kickoffPrefixFor } from './dispatch.js';   // Kit wave 15: the flows door's prefix, handed in (nothing under flows/ imports a run writer)
import { abandonDetail, abandonRefusal, closeRun, type CloseOutcome, type CloseRunDeps, type SweepCloseGuard } from './close.js';
import { childReclaimSessions, reclaimChild, withChildReclaim, type ChildReclaimRequest } from './childReclaim.js';
import { programmesWithLifecycle } from './programmeLifecycleRoutes.js';
import { coordinatorReadingOf } from './programmeCoordinatorReading.js';
import { reclaimRun, type ReclaimRunDeps } from './reclaim.js';
import { settleItems, type SettleItemsOutcome } from './items.js';
import { MAIL_DISABLED_MARKER } from './rundefs.js';
import { queueSystemMail } from './rundefsTx.js';
import { STALL_QUIET_MS } from './stall.js';
import {
  STALL_NOTICE_WINDOW_MS, STALL_QUIET_MAX_MS, STALL_QUIET_MIN_MS, STALL_QUIET_STEP_MS, decideStallSettings,
  parseStallSettings, resolveStallWatch, stallBoxArmingOf, stallBoxHeld, stallEffectKey, stallFilesExceed,
  stallLevelOf, stallNeedsConfirm, stallNextStep, stallNoticeCounts, stallSettingsAfter, stallSettingsChange,
  stallStages, stallUnheldBoxOf, stallWriteEffect, type StallBoxArming, type StallResolved,
} from './stallsettings.js';
import { dispatchAbandonViewOf } from './deadDispatch.js';
import { isDispatchAbandonChoice } from '../../../shared/dispatch-abandon.js';
import { decideLaneArmBody, decideLaneArmPost, laneArmRowViewOf, laneArmViewOf, rosterCardFieldOf } from './laneArm.js';
import { sendLaneArmRefusal, writeLaneArm } from './laneArmAnswer.js';
import { ROSTER_CARD_LANE, RUNS_ROSTER_CARD_FIELD } from '../../../shared/lane-arm.js';
import { quizBaselineRead, quizCardReads } from '../continuity/quizStore.js';
import { isRunCloseChoice, isRunCloseGroup, type RunCloseView } from '../../../shared/run-close.js';
import { RUN_CLOSE_TALLY_MS, closedByGroup, runCloseHeldOf, runCloseViewOf } from './runCloseSwitch.js';
import { childBindGate } from './childBind.js';
import {
  openRunPreconditions, type AttributionRead, type HomeProjectVerdict, type OpenRunRefusal, type SessionMarkRead,
} from './openRun.js';
import { collectControlNow, collectLaneCaps, collectSwitches } from './collectTempRoot.js';
import {
  COLLECT_LANE_APPLIES_TEXT, COLLECT_SETTING_FEED_TITLE, collectLaneSettingChange, collectLaneView,
  collectLaneWriteProved, decideCollectLaneBody, decideCollectLanePost, type CollectLaneControl,
} from '../collectLane.js';
import { NO_FLEET_IDENTITY } from '../fleetidentity.js';
import {
  CLAIM_INTENT_MAX_BYTES, CLAIM_PATHS_MAX, CLAIM_PATH_MAX_BYTES, isAskState,
  type ClaimsListAnswer, type ClaimTakeAnswer,
  isPositiveDecimalSafeInteger, isRunState, isSendableMailKind,
  parseCanonicalPositiveSafeInteger, parseQuestionId, readDialogAnswer,
  LEDGER_STALE_MS, LEDGER_TITLE_MAX_BYTES, ledgerPath, shapeProgramSlug,
  MAIL_ARTIFACTS_MAX, MAIL_ARTIFACT_PATH_MAX_BYTES, MAIL_BODY_MAX_BYTES, MAIL_INBOX_PAGE_MAX_BYTES,
  MAIL_SUBJECT_MAX_BYTES, PEER_ETIQUETTE, transitionsFor, IDLE_RUN_STATES,
  isRegistryId, isSessionIdShape, routeEventDetail,
  type AskState, type ClaimConflict, type CoordCapsView, type LifecycleQueryResult,
  type MirroredLifecycleEvent, type PeerDeliverable, type PeerSummary, type RunState, type RunSummary,
  type AdvanceOk, type StallConfirmRequired, type StallWatchEffective, type StallWatchStages, type StallWatchView, type StallWriteEffect,
  type ReviewCapAsk, type ReviewCapLiftAnswer, type ReviewCapView, type LeaseDoorAnswer,
} from '../../../shared/api.js';
import { REFUSAL_STATUS, type CollectLaneRouteRefusal, type MailRouteRefusal, type RouteRefusal } from '../../../shared/refusal.js';
import { TESTBOX_PARITY_REQUIRED_SENTENCE, type PeerRetry } from '../../../shared/api.js';
import { isMailClientKey, MAIL_CLIENT_KEY_MAX } from '../../../shared/api.js';
import type { TestboxActOutcome, TestboxAdminCode } from '../../../shared/testbox-admin.js';
import { knownFleetIdentity } from '../accounts/audit.js';
import { parityRefusedByCcd, switchActorOf, switchOnGate, toolsSyncCallerOf, writeSwitchRow } from '../testboxAdmin.js';
import { CHECKS_MAIL_TOKEN, type ChecksMode } from '../../../shared/landing.js';
import { landingAdvanceOf } from './landingEntry.js';
import { landingEjectionAsk } from './landingLine.js';
import type { LandingEjectionKind } from '../../../shared/landingLine.js';
import { readSwitches } from '../../../shared/switches.js';
import { scopeSweepViewOf, type ScopeSweepView } from '../../../shared/scope-sweep.js';
import { delegationAdoptionHealthOf } from '../../../shared/api.js';
import type { DelegationAdoptRequest, DelegationAdoptView } from '../../../shared/delegation-adopt.js';
import { delegationAdoptSignInRefusal, delegationAdoptViewOf } from './delegation-adopt-switch.js';
import { checksModeAt } from './landing.js';
import { refuseAdvance, refuseOtherLane, refuseRateLimited, refuseRoute, refuseRun } from '../refuse.js';
import type { OtherLane } from './otherLanes.js';
import { otherLaneReadsOf } from './otherLaneReads.js';
import { TESTBOX_SYNC_REFUSAL } from '../testbox.js';
import { notRanSentence } from '../unmeasured.js';
import { createHash } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import type { SessionRecord } from '../registry.js';
import { liveStateReaderOver, readLiveStateMeasured } from '../livestate.js';
import { heldFor } from './heldFor.js';
import { CHILD_DENY_DIGESTS_FILE, denyStandingOf, type DenyStanding } from './approvalDenyFloor.js';
import {
  approvalFor, createQuestions, openFor, type ApprovalRaiseDeps, type ClaimantDoorDeps, type ClaimantRule, type OperatorAnswer,
  type OperatorDoorDeps, type Questions, type QuestionDoorAnswer,
} from './questions.js';
import { noticeSink, questionOutboxOf, type NoticeSink } from '../notice.js';
import { approvalOperatorArm } from './approvalParkDoor.js';
import type { AccountGate } from '../accounts/gate.js';
import { APPROVAL_RULED_GRACE_MS } from '../askwindow.js';
import { itemBoundOf, outboxSettledOf } from '../pushSender.js';
import { registerLedgerCoordinatorRoutes } from './ledgersRoutes.js';
import { registerTestboxFramesRoute } from '../testboxFramesRoutes.js';
import { registerReviewRoundsRoute } from './reviewRoundsRoute.js';
import { registerProgrammeLimitsRoutes } from './programmeLimitsRoutes.js';
import { endRequestHandler } from './endRequest.js';
import { registerCoordCallsRoute } from './coordCallsRoute.js';
import { registerRequestRoutes } from './requestRoutes.js';
import { registerProgrammeRemainingRoute } from './programmeRemainingRoute.js';
import { registerFlowOutcomeRoute } from '../flows/outcomeRoute.js';
import { actsInOf, callsFor } from './callsFor.js';
import { answerActsForRun } from './overlordActsStore.js';
import { actReadArm } from './overlordActViews.js';
import { readOperatorSecretMeta } from './ledgersSecrets.js';
import type { CoordinatorPresence } from '../../../shared/ledgers.js';
import {
  APPROVALS_DISABLED_FILE, loadOrCreateApprovalSigner, rulingsAllowedHere, serverApprovalsDisabled, type ApprovalSigner,
} from './approvalsign.js';
import {
  APPROVAL_CHILD_SHELL, APPROVAL_REASON_MAX_CHARS, APPROVAL_REFUSALS_LOG, APPROVAL_REQUEST_MAX_BYTES,
  CHILD_DENY_SETTINGS_FILE, type ApprovalKeyAnswer, type ApprovalRequestAccepted, type ApprovalRulingAnswer,
  type ApprovalView,
} from '../../../shared/api.js';
import { deliveryStandingAnswerOf, deliveryViewsOf } from '../../../shared/deliveryLane.js';
import type { DeliveryStandingAnswer } from '../../../shared/deliveryResult.js';
import { framesStandingReadOf, type FramesStandingAnswer } from '../../../shared/framesStanding.js';
import { CLAUDE_ROLL_TARGETS, CLAUDE_ROLL_TARGETS_DEFAULT, isClaudeRollTargets, isClaudeVersion, type ClaudeRollTargets } from '../../../shared/claudeVersion.js';
import { rollTargetsOf } from './rollTarget.js';
import { plainAutoMemoryOf } from '../continuity/profileFor.js';
import { coordinatorAdvisorOf } from '../continuity/advisorPolicy.js';
import { markOperatorPrompt } from '../continuity/promptHandoffs.js';
import {
  ADVISOR_CAP_MAX, ADVISOR_CAP_MIN, ADVISOR_CHOICES, ADVISOR_SCOPE_MAX_IDS, COORDINATOR_ADVISOR_DEFAULT, advisorScopeOf, isAdvisorCap,
  isAdvisorChoice, type CoordinatorAdvisorView,
} from '../../../shared/coordinatorAdvisor.js';
import { compactRefusal } from '../continuity/compactOwner.js';
import {
  PLAIN_AUTO_MEMORY_CHOICES, PLAIN_AUTO_MEMORY_DEFAULT, isPlainAutoMemoryChoice, type PlainAutoMemoryView,
} from '../../../shared/plainAutoMemory.js';
import { planStorePort } from './planStore.js';
import { planFactsOf } from './planRunFacts.js';
import { settleAckedOperatorNudge } from '../operatorModel/nudgeLane.js';
import { OVERLORD_IDENTITY } from '../roleOf.js';

/** The approval request's id shapes (plan Task 16): a registry id as `ccrc-api`'s `SAFE_RE` admits it, a lowercase
 *  sha256, and the hook's 128-bit nonce. */
const SESSION_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
const SHA256_HEX = /^[0-9a-f]{64}$/;
const NONCE_HEX = /^[0-9a-f]{32}$/;

/**
 * One coordinator-wide async mutex, serialising the WRITE routes' bodies
 * (open, dispatch, close, advance) — fix, review findings 4/11/23/24: every
 * one of those findings has the identical shape, a READ-ONLY precondition
 * (the transition guard, the caps count) separated from the WRITE that
 * commits it by several `await`s over live fleet acts (`ccd ws-add`,
 * `sendPrompt`), with Fastify serving requests concurrently and nothing in
 * the route serialising them. `CoordStore` itself cannot close this gap: it
 * is synchronous `DatabaseSync`, so its OWN transactions never interleave,
 * but the fleet acts BETWEEN one request's precondition read and its store
 * write are awaits a second, concurrent request sails straight through —
 * `deps.queue` (`KeyedQueue`) only wraps `sendPrompt` itself, per session,
 * never a route's whole body, and `ccdRunner` is a bare async call with no
 * mutex of its own.
 *
 * This queues the ENTIRE body of each write route behind whichever one is
 * already running — cheap, because dispatch/close/advance are
 * operator-cadence calls, not a hot path, and correct, because it turns
 * every one of the named races into what the routes' own review comments
 * already say they should have been: a CLAIM, not a read. Concretely: a
 * retried dispatch for the SAME run now only ever starts after the first
 * one has fully committed (or failed), so its precondition read sees the
 * true, current state instead of a stale `planned`; two dispatches for
 * DIFFERENT runs against a shared `maxConcurrentWorkers` cap can no longer
 * both read the count before either writes it.
 *
 * One instance PER `registerCoordRoutes` CALL (i.e. per server), not a
 * module-level singleton — the same "one coordinator, one chokepoint" model
 * spec:192-198 states for the whole coordination API, and it keeps
 * independent test servers (`run-routes.test.ts` builds many, sequentially,
 * in one process) from sharing a lock across app instances that have
 * nothing to do with each other.
 */
class CoordMutex {
  private tail: Promise<void> = Promise.resolve();
  async run<T>(fn: () => Promise<T>): Promise<T> {
    const prev = this.tail;
    let release!: () => void;
    this.tail = new Promise<void>((resolve) => { release = resolve; });
    await prev;
    try {
      return await fn();
    } finally {
      release();
    }
  }
}

/**
 * D-5238: the dispatch route's wait for a pane its own `ensure` just started. The route (L4) owns the timer and
 * decides nothing: it leaves `coordMutex`, polls the same `turnVerdict` port every `DISPATCH_SPAWN_POLL_MS` for at
 * most `DISPATCH_SPAWN_WAIT_MS`, and only a MEASURED verdict re-runs `dispatchRun`, once, inside the mutex again.
 *
 * THE BOUND HAS A BASIS IN CODE: the coordinator's only client, `ccd/ccrc-api`, caps every request at 30 s
 * (`curl -m 30`), and a dispatch the server completed after its caller gave up would read to the coordinator as a
 * transport failure (its retry then meets `bad-transition`). So the wait is at most HALF that cap, leaving the other
 * half for the two decisions around it (the `ensure`, the registry reads, the hold, `sendPrompt`'s `/clear` with its
 * echo polling, and any queueing behind other dispatches on the mutex). `dispatch-live-gate.test.ts` reads `-m` from
 * `ccd/ccrc-api` and holds `2 × DISPATCH_SPAWN_WAIT_MS` within it. The rule is judged on the resumed path's measured
 * latency, the only path that waits (D-5276).
 */
export const DISPATCH_SPAWN_WAIT_MS = 15_000;
export const DISPATCH_SPAWN_POLL_MS = 2_000;
const WORKER_STARTING_DETAIL =
  'the pane this dispatch started is not up yet; nothing was held, cleared or sent and the run is untouched — send the dispatch again';

/** Poll `read` every `DISPATCH_SPAWN_POLL_MS` until it answers anything but `unmeasured`, for at most
 *  `DISPATCH_SPAWN_WAIT_MS` in all. `true` = a measured verdict came back; `false` = the bound ran out. */
async function waitForMeasuredVerdict(read: () => Promise<TurnVerdict>): Promise<boolean> {
  for (let waited = 0; waited < DISPATCH_SPAWN_WAIT_MS;) {
    const step = Math.min(DISPATCH_SPAWN_POLL_MS, DISPATCH_SPAWN_WAIT_MS - waited);
    await new Promise<void>((resolve) => { setTimeout(resolve, step); });
    waited += step;
    if ((await read()) !== 'unmeasured') return true;
  }
  return false;
}

/**
 * `dispatchRun`'s typed result union -> HTTP status + body (architecture doc
 * increment 4: "the routes become union->status maps"). The ONLY place in
 * this file that turns a `DispatchOutcome` into wire JSON — every shape
 * below is byte-identical to what the route used to build inline, field for
 * field, so the response contract this suite pins did not move even though
 * the decision that produces it did.
 *
 * TOTALITY (fix round 1, finding 1/3): `server/tsconfig.json` sets neither
 * `noImplicitReturns` nor anything else that would make a `switch` with no
 * `default` a compile error, and this was — measured — the first
 * union->status switch in the tree: adding a member to `DispatchOutcome` and
 * handling it nowhere typechecked clean (`npx tsc --noEmit` exit 0), and at
 * runtime the switch falls off its end, this function returns `undefined`,
 * and an async Fastify handler resolving to `undefined` with `reply.send()`
 * never called answers `FST_ERR_PROMISE_NOT_FULFILLED` — a 500 on exactly
 * the path this typed union promised was total. The `default` arm below
 * makes that a TYPE error instead: `r` is narrowed to `never` by every case
 * above being exhaustive, so a future variant with no arm here fails
 * `const _exhaustive: never = r` at compile time, before it ever reaches a
 * request. The runtime 500 is the fallback for the one case the type system
 * cannot prevent — a built artefact running against a `DispatchOutcome`
 * shape newer than itself.
 */
function sendDispatchOutcome(reply: FastifyReply, r: DispatchOutcome) {
  if (r.ok) {
    return reply.code(200).send({
      ok: true, id: r.id, sessionId: r.sessionId, resumed: r.resumed, clearedAt: r.clearedAt,
      briefQueued: r.briefQueued, ...(r.clearError !== null ? { clearError: r.clearError } : {}),
      // §1.5. UNCONDITIONAL, not spread-when-interesting: the coordinator sees
      // nothing but this JSON, and `adopted:false`/`spawnState:null` is itself the
      // answer to "did that pane come up clean?". Dropping either here would be an
      // L4 adapter narrowing a distinction it received — and
      // `coordinator-skill/references/wave-lifecycle.md` documents both by name.
      //
      // `skillState` joins them on the same terms and for the same reason: a
      // field spread only when it is interesting is indistinguishable, on the
      // wire, from a field an older build never had. Note the compiler does NOT
      // catch a field dropped here — the `_exhaustive: never` guard below is
      // total over the union's MEMBERS, not over one member's fields, so this
      // body would stay green while the distinction silently never shipped.
      adopted: r.adopted, spawnState: r.spawnState, skillState: r.skillState,
      // D-8086: a `200` with no `intents` field came from a server older than 5g, which took no hold.
      intents: r.intents,
    });
  }
  switch (r.kind) {
    case 'unknown-run': return reply.code(404).send({ ok: false, error: 'unknown-run' });
    case 'bad-transition':
      return reply.code(409).send({ ok: false, error: 'bad-transition', from: r.from, to: r.to });
    // Spec §2.3, a stored defect: the run's session id is not a registry id, and nothing was read or composed.
    case 'bad-session': return refuseRoute(reply, 'bad-session');
    case 'fable-operator-only': return refuseRoute(reply, 'fable-operator-only');
    // `detail` spread, not `detail: r.detail`: an L4 adapter may not narrow a
    // distinction it received (`route: <why>[ <field>]` or `slug: <why>`,
    // present only for those refusals), so its PRESENCE rides the wire exactly as
    // this member carries it — never `''` standing in for "nothing to say".
    case 'bad-request':
      return reply.code(400).send({ ok: false, error: 'bad-request', ...(r.detail === undefined ? {} : { detail: r.detail }) });
    // `detail` rides along unconditionally — it is a distinction this adapter
    // RECEIVED (which of the two sizes, and by how much), and the sender cannot
    // recompute it: the brief they hold is not the body the cap measured. The
    // sentence itself is L1's, spelled beside the check that refuses.
    case 'oversize':
      return reply.code(413).send({ ok: false, error: 'oversize', limit: r.limit, detail: r.detail });
    case 'hold-oversize':
      return reply.code(413).send({ ok: false, error: r.kind, limit: r.limit, detail: r.detail });
    case 'hold-invalid':
      return reply.code(400).send({ ok: false, error: r.kind, detail: r.detail });
    case 'refused': {
      const extra: Record<string, number> = {};
      if (r.limit !== undefined) extra.limit = r.limit;
      if (r.running !== undefined) extra.running = r.running;
      if (r.candidates !== undefined) extra.candidates = r.candidates;
      // The `by` spread, not `by: r.by` — the same discipline the
      // `registry-unmeasurable` arm below states for `stderr`: an L4 adapter may
      // not narrow a distinction it received, and this field distinguishes by
      // PRESENCE. Its own spread rather than a member of `extra`, whose value
      // type is `number` and must stay so: `by` is the project's NAME.
      // Collaboration spec section 5.3: `cap-concurrency`'s adaptive fields, PRESENT together exactly when a live effective
      // cap set the limit. Spread for the same reason as `by`: they distinguish by presence, and neither is a number.
      return reply.code(409).send({ ok: false, refused: r.code, ...extra,
        ...(r.source === undefined ? {} : { source: r.source }), ...(r.signals === undefined ? {} : { signals: r.signals }),
        ...(r.by === undefined ? {} : { by: r.by }),
        ...(r.detail === undefined ? {} : { detail: r.detail }),
        ...(r.key === undefined ? {} : { key: r.key }), ...(r.holder === undefined ? {} : { holder: r.holder }) });
    }
    // The `stderr` spread, not `stderr: r.stderr`: an L4 adapter may not narrow a
    // distinction it received, and this member's `stderr` distinguishes by
    // PRESENCE — "ccd also failed, and this is what it said" from "ccd is not the
    // failing party". Naming it unconditionally would put `undefined` on the wire
    // for the second case, which JSON drops anyway; spreading says so on purpose.
    case 'registry-unmeasurable':
      return reply.code(502).send({
        ok: false, error: 'registry-unmeasurable',
        ...(r.stderr === undefined ? {} : { stderr: r.stderr }),
      });
    // Rule 3 at dispatch. `pr`/`detail` spread by PRESENCE (an L4 adapter may
    // not narrow a distinction it received); `unbound` unconditionally — it is
    // the answer to "what do I do next", and absent would read as `false`.
    // `child-reclaim-refusals.test.ts` harvests this arm's fields and requires
    // each in `wave-lifecycle.md` §2.
    case 'childSpent':
      return reply.code(409).send({ ok: false, refused: r.code,
        ...(r.pr === undefined ? {} : { pr: r.pr }),
        ...(r.detail === undefined ? {} : { detail: r.detail }),
        unbound: r.unbound });
    case 'unsupported': return reply.code(501).send({ ok: false, error: 'unsupported' });
    // D-5238: the `poll` target is the route's own business and never rides the wire; the sentence is what the
    // coordinator needs to act — dispatch again, nothing to undo.
    case 'worker-starting':
      return reply.code(409).send({ ok: false, refused: 'worker-starting', detail: WORKER_STARTING_DETAIL });
    case 'fleetFailed': return reply.code(502).send({ ok: false, stderr: r.stderr });
    case 'advanceFailed': return reply.code(409).send(r.adv);
    default: {
      const _exhaustive: never = r;
      return reply.code(500).send({ ok: false, error: 'internal', kind: (_exhaustive as { kind: string }).kind });
    }
  }
}

/**
 * `bindRunInPlace`'s result -> HTTP status + body (D-6096). A bind answers `200 {ok, id, sessionId, inPlace, branch}`; the
 * caller's attribution refusal goes out through `refuseRoute` with the words `requireAttribution` uses; every other refusal
 * is a member of `DispatchOutcome`'s failures and is answered by `sendDispatchOutcome`, so the two doors share one wire.
 */
function sendInPlaceOutcome(reply: FastifyReply, r: InPlaceOutcome) {
  if (r.ok) return reply.code(200).send({ ok: true, id: r.id, sessionId: r.sessionId, inPlace: true, branch: r.branch });
  if (r.kind === 'attribution') return refuseRoute(reply, r.error, { detail: r.detail });
  return sendDispatchOutcome(reply, r);
}

/** `closeRun`'s typed result union -> HTTP status + body. Same discipline as
 *  `sendDispatchOutcome` just above: byte-identical to the shapes the route
 *  used to build inline, and the same totality guard (fix round 1,
 *  finding 1/3) — see that function's own docstring for the measurement. */
export function sendCloseOutcome(reply: FastifyReply, r: CloseOutcome) {
  if (r.ok) {
    return reply.code(200).send({ ok: true, id: r.id, state: r.state, released: r.released,
      childReclaim: r.childReclaim, ...(r.childReclaimWhy === undefined ? {} : { childReclaimWhy: r.childReclaimWhy }) });
  }
  switch (r.kind) {
    case 'unknown-run': return reply.code(404).send({ ok: false, error: 'unknown-run' });
    case 'bad-transition':
      return reply.code(409).send({ ok: false, error: 'bad-transition', from: r.from, to: r.to });
    // Spec §2.3, a stored defect: every close but the abandon refuses it, and nothing was read or composed.
    case 'bad-session': return refuseRoute(reply, 'bad-session');
    case 'bad-request': return reply.code(400).send({ ok: false, error: 'bad-request' });
    case 'refused': return reply.code(409).send({ ok: false, refused: r.code });
    case 'doneVerdict': return reply.code(409).send({ ok: false, error: r.code, detail: r.detail });
    case 'hold-oversize':
      return reply.code(413).send({ ok: false, error: r.kind, limit: r.limit, detail: r.detail });
    case 'hold-invalid':
      return reply.code(400).send({ ok: false, error: r.kind, detail: r.detail });
    case 'unsupported': return reply.code(501).send({ ok: false, error: 'unsupported' });
    case 'fleetFailed': return reply.code(502).send({ ok: false, stderr: r.stderr });
    case 'advanceFailed': return reply.code(409).send(r.adv);
    // Reached only through the sweep's handle, never from a route: no route passes a sweep guard. Mapped so the
    // switch stays total.
    case 'claimant-changed': return reply.code(409).send({ ok: false, error: 'claimant-changed', claimedBy: r.claimedBy });
    case 'sweep-stopped': return reply.code(409).send({ ok: false, error: 'sweep-stopped', stop: r.stop, fleetAct: r.fleetAct });
    default: {
      const _exhaustive: never = r;
      return reply.code(500).send({ ok: false, error: 'internal', kind: (_exhaustive as { kind: string }).kind });
    }
  }
}

/** D-6910: the review cap's ask, composed ONCE for both of its readers: the `cap-review-rounds` refusal and
 *  `GET /api/coord/review-cap/:id`. The operator rules with the open findings in front of them, so the last review's
 *  report is read here (L4, the agent's read allowlist covers its folder); absent and unreadable stay two values and
 *  the notice falls back to the summary for both. */
async function composeReviewCapAsk(coord: CoordStore, io: Deps['io'], work: number, rounds: number): Promise<ReviewCapAsk> {
  const last = coord.lastReviewReport(work);
  const read = last.report === null ? null : await io.readFileMeasured(last.report, 5000);
  return reviewCapAsk(work, rounds, last, reviewFindingsOf(read));
}

/**
 * The close path's hand-off to THE ONE child-reclaim executor (spec 2026-09-22
 * §5.7): on the session's OWN queue — the same `KeyedQueue` `POST
 * /workspace/reap` and the naming sweep join, so a reclaim never races either
 * on one workspace — and NEVER awaited, so the close answers before the act
 * runs. Its `ChildReclaimDeps` are read from `deps` WHEN THE JOB RUNS, not
 * when it was queued, so `fleetState` is the box's current answer. A
 * rejection is a bug, logged; the sweep reaches the child either way.
 */
function childReclaimPort(deps: Deps, coord: WatcherCoordPort): (req: ChildReclaimRequest) => void {
  return (req) => {
    void retireExecutor(deps.queue, req.sessionId, () => childReclaimUnlessDisabled(
      { io: deps.io, registryDir: deps.cfg.registryDir, coord, notifyLog: deps.notifyLog },
      () => reclaimChild({
        coord, io: deps.io, cfg: deps.cfg, runCcd: deps.runCcd,
        fleetState: deps.fleetState, viewers: deps.viewers, notifyLog: deps.notifyLog,
      }, req))).catch((err: unknown) => {
      console.warn(`ccrc-server: the reclaim of ${req.sessionId} threw `
        + `(${err instanceof Error ? err.message : String(err)}) — left to the sweep`);
    });
  };
}

/** `settleItems`' typed result union -> HTTP status + body (Build 4, Task 3).
 *  Same discipline and the same totality guard as the two maps above. The two
 *  refusals split on the code rather than on a third union member because
 *  they are one KIND of answer — "this write names an item it may not move" —
 *  told apart only by which HTTP status says so: `unknown-item` is a 404 (this
 *  run has no such item) and `item-terminal` a 409 (it has one, already
 *  settled). `state` rides along only on the second, which is the only one
 *  that has one. */
function sendSettleItemsOutcome(reply: FastifyReply, r: SettleItemsOutcome) {
  if (r.ok) return reply.code(200).send({ ok: true, id: r.id, items: r.items });
  switch (r.kind) {
    case 'unknown-run': return reply.code(404).send({ ok: false, error: 'unknown-run' });
    // D-2545. 503, never the 404 above: the run exists.
    case 'run-unreadable':
      return reply.code(503).send({ ok: false, error: 'run-unreadable', detail: r.detail });
    case 'bad-request': return reply.code(400).send({ ok: false, error: 'bad-request' });
    case 'refused':
      return reply.code(r.code === 'unknown-item' ? 404 : 409)
        .send({ ok: false, refused: r.code, itemId: r.itemId, ...(r.state ? { state: r.state } : {}) });
    default: {
      const _exhaustive: never = r;
      return reply.code(500).send({ ok: false, error: 'internal', kind: (_exhaustive as { kind: string }).kind });
    }
  }
}

/** `claimRelease`/`claimBreak`'s typed result union -> HTTP status + body.
 *  Same discipline and the same totality guard as the three maps above (see
 *  `sendDispatchOutcome`'s docstring for the measurement that made `default:
 *  never` the house rule). The store's `'not-live'` arm goes on the wire as
 *  `claim-terminal`, carrying the row's own state — lapse-don't-delete (D12)
 *  means "already ended" is a fact with a name, not a 404. The `not-owner`
 *  refusal is NOT here: the landed `ClaimEndResult` has no such arm (the
 *  store stamps `endedBy` from its caller and checks nothing), so the release
 *  route decides ownership itself, before the store is asked to end anything. */
function sendClaimEndOutcome(reply: FastifyReply, r: ClaimEndResult) {
  if (r.ok) return reply.code(200).send({ ok: true, state: r.state });
  switch (r.why) {
    case 'unknown-claim': return reply.code(404).send({ ok: false, error: 'unknown-claim' });
    case 'not-live':
      return reply.code(409).send({ ok: false, error: 'claim-terminal', state: r.state });
    default: {
      const _exhaustive: never = r;
      return reply.code(500).send({ ok: false, error: 'internal', why: (_exhaustive as { why: string }).why });
    }
  }
}

/**
 * THE LEGACY GENERATION, as one constant (design §3 F2), and the switch that
 * ends it. `true` ACCEPTED an absent `homeProject` on `POST /api/runs` and
 * recorded a `legacy-home-project` run event, leaving the programme row's home
 * NULL; `false` refuses the open `400 bad-request` with
 * `detail: 'homeProject is required'` (D-2349, D-2744).
 *
 * FLIPPED TO `false` on operator ruling D-2867, the spec's seven-day criterion
 * waived: 8 of the 15 opens since the 2026-09-14 deploy omitted the field, the
 * last at 2026-09-15T07:38:57Z — the trail is in
 * `docs/superpowers/programs/home-project-flip.md`'s `## Measurements`. Both
 * branches of `homeProjectVerdict` stay in the tree and both stay tested
 * (`home-project.test.ts`) — this is a value change, never a deletion. The
 * ROUTE's `legacy` arm below is now unreachable, since the only
 * `legacyAccepted` the route ever passes is this constant; it stays as the
 * record of what `true` did.
 *
 * Read ONCE, at the single call site below, and passed as an argument —
 * `openRunPreconditions`' `legacyAccepted` fact, which hands it to
 * `homeProjectVerdict` (D-5384) — rather than read inside it, which is what keeps the
 * OTHER branch testable after the flip as it was before it.
 * `home-project.test.ts` drives both.
 */
export const HOME_PROJECT_LEGACY_ACCEPTED = false;

/** The home decision and the one home shaping are L1 since D-5384
 *  (`coord/openRun.ts`), re-exported here so their importers are unchanged;
 *  `HOME_PROJECT_LEGACY_ACCEPTED` above stays this file's, read once by the
 *  open route and passed to the decider. */
export { homeProjectVerdict, shapeHomeProject, type HomeProjectShape, type HomeProjectVerdict } from './openRun.js';

/**
 * What `registerCoordRoutes` hands back to `buildServer` (workspace lifecycle spec §5.2): the coordination
 * serialiser — this server's ONE `CoordMutex` — with the operator's abandon inside it, so a door registered OUTSIDE
 * this file (the archive door's `{programme:'end'}`, in `server.ts`) runs on the same chokepoint and the same
 * decision as `POST /api/runs/:id/abandon`, never a second spelling of either. `server.ts`'s archive route used to say
 * why it held no mutex ("the change is to have `registerCoordRoutes` return its mutex"); this is that change.
 *
 * ONE METHOD, NOT TWO, on purpose: `closeRun` may only be called lexically inside `coordMutex.run(...)`
 * (`dispatch-mutex-gate.test.ts`, D-46), so the abandon is handed to `fn` from INSIDE the hold rather than exported
 * beside it — a caller can only reach it serialised.
 */
/**
 * What `buildServer` hands these routes for the operator's door of the question family (W3 Q3f, D-7030):
 * `POST /api/questions/session-<id>/answer` gates its session id exactly as `server.ts`'s session routes do, with
 * `buildServer`'s own `knownId`, and answers through the operator's core with the SAME deps the old operator doors read (the press
 * functions over `askDeps` and `sendDeps`, the `answeredFrame` emit, the watcher's hookstate read), built once there.
 */
export interface OperatorDoorWiring {
  readonly knownId: (id: string) => Promise<boolean>;
  readonly answerDeps: OperatorDoorDeps;
  /** Approvals PR 3: the account gate, for the `approval-<n>` arm's step-up (`approvalParkDoor.ts#approvalOperatorArm`). */
  readonly gate: AccountGate;
}

export interface CoordRoutesHandle {
  /** Run `fn` as one coordination write — queued behind whichever write route's body is running, ahead of the next —
   *  handed `closeRun`'s abandon arm exactly as the abandon route runs it, and `abandonRefusal` (close.ts): what that
   *  arm would refuse for a run from its row alone, read without acting, so a caller that ends several runs can find
   *  the one it cannot move before it ends the first. */
  withAbandon<T>(coord: CoordStore, fn: (
    abandon: (runId: number, detail?: string) => Promise<CloseOutcome>,
    refusalOf: (runId: number) => Extract<CloseOutcome, { ok: false }> | null,
  ) => Promise<T>): Promise<T>;
  /** The SAME hold, handed `closeRun`'s abandon arm as the DEAD-COORDINATOR LANE runs it (workspace lifecycle spec
   *  2026-09-24 §5.4): `causedBy: 'sweep'`, never the operator's word; the compare-and-set on `claimedBy` against the
   *  crashed id; the lane's re-measure, which the arm runs before the fleet act and again before the commit; #166 wave
   *  3's `childReclaim` port wired exactly as the abandon route wires it. The lane's only way to end a run, so the
   *  reclaim door — which runs inside this serialiser — can never interleave with it. */
  withSweepAbandon<T>(coord: WatcherCoordPort, fn: (
    abandon: (runId: number, crashedId: string, stillStuck: SweepCloseGuard['stillStuck'],
      extra?: Pick<SweepCloseGuard, 'fleetAct' | 'detail'>) => Promise<CloseOutcome>,
  ) => Promise<T>): Promise<T>;
  /** The SAME hold with nothing handed in — for the stop-done lane (D-5370, `sleepLane.ts`), whose act is a
   *  `ccd stop` and never a run transition: it re-reads the store and stops inside this hold, so a dispatch opening a
   *  run onto the worker (which runs inside it too) is either finished first or starts after the stop, never between
   *  the read and the act. No `closeRun` is reachable through it. */
  serial<T>(fn: () => Promise<T>): Promise<T>;
}

/**
 * The coordination routes. Registered from `buildServer` rather than declared
 * there, because `server.ts` is already the file whose whole discipline is not
 * holding a second copy of a contract, and six more routes inline would be six
 * more places the token gate has to be remembered.
 *
 * EVERY ROUTE HERE ANSWERS 501 `{ok:false,error:'not-configured'}` WITHOUT A
 * STORE, the same shape the push routes and `/api/notifications/catchup`
 * already use (`server.ts:195-224`): a box with no coordination database is
 * not broken, it simply has none.
 *
 * MAIL LIVES HERE; RUN ROUTES ARE TASK 9's, in this same file — both share the
 * token+attribution gate, and splitting it would be two copies of that gate.
 * Dispatch's and close's own DECISIONS live in `dispatch.ts`/`close.ts`
 * (architecture doc increment 4); this file keeps the token gate, the
 * `CoordMutex` and the union->status maps.
 */
/** Global budget for `GET /api/runs/:id`: far above a board open (every open run plus a
 *  fold of finished ones), far below a loop. ONE constant-keyed bucket for every caller (the
 *  limiter reads no `req.ip`, like `auth/ratelimit.ts`); it runs on `preHandler`, after the
 *  route's own auth `onRequest` hook, so an unauthenticated call never spends it. */
export const RUN_SPEND_RATE_LIMIT = { max: 600, timeWindow: '1 minute' } as const;

/** Budget for `GET /api/runs/find` (D-8071, spec §11.4): 120 a minute, one constant-keyed bucket, like the one above. */
export const RUN_FIND_RATE_LIMIT = { max: 120, timeWindow: '1 minute' } as const;

/** The refusal the test box's read and sync answer a caller with neither a session nor the box token (D-7554). */
const TESTBOX_UNAUTHENTICATED = { ok: false, error: 'unauthenticated', detail: `takes a session cookie OR the box token (${MAIL_TOKEN_HEADER})` } as const;

export function registerCoordRoutes(
  app: FastifyInstance, deps: Deps,
  // Not used by the mail routes below; the programme ledgers' routes (registered at the end of this function) emit
  // `'waiting'` on it. Kept in the signature because the run routes in this same file share it — a signature that grows
  // per-task would be a second copy of the token+attribution gate wiring.
  bus: Bus,
  /**
   * Does this request carry a live session? Supplied by `buildServer`, because
   * the session store deliberately does NOT live in `Deps` — it must be loaded
   * exactly once, at boot, and `buildServer` is the one function every caller
   * goes through (see its own comment, D-122's read-side mirror).
   *
   * A FUNCTION RETURNING THE DECISION, not a boolean: `GET /api/runs` needs the
   * `verdict` as well as the yes/no, so its refusal can carry the same
   * `AuthVerdict` the gate would have sent and the PWA's one login screen keeps
   * working (D-149). Defaulted, so the handful of tests that construct these
   * routes without a session layer are unchanged — and defaulted to "no
   * session", which DENIES, so a caller that forgets to wire it falls back on
   * the box token rather than on nothing.
   */
  sessionAuth: (req: FastifyRequest) => GateDecision = () => NO_SESSION,
  /**
   * Task 9's parent answer (`POST /api/questions/ask-<n>/rule`) presses a digit through `answerAsk`,
   * which is serialized per-session through `askDeps.queue` — the SAME
   * `KeyedQueue` `server.ts` hands `/api/sessions/:id/{prompt,dialog,ask}`,
   * threaded in here rather than rebuilt, so a parent's pre-emption and a
   * child's own in-flight prompt/dialog/ask answer can never race the same
   * tmux pane through two independent locks. Built in `server.ts`, ahead of
   * this call, for the identical reason.
   */
  askDeps: AskDeps,
  /**
   * Task 10's decline (`POST /api/questions/ask-<n>/release`) drops the
   * in-memory hold and fires the deferred push immediately — since W3 Q3f
   * (D-7030) through the watcher's `Questions` instance (`questions` below,
   * the watcher's own) and the doors sink the watcher gave it, so this file
   * never reaches into the hold's shape. Threaded in as its own parameter,
   * the same move `askDeps` just above made for `answerAsk`'s queue: `Deps`
   * deliberately does not carry the watcher (`buildServer`'s own third
   * argument, not a `Deps` field — see that function's signature), so a
   * field added there would be a second place this wiring could come from.
   * Optional and defaulted to nothing so every existing caller (`buildServer`
   * with no watcher, or a test that builds these routes on a coord-only
   * server) is unchanged: a decline still CASes the store row and answers
   * `{ok:true}`, it just has no in-memory hold to drop early — `sweepAsks`
   * would have released it anyway once `held.until` lapsed, if this process
   * had ever held it in memory in the first place.
   */
  watcher?: FleetWatcher,
  /**
   * D-5858: the notice sink this file's five feed writers raise their rows through (`notice.ts`, D-5857), the one
   * `buildServer` builds and passes. Defaulted to a sink over these same `deps`, which is what `buildServer`'s is, so a
   * test that registers these routes on a bare Fastify raises its rows exactly as the server does.
   */
  notice: NoticeSink = noticeSink(deps),
  /**
   * D-7026: this server's owner of question state (`coord/questions.ts#createQuestions`), the one `buildServer` passes
   * (the watcher's own when it has one). Defaulted the way `buildServer` chooses it (W3 Q3f: the door cores push through
   * the instance's own doors sink, so a watcher's routes must reach that watcher's instance): the watcher's own, else a
   * new instance over these same `deps`, so a test that registers these routes on a bare Fastify gets its own. Q3e: the raise ladder and the approval inputs live in it; Q3d moves the
   * hold carrier.
   */
  questions: Questions = watcher?.questions
    ?? createQuestions(deps, { heldFor, outbox: questionOutboxOf(deps, () => questions) }), // the push outbox (Overlord W1)
  /**
   * W3 Q3f (D-7030): the operator's door's wiring (`OperatorDoorWiring`), which `buildServer` passes, read at a request
   * (a thunk, because `buildServer` declares `knownId` beside its session routes, after this call). Absent for a test
   * that registers these routes on a bare Fastify: that server answers the operator's door `not-configured`, having no
   * session routes and no press wiring of its own.
   */
  operatorDoors?: () => OperatorDoorWiring,
  /**
   * Programme ledgers (plan PL4): the coordinator's presence for an item's stale label, built ONCE by `buildServer` from the
   * watcher's last fleet frame and registry ids and handed to this file's ledger routes and to the operator's alike, so the two
   * lanes cannot read it differently. Defaulted to a doubt, so a bare server labels nothing.
   */
  presenceOf: (sessionId: string) => CoordinatorPresence = () => 'unmeasured',
): CoordRoutesHandle {
  const notConfigured = (reply: FastifyReply) => refuseRoute(reply, 'not-configured');

  // One instance for this server (see `CoordMutex`'s own docstring) —
  // serialises the WRITE routes' bodies below: open, dispatch, close, advance.
  const coordMutex = new CoordMutex();
  // The turn reads' deps (D-5238), built once from the watcher this function receives.
  const turnReads = turnReadDeps(deps, watcher);
  // D-8792: the dispatch cap's two ports, ONE pair for the dispatch door, the send-back door and the caps view, so the
  // three agree on one reading: a run worker's measured facts, and the freed-slot window, the watcher's own list
  // (`FleetWatcher.admitFreedSlot`), never the shared wake list. Shadow until the `cap-counts-working` row is armed.
  // D-8920: and the fleet host's size the automatic cap is derived from, the watcher's own reading
  // (`FleetWatcher.hostMachine`); with no watcher there is none, and the cap is the stored number.
  const capPorts: CapPorts = {
    workerFacts: (sessionId: string) => workerFactsFor(turnReads, sessionId),
    ...(watcher?.admitFreedSlot === undefined ? {} : { admitFreedSlot: () => watcher.admitFreedSlot() }),
    ...(watcher?.hostMachine === undefined ? {} : { hostMachine: () => watcher.hostMachine() }),
    // D-9364: when the adaptive cap's lane last finished a pass; its stored row is the cap in force only while the lane lives.
    ...(watcher?.adaptiveLanePass === undefined ? {} : { adaptiveLanePass: () => watcher.adaptiveLanePass() }),
  };

  /** `closeRun`'s abandon arm exactly as `POST /api/runs/:id/abandon` runs it — `{intent:'abandon'}` built here and
   *  never read off a body (D-280), `causedBy:'operator'`, #166 wave 3's `childReclaim` port onto the session's own
   *  queue — handed to `fn` INSIDE `coordMutex`. ONE spelling, two callers: that route, and the archive door's
   *  `{programme:'end'}` through the handle this function returns. */
  const withAbandon: CoordRoutesHandle['withAbandon'] = (coord, fn) => coordMutex.run(() => fn((runId, detail) => closeRun(
    { coord, io: deps.io, cfg: deps.cfg, runCcd: deps.runCcd, fleetState: deps.fleetState,
      childReclaim: childReclaimPort(deps, coord) },
    // D-8071: the run's reason from the stuck verdict's reader, read HERE, inside the hold; null with no verdict. D-8076: the
    // operator's act on an end-request item names the item instead (`abandon:requested:<item>`), a detail only the act passes.
    runId, { intent: 'abandon' }, 'operator', detail ?? abandonDetail(watcher?.runVerdicts.of(runId) ?? null)), (runId) => abandonRefusal(coord, runId)));

  /** The dead-coordinator lane's abandon (workspace lifecycle spec §5.4) — `withAbandon`'s deps, `'sweep'` and the
   *  crashed id, inside the same `coordMutex`. Handed to the watcher by `buildServer`. */
  const withSweepAbandon: CoordRoutesHandle['withSweepAbandon'] = (coord, fn) => coordMutex.run(() => fn((runId, crashedId, stillStuck, extra) => closeRun(
    { coord, io: deps.io, cfg: deps.cfg, runCcd: deps.runCcd, fleetState: deps.fleetState,
      childReclaim: childReclaimPort(deps, coord) },
    runId, { intent: 'abandon' }, 'sweep', { claimedBy: crashedId, stillStuck, ...extra })));

  // The process's ONE `LedgerLog` (the parts-B handoff): the file half of the
  // allocator's MAX(file, db) recovery, held here and handed into
  // `allocateDeviations` per call — `log` is a parameter of that store
  // method, not a constructor field, for the same reason `dueDeliveries`
  // takes `replayMs` from its caller. Rooted at `cfg.home`, never a bare
  // `defaultLedgerLogPath()`, so a fixture-homed test server appends beside
  // its own coord.db instead of into the live home's ledger.
  const ledgerLog = new LedgerLog(defaultLedgerLogPath(deps.cfg.home));

  /**
   * The box-token gate (fix, review findings 3/10/27): `POST /api/runs`,
   * `POST /api/runs/:id/dispatch`, `POST /api/runs/:id/close`,
   * `POST /api/runs/:id/advance` and `GET /api/mail?to=` now carry the SAME
   * gate `/api/mail`/`/api/mail/:id/ack` already did — PR J's own "Interfaces
   * assumed from PR I" contract item 6 states all six coordinator write
   * routes are authenticated by the box token, in so many words, and this
   * build used to leave three of them wide open on the tailnet while the
   * mail pair refused even an UNCONFIGURED token. The asymmetry was real: an
   * unauthenticated `POST .../dispatch` on a wave-N>=2 run runs `ccd ensure`
   * and injects `/clear` into a LIVE worker — destroying the wave's context —
   * and an unauthenticated `POST .../close` can `ws-archive` a workspace with
   * `verifyDone` skipped (`state:'failed'`) — strictly more dangerous acts
   * than inserting a `mail` row, which required the token all along.
   *
   * Same shape as the mail routes' own inline gate (not a shared function
   * there either — see check 1's own comment on `/api/mail`): `'legacy'` and
   * `'unconfigured'` both refuse here exactly as they do there. There is no
   * legacy caller of these routes to protect (they are new in this build,
   * same argument `/api/mail`'s own docstring already makes for itself), so
   * neither tolerance applies.
   */
  const requireMailToken = (req: FastifyRequest, reply: FastifyReply, route: string): boolean => {
    const verdict = checkMailToken(deps.mailToken ?? null, req.headers[MAIL_TOKEN_HEADER], route);
    if (verdict === 'ok') return true;
    const detail = verdict === 'legacy'
      ? `no box token presented — ${route} grants no legacy tolerance`
      : verdict === 'unconfigured'
        ? `no box token is configured on this server — ${route} fails shut on an unconfigured token, ` +
          'it does not fail open'
        : 'wrong box token';
    reply.code(401).send({ ok: false, error: 'unauthenticated', detail });
    return false;
  };

  // The verdict (`attributionVerdict`, coord/attribution.ts) is the gate;
  // this answers it. Through D-5381's
  // `refuseRoute` since coordinator-first Task 11b (D-5298), which also hands
  // the verdict to `POST /api/runs`' `attribution` gate as a fact — one check,
  // two callers, the same words and statuses as the inline sends it replaced.
  // Overlord W1 other lanes (H10, C48): the one reads instance of these routes. A `lane` named after the attribution
  // passed asks whether the attributed id is the Overlord's body (`refuseOtherLane`); no lane, no change.
  const otherLaneReads = otherLaneReadsOf({ coord: { designationRead: () => deps.coord!.designationRead() }, io: deps.io, cfg: deps.cfg });
  /** The quote's reads (request ids B): the coordination store, the private store's quote read as each handler writes it, the
   *  name list's one reader. */
  const quoteReadsFor = (coord: CoordStore, message: QuoteSources['message']) =>
    quoteReadsOf({ coord, message, nameList: () => readPrivateNameList(deps.operatorModel, deps.cfg.ccrcDir) });
  const requireAttribution = async (
    reply: FastifyReply, whoId: string, whoUuid: string, uuidField: 'byUuid' | 'fromUuid' | 'sessionUuid', lane?: OtherLane,
  ): Promise<boolean> => {
    const v = await attributionVerdict(deps.io, deps.cfg, whoId, whoUuid, uuidField);
    if (!v.ok) refuseRoute(reply, v.error, { detail: v.detail });
    return v.ok && (lane === undefined || await refuseOtherLane(reply, lane, whoId, otherLaneReads));
  };

  /** One refusal, recorded and answered. The record is the point: spec:147-148
   *  makes a rejected message a fact about the fleet, and the operator's first
   *  question when a worker says "I told the coordinator" is whether the
   *  message ever arrived. `ctx` never carries `code`/`detail` itself — both
   *  are this function's own parameters, spread on top so a call site cannot
   *  accidentally supply a stale one. */
  // `extra` (#2726 (c)): fields for the answer body beside `detail`, such as a peer-quota refusal's `retry`; never
  // recorded in the rejection row, whose shape is unchanged.
  // Request ids A (ruling F1): the request rule's one word is recorded too, from its one home, the Overlord's refusal table.
  const refuse = (reply: FastifyReply, code: MailRouteRefusal | RequestRefusal,   // D-5381: the status is REFUSAL_STATUS's
    ctx: Omit<Parameters<CoordStore['recordRejection']>[0], 'code' | 'detail'>,
    detail: string, extra: { readonly retry?: PeerRetry } = {}) => {
    deps.coord!.recordRejection({ ...ctx, code, detail });
    return reply.code(REFUSAL_STATUS[code]).send({ ok: false, error: code, detail, ...extra });
  };

  /**
   * The ingress. `spec:136-148`: box token authenticates the box; `{fromId,
   * fromUuid}` rides as attribution and is checked against the registry with
   * the hookstate gate's exact shape; rejection codes are typed and total;
   * every rejection is itself recorded.
   *
   * THE ATTRIBUTION GATE IS COPIED, NOT RE-DERIVED, from `hookstate.ts:149-150`
   * — the one identity gate already in this tree. And it carries the same
   * honesty the spec insists on: this is freshness, not forgery-proofness.
   * Every session on the box can read every `.uuid` file and could present a
   * neighbour's pair. What it catches is a STALE sender — a session that was
   * `/clear`ed or compacted since it read its own uuid, which `_sync_uuid`
   * rotates every 5s (the cadence of `cmd_supervise`'s tick) — and an honest mistake.
   *
   * The order below IS the design: a cheaper refusal must never be reached
   * after an expensive one.
   */
  app.post('/api/mail', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const coord = deps.coord;

    // 1: box token. Same shared check `/api/notify` uses, but NOT the same
    // gate: `/api/notify`'s one-deploy-generation `legacy` tolerance
    // (spec:150-155) is scoped to that route by name, because it is the one
    // route with a pre-existing deployed caller a rollout could go dark
    // under. `/api/mail` is new in this very build — there is no old caller
    // to protect, and the spec lists `unauthenticated` as a plain, total
    // rejection code for it (spec:136-148) with no tolerance carved out
    // (fix-round finding 3/5: an earlier draft of this gate read `'legacy'`
    // as pass-through here too, treating notify's rollout excuse as if it
    // transferred — it does not; see coord/token.ts's `checkMailToken`
    // docstring). `ok` is the only verdict that proceeds; `'legacy'`,
    // `'unconfigured'` and `'bad'` all refuse, and — unlike `/api/notify`,
    // which has no coordination store to record into — all three land in
    // `mail_rejections` via `refuse()` below, so "was a tokenless POST ever
    // accepted" is an answerable question, not a silent gap.
    //
    // `'unconfigured'` (Task 7 fix-round finding 3 / D-39): a server whose
    // token file was never minted must not run this route open, the way
    // `/api/notify` was entitled to until the box-token lifecycle —
    // `/api/mail` has no pre-existing deployed caller a strict gate could strand, the identical argument
    // that already ruled out a `'legacy'` tolerance here.
    //
    // HISTORY since the box-token lifecycle (spec 4.3): `/api/notify` lost both
    // tolerances too and now refuses the same three verdicts; the contrast above
    // records why this route never had either.
    const verdict = checkMailToken(deps.mailToken ?? null, req.headers[MAIL_TOKEN_HEADER], 'POST /api/mail');
    if (verdict !== 'ok') {
      const detail = verdict === 'legacy'
        ? 'no box token presented — /api/mail grants no legacy tolerance'
        : verdict === 'unconfigured'
          ? 'no box token is configured on this server — /api/mail fails shut on an unconfigured ' +
            'token, it does not fail open (fix-round finding 3)'
          : 'wrong box token';
      return refuse(reply, 'unauthenticated', {}, detail);
    }

    // 2: body shape. fromId/fromUuid/toId/subject/body must all be strings;
    // artifacts (when given) must be an array of ABSOLUTE PATHS — spec:52-53,
    // "artifact = paths, never payloads" — and runId (when given) must be an
    // integer. All three failures are the same code: the body did not have
    // the shape this route can act on at all.
    const body = (req.body ?? {}) as Record<string, unknown>;
    const fromId = body['fromId'];
    const fromUuid = body['fromUuid'];
    const toId = body['toId'];
    const subject = body['subject'];
    const msgBody = body['body'];
    const kind = body['kind'];
    const runIdRaw = body['runId'];
    const artifactsRaw = body['artifacts'];

    if (typeof fromId !== 'string' || typeof fromUuid !== 'string' || typeof toId !== 'string' ||
        typeof subject !== 'string' || typeof msgBody !== 'string') {
      return refuse(reply, 'bad-kind',
        { fromId: typeof fromId === 'string' ? fromId : undefined,
          toId: typeof toId === 'string' ? toId : undefined },
        'fromId/fromUuid/toId/subject/body must all be strings');
    }

    const artifacts = artifactsRaw === undefined ? [] : artifactsRaw;
    if (!Array.isArray(artifacts) || !artifacts.every((a) => typeof a === 'string' && path.isAbsolute(a))) {
      return refuse(reply, 'bad-kind', { fromId, toId, subject },
        'artifacts must be an array of absolute paths — paths, never payloads (spec:52-53)');
    }

    let runId: number | null;
    if (runIdRaw === undefined || runIdRaw === null) {
      runId = null;
    // THE LOWER BOUND, and the convention is now the same across all three
    // `runId` body readers (D-1165). Wave 5 restored it on the kickoff route
    // (D-1151, `server.ts:1540`) and left this reader and the claims one
    // accepting `0` and negatives.
    //
    // This is NOT the free win that one was. There, nothing downstream caught
    // the bad pair and a nonsense brief was actually composed; here the value
    // IS caught, as a 404 `unknown-run` from the existence check below. So the
    // change is a change: a malformed `runId` now answers 400 rather than 404,
    // and on THIS route the durable rejection row records the shape code
    // instead of the unknown-run one. That is the accurate pair — a shape error
    // is a 400, a missing row is a 404 — and collapsing them is the overloaded
    // seam this tree bans by name. Both directions are pinned in
    // `mail-routes.test.ts`: a negative refuses 400, and a well-formed 4242
    // still reaches the existence check and refuses 404.
    } else if (typeof runIdRaw === 'number' && Number.isInteger(runIdRaw) && runIdRaw >= 1) {
      runId = runIdRaw;
    } else {
      return refuse(reply, 'bad-kind', { fromId, toId, subject },
        'runId must be a positive integer when given');
    }

    // `inReplyTo` (#2726): the DELIVERY id of the mail this one answers — the number on the sender's own `id:` line,
    // the only id a recipient ever sees. Optional and additive: absent or null is none, and an older client never sends
    // it. Its shape rule is `runId`'s; whether it makes the mail an invited reply is check 9's, for peer mail only.
    const inReplyToRaw = body['inReplyTo'];
    let inReplyTo: number | null;
    if (inReplyToRaw === undefined || inReplyToRaw === null) {
      inReplyTo = null;
    } else if (typeof inReplyToRaw === 'number' && Number.isInteger(inReplyToRaw) && inReplyToRaw >= 1) {
      inReplyTo = inReplyToRaw;
    } else {
      return refuse(reply, 'bad-kind', { fromId, toId, subject, runId },
        'inReplyTo must be a positive integer (a delivery id) when given');
    }

    // `clientKey` (Overlord wave 164): the sender's optional idempotency key. Absent or null is none, and a send without one
    // behaves exactly as before; a present one must have `isMailClientKey`'s shape. What it does is check 6.5's.
    const clientKeyRaw = body['clientKey'];
    let clientKey: string | null;
    if (clientKeyRaw === undefined || clientKeyRaw === null) {
      clientKey = null;
    } else if (isMailClientKey(clientKeyRaw)) {
      clientKey = clientKeyRaw;
    } else {
      return refuse(reply, 'bad-kind', { fromId, toId, subject, runId },
        `clientKey must be 1 to ${MAIL_CLIENT_KEY_MAX} letters, digits, '_' or '-' when given`);
    }

    // Overlord W2, request ids A: the request this mail is about. Absent or null names none, as an older client's mail does;
    // anything else is refused as the neighbouring fields are.
    const requestIdRaw = body['requestId'];
    const requestId = requestIdRaw === undefined || requestIdRaw === null ? null
      : typeof requestIdRaw === 'number' && Number.isSafeInteger(requestIdRaw) && requestIdRaw >= 1 ? requestIdRaw : undefined;
    if (requestId === undefined) {
      return refuse(reply, 'bad-kind', { fromId, toId, subject, runId }, 'requestId must be a positive integer (a request id) when given');
    }

    // `urgent` (mid-turn mail, plan Task 2.4): optional and additive. Absent, null or false is an ordinary mail, answered
    // as before; any other value than a boolean is a shape error. Who may mark a mail urgent is check 8.5's.
    const urgentRaw = body['urgent'];
    if (urgentRaw !== undefined && urgentRaw !== null && typeof urgentRaw !== 'boolean') {
      return refuse(reply, 'bad-kind', { fromId, toId, subject, runId }, 'urgent must be a boolean when given');
    }
    const urgent = urgentRaw === true;

    // 3: sendable kind. `isSendableMailKind` deliberately excludes `unknown` —
    // a sender cannot ask for the we-do-not-know bucket.
    if (!isSendableMailKind(kind)) {
      return refuse(reply, 'bad-kind', { fromId, toId, subject, runId },
        `unrecognised or missing mail kind: ${JSON.stringify(kind)}`);
    }

    // 4: size caps, measured in UTF-8 BYTES — hookstate.ts:128-135 already had
    // to learn this distinction; a body of astral characters is twice the
    // string length in bytes. `subject` and `artifacts` are capped here too
    // (fix-round finding 8 / D-44): `subject` renders as ONE envelope line
    // and `artifacts` renders ONE LINE PER ENTRY (`envelope.ts`), and
    // `sendPrompt` costs one agent round trip PER LINE — an uncapped
    // `artifacts` array is a way to smuggle tens of thousands of injection
    // round trips through a request that never touches the body cap and
    // stays well under Fastify's default 1 MiB body limit (`server.ts`
    // builds `Fastify({ logger: false })` with no `bodyLimit` override).
    if (Buffer.byteLength(msgBody, 'utf8') > MAIL_BODY_MAX_BYTES) {
      return refuse(reply, 'oversize', { fromId, toId, kind, subject, runId },
        `body exceeds ${MAIL_BODY_MAX_BYTES} bytes`);
    }
    if (Buffer.byteLength(subject, 'utf8') > MAIL_SUBJECT_MAX_BYTES) {
      return refuse(reply, 'oversize', { fromId, toId, kind, subject, runId },
        `subject exceeds ${MAIL_SUBJECT_MAX_BYTES} bytes`);
    }
    if (artifacts.length > MAIL_ARTIFACTS_MAX) {
      return refuse(reply, 'oversize', { fromId, toId, kind, subject, runId },
        `artifacts exceeds ${MAIL_ARTIFACTS_MAX} entries`);
    }
    if ((artifacts as string[]).some((a) => Buffer.byteLength(a, 'utf8') > MAIL_ARTIFACT_PATH_MAX_BYTES)) {
      return refuse(reply, 'oversize', { fromId, toId, kind, subject, runId },
        `an artifact path exceeds ${MAIL_ARTIFACT_PATH_MAX_BYTES} bytes`);
    }

    // 5/6/7 all read the registry, and the registry read ITSELF can fail —
    // `io.readdir` returning `null` (an ordinary transient failure in remote
    // mode: one dropped agent-WS round trip) is not evidence that no session
    // exists anywhere on the fleet, and `readRegistry` collapses exactly that
    // failure to `[]` (`registry.ts:106`). Reading `[]` as "the sender does
    // not exist" turns a transient hiccup into a PERMANENT, recorded
    // `unknown-sender` for a session that is plainly alive — the same
    // NOT-KNOWING-IS-NOT-`[]` rule `tip-unmeasurable`/`pr-unmeasurable`
    // already state for the done-authority checks, inverted here (fix-round
    // finding 1 / D-37): a fact this route could not measure must never read
    // as a fact that MISMATCHED either. The registry is read ONCE (D-5863):
    // `readRegistryMeasured`'s `listed: false` is the unlistable arm, and its
    // `names` (the raw listing) and `records` (the rows built from that same
    // listing) are reused below rather than re-derived by a second listing.
    // [registry-refused:refuses] a refused row is in `names`, never in `records`: the ladder reads it as unmeasurable.
    const reg = await readRegistryMeasured(deps.io, deps.cfg);
    if (!reg.listed) {
      return refuse(reply, 'registry-unmeasurable', { fromId, toId, kind, subject, runId },
        'the registry directory could not be listed — transient, not a fact about the sender');
    }
    const { names, records: registry } = reg;

    // 5: sender — a registry row must exist for fromId.
    const sender = registry.find((r) => r.id === fromId);
    if (!sender) {
      // `records` also omits a row that WAS listed (its `.uuid` file
      // exists in `names`) when a sibling field read fails (`registry.ts:125`,
      // "incomplete registry entry — skip, don't crash") — ALSO transient,
      // not "this session does not exist". `names` proves presence
      // independently of whether every field could be read, the same
      // evidence `registry.ts`'s own `HOLD_UNREADABLE` sentinel already
      // trusts for `.hold`.
      if (names.includes(`${fromId}.uuid`)) {
        return refuse(reply, 'registry-unmeasurable', { fromId, toId, kind, subject, runId },
          `registry row for ${fromId} is listed but unreadable — transient, not a fact about the sender`);
      }
      return refuse(reply, 'unknown-sender', { fromId, toId, kind, subject, runId },
        `no registry row for ${fromId}`);
    }

    // 5.5: unmeasured identity (registry ladder, architecture doc increment
    // 1's second half) — a sender row IS found (its `.uuid` is listed and
    // survived `buildRecord`), but one or more of `uuid`/`wrapper`/`workdir`
    // could not be read this pass. `measuredIdentity` is the one door to the
    // triple, and it is null here for exactly that reason. Without this
    // gate, an unmeasured `sender.uuid` reads as `''` (never `null` — see
    // `SessionRecord.unmeasured`'s own docstring) and check 6 below would
    // silently downgrade it to `stale-uuid` — a TERMINAL, 403 refusal
    // recorded against a sender that is plainly still there, for what is
    // only a transient read failure. `registry-unmeasurable` is the SAME
    // transient, 502-retryable shape check 5 already answers for a
    // listed-but-dropped row; this is its sibling for a listed-and-degraded
    // one.
    const senderIdentity = measuredIdentity(sender);
    if (senderIdentity === null) {
      return refuse(reply, 'registry-unmeasurable', { fromId, toId, kind, subject, runId },
        `registry row for ${fromId} is listed but its identity could not be measured — ` +
          'transient, not a fact about the sender');
    }

    // 6: attribution — fromUuid === $REG/<id>.uuid, non-empty (guaranteed by
    // `measuredIdentity` above — a MEASURED triple member is never the empty
    // string, only a DEGRADED one is, and check 5.5 already refused that).
    if (senderIdentity.uuid !== fromUuid) {
      return refuse(reply, 'stale-uuid', { fromId, fromUuid, toId, kind, subject, runId },
        'fromUuid does not match the registry — stale sender');
    }
    // Overlord W1 other lanes (H10): the Overlord's body sends no mail by this door, run mail included. Unrecorded.
    if (!(await refuseOtherLane(reply, 'peerMail', fromId, otherLaneReads))) return;

    // 6.5: the idempotency key (Overlord wave 164). After attribution, so a key is read only for a sender proven current, and
    // BEFORE checks 7 to 9, so a retry of a mail already accepted answers that mail even where a fresh send would now be
    // refused (a retried peer mail is otherwise check 9's `duplicate`). The verdict is `mailKeyVerdict`'s (L1): `same`
    // answers the original id with `already: true` and queues nothing, `conflict` is refused `key-conflict`, recorded. Every
    // answer to a keyed send echoes `clientKey` (review 2725 F3), so a client can tell a server that ignored the key. No
    // `await` follows this read before the insert below, so no other send can store this key in between; if one ever did,
    // `mail_client_key_once` refuses the insert and the catch around it asks the verdict again (F5), never a 500.
    const keyedRequest = { toId, runId, kind, subject, body: msgBody, artifacts: artifacts as string[], inReplyTo, urgent };
    const answerKeyed = (v: MailKeyVerdict) => v.verdict === 'same'
      ? reply.code(202).send({ ok: true, id: v.id, already: true, clientKey, ...(v.urgent ? { urgent: true } : {}) })
      : v.verdict === 'conflict'
        ? refuse(reply, 'key-conflict', { fromId, fromUuid, toId, kind, subject, runId }, v.detail)
        : null;
    if (clientKey !== null) {
      const answered = answerKeyed(mailKeyVerdict(keyedRequest, coord.mailByClientKey(fromId, clientKey)));
      if (answered !== null) return answered;
    }

    // 7: recipient shape — a literal ROLE ('coordinator' or 'worker'), or an
    // existing registry row. Resolving a role to a concrete session id happens
    // below, after runId (check 8) is known to be real. Same
    // transient-vs-terminal split as check 5, reusing the same
    // `names`/`registry` reads rather than a second round trip.
    //
    // Raw session-id addressing is untouched and stays the ad-hoc lane: a role
    // follows the chair, a session id names a session.
    // The Overlord's identity word is reserved (Overlord W1, the Overlord's timers, question 4), and never asks the registry,
    // whatever row exists. Request ids A (ruling F3, call 1938) lifts it for one sender only: the owner of the open request the
    // mail names, while an Overlord is designated. `requestMailVerdict` decides that and the request rule of every other
    // mail that names one; a refusal is recorded, an unreadable fact is a plain reply (D-2545).
    const toOverlord = toId === OVERLORD_IDENTITY;
    if (!toOverlord && toId !== 'coordinator' && toId !== 'worker' && !registry.some((r) => r.id === toId)) {
      if (names.includes(`${toId}.uuid`)) {
        return refuse(reply, 'registry-unmeasurable', { fromId, fromUuid, toId, kind, subject, runId },
          `registry row for ${toId} is listed but unreadable — transient, not a fact about the recipient`);
      }
      return refuse(reply, 'unknown-recipient', { fromId, fromUuid, toId, kind, subject, runId },
        `no registry row for ${toId}`);
    }
    const asked = toOverlord || requestId !== null ? requestMailVerdict({ toOverlord, requestId,
      request: () => { try { return coord.requestOwner(requestId!); } catch { return 'unmeasured'; } },
      senderOwns: (owner) => { try { return coord.claimsProgramme(fromId, owner, senderIdentity.uuid); } catch { return 'unmeasured'; } },
      designation: () => mailDesignationOf(coord.designationRead()) }) : null;
    if (asked !== null && !asked.ok) {
      return 'refuse' in asked ? refuse(reply, asked.refuse, { fromId, fromUuid, toId, kind, subject, runId }, asked.detail)
        : refuseRoute(reply, asked.reply, { detail: asked.detail });
    }
    const request = asked ?? { ok: true as const, deliverTo: null, stampNews: false, report: false, requestId: null };

    // 8: runId, when given, must name a run that exists. One lookup, reused
    // below for the envelope's program/wave — a second `coord.run(runId)`
    // after this would be the same read twice for no reason.
    const runRead = runId !== null ? coord.run(runId) : null;
    // D-2545. UNREADABLE IS NOT ABSENT, and this is the one place on this route
    // where the difference changes what the sender should do: `unknown-run`
    // says "you named a run that does not exist — fix the id", while this says
    // "the run is there and this box cannot read it — do not retry blindly".
    //
    // NOT through `refuse()`, deliberately: that helper RECORDS a rejection row
    // in the very database that just failed a read, and its `code` parameter is
    // a `MailRejectCode` — admitting a read failure to that vocabulary would
    // put a word on the mail wire for a condition no mail was ever rejected
    // for. A plain 503, recorded nowhere, in the `not-configured` family.
    if (runRead !== null && !runRead.ok) {
      return reply.code(503).send({ ok: false, error: 'run-unreadable', detail: runRead.detail });
    }
    const run = runRead === null ? null : runRead.run;
    if (runId !== null && run === null) {
      return refuse(reply, 'unknown-run', { fromId, fromUuid, toId, kind, subject, runId },
        `no run ${runId}`);
    }

    // Resolving a ROLE. Neither literal is a session id: 'coordinator' resolves
    // to the claimedBy of the run named in runId — with no runId, to the
    // claimedBy of the single active program, UNCHANGED and deliberately so,
    // because that arm is the documented recovery for an already-retired
    // programme. 'worker' resolves to that run's own `sessionId` and REQUIRES a
    // runId: a worker is per run and there is nothing to fall back to.
    // Ambiguous or absent → unknown-recipient, recorded — no guessing: an
    // agent-to-agent message delivered to the wrong session is worse than one
    // refused with a reason.
    // A report to the Overlord is delivered to the bound session the verdict named (the timers' `deliverTo`), the mail row
    // keeping `overlord`; with no session bound, to the role's own identity, where it is held, never typed (call 1938).
    const resolvedToId = request.deliverTo ?? (toId === 'coordinator' ? (runId === null ? coord.soleActiveCoordinator() : coordinatorOfRun(coord, runId))
      : toId === 'worker' ? (runId === null ? null : workerOfRun(coord, runId))
      : toId);
    if (resolvedToId === null) {
      // ONE SHAPE, TWO SENTENCES. The status and code are the coordinator
      // role's exactly — from the server's side an unresolvable role is an
      // unresolvable role — but the detail names which condition, because the
      // sender's remedy differs: send the runId, versus wait for the wave to be
      // dispatched.
      const why = toId !== 'worker'
        ? "the 'coordinator' role has no single claimed active program to resolve to"
        : runId === null
          ? "the 'worker' role needs a runId — a worker is per run, and there is nothing to fall back to"
          : `run ${runId} has no worker`;
      return refuse(reply, 'unknown-recipient', { fromId, fromUuid, toId, kind, subject, runId }, why);
    }

    // 8.5: urgent (mid-turn mail, spec §3.1, plan Task 2.4). The rule is `urgentSenderVerdict`'s (L1), over the facts
    // `CoordStore.urgentVerdict` reads for the RESOLVED recipient: its runs by incarnation, from its registry mark (a
    // listed row this read could not build is unreadable, so `urgent-unmeasured`), the sender's claims, the designation
    // and the pair's outstanding urgent mail. A refusal writes no mail. No `await` follows this read before the insert,
    // so two sends cannot both pass (P4). A keyed retry was answered at 6.5, so it never meets its own outstanding mail.
    let urgentAs: Extract<ReturnType<CoordStore['urgentVerdict']>, { kind: 'allowed' }>['role'] | null = null;
    if (urgent) {
      const row = registry.find((r) => r.id === resolvedToId);
      const mark = row !== undefined ? row.child
        : names.includes(`${resolvedToId}.uuid`) ? { kind: 'unreadable' as const } : { kind: 'none' as const };
      const v = coord.urgentVerdict(fromId, resolvedToId, runId, mark);
      if (v.kind === 'refused') {
        // The rule's refusal word, named as one: the D-5381 scan reads a `.code` argument as a status.
        const { code: refusal, detail } = v;
        return refuse(reply, refusal, { fromId, fromUuid, toId, kind, subject, runId }, detail);
      }
      urgentAs = v.role;
    }

    // 9: peer-mail bounds — `runId === null` ONLY (Build 9b wave 0, D10 hole
    // 2). Run mail is bounded by its run's own lifecycle and stays
    // byte-identical (the dark pin in mail-peer-quota.test.ts). Nothing ever
    // DELETEs from mail/mail_deliveries — "bound the producer, never the
    // record" — so the cap lives here at the door or nowhere.
    //
    // Placed LAST, deliberately bending this route's cheap-before-expensive
    // rule, for two reasons: the pair and the dedupe are keyed on the
    // RESOLVED recipient — the id mail_deliveries.toId actually joins on,
    // which does not exist before check 8 and the role resolution above —
    // and a quota verdict is only ever computed for a sender attribution has
    // already proven current (checks 5.5/6): a stale-uuid request keeps
    // getting its own 403, never a 429 charged against the id it presented.
    //
    // 'duplicate' first: the most specific refusal — "your message is
    // already queued" tells the caller not to resend at all, where
    // 'peer-quota' invites a retry later.
    // The decision, its order and its sentences are `peerMailVerdict`'s (L1, `coord/peerBound.ts`, #2726); this
    // block reads the facts and acts. An invited reply (a kind `answer` whose `inReplyTo` names a delivery to its
    // sender, of a mail from its recipient, not yet answered) is admitted outside every arm, and the insert below
    // records which mail it answers, so it holds no slot and the mail buys no second one.
    let answersMail: number | null = null;
    const now = Date.now();
    // A report to the Overlord meets the reports' quota in place of the peer bound, whether or not it names a run (RI8).
    if (request.report) {
      const v = reportMailVerdict({ fromId, hourAts: coord.reportAtsInLastHour(fromId, now), now });
      if (v.verdict === 'peer-quota') return refuse(reply, v.verdict, { fromId, fromUuid, toId, kind, subject, runId }, v.detail, { retry: v.retry });
    } else if (runId === null) {
      const v = peerMailVerdict({
        fromId, toId: resolvedToId, kind, inReplyTo,
        invitation: inReplyTo === null ? null : coord.invitation(inReplyTo),
        duplicate: coord.hasOutstandingPeerDuplicate(fromId, resolvedToId, subject),
        outstanding: coord.outstandingPeerCount(fromId, resolvedToId),
        hourAts: coord.peerMailAtsInLastHour(fromId, now),
        now,
      });
      if (v.verdict === 'invited') answersMail = v.answersMail;
      else if (v.verdict !== 'bounded') {
        return refuse(reply, v.verdict, { fromId, fromUuid, toId, kind, subject, runId }, v.detail,
          v.verdict === 'peer-quota' ? { retry: v.retry } : {});
      }
    }

    // One tx: insert the mail row, insert the delivery row (so its own id
    // exists), render the envelope AGAINST THE DELIVERY ID (not the mail id
    // — fix-round finding 5 / D-41: `envelope.ts`'s `ack:` line is the only
    // ack instruction the recipient ever sees, and the ack route resolves
    // its `:id` param against `mail_deliveries`, a SEPARATE `AUTOINCREMENT`
    // sequence from `mail` — the two only happen to walk together while
    // every mail resolves to exactly one delivery), then land the real
    // envelope with `setDeliveryEnvelope`. `renderEnvelope` still runs
    // exactly ONCE, here, at queue time — spec:176-177's "verbatim, never
    // re-rendered"; `setDeliveryEnvelope` is the second half of the same
    // INSERT, not a second render.
    const artifactPaths = artifacts as string[];
    // The request's line of news is the subject, masked by the product's one masker before the transaction (RI5).
    const news = request.stampNews ? (deps.masker ?? SHAPE_ONLY_MASKER).maskText(subject) : null;
    let id: number;
    try {
      ({ id } = tx(coord.db, () => {
        const inserted = coord.insertMail({ fromId, fromUuid, toId, runId, kind, subject, body: msgBody,
          artifacts: artifactPaths, answersMail, clientKey, inReplyTo, urgentAs, requestId: request.requestId });
        if (news !== null) stampRequestNewsInTx(coord.db, request.requestId!, news, now);
        const delivery = coord.queueDelivery(inserted.id, resolvedToId, '');
        const envelope = renderEnvelope({
          id: delivery.id, fromId, toId: resolvedToId, runId,
          program: run?.program ?? null, wave: run?.wave ?? null, waveOf: run?.waveOf ?? null,
          kind, subject, body: msgBody, artifacts: artifactPaths,
        });
        const stamped = coord.setDeliveryEnvelope(delivery.id, envelope);
        // Structurally impossible inside this transaction — the row was inserted
        // six lines up and nothing else can see it. THROWN rather than ignored
        // because `tx` rolls back on throw and rethrows: if the impossible
        // happens, the whole mail is withdrawn rather than accepted with the
        // placeholder envelope, which carries no `ack:` line and so names no
        // delivery id for any recipient to ack against.
        if (!stamped.ok) throw new Error(`delivery ${delivery.id} unstampable: ${stamped.why}`);
        return inserted;
      }));
    } catch (e) {
      // Review 2725 F5: the insert met `mail_client_key_once`, so another send stored this key after check 6.5 read it. The
      // transaction rolled back; read the stored mail and answer as 6.5 would have. Any other error, or a clash the re-read
      // cannot explain, is thrown as before.
      if (clientKey === null || !isMailClientKeyClash(e)) throw e;
      const answered = answerKeyed(mailKeyVerdict(keyedRequest, coord.mailByClientKey(fromId, clientKey)));
      if (answered !== null) return answered;
      throw e;
    }

    // 202, not 200: the server has ACCEPTED the message, not delivered it —
    // the delivery lane is minutes away by design (MAIL_SWEEP_MS, Task 8). A keyed send echoes its key (F3).
    // An urgent mail echoes `urgent: true` (mid-turn mail, Task 2.4): absence is "not urgent", and an older server never
    // echoes it, so a client can tell a server that ignored the field.
    if (urgentAs !== null) return reply.code(202).send({ ok: true, id, ...(clientKey === null ? {} : { clientKey }), urgent: true });
    return reply.code(202).send(clientKey === null ? { ok: true, id } : { ok: true, id, clientKey });
  });

  /**
   * `POST /api/mail/:id/ack` — checks 1, 5 and 6 unchanged, then one more:
   * the delivery must be addressed to the ACKING session. A session acking
   * someone else's mail (or a delivery id that names no row at all) is
   * `unknown-recipient` — the same code, because from the server's side that
   * is exactly what it is: this is not a delivery to you.
   *
   * A second ack of an already-acked delivery is not an error — `markAcked` is
   * idempotent — but neither is it a second ack (`already: true`, `parked:
   * false`). A PARKED delivery is a THIRD answer again (`parked: true`, with
   * the park's own `lastError`): the ack landed on nothing, and a worker that
   * treats `already` as confirmation would act on an abandoned brief.
   */
  app.post('/api/mail/:id/ack', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const coord = deps.coord;

    // Same gate, same reasoning: see the ingress route above (fix-round
    // finding 3/5) — `/api/mail/:id/ack` has no legacy caller either, and
    // (fix-round finding 3 / D-39) no unconfigured-token pass-through either.
    const verdict = checkMailToken(deps.mailToken ?? null, req.headers[MAIL_TOKEN_HEADER], 'POST /api/mail/:id/ack');
    if (verdict !== 'ok') {
      const detail = verdict === 'legacy'
        ? 'no box token presented — /api/mail/:id/ack grants no legacy tolerance'
        : verdict === 'unconfigured'
          ? 'no box token is configured on this server — /api/mail/:id/ack fails shut on an ' +
            'unconfigured token, it does not fail open (fix-round finding 3)'
          : 'wrong box token';
      return refuse(reply, 'unauthenticated', {}, detail);
    }

    const body = (req.body ?? {}) as { fromId?: unknown; fromUuid?: unknown };
    if (typeof body.fromId !== 'string' || typeof body.fromUuid !== 'string') {
      return refuse(reply, 'bad-kind', {}, 'fromId/fromUuid must both be strings');
    }
    const { fromId, fromUuid } = body;

    // Same transient-vs-terminal split as the ingress route's checks 5/6
    // (fix-round finding 1 / D-37): `io.readdir` failing outright is not
    // evidence the acking session does not exist — the cost here is lower
    // (a replay just retries the ack next sweep) but a recorded, permanent
    // `unknown-sender` would be equally false. One read (D-5863), as the
    // ingress route's: `names` and `records` come from the same listing.
    // [registry-refused:refuses] a refused row is in `names`, never in `records`: the ladder reads it as unmeasurable.
    const reg = await readRegistryMeasured(deps.io, deps.cfg);
    if (!reg.listed) {
      return refuse(reply, 'registry-unmeasurable', { fromId },
        'the registry directory could not be listed — transient, not a fact about the sender');
    }
    const { names, records: registry } = reg;
    const sender = registry.find((r) => r.id === fromId);
    if (!sender) {
      if (names.includes(`${fromId}.uuid`)) {
        return refuse(reply, 'registry-unmeasurable', { fromId },
          `registry row for ${fromId} is listed but unreadable — transient, not a fact about the sender`);
      }
      return refuse(reply, 'unknown-sender', { fromId }, `no registry row for ${fromId}`);
    }
    // 5.5: same gate the ingress route carries — see its own comment.
    const senderIdentity = measuredIdentity(sender);
    if (senderIdentity === null) {
      return refuse(reply, 'registry-unmeasurable', { fromId },
        `registry row for ${fromId} is listed but its identity could not be measured — ` +
          'transient, not a fact about the sender');
    }
    if (senderIdentity.uuid !== fromUuid) {
      return refuse(reply, 'stale-uuid', { fromId, fromUuid },
        'fromUuid does not match the registry — stale sender');
    }

    const { id: idParam } = req.params as { id: string };
    const id = parseCanonicalPositiveSafeInteger(idParam);
    if (id === null) {
      return refuse(reply, 'bad-kind', { fromId, fromUuid }, 'bad delivery id');
    }

    const delivery = coord.delivery(id);
    if (!delivery || delivery.toId !== fromId) {
      return refuse(reply, 'unknown-recipient', { fromId, fromUuid },
        'this delivery is not addressed to you');
    }

    const acked = coord.markAcked(id, Date.now());
    // A session's own ack of an operator-message nudge settles that message as the lane's ack does (Overlord W1 private store B).
    if (acked.ok) settleAckedOperatorNudge({ coord, operatorModel: deps.operatorModel, now: Date.now(), warn: (l) => console.warn(l) }, delivery.mailId);
    // Mid-turn mail (plan Task 4.4): a landed ack kicks the mailhold projection (`index.ts` composes the watcher's
    // `kick('mailHold')`), so a released hold's marker clears at the next tick. After the commit, never awaited, and a
    // kick that throws never changes the answer. A refused, parked or repeated ack kicks nothing.
    if (acked.ok) {
      try { deps.onMailAcked?.(); } catch (e) {
        console.warn(`ccrc-server: the ack's mailhold kick threw: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (acked.ok) {
      return reply.code(200).send({ ok: true, already: false, parked: false, state: acked.state });
    }
    if (acked.why === 'parked') {
      // The third answer. 200, because the REQUEST was well-formed, addressed
      // to this session and authenticated — nothing was rejected; what the
      // caller needs to know is that its ack landed on nothing. `already` keeps
      // its old value so a client that reads only that field behaves exactly as
      // before; `parked` is the POSITIVE marker, present in both directions, so
      // its absence means "this server does not know", never "not parked".
      return reply.code(200).send({ ok: true, already: true, parked: true,
                                    state: acked.state, lastError: acked.lastError });
    }
    if (acked.why === 'already-acked') {
      return reply.code(200).send({ ok: true, already: true, parked: false, state: acked.state });
    }
    // `'absent'` — unreachable from here: `coord.delivery(id)` above already
    // 404s an id that names no row, and nothing in this tree deletes one. Total
    // rather than dropped, and it answers with the SAME code that pre-check
    // does, because from the server's side that is what it is.
    return refuse(reply, 'unknown-recipient', { fromId, fromUuid },
      'this delivery is not addressed to you');
  });

  /**
   * `GET /api/mail?to=<id>` OR `GET /api/mail?program=<slug>` (cross-repo
   * programmes wave 1, Task 7) — EXACTLY ONE of `to`/`program` is required;
   * both or neither is a 400 (D-2057). `to` is a MAILBOX (what one session
   * was actually sent); `program` is a THREAD (what one programme has said,
   * joined on `mail.runId` → `runs.program` — a mail with no `runId` matches
   * neither and appears only under `to`). `all`/`limit` apply to either arm
   * identically, below.
   *
   * (fix, review findings 1/15: this route fell in
   * the seam between the two Build 7 plans, each naming the other as its
   * author — PR I's own D-9 pointed at PR J for `POST /api/runs/:id/advance`
   * and PR J's own "Interfaces assumed from PR I" contract item 6 pointed
   * back here for THIS route; neither shipped it). A session's own
   * outstanding mail — `MailStrip`'s read route, the one PR J's own plan
   * names and this build otherwise has no way to answer: the delivery lane
   * only ever WRITES the recipient's mail (`sweepMail`'s injected envelope),
   * it never lets anything READ the row back. Token-gated the same as the
   * other coordinator routes (contract item 6): unlike the ingress and ack
   * routes, this is a read with no attribution to check — the box token
   * alone is the gate.
   *
   * Default state predicate (fix, review findings 4/21): this docstring has
   * called it "outstanding mail" since it was written, but until now the
   * query underneath was `mailForRecipient` — full history, every state,
   * `queued`/`delivered`/`acked`/`rejected` alike, with no state predicate at
   * all. `wave-lifecycle.md:83` tells the coordinator "to see what is
   * outstanding" this is the call to make; a coordinator that took that
   * literally got back every delivery it had already acked and acted on too,
   * indistinguishable from new work. `outstandingMailFor` (`queued`/
   * `delivered`, plus a delivery the lane gave up retrying before anyone
   * ever acted on it — `OUTSTANDING_OR_ABANDONED_SQL`, fix, review finding
   * 2) is the definition this build already gave `MailStrip`'s own frame
   * (`store.ts`) — this route now answers with the SAME definition by
   * default, so there is exactly one meaning of "outstanding" in the tree.
   * `?all=1` opts back into the unfiltered
   * history read for a caller that genuinely wants it (a debugging session,
   * an operator inspecting `/mail`) — `mailForRecipient` is not deleted, only
   * no longer the default a doc calls "outstanding".
   *
   * Each row's `id` is the MAIL id, not the delivery id (blocking review
   * finding, re-opened D-41) — use `deliveryId` (`store.ts`'s
   * `MAIL_ROW_COLUMNS`) for `GET /api/mail/:id` and `POST /api/mail/:id/ack`
   * immediately below, both of which key on `mail_deliveries.id`. The
   * reference nudge (`renderMailNudge`, `coord/envelope.ts`) that points a
   * worker at this route tells it exactly that.
   */
  app.get('/api/mail', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    if (!requireMailToken(req, reply, 'GET /api/mail')) return;
    const coord = deps.coord;

    const q = req.query as { to?: unknown; program?: unknown; limit?: unknown; all?: unknown };
    const to = typeof q.to === 'string' && q.to.trim() !== '' ? q.to : null;
    // TRIMMED, because the write side is: `POST /api/runs` shapes the slug
    // (which trims) before storing it, so binding the raw query value here made
    // `?program=build4%20` test non-empty, bind `'build4 '`, and match nothing —
    // an empty thread that looks like a programme with no mail rather than a
    // typo. NOT `shapeProgramSlug`: this is a READ, and persisted programmes
    // predating that grammar legitimately contain dots.
    const program = typeof q.program === 'string' && q.program.trim() !== ''
      ? q.program.trim() : null;
    // EXACTLY ONE, and neither is a default for the other: `to` is a MAILBOX
    // (what one session was actually sent) and `program` is a THREAD (what one
    // programme has said), and a request that named both would be asking two
    // different questions in one call. Neither is still a bad request, exactly
    // as it was before `program` existed.
    if ((to === null) === (program === null)) {
      return reply.code(400).send({ ok: false, error: 'bad-request' });
    }
    const limit = typeof q.limit === 'string' ? Number(q.limit) : undefined;
    const all = q.all === '1' || q.all === 'true';
    const mail = program !== null
      ? coord.mailForProgram(program, { limit, all })
      : all ? coord.mailForRecipient(to!, limit) : coord.outstandingMailFor(to!, limit);
    // Session-derived text, masked before it leaves (D-5513, accounts plan Task A10).
    return reply.code(200).send({ ok: true, mail: (deps.masker ?? SHAPE_ONLY_MASKER).maskDeep(mail) });
  });

  /**
   * `GET /api/mail/inbox?fromId=<id>&fromUuid=<uuid>` (mail inbox, spec §3.3; D-6778) — the caller's own unacked
   * mail, rendered, oldest first, one page. The client prints each entry and acks it by `POST /api/mail/:id/ack`;
   * this route acks nothing and writes nothing (no state, no attempt count, no stamp).
   *
   * Gates: the box token, then `requireAttribution` (the check `approvals show` and `asks list` use), so the
   * pair is re-measured against the registry and nobody reads another session's mail.
   *
   * REFUSALS ARE NOT RECORDED (D-6779). Every refusal here goes through `requireMailToken`, `requireAttribution`
   * or `refuseRoute`, never the ingress's recording `refuse`: `mail_rejections` is the record of mail that was
   * refused, and a refused read refuses no mail. A stale uuid is also what a session sees for a few seconds after
   * every `/clear`, so recording it would add a row per nudge and say nothing.
   *
   * Registered BEFORE `GET /api/mail/:id`; Fastify matches a static segment before a parameter either way.
   */
  app.get('/api/mail/inbox', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    if (!requireMailToken(req, reply, 'GET /api/mail/inbox')) return;
    const coord = deps.coord;

    const q = req.query as { fromId?: unknown; fromUuid?: unknown };
    if (typeof q.fromId !== 'string' || typeof q.fromUuid !== 'string') {
      return refuseRoute(reply, 'bad-kind', { detail: 'fromId and fromUuid are required strings' });
    }
    const fromId = q.fromId;
    if (!(await requireAttribution(reply, fromId, q.fromUuid, 'fromUuid'))) return;

    const masker = deps.masker ?? SHAPE_ONLY_MASKER;
    // Request ids B (RI13): the same quote as the fetch's, read as the attributed recipient, for the page's rows only (F1).
    const reads = quoteReadsFor(coord, (mid) => (deps.operatorModel === undefined ? NO_PRIVATE_STORE
      : deps.operatorModel.quotedMessage(mid, { at: deps.time.clock.wall(), caller: 'recipient' })));
    const entries = coord.inboxFor(fromId).map((r) => ({ deliveryId: r.deliveryId, row: r, text: masker.maskDeep(renderInboxEntry(r.deliveryId, r.envelope)) }));
    const { page, remaining } = quotedInboxPage(entries, reads, MAIL_INBOX_PAGE_MAX_BYTES, masker);
    return reply.code(200).send({ ok: true, deliveries: page, remaining, abandoned: coord.abandonedCount(fromId) });
  });

  /**
   * `GET /api/mail/:id` (robust-mail-delivery spec §1.2) — the body channel
   * the reference nudge (`coord/envelope.ts`'s `renderMailNudge`) points a
   * worker at instead of typing the envelope into its pane. Serves the
   * STORED envelope verbatim (`coord.deliveryEnvelope`) — `renderEnvelope` is
   * not called here and must never be: spec:176-177's "verbatim, never
   * re-rendered" applies to every reader, not only the delivery lane that
   * originally queued it.
   *
   * Token-only, matching `GET /api/mail?to=`'s own convention immediately
   * above: this is a read with no attribution to check, so the box token
   * alone is the gate — there is no sender identity to verify the way the
   * ingress and ack routes do.
   *
   * A distinct path from `POST /api/mail/:id/ack` (`:id` vs `:id/ack`) —
   * Fastify's router disambiguates on the literal `/ack` suffix, so there is
   * no ordering hazard between the two route registrations.
   */
  // Request ids B (RI12): mail from the Overlord's role is served only to its recipient's pane or to a signed-in console
  // (`mailFetchVerdict`), with its quote rendered beside the envelope (`quoteFor`); every other mail keeps its token-only answers.
  app.get('/api/mail/:id', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const coord = deps.coord;
    const { id: idParam } = req.params as { id: string };
    const id = parseCanonicalPositiveSafeInteger(idParam);
    const serve = (row: NonNullable<ReturnType<CoordStore['deliveryEnvelope']>>, quoted: 'operator' | 'recipient' | null) => {
      const attested = quoted === null ? undefined : quoteFor(row, quoteReadsFor(coord, (mid) => (deps.operatorModel === undefined
        ? NO_PRIVATE_STORE : deps.operatorModel.quotedMessage(mid, { at: deps.time.clock.wall(), caller: quoted }))));
      return reply.code(200).send({ ok: true, id: row.id, toId: row.toId, state: row.state,
        envelope: (deps.masker ?? SHAPE_ONLY_MASKER).maskDeep(row.envelope),   // masked before it leaves (D-5513)
        ...(attested === undefined ? {} : { attested: (deps.masker ?? SHAPE_ONLY_MASKER).maskDeep(attested) }) });
    };
    // The console arm first, needing no token: only mail under the recipient rule; any other answer falls to the token below.
    const signedIn = deps.cfg.authEnabled && sessionAuth(req).reason === 'session';
    const seen = signedIn && id !== null ? coord.deliveryEnvelope(id) : null;
    if (seen && 'serve' in mailFetchVerdict(seen, { console: true, token: false, pair: 'absent' })) return serve(seen, 'operator');
    if (!requireMailToken(req, reply, 'GET /api/mail/:id')) return;

    if (id === null) return reply.code(400).send({ ok: false, error: 'bad-request' });
    const row = coord.deliveryEnvelope(id);
    if (!row) return reply.code(404).send({ ok: false, error: 'not-found' });
    const q = req.query as { fromId?: unknown; fromUuid?: unknown };
    const pair = typeof q.fromId === 'string' && typeof q.fromUuid === 'string' ? { fromId: q.fromId, fromUuid: q.fromUuid } : 'absent';
    if (isRecipientOnlyMail(row.mailFromId) && pair !== 'absent' && !(await requireAttribution(reply, pair.fromId, pair.fromUuid, 'fromUuid'))) return;
    const v = mailFetchVerdict(row, { console: signedIn, token: true, pair });
    // `unauthenticated` cannot come back here (the token was proved above); it still answers its own 401 rather than hang (A3).
    if ('refuse' in v) return refuseRoute(reply, v.refuse, { detail: v.refuse === 'unauthenticated' ? 'no box token presented' : MAIL_FETCH_DETAIL[v.refuse] });
    return serve(row, v.serve === 'as-before' ? null : v.via === 'console' ? 'operator' : 'recipient');
  });

  // ── runs (Task 9) ──────────────────────────────────────────────────────
  //
  // spec:192-198: "It acts through the server's HTTP API, not raw ccd… One
  // chokepoint means caps are ENFORCED, every act is RECORDED on the run, and
  // the PWA sees everything." Four routes (dispatch/close's sibling
  // `POST /api/runs/:id/advance` joins them below, closing review finding 1),
  // ZERO NEW CCD VERBS — every argv below is one of the five already granted
  // (`agent/src/whitelist.ts:323-349`): `wsAdd`/`ensure` are dispatch,
  // `wsHold` is the claim, `wsRelease` the close, `wsArchive` the one
  // explicit-abandon escape hatch.
  //
  // TOKEN-GATED (fix, review findings 3/10/27 — reversing this file's earlier
  // "UNAUTHENTICATED, deliberately" stance): these routes drive `ccd ws-add`,
  // inject `/clear` into a live worker's pane, and run `ws-release`/
  // `ws-archive` on a held workspace — strictly more dangerous fleet acts
  // than `POST /api/mail`'s own insert-a-row, which required the box token
  // all along. PR J's own "Interfaces assumed from PR I" contract item 6
  // states plainly that ALL SIX coordinator write routes are authenticated by
  // the box token; leaving three of them open while the mail pair fails shut
  // on even an UNCONFIGURED token was the asymmetry review finding 3 named:
  // "the box token authenticates a mail row; ccd ws-add, an injected /clear
  // and ws-release/ws-archive do not." The `/api/sessions/*` precedent this
  // file's comment used to cite is real but does not extend the exemption:
  // that surface predates the box token entirely and spec's operator ruling
  // (§4) is what closed the anonymous box->server ingress THIS build adds —
  // reopening three routes of it because a DIFFERENT, older surface is also
  // open is the redesign, not gating them.

  /** D-5298's `sessionMark` fact for the open route's `notAChild` gate: what
   *  the registry says `sessionId` is, through `readSessionRecord` (the one
   *  reader of `$REG/<id>.child`, `registry.ts`). See `SessionMarkRead` for
   *  why `deferred` is left to rule 3's child gate, which re-reads. */
  const sessionMarkOf = async (sessionId: string): Promise<SessionMarkRead> => {
    const read = await readSessionRecord(deps.io, deps.cfg, sessionId);
    if (read.kind === 'found') {
      const k = read.record.child.kind;
      return k === 'child' ? { kind: 'child' } : k === 'none' ? { kind: 'root' } : { kind: 'deferred' };
    }
    // `bad-id` (path identity, spec §2.3) is unmeasured, never absent, so it is
    // left to rule 3's child gate like `unlistable`. The open gate's `sessionId`
    // check already refuses such an id before this read.
    if (read.kind === 'unlistable' || read.kind === 'bad-id') return { kind: 'deferred' };
    // `absent` (no `.uuid` listed, or a twice-observed retirement) and
    // `unmeasurable` (a listed row that could not be built, D-1145) both reach
    // this re-listing, which still splits them by hand: only the first is
    // row-less; a listed `.child` is the child gate's `spent-unmeasured`.
    const names = await deps.io.readdir(deps.cfg.registryDir);
    if (names === null || names.includes(`${sessionId}.child`)) return { kind: 'deferred' };
    return names.includes(`${sessionId}.uuid`) ? { kind: 'unbuilt' } : { kind: 'absent' };
  };

  /** A refusal `openRunPreconditions` decided (D-5384), answered through the
   *  route refusal helpers with exactly the body the inline sends wrote; the
   *  `gate` is the order table's, never sent. */
  const sendOpenRunRefusal = (reply: FastifyReply, r: OpenRunRefusal): FastifyReply => {
    if ('refused' in r) {
      return refuseRun(reply, r.refused, {
        ...(r.by !== undefined ? { by: r.by } : {}), ...(r.detail !== undefined ? { detail: r.detail } : {}),
      });
    }
    return refuseRoute(reply, r.error, r.detail !== undefined ? { detail: r.detail } : {});
  };

  // The backfill is RECORDED, not merely done — and the legacy acceptance
  // was too, while the constant was `true`, which is what let the flip be
  // dated from `run_events` at all (it was ruled early instead, D-2867; the
  // trail is in `docs/superpowers/programs/home-project-flip.md`).
  // `recordRunEvent` writes `fromState === toState`, so the notify lane
  // skips it and no push impersonates a transition.
  const recordHomeVerdict = (coord: CoordStore, verdict: HomeProjectVerdict, programSlug: string, runId: number): void => {
    if (verdict.kind === 'backfill') {
      tx(coord.db, () => {
        coord.setProgramHome(programSlug, verdict.home);
        coord.recordRunEvent(runId, 'coordinator', 'home-project-backfilled');
      });
    }
    if (verdict.kind === 'legacy') {
      coord.recordRunEvent(runId, 'coordinator', 'legacy-home-project');
    }
  };

  // `sessionId` names an existing workspace (wave N>=2, reclaiming what
  // wave 1 held): place the external hold FIRST, then commit every related
  // database write as one unit (D-2350, D-2505). `setSession` funnels into
  // transaction-free `bindSession`, which on a RE-bind re-issues the
  // predecessor's outstanding worker mail to the heir and parks the
  // predecessor's rows. Keeping the transaction here avoids nesting at the
  // dispatch caller while ensuring a late event failure rolls all of those
  // writes back. A refused hold (501/502) still changes no database fact. The
  // dispatch route later reads `run.sessionId` back to choose `ensure`
  // over `ws-add` (deviation D-1; `CoordStore.setSession` is D-45).
  //
  // A re-bind is RECORDED on the run's own trail, naming both occupants and
  // how many deliveries moved (D-2351; store-2): `openRun`'s dup arm keys on
  // (program, wave, waveOf, claimedBy, planned) and not on `sessionId`, so
  // a retried open naming a different session reaches this line with a
  // predecessor — a live path, not a store-test-only one — and an occupant
  // change must be attributable like every other run write.
  //
  // The refusal it answers, or null once the hold is placed and the bind committed.
  const holdAndBindSession = async (
    coord: CoordStore, reply: FastifyReply, opened: { id: number; holdReason: string }, sessionId: string,
  ): Promise<FastifyReply | null> => {
    const argv = CCD_ARGV.wsHold(
      sessionId, opened.holdReason,
      sweepDec(deps.fleetState, `run:${opened.id} open`),
    );
    if (!ccdCan(deps.fleetState, 'wsHold')) return refuseRoute(reply, 'unsupported');  // D-5384
    const res = await deps.runCcd(argv);
    if (!res.ok) return reply.code(502).send({ ok: false, stderr: res.stderr });
    tx(coord.db, () => {
      const predecessor = workerOfRun(coord, opened.id);
      const bound = coord.setSession(opened.id, sessionId);
      if (bound.rebound) {
        // `bindSession` reports a rebound only when its pre-read found a
        // non-null predecessor distinct from `sessionId`; keep that invariant
        // visible rather than interpolating the impossible `null` silently.
        if (predecessor === null) throw new Error('rebound reported without a predecessor');
        coord.recordRunEvent(opened.id, 'coordinator',
          'session-rebound' + `: ${predecessor} -> ${sessionId}, ${bound.reissued} re-issued`);
      }
    });
    return null;
  };

  /**
   * Open a run.
   *
   * THE LEDGER IS NOT WRITTEN HERE, AND IT IS NOT READ HERE. Opening a run
   * expects the coordinator to have committed `docs/superpowers/programs/
   * <slug>.md` in the project's own repo — that is what a fresh session, and a
   * human reviewing a handoff, read to learn where the program stands
   * (`docs/superpowers/programs/TEMPLATE.md:5-9`). The server cannot verify it
   * and deliberately does not try: the ledger is prose for humans and PARSED BY
   * NOTHING (spec:93-95, spec:246-248). What it CAN do is name the path in the
   * response, so a coordinator that forgot has been told once, in the place it
   * would notice.
   *
   * The two records are joined by the program slug and neither is derived from
   * the other. If the database is lost, the ledger plus the registry plus
   * `.prhistory` are what rebuild the runs (spec:82-85, and
   * `CoordStore.reconstruct` with its drill).
   */
  app.post('/api/runs', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    if (!requireMailToken(req, reply, 'POST /api/runs')) return;
    const coord = deps.coord;

    return coordMutex.run(async () => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    // THE PRECONDITIONS ARE DECIDED IN L1 (D-5384, audit ticket ARCH-21):
    // `coord/openRun.ts`'s `openRunPreconditions` runs every precondition —
    // the body shape, path identity's three id checks (spec §2.3), the review
    // arm (D-2799), the slug and home shaping (D-2349), D-5298's attribution
    // and registry gates, F1's `project-mismatch`, F2's home verdict and §12's
    // `claimant-is-a-worker` — in its gate table's order, before any row
    // exists, so a refusal leaves no `planned` orphan and places no hold.
    // Every read it makes is handed in here, called only by the gate that
    // needs it. This route answers its refusal and acts on its plan; it
    // decides none of it.
    const pre = await openRunPreconditions({
      body, legacyAccepted: HOME_PROJECT_LEGACY_ACCEPTED,
      reviewed: (id) => { const r = coord.run(id); return r.ok ? r : { ok: false, detail: r.detail }; },
      sessionProject: (s) => coord.sessionProject(s),
      // `known` is measured apart from `stored`: `programHome` answers null for
      // two conditions the verdict handles differently (design §3 F2).
      programKnown: (slug) => coord.programs().some((p) => p.slug === slug),
      programHome: (slug) => coord.programHome(slug),
      openClaimantsOf: (s) => coord.bindingsOf(s).claimants(),
      // D-5298 (coordinator-first Task 11b, spec §6.4): the three registry
      // facts, each read only by the gate that needs it. The switch-over reads
      // this box's role (as `config.ts`'s `deriveRole` decided it), its own
      // build stamp, and the fleet host's last `ready` stamp.
      fleetCarriesAttribution: fleetCarriesRunsAttribution(
        deps.cfg.role, deps.build ?? null, deps.fleetState?.build ?? null),
      attribute: (who, uuid) => attributionVerdict(deps.io, deps.cfg, who, uuid, 'claimedByUuid'),
      claimantListed: async (who) => {
        const names = await deps.io.readdir(deps.cfg.registryDir);
        if (names === null) {
          return { ok: false, error: 'registry-unmeasurable',
            detail: 'the registry directory could not be listed, so the claimant could not be checked' };
        }
        return names.includes(`${who}.uuid`) ? { ok: true } : { ok: false, error: 'unknown-sender', detail: `no registry row for ${who}` };
      },
      // MEASURED, through `fieldMeasured` — never `SessionRecord.project`,
      // whose `project ?? id` collapsing default (`registry.ts`'s
      // `buildRecord`) would otherwise answer as if it were a measurement
      // (D-2342, the same reason `dispatch.ts`'s `project-mismatch` rung reads
      // `.project` this way). Never `sessionProject`, which reads the runs
      // table and so answers only for a session that has been a worker.
      otherLaneReads,
      claimantProject: async (who) => {
        const r = await fieldMeasured(deps.io, deps.cfg.registryDir, who, 'project');
        if (!r.ok) return r.reason === 'absent' ? { kind: 'none' } : { kind: 'unreadable' };
        return r.content === '' ? { kind: 'none' } : { kind: 'measured', project: r.content };
      },
      sessionMark: (s) => sessionMarkOf(s),
      // D-8181: the plan facts (`planGate`), read through the plan port, or over the coord handle where a build has none.
      plan: (slug) => planFactsOf(deps.plan ?? planStorePort(coord.db), coord, slug, String(body.claimedBy)),
      requestOwner: (id) => { try { return coord.requestOwner(id); } catch { return 'unmeasured'; } },
      openOwnership: (p, by, uuid) => { try { return coord.openRunOwnershipAdmits(p, by, uuid) ? 'admits' : 'refuses'; } catch { return 'unmeasured'; } },
    });
    // Programme limits (spec 2026-12-07 §2.4): a limit the open breaks is recorded, refused (`on`) or not (`shadow`).
    for (const w of pre.would ?? []) coord.recordLimitWould({ ...w, at: Date.now() });
    if (!pre.ok) return sendOpenRunRefusal(reply, pre.refusal);
    const { open, home: homeVerdict } = pre;
    const { sessionId, claimedBy } = open;

    // Rule 3 (child-reclamation spec §5.4): a CHILD whose branch has had a PR
    // may not take another run. HERE, for F1's reason: a refusal must leave no
    // `planned` orphan and place no hold, so it runs before `openRun` and the
    // hold below. After every DB-only refusal above, because this is the
    // handler's first awaited read of the registry and, for a child with no PR
    // on record, a live `pr-state` round trip — a cheaper refusal is never
    // kept waiting behind it. It runs inside `coordMutex`, which is the cost:
    // at most `pr-state`'s 25 s budget, and only for a CHILD with no PR on
    // record — a workspace with no marker costs one registry read. The two
    // codes are spelled here, not forwarded from the verdict: `mail-routes.
    // test.ts` requires every `RunRefuseCode` to be quoted in this directory.
    // Its refusals, like the decider's, answer through `refuseRun` (D-5384).
    const gate = sessionId === undefined ? null : await childBindGate(deps, coord, sessionId);
    if (gate !== null && !gate.ok) {
      return gate.code === 'workspace-spent'
        ? refuseRun(reply, 'workspace-spent', { pr: gate.pr })
        : refuseRun(reply, 'spent-unmeasured', { detail: gate.detail });
    }

    // The coordinator's project, from the REGISTRY, MEASURED (D-2342) — read
    // ONCE, by the decider's `claimantProject` gate (D-5298), which refuses a
    // claimant whose project is absent, empty or unreadable (since D-5523 it is
    // no longer compared with the run's or the home's). So an admitted open always carries a measured stamp; the stamp is still
    // written once and never backfilled.
    const coordProject = open.coordProject;

    // `openRun` refuses a second coordinator (spec:291-292) rather than
    // arbitrating — the run is NOT opened, nothing else below runs. It is
    // also now IDEMPOTENT for a retry naming the same (program, wave,
    // claimedBy) against an existing `planned` row (fix, review findings
    // 19/32) — see its own docstring.
    const opened = coord.openRun({ program: open.program, title: open.title, project: open.project,
      wave: open.wave, waveOf: open.waveOf, claimedBy,
      kind: open.kind, reviews: open.reviews,
      ...(open.homeProject !== undefined ? { homeProject: open.homeProject } : {}),
      ...(open.programmeTitle !== undefined ? { programmeTitle: open.programmeTitle } : {}),
      coordProject, unattributed: open.unattributed, claimedByUuid: open.claimedByUuid, ticket: open.ticket, requestId: open.requestId });
    if ('kind' in opened) {
      return reply.code(opened.kind === 'hold-oversize' ? 413 : 400).send({
        ok: false,
        error: opened.kind,
        ...('limit' in opened ? { limit: opened.limit } : {}),
        detail: opened.detail,
      });
    }
    // Overlord W2, request ids A (review 4246 F1): the request checked inside the open's transaction, answered as the gate answers it.
    if ('error' in opened) return refuseRoute(reply, opened.error, { detail: opened.detail });
    if ('refused' in opened && opened.refused === 'cap-review-rounds') {
      // D-6795: the refusal carries the structured ask, and the operator is told ONCE per work run: the store's insert
      // is the once-only writer (`raiseReviewCapAsk`), so a repeated refusal or a restart raises nothing more.
      const work = open.reviews!;
      const ask = await composeReviewCapAsk(coord, deps.io, work, Number(opened.by));
      if (coord.raiseReviewCapAsk(work, Date.now())) {
        const n = reviewCapNotice(ask);
        notice({ kind: 'run', sessionId: '', title: n.title, body: n.body, runId: work }, 'push',
          { tag: `review-cap-${work}`, degraded: 'ask recorded, feed archive degraded' });
      }
      return refuseRun(reply, 'cap-review-rounds', { by: opened.by, ask });
    }
    if ('refused' in opened) return refuseRun(reply, opened.refused, { by: opened.by });

    recordHomeVerdict(coord, homeVerdict, open.program, opened.id);
    if (sessionId !== undefined) {
      const held = await holdAndBindSession(coord, reply, opened, sessionId);
      if (held !== null) return held;
    }
    const programSlug = open.program;

    // Re-read rather than reasoned about: `openRun`'s first insert and the
    // backfill above are two different writers of this column, and the response
    // must say what the row now HOLDS, not what this request happened to send.
    const ledgerRepo = coord.programHome(programSlug);
    return reply.code(200).send({
      ok: true, id: opened.id, program: programSlug, state: opened.state,
      // UNCHANGED for the caller, now DERIVED: `shared/api.ts`'s `ledgerPath`
      // is the one spelling of where a programme's ledger lives — the PWA and
      // `coord/kickoff.ts` tell the operator where to commit it from the same
      // helper — so a change there reaches this response too (PR #75 review
      // round 1, WIRE-3; `single-definition.test.ts`'s census could not see the
      // segmented join this replaces).
      ledgerPath: ledgerPath(programSlug),
      // Both null while the stored home is null, and never derived from the
      // registry or the claimant (design §3 F2's rejected alternative): a fact
      // the programme carries forever must not depend on a live read that can
      // degrade. `ledgerRepo` is the SHAPED home the row holds (F2/F4 above).
      ledgerRepo,
      ledgerAbsPath: ledgerRepo === null ? null
        : path.join(deps.cfg.projectsRoot, ledgerRepo, ledgerPath(programSlug)),
    });
    });
  });

  /**
   * Dispatch a run. THE DECISION — pause/caps preconditions, the fresh-spawn
   * vs resume+/clear branch (D-1), the hold, the transition and the brief —
   * lives in `dispatch.ts`'s `dispatchRun` (architecture doc increment 4,
   * "deciding split from acting"). This route is now a union->status map:
   * parse `:id` and the body, run the decision behind the SAME `coordMutex`
   * that used to wrap the whole closure (unmoved — see that class's own
   * docstring above), and translate its typed result onto a status code and
   * body (`sendDispatchOutcome`, just above `registerCoordRoutes`).
   */
  app.post('/api/runs/:id/dispatch', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    if (!requireMailToken(req, reply, 'POST /api/runs/:id/dispatch')) return;
    const coord = deps.coord;

    const { id: idParam } = req.params as { id: string };
    const id = parseCanonicalPositiveSafeInteger(idParam);
    if (id === null) return reply.code(400).send({ ok: false, error: 'bad-request' });

    const body = (req.body ?? {}) as { brief?: unknown; items?: unknown; route?: unknown; slug?: unknown; intents?: unknown };
    // D-6096: the IN-PLACE bind. A coordinator takes its own refused wave as the run's worker; no process starts and no
    // fleet act is composed, so none of the dispatch's deps below are built for it, and the skill self-install (which
    // belongs to a bound WORKER) never runs for it. The body is shaped in L1 (`inPlaceRequest`, review 2993 F8).
    const inPlace = inPlaceRequest(req.body ?? {});
    if (inPlace !== null) {
      if (!inPlace.ok) return refuseRoute(reply, 'bad-request', { detail: inPlace.detail });
      const { by, byUuid, branch } = inPlace;
      const inPlaceDeps = { coord, io: deps.io, cfg: deps.cfg,
        attribute: (who: string, uuid: string) => attributionVerdict(deps.io, deps.cfg, who, uuid, 'claimedByUuid') };
      return sendInPlaceOutcome(reply, await coordMutex.run(() => bindRunInPlace(inPlaceDeps, id, by, byUuid, branch, body.intents)));
    }
    const dispatchDeps: DispatchRunDeps = { coord, io: deps.io, cfg: deps.cfg, runCcd: deps.runCcd,
      fleetState: deps.fleetState, sendClear: clearSender({ tmux: deps.tmux, queue: deps.queue }),
      // Kit W2 (D-9193): the kit a fresh spawn is minted with, read from the `kit-launch` row and the kit store.
      kitRoute: (r, liveArm) => kitRouteForDispatch(coord, r, liveArm),
      // The one place a wrapper becomes a directory, called from L4 where the
      // config already lives. `dispatch.ts` declares the port instead of
      // importing `configDirFor` itself, because `config.ts` imports
      // `./coord/db.js` and a value import would drag the store's module graph
      // into a policy module (D-1015).
      configDir: (wrapper: string) => configDirFor(deps.cfg, wrapper),
      // D-5238: the live `/clear` gate's reads — `turnverdict.ts`, their one home, over the watcher this function
      // already receives (thunks: each call reads the watcher's newest pane-scraped pieces).
      turnVerdict: (rec, uuid) => turnVerdictFor(turnReads, rec, uuid),
      // Overlord W2 forecasts B, fix round 1 (F3): the resumed worker's conversation id after its `/clear`, read from the
      // live process by `turnverdict.ts`; the spend arm counts a reading only in the conversation the run was dispatched into.
      conversationAfterClear: (rec, prior) => conversationAfterClearFor(turnReads, rec, prior),
      // D-8792: the cap's worker readings and its freed-slot window, the pair the send-back door and the caps view use.
      ...capPorts,
      // D-5242: the wake budget's one list, the watcher's (optional: a test's stand-in watcher may carry none).
      ...(watcher?.admitWake === undefined ? {} : { admitWake: (kind: 'asked', sid: string) => watcher.admitWake(kind, sid) }) };
    // D-8182 (§5.6): a fresh work run for a ticket in a private project waits (outside `coordMutex`) for its issue and is
    // named by the identifier; every other dispatch passes through untouched.
    const ticketSlug = await deps.planSync?.dispatchSlug(id, body.slug);
    if (ticketSlug !== undefined) body.slug = ticketSlug;
    const run = () => coordMutex.run(() => stampDispatchAttempt(dispatchDeps.coord, id, () => dispatchRun(dispatchDeps, id, body.brief, body.items, body.route, body.slug, body.intents)));
    const outcome = await run();
    // D-5238: a pane this dispatch STARTED and has not published a live file. The wait is HERE, outside
    // `coordMutex` (close, reclaim, settle and the dead-coordinator lane's abandons share it), and only a measured
    // verdict re-runs the WHOLE decision, once — pause, caps, transition, the child gate, `ensure`, the verdict are
    // re-checked against whatever happened meanwhile. A poll that runs out answers `worker-starting` at once (a re-run
    // would read the same `unmeasured` after an `alive:` ensure, `status-unmeasurable`, which nobody retries); a
    // second `worker-starting` is answered as it stands, never waited for twice.
    if (!outcome.ok && outcome.kind === 'worker-starting') {
      const { record, uuid } = outcome.poll;
      if (!(await waitForMeasuredVerdict(() => dispatchDeps.turnVerdict(record, uuid)))) {
        return sendDispatchOutcome(reply, outcome);
      }
      return sendDispatchOutcome(reply, await run());
    }
    return sendDispatchOutcome(reply, outcome);
  });

  /**
   * Close a run. THE DECISION — re-measure the done claim (skipped on an
   * explicit abandon, D-49), fold `.prhistory`, the FLEET ACT, then only once
   * it succeeds the transition (D-48: the fleet act runs AHEAD of the commit,
   * so a failed `ws-release` leaves the run retryable, never wedged terminal)
   * — lives in `close.ts`'s `closeRun` (architecture doc increment 4). This
   * route is a union->status map, the same shape as dispatch's
   * (`sendCloseOutcome`, just above `registerCoordRoutes`).
   */
  app.post('/api/runs/:id/close', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    if (!requireMailToken(req, reply, 'POST /api/runs/:id/close')) return;
    const coord = deps.coord;

    const { id: idParam } = req.params as { id: string };
    const id = parseCanonicalPositiveSafeInteger(idParam);
    if (id === null) return reply.code(400).send({ ok: false, error: 'bad-request' });

    const closeDeps: CloseRunDeps = { coord, io: deps.io, cfg: deps.cfg, runCcd: deps.runCcd,
      fleetState: deps.fleetState, childReclaim: childReclaimPort(deps, coord), notice };
    const outcome = await coordMutex.run(() => closeRun(closeDeps, id, req.body, 'coordinator'));
    return sendCloseOutcome(reply, outcome);
  });

  /**
   * `POST /api/runs/:id/abandon` — the operator's release valve for a wedged
   * run. Same L1 decision as `POST .../close` (`close.ts`'s `closeRun`), same
   * union→status map (`sendCloseOutcome`): increment 4's split is not
   * duplicated for a second caller.
   *
   * THE REQUEST BODY IS NEVER READ (D-280 (was D-B4-7)). `{intent:'abandon'}` is
   * constructed here, so `archive` is not a field a caller can send — "the
   * phone can abandon; the phone can never archive" is structural rather than
   * a validation a later edit can loosen. A human's destruction keeps its
   * existing ceremony (audit → reap, typed `expect`), and a release destroys
   * nothing. A CHILD's abandon is a finished close all the same
   * (child-reclamation spec §5.7): the close, or the sweep once nothing keeps
   * the child, hands it to the server's reclaim, which pins its work in the
   * attic and then removes it behind a token re-proved on the box. The
   * sheet's two-tap confirm says which applies (`abandonConsequence`,
   * `AbandonSheet.tsx`) and is the whole ceremony on this door: a door
   * ungated against the box token (below) reaching a destructive act is
   * inside the single-user trust model, recorded, not changed.
   *
   * UNGATED — deliberately NOT behind `requireMailToken`, for
   * `POST /api/coord/pause`'s own reason (D-282 (was D-B4-9) and spec §4.1): the box token
   * authenticates the fleet host and the coordinator holds it, so gating the
   * release valve for a run wedged BY a stuck coordinator behind that same
   * coordinator's key would leave the wedge with no door at all. The act names
   * its cause — `causedBy: 'operator'`, never `'coordinator'`.
   */
  app.post('/api/runs/:id/abandon', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const coord = deps.coord;
    const { id: idParam } = req.params as { id: string };
    const id = parseCanonicalPositiveSafeInteger(idParam);
    if (id === null) return reply.code(400).send({ ok: false, error: 'bad-request' });

    const outcome = await withAbandon(coord, (abandon) => abandon(id));
    return sendCloseOutcome(reply, outcome);
  });

  /**
   * `POST /api/runs/:id/reclaim` — the FOURTH route in this file that is
   * UNGATED, and the one the other three implied. `POST /api/coord/pause`
   * lifts a marker a stuck coordinator cannot lift for itself;
   * `POST /api/runs/:id/abandon` releases the run that coordinator wedged;
   * `POST /api/claims/:id/break` frees the claim a dead holder still holds.
   * None of them can hand a LIVE program to a new session once the old
   * claimant is a corpse — `openRun`'s one-coordinator guard and
   * `coordinatorOfRun` both read the same lowest-id `claimedBy` with no
   * state predicate, so until this door existed the dead name answered both
   * for ever and every later wave opened onto a grave.
   *
   * Deliberately NOT behind `requireMailToken`, for D-282's argument
   * unchanged: the box token authenticates the FLEET HOST and the coordinator
   * holds it by design, so putting a wedge's release valve behind that key
   * leaves the wedge no door. With `CCRC_AUTH` armed this still sits behind
   * the session gate, exactly as the other three do — ungated means "no box
   * token", never "no authentication".
   *
   * THE BODY IS READ, and that is where this door parts company with the
   * abandon and break handlers above. `claimedBy` — which session takes the
   * program over — is a fact only the operator has, so it arrives in the body
   * and is validated here as a non-empty string. What does NOT arrive in the
   * body is the ATTRIBUTION: `causedBy` is the hardcoded literal `operator`
   * at the store call site (`reclaimProgram`), so a caller may name the heir
   * and can never forge who did the naming. Reading one field is not the
   * same licence as reading the act's own provenance.
   *
   * UNNAMED IN BOTH SKILL CORPORA, the abandon-door shape again: a
   * coordinator that reclaims its own program has learned nothing, and one
   * that reclaims someone else's has stopped coordinating. The operator with
   * a phone is the only caller this door has.
   */
  app.post('/api/runs/:id/reclaim', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const coord = deps.coord;
    const { id: idParam } = req.params as { id: string };
    const id = parseCanonicalPositiveSafeInteger(idParam);
    if (id === null) return reply.code(400).send({ ok: false, error: 'bad-request' });
    // Read BEFORE the mutex, not inside it: a malformed body is decided by this
    // request alone, and queueing it behind a live dispatch would make the
    // answer depend on the fleet's weather. It also keeps `auth-gate`'s sweep
    // probe — no payload, a `:id` of `x` — deterministic on a busy box.
    const body = (req.body ?? {}) as { claimedBy?: unknown };
    if (typeof body.claimedBy !== 'string' || body.claimedBy.trim() === '') {
      return reply.code(400).send({ ok: false, error: 'bad-request' });
    }
    const to = body.claimedBy.trim();

    const reclaimDeps: ReclaimRunDeps = { coord, io: deps.io, cfg: deps.cfg, tmux: deps.tmux, otherLaneReads };
    // Inside the mutex for abandon's reason (`CoordMutex`'s docstring,
    // routes.ts:32-64): the measurement of the old claimant and the UPDATE that
    // replaces it are separated by awaits over live fleet acts, and a concurrent
    // dispatch reading `claimedBy` between them would read a name that is
    // already being retired.
    const r = await coordMutex.run(() => reclaimRun(reclaimDeps, id, to));
    if (r.ok) {
      return reply.code(200).send({
        ok: true, program: r.program, runIds: r.runIds, from: r.from, to: r.to,
      });
    }
    switch (r.kind) {
      case 'unknown-run': return reply.code(404).send({ ok: false, error: 'unknown-run' });
      // D-2545. 503, never the 404 above: the run exists and this box cannot
      // read it — the ungated release valve must say which.
      case 'run-unreadable':
        return reply.code(503).send({ ok: false, error: 'run-unreadable', detail: r.detail });
      case 'unknown-session': return reply.code(404).send({ ok: false, error: 'unknown-session' });
      case 'no-claimant': return reply.code(409).send({ ok: false, refused: 'no-claimant' });
      // 502, the table's one status for this condition (`REFUSAL_STATUS`; the
      // kickoff route's 503 was unified to it, D-5971). `detail` rides along because it is a
      // distinction this adapter RECEIVED: L1 measured WHICH read failed, and
      // this layer cannot recompute it.
      case 'registry-unmeasurable':
        return reply.code(502).send({ ok: false, error: 'registry-unmeasurable', detail: r.detail });
      // `by` and `detail` both: the first is who still holds it, the second is
      // HOW that was measured — a live pane and a restarting supervisor are one
      // answer told apart by this sentence, and collapsing it would leave the
      // operator with a refusal and no next move.
      case 'claimant-alive':
        return reply.code(409).send({ ok: false, refused: 'claimant-alive', by: r.by, detail: r.detail });
      case 'heir-is-a-worker':
        return reply.code(409).send({ ok: false, refused: 'heir-is-a-worker', by: r.by });
      // Programme lifecycle W1 (R11 rule 4, D-8993): the heir owns another programme; nothing was re-pointed.
      case 'owns-another-programme':
        return refuseRun(reply, 'owns-another-programme', { by: r.by });
      // Overlord W1 other lanes (C48): the heir is the Overlord's body (403), or the designation could not be read and
      // the heir's launch profile could not rule that out (502). `error` words; nothing was re-pointed or measured.
      case 'overlord-not-a-coordinator': case 'unmeasured':
        return refuseRoute(reply, r.kind, { detail: r.detail });
      // spec §2.3: `which` names the side that is not a registry id. The HEIR is
      // this request's own value, so `bad-session-id` (400), the status main's
      // refusal table (`shared/refusal.ts`) gives that word, where `bad-session`
      // is 409. The stored CLAIMANT is a row no retry heals, so `bad-session`
      // (409), and its detail names the abandon door. Nothing was re-pointed.
      case 'bad-session':
        return r.which === 'claimant'
          ? refuseRoute(reply, 'bad-session', { detail: r.detail })
          : refuseRoute(reply, 'bad-session-id', { detail: r.detail });
      // D-5298: through `refuseRun` (D-5384's run-refusal helper), not inline.
      case 'project-mismatch':
        return refuseRun(reply, 'project-mismatch', {
          ...(r.by !== undefined ? { by: r.by } : {}), ...(r.detail !== undefined ? { detail: r.detail } : {}),
        });
      default: {
        const _exhaustive: never = r;
        return reply.code(500).send({ ok: false, error: 'internal', kind: (_exhaustive as { kind: string }).kind });
      }
    }
  });

  /**
   * `POST /api/runs/:id/advance`'s ACT, after `advanceGate` admitted the run (ARCH-33): the forward edges re-measure
   * the claim, then the advance and the read-back. It decides no gate.
   */
  const advanceAct = async (
    coord: CoordStore, reply: FastifyReply, run: RunRow & { sessionId: string }, id: number, to: RunState, claim: DoneClaim,
    ejection: { base: string; kind: LandingEjectionKind } | null,
  ): Promise<FastifyReply> => {
    // Forward motion toward a review claim re-measures; retreating to `working` does not — see the route's docstring.
    let verdict: Extract<Awaited<ReturnType<typeof verifyDone>>, { ok: true }> | null = null;
    if (to === 'awaiting-review' || to === 'merging') {
      const measured = await verifyDone(
        { io: deps.io, cfg: deps.cfg, runCcd: deps.runCcd, fleetState: deps.fleetState },
        doneRunOf(run),
        claim,
      );
      if (!measured.ok) {
        coord.recordRejection({ code: measured.code, runId: id, toId: run.sessionId, detail: measured.detail });
        queueSystemMail(coord, run, { fromId: 'coordinator', toId: run.sessionId, runId: id,
          kind: 'status', ...doneRejectionMail('advance', measured) });
        return reply.code(409).send({ ok: false, reject: { code: measured.code, detail: measured.detail } });
      }
      verdict = measured;
    }

    // PR landing in ccrc (stage 1, spec §3.1 and §3.7): the transition row into `merging` IS the episode. Its mode is
    // decided here from the verified head's measurement; `CoordStore.advanceLanding` builds the `merging-at:` detail
    // from that same head and writes the landing line's entry with it, in the one transaction (D-7614). The head is
    // the one the server VERIFIED (D-7102): the claim's own on an ordinary advance, the live tip on one accepted
    // through the radar's lineage. The landing compares a PR head to this, and a brief prints it.
    let episodeMode: ChecksMode | null = null;
    if (to === 'merging' && verdict !== null) {
      const listing = await deps.io.readdir(deps.cfg.registryDir);
      episodeMode = checksModeAt(readSwitches(listing), ccdCan(deps.fleetState, 'prLanding'), verdict.measured);
    }
    const landing = landingAdvanceOf({ to, measured: verdict?.measured ?? null, mode: episodeMode, handoffCommit: claim.handoffCommit, ejection });
    const adv = coord.advanceLanding({ runId: id, to, causedBy: 'coordinator', landing });
    const landingReject = adv.ok ? null : landingAdvanceReject(adv);
    if (landingReject !== null) return refuseAdvance(reply, { reject: landingReject });
    if (!adv.ok) return adv.error === 'ejection-not-merging'
      ? refuseAdvance(reply, { reject: { code: adv.error, from: adv.from } }) : reply.code(409).send({ ok: false, reject: adv });
    // D-7624: the second ejection of an entry is one operator notice, never a refusal. The written row's count reaching 2 is
    // the once-only raise (the writer is the count's only writer); it names the worker's session, not the review cap's.
    // @anchor landing-ejection-ask
    const entry = adv.landing.kind === 'pinned' || adv.landing.kind === 'ejected' ? adv.landing.entry : null;
    const ask = entry === null ? { due: false as const } : landingEjectionAsk(entry);
    if (ask.due) notice({ kind: 'run', sessionId: run.sessionId, title: ask.title, body: ask.body, runId: id }, 'record-always',
      { tag: ask.tag, degraded: 'ejection recorded, feed archive degraded' });
    // Re-read after the advance for the fresh row. `!` is gone with the type (D-2545): an advance that succeeded and
    // then read back absent or unreadable is a real condition, and answering it honestly is cheaper than a
    // non-null assertion that would throw a bare 500 here.
    const after = coord.run(id);
    if (!after.ok) return refuseRoute(reply, 'run-unreadable', { detail: after.detail });
    if (after.run === null) return refuseAdvance(reply, { reject: { code: 'unknown-run' } });
    return reply.code(200).send({
      ok: true, run: toRunSummary(after.run),
      ...(episodeMode === 'live' ? { checksMail: CHECKS_MAIL_TOKEN } : {}),
      // Only an advance accepted through the lineage names its head: absent means the claim was the head.
      ...(verdict?.measured.via === BASE_ONLY_MERGE ? { verifiedHead: verdict.measured.branchTip } : {}),
      // D-7627: what the line recorded, so a coordinator can tell an ejection it recorded from an advance it could not place.
      landing: adv.landing,
    } satisfies AdvanceOk);
  };

  /**
   * `POST /api/runs/:id/advance` (fix, review findings 1/15: neither Build 7
   * plan actually authored this route — PR I's own D-9 said "PR J's
   * `POST /api/runs/:id/advance` is what reaches [awaiting-review/merging];
   * PR I never does", and PR J's own "Interfaces assumed from PR I" listed
   * it as consumed-here/authored-there. Without it, `working`, `awaiting-
   * review` and `merging` were unreachable in the WHOLE tree: `dispatch`
   * only ever writes `dispatched`, `close` only ever writes `closing` then
   * `done`/`failed`, and nothing else calls `CoordStore.advance` with any
   * other target — three of `RUN_TRANSITIONS`' nine states with a table
   * entry and no writer).
   *
   * Body: `{ to: RunState; fingerprint: {branchTip, prNumber, prPhase,
   * handoffCommit} }`. SCOPED to the three states this build's own dispatch
   * and close routes structurally cannot reach — `to` must be one of
   * `working` / `awaiting-review` / `merging`; every other target (including
   * `closing`/`done`/`failed`, which stay `POST .../close`'s own job, fleet
   * acts and all) is refused as `bad-transition` here rather than
   * duplicating a fleet interaction this route does not perform. Moving
   * FORWARD toward a review claim (`to: 'awaiting-review'` or `'merging'`)
   * re-measures the fingerprint through the SAME `verifyDone` the close
   * route uses (D-6: "the server re-measures again server-side and its
   * answer is authoritative") — a claim of "this wave opened a PR" or "this
   * PR is ready to merge" is exactly the shape `verifyDone` already knows
   * how to check. Moving BACKWARD to `'working'` (a review sending work
   * back, or a merge losing a race — `RUN_TRANSITIONS`' own docstring names
   * both as "the ordinary case, not a failure") re-measures NOTHING, the
   * same D-49 reasoning close's own abandon path already uses: retreating to
   * `working` asserts no new claim of doneness for the server to check.
   * It does take the CAP check when it comes from an idle state (design 2026-09-14 §7.2) — retreating asserts no doneness, but it does re-occupy a fleet slot.
   */
  app.post('/api/runs/:id/advance', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    if (!requireMailToken(req, reply, 'POST /api/runs/:id/advance')) return;
    const coord = deps.coord;

    // The body shape and the target scope are `advanceRequest`'s, the run-dependent gates `advanceGate`'s (ARCH-33,
    // D-6733); this handler gathers their facts and acts.
    const parsed = advanceRequest(parseCanonicalPositiveSafeInteger((req.params as { id: string }).id), (req.body ?? {}) as AdvanceBody);
    if (!parsed.ok) return refuseAdvance(reply, parsed.refusal);
    const { id, to, fingerprint: fp, ejection } = parsed.req;
    const claim: DoneClaim = { branchTip: fp.branchTip, prNumber: fp.prNumber,
      prPhase: fp.prPhase as DoneClaim['prPhase'], handoffCommit: fp.handoffCommit };

    return coordMutex.run(async () => {
      // D-8792: the send-back's cap check, read inside the serialiser before the synchronous gate. Shadow, or any edge but
      // an idle run sent back to `working`, it is today's lazy `capsMeasured(coord).overConcurrency`, unchanged.
      const sendBackOverConcurrency = await sendBackCapCheck(coord, capPorts, id, to);
      const gate = advanceGate({ to, read: () => coord.run(id), reviewInFlight: () => coord.reviewInFlightFor(id),
        overConcurrency: sendBackOverConcurrency });
      waitOnSendBackRefusal(coord, id, gate);   // D-6095: a send-back the cap refused waits like a refused dispatch
      if (!gate.ok) return refuseAdvance(reply, gate.refusal);
      return advanceAct(coord, reply, gate.run, id, to, claim, ejection);
    });
  });

  /**
   * `POST /api/runs/:id/route` (routing spec 2026-09-14 §5.3, slice 5, Task 2)
   * — the coordinator's door onto the escalation/demotion ladders
   * (`shared/routing-ladder.ts`'s `escalate`/`demote`). Clause 1 of the
   * global constraints: the coordinator NEVER runs `ccd route` itself; this
   * is the one place a `route` argv is built on a run's behalf, and it never
   * passes `--apply`. Box-token gated — this route sits in the census
   * `CLAUDE.md`'s "the bulk of the box-token surface" sentence covers
   * (`requireMailToken` below, the same gate `dispatch`/`close`/`advance`
   * carry), never the session-only set.
   *
   * This door only ever routes a MAIN session — the run's own worker
   * (`run.sessionId`) or its coordinator (`run.claimedBy`) — never a
   * subagent; `scope` is therefore always `'main'`. A subagent's own class
   * ceiling (`SUBAGENT_CLASS_CEILING`) is a fact the worker/coordinator skill
   * reasons about when it asks for a `field`/`value` write on `subagent`
   * itself — this door does not read that field back, so a manual write
   * records `from: '?'`.
   *
   * `kind`/`demote` walk the ladder: read the target session's served class
   * (`degraded ?? class` — a degraded lane serves the DEGRADED class, and the
   * ladder must compute from what is actually running, not what the record
   * still intends) and effort off the registry, derive `priorSameKind` and
   * `lastDemotion` from the target SESSION's own event trail — every run it
   * touches, worker or coordinator (`coord.runsTouching`, routing slice 6,
   * Task 1; that bookkeeping is this door's, not the ladder's), and answer
   * whatever `escalate()`/`demote()` answers. `field`+`value` is the
   * coordinator's own judgement —
   * no registry read, no ladder call, `value` is SHAPE-checked by
   * `parseRouteFields` (fix round 1, finding #3 — the same guard the picker's
   * sibling route reuses) and then reaches ccd unvalidated on VOCABULARY
   * (ccd's `_route_valid` is that authority).
   *
   * The run-event/response `mode` is DERIVED from `RungTarget.mode` (S5-R1) —
   * `RouteMode` is that type plus `'manual'` — never a second, hand-typed
   * verb string. A ccd refusal (`fleetFailed`) records NO run event, so a
   * retried call sees the record exactly as it was before the refused write.
   */
  app.post('/api/runs/:id/route', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    if (!requireMailToken(req, reply, 'POST /api/runs/:id/route')) return;
    const coord = deps.coord;
    const parsed = parseRouteRequest(parseCanonicalPositiveSafeInteger((req.params as { id: string }).id), req.body);
    // The launch-profile lane owns `compact` while it and `continuity` are live (`compactRefusal`, review 2024 F3, 2149 F11):
    // its refusal is one more 400 `bad-request` with its detail, so it rides the parse's own refusal.
    const owned = parsed.ok && parsed.ask.how.by === 'manual'
      ? compactRefusal(parsed.ask.how.field, (lane) => laneArmRowViewOf(lane, coord.laneArmSetting(lane)).live) : null;
    const request = owned === null ? parsed : { ok: false as const, detail: owned };
    if (!request.ok) return refuseRoute(reply, 'bad-request', { detail: request.detail });
    const { id, ask } = request;

    return coordMutex.run(async () => {
      const decision = await decideRoute({
        ask,
        run: coord.run(id),
        // D-5866: the `route` row; `routeSet`, the class rung's pair below, is answered by the same `ROUTE_CAP`.
        ccdCanRoute: ccdCan(deps.fleetState, 'route'),
        trail: (sid) => {
          const touched = runsTouching(coord, sid);
          return !touched.ok ? touched : { ok: true, events: touched.runs.flatMap((r) =>
            coord.runEvents(r.id).map((e) => ({ at: e.at, runId: r.id, runSessionId: r.sessionId, detail: e.detail }))) };
        },
        measure: (sid, field) => fieldMeasured(deps.io, deps.cfg.registryDir, sid, field),
      });
      if (!decision.ok) return refuseRoute(reply, decision.refused, decision.extra);
      const { sid, mode, field, from, to, kind, effortReset } = decision.move;

      const dec = sweepDec(deps.fleetState, `run:${id} coordinator`);
      const flags = dec === null ? null : { ...dec, reason: `${mode}${kind ? ' ' + kind : ''}: ${ask.why}` };
      // ONE ARGV FOR THE PAIR, NEVER TWO CALLS (`CCD_ARGV.routeSet`'s own
      // docstring / ruling S4-R5): `cmd_route` validates every `--set` pair and
      // then the class/effort PAIR before its write loop touches the registry,
      // so one argv is all-or-nothing while two calls would commit `class=haiku`
      // and then die on the pair check.
      const argv = effortReset === null
        ? CCD_ARGV.route(sid, field, to, flags)
        : CCD_ARGV.routeSet(sid, { class: to, effort: effortReset }, flags);
      const res = await deps.runCcd(argv);
      if (!res.ok) return refuseRoute(reply, 'fleetFailed', { stderr: res.stderr });

      // ONE run event, naming the RUNG; the companion effort reset is part of
      // that one class rung, not a second decision.
      coord.recordRunEvent(id, 'coordinator', routeEventDetail({ mode, field, from, to, kind: kind ?? 'manual', session: sid }));
      return reply.code(200).send({ ok: true, applied: { session: sid, mode, field, from, to, kind, effortReset } });
    });
  });

  /**
   * `POST /api/runs/:id/items` (Build 4, spec §3.2) — the coordinator settles
   * the ledger it declared at dispatch. THE DECISION is `items.ts`'s
   * `settleItems` (architecture increment 4), which validates and maps; the
   * all-or-nothing COMMIT is `CoordStore.settleItems`, in the ring that holds
   * the database handle (D-289 (was D-B4-16)). This route is the union->status map.
   *
   * Box-token gated like every other coordination write route. It is the
   * COORDINATOR's write, made AFTER `POST .../advance` (or `/close`)
   * re-measured the worker's claim — "which is the moment ccrc is allowed to
   * believe a worker". Nothing here re-measures anything: done-authority is a
   * fingerprint, and the fingerprint was checked one call earlier. The mail
   * bus is not taught to route on `subject` for this, deliberately (spec
   * §3.2's own argument): a tally that flips to 5/5 off an unverified worker
   * mail is a lie on the console, and the console is the product.
   *
   * Behind the SAME `coordMutex` as the other write routes, for the ordinary
   * reason — a settle and a close racing on one run would otherwise interleave
   * a ledger write with the transition that closes it.
   */
  app.post('/api/runs/:id/items', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    if (!requireMailToken(req, reply, 'POST /api/runs/:id/items')) return;
    const coord = deps.coord;

    const { id: idParam } = req.params as { id: string };
    const id = parseCanonicalPositiveSafeInteger(idParam);
    if (id === null) return reply.code(400).send({ ok: false, error: 'bad-request' });

    const outcome = await coordMutex.run(async () => settleItems({ coord }, id, req.body));
    return sendSettleItemsOutcome(reply, outcome);
  });

  /**
   * `POST /api/runs/:id/end-request` (D-8076; spec 2026-11-04 §10): a session ASKS the operator to end a run it cannot close.
   * Box token, then attribution; the coordinator, the run's worker or a review run's worker may ask, anyone else is refused
   * `not-yours`. It only ever raises an item for the operator (`endRequest.ts`); the act that ends a run is the operator's
   * and no session can reach it. Not behind `coordMutex`: the read, the decision and the write are one synchronous unit.
   */
  app.post('/api/runs/:id/end-request', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    if (!requireMailToken(req, reply, 'POST /api/runs/:id/end-request')) return;
    const runId = parseCanonicalPositiveSafeInteger((req.params as { id: string }).id);
    return endRequestHandler(runId, {
      coord: deps.coord, now: () => Date.now(), requireAttribution, changed: () => { bus.emit('waiting'); },
      itemReach: (item) => itemBoundOf(deps, item, 'reach'),
      verdictOf: (runId) => {
        const v = watcher?.runVerdicts.of(runId) ?? null;
        return v === null ? null : { reason: v.stuck?.reason ?? null, coordinatorGone: v.coordinatorGone };
      },
    }, req, reply);
  });

  /**
   * `POST /api/coord/pause` — the OPERATOR's door, and one of the FOUR routes
   * in this file that are UNGATED: deliberately NOT behind `requireMailToken`
   * (D-282). The others are `POST /api/runs/:id/abandon` above,
   * `POST /api/claims/:id/break` (build 9 D12 — the same abandon-door shape)
   * and `POST /api/runs/:id/reclaim` (program-leverage wave 5 — that shape once
   * more, for a program whose coordinator is dead and whose copy of the box
   * token died on the box with it). Among them they are the WHOLE
   * unauthenticated write surface of this file, and
   * `coord-pause-route.test.ts`'s `UNGATED` set now holds that claim in BOTH
   * directions: no route outside the set reaches its first `await` without a
   * token check, and no route inside it may quietly acquire one. The second
   * half arrived with the fourth door — the sentence had been claiming both
   * directions while only the first was ever measured, so a listed door that
   * had since been gated would have gone on being described here as ungated
   * with nothing in the suite to say otherwise.
   *
   * The box token authenticates the FLEET HOST (build7:136-143) and the
   * coordinator holds it by design. `$REG/coordinator-paused` exists precisely
   * so the coordinator CANNOT unpause itself — "no verb, no route, no way"
   * (`rundefs.ts`'s `MAIL_DISABLED_MARKER`). A pause route gated by that token would hand the
   * coordinator its own unpause: the same key, both sides of a boundary that
   * only means anything because the two callers are different. So this rides
   * the PWA's existing unauthenticated surface, the same perimeter
   * `hold`/`release`/`archive`/`reap`/`prompt`/`ask` have always ridden
   * (`pwa/src/lib/api.ts` sends no token of any kind).
   *
   * Honesty clause, in the register of Build 7's own spec: on a single-uid box
   * any session can `rm` this marker directly. This route removes no
   * enforcement that ever existed — the skill's contract (clause 4) plus a
   * recorded chokepoint is the boundary, and it is convention with a speed
   * bump, named as exactly that.
   *
   * NO `notConfigured` ARM. Every other route here needs `deps.coord`; a pause
   * is a file on the fleet host and a box with no coordination database can
   * still be paused — answering 501 would be a lie about what the act needs.
   */
  app.post('/api/coord/pause', async (req, reply) => {
    const body = (req.body ?? {}) as { paused?: unknown };
    if (typeof body.paused !== 'boolean') return reply.code(400).send({ ok: false, error: 'bad-request' });
    const argv = CCD_ARGV.coordPause(body.paused ? 'on' : 'off');
    if (!ccdCan(deps.fleetState, 'coordPause')) return reply.code(501).send({ ok: false, error: 'unsupported' });
    const res = await deps.runCcd(argv);
    if (!res.ok) return reply.code(502).send({ ok: false, stderr: res.stderr });
    // `requested`, never `paused`: this route ran a verb, it did not READ the
    // marker. The authoritative answer is the `{type:'coord'}` frame (Task 8),
    // and the toggle settles on that — never on this response (spec §4.2).
    return reply.code(200).send({ ok: true, requested: body.paused });
  });

  /** `POST /api/coord/reclaim-pause` — the operator's door onto
   *  `$REG/reclaim-paused` (child-reclamation spec §5.8), the fleet-wide switch
   *  on the AUTOMATIC reclamation of child workspaces. Body `{ state: 'on' |
   *  'off' }` — ccd's own vocabulary, passed through, rather than the pause
   *  route's boolean: there is no mapping here for a route to get wrong.
   *
   *  SESSION-GATED, AND NO BOX TOKEN — `coord-pause-route.test.ts`'s
   *  `SESSION_ONLY`, beside `/api/coord/caps`, and deliberately NOT `UNGATED`.
   *  The box token gates machine lanes; an operator toggling this from the phone
   *  is not one, and gating it on the fleet's shared secret would put it behind
   *  a key the phone does not hold. Nor is it a release valve: raising it
   *  releases no wedge, so the release-valve argument does not apply. Armed,
   *  it sits behind `auth/gate.ts` like every other PWA write. The
   *  coordinator skill is exempt from naming it AND forbidden from it (`coordinator-skill.test.ts`):
   *  a coordinator told about this door would be told how to stop or restart
   *  the reclamation of its own children.
   *
   *  THE SKEW GATE IS THE CAPABILITY TOKEN (`RECLAIM_PAUSE_CAP`), asked as
   *  `ccdCan(state, 'reclaimPause')` (D-5866), whose row REFUSES on no
   *  evidence. `verbSupported` would permit on an absent verb list and
   *  send `ccd reclaim-pause` to a box whose ccd answers a usage error, which
   *  the phone would render as a broken switch rather than an older fleet host.
   *
   *  NOT a guard on anything that deletes, and it says so: `ws-reclaim` reads
   *  the file on the box, inside its lock, at the instant of deletion, and that
   *  read is what makes the switch real. This route only moves the file.
   *
   *  No `coordMutex` (it writes no coordination row) and no `notConfigured` arm
   *  (a box with no coordination database can still carry the file) — the
   *  pause route's two reasons, unchanged. */
  app.post('/api/coord/reclaim-pause', async (req, reply) => {
    const body = (req.body ?? {}) as { state?: unknown };
    if (body.state !== 'on' && body.state !== 'off') {
      return reply.code(400).send({ ok: false, error: 'bad-request' });
    }
    if (!ccdCan(deps.fleetState, 'reclaimPause')) {
      return reply.code(501).send({ ok: false, error: 'unsupported' });
    }
    const res = await deps.runCcd(CCD_ARGV.reclaimPause(body.state));
    if (!res.ok) return reply.code(502).send({ ok: false, stderr: res.stderr });
    // `requested`, never `paused`: the authoritative answer is the next
    // `{type:'coord'}` frame's `reclaim` field, and the toggle settles on that.
    return reply.code(200).send({ ok: true, requested: body.state });
  });

  /** `POST /api/coord/pane-scope-stop` (D-7902): Settings › Automation's switch for the deliberate stop's pane-scope
   *  stop. Body `{ state: 'live' | 'shadow' }`, ccd's own vocabulary passed through, and nothing else. It runs
   *  `ccd pane-scope-stop --state <state>` through the agent's two-token grant, the marker's one writer; the act that
   *  reads the marker is ccd's own (`_pane_scope_stop`, at a stop's kill), so this route only moves the file.
   *
   *  SESSION-ONLY (`coord-pause-route.test.ts`'s `SESSION_ONLY`), for `reclaim-pause`'s reason: the operator's switch,
   *  never the box token's, so no coordinator can arm a stop of its children's leftovers. The skew gate is
   *  `ccdCan(state, 'paneScopeStop')`: a box whose `ccd caps` lacks the verb is refused 501 rather than sent a usage
   *  error. No `coordMutex` and no `notConfigured` arm: it writes no coordination row. `requested`, never the state:
   *  the authoritative answer is the next `{type:'coord'}` frame's `paneScopeStop`, and the card settles on that. */
  app.post('/api/coord/pane-scope-stop', async (req, reply) => {
    const body = req.body as { state?: unknown } | null | undefined;
    if (typeof body !== 'object' || body === null || Object.keys(body).join() !== 'state'
      || (body.state !== 'live' && body.state !== 'shadow')) {
      return refuseRoute(reply, 'bad-request');
    }
    if (!ccdCan(deps.fleetState, 'paneScopeStop')) return refuseRoute(reply, 'unsupported');
    const res = await deps.runCcd(CCD_ARGV.paneScopeStop(body.state));
    // D-6840: the not-ran arm FIRST, as the test box switch reads it: a verb that never ran said nothing.
    if (res.ran === false) return refuseRoute(reply, 'fleetFailed', { detail: notRanSentence('ccd pane-scope-stop', res) });
    if (!res.ok) return refuseRoute(reply, 'fleetFailed', { stderr: res.stderr });
    return reply.code(200).send({ ok: true, requested: body.state });
  });

  /** Test box plan TB9 (D-7411; spec 2026-10-28 §2.7): the test box's three doors.
   *  - `GET /api/testbox` answers the block the poll last decided (`testbox.ts`), `null` before its first pass, and beside it
   *    `delivery`, the newest trusted build's paste delivery standing (words, counts, a release tag and a time per part, never a
   *    case or its text; `deliveryResult.ts#readDeliveryStandingAnswer` reads it).
   *  - `POST /api/testbox/switch` takes `{on: boolean}` and nothing else, and runs `ccd testbox-remote --state on|off`
   *    through the agent's whitelist, the marker's one writer. SESSION-ONLY (`coord-pause-route.test.ts`'s
   *    `SESSION_ONLY`): the operator's switch, never the box token's, so no coordinator can arm remote runs.
   *  - `POST /api/testbox/tools-sync` takes no body: the release and the versions it sends are the fleet host's own.
   *  D-7554: the read and the sync ALSO take the box token (EXEMPT-BUT-AUTHENTICATED in `auth/gate.ts`, the `GET
   *  /api/runs` pattern), because `ccrc-api testbox status|tools-sync` is a cookieless fleet-host caller (the update
   *  lane's signal). No `coordMutex` and no `notConfigured` arm: the switch and the sync touch no coordination database.
   *  The read does since wave 184: two synchronous store reads for its `delivery` key (the builds and the deliveries
   *  tables), outside the serialiser, as a read needs; with no store the key is absent and the block is answered alone. */
  const deliveryStandingRead = (coord: NonNullable<typeof deps.coord>): DeliveryStandingAnswer => {
    try { return deliveryStandingAnswerOf(coord.claudeBuilds(), coord.claudeBuildDeliveries()); } catch (err) {
      console.warn(`ccrc-server: GET /api/testbox: the delivery standing could not be read (${err instanceof Error ? err.message : String(err)})`);
      return { kind: 'unreadable' };
    }
  };
  /** Desktop polish wave 198, the new-form alarm (the capture owner's yes to packet 3, call 1963): the newest trusted build's
   *  frames standing, decided by `framesStanding.ts#framesStandingAnswerOf` over the text-free rows of the builds
   *  `framesStandingBuilds` bounds the read to (change B). Only fixed words, build names and frame ids. A held recipe
   *  (packet 4, call 1966) is answered `held` by the decider before it asks either read. */
  const framesStandingRead = (coord: NonNullable<typeof deps.coord>): FramesStandingAnswer => {
    try {
      return framesStandingReadOf({ records: () => coord.claudeBuilds(), rows: (builds) => coord.claudeBuildFrameShapes(builds) });
    } catch (err) {
      console.warn(`ccrc-server: GET /api/testbox: the frames standing could not be read (${err instanceof Error ? err.message : String(err)})`);
      return { kind: 'unreadable' };
    }
  };
  app.get('/api/testbox', async (req, reply) => {
    if (deps.cfg.authEnabled && sessionAuth(req).reason !== 'session'
      && checkMailToken(deps.mailToken ?? null, req.headers[MAIL_TOKEN_HEADER], 'GET /api/testbox') !== 'ok') return reply.code(401).send(TESTBOX_UNAUTHENTICATED);
    // Wave 184 (option A, the capture owner's calls 1446 and 37541): `delivery`, the newest trusted build's delivery standing,
    // decided by `deliveryLane.ts#deliveryStandingAnswerOf`. A store read that throws answers `unreadable` and leaves the block
    // answered; with no coordination store the key is absent, which a reader takes as unknown. Wave 198: `frames` beside it,
    // by the same rules (`framesStanding.ts#readFramesStandingAnswer` reads it).
    const coord = deps.coord;
    return reply.code(200).send({
      ok: true, testbox: watcher?.testboxLane.block() ?? null, ...(coord ? { delivery: deliveryStandingRead(coord), frames: framesStandingRead(coord) } : {}),
    });
  });
  // Desktop polish wave 187: the box frames recipe's one read (`testboxFramesRoutes.ts`), a session or the box token exactly as
  // the status read above takes them (sign-in dark lets every caller through, as the gate's own property holds), its query
  // closed, its text checked again before it is served.
  registerTestboxFramesRoute(app, {
    frames: deps.coord ? () => deps.coord!.claudeBuildFrames() : undefined,
    session: (req) => !deps.cfg.authEnabled || sessionAuth(req).reason === 'session',
    boxToken: (req) => checkMailToken(deps.mailToken ?? null, req.headers[MAIL_TOKEN_HEADER], 'GET /api/testbox/frames') === 'ok',
    masker: deps.masker ?? SHAPE_ONLY_MASKER,
  });
  app.post('/api/testbox/switch', async (req, reply) => {
    // D-8166 (TC13): every request writes one `switch` ledger row, by the session that asked.
    const row = (outcome: TestboxActOutcome, code?: TestboxAdminCode | RouteRefusal): void =>
      writeSwitchRow({ audit: deps.testboxAudit, fleetIdentity: () => knownFleetIdentity(deps.fleetIdentity) }, switchActorOf(req, sessionAuth(req).device), outcome, code);
    const body = req.body as { on?: unknown } | null | undefined;
    if (typeof body !== 'object' || body === null || Object.keys(body).join() !== 'on' || typeof body.on !== 'boolean') {
      row('refused', 'bad-request');
      return refuseRoute(reply, 'bad-request');
    }
    if (!ccdCan(deps.fleetState, 'testboxRemote')) { row('refused', 'unsupported'); return refuseRoute(reply, 'unsupported'); }
    // `on` needs a passing parity record (spec §2.8, T9), read fresh; `off` is never gated.
    const refused = body.on ? await switchOnGate(deps.testboxAdmin, deps.fleetState) : null;
    if (refused !== null) { row(refused.audit, refused.code); return refuseRoute(reply, refused.word, refused.extra); }
    const res = await deps.runCcd(CCD_ARGV.testboxRemote(body.on ? 'on' : 'off'));
    // D-6840: the not-ran arm FIRST. A verb that never ran, or may not have, said nothing, so its forged code is not
    // read as the verb's refusal: the answer is the one not-ran sentence (`notRanSentence`), since whether the switch
    // moved is unmeasured, and the pass forced here re-reads the block's `switch`, the authoritative answer either way.
    if (res.ran === false) {
      row('unknown', 'fleetFailed');
      void watcher?.testboxLane.sweep(true);
      return refuseRoute(reply, 'fleetFailed', { detail: notRanSentence('ccd testbox-remote', res) });
    }
    // The second layer of the same gate: ccd checks the files itself (and the verb's stale mark the status does not carry).
    if (!res.ok && body.on && parityRefusedByCcd(res.stderr)) {
      row('refused', 'parity-required');
      return refuseRoute(reply, 'parity-required', { detail: TESTBOX_PARITY_REQUIRED_SENTENCE });
    }
    if (!res.ok) { row('failed', 'fleetFailed'); return refuseRoute(reply, 'fleetFailed', { stderr: res.stderr }); }
    row('ok');
    // `requested`, never the switch: the authoritative answer is the block's `switch`, re-read by a pass now.
    void watcher?.testboxLane.sweep(true);
    return reply.code(200).send({ ok: true, requested: body.on });
  });
  app.post('/api/testbox/tools-sync', async (req, reply) => {
    if (deps.cfg.authEnabled && sessionAuth(req).reason !== 'session'
      && checkMailToken(deps.mailToken ?? null, req.headers[MAIL_TOKEN_HEADER], 'POST /api/testbox/tools-sync') !== 'ok') return reply.code(401).send(TESTBOX_UNAUTHENTICATED);
    const body = req.body as unknown;
    if (body !== undefined && body !== null && !(typeof body === 'object' && Object.keys(body).length === 0)) {
      return refuseRoute(reply, 'bad-request');
    }
    const r = watcher === undefined ? await deps.io.testboxToolsSync() : await watcher.testboxLane.toolsSync(toolsSyncCallerOf(req, sessionAuth(req)));
    if (!r.ok) {
      const refusal = TESTBOX_SYNC_REFUSAL[r.reason];
      return refuseRoute(reply, refusal.error, { detail: refusal.detail });
    }
    return reply.code(200).send({ ok: r.reply.outcome === 'sent', ...r.reply });
  });

  /** D-8289: Settings › Automation › Test box's build list (`GET`, the record as `CoordStore.claudeBuilds` reads it) and the
   *  operator's **Capture again** (`POST`, `{build}` and nothing else: a FAILED build goes back to the queue, which sends it on
   *  its next pass while a session runs that build). The GET also carries `deliveries`, the paste delivery recipe's standing per build (Desktop polish wave 178;
   *  `shared/deliveryLane.ts#deliveryViewsOf`, additive, no console surface reads it yet). Both session-gated, no box token: no machine lane reads or moves the trusted set. A record that cannot be
   *  read is `unavailable`, never an empty list. Capture again's answer also carries `detail` on every accepted
   *  requeue: words saying when the build is sent (on the next pass while a session runs it). */
  const buildsAnswer = (reply: FastifyReply, coord: NonNullable<typeof deps.coord>, detail?: string): FastifyReply => {
    try {
      return reply.code(200).send({
        ok: true, claudeBuilds: coord.claudeBuilds(), deliveries: deliveryViewsOf(coord.claudeBuildDeliveries()), ...(detail === undefined ? {} : { detail }),
      });
    } catch (err) {
      return refuseRoute(reply, 'unavailable', { detail: `the build record could not be read (${err instanceof Error ? err.message : String(err)})` });
    }
  };
  app.get('/api/testbox/builds', async (_req, reply) => (deps.coord ? buildsAnswer(reply, deps.coord) : notConfigured(reply)));
  app.post('/api/testbox/builds/capture', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const body = req.body as { build?: unknown } | null | undefined;
    if (typeof body !== 'object' || body === null || Object.keys(body).join() !== 'build' || !isClaudeVersion(body.build)) {
      return refuseRoute(reply, 'bad-request', { detail: 'the body is {build}, a Claude Code build such as 2.1.302' });
    }
    const r = deps.coord.requeueClaudeBuild(body.build);
    if (r === 'unknown-build') return refuseRoute(reply, 'not-found', { detail: `no build ${body.build} is recorded` });
    if (r === 'not-failed') return refuseRoute(reply, 'conflict', { detail: `build ${body.build} has not failed its capture` });
    // The queue sends only a build a session runs (`nextCaptureJob`, slug capture-queue-sends-run-builds-only), so the answer
    // says when it goes, never that it goes on the next pass whatever runs.
    const queuedWords = `build ${body.build} is queued for its capture again: the test box gets it on the next pass while a session runs this build`;
    if (deps.notifyLog) {
      const actor = deps.cfg.authEnabled ? deviceActor(sessionAuth(req).device) : 'flag-off';
      notice({ kind: 'coord', sessionId: '', title: 'Claude Code build sent to capture again', runId: null,
        body: `${queuedWords}; by ${actor}` }, 'record-only', { degraded: 'capture re-queued, feed archive degraded' });
    }
    return buildsAnswer(reply, deps.coord, queuedWords);
  });

  /** `GET`/`POST /api/coord/caps` — the coordination cap becomes an
   *  OPERATOR DIAL. Before this, `CoordStore.setCaps` had no caller anywhere in
   *  `server/src`: the only way to change a cap was to hand-edit `coord.db`
   *  (D-1164). There were two caps then; the daily dispatch brake is retired
   *  (D-7068), and `maxConcurrentWorkers` is the one left.
   *
   *  NOT BOX-TOKEN, AND NOT `UNGATED` EITHER — two different facts, and this is
   *  the first route in the tree that needs them apart (D-1240). The box token
   *  gates MACHINE lanes: callers on the fleet host with no cookie jar, which is
   *  why every one of them is `requireMailToken`. An operator turning a dial in
   *  the PWA is not one, and gating a phone control on the fleet's shared secret
   *  would put it behind a secret the phone does not hold. Nor is this a release
   *  valve: `UNGATED`'s whole argument (D-282) is that the party locked out is
   *  the party holding the key, so a wedge's valve must not sit behind it — and
   *  raising a cap releases no wedge. It is an ordinary same-origin PWA write:
   *  session-gated when armed (deliberately absent from `auth/gate.ts`'s EXEMPT
   *  table), open dark, like every other write the console makes.
   *  `coord-pause-route.test.ts`'s `SESSION_ONLY` holds both halves against the
   *  source, in both directions.
   *
   *  THE `notConfigured` ARM THE PAUSE ROUTE ABOVE DELIBERATELY OMITS (D-1166).
   *  A pause is a marker file on the fleet host, so a box with no coordination
   *  database can still be paused and answering 501 there would be a lie about
   *  what the act needs. Caps are rows in `coord.db`, and `caps()` casts an
   *  undefined row rather than returning null — copying that handler's opening
   *  verbatim, the natural move since it is the only other `/api/coord/*` route,
   *  ships a route that throws on such a box.
   *
   *  THE READ HALF EXISTS BECAUSE NOTHING ELSE CARRIES THESE NUMBERS (D-1209).
   *  `capsUsage` is computed server-side and reaches the PWA nowhere;
   *  `CoordStatus` carries `pause`, `mail`, `reclaim` and `childReclaimAttention`
   *  (child-reclamation wave 4) — the last holding `runId`/`at` numbers of its
   *  own, but only for a child that currently needs the operator's attention,
   *  a cached list rather than a value re-derived on every tick. Caps are
   *  deliberately NOT added to that frame: `emitCoord` states it needs no
   *  try/catch precisely because it touches no `node:sqlite`.
   *
   *  THE REPLY IS THE CONFIRMATION, unlike the pause toggle one door up. That
   *  toggle refuses to be optimistic because a `{type:'coord'}` frame exists to
   *  settle it. No frame carries caps, so the honest answer is the stored value
   *  RE-READ after the write — never the value the caller sent, which is what
   *  they asked for and not what is now true. */
  /** The answer shape, defined ONCE and shared by both halves (coordinator
   *  ruling on wave 6, item 1): the read must not carry a copy of what the
   *  write answers. Typed as `CoordCapsView` so the two cannot drift silently —
   *  an inline object literal in either half would satisfy the compiler while
   *  saying something the other does not. */
  /** D-8920: `capNow` is the cap in force and where it comes from, from the one reader the dispatch door
   *  asks (`dispatch.ts#capNow`), over the doors' own host port. `caps` stays the STORED number, as an older console
   *  reads it. */
  const capsView = (store: NonNullable<Deps['coord']>): CoordCapsView & { capNow: CoordCapNow } =>
    ({ caps: store.caps(), usage: store.capsUsage(), updatedAt: store.capsUpdatedAt(), capNow: capNow(store, capPorts.hostMachine, capPorts.adaptiveLanePass) });
  /** D-8792: `view` (by default `capsView`) with the cap reader's two additive fields, `usage.waiting` (how many of
   *  `running`'s runs have a worker measured waiting or gone, over the same worker port the two doors use) and
   *  `usage.workingOnly` (whether the armed `cap-counts-working` row leaves them out). The readings are bounded by
   *  `WORKER_READINGS_DEADLINE_MS` and taken OUTSIDE the coordination serialiser: a caller holding it passes the view it
   *  read there. With no worker port, no reading was made, so neither field is sent: never a guessed 0 (review 2875 F9). */
  const capsViewMeasured = async (store: NonNullable<Deps['coord']>, view = capsView(store)): Promise<CoordCapsView> => {
    const readings = await workerReadings(store, capPorts.workerFacts);
    if (readings === null) return view;
    const { waiting, workingOnly } = capsMeasured(store, capPorts.hostMachine, readings, capCountsWorkingArmed(store), capPorts.adaptiveLanePass).usage;
    return waiting === undefined ? view : { ...view, usage: { ...view.usage, waiting, workingOnly: workingOnly === true } };
  };

  /**
   * `POST /api/coord/review-cap` (D-6795): the operator lifts the review-round cap for ONE work run, `{ run: <id> }`.
   * Caps-style: session-gated like `/api/coord/caps`, no box token, because no machine lane may lift a cap on its own
   * work. After it the run's next review opens as before. Idempotent; 404 for an id that is not a work run.
   */
  app.post('/api/coord/review-cap', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const coord = deps.coord;
    const run = (req.body as { run?: unknown } | null | undefined)?.run;
    if (!isPositiveDecimalSafeInteger(run)) {
      return refuseRoute(reply, 'bad-request', { detail: 'run must be a positive work run id' });
    }
    // Programme limits (spec 2026-12-07 §2.2): while the mode reads `on`, nothing lifts the hard limit; the operator changes
    // the programme's limits instead.
    if (coord.limitsMode() === 'on') {
      return refuseRoute(reply, 'review-lift-retired', { detail: 'programme limits are on: change the programme\'s review limits instead' });
    }
    const lifted = await coordMutex.run(async () => coord.liftReviewCap(run, Date.now()));
    if (!lifted) return refuseRoute(reply, 'not-found', { detail: `run ${run} is not a work run` });
    notice({ kind: 'coord', sessionId: '', title: 'review cap lifted', body: `run ${run}`, runId: run },
      'record-only', { degraded: 'cap lifted, feed archive degraded' });
    return reply.code(200).send({ ok: true, run, rounds: coord.reviewRounds(run), cap: REVIEW_ROUND_CAP, lifted: true } satisfies ReviewCapLiftAnswer);
  });

  /**
   * `GET /api/coord/review-cap/:id` (D-6910): the operator's sheet reads a work run's review-cap ask before lifting it,
   * through the refusal's own helper, so it shows what the notice said. Session-gated with no box token, like the lift.
   * 404 for an id that is not a work run, 400 for a bad id, and 503 `run-unreadable` when the store read fails (D-6912).
   */
  app.get('/api/coord/review-cap/:id', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const run = parseCanonicalPositiveSafeInteger((req.params as { id: string }).id);
    if (run === null) return refuseRoute(reply, 'bad-request', { detail: 'id must be a positive work run id' });
    const read = deps.coord.run(run);
    if (!read.ok) return refuseRoute(reply, 'run-unreadable', { detail: read.detail });
    const cap = read.run?.reviewCap ?? null;
    if (cap === null) return refuseRoute(reply, 'not-found', { detail: `run ${run} is not a work run` });
    const ask = await composeReviewCapAsk(deps.coord, deps.io, run, cap.rounds);
    const view: ReviewCapView = { ok: true, ask, askedAt: cap.askedAt, liftedAt: cap.liftedAt };
    return reply.code(200).send(view);
  });

  app.get('/api/coord/caps', async (_req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    return reply.code(200).send({ ok: true, ...(await capsViewMeasured(deps.coord)) });
  });

  app.post('/api/coord/caps', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const coord = deps.coord;
    // SHAPE FIRST, AND OUTSIDE THE MUTEX: a malformed body is decided by this
    // request alone, and queueing it behind a live dispatch would make the
    // answer depend on the fleet's weather (the reclaim route's own rule).
    // This is a shape probe only — the merge that is actually written is
    // recomputed under the lock below, so the caps it reads here do not matter.
    const shape = decideCaps(coord.caps(), req.body ?? {});
    // AN OLDER PWA'S SAVE OF A RETIRED DIAL (D-7068): accepted, written nowhere and recorded
    // nowhere — no cap that still exists moved. The answer is the current view, so that PWA settles on it.
    if (shape.ok === 'retired') return reply.code(200).send({ ok: true, ...(await capsViewMeasured(coord)) });
    if (!shape.ok) {
      return reply.code(400).send({ ok: false, error: 'bad-request', detail: shape.detail });
    }
    // THE READ-MODIFY-WRITE IS ONE CRITICAL SECTION, and that is the whole
    // reason the mutex is here (self-review MAJOR). A partial body means the
    // value written is `{...before, ...asked}`, so a merge base read OUTSIDE
    // the lock is a lost update rather than a style point: with a dispatch
    // holding the mutex across seconds of real ccd/tmux I/O, two operator saves
    // of DISJOINT dials both read `{3, 12}`, and the second thunk writes back
    // the first's field unchanged. `CoordMutex`'s own docstring names exactly
    // this hazard — "two dispatches can no longer both read the count before
    // either writes it" — and `POST /api/runs` puts its whole body inside for
    // the same reason.
    //
    // `before` is therefore read HERE, under the lock, and is what the feed
    // event reports: the "3 → 5" it prints is the transition that actually
    // happened rather than one composed from a reading taken before the wait.
    //
    // The thunk is `async` because `CoordMutex.run` takes `() => Promise<T>`;
    // the work inside it is synchronous, because `node:sqlite` is and this
    // store's synchrony is a stated concurrency invariant, not an accident to
    // be wrapped away.
    const { before, view } = await coordMutex.run(async () => {
      const current = coord.caps();
      const merged = decideCaps(current, req.body ?? {});
      // Unreachable: the same body passed the identical shape check above, and
      // `decideCaps`'s verdict depends on the BODY alone — `current` only
      // supplies the untouched fields. Thrown rather than swallowed, so if that
      // ever stops being true it is a 500 that says so and not a silent 200.
      if (merged.ok !== true) {
        throw new Error(`caps decision changed under the lock: ${merged.ok === false ? merged.detail : merged.ok}`);
      }
      // D-1169: the moment is L4's to supply — read INSIDE the mutex, so the
      // timestamp belongs to the write that actually won the lock.
      // D-8920: the cap in force before the write, read under the lock for `before`'s reason, and the
      // mode the body asked for written in the same statement as the number (`setCaps`, the one writer of both).
      const was = capNow(coord, capPorts.hostMachine, capPorts.adaptiveLanePass);
      coord.setCaps(merged.next, Date.now(), merged.mode);
      return { before: was, view: capsView(coord) };
    });
    // D-8792 (review 2875 F1): the worker readings are taken after the lock is released, never inside it.
    const measured = await capsViewMeasured(coord, view);
    // A `run_events` row would be WRONG here: there is no run, and
    // `recordRunEvent` writes `fromState === toState`, which `pushNewRuns`
    // skips outright — the row would land and be seen by nobody. The durable
    // feed is where a coordination change with no run belongs.
    //
    // Through the notice sink (D-5858), `'record-only'`: recorded whatever the presence, never pushed. A missing
    // `NotifyLog` degrades the RECORD and never the write; the archive's synchronous throw (`node:sqlite`) is caught
    // inside `notify`, and the seq `record()` minted is flushed whatever the archive does (D-1213). Refusing an
    // operator's write because the feed archive is unavailable would be the collapse, not the safety.
    // D-8920: a move to the derived cap carries the automatic cap's own once-only key
    // (`capAutomaticNotice`), so the pressure beat's record of that same cap (`FleetWatcher.noteAutomaticCap`) is not
    // written a second time. Any other move has no key: it is recorded every time.
    const automatic = capAutomaticNotice(view.caps, view.updatedAt ?? null, view.capNow);
    notice({
      kind: 'coord', sessionId: '',
      title: CAPS_FEED_TITLE,
      // D-8920: the cap in force on each side, in `capNowWord`'s words, so a move to or from the derived
      // cap reads as one (`workers automatic (16) → 12`), and an override changed reads as it always did (`3 → 5`).
      body: `workers ${capNowWord(before)} → ${capNowWord(view.capNow)}`,
      runId: null,
    }, 'record-only', { degraded: 'caps written, feed archive degraded', ...(automatic === null ? {} : { dedupeKey: automatic.dedupeKey }) });
    return reply.code(200).send({ ok: true, ...measured });
  });

  /** `GET`/`POST /api/coord/stall-watch` — the stall watch's level and quiet time become a choice the operator makes
   *  on the Settings page (stall watch settings, design 2026-10-05 §10). One path serves both verbs, as caps does, so
   *  one `SESSION_ONLY` entry covers the door.
   *
   *  NOT BOX-TOKEN, AND NOT `UNGATED`, for the caps dial's two reasons. The box token gates machine lanes, and an
   *  operator choosing a level in the PWA is not one; gating it on the fleet's shared secret would put it behind a key
   *  the PWA does not hold. Nor is it a release valve: raising the level releases no wedge, so `UNGATED`'s argument
   *  (D-282) does not apply. It is an ordinary same-origin PWA write: session-gated when `CCRC_AUTH` is armed (no row
   *  in `auth/gate.ts`'s EXEMPT table), open dark otherwise. `coord-pause-route.test.ts`'s `SESSION_ONLY` holds both
   *  halves against this file.
   *
   *  THE UNARMED BOX, said plainly, as the caps door's "open dark, like every other write the console makes" says it.
   *  With the gate unarmed, any process that reaches this server, a fleet session included, can change the level or
   *  the quiet time, as it can the caps. What stands against that is three things: no skill names this door (the
   *  forbid-mention cases in the coordinator, worker and reviewer suites); every change leaves a feed row naming its
   *  actor, `flag-off` when unarmed; and arming the gate. The worker a check is about is the session most motivated to
   *  lower the watch, which is why none of the three skills may name the path.
   *
   *  THE VIEW IS BUILT ONCE, by `stallWatchView`, and both halves send it (the `capsView` precedent). It composes and
   *  decides nothing: the resolver and the readers are L1's (`stallsettings.ts`). It never throws.
   *  - The resolution runs in its own `try`, and only that `try` claims a fallback. On a throw the reply carries what
   *    the sweeps' own catch runs: the fleet box's files and the built-in quiet time, with the fallback line's reason.
   *    A fallback the watcher reports (`watcher.stallFallback()`) is reported even when this one succeeded.
   *  - The resolved reading's stages are read inside that same `try`, beside the resolver, which reads the same
   *    stages for every chosen running level: a fault there is the resolution's, so it claims the fallback and the
   *    reply shows the files-only reading.
   *  - The view-only readers run in a second `try`, which claims no fallback: a throw there leaves `next` and
   *    `filesExceed` out and keeps the reading measured, and the sweeps are not affected, because they never call
   *    those readers. `{ measured: false }` means one thing, a registry that could not be listed; a reader fault never
   *    answers it, except when the files-only reading's own readers throw over the box arming, under a fallback,
   *    where no reading of the box can be stated and the `fallback` beside it names the fault.
   *  - The notice counts run in a third, so a count that fails answers `notices: { ok: false }`, never a 500.
   *  Each `try` warns once per standing fault and re-arms when it next succeeds, so a page polling every minute does
   *  not repeat the line.
   *
   *  THE WRITE IS DECIDED BY THE SERVER (departure `server-decides-the-confirm` (D-4033)). The body is decided by L1
   *  (`decideStallSettings`; unknown keys are refused, departure `unknown-keys-refused` (D-4029)). The route then
   *  measures what the write would do, from the row as it stands and the row the write will leave, against the
   *  listing it just took, and refuses a write that needs a confirm with 409 `confirm-required` until the body carries
   *  the effect's key (departure `confirm-on-stage-diff` (D-4034)). From the listing to the write there is no `await`,
   *  so no other request moves the row in between; the store still writes only over the row measured here, and a
   *  conflict is measured once more on the row it found. One synchronous transaction, so no `coordMutex` (departure
   *  `no-coord-mutex-for-stall-settings` (D-4030)). The reply re-reads the store, never the body.
   *
   *  THE FEED ROW names only what changed, and a write that changed nothing records nothing (departure
   *  `no-op-write-records-no-feed-event` (D-4031)). The actor is `deviceActor(sessionAuth(req).device)` when the gate
   *  is armed, the same call `server.ts`'s `pwaDec` makes; unarmed it is `flag-off`, the gate's own word, because the
   *  session reading does not consult the flag and would record a session nobody presented. The label is only ever
   *  handed to `deviceActor`, never branched on; `stall-settings-route.test.ts` holds that (M29). */
  const stallViewWarned = new Set<string>();
  /** One line per standing fault in one part of the view, re-armed when that part next succeeds. */
  const stallViewNote = (part: string, fault: string | null): void => {
    if (fault === null) { stallViewWarned.delete(part); return; }
    if (stallViewWarned.has(part)) return;
    stallViewWarned.add(part);
    try {
      console.warn(`ccrc-server: stall-watch view: ${part} failed (${fault})`);
    } catch { /* a log line must not fail the view */ }
  };
  /** A thrown value's message, cut to 200 characters, composed as the sweeps' catch composes its own: a fixed word
   *  stands when even reading the error throws. */
  const stallFaultReason = (err: unknown): string => {
    try {
      return (err instanceof Error ? err.message : String(err)).slice(0, 200);
    } catch {
      return 'an unreadable fault';
    }
  };

  const stallWatchView = (
    store: CoordStore, names: readonly string[] | null, now: number,
    watcherFallback: { readonly at: number; readonly reason: string } | null,
  ): StallWatchView => {
    // The resolution, as `stallResolveNow` runs it. With no listing it is still taken, over an empty one, for the
    // quiet time alone, which reads no flag of the box (§6.2); `effective` then stays unmeasured.
    let chosen: StallWatchView['chosen'] = { level: 'unreadable', quietMs: 'unreadable', updatedAt: null, stored: 'unreadable' };
    let resolution: { readonly box: StallBoxArming; readonly r: StallResolved; readonly stages: StallWatchStages } | null = null;
    let ownFault: string | null = null;
    try {
      const parsed = parseStallSettings(store.stallSettings());
      chosen = {
        level: parsed.level.kind === 'follow' ? 'follow' : parsed.level.kind === 'chosen' ? parsed.level.level : 'unreadable',
        quietMs: parsed.quiet.kind === 'default' ? 'default' : parsed.quiet.kind === 'set' ? parsed.quiet.ms : 'unreadable',
        updatedAt: parsed.updatedAt,
        stored: parsed.stored,
      };
      const box = stallBoxArmingOf(names ?? [], names !== null && names.includes(MAIL_DISABLED_MARKER));
      const r = resolveStallWatch(box, parsed);
      resolution = { box, r, stages: stallStages(r.arming) };
    } catch (err) {
      ownFault = stallFaultReason(err);
    }
    stallViewNote('the resolution', ownFault);
    const fallback = watcherFallback ?? (ownFault === null ? null : { at: now, reason: ownFault });
    // Under any fallback the reply shows what the sweeps' catch runs: the files alone and the built-in quiet time.
    const applied = fallback === null ? resolution : null;

    let effective: StallWatchEffective = { measured: false };
    let readerFault: string | null = null;
    if (names !== null) {
      try {
        if (applied !== null) {
          // Every field of the reading comes from the first `try`, so only `next` and `filesExceed` can be left out.
          const { box, r, stages } = applied;
          effective = { measured: true, level: r.effective, files: r.files, source: r.levelSource, stages, held: r.held };
          effective = { measured: true, level: r.effective, files: r.files, source: r.levelSource, stages, held: r.held,
            next: stallNextStep(r.arming, r.chosen), filesExceed: stallFilesExceed(box, r) };
        } else {
          // The files-only reading: neither the parse nor the resolver, so neither fault can reach it.
          const box = stallBoxArmingOf(names, names.includes(MAIL_DISABLED_MARKER));
          const level = stallLevelOf(box);
          const stages = stallStages(box);
          const held = stallBoxHeld(box);
          effective = { measured: true, level, files: level, source: 'files', stages, held };
          effective = { measured: true, level, files: level, source: 'files', stages, held,
            next: stallNextStep(box, null), filesExceed: false };
        }
      } catch (err) {
        readerFault = stallFaultReason(err);
      }
    }
    stallViewNote('a view reader', readerFault);

    let notices: StallWatchView['notices'] = { ok: false };
    let countFault: string | null = null;
    try {
      const since = now - STALL_NOTICE_WINDOW_MS;
      const read = store.stallObservationsSince(since);
      if (read.ok) notices = { ok: true, since, windowMs: STALL_NOTICE_WINDOW_MS, counts: stallNoticeCounts(read.rows) };
      else countFault = read.detail.slice(0, 200);
    } catch (err) {
      countFault = stallFaultReason(err);
    }
    stallViewNote('the notice counts', countFault);

    return {
      chosen,
      effective,
      quiet: {
        effectiveMs: applied === null ? STALL_QUIET_MS : applied.r.quietMs,
        builtInMs: STALL_QUIET_MS,
        minMs: STALL_QUIET_MIN_MS,
        maxMs: STALL_QUIET_MAX_MS,
        stepMs: STALL_QUIET_STEP_MS,
        source: applied === null ? 'default' : applied.r.quietSource,
      },
      notices,
      fallback,
    };
  };

  app.get('/api/coord/stall-watch', async (_req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const coord = deps.coord;
    const names = await deps.io.readdir(deps.cfg.registryDir);
    return reply.code(200).send({ ok: true, ...stallWatchView(coord, names, Date.now(), watcher?.stallFallback() ?? null) });
  });

  // The unarmed disk lanes' shadow journal (D-6861), read only: what `expire-child`, `stale-archive` and
  // `nested-rescue` would have done, newest first, kept past the feed's 2000 rows. `?lane=`, `?subject=`, `?limit=`.
  app.get('/api/coord/shadow-journal', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const q = decideShadowJournalQuery(req.query as Record<string, unknown>);
    if (!q.ok) return refuseRoute(reply, 'bad-request', { detail: q.detail });
    // A path and a detail came off a session's workspace: masked before they leave (D-5995).
    return reply.code(200).send({ ok: true, rows: (deps.masker ?? SHAPE_ONLY_MASKER).maskDeep(deps.coord.shadowVerdicts(q, Date.now())) });
  });

  app.post('/api/coord/stall-watch', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const coord = deps.coord;
    const decided = decideStallSettings(req.body);
    if (!decided.ok) return reply.code(400).send({ ok: false, error: 'bad-request', detail: decided.detail });
    const names = await deps.io.readdir(deps.cfg.registryDir);
    // From here to the write there is no `await`.
    const at = Date.now();
    let expected = coord.stallSettings();
    let written: Extract<StallSettingsWrite, { kind: 'written' }> | null = null;
    // Measured at most twice: on the row read here, and once more on the row a conflict found.
    for (let measure = 0; measure < 2 && written === null; measure++) {
      // An effect measured on a row that could not be read would be measured on the wrong row: refused, Fastify's
      // 500, and nothing written.
      if (expected.kind === 'unreadable') throw new Error(`stall settings unreadable, nothing written: ${expected.detail}`);
      const effect: StallWriteEffect = names === null ? { measured: false } : stallWriteEffect(
        stallBoxArmingOf(names, names.includes(MAIL_DISABLED_MARKER)), stallUnheldBoxOf(names),
        expected, stallSettingsAfter(expected, decided.patch, at));
      const effectKey = stallEffectKey(effect, parseStallSettings(expected).updatedAt);
      if (stallNeedsConfirm(effect) && decided.confirm !== effectKey) {
        const refusal: StallConfirmRequired = { ok: false, error: 'confirm-required', effect, effectKey };
        return reply.code(409).send(refusal);
      }
      const w = coord.setStallSettings(decided.patch, at, expected);
      if (w.kind === 'written') written = w;
      else expected = w.before;
    }
    if (written === null) throw new Error('stall settings changed outside the server twice during one write; nothing written');
    const change = stallSettingsChange(written.before, written.after);
    // Through the notice sink (D-5858), `'record-only'`, as the caps door's row. The ring check stays here so that the
    // actor is read only when there is a ring to record it in, as before.
    if (change !== null && deps.notifyLog) {
      const actor = deps.cfg.authEnabled ? deviceActor(sessionAuth(req).device) : 'flag-off';
      notice({ kind: 'coord', sessionId: '', title: 'stall watch changed', body: `${change}; by ${actor}`, runId: null },
        'record-only', { degraded: 'stall watch settings written, feed archive degraded' });
    }
    return reply.code(200).send({ ok: true, ...stallWatchView(coord, names, Date.now(), watcher?.stallFallback() ?? null) });
  });

  /** `GET`/`POST /api/coord/collect-lane` — the temp-root collector's switch on the Settings page (path-identity spec
   *  2026-10-12 §5.6). One path serves both verbs, as the caps and stall-watch doors do, so one `SESSION_ONLY` entry
   *  covers the door.
   *
   *  NOT BOX-TOKEN, AND NOT `UNGATED`, for the caps dial's two reasons.
   *  - No machine lane calls it, so the fleet's shared secret is the wrong key.
   *  - Arming starts a deleting lane rather than releasing a wedge, so the release-valve argument does not apply.
   *  It is session-gated when `CCRC_AUTH` is armed (no row in `auth/gate.ts`'s EXEMPT table) and open dark, with one
   *  stricter refusal. The POST answers 403 `sign-in-unarmed` to `live` while sign-in is dark, because arming unattended
   *  deletion needs a signed-in operator. It refuses only after the body parses, so an empty body answers the same dark
   *  and armed, which the gate's property sweep holds. No skill names this door.
   *
   *  THE HANDLERS MEASURE AND MAP; L1 DECIDES (`collectLane.ts`). L1 owns the body, the confirm key over every safety
   *  fact, the POST's order of answers, the change sentence, the write proof and the view.
   *  - Each verb reads the connection epoch and lists the registry (its ONE `await`). Then it reads the epoch again,
   *    the node, the row, the journal, both capabilities and the counts. From the listing's return to the reply there
   *    is no `await`. So every fact a key binds is read after the listing, and a write that landed during it makes an
   *    earlier key stale: Off wins over a concurrent Live. One synchronous transaction, so no `coordMutex`, for the
   *    stall-watch door's reason.
   *  - The one writer is `CoordStore.setCollectLane`. It appends the generation to the journal before it updates the
   *    row, inside one transaction. A refusal or a no-op consumes no generation (§5.2).
   *  - A 200 follows only a synchronous re-read that proves the requested state. When the store answered written and
   *    the re-read does not prove it, the feed row stands and the answer is 503 `write-failed`.
   *  - A throw from the store before its append (a defect, or `BEGIN IMMEDIATE` still busy past `busy_timeout`) is
   *    caught around the one store call and answers 503 `write-failed` too, never a 500. The store keeps propagating
   *    it; only the answer is mapped here, and the driver's message stays in the log line, off the wire.
   *  - A refusal carries `{ok, error, detail?}` and never a path or an errno. The two confirm answers carry the sheet's
   *    facts and the key. A failed write, an unproved write and a store `not-coherent` each log one bounded line
   *    through `console.warn`. A refusal over a standing control fault logs nothing more here: the GET's latch below
   *    and the lane's own warn latches already log that fault once.
   *  - The GET answers 503 `state-unmeasurable` for an absent row alone, because the server never inserts one. Every
   *    other unmeasurable state is a 200 with a safety-stopped view, warned once per standing fault.
   *
   *  THE COUNTS are `watcher.currentCollectCounts()`. A server registered with no watcher reads as "not measured yet"
   *  (`attention: null`). That is the same answer as a watcher whose lane has not been populated: one null for both,
   *  said here.
   *
   *  THE FEED ROW is written on a change only. Its `kind` is coord and its title is `COLLECT_SETTING_FEED_TITLE`, never
   *  the lane's own transition title. Its actor is the session's when the gate is armed and `flag-off` dark. The
   *  session's label is only handed to `deviceActor`, never branched on; `collect-lane-route.test.ts` holds that.
   *
   *  An Off accepted after an act's argv was handed to ccd cannot stop that act. The 200's notice says the choice
   *  applies from the collector's next check. */
  const collectViewWarned = new Set<string>();
  /** The collector door's log line: prefixed, bounded, and never a failure of the reply. */
  const collectWarn = (line: string): void => {
    try {
      console.warn(`ccrc-server: collect-lane: ${line.slice(0, 300)}`);
    } catch { /* a log line must not fail the reply */ }
  };
  /** One line per standing fault in one part of the view, re-armed when that part next reads clean. This is the
   *  stall-watch view's latch, so a page polling every minute does not repeat the line. */
  const collectViewNote = (part: string, fault: string | null): void => {
    if (fault === null) { collectViewWarned.delete(part); return; }
    if (collectViewWarned.has(part)) return;
    collectViewWarned.add(part);
    collectWarn(`view: ${part} is ${fault}`);
  };
  /** The control state's fault, as a bounded log phrase: null when coherent. */
  const collectControlFault = (c: CollectLaneControl): string | null =>
    c.kind === 'coherent' ? null
      : c.kind === 'mismatch' ? `a mismatch (journal maximum ${c.journalMax}, database generation ${c.rowGeneration})`
        : `unmeasurable (${c.why})`;
  /** A refusal body, `{ok, error, detail?}`: never a path, never an errno. */
  const collectRefuse = (reply: FastifyReply, error: CollectLaneRouteRefusal, detail?: string) =>   // D-5381: REFUSAL_STATUS's
    reply.code(REFUSAL_STATUS[error]).send(detail === undefined ? { ok: false, error } : { ok: false, error, detail });

  app.get('/api/coord/collect-lane', async (_req, reply) => {
    if (!deps.coord || !deps.collectLane) return notConfigured(reply);
    const coord = deps.coord;
    const lane = deps.collectLane;
    const link = deps.fleetIdentity ?? NO_FLEET_IDENTITY;
    const before = link.epochNow();
    const switches = await collectSwitches(deps.io, deps.cfg.registryDir);
    // From the listing's return to the reply there is no `await`.
    const read = collectControlNow({ coord, journal: lane.journal });
    collectViewNote('the control state', collectControlFault(read.control));
    const row = read.row;
    if (row.kind === 'absent') {
      return collectRefuse(reply, 'state-unmeasurable',
        'the collector setting row is absent, and the server never inserts one');
    }
    const journal = read.journal;
    // `not-configured` is the lane's word for a server built without the journal, which answered 501 above. The view
    // admits no such read (`CollectLaneViewInput`), so it is narrowed here, never folded.
    if (journal.kind === 'not-configured') return notConfigured(reply);
    return reply.code(200).send({ ok: true, ...collectLaneView({
      row, journal, switches, epoch: { before, after: link.epochNow() }, node: link.current(),
      caps: collectLaneCaps(deps.fleetState), counts: watcher?.currentCollectCounts() ?? null, notice: null,
    }) });
  });

  app.post('/api/coord/collect-lane', async (req, reply) => {
    const parsed = decideCollectLaneBody(req.body);
    if (!parsed.ok) return collectRefuse(reply, 'bad-request', parsed.detail);
    if (!deps.coord || !deps.collectLane) return notConfigured(reply);
    const coord = deps.coord;
    const lane = deps.collectLane;
    const request = parsed.request;
    if (request.choice === 'live' && !(deps.cfg.authEnabled && sessionAuth(req).reason === 'session')) {
      return collectRefuse(reply, 'sign-in-unarmed');
    }
    const link = deps.fleetIdentity ?? NO_FLEET_IDENTITY;
    const before = link.epochNow();
    const switches = await collectSwitches(deps.io, deps.cfg.registryDir);
    // From the listing's return to the reply there is no `await`: every fact below is read after the listing.
    const epoch = { before, after: link.epochNow() };
    const node = link.current();
    const read = collectControlNow({ coord, journal: lane.journal });
    const caps = collectLaneCaps(deps.fleetState);
    const counts = watcher?.currentCollectCounts() ?? null;
    const decided = decideCollectLanePost({
      request, row: read.row, journal: read.journal, switches, epoch, node, caps, boot: lane.bootNonce, counts,
    });
    if (decided.kind === 'unmeasurable') return collectRefuse(reply, 'state-unmeasurable', decided.detail);
    if (decided.kind === 'marker') return collectRefuse(reply, 'marker-still-controls');
    if (decided.kind === 'confirm') return reply.code(409).send(decided.body);
    let w: ReturnType<typeof coord.setCollectLane>;
    try {
      w = coord.setCollectLane(decided.request, Date.now(), lane.journal);
    } catch (err) {
      collectWarn(`the ${decided.request.kind} write could not begin (${err instanceof Error ? err.message : String(err)})`);
      return collectRefuse(reply, 'write-failed', 'the write could not begin');
    }
    if (w.kind === 'refused') {
      if (w.code === 'conflict') return collectRefuse(reply, 'conflict', w.detail);
      if (w.code === 'marker-still-controls') return collectRefuse(reply, 'marker-still-controls', w.detail);
      // `not-coherent` is the answer to the latch's retire, which this door never sends. It is logged, and refused
      // as unmeasurable.
      if (w.code === 'not-coherent') {
        collectWarn(`the store refused a ${decided.request.kind} write as not coherent: ${w.detail}`);
      }
      return collectRefuse(reply, 'state-unmeasurable', w.detail);
    }
    if (w.kind === 'failed') {
      collectWarn(`the ${decided.request.kind} write failed at its ${w.phase} step (${w.code}); nothing is proved written`);
      return collectRefuse(reply, 'write-failed', `the write failed at its ${w.phase} step`);
    }
    const change = w.kind === 'written' ? collectLaneSettingChange(w.before, w.after, w.journalBefore) : null;
    // Through the notice sink (D-5858), `'record-only'`, as the stall-watch door's row (the actor read only with a ring).
    if (change !== null && deps.notifyLog) {
      const actor = deps.cfg.authEnabled ? deviceActor(sessionAuth(req).device) : 'flag-off';
      notice({ kind: 'coord', sessionId: '', title: COLLECT_SETTING_FEED_TITLE, body: `${change}; by ${actor}`, runId: null },
        'record-only', { degraded: 'collector setting written, feed archive degraded' });
    }
    const proof = collectControlNow({ coord, journal: lane.journal });
    const proofRow = proof.row;
    const proofJournal = proof.journal;
    // `not-configured` cannot be reached here (501 above); the view admits no such read, so it is narrowed, never folded.
    if (!collectLaneWriteProved(decided.request, w.kind === 'written' ? w.generation : null, proofRow, proofJournal)
      || proofRow.kind === 'absent' || proofJournal.kind === 'not-configured') {
      collectWarn(`a ${decided.request.kind} write answered ${w.kind}, and the re-read after it does not show the requested state`);
      return collectRefuse(reply, 'write-failed', 'the re-read after the write does not show the requested state');
    }
    return reply.code(200).send({ ok: true, ...collectLaneView({
      row: proofRow, journal: proofJournal, switches, epoch, node, caps, counts, notice: COLLECT_LANE_APPLIES_TEXT,
    }) });
  });

  /** `GET`/`POST /api/coord/dispatch-abandon` (D-7319): the Settings switch of the act that abandons a dispatch that
   *  never came back (`abandonDeadDispatch.ts`). One path for both verbs, the stall-watch door's shape, so one gate entry
   *  covers it: session-gated when `CCRC_AUTH` is armed, open dark, no box token (no machine lane calls it). The view is
   *  `dispatchAbandonViewOf`'s (L1): only an exact `on` reads armed. The POST takes `{choice:'on'|'off'}` and nothing
   *  else, writes the one row, and records the change in the feed (`record-only`), as the stall watch's door does. */
  app.get('/api/coord/dispatch-abandon', async (_req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    return reply.code(200).send({ ok: true, ...dispatchAbandonViewOf(deps.coord.dispatchAbandonSetting(), deps.cfg.dispatchAbandonMs) });
  });

  app.post('/api/coord/dispatch-abandon', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const coord = deps.coord;
    const body = req.body;
    const keys = body !== null && typeof body === 'object' && !Array.isArray(body) ? Object.keys(body) : null;
    const choice = keys !== null && keys.length === 1 && keys[0] === 'choice' ? (body as { choice: unknown }).choice : undefined;
    if (!isDispatchAbandonChoice(choice)) {
      return refuseRoute(reply, 'bad-request', { detail: "the body is {choice:'on'|'off'} and nothing else" });
    }
    const before = dispatchAbandonViewOf(coord.dispatchAbandonSetting(), deps.cfg.dispatchAbandonMs);
    if (before.stored === 'unreadable') {
      return refuseRoute(reply, 'state-unreadable', { detail: before.detail ?? 'the switch could not be read' });
    }
    const after = dispatchAbandonViewOf(coord.setDispatchAbandon(choice, Date.now()), deps.cfg.dispatchAbandonMs);
    if (before.stored !== after.stored && deps.notifyLog) {
      const actor = deps.cfg.authEnabled ? deviceActor(sessionAuth(req).device) : 'flag-off';
      notice({ kind: 'coord', sessionId: '', title: 'dispatch abandon changed', runId: null,
        body: `abandoning dispatches that never came back: ${before.stored} -> ${after.stored}; by ${actor}` },
      'record-only', { degraded: 'dispatch abandon switch written, feed archive degraded' });
    }
    return reply.code(200).send({ ok: true, ...after });
  });

  /** `GET`/`POST /api/coord/lane-arm` (D-8274; spec 2026-10-28 R-6): Settings › Automation › Shadow lanes, the one switch of
   *  each lane that ships in shadow. One path for both verbs, the dispatch-abandon door's shape: session-gated when
   *  `CCRC_AUTH` is armed, open dark, no box token (no machine lane calls it, and no skill names it). The view is L1's
   *  (`laneArm.ts`): a lane is live on an exact `live` only. The POST takes `{lane, choice, confirm?}` and nothing else, and
   *  answers in the collector door's order: a bad body first; Live on a row whose gate stands is 409 `lane-gated`, its reason
   *  in `detail` (review 2003 F3); Live with no signed-in operator is 403 `sign-in-unarmed`
   *  (dark included), before any read; an unreadable row is 503 `state-unreadable`; Live on a W1a row before the replay quiz's
   *  baseline row exists is 409 `baseline-missing` (W0-28; 503 `state-unreadable` when that cannot be read); Live on a floored
   *  row (`flows-engine`) whose shadow record is below `LANE_ARM_RECORD_MIN` is 409 `shadow-record-short` (Kit wave 15; 503
   *  `state-unreadable` when the count cannot be read); Live whose key is missing or stale is
   *  409 `confirm-required` with the facts the server read and the key that binds them; then the one write, a record-only
   *  feed row naming the actor on a change, and the rows read after it. */
  app.get('/api/coord/lane-arm', async (_req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const coord = deps.coord;
    return reply.code(200).send({ ok: true, ...laneArmViewOf((lane) => coord.laneArmSetting(lane), quizCardReads(coord.db)) });
  });

  app.post('/api/coord/lane-arm', async (req, reply) => {
    const parsed = decideLaneArmBody(req.body);
    if (!parsed.ok) return refuseRoute(reply, 'bad-request', { detail: parsed.detail });
    if (!deps.coord) return notConfigured(reply);
    const coord = deps.coord;
    const { lane } = parsed.request;
    const before = laneArmRowViewOf(lane, coord.laneArmSetting(lane));
    const signedIn = deps.cfg.authEnabled && sessionAuth(req).reason === 'session';
    const decided = decideLaneArmPost({ request: parsed.request, row: before, signedIn, baseline: quizBaselineRead(coord.db),
      recorded: coord.flowShadowSends() });
    if (decided.kind !== 'write') return sendLaneArmRefusal(reply, decided);
    const actor = deps.cfg.authEnabled ? deviceActor(sessionAuth(req).device) : 'flag-off';
    writeLaneArm(coord, notice, { lane: decided.lane, choice: decided.choice, before, actor, at: Date.now(),
      degraded: 'shadow lane switch written, feed archive degraded' });
    return reply.code(200).send({ ok: true, ...laneArmViewOf((l) => coord.laneArmSetting(l), quizCardReads(coord.db)) });
  });

  /** `GET`/`POST /api/coord/run-close` (D-8077; spec 2026-11-04 §12.3, A15; the runs rebuild, Task 26): the operator's three-state
   *  control (off, shadow, on) over each run-close lane group, the Advanced rows' one source. The GET answers each group's state
   *  word, its would-close list from the lane's last reading, and its closes and refusals of the last 7 days (`runCloseViewOf`,
   *  L1). The POST takes `{group, choice}` and nothing else. One path for both verbs, the dispatch-abandon door's shape:
   *  session-gated when `CCRC_AUTH` is armed, open dark, no box token, so no coordinator and no session can arm a lane. While
   *  coordination or reclamation is paused, or the registry will not list, `on` is refused (o12); `off` and `shadow` never are.
   *  A change is a record-only feed row naming the actor. */
  const runCloseNow = async (coord: NonNullable<typeof deps.coord>): Promise<{ view: RunCloseView; names: readonly string[] | null; unreadable: string | null }> => {
    const read = await deps.io.readdirMeasured(deps.cfg.registryDir);
    const names = read.ok ? read.entries : null;
    const setting = coord.runCloseSetting();
    const now = Date.now();
    const since = now - RUN_CLOSE_TALLY_MS;
    const view = runCloseViewOf({
      names,
      choices: setting.kind === 'row'
        ? { 'never-started': setting.neverStarted, 'claimant-crashed': setting.claimantCrashed, 'claimant-gone': setting.claimantGone, idle: setting.idle }
        : { 'never-started': 'shadow', 'claimant-crashed': 'shadow', 'claimant-gone': 'shadow', idle: 'shadow' },
      updatedAt: setting.kind === 'row' ? setting.updatedAt : null,
      reading: watcher?.runVerdicts.reading() ?? null,
      closed7d: closedByGroup(coord.sweepClosesBetween(since, now + 1)),
      refused7d: coord.runCloseRefusalCounts(since),
      nowMs: now,
    });
    return { view, names, unreadable: setting.kind === 'unreadable' ? setting.detail : null };
  };
  app.get('/api/coord/run-close', async (_req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const { view, unreadable } = await runCloseNow(deps.coord);
    if (unreadable !== null) return refuseRoute(reply, 'state-unreadable', { detail: unreadable });
    return reply.code(200).send({ ok: true, ...view });
  });

  app.post('/api/coord/run-close', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const coord = deps.coord;
    const body = req.body as { group?: unknown; choice?: unknown } | null | undefined;
    if (typeof body !== 'object' || body === null || Array.isArray(body) || Object.keys(body).sort().join() !== 'choice,group'
      || !isRunCloseGroup(body.group) || !isRunCloseChoice(body.choice)) {
      return refuseRoute(reply, 'bad-request', { detail: "the body is {group:'never-started'|'claimant-crashed'|'claimant-gone'|'idle', choice:'off'|'shadow'|'on'} and nothing else" });
    }
    const { group, choice } = body;
    const before = await runCloseNow(coord);
    if (before.unreadable !== null) return refuseRoute(reply, 'state-unreadable', { detail: before.unreadable });
    // o12: nothing is armed while the lanes are held. `off` and `shadow` are the safe directions and always go through.
    if (choice === 'on') {
      const held = runCloseHeldOf(before.names);
      if (held !== null) return refuseRoute(reply, before.names === null ? 'registry-unread' : 'coordination-paused', { detail: held });
    }
    const was = before.view.groups.find((g) => g.group === group)!.choice;
    coord.setRunCloseChoice(group, choice, Date.now());
    const after = await runCloseNow(coord);
    if (was !== choice && deps.notifyLog) {
      const actor = deps.cfg.authEnabled ? deviceActor(sessionAuth(req).device) : 'flag-off';
      notice({ kind: 'coord', sessionId: '', title: 'run close changed', runId: null,
        body: `the ${group} run-close group: ${was} -> ${choice}; by ${actor}` },
      'record-only', { degraded: 'run-close switch written, feed archive degraded' });
    }
    return reply.code(200).send({ ok: true, ...after.view });
  });

  /** `GET`/`POST /api/coord/scope-sweep` (D-7994): the door of the Settings card over the sweep's two switches. The GET
   *  reads them from the registry listing; `scope-sweep-live` has no writer, so it is only read. The POST takes
   *  `{on: boolean}` and nothing else, and runs `ccd scope-sweep-busy --state on|off` through the agent's whitelist, the
   *  busy arm's one writer, then answers what the registry reads NOW, the authoritative answer. One path for both verbs,
   *  the stall-watch door's shape: session-gated when `CCRC_AUTH` is armed, no box token, so no coordinator can arm a stop
   *  of processes. A change is a record-only feed row naming the actor. No `notConfigured` arm: neither verb touches the
   *  coordination database. */
  const scopeSweepNow = async (): Promise<ScopeSweepView> => {
    const read = await deps.io.readdirMeasured(deps.cfg.registryDir);
    return scopeSweepViewOf(read.ok ? read.entries : null);
  };
  app.get('/api/coord/scope-sweep', async (_req, reply) => reply.code(200).send({ ok: true, ...await scopeSweepNow() }));

  app.post('/api/coord/scope-sweep', async (req, reply) => {
    const body = req.body as { on?: unknown } | null | undefined;
    if (typeof body !== 'object' || body === null || Object.keys(body).join() !== 'on' || typeof body.on !== 'boolean') {
      return refuseRoute(reply, 'bad-request', { detail: 'the body is {on: boolean} and nothing else' });
    }
    if (!ccdCan(deps.fleetState, 'scopeSweepBusy')) return refuseRoute(reply, 'unsupported');
    const before = await scopeSweepNow();
    const res = await deps.runCcd(CCD_ARGV.scopeSweepBusy(body.on ? 'on' : 'off'));
    // D-6840: the not-ran arm FIRST: a verb that never ran said nothing, so its forged code is not read as its refusal.
    if (res.ran === false) return refuseRoute(reply, 'fleetFailed', { detail: notRanSentence('ccd scope-sweep-busy', res) });
    if (!res.ok) return refuseRoute(reply, 'fleetFailed', { stderr: res.stderr });
    const after = await scopeSweepNow();
    if (before.busy !== after.busy && deps.notifyLog) {
      const actor = deps.cfg.authEnabled ? deviceActor(sessionAuth(req).device) : 'flag-off';
      notice({ kind: 'coord', sessionId: '', title: 'scope sweep busy arm changed', runId: null,
        body: `stopping a dead session's busy scopes: ${before.busy} -> ${after.busy}; by ${actor}` },
      'record-only', { degraded: 'scope sweep busy switch written, feed archive degraded' });
    }
    return reply.code(200).send({ ok: true, ...after });
  });

  /** `GET`/`POST /api/coord/delegation-adopt` (D-8112, D-8113, D-8114): the operator's door over the delegation
   *  lane's adoption switch. The GET answers the marker from one registry listing, the two capabilities the rule reads from the fleet
   *  box's measured `ccd caps`, what a tap of each direction would be refused with, and the lane's last pass (its counts and the
   *  bounded list of worktrees it would keep), all decided in L1 (`delegation-adopt-switch.ts`). The POST takes `{on: boolean}` and
   *  nothing else; it refuses with the rule's word and changes nothing, or runs `ccd delegation-adopt --state on|off` through the
   *  agent's whitelist, the marker's one writer, and answers the view read after the verb ran. Session-gated when `CCRC_AUTH` is
   *  armed, no box token (`coord-pause-route.test.ts`'s `SESSION_ONLY`): the operator's gate (O5-7 (a)), never a coordinator's.
   *  Open dark, with the collect-lane door's stricter refusal (review 1659 F2): `on` answers 403 `sign-in-unarmed` unless sign-in is
   *  armed and the caller holds a session, because arming fleet-wide adoption needs a signed-in operator; `off` stays open. The
   *  route measures that and L1 decides on it, only after the body parses, so an empty body answers the same dark and armed (the
   *  gate's property sweep), and before any I/O, as collect-lane refuses `live` (review 1665 N8). A change is a record-only feed row naming the actor. No `notConfigured` arm: the verb touches no
   *  coordination row. */
  const signedInOf = (req: FastifyRequest): boolean => deps.cfg.authEnabled && sessionAuth(req).reason === 'session';
  const delegationAdoptNow = async (signedIn: boolean): Promise<DelegationAdoptView> => {
    const read = await deps.io.readdirMeasured(deps.cfg.registryDir);
    const health = watcher?.currentDelegationHealth();
    return delegationAdoptViewOf(read.ok ? read.entries : null, deps.fleetState?.ccdVerbs ?? null,
      health === undefined ? null : delegationAdoptionHealthOf(health), signedIn);
  };
  app.get('/api/coord/delegation-adopt', async (req, reply) => reply.code(200).send({ ok: true, ...await delegationAdoptNow(signedInOf(req)) }));

  app.post('/api/coord/delegation-adopt', async (req, reply) => {
    const body = req.body as { [K in keyof DelegationAdoptRequest]?: unknown } | null | undefined;
    if (typeof body !== 'object' || body === null || Object.keys(body).join() !== 'on' || typeof body.on !== 'boolean') {
      return refuseRoute(reply, 'bad-request', { detail: 'the body is {on: boolean} and nothing else' });
    }
    const request: DelegationAdoptRequest = { on: body.on };
    const signedIn = signedInOf(req);
    const unsigned = delegationAdoptSignInRefusal(request.on, signedIn);
    if (unsigned !== null) return refuseRoute(reply, unsigned, { detail: 'turning adoption on needs a signed-in operator' });
    const before = await delegationAdoptNow(signedIn);
    const refusal = before.refused[request.on ? 'on' : 'off'];
    if (refusal !== null) return refuseRoute(reply, refusal, { detail: `the fleet box's ccd caps: switch ${before.caps.verb}, check ${before.caps.audit}` });
    // The exec path's verb gate (`verb-gate.test.ts` pins one at every `CCD_ARGV` call site; review 1659 F4). It reads the same
    // caps list the rule just read, and no I/O can run between, so it never refuses what the rule let through: it is the census's gate,
    // not a re-check. With caps unread it permits (`verbRow`), which is what lets `off` through, as the rule wants.
    if (!ccdCan(deps.fleetState, 'delegationAdopt')) return refuseRoute(reply, 'fleet-switch-missing');
    const res = await deps.runCcd(CCD_ARGV.delegationAdopt(request.on ? 'on' : 'off'));
    // D-6840: the not-ran arm FIRST: a verb that never ran said nothing, so its forged code is not read as its refusal.
    if (res.ran === false) return refuseRoute(reply, 'fleetFailed', { detail: notRanSentence('ccd delegation-adopt', res) });
    if (!res.ok) return refuseRoute(reply, 'fleetFailed', { stderr: res.stderr });
    const after = await delegationAdoptNow(signedIn);
    if (before.state !== after.state && deps.notifyLog) {
      const actor = deps.cfg.authEnabled ? deviceActor(sessionAuth(req).device) : 'flag-off';
      notice({ kind: 'coord', sessionId: '', title: 'delegation keep switch changed', runId: null,
        body: `keeping finished delegated worktrees: ${before.state} -> ${after.state}; by ${actor}` },
      'record-only', { degraded: 'delegation keep switch written, feed archive degraded' });
    }
    return reply.code(200).send({ ok: true, ...after });
  });

  /** `GET`/`POST /api/coord/roll-idle` — Settings › Automation › "Roll idle sessions" (D-7453, the operator's rulings of
   *  2026-10-29): `coordinators` (the default, ON) or `off`. Session-gated when sign-in is armed, open dark, as the
   *  stall-watch door is: no machine lane calls it, and turning it on releases nothing a signed-in operator has not
   *  already ruled. The one writer is `CoordStore.setRollTargets`; a change is a record-only feed row naming the actor. */
  const rollIdleView = (coord: NonNullable<typeof deps.coord>): { targets: ClaudeRollTargets | null; default: ClaudeRollTargets; choices: readonly ClaudeRollTargets[] } =>
    ({ targets: rollTargetsOf(coord.rollSettings()), default: CLAUDE_ROLL_TARGETS_DEFAULT, choices: CLAUDE_ROLL_TARGETS });

  app.get('/api/coord/roll-idle', async (_req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    return reply.code(200).send({ ok: true, ...rollIdleView(deps.coord) });
  });

  app.post('/api/coord/roll-idle', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const body = req.body as { targets?: unknown } | null | undefined;
    const targets = body !== null && typeof body === 'object' ? body.targets : undefined;
    if (!isClaudeRollTargets(targets)) {
      return refuseRoute(reply, 'bad-request', { detail: `targets must be one of ${CLAUDE_ROLL_TARGETS.join(', ')}` });
    }
    const w = deps.coord.setRollTargets(targets, Date.now());
    const before = rollTargetsOf(w.before);
    if (before !== targets && deps.notifyLog) {
      const actor = deps.cfg.authEnabled ? deviceActor(sessionAuth(req).device) : 'flag-off';
      notice({ kind: 'coord', sessionId: '', title: 'roll idle sessions changed', body: `roll idle sessions: ${before ?? 'unreadable'} -> ${targets}; by ${actor}`, runId: null },
        'record-only', { degraded: 'roll idle sessions written, feed archive degraded' });
    }
    return reply.code(200).send({ ok: true, ...rollIdleView(deps.coord) });
  });

  /** `GET`/`POST /api/coord/plain-auto-memory` — Settings › Automation › "Auto memory for plain sessions" (Overlord W1a,
   *  launch profiles PR B; spec §3.3.7 H14, Table 11.1d): `off` (the default on a fleet host) or `on`. The roll-idle door's
   *  shape: session-gated when sign-in is armed, open dark, since no machine lane calls it and it moves no session until the
   *  `launch-profile` lane is live. The one writer is `CoordStore.setPlainAutoMemory`; a change is a record-only feed row. */
  const plainMemoryView = (coord: NonNullable<typeof deps.coord>): PlainAutoMemoryView =>
    ({ choice: plainAutoMemoryOf(coord.plainAutoMemorySettings()), default: PLAIN_AUTO_MEMORY_DEFAULT, choices: PLAIN_AUTO_MEMORY_CHOICES });
  app.get('/api/coord/plain-auto-memory', async (_req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    return reply.code(200).send({ ok: true, ...plainMemoryView(deps.coord) });
  });
  app.post('/api/coord/plain-auto-memory', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const body = req.body as { choice?: unknown } | null | undefined;
    const choice = body !== null && typeof body === 'object' ? body.choice : undefined;
    if (!isPlainAutoMemoryChoice(choice)) {
      return refuseRoute(reply, 'bad-request', { detail: `choice must be one of ${PLAIN_AUTO_MEMORY_CHOICES.join(', ')}` });
    }
    const before = plainAutoMemoryOf(deps.coord.setPlainAutoMemory(choice, Date.now()).before);
    if (before !== choice && deps.notifyLog) {
      const actor = deps.cfg.authEnabled ? deviceActor(sessionAuth(req).device) : 'flag-off';
      notice({ kind: 'coord', sessionId: '', title: 'plain auto memory changed', body: `auto memory for plain sessions: ${before ?? 'unreadable'} -> ${choice}; by ${actor}`, runId: null },
        'record-only', { degraded: 'plain auto memory written, feed archive degraded' });
    }
    return reply.code(200).send({ ok: true, ...plainMemoryView(deps.coord) });
  });

  /** `GET`/`POST /api/coord/coordinator-advisor` — Settings › Automation › "Coordinator advisor" (plan
   *  2026-11-23-coordinator-advisor, D-8967): `{choice, cap, scope}`, the `plain-auto-memory` door's shape (session-gated when
   *  sign-in is armed, no box token). It moves no session until the `launch-profile` lane is live. The one writer is
   *  `CoordStore.setCoordinatorAdvisor`; a change is a record-only feed row naming the actor. */
  const advisorView = (coord: NonNullable<typeof deps.coord>): CoordinatorAdvisorView => ({
    setting: coordinatorAdvisorOf(coord.coordinatorAdvisorSettings()), default: COORDINATOR_ADVISOR_DEFAULT,
    choices: ADVISOR_CHOICES, capMin: ADVISOR_CAP_MIN, capMax: ADVISOR_CAP_MAX,
  });
  app.get('/api/coord/coordinator-advisor', async (_req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    return reply.code(200).send({ ok: true, ...advisorView(deps.coord) });
  });
  app.post('/api/coord/coordinator-advisor', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const b = (req.body ?? {}) as { choice?: unknown; cap?: unknown; scope?: unknown };
    const scope = advisorScopeOf(b.scope);
    if (!isAdvisorChoice(b.choice) || !isAdvisorCap(b.cap) || scope === null) {
      return refuseRoute(reply, 'bad-request', { detail: `choice must be one of ${ADVISOR_CHOICES.join(', ')}, cap ${ADVISOR_CAP_MIN}..${ADVISOR_CAP_MAX}, scope {kind:'all'} or {kind:'sessions', ids} (1..${ADVISOR_SCOPE_MAX_IDS} session ids)` });
    }
    const next = { choice: b.choice, cap: b.cap, scope };
    const before = coordinatorAdvisorOf(deps.coord.setCoordinatorAdvisor(next, Date.now()).before);
    if (JSON.stringify(before) !== JSON.stringify(next) && deps.notifyLog) {
      const actor = deps.cfg.authEnabled ? deviceActor(sessionAuth(req).device) : 'flag-off';
      const word = (v: typeof next | null): string => (v === null ? 'unreadable' : `${v.choice}, cap ${v.cap}, ${v.scope.kind === 'all' ? 'every coordinator' : v.scope.ids.join(' ')}`);
      notice({ kind: 'coord', sessionId: '', title: 'coordinator advisor changed', body: `coordinator advisor: ${word(before)} -> ${word(next)}; by ${actor}`, runId: null },
        'record-only', { degraded: 'coordinator advisor written, feed archive degraded' });
    }
    return reply.code(200).send({ ok: true, ...advisorView(deps.coord) });
  });

  /**
   * Child-reclamation wave 5 (spec §5.9): each row's `childReclaim`, composed
   * over the rows `GET /api/runs` already read. The DECISION is
   * `childReclaimStatus`'s. This closure wires its inputs and owns one degrade.
   *
   * COST, measured at planning: at most ONE statement (`childReclaimEvents`,
   * skipped when nothing on the board is terminal). The registry answer, the
   * sweep's defers and verdicts, and the fleet-wide switch are the watcher's
   * in-memory copies of what the 2 s tick already measured, never a
   * `readRegistry` or a marker read here. There are no ccd calls.
   *
   * THE DEGRADE. A failed mirror read ships the board with every chip at the
   * store's `null`, which renders nothing, and logs once per request. It is not
   * D-2545's all-or-failure: that rule protects the run rows themselves, and a
   * chip that could not be read is not a reason to hide the runs.
   */
  /** D-8071: the stuck verdict's fields on a `RunSummary` answer, from the watcher's one reader (`withVerdicts`). A server with
   *  no watcher, or a reader not yet filled, stamps nothing. D-8285: the worker heartbeat rides with them (`withWorkerSeen`). */
  const stampVerdicts = (summaries: RunSummary[]): RunSummary[] =>
    watcher === undefined ? summaries : withWorkerSeen(watcher.workerSeen, withVerdicts(watcher.runVerdicts, summaries));

  /** D-8071 (spec §11.2): `lastMoveAt` on a `RunSummary` answer, as the runs frame carries it (`withLastMoves`, ONE read). A read
   *  that fails leaves every run without the field and logs once, so the board still ships. */
  const stampLastMoves = (summaries: RunSummary[]): RunSummary[] => {
    const coord = deps.coord;
    if (!coord) return summaries;
    return withLastMoves(coord, summaries, (d) => console.warn(`ccrc-server: a runs read could not read the runs' last moves (${d}) — lastMoveAt absent`));
  };

  const composeChildReclaim = (summaries: RunSummary[]): RunSummary[] => {
    const coord = deps.coord;
    if (!coord) return summaries;
    const sessions = childReclaimSessions(summaries);
    let events: ReadonlyMap<string, readonly MirroredLifecycleEvent[]>;
    try {
      events = sessions.length === 0 ? new Map() : coord.childReclaimEvents(sessions);
    } catch (err) {
      console.warn('ccrc-server: GET /api/runs could not read the lifecycle mirror for the reclaim chip ' +
        `(${err instanceof Error ? err.message : String(err)}) — the board ships without it`);
      return summaries;
    }
    return withChildReclaim(summaries, {
      events,
      marks: watcher?.currentChildMarks() ?? null,
      defers: watcher?.currentChildReclaimDefers() ?? new Map(),
      // The sweep's last verdicts (spec §5.9). `null` is "no judging pass", which the chip reads as
      // not judged yet, never as eligible. Never defaulted to a map.
      verdicts: watcher?.currentChildReclaimVerdicts() ?? null,
      // Wave 4's switch as the tick last measured it (spec §5.8). Only a
      // SET marker pauses the chip: `unmeasurable` and "never measured" claim
      // no switch this read did not see.
      fleetPaused: watcher?.currentCoord()?.reclaim === 'set',
      nowMs: Date.now(),
    });
  };

  /**
   * `GET /api/runs?closed=1` — cold start, and the archive of finished runs
   * (spec:225-227). Strips `prLineage` and `coordProject` on the way out
   * (`toRunSummary`).
   *
   * EXEMPT FROM THE SESSION GATE, AND AUTHENTICATED HERE INSTEAD — the
   * `GET /api/auth/status` pattern, for a reason no task-level review could
   * see (D-149).
   *
   * THIS ROUTE HAS TWO CALLERS, NOT ONE. `gate.ts` used to say "GET /api/runs
   * is the PWA read", and that is false one corpus over:
   * `ccd/coordinator-skill/references/wave-lifecycle.md` makes this read part of
   * the PINNED protocol, performed COOKIELESS from the fleet host —
   *   - `:34` "never parse a hold reason to learn what wave you are on. Ask
   *     `GET /api/runs` and read the run row's own `wave`" — the standing
   *     re-orientation instruction, i.e. what a coordinator does after EVERY
   *     compaction or resume in a multi-day program;
   *   - `:95`/`:386` the documented recovery for `unknown-run`;
   *   - `:375` the ledger tally.
   * Gated, an armed box answers `401 no-session` to all four, and the
   * coordinator is wedged out of the run it owns at exactly the two moments it
   * is least able to diagnose itself — orientation and recovery — with the
   * pause files untouched and nothing red anywhere. Workers are unaffected:
   * their whole surface is `GET/POST /api/mail*`, which are exempt box-token
   * lanes already.
   *
   * SOFTENING THE SKILL WOULD HAVE BEEN THE WRONG FIX. Re-measure-not-parse is
   * load-bearing there and `server/test/coordinator-skill.test.ts` pins those
   * clauses verbatim.
   *
   * EITHER CREDENTIAL, NEVER NEITHER. A live session passes (the PWA); failing
   * that, a valid box token is REQUIRED (the coordinator). So the
   * confidentiality the method-keyed table bought is unchanged — open programs
   * are still not published to anyone on the tailnet — while the credentialed
   * read is restored. This is the ONE route where either credential works, so
   * both directions are pinned by tests and by mutation.
   *
   * FLAG-AWARE, and that ordering is load-bearing: with `CCRC_AUTH` off this
   * check does not run at all, so a dark box behaves exactly as it did before
   * the slice — which is the whole promise, and which a bare
   * `requireMailToken` here would have broken for every PWA on every dark box.
   *
   * THE REFUSAL CARRIES THE SESSION'S OWN `verdict`, not this file's usual
   * bare-`detail` 401. That is deliberate: `pwa/src/lib/api.ts` raises the one
   * login screen from a 401 body naming an `AuthVerdict`, so answering the way
   * `/api/mail` does would leave a browser with a lapsed cookie silently failing
   * this call instead of being told to sign in — and would lose D-127's
   * `expired`-vs-`no-session` distinction on the way. The `detail` names the
   * token half for whoever is holding a terminal.
   */
  app.get('/api/runs', async (req, reply) => {
    // AUTHENTICATE BEFORE ANSWERING ANYTHING, INCLUDING `501 not-configured`.
    // On a gated route the hook would have refused before the handler ran, so
    // moving the check in here means keeping that order by hand: a `501` tells
    // an anonymous tailnet caller whether this box runs coordination at all,
    // which is a fact the gate never published about any other route.
    if (deps.cfg.authEnabled) {
      const session = sessionAuth(req);
      if (session.reason !== 'session') {
        const token = checkMailToken(deps.mailToken ?? null, req.headers[MAIL_TOKEN_HEADER], 'GET /api/runs');
        if (token !== 'ok') {
          return reply.code(401).send({
            ok: false,
            error: 'unauthenticated',
            verdict: session.verdict,
            detail: 'GET /api/runs takes a session cookie OR the box token ' +
              `(${MAIL_TOKEN_HEADER}); the coordinator skill reads it cookieless from the fleet host`,
          });
        }
      }
    }
    if (!deps.coord) return notConfigured(reply);
    const q = req.query as { closed?: string; limit?: string; before?: string };
    // Console speed S2: `limit` and `before` page the archive and are ADDITIVE. Without `limit` this is today's read,
    // by today's path. Either parameter without `closed=1`, a `limit` outside 1..500 and a `before` that is not a
    // canonical positive integer are refused, never clamped or coerced.
    if (q.limit !== undefined || q.before !== undefined) {
      const limit = parseCanonicalPositiveSafeInteger(q.limit);
      const before = q.before === undefined ? undefined : parseCanonicalPositiveSafeInteger(q.before);
      if (q.closed !== '1' || limit === null || limit > RUNS_PAGE_LIMIT_MAX || before === null) {
        return refuseRoute(reply, 'bad-request');
      }
      const page = deps.coord.runsPage({
        limit, ...(before === undefined ? {} : { before }),
        pinned: reclaimAttentionRunIds(watcher?.currentCoord()?.childReclaimAttention),
      });
      if (!page.read.ok) {
        return refuseRoute(reply, 'runs-unreadable', { detail: page.read.detail });
      }
      return {
        runs: stampVerdicts(composeChildReclaim(stampLastMoves(page.read.runs.map(toRunSummary)))),
        ...(page.nextBefore === undefined ? {} : { nextBefore: page.nextBefore }),
      };
    }
    const read = deps.coord.runs({ includeClosed: q.closed === '1' });
    // D-2545, ALL-OR-FAILURE at the board's own door. One unreadable row fails
    // the WHOLE read rather than quietly shipping the others: a board silently
    // missing the run an operator is looking for is worse than a board that
    // says it could not be read. 503 and an honest error, never a partial list
    // and never an empty one.
    if (!read.ok) {
      return reply.code(503).send({ ok: false, error: 'runs-unreadable', detail: read.detail });
    }
    const summaries: RunSummary[] = read.runs.map(toRunSummary);
    // D-8274 (R-6): the roster card's switch rides this reply, the one the session hook already makes (`RUNS_ROSTER_CARD_FIELD`).
    // Left out when the row cannot be read, which the hook reads as shadow.
    const rosterCard = rosterCardFieldOf(deps.coord.laneArmSetting(ROSTER_CARD_LANE));
    return {
      runs: stampVerdicts(composeChildReclaim(stampLastMoves(summaries))),
      ...(rosterCard === null ? {} : { [RUNS_ROSTER_CARD_FIELD]: rosterCard }),
    };
  });

  /** D-8071 (spec 2026-11-04 §11.4): `GET /api/runs/find`, the lookup and the close-order list in one slim read.
   *  SESSION ONLY: it is not in the gate's box-token exemptions, so the gate's own `onRequest` refuses a caller with no
   *  session before this runs. It reads stored columns alone (no agent link, no hydrate). Registered before
   *  `/api/runs/:id`'s siblings are looked up, though find's static segment wins the match whatever the order. */
  app.get('/api/runs/find', {
    config: { rateLimit: RUN_FIND_RATE_LIMIT },
    errorHandler: (err, _req, reply) => {
      if ((err as { statusCode?: number }).statusCode === 429) return refuseRateLimited(reply);
      return reply.send(err);
    },
  }, async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const parsed = parseRunFind(req.query as Record<string, unknown>);
    if (parsed === null) return refuseRoute(reply, 'bad-request');
    return deps.coord.findRuns(parsed);
  });

  /** D-8075 (spec 2026-11-04 §11.6): `GET /api/programmes?since=<ms>`, one row per programme from one aggregate statement,
   *  with the stuck pass's answers folded in from `RunVerdicts`. SESSION ONLY: not in the gate's box-token exemptions. `since`
   *  is the operator's local midnight as the PWA computes it, clamped to the last 48 hours; absent reads the last 24 hours. */
  app.get('/api/programmes', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const raw = (req.query as { since?: unknown }).since;
    const now = Date.now();
    let since = now - 24 * 3_600_000;
    if (raw !== undefined) {
      const n = typeof raw === 'string' && /^(0|[1-9][0-9]{0,15})$/.test(raw) ? Number(raw) : null;
      if (n === null || !Number.isSafeInteger(n)) return refuseRoute(reply, 'bad-request');
      since = n;
    }
    try {
      // Programme lifecycle W2 (spec §15): the lifecycle fields, the bound sessions read once each.
      return await programmesWithLifecycle(deps.coord, deps.coord.readProgrammes({ since, now }, watcher?.runVerdicts ?? createRunVerdicts()),
        (s) => coordinatorReadingOf(deps.io, deps.cfg, s));
    } catch (err) {
      return refuseRoute(reply, 'runs-unreadable', { detail: err instanceof Error ? err.message : String(err) });
    }
  });

  /** Routing spec 2026-09-14 §6 — the run's speed and quality signals. READ,
   *  gated exactly as `GET /api/runs` above: a session cookie OR the box token
   *  when auth is armed, because the coordinator skill reads it cookieless
   *  from the fleet host. Nothing is written here: the refused-close count it
   *  reports is `closeRun`'s own `recordRejection` row. */
  app.get('/api/runs/:id/signals', async (req, reply) => {
    if (deps.cfg.authEnabled) {
      const session = sessionAuth(req);
      if (session.reason !== 'session') {
        const token = checkMailToken(deps.mailToken ?? null, req.headers[MAIL_TOKEN_HEADER], 'GET /api/runs/:id/signals');
        if (token !== 'ok') {
          return reply.code(401).send({
            ok: false, error: 'unauthenticated', verdict: session.verdict,
            detail: 'GET /api/runs/:id/signals takes a session cookie OR the box token ' +
              `(${MAIL_TOKEN_HEADER}); the coordinator skill reads it cookieless from the fleet host`,
          });
        }
      }
    }
    if (!deps.coord) return notConfigured(reply);
    const { id: idParam } = req.params as { id: string };
    // The shared parser, not `Number(idParam)`: `routes.ts`'s id census
    // (`routes.test.ts`) requires every `:id` seam in this file to read its id
    // the one canonical way — ` 1`, `01`, `1e0`, `0x1` and anything past
    // MAX_SAFE_INTEGER are refused rather than coerced into a row id.
    const id = parseCanonicalPositiveSafeInteger(idParam);
    if (id === null) return reply.code(400).send({ ok: false, error: 'bad-request' });
    const signals = deps.coord.runSignals(id);
    if (signals === null) return reply.code(404).send({ ok: false, error: 'unknown-run' });
    return { ok: true, signals };
  });

  /** D-6799 — ONE run, plus what its bound sessions have spent (the usage sweep's
   *  `perCcdSession` block joined through the run's current and predecessor
   *  sessions). ADDITIVE and MEASURING ONLY: `run` is the row `GET /api/runs`
   *  lists, `spend` is the only new thing, and no route refuses on it. Gated like
   *  its siblings (a session cookie OR the box token). */
  // Rate-limited (CodeQL js/missing-rate-limiting): the one run route that fans out to the agent
  // link per call carries its own budget. `global: false` keeps the limiter off every other route.
  app.get('/api/runs/:id', {
    config: { rateLimit: RUN_SPEND_RATE_LIMIT },
    // Auth first (onRequest), then the limiter (preHandler): a refused call spends no budget.
    errorHandler: (err, _req, reply) => {
      if ((err as { statusCode?: number }).statusCode === 429) return refuseRateLimited(reply);
      return reply.send(err);
    },
    onRequest: async (req, reply) => {
      if (deps.cfg.authEnabled) {
        const session = sessionAuth(req);
        if (session.reason !== 'session') {
          const token = checkMailToken(deps.mailToken ?? null, req.headers[MAIL_TOKEN_HEADER], 'GET /api/runs/:id');
          if (token !== 'ok') {
            return refuseRoute(reply, 'unauthenticated', {
              verdict: session.verdict,
              detail: 'GET /api/runs/:id takes a session cookie OR the box token ' +
                `(${MAIL_TOKEN_HEADER}); the coordinator skill reads it cookieless from the fleet host`,
            });
          }
        }
      }
    },
  }, async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const { id: idParam } = req.params as { id: string };
    const id = parseCanonicalPositiveSafeInteger(idParam);
    if (id === null) return refuseRoute(reply, 'bad-request');
    const read = deps.coord.run(id);
    if (!read.ok) return refuseRoute(reply, 'run-unreadable', { detail: read.detail });
    if (read.run === null) return refuseRoute(reply, 'unknown-run');
    const bound = boundSessionsOf(read.run.sessionId, deps.coord.runEvents(id));
    const spend = joinRunSpend(bound, bound.length === 0 ? { kind: 'absent' } : await readSessionSpendMeasured(deps.io, deps.cfg.registryDir));
    return { ok: true, run: stampVerdicts(stampLastMoves([toRunSummary(read.run)]))[0]!, spend };
  });

  /** D-8071 (spec 2026-11-04 §11.5): `GET /api/runs/:id/record`, any run's lasting record. DUAL GATE like `GET /api/runs/:id`
   *  (a session cookie OR the box token). One read of stored rows: no spend, no agent link, so it answers with the link down.
   *  The run carries `lastMoveAt` and the verdict's fields as a frame row does, so a header can repeat its row. */
  // The credential is measured ONCE, here (Overlord W2 act reads): its token answer gates the read as before, and the same
  // answer, through `actReadArm`, decides whether the Overlord's answers ride the record; the handler reads that decision back.
  const recordArms = new WeakMap<object, ReturnType<typeof actReadArm>>();
  app.get('/api/runs/:id/record', {
    config: { rateLimit: RUN_SPEND_RATE_LIMIT },
    errorHandler: (err, _req, reply) => {
      if ((err as { statusCode?: number }).statusCode === 429) return refuseRateLimited(reply);
      return reply.send(err);
    },
    onRequest: async (req, reply) => {
      const session = deps.cfg.authEnabled ? sessionAuth(req) : null;
      const token = checkMailToken(deps.mailToken ?? null, req.headers[MAIL_TOKEN_HEADER], 'GET /api/runs/:id/record');
      recordArms.set(req, actReadArm({ token, authEnabled: deps.cfg.authEnabled, session: session?.reason === 'session' }));
      if (session !== null && session.reason !== 'session' && token !== 'ok') {
        return refuseRoute(reply, 'unauthenticated', {
          verdict: session.verdict,
          detail: `GET /api/runs/:id/record takes a session cookie OR the box token (${MAIL_TOKEN_HEADER})`,
        });
      }
    },
  }, async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const { id: idParam } = req.params as { id: string };
    const id = parseCanonicalPositiveSafeInteger(idParam);
    if (id === null) return refuseRoute(reply, 'bad-request');
    const read = deps.coord.run(id);
    if (!read.ok) return refuseRoute(reply, 'run-unreadable', { detail: read.detail });
    if (read.run === null) return refuseRoute(reply, 'unknown-run');
    const trail = runRecordTrail(deps.coord.runEvents(id));
    return {
      ok: true,
      run: stampVerdicts(stampLastMoves([toRunSummary(read.run)]))[0]!,
      events: trail.events,
      reviewedBy: deps.coord.runsReviewing(id),
      olderEvents: trail.olderEvents,
      // "Calls made for you" on the run (Overlord W2 act reads): the calls naming it, and the Overlord's answers in a field of
      // their own (`callsFor.ts`), on the console's arm only: the box token's arm carries no act words (`actReadArm`).
      ...callsFor({ view: 'run', runId: id }, deps.coord.callsForRun(id),
        recordArms.get(req) === 'console' ? actsInOf(answerActsForRun(deps.coord.db, id)) : 'withheld', Date.now()),
    };
  });

  /**
   * `GET /api/runs/:id/items` — the wave's declared ledger, with the item IDs.
   *
   * NET-NEW, and it closes a hole that made its own sibling unusable. Settling
   * is `POST /api/runs/:id/items` with `{"items":[{"id":<n>,"state":"done"}]}`
   * — it has always required IDs, and until this route existed NOTHING
   * published them. `GET /api/runs` projects `RunItemTally`, which is
   * `{done,total}` and nothing else; the dispatch response never carried them;
   * `CoordStore.workItems` had the rows all along and no route asked. So a
   * coordinator that did everything right reached the settle call holding four
   * titles and no ids, guessed `1`, and was refused `unknown-item` — which is
   * exactly what happened on a live programme, and the reason it stopped there
   * (correctly, rather than guessing again) is the only reason the tally was
   * not quietly wrong instead. (D-842.)
   *
   * Same dual-auth shape as `GET /api/runs` above and for the same reason: the
   * coordinator reads it cookieless from the fleet host with the box token,
   * while the PWA reads it with a session. Read-only, so it takes no mutex.
   */
  app.get('/api/runs/:id/items', async (req, reply) => {
    // Authenticate before answering anything, including `501 not-configured` —
    // `GET /api/runs`'s own comment argues this at length; the same argument
    // applies unchanged here.
    if (deps.cfg.authEnabled) {
      const session = sessionAuth(req);
      if (session.reason !== 'session') {
        const token = checkMailToken(deps.mailToken ?? null, req.headers[MAIL_TOKEN_HEADER], 'GET /api/runs/:id/items');
        if (token !== 'ok') {
          return reply.code(401).send({
            ok: false,
            error: 'unauthenticated',
            verdict: session.verdict,
            detail: 'GET /api/runs/:id/items takes a session cookie OR the box token ' +
              `(${MAIL_TOKEN_HEADER}); the coordinator skill reads it cookieless from the fleet host`,
          });
        }
      }
    }
    if (!deps.coord) return notConfigured(reply);
    const { id: idParam } = req.params as { id: string };
    const id = parseCanonicalPositiveSafeInteger(idParam);
    if (id === null) return reply.code(400).send({ ok: false, error: 'bad-request' });
    // An unknown run and a run with no declared ledger are DIFFERENT answers a
    // caller acts on differently: the first means the id is wrong, the second
    // means this wave declared none (the board renders `—`, not `0/0`). They
    // must not both come back as an empty array.
    const read = deps.coord.run(id);
    // D-2545. The comment directly above says an unknown run and a run with no
    // declared ledger are different answers a caller acts on differently; an
    // UNREADABLE run is a third, and folding it into the 404 would tell the
    // caller its id was wrong.
    if (!read.ok) {
      return reply.code(503).send({ ok: false, error: 'run-unreadable', detail: read.detail });
    }
    if (read.run === null) {
      return reply.code(404).send({ ok: false, error: 'unknown-run' });
    }
    return { ok: true, items: (deps.masker ?? SHAPE_ONLY_MASKER).maskDeep(deps.coord.workItems(id)) };   // D-5513
  });

  /**
   * `GET /api/feed?limit=<n>[&program=<slug>]` (Task 10, orchestrator-added
   * scope: PR J interface 5; the programme filter is cross-repo programmes' —
   * design §4) — the durable archive behind `NotifyLog`'s in-memory ring,
   * oldest-first. Survives both a ring eviction (the ring keeps only the
   * newest 200, `notifylog.ts`'s `RING`) and a restart (a fresh `NotifyLog`
   * mints a new epoch and an empty ring; this table is untouched by either).
   * `limit` clamping is `CoordStore.feedEvents`'s own job, not repeated here
   * — same division of labour as `GET /api/runs`'s `closed` flag above.
   *
   * `program` filters through `feed_events.runId` (migration 10). An event that
   * names no run is PROGRAMLESS and appears only in the unfiltered read, which
   * is this route without the parameter — a `done` or an `ask` is about a
   * session, not about a programme.
   */
  app.get('/api/feed', async (req, reply) => {
    // EXEMPT-BUT-AUTHENTICATED (D-2507): `ccrc-api feed list` runs
    // cookieless on the fleet host, while the PWA carries a live session.
    // Authenticate before `not-configured`, preserving the global gate's
    // information boundary on an armed box.
    if (deps.cfg.authEnabled) {
      const session = sessionAuth(req);
      if (session.reason !== 'session') {
        const token = checkMailToken(deps.mailToken ?? null, req.headers[MAIL_TOKEN_HEADER], 'GET /api/feed');
        if (token !== 'ok') {
          return reply.code(401).send({
            ok: false,
            error: 'unauthenticated',
            verdict: session.verdict,
            detail: 'GET /api/feed takes a session cookie OR the box token ' +
              `(${MAIL_TOKEN_HEADER}); ccrc-api reads it cookieless from the fleet host`,
          });
        }
      }
    }
    if (!deps.coord) return notConfigured(reply);
    const q = req.query as { limit?: string; program?: string };
    const limit = Number(q.limit);
    // TRIMMED, because the write side is: `POST /api/runs` shapes the slug
    // (which trims) before storing it, so binding the raw query value here made
    // `?program=build4%20` test non-empty, bind `'build4 '`, and match nothing —
    // an empty thread that looks like a programme with no mail rather than a
    // typo. NOT `shapeProgramSlug`: this is a READ, and persisted programmes
    // predating that grammar legitimately contain dots.
    const program = typeof q.program === 'string' && q.program.trim() !== ''
      ? q.program.trim() : null;
    // Every event's text came off a session: masked before it leaves (D-5513, accounts plan Task A10).
    return { events: (deps.masker ?? SHAPE_ONLY_MASKER).maskDeep(program === null
      ? deps.coord.feedEvents(limit)
      : deps.coord.feedEventsForProgram(program, limit)) };
  });

  /**
   * `GET /api/lifecycle?session=<id>&limit=<n>` — one session's past tense,
   * oldest-first, plus the mirror's own holes.
   *
   * EXEMPT-BUT-AUTHENTICATED (D-149's pattern, ruled for this route by D16),
   * and the reason is `GET /api/runs`'s exactly: A WORKER MUST BE ABLE TO ASK
   * "WHAT HAPPENED TO MY WORKSPACE" WITHOUT A BROWSER. It runs on the fleet
   * host with no cookie jar, and the answer it needs is about a workspace that
   * may no longer exist — `_reg_purge` (`ccd:484-582`) has already deleted
   * every per-session field by then, which is the whole reason the journal is
   * a dot-prefixed DIRECTORY. Gated, an armed box answers `401 no-session` and
   * the one surface that survives a destruction is unreachable from the box
   * that performed it.
   *
   * AUTHENTICATE BEFORE ANSWERING ANYTHING, INCLUDING `501 not-configured` —
   * on a gated route the hook would have refused before the handler ran, so
   * keeping that order here is by hand. A `501` tells an anonymous tailnet
   * caller whether this box runs coordination at all.
   *
   * EITHER CREDENTIAL, NEVER NEITHER; flag-aware, so a dark box is unchanged;
   * and the refusal carries the session's own `verdict` so the PWA's one login
   * screen keeps working and D-127's expired-vs-no-session survives. All four
   * properties are `GET /api/runs`'s and are pinned the same way.
   *
   * NAMED IN `ccd/coordinator-skill/references/wave-lifecycle.md`, because
   * `coordinator-skill.test.ts` requires every route registered in this file
   * to be named in that corpus minus its own EXEMPT set — and that parity test
   * is this program's rollout-ordering mechanism, not an inconvenience.
   */
  app.get('/api/lifecycle', async (req, reply) => {
    if (deps.cfg.authEnabled) {
      const session = sessionAuth(req);
      if (session.reason !== 'session') {
        const token = checkMailToken(deps.mailToken ?? null, req.headers[MAIL_TOKEN_HEADER], 'GET /api/lifecycle');
        if (token !== 'ok') {
          return reply.code(401).send({
            ok: false,
            error: 'unauthenticated',
            verdict: session.verdict,
            detail: 'GET /api/lifecycle takes a session cookie OR the box token ' +
              `(${MAIL_TOKEN_HEADER}); a worker reads it cookieless from the fleet host`,
          });
        }
      }
    }
    if (!deps.coord) return notConfigured(reply);
    const q = req.query as { session?: string; limit?: string };
    // Clamping is `CoordStore`'s own job, not repeated here — the same division
    // of labour `GET /api/feed`'s `limit` and `GET /api/runs`'s `closed` use.
    // `Number(undefined)` is `NaN` on purpose: `lifecycleFor`'s
    // `Number.isFinite` guard answers that with the page maximum, so an absent
    // `limit` and a garbage one take the same honest path. Do not "fix" this
    // into `?? undefined`.
    const out: LifecycleQueryResult = {
      events: deps.coord.lifecycleFor({ sessionId: q.session ?? null, limit: Number(q.limit) }),
      gaps: deps.coord.lifecycleGaps(),
    };
    return out;
  });

  /**
   * `GET /api/peers?project=<slug>` or `?of=<sessionId>` — exactly one (D9).
   * Same-project discovery, the thing `ListAgents` structurally cannot do
   * (ccrc's load balancer scatters a project across accounts, and an account
   * IS a config dir).
   *
   * EXEMPT-BUT-AUTHENTICATED (D-149's pattern, ruled for this route by build 9
   * D9): a fleet-host session asks "who else is on my project" COOKIELESS, and
   * the PWA asks the same question with a cookie. Either credential, never
   * neither; flag-aware, so a dark box is unchanged; auth precedes even the
   * 501; the refusal carries the session's own `verdict`. All four properties
   * are `GET /api/runs`'s and are pinned the same way.
   *
   * THE ROUTE DOES NOT FILTER ON `.archived` AT ALL, and there is no boolean
   * called `addressable`: `archivedAt` rides verbatim and decides nothing (a
   * field that is silently false must not be laundered into a filter — 4 of 8
   * archived rows were live and heartbeating when measured), `archivedStale`
   * NAMES the contradiction, and `deliverable` is decided by `peerDeliverable`
   * (L1) from the STRUCTURAL rungs only — the transient rungs are sweepMail's
   * lane state, and reporting them here would call a busy peer unreachable,
   * the exact lie R2 forbids. `'unknown'` is not `'no'`.
   *
   * `projects[]` — every project measured this pass — replaces a
   * `projectKnown` boolean: a typo'd project is this feature's central failure
   * mode (a worker reads `[]` as "I am alone" and conflicts), and the obvious
   * fix, one `io.stat` of the project dir, was built on the call the tree then
   * knew lied (D-114: the agent's stat answered EACCES as `{missing:true}`).
   * That lie is CLOSED — `io.statMeasured` exists and the wire carries
   * `absent?: true` — and `projects[]` still stands, now on its own merit: it
   * is the measurement this pass already makes, so the probe would be a
   * second syscall to learn something already in hand.
   *
   * Each row is the L0 `PeerSummary` plus `claimedPaths` (additive wire, one
   * reader per field). No row carries an `archivedReason`, and the type no
   * longer declares one: `readRegistry` parses no `.archivedreason`, so the
   * honest choices at this seam were a new per-row read this route was not
   * designed around, a `null` that would claim "never archived" beside a
   * stamp saying otherwise (the overloaded-null the seam rule forbids), or no
   * field — and a declaration the producer never sends invites exactly that
   * null reading, so the declaration went too (the reason lives where it is
   * measured, `LifecycleMeas.archivedReason`). `claimedPaths` rides beside
   * `intent` because both come off the same live claim rows and the session
   * line renders both (D12 ruling 3).
   */
  app.get('/api/peers', async (req, reply) => {
    if (deps.cfg.authEnabled) {
      const session = sessionAuth(req);
      if (session.reason !== 'session') {
        const token = checkMailToken(deps.mailToken ?? null, req.headers[MAIL_TOKEN_HEADER], 'GET /api/peers');
        if (token !== 'ok') {
          return reply.code(401).send({
            ok: false,
            error: 'unauthenticated',
            verdict: session.verdict,
            detail: 'GET /api/peers takes a session cookie OR the box token ' +
              `(${MAIL_TOKEN_HEADER}); a session reads it cookieless from the fleet host`,
          });
        }
      }
    }
    if (!deps.coord) return notConfigured(reply);
    const coord = deps.coord;

    const q = req.query as { project?: unknown; of?: unknown };
    const hasProject = typeof q.project === 'string' && q.project.trim() !== '';
    const hasOf = typeof q.of === 'string' && q.of.trim() !== '';
    if (hasProject === hasOf) {   // neither, or both
      return reply.code(400).send({ ok: false, error: 'bad-request',
        detail: 'exactly one of ?project= or ?of= — a peer list is scoped or it is nothing' });
    }

    // A `?of=` that is not a registry id is refused BEFORE any read (spec §2.3): it can never name a row this server
    // reads, so the presence ladder below would answer 502 for it forever. Checked on the trimmed value `selfId`
    // takes below.
    if (hasOf && !isRegistryId((q.of as string).trim())) {
      return refuseRoute(reply, 'bad-session-id');
    }

    // ONE read (spec §2.3). Its listing is the presence ladder's. Its rows are `assembleFleet`'s (its own `records`
    // parameter's contract: every lane of one pass describes one observation) and this route's own for `uuid`,
    // which `FleetSession` does not carry. Its refused count rides the 200 as `refusedRows`. Unlistable keeps the
    // fail-shut 502 that the mail ingress uses for this directory.
    // [registry-refused:reports]
    const reg = await readRegistryMeasured(deps.io, deps.cfg);
    if (!reg.listed) {
      return reply.code(502).send({ ok: false, error: 'registry-unmeasurable',
        detail: 'the registry directory could not be listed — transient, not a fact about any peer' });
    }
    const names = reg.names;
    const recById = new Map(reg.records.map((r) => [r.id, r]));
    const sessions = await assembleFleet(deps.io, deps.cfg, deps.tmux, liveStateReaderOver(deps.io),
      fleetNow(), { records: reg.records, coord: deps.coord });

    let project: string;
    let selfId: string | null = null;
    if (hasOf) {
      selfId = (q.of as string).trim();
      const own = sessions.find((s) => s.id === selfId);
      if (!own) {
        if (names.includes(`${selfId}.uuid`)) {
          return reply.code(502).send({ ok: false, error: 'registry-unmeasurable',
            detail: `registry row for ${selfId} is listed but unreadable — transient, not absence` });
        }
        return reply.code(404).send({ ok: false, error: 'unknown-session',
          detail: `no registry row for ${selfId}` });
      }
      project = own.project;
    } else {
      project = (q.project as string).trim();
    }

    // The claim table is the intent signal that REPLACES the frozen ai-title
    // (D12 ruling 3): a branch name is written once, an intent can be written
    // every ten minutes. `expiresAt > now` is derived by this reader (D4's
    // doctrine) rather than trusted to the sweep's cadence: `claimsForProject`
    // answers the stored word, and a lapsed-but-unswept row is not live.
    const now = Date.now();
    const live = coord.claimsForProject(project).filter((c) => c.expiresAt > now);
    // The fold picks each holder's intent by max(renewedAt), NEVER by row id:
    // a renewal UPDATEs in place (id unchanged, `renewedAt` moves), so an old
    // row renewed a second ago outranks a young row nobody has touched — and
    // the L0 contract (PeerSummary) says the intent is the most recently
    // RENEWED live claim's. `renewedAt` is total by construction (the insert
    // stamps it `createdAt`; every renewal moves it — `claimAttempt`,
    // `renewClaimRow`), so it already IS `renewedAt ?? createdAt`. Ties fall
    // to the later row (`>=` over id-ordered rows) — moot for intent, since
    // one POST writes one intent into every row it renews or mints. The paths
    // still aggregate EVERY live claim; only the intent picks one.
    const byHolder = new Map<string, { intent: string; at: number; paths: string[] }>();
    for (const c of live) {
      const held = byHolder.get(c.heldBy);
      if (held === undefined) {
        byHolder.set(c.heldBy, { intent: c.intent, at: c.renewedAt, paths: [...c.paths] });
      } else {
        if (c.renewedAt >= held.at) { held.intent = c.intent; held.at = c.renewedAt; }
        held.paths.push(...c.paths);
      }
    }

    const peers: (PeerSummary
      & { readonly claimedPaths: readonly string[] })[] = sessions
      .filter((s) => s.project === project && s.id !== selfId)
      .map((s) => {
        const lifecycle = s.lifecycle ?? 'unmeasurable';
        // Rungs 2-3 of the ladder (tmux verdict, pane pid) are already FOLDED
        // into `lifecycle` at this seam — `sessionLifecycle`'s own input
        // carries the pane verdict, so a dead pane with a stop stamp reads
        // `stopped`, not `session-gone` — so they enter as pass-through values
        // and the ladder decides on rungs 1 and 4, the two facts this pass
        // measured separately. Registry presence mirrors the identity triple:
        // a degraded row is `unmeasurable`, never absent (it is in the list).
        const deliverable = peerDeliverable({
          registry: s.unmeasured.length > 0 ? 'unmeasurable' : 'measured',
          tmux: 'live', panePid: 0, lifecycle, hibernated: s.hibernatedAt !== null,
        });
        const rec = recById.get(s.id);
        return {
          id: s.id,
          uuid: rec === undefined || rec.unmeasured.includes('uuid') ? null : rec.uuid,
          project: s.project, wrapper: s.wrapper,
          workspace: s.workspace, branch: s.branch,
          lifecycle, deliverable,
          archivedAt: s.archivedAt,
          archivedStale: archiveContradicted(s.archivedAt, lifecycle),
          hibernatedAt: s.hibernatedAt,
          held: s.held,
          intent: byHolder.get(s.id)?.intent ?? null,
          claimedPaths: byHolder.get(s.id)?.paths ?? [],
        };
      });

    const projects = [...new Set(sessions.map((s) => s.project))].sort();
    // `refusedRows` (spec §2.3): additive and absence-permitting, present only when a listed `.uuid` was refused, so a
    // peer list that is silently short of a row says that it is. One writer of the field: this line.
    return reply.code(200).send({ ok: true, peers, projects, etiquette: PEER_ETIQUETTE,
      ...(reg.refused.size > 0 ? { refusedRows: reg.refused.size } : {}) });
  });

  /**
   * `POST /api/claims` — advisory, all-or-nothing, and the conflict response
   * is an address (D12).
   *
   * THE CAS IS `claimAttempt`'s OWN SYNCHRONOUS `tx()` (D11): expiry of lapsed
   * rows, the conflict read (exact match AND directory-prefix containment,
   * which no index can express) and the insert run in ONE transaction, and
   * `DatabaseSync` has no async surface, so the whole thing runs without
   * yielding the event loop — "do not wrap it async" is not a style preference
   * here, it is the reason this is correct. The partial unique index
   * `claim_one_owner` is the BACKSTOP, in that order: lose the transaction in
   * a refactor and the failure is a loud constraint violation, never a
   * duplicate. No `coordMutex`: the mutex exists for routes whose precondition
   * read and commit are separated by fleet-act awaits, and this route has none
   * between them — the deliverable measurement below happens strictly AFTER
   * the decision, on the losing arm only. The one read BEFORE it (D-8395) is the
   * caller's own liveness, taken only when the caller holds a live claim this
   * take could re-chain: an input to the decision, like `holderDeliverable`,
   * never a precondition the transaction trusts — the store re-reads its rows.
   *
   * A claim writes NOTHING to the registry — no `.hold`, no run, no verb, no
   * grant (D12 ruling 1; `claims-no-hold.test.ts` exercises the real
   * `sweepNames` to hold that). Re-POSTing the same paths RENEWS and
   * re-writes `intent`, which is the naming signal that replaces the frozen
   * ai-title.
   */
  app.post('/api/claims', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const coord = deps.coord;
    if (!requireMailToken(req, reply, 'POST /api/claims')) return;

    const body = (req.body ?? {}) as Record<string, unknown>;
    const { byId, byUuid, project, intent } = body;
    const pathsRaw = body['paths'];
    const runIdRaw = body['runId'];
    if (typeof byId !== 'string' || typeof byUuid !== 'string' ||
        typeof project !== 'string' || project.trim() === '' ||
        typeof intent !== 'string' || intent.trim() === '' ||
        !Array.isArray(pathsRaw) || pathsRaw.length === 0 ||
        !pathsRaw.every((p) => typeof p === 'string' && p !== '')) {
      return reply.code(400).send({ ok: false, error: 'bad-request',
        detail: 'byId/byUuid/project/intent strings, paths a non-empty array of non-empty strings' });
    }
    const paths = pathsRaw as string[];
    let runId: number | null;
    if (runIdRaw === undefined || runIdRaw === null) {
      runId = null;
    // The same lower bound as the mail reader above and the kickoff route's
    // (D-1165) — byte-identical logic, differing only in the refusal shape.
    } else if (typeof runIdRaw === 'number' && Number.isInteger(runIdRaw) && runIdRaw >= 1) {
      runId = runIdRaw;
    } else {
      return reply.code(400).send({ ok: false, error: 'bad-request',
        detail: 'runId must be a positive integer when given' });
    }

    if (paths.length > CLAIM_PATHS_MAX) {
      return reply.code(413).send({ ok: false, error: 'oversize', limit: CLAIM_PATHS_MAX,
        detail: `paths exceeds ${CLAIM_PATHS_MAX} entries` });
    }
    if (paths.some((p) => Buffer.byteLength(p, 'utf8') > CLAIM_PATH_MAX_BYTES)) {
      return reply.code(413).send({ ok: false, error: 'oversize', limit: CLAIM_PATH_MAX_BYTES,
        detail: `a path exceeds ${CLAIM_PATH_MAX_BYTES} bytes` });
    }
    if (Buffer.byteLength(intent, 'utf8') > CLAIM_INTENT_MAX_BYTES) {
      return reply.code(413).send({ ok: false, error: 'oversize', limit: CLAIM_INTENT_MAX_BYTES,
        detail: `intent exceeds ${CLAIM_INTENT_MAX_BYTES} bytes — it renders on PeerSummary, it is not a spec` });
    }

    if (!(await requireAttribution(reply, byId, byUuid, 'byUuid', 'claimTake'))) return;

    if (runId !== null) {
      const read = coord.run(runId);
      // D-2545: the row is there and unreadable — not absent. 503, so the
      // claimant does not go looking for a typo in an id that is correct.
      if (!read.ok) {
        return reply.code(503).send({ ok: false, error: 'run-unreadable', detail: read.detail });
      }
      if (read.run === null) {
        return reply.code(404).send({ ok: false, error: 'unknown-run', detail: `no run ${runId}` });
      }
    }

    // D-8395 (operator ruling 2026-11-12): a RUNNING holder's re-take inside the last lease before its hard cap starts
    // a new window as a chained row. The caller is measured only when it holds such a claim on these paths, by the
    // watcher's own reading (`claimLivenessProbe`) over one registry read; unlistable is doubt, which never re-chains.
    // The fleet is read at most ONCE per request (spec §2.3's one observation), memoized: this check and the conflict
    // arm below share it. Its rows are `assembleFleet`'s and its listing is the presence ladder's. Unlistable gives no
    // rows and a `null` listing.
    let fleetRead: Promise<{ reg: Awaited<ReturnType<typeof readRegistryMeasured>>; sessions: Awaited<ReturnType<typeof assembleFleet>> }> | undefined;
    const measureFleet = () => (fleetRead ??= (async () => {
      // [registry-refused:reports]
      const reg = await readRegistryMeasured(deps.io, deps.cfg);
      const sessions = await assembleFleet(deps.io, deps.cfg, deps.tmux, liveStateReaderOver(deps.io),
        fleetNow(), { records: reg.listed ? reg.records : [], coord: deps.coord });
      return { reg, sessions };
    })());
    const now = Date.now();
    const asked = paths.flatMap((p) => normalizeClaimPath(p) ?? []);
    const own = coord.claimsForProject(project.trim()).filter((c) => c.heldBy === byId);
    let callerLiveness: LivenessVerdict = 'unmeasurable';
    if (rechainTargets(own, asked, now, 'running').length > 0) {
      const { reg, sessions } = await measureFleet();
      if (reg.listed) callerLiveness = claimLivenessProbe(sessions, reg.refused).liveness(byId);
    }
    const r = coord.claimAttempt({ project: project.trim(), paths, sessionId: byId,
      uuid: byUuid, intent, runId, now, callerLiveness });
    if (r.ok) {
      // The store's ok arm is the rows themselves; the wire summary is DERIVED
      // from them, one reader: `renewed` is true exactly when some row's lease
      // was re-armed after its creation, and the two horizons are the earliest
      // across the batch — the only bound that is true of everything acquired.
      // D-8392: `lapsedSince` only when the caller re-took paths its own recent lapse held — a gap it must re-check.
      const answer: ClaimTakeAnswer = {
        ok: true, ids: r.claims.map((c) => c.id),
        expiresAt: Math.min(...r.claims.map((c) => c.expiresAt)),
        hardExpiresAt: Math.min(...r.claims.map((c) => c.hardExpiresAt)),
        renewed: r.claims.some((c) => c.renewedAt > c.createdAt) || r.rechained.length > 0,
        ...(r.lapsedSince.length > 0 ? { lapsedSince: r.lapsedSince } : {}),
        // D-8395: present only when this take carried a running holder's claim into a new 8 h window.
        ...(r.rechained.length > 0 ? { rechained: r.rechained } : {}),
      };
      return reply.code(200).send(answer);
    }
    switch (r.why) {
      case 'bad-path':
        return reply.code(400).send({ ok: false, error: 'bad-path', paths: r.paths,
          detail: "claiming '.' or the whole repo IS the module wedge — name the paths" });
      case 'conflict': {
        // Measurement happens ONLY here, after the sync decision: two reads
        // per losing attempt, none per winning one. The presence ladder is the
        // peers route's exactly, and the store's at-rest 'unknown' on each
        // conflict row is REPLACED by what was measured — with the mailHint
        // re-derived through the L1's own `claimMailHint`, so the degradation
        // rule (no:<reason> -> null, never a silent send) has one spelling.
        // ONE registry read (spec §2.3), `measureFleet`'s, the same one the re-chain check took if it took one: its
        // rows are `assembleFleet`'s and its listing is the presence ladder's, so the two describe one observation.
        // Unlistable gives no rows and a `null` listing: every holder reads unmeasurable, never absent and never
        // `yes` off a second read the ladder did not see.
        const { reg, sessions } = await measureFleet();
        const names = reg.listed ? reg.names : null;
        const deliverableOf = (id: string): PeerDeliverable => {
          const row = sessions.find((s) => s.id === id);
          if (row) {
            return peerDeliverable({
              registry: row.unmeasured.length > 0 ? 'unmeasurable' : 'measured',
              tmux: 'live', panePid: 0, lifecycle: row.lifecycle ?? 'unmeasurable', hibernated: row.hibernatedAt !== null,
            });
          }
          if (names === null) {
            return peerDeliverable({ registry: 'unmeasurable', tmux: 'unknown',
              panePid: null, lifecycle: 'unmeasurable', hibernated: false });
          }
          return peerDeliverable({
            registry: names.includes(`${id}.uuid`) ? 'unmeasurable' : 'absent',
            tmux: 'unknown', panePid: null, lifecycle: 'unmeasurable', hibernated: false,
          });
        };
        const conflicts: ClaimConflict[] = r.conflicts.map((c) => {
          const deliverable = deliverableOf(c.heldBy);
          return { ...c, deliverable,
            mailHint: claimMailHint(c.path, c.heldBy, deliverable) };
        });
        return reply.code(409).send({ ok: false, error: 'claim-conflict', conflicts });
      }
      default: {
        const _exhaustive: never = r;
        return reply.code(500).send({ ok: false, error: 'internal',
          why: (_exhaustive as { why: string }).why });
      }
    }
  });

  /**
   * `POST /api/claims/:id/release` — the claimant lets go on the final merge.
   * Box token + the same attribution as the claim; the OWNER check is this
   * route's, against the live table, because the landed `ClaimEndResult` has
   * no `not-owner` arm — the store stamps `endedBy` from its caller and
   * checks nothing, so the check lives here or nowhere (`not-owner` names the
   * holder). A second release is `claim-terminal`, never idempotent-200: the
   * row already carries an `endedBy`, and overwriting who ended a claim would
   * be the `ws-restore` forgery in miniature.
   */
  app.post('/api/claims/:id/release', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const coord = deps.coord;
    if (!requireMailToken(req, reply, 'POST /api/claims/:id/release')) return;

    const body = (req.body ?? {}) as { byId?: unknown; byUuid?: unknown };
    if (typeof body.byId !== 'string' || typeof body.byUuid !== 'string') {
      return reply.code(400).send({ ok: false, error: 'bad-request' });
    }
    const { id: idParam } = req.params as { id: string };
    const id = parseCanonicalPositiveSafeInteger(idParam);
    if (id === null) return reply.code(400).send({ ok: false, error: 'bad-request' });

    if (!(await requireAttribution(reply, body.byId, body.byUuid, 'byUuid', 'claimRelease'))) return;
    // Ownership, decided on the LIVE table before the store ends anything: a
    // terminal row falls through to the store, whose answer is the honest
    // `claim-terminal`/`unknown-claim` — `not-owner` is only ever said about
    // a claim that is still someone's.
    const live = coord.activeClaims().find((c) => c.id === id);
    if (live !== undefined && live.heldBy !== body.byId) {
      return reply.code(403).send({ ok: false, error: 'not-owner', heldBy: live.heldBy });
    }
    return sendClaimEndOutcome(reply, coord.claimRelease(id, body.byId, Date.now()));
  });

  /**
   * `POST /api/claims/:id/break` — the OPERATOR's door, the THIRD of the FOUR
   * routes in this file that are UNGATED: deliberately NOT behind
   * `requireMailToken`, the `POST /api/runs/:id/abandon` shape (D-282's
   * argument, applied by build 9 D12/D16). The ordinal is this door's PLACE in
   * the order they were opened and stays true whatever opens next; the number
   * beside it is a claim about the tree today, which is why it is now derived
   * from `UNGATED.size` by a scanner rather than trusted —
   * `POST /api/runs/:id/reclaim` (program-leverage wave 5) is the fourth. The
   * box token authenticates the fleet host, and the sessions
   * that hold claims live there and hold that token — a session wedged behind
   * a dead holder's claim must not find the release valve behind the same key
   * the holder used to take it. So this rides the PWA's session-gated surface:
   * with `CCRC_AUTH` armed it sits behind the session gate like abandon and
   * pause, and the operator with a phone is the one who can walk through it.
   *
   * THE REQUEST BODY IS NEVER READ (the D-280 rule, verbatim): `endedBy:
   * 'operator'` is a literal at THIS call site, so a caller cannot send a
   * field that forges who broke the claim. It is also UNNAMED in both skill
   * corpora — `coordinator-skill.test.ts`'s parity EXEMPT set carries it
   * beside `POST /api/runs/:id/abandon`, because naming it would be an
   * invitation the skills' own contract forbids: a coordinator that breaks a
   * worker's claim has stopped coordinating, and a worker that breaks a
   * peer's has stopped being a peer. Breaking destroys no history — the row
   * survives as `state:'broken'`, which is the lapse-don't-delete rule doing
   * its job.
   */
  app.post('/api/claims/:id/break', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const { id: idParam } = req.params as { id: string };
    const id = parseCanonicalPositiveSafeInteger(idParam);
    if (id === null) return reply.code(400).send({ ok: false, error: 'bad-request' });
    return sendClaimEndOutcome(reply, deps.coord.claimBreak(id, 'operator', Date.now()));
  });

  /**
   * `GET /api/claims?project=&all=1` — the claim table, EXEMPT-BUT-
   * AUTHENTICATED (D-149's pattern): the coordinator asks it COOKIELESS before
   * splitting work (clause 10 — "a wave that dispatches two workers onto
   * overlapping claims is a defect in the ledger"), and the PWA's
   * HotFilesStrip reads it with a cookie. Default is LIVE claims only, with
   * `expiresAt > now` derived by THIS reader (D4's doctrine, the peers
   * route's own idiom) — a lapsed-but-unswept row is not live; `?all=1` opts
   * into history VERBATIM, stored word and all — `"held by X until it died"`
   * is an answer lapse-don't-delete exists to keep. `project` optional:
   * absent means every project, which is the HotFilesStrip's whole-fleet
   * read (live rows only) — and the PWA's `claims({all:true})` history call
   * rides the same door, so `all=1` without a project answers EVERY
   * project's rows verbatim (`allClaims`), ended included: the same read
   * the project arm's `all` gives one project. D-8392: the default
   * per-project answer adds `recentlyLapsed` (`ClaimsListAnswer`), the rows
   * that lapsed within the last `CLAIM_LEASE_MS`, an unswept one included,
   * so the coordinator's read tells a lapse from a claim never taken.
   */
  app.get('/api/claims', async (req, reply) => {
    if (deps.cfg.authEnabled) {
      const session = sessionAuth(req);
      if (session.reason !== 'session') {
        const token = checkMailToken(deps.mailToken ?? null, req.headers[MAIL_TOKEN_HEADER], 'GET /api/claims');
        if (token !== 'ok') {
          return reply.code(401).send({
            ok: false,
            error: 'unauthenticated',
            verdict: session.verdict,
            detail: 'GET /api/claims takes a session cookie OR the box token ' +
              `(${MAIL_TOKEN_HEADER}); the coordinator reads it cookieless from the fleet host`,
          });
        }
      }
    }
    if (!deps.coord) return notConfigured(reply);
    const q = req.query as { project?: unknown; all?: unknown };
    const project = typeof q.project === 'string' && q.project.trim() !== ''
      ? q.project.trim() : null;
    const all = q.all === '1' || q.all === 'true';
    const now = Date.now();
    if (project !== null && !all) {
      // D-8392: the default per-project read the coordinator makes (clause 10) answers its recent lapses beside the
      // live rows, so a lapse no longer reads like a claim never taken. `claims` keeps meaning live rows only.
      const rows = deps.coord.claimsForProject(project);
      const answer: ClaimsListAnswer = {
        ok: true,
        claims: rows.filter((c) => c.expiresAt > now),
        recentlyLapsed: recentlyLapsedClaims(
          [...rows, ...deps.coord.lapsedClaimsSince(project, lapseWindowStart(now))], now),
      };
      return reply.code(200).send(answer);
    }
    const claims = project !== null
      ? deps.coord.claimsForProject(project, true)
      : (all ? deps.coord.allClaims()
             : deps.coord.activeClaims().filter((c) => c.expiresAt > now));
    return reply.code(200).send({ ok: true, claims });
  });

  /**
   * `POST /api/ledger/deviations` — the allocator (D13). Box-token gated: the
   * coordinator allocates the program's whole block AT RUN-OPEN (clause 10),
   * so a wave in flight never calls this; a worker that cannot reach it MUST
   * NOT invent a number (inventing is the root cause — bb47c9e, 30 files, 394
   * D-ref lines rewritten under merge pressure) and writes `D-TBD-<slug>`,
   * which `dtbd.test.ts` turns into a red suite on any diff that tries to
   * land one.
   *
   * The append-to-file-FIRST, commit-SECOND ordering lives inside
   * `allocateDeviations` (`ledgerlog.ts`): recovery is MAX(file, db), so a
   * number is SKIPPED, never reissued — a gap costs nothing (the ledger is
   * prose, parsed by nothing); a reissue costs the incident. Until
   * `sweepLedgerFloor` has seeded the project, allocation SEEDS IT HERE (wave
   * 2, F2) and only then answers `409 not-seeded` — `openCoordDb`'s "refuse to
   * start rather than open empty", one level up.
   *
   * No `coordMutex`, still — but the reason has NARROWED, so read it rather
   * than reusing it. There IS now an await on this path (the synchronous floor
   * seed), and it sits BETWEEN two `allocate()` calls rather than inside one:
   * each call is still a single synchronous store transaction with nothing
   * awaited inside it, which is the property that mattered. What the seed adds
   * between them is idempotent by construction — `raiseLedgerFloor` only ever
   * raises — so a racing writer costs a retry, never a wrong number. The
   * PRIMARY KEY (project, n) backstop firing under a future refactor that loses
   * that transaction is retried 3x in-request (spec §3) and then thrown loudly.
   *
   * The wire `floor` is the NEXT FREE number — the landed `AllocatedBlock`
   * carries the SEEDED floor, which allocation never moves (the next block
   * derives from MAX(file, db)), so this route derives next-free from the
   * block it just minted: the numbers are contiguous, so it is the last + 1.
   */
  app.post('/api/ledger/deviations', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const coord = deps.coord;
    if (!requireMailToken(req, reply, 'POST /api/ledger/deviations')) return;

    const body = (req.body ?? {}) as Record<string, unknown>;
    const { project, count, title, byId } = body;
    if (typeof project !== 'string' || project.trim() === '' ||
        typeof count !== 'number' ||
        typeof title !== 'string' || title.trim() === '' ||
        !(byId === undefined || typeof byId === 'string')) {
      return reply.code(400).send({ ok: false, error: 'bad-request',
        detail: 'project/title strings, count a number, byId a string when given' });
    }
    // The one field the allocator writes ONCE PER NUMBER: `LedgerLog.append`
    // repeats the full title on every line of the block, so an uncapped title
    // multiplies by count (<= LEDGER_ALLOC_MAX) into an append-only file
    // nothing deletes from. UTF-8 BYTES, measured before the trim the store
    // call applies, and the same 413 arm as the claims intent cap — refuse,
    // never truncate.
    if (Buffer.byteLength(title, 'utf8') > LEDGER_TITLE_MAX_BYTES) {
      return reply.code(413).send({ ok: false, error: 'oversize', limit: LEDGER_TITLE_MAX_BYTES,
        detail: `title exceeds ${LEDGER_TITLE_MAX_BYTES} bytes — the log writes it once per allocated number` });
    }

    // 3x in-request retry on a THROWN constraint violation (spec §3): the
    // PRIMARY KEY (project, n) backstop is loud by design, and a transient
    // loser re-reads MAX(file, db) on the next attempt and lands on fresh
    // numbers. Anything still throwing after three attempts propagates as
    // the 500 it is — an unreadable ledger log is in that class deliberately
    // (`maxAllocated` throws rather than reading an unreadable file as
    // empty, because "empty" is exactly the reissue the file prevents).
    const allocate = () => {
      for (let attempt = 1; ; attempt++) {
        try {
          return coord.allocateDeviations({ project: project.trim(), count,
            title: title.trim(), allocatedTo: byId ?? '', runId: null,
            now: Date.now() }, ledgerLog);
        } catch (err) {
          if (attempt >= 3) throw err;
        }
      }
    };
    // SYNCHRONOUS SEED (wave 2, F2 — spec section 4 item 2). Allocate FIRST,
    // and reach for the filesystem only once the allocator has said the one
    // thing a seed can answer.
    //
    // That ordering is not an optimisation. `decideAllocation` checks
    // `bad-count` BEFORE `not-seeded` deliberately, so a caller with both
    // defects learns the one it can fix this instant; seeding up front would
    // spend a document walk on a request that could never have been served,
    // and avoiding that would mean a second copy of the count predicate here
    // in L4 — where the decision does not belong.
    let r = allocate();
    let seedFailure: FloorMeasurement | null = null;
    if (!r.ok && r.why === 'not-seeded') {
      const m = await measureLedgerFloor(
        { io: deps.io, projectsRoot: deps.cfg.projectsRoot }, project.trim());
      if (m.ok) {
        // `raiseLedgerFloor` only ever raises, in SQL rather than by caller
        // discipline, so this is safe to run concurrently and repeatedly: a
        // racing sweep that got there first simply wins.
        coord.raiseLedgerFloor(project.trim(), m.scan.floor, m.scan.evidence, Date.now());
        r = allocate();
      } else {
        seedFailure = m;
      }
    }
    if (r.ok) {
      const numbers = [...r.allocation.numbers];
      return reply.code(201).send({ ok: true, numbers,
        floor: numbers[numbers.length - 1]! + 1 });
    }
    switch (r.why) {
      case 'not-seeded':
        // TWO conditions, two sentences, because an operator acts on them
        // differently: one is a box to fix, the other is a plan to write.
        //
        // The ternary's polarity is deliberate. `seedFailure` is null in
        // exactly two cases — the seed was never attempted (unreachable on this
        // arm, since `not-seeded` is what triggers it), or the seed SUCCEEDED
        // and the retry still refused, which is a lost race and about which
        // "could not be measured" is the honest thing to say. Defaulting the
        // other way would claim a completed measurement that may never have
        // run.
        return reply.code(409).send({ ok: false, error: 'not-seeded',
          detail: seedFailure !== null && seedFailure.why === 'no-refs'
            ? `no floor for ${project.trim()} — its docs/superpowers plans and specs were read ` +
              'and name no D-<n> at all, so there is nothing to seed from; the allocator fails ' +
              'shut rather than minting from a guess (D13)'
            : `no floor for ${project.trim()} — it could not be measured (the docs tree would ` +
              'not list, a file would not read, or the walk ran out of budget), so nothing was ' +
              'proven either way; the allocator fails shut rather than minting from a guess (D13)' });
      case 'bad-count':
        return reply.code(400).send({ ok: false, error: 'bad-request',
          detail: `count is an integer 1..${LEDGER_ALLOC_MAX} — a bigger block is likelier ` +
            'a caller bug than a program (decideAllocation, ledger.ts)' });
      default: {
        const _exhaustive: never = r;
        return reply.code(500).send({ ok: false, error: 'internal',
          why: (_exhaustive as { why: string }).why });
      }
    }
  });

  /**
   * `GET /api/ledger?project=` — the allocation record and the floor, read
   * cookieless from the fleet host (box token, the `GET /api/mail` convention:
   * a read with no attribution to check). Per-project, REQUIRED: `ledger_alloc`
   * is `PRIMARY KEY (project, n)` and a floor is meaningless across projects.
   * `floor: null` is "not seeded", a different fact from 0 — no overloaded
   * value at the seam. On a seeded project the floor answered is the NEXT
   * FREE number — the seeded floor walked past the issued rows, what the next
   * POST would mint from this table (the file's half of MAX(file, db) only
   * diverges after a crash between append and commit, and the next POST
   * re-measures it regardless). `stale` is DERIVED here, per row, from
   * `allocatedAt`, `state` and this read's clock (`LEDGER_STALE_MS`) — never
   * stored, `DEVIATION_ALLOC_STATES`'s own D4 argument — so a phone can see
   * it without owning a clock policy.
   */
  app.get('/api/ledger', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    if (!requireMailToken(req, reply, 'GET /api/ledger')) return;
    const q = req.query as { project?: unknown };
    if (typeof q.project !== 'string' || q.project.trim() === '') {
      return reply.code(400).send({ ok: false, error: 'bad-request',
        detail: 'the ledger is per-project — ?project= is required' });
    }
    const project = q.project.trim();
    const now = Date.now();
    const floorRow = deps.coord.ledgerFloor(project);
    const rows = deps.coord.ledgerAllocations(project);
    const maxN = rows.reduce((m, a) => Math.max(m, a.n), 0);
    return reply.code(200).send({
      ok: true,
      floor: floorRow === null ? null : Math.max(floorRow.floor, maxN + 1),
      allocations: rows.map((a) => ({ ...a,
        stale: a.state === 'allocated' && a.allocatedAt <= now - LEDGER_STALE_MS })),
    });
  });

  /**
   * `GET /api/landing?project=[&pr=]`: the landing line (wave 5h: `entries` are the ones still in the line, or with
   * `?pr=` that PR's entry in any state; `entriesScope` says which), read cookieless from the fleet host before the coordinator
   * enqueues. Since landing order wave 5j-a (D-9048) it takes a live session OR the box token, the `GET /api/feed`
   * arrangement, checked before `501 not-configured`, and it opens on a dark box like every dual-credential read: the
   * console reads it with a session and `ccrc-api landing show` cookieless. It has no attribution to check, and
   * `?project=` is per-project and REQUIRED. The order is computed on this read by `landingLine.ts#landingOrder` and never stored. A project with
   * no `landing_projects` row answers both flags `false`. `binding` (wave 5i) is decided on this read from the current facts and the watcher's
   * latest control snapshot, never stored; the top-level `mainRedHold` is the hold as recomputed on this read from that snapshot, not the stored flag. The read is advisory in 5e (D-7626). The handler decides nothing: decide in L1, act here.
   */
  app.get('/api/landing', async (req, reply) => {
    // EXEMPT-BUT-AUTHENTICATED (landing order wave 5j-a, D-9048), the `GET /api/feed` shape: authenticate before
    // `not-configured`, preserving the global gate's information boundary on an armed box.
    if (deps.cfg.authEnabled) {
      const session = sessionAuth(req);
      if (session.reason !== 'session'
        && checkMailToken(deps.mailToken ?? null, req.headers[MAIL_TOKEN_HEADER], 'GET /api/landing') !== 'ok') {
        return refuseRoute(reply, 'unauthenticated', { verdict: session.verdict, detail: 'GET /api/landing takes a session cookie OR the box token ' +
          `(${MAIL_TOKEN_HEADER}); ccrc-api reads it cookieless from the fleet host` });
      }
    }
    if (!deps.coord) return notConfigured(reply);
    const query = parseLandingReadQuery(req.query);
    if (!query.ok) return refuseRoute(reply, 'bad-request', { detail: query.detail });
    const { project, pr } = query;
    // The landing line's one read (`landingRead.ts#landingLineRead`), which the Overlord's landing reader door calls too; the
    // route's own now.
    const now = Date.now();
    const read = landingLineRead(deps.coord, watcher?.currentLandingControl(project, now), project, pr, now);
    if (!read.ok) { const { ok: _ok, error, ...extra } = read; return refuseRoute(reply, error, extra); }
    return reply.code(200).send({ ok: true, ...read.view });
  });

  /** The two attributed landing writes: body parse (L1), measured attribution, then ONE synchronous store call inside
   *  `coordMutex` with no await between the store's facts, decision and write. The setter is the attributed `byId`. */
  const landingWrite = async (req: FastifyRequest, reply: FastifyReply, kind: 'entry' | 'order', lane: OtherLane) => {
    const parsed = parseLandingWrite(kind, req.body);
    if (!parsed.ok) return refuseRoute(reply, 'bad-request', { detail: `the landing ${kind} body is not a closed, well-formed request` });
    if (!(await requireAttribution(reply, parsed.request.byId, parsed.request.byUuid, 'byUuid', lane))) return;
    return coordMutex.run(async () => {
      const r = actLandingWrite(landingCommandOf(parsed), Date.now(), { write: (c, at) => deps.coord!.writeLandingAuthority(c, at), notice });
      if (!r.ok) { const { ok: _ok, error, ...extra } = r; return refuseRoute(reply, error, extra); }
      const { ok: _ok, coordinator: _c, released: _r, ...answer } = r;
      return reply.code(200).send({ ok: true, ...answer });
    });
  };
  app.post('/api/landing/entries', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    if (!requireMailToken(req, reply, 'POST /api/landing/entries')) return;
    return await landingWrite(req, reply, 'entry', 'landingEntries');
  });
  app.post('/api/landing/order', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    if (!requireMailToken(req, reply, 'POST /api/landing/order')) return;
    return await landingWrite(req, reply, 'order', 'landingOrder');
  });

  /** `POST /api/landing/pause` and `POST /api/landing/withdraw` (landing order wave 5j-b, D-9049): the operator's two doors on
   *  the line, session-gated only. Armed, the global gate demands a session; dark, each works and records `flag-off`. The
   *  actor is this file's one expression, and no sign-in decision is made here. The L1 decider and the one authority writer
   *  decide and journal; neither door chooses, reorders or brings forward an entry, and the answer names no head. */
  const landingDoor = async (req: FastifyRequest, reply: FastifyReply, kind: 'pause' | 'withdraw') => {
    const parsed = parseLandingDoor(kind, req.body);
    if (!parsed.ok) return refuseRoute(reply, 'bad-request', { detail: `the landing ${kind} body is not a closed, well-formed request` });
    const actor = deps.cfg.authEnabled ? deviceActor(sessionAuth(req).device) : 'flag-off';
    const ports = { write: (c, at) => deps.coord!.writeLandingAuthority(c, at), notice } satisfies LandingWritePorts;
    return coordMutex.run(async () => {
      if (parsed.kind === 'pause') {
        const r = actLandingWrite({ kind: 'pause', project: parsed.project, paused: parsed.paused, setBy: 'operator', actor }, Date.now(), ports);
        if (!r.ok) { const { ok: _ok, error, ...extra } = r; return refuseRoute(reply, error, extra); }
        const { ok: _ok, ...answer } = r;
        return reply.code(200).send({ ok: true, ...answer });
      }
      const r = actLandingWrite({ kind: 'withdraw', project: parsed.project, pr: parsed.pr, pinnedAt: parsed.pinnedAt, setBy: 'operator', actor },
        Date.now(), ports);
      if (!r.ok) { const { ok: _ok, error, ...extra } = r; return refuseRoute(reply, error, extra); }
      const { ok: _ok, coordinator: _c, ...answer } = r;
      return reply.code(200).send({ ok: true, ...answer });
    });
  };
  app.post('/api/landing/pause', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    return await landingDoor(req, reply, 'pause');
  });
  app.post('/api/landing/withdraw', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    return await landingDoor(req, reply, 'withdraw');
  });

  /* ── asks (ask pre-emption lane, Task 9) ─────────────────────────────── */

  // `freshAskAt` (the D-2170 fail-shut re-measurement `takeAskForAnswer`'s
  // CAS is checked against) is `registry.ts`'s export now, fix round 1
  // finding 2, so a security-relevant fail-shut guard has no second copy
  // that could silently drift. Since W3 Q3f (D-7030) its one reader on the
  // answer paths is `coord/questions.ts`, the claimant's and the operator's
  // cores. See `registry.ts`'s own doc comment on it for the full reasoning.

  /**
   * `GET /api/asks?parent=<id>&state=<AskState>` — Task 11, the READ side of
   * the ask pre-emption lane. Two callers, two credentials: a fleet PARENT
   * reading its own children's open asks (so it can see whether two children
   * are asking contradictory things, before either grace window lapses), and
   * the PWA reading the same record for the operator's chip (Task 19).
   *
   * D-149'S SHAPE, COPIED VERBATIM FROM `GET /api/claims` (five shipped GETs
   * already do this; do not invent a third shape): a live session cookie OR
   * the box token, never neither, and AUTHENTICATE BEFORE ANSWERING ANYTHING
   * INCLUDING THE 501 below — `GET /api/runs`'s own docstring is the reason
   * this order matters at all: a bare `501` would tell an anonymous tailnet
   * caller whether this box runs coordination, which no other route leaks.
   *
   * CROSS-PARENT SCOPING — the crux of this task, and the one respect in
   * which this route is NOT a copy of `GET /api/claims`. That route's data
   * (project paths) is fleet-wide and meant to be read across sessions; an
   * ask's `question` is not — CLAUDE.md's own framing is "whether two
   * children are asking contradictory things", which presumes the reader is
   * one specific parent, not every session on the box. The box token proves
   * only "a process on this box" — ONE SHARED SECRET, identical for every
   * session on the fleet host — so a bare token would let ANY session read
   * ANY OTHER parent's open asks by changing `?parent=`. The PWA/cookie
   * caller IS the operator and reads across parents by design (unchanged);
   * a box-token caller may not, so it must additionally ATTRIBUTE itself as
   * the very parent it names — `?fromUuid=` standing in for the mutation
   * routes' body field of the same name, checked against `?parent=` through
   * the SAME registry gate `POST /api/claims` and both ask-mutation routes
   * already run (`requireAttribution`; no separate `fromId` — the `parent`
   * being asked about IS the identity under proof). A missing or mismatched
   * `fromUuid` refuses `400`/`403`, exactly as it does on those routes.
   *
   * HELD FOR IT, NOT MERELY ADDRESSED TO IT (D-5530): `asksForParent` lists
   * only rows held for the parent. A row minted `released` was held for
   * nobody — its parent was never mailed it and may not answer it (D-5363) —
   * so its question text is not that parent's to read, from either
   * credential; the operator already has it as a push.
   *
   * THIS IS FRESHNESS, NOT FORGERY-PROOFNESS — `requireAttribution`'s own
   * honesty, `POST /api/mail`'s docstring above (:427-433), applies unchanged
   * here: every session on the box can read every `.uuid` file under the one
   * UNIX user this fleet runs as, including the parent's, so a determined
   * caller can satisfy this check for a parent it is not. What it closes is
   * an ACCIDENTAL cross-parent read — the box token alone, with no `parent`
   * check at all — not a deliberate one; a session willing to go read its
   * neighbour's `.uuid` file already has read access to that neighbour's
   * live pane by the same fact (single UNIX user, no caller auth, `CLAUDE.md`).
   *
   * This scoping sits ONLY inside the box-token branch of the `authEnabled`
   * block, deliberately: on a DARK box (`CCRC_AUTH` off, the shipped
   * default) this route stays unauthenticated end to end, byte-identical to
   * every other dual-credential GET's DARK behaviour
   * (`peers-route.test.ts`'s own DARK case) — a box with no session gate has
   * no notion of "a box-token caller" distinct from "anyone touching this
   * box" left to scope (CLAUDE.md: "Identity on the fleet is attribution,
   * not authentication: single UNIX user, ccd has no caller auth").
   */
  app.get('/api/asks', async (req, reply) => {
    let viaBoxToken = false;
    if (deps.cfg.authEnabled) {
      const session = sessionAuth(req);
      if (session.reason !== 'session') {
        const token = checkMailToken(deps.mailToken ?? null, req.headers[MAIL_TOKEN_HEADER], 'GET /api/asks');
        if (token !== 'ok') {
          return reply.code(401).send({
            ok: false,
            error: 'unauthenticated',
            verdict: session.verdict,
            detail: 'GET /api/asks takes a session cookie OR the box token ' +
              `(${MAIL_TOKEN_HEADER}); a fleet parent reads its own children's asks cookieless`,
          });
        }
        viaBoxToken = true;
      }
    }
    if (!deps.coord) return notConfigured(reply);
    const coord = deps.coord;

    const q = req.query as { parent?: unknown; state?: unknown; fromUuid?: unknown };
    if (typeof q.parent !== 'string' || q.parent.trim() === '') {
      return reply.code(400).send({ ok: false, error: 'bad-request', detail: '?parent= is required' });
    }
    const parent = q.parent.trim();
    let state: AskState | undefined;
    if (q.state !== undefined) {
      if (!isAskState(q.state)) {
        return reply.code(400).send({ ok: false, error: 'bad-request',
          detail: '?state=, when given, must be a valid AskState' });
      }
      state = q.state;
    }

    if (viaBoxToken) {
      // The box token alone cannot prove WHICH parent is asking — only that
      // some process on this box did. `fromUuid` is the registry proof, the
      // same shape `/answer` and `/release` already require of their
      // callers, checked against `parent` rather than a separate `fromId`.
      if (typeof q.fromUuid !== 'string') {
        return reply.code(400).send({ ok: false, error: 'bad-request',
          detail: 'a box-token caller must also prove its identity — pass ?fromUuid=' });
      }
      if (!(await requireAttribution(reply, parent, q.fromUuid, 'fromUuid'))) return;
    }

    const read = openFor(coord, parent, state);
    // D-2545, ALL-OR-FAILURE: the parent's entire evidentiary surface is this
    // list, so a partial one is worse than none — it looks complete.
    if (!read.ok) {
      return reply.code(503).send({ ok: false, error: 'ask-unreadable', detail: read.detail });
    }
    return reply.code(200).send({ ok: true, asks: read.asks });
  });

  // ── approvals: the server half (coordinator-first routing spec 2026-10-17 §6.3, plan Task 16, D-5298) ───────────
  //
  // A dispatched child's PermissionRequest hook asks (`POST /api/approvals`), the server mints a row held for the
  // child's run's attributed claimant (D-5530, D-5531: wherever it sits, no project compared) and mails it, the
  // claimant rules (`POST /api/questions/approval-<n>/rule`), the server signs the ruling with a key that never leaves this box,
  // and the hook fetches it (`GET /api/approvals/:id/ruling?nonce=`) and verifies it with the pinned public key. Every
  // refusal answers through `refuseRoute` (D-5381): the hook prints nothing on any of them, so the prompt stays the
  // operator's (spec §12 invariant 4).

  /** The signer, created on this server's first start with a coordination store (spec §6.4). A failure to create or
   *  read it is warned once and leaves every signing route refusing `internal`, never a key made up elsewhere. */
  let approvalSigner: ApprovalSigner | null = null;
  const signerFor = (): ApprovalSigner | null => {
    if (approvalSigner !== null) return approvalSigner;
    try {
      approvalSigner = loadOrCreateApprovalSigner(deps.cfg.ccrcDir);
    } catch (err) {
      console.warn(`ccrc-server: the approval signing key could not be loaded (${err instanceof Error ? err.message : String(err)}) — approvals refuse until it can`);
    }
    return approvalSigner;
  };
  if (deps.coord) signerFor();

  /** Either kill switch (spec §6.8): the fleet box's `$REG/approvals-disabled`, read off the registry listing as the
   *  hold reads `asks-disabled` (an unlistable registry reads as ON, fail shut), and the server box's own
   *  `~/.ccrc/approvals-disabled`. Both are the operator's; nothing in this tree writes either. */
  const approvalsKilled = async (): Promise<boolean> => {
    if (serverApprovalsDisabled(deps.cfg.ccrcDir)) return true;
    const listing = await deps.io.readdir(deps.cfg.registryDir);
    return listing === null || listing.includes(APPROVALS_DISABLED_FILE);
  };

  /** Task 15's two spawn fields (spec §6.6, D-5360's requirement, D-5391), and where the child's deny digest stands
   *  (Overlord approvals PR 0): `current` when `.deny-settings` equals the managed deny file's CURRENT sha256, `history`
   *  when the installer's digest history names it (a child spawned under an older deny file: held, its allow refused at
   *  the rule door), and `none` otherwise (`denyStandingOf`, L1, decides). Both files are read off the fleet box, and
   *  `.childshell` must show the bash pin. Anything else, including a deny file this box cannot read, is `none`. */
  const denyStanding = async (rec: SessionRecord): Promise<DenyStanding> => {
    const deny = rec.denySettings ?? { kind: 'none' };
    const shell = rec.childShell ?? { kind: 'none' };
    if (deny.kind !== 'digest' || shell.kind !== 'pinned' || shell.shell !== APPROVAL_CHILD_SHELL) return 'none';
    const managed = await deps.io.readFileMeasured(path.join(deps.cfg.registryDir, CHILD_DENY_SETTINGS_FILE));
    const history = await deps.io.readFileMeasured(path.join(deps.cfg.registryDir, CHILD_DENY_DIGESTS_FILE));
    return denyStandingOf(deny.sha256, managed.ok ? createHash('sha256').update(managed.content, 'utf8').digest('hex') : null,
      history.ok ? history.content : null);
  };

  /** The child's live Claude Code version, from its pane's live state file (the read `assembleFleet` makes), or null. */
  const liveVersionOf = async (rec: SessionRecord): Promise<string | null> => {
    const cfgDir = configDirFor(deps.cfg, rec.wrapper);
    if (!cfgDir) return null;
    const pid = await deps.tmux.panePid(rec.id);
    if (pid === null) return null;
    const read = await readLiveStateMeasured(deps.io, cfgDir, pid);
    return read.ok ? read.state.version : null;
  };

  /** Doctor's `approval-digest-mismatch` reads this journal (spec §6.3: "a divergence is never silent"): one line per
   *  `409 digest-mismatch`, `<epoch ms> digest-mismatch <session id>`, in the server box's state directory (D-5490). */
  const journalDigestMismatch = (sessionId: string, now: number): void => {
    try {
      appendFileSync(path.join(deps.cfg.ccrcDir, APPROVAL_REFUSALS_LOG), `${now} digest-mismatch ${sessionId}\n`, { mode: 0o600 });
    } catch (err) {
      console.warn(`ccrc-server: the approval refusals journal could not be appended (${err instanceof Error ? err.message : String(err)})`);
    }
  };

  /** What `questions.raiseApproval` reads (D-7029), built once: this server's closures above, unchanged, and the
   *  server's own store, I/O, config and tmux. Named here, so the raise ladder reaches nothing on its own. Absent with
   *  no coordination store, where the raise answers `notConfigured` before it would be read. */
  const raiseDeps: ApprovalRaiseDeps | undefined = deps.coord === undefined ? undefined : {
    coord: deps.coord, io: deps.io, cfg: deps.cfg, tmux: deps.tmux, masker: deps.masker ?? SHAPE_ONLY_MASKER,
    signerFor, rulingsAllowedHere, heldFor, denyStanding, liveVersionOf, journalDigestMismatch,
  };

  /** What the claimant's cores read (W3 Q3f, D-7030; `questions.rule`, `questions.release`), built once: the raise's
   *  store, I/O, config, tmux, signer, claimant rule and single-box gate, the notice sink, the kill switches' read above,
   *  and the press of a digit into the child's pane over the server's one queue (`askDeps`). Absent with no coordination
   *  store, where every claimant door answers `notConfigured` before it would be read. */
  const claimantDeps: ClaimantDoorDeps | undefined = deps.coord === undefined ? undefined : {
    coord: deps.coord, io: deps.io, cfg: deps.cfg, tmux: deps.tmux, signerFor, rulingsAllowedHere, heldFor, notice,
    // Approvals PR 3 (F2's carry): the one signing site re-checks the child's deny standing at signing.
    denyStanding,
    approvalsKilled, pressAsk: (childId, key, optionIndexes) => answerAsk(askDeps, childId, key, optionIndexes),
  };
  /** A core's answer, sent: the status and the body it answered, never decided here. */
  const sendAnswer = (reply: FastifyReply, a: QuestionDoorAnswer): FastifyReply => reply.code(a.status).send(a.body);

  /**
   * `POST /api/approvals` — a child's hook asks for a ruling (spec §6.3 server steps 1 to 3). The ladder, cheapest
   * refusal first, nothing minted on any refusal above the mint: box token (401), body shape (400), a kill switch
   * (`approvals-disabled`), attribution of `sessionId` by `sessionUuid` (the registry gate every lane uses), the
   * single-box opt-in (`single-box`), the registry's `ChildMark` (`not-a-child`), Task 15's spawn fields
   * (`deny-not-engaged`), the live version (`version-unverified`), the digest and the re-canonicalisation
   * (`digest-mismatch`, journaled), and the claimant rule (`heldFor`, D-5530): `not-a-child` with nothing minted, or a
   * row minted `released` with its reason (`approval-released`), or held. A held request whose class is `forbidden` is
   * minted `released` too, never mailed. Then the mint, the mail, and `201 {id, waitS}`, the window in seconds (D-5441).
   * The route keeps the first five inline, in this order, so the kill switch is read before attribution; from the
   * single-box opt-in on, the ladder is `questions.raiseApproval` (D-7029), whose verdict maps here byte for byte.
   */
  app.post('/api/approvals', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    if (!requireMailToken(req, reply, 'POST /api/approvals')) return;

    const body = (req.body ?? {}) as Record<string, unknown>;
    const { sessionId, sessionUuid, digest, nonce, canonical, truncated } = body;
    if (body['v'] !== 1 || typeof sessionId !== 'string' || !SESSION_ID_RE.test(sessionId)
        || typeof sessionUuid !== 'string' || typeof digest !== 'string' || !SHA256_HEX.test(digest)
        || typeof nonce !== 'string' || !NONCE_HEX.test(nonce)
        || (canonical === undefined) === (truncated === undefined)
        || (canonical !== undefined && (typeof canonical !== 'string' || Buffer.byteLength(canonical, 'utf8') > APPROVAL_REQUEST_MAX_BYTES))
        || (truncated !== undefined && truncated !== true)) {
      return refuseRoute(reply, 'bad-request', { detail: 'v 1, sessionId, sessionUuid, digest (64 hex), nonce (32 hex), and exactly one of canonical (a string) or truncated (true)' });
    }
    if (await approvalsKilled()) return refuseRoute(reply, 'approvals-disabled');
    if (!(await requireAttribution(reply, sessionId, sessionUuid, 'sessionUuid'))) return;
    const v = await questions.raiseApproval({
      sessionId, digest, nonce,
      ...(canonical === undefined ? {} : { canonical: canonical as string }), ...(truncated === true ? { truncated } : {}),
    }, raiseDeps!, Date.now());
    switch (v.kind) {
      case 'single-box': return refuseRoute(reply, 'single-box', { detail: v.detail });
      case 'internal': return refuseRoute(reply, 'internal', { detail: v.detail });
      case 'not-a-child': return refuseRoute(reply, 'not-a-child');
      case 'deny-not-engaged': return refuseRoute(reply, 'deny-not-engaged');
      case 'version-unverified': return refuseRoute(reply, 'version-unverified', { detail: v.detail, trust: v.trust });
      case 'digest-mismatch': return refuseRoute(reply, 'digest-mismatch');
      case 'run-unreadable': return refuseRoute(reply, 'run-unreadable', { detail: v.detail });
      // Released at once: the hook prints nothing, the menu stays with the operator, and nobody is mailed.
      case 'approval-released': return refuseRoute(reply, 'approval-released', { id: v.id, releaseReason: v.releaseReason });
      case 'minted': {
        // Approvals PR 3: the park's word decided and stored at mint; a mint with no park step answers as before.
        if (v.park !== null) return reply.code(201).send({ id: v.id, waitS: v.waitS, park: v.park } satisfies ApprovalRequestAccepted);
        const accepted: ApprovalRequestAccepted = { id: v.id, waitS: v.waitS };
        return reply.code(201).send(accepted);
      }
      default: return v satisfies never;
    }
  });

  /**
   * `GET /api/approvals/:id/ruling?nonce=` — the hook's poll (spec §6.3 hook step 4). Box token; the nonce is the
   * capability: another nonce, or a malformed one, reads as no row (`unknown-approval`, 404), on which the hook stops.
   * `200 {state}` while the row is held; `200 {state, ruling}` once it is `allowed` or `denied`; and a row that is
   * `declined`, `released`, `operator` or `stale` answers its state and no ruling, which the hook stops on (D-5440).
   */
  app.get('/api/approvals/:id/ruling', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const coord = deps.coord;
    if (!requireMailToken(req, reply, 'GET /api/approvals/:id/ruling')) return;
    const id = parseCanonicalPositiveSafeInteger((req.params as { id: string }).id);
    if (id === null) return refuseRoute(reply, 'bad-request');
    const nonce = (req.query as { nonce?: unknown }).nonce;
    const read = coord.approvalById(id);
    if (!read.ok) return refuseRoute(reply, 'approval-unreadable', { detail: read.detail });
    const row = read.row;
    if (row === null || typeof nonce !== 'string' || !NONCE_HEX.test(nonce) || nonce !== row.nonce) {
      return refuseRoute(reply, 'unknown-approval');
    }
    const answer: ApprovalRulingAnswer = (row.state === 'allowed' || row.state === 'denied') && row.ruling !== null
      ? { state: row.state, ruling: JSON.parse(row.ruling) as NonNullable<ApprovalRulingAnswer['ruling']> }
      : { state: row.state };
    questions.noteRulingServed(row, Date.now(), APPROVAL_RULED_GRACE_MS);   // approvals PR 3 (F8-c): `fetchedAt`
    return reply.code(200).send(answer);
  });

  /** `GET /api/approvals/key` — the server's public key, which the fleet box's install spine pins once (spec §6.4,
   *  D-5487). Box token, so the pin is read by the fleet box's own client. */
  app.get('/api/approvals/key', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    if (!requireMailToken(req, reply, 'GET /api/approvals/key')) return;
    const signer = signerFor();
    if (signer === null) return refuseRoute(reply, 'internal', { detail: 'the approval signing key is not loaded' });
    const answer: ApprovalKeyAnswer = { v: 1, alg: 'ed25519', publicKey: signer.publicKeyPem() };
    return reply.code(200).send(answer);
  });

  /** `GET /api/approvals/:id?fromId=&fromUuid=` — one row, redacted, for the claimant it was held for (spec §6.7:
   *  "the full input is on the row"). Box token and attribution, as `GET /api/asks` scopes a box-token caller: a
   *  session reads only a row held for it (`403` otherwise, and a row minted released was held for nobody). */
  app.get('/api/approvals/:id', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    const coord = deps.coord;
    if (!requireMailToken(req, reply, 'GET /api/approvals/:id')) return;
    const q = req.query as { fromId?: unknown; fromUuid?: unknown };
    if (typeof q.fromId !== 'string' || typeof q.fromUuid !== 'string') {
      return refuseRoute(reply, 'bad-request', { detail: '?fromId= and ?fromUuid= prove which claimant is reading' });
    }
    if (!(await requireAttribution(reply, q.fromId, q.fromUuid, 'fromUuid'))) return;
    const id = parseCanonicalPositiveSafeInteger((req.params as { id: string }).id);
    if (id === null) return refuseRoute(reply, 'bad-request');
    const read = approvalFor(coord, id);
    if (!read.ok) return refuseRoute(reply, 'approval-unreadable', { detail: read.detail });
    const row = read.row;
    if (row === null) return refuseRoute(reply, 'unknown-approval');
    if (row.parentId !== q.fromId || row.releaseReason !== null) {
      return refuseRoute(reply, 'not-parent', { detail: 'a session reads only the rows held for it' });
    }
    const view: ApprovalView = {
      id: row.id, childId: row.childId, parentId: row.parentId, runId: row.runId, agentId: row.agentId, tool: row.tool,
      input: row.inputRedacted, truncated: row.truncated, class: row.class, state: row.state,
      releaseReason: row.releaseReason, askAt: row.askAt, notifyAt: row.notifyAt, ruledAt: row.ruledAt,
      verdict: row.verdict, reason: row.reason, answeredBy: row.answeredBy, toolUseId: row.toolUseId,
    };
    return reply.code(200).send({ ok: true, approval: view });
  });

  // ── the question door family (W3 Q3f, D-7030; ARCH-57's server half; OA-C7 ruled (a), 2026-10-26) ─────────────────
  //
  // `/api/questions/:id/*`, here behind this file's one gate (spec §2.5): the PATH picks the principal, never a body
  // field or a header. `:id` is `parseQuestionId`'s (`ask-<n>`, `approval-<n>`, `session-<id>`), and an id or a body of
  // the other principal's kind is `400 kind-mismatch`. Each door runs its own front ladder, then the shared core the old
  // door it replaced called too (`coord/questions.ts`), so a new path answers what its old door answered, byte for
  // byte; the old claimant doors were retired in K5 Q3l (D-7324), the operator's in W7 C7p (D-7194). `/api/sessions/:id/dialog/tab` answers nothing and stays a session door.

  /**
   * `POST /api/questions/session-<id>/answer` — THE OPERATOR'S. Session-gated and origin-checked like every PWA write:
   * it is in no EXEMPT table and consults no box token. Its ladder: the id (`bad-request`), its kind (a claimant's
   * question is `kind-mismatch`), the session gated by `buildServer`'s `knownId` exactly as the session routes gate it
   * (`unknown-session`), the body by its `kind` (`readAskAnswer` for an ask, which must name its `askKey`;
   * `readDialogAnswer` for a dialog's row, free-text row or multiSelect set; anything else `bad-request`), then the
   * operator's core. It replaces `/api/sessions/:id/ask`, `/dialog`, `/dialog/text` and `/dialog/multi`; the skew reason
   * that split the last two off `/dialog` (an older server ignoring a field and pressing Enter) does not apply to a new
   * path, which an older server answers 404.
   */
  app.post('/api/questions/:id/answer', async (req, reply) => {
    const wiring = operatorDoors?.();
    if (wiring === undefined) return notConfigured(reply);
    const qid = parseQuestionId((req.params as { id: string }).id);
    if (qid === null) return refuseRoute(reply, 'bad-request');
    // Approvals PR 3 (F3-a): an `approval-<n>` id is the operator's ruling on a parked row, which presses nothing.
    if (qid.kind === 'approval') return approvalOperatorArm(req, reply, qid.id, { gate: wiring.gate, questions });
    if (qid.kind !== 'session') return refuseRoute(reply, 'kind-mismatch');
    if (!(await wiring.knownId(qid.sessionId))) return refuseRoute(reply, 'unknown-session');
    const body = (req.body ?? {}) as Record<string, unknown>;
    let answer: OperatorAnswer;
    if (body.kind === 'ask') {
      const read = readAskAnswer(body);
      if (read === null || read.askKey === undefined) return refuseRoute(reply, 'bad-request');
      answer = { kind: 'ask', sessionId: qid.sessionId, askKey: read.askKey, optionIndexes: read.optionIndexes };
    } else if (body.kind === 'dialog') {
      const read = readDialogAnswer(body);
      if (read === null) return refuseRoute(reply, 'bad-request');
      answer = 'multi' in read
        ? { kind: 'dialog', form: 'multi', sessionId: qid.sessionId, dialogId: read.dialogId, optionIndexes: read.optionIndexes }
        : read.text === undefined
          ? { kind: 'dialog', form: 'row', sessionId: qid.sessionId, dialogId: read.dialogId, optionIndex: read.optionIndex }
          : { kind: 'dialog', form: 'text', sessionId: qid.sessionId, dialogId: read.dialogId, optionIndex: read.optionIndex, text: read.text };
    } else {
      return refuseRoute(reply, 'bad-request');
    }
    const answered = await questions.answer(answer, wiring.answerDeps);
    // The answer went through (every form answers 200 only once its keys landed): marks as a typed prompt does.
    if (answered.status === 200 && deps.coord !== undefined) markOperatorPrompt(deps.coord, qid.sessionId, deps.time.clock.wall(), (l) => console.warn(l));
    return sendAnswer(reply, answered);
  });

  /**
   * `POST /api/questions/<ask|approval>-<n>/rule` — THE CLAIMANT'S. The box token, then the body by its `kind` (an ask:
   * `fromId`/`fromUuid` and `readAskAnswer`'s answer; an approval: the widening-field refusal, then `fromId`/`fromUuid`,
   * `verdict` and `reason`, exactly as the retired `/api/approvals/:id/rule` read them), attribution against the registry, the id
   * (`parseQuestionId`, `bad-request`), and a body kind that disagrees with the id's is `kind-mismatch`. Then the
   * claimant's core: the stored parent and everything after it, the signing unchanged. EXEMPT from the session gate,
   * as the two doors it replaced were (`/api/asks/:id/answer`, `/api/approvals/:id/rule`, retired in K5 Q3l, D-7324).
   */
  app.post('/api/questions/:id/rule', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    if (!requireMailToken(req, reply, 'POST /api/questions/:id/rule')) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const { kind, fromId, fromUuid } = body;
    let ruleOf: (id: number) => ClaimantRule;
    if (kind === 'ask') {
      // D-5293: the answer half is the operator route's, read by the one reader both read (`readAskAnswer`).
      const answerBody = readAskAnswer(body);
      if (typeof fromId !== 'string' || typeof fromUuid !== 'string' || answerBody === null) {
        return refuseRoute(reply, 'bad-request',
          { detail: 'fromId/fromUuid strings, optionIndexes an array of numbers, askKey a string when given' });
      }
      ruleOf = (id) => ({ kind: 'ask', id, fromId, optionIndexes: answerBody.optionIndexes, askKey: answerBody.askKey });
    } else if (kind === 'approval') {
      for (const k of ['permanent', 'updatedPermissions', 'mode']) {
        if (Object.prototype.hasOwnProperty.call(body, k)) {
          return refuseRoute(reply, 'bad-request', { detail: `a ruling allows once only; ${k} is never accepted` });
        }
      }
      const { verdict, reason } = body;
      if (typeof fromId !== 'string' || typeof fromUuid !== 'string' || (verdict !== 'allow' && verdict !== 'deny')
          || typeof reason !== 'string' || reason.trim() === '' || reason.length > APPROVAL_REASON_MAX_CHARS) {
        return refuseRoute(reply, 'bad-request', { detail: `fromId/fromUuid strings, verdict allow or deny, and a reason of 1 to ${APPROVAL_REASON_MAX_CHARS} characters` });
      }
      ruleOf = (id) => ({ kind: 'approval', id, fromId, verdict, reason });
    } else {
      return refuseRoute(reply, 'bad-request', { detail: 'kind ask or approval' });
    }
    if (!(await requireAttribution(reply, fromId as string, fromUuid as string, 'fromUuid', 'questionRule'))) return;
    const qid = parseQuestionId((req.params as { id: string }).id);
    if (qid === null) return refuseRoute(reply, 'bad-request');
    if (qid.kind === 'session' || qid.kind !== kind) return refuseRoute(reply, 'kind-mismatch');
    return sendAnswer(reply, await questions.rule(ruleOf(qid.id), claimantDeps!));
  });

  /**
   * `POST /api/questions/<ask|approval>-<n>/release` — THE CLAIMANT'S hand-over. The box token, the body
   * (`{kind, fromId, fromUuid}`), attribution, the id, the kind check, then the claimant's core: the stored parent, the
   * decline, and the operator's push now. EXEMPT from the session gate, as the two doors it replaced
   * were (`/api/asks/:id/release`, `/api/approvals/:id/release`, retired in K5 Q3l, D-7324).
   */
  app.post('/api/questions/:id/release', async (req, reply) => {
    if (!deps.coord) return notConfigured(reply);
    if (!requireMailToken(req, reply, 'POST /api/questions/:id/release')) return;
    const body = (req.body ?? {}) as Record<string, unknown>;
    const { kind, fromId, fromUuid } = body;
    if (kind !== 'ask' && kind !== 'approval') return refuseRoute(reply, 'bad-request', { detail: 'kind ask or approval' });
    if (typeof fromId !== 'string' || typeof fromUuid !== 'string') {
      return refuseRoute(reply, 'bad-request', { detail: 'fromId/fromUuid strings' });
    }
    if (!(await requireAttribution(reply, fromId, fromUuid, 'fromUuid', 'questionRelease'))) return;
    const qid = parseQuestionId((req.params as { id: string }).id);
    if (qid === null) return refuseRoute(reply, 'bad-request');
    if (qid.kind === 'session' || qid.kind !== kind) return refuseRoute(reply, 'kind-mismatch');
    // The ask list (collaboration spec 2026-12-01 §4.3): the ask arm carries its class; a permission prompt keeps its own class
    // and window, so a class field on the approval arm is refused rather than taken in silence (D-9320).
    const cls = { cls: body['class'], notInferable: body['notInferable'], reservedBy: body['reservedBy'] };
    if (kind === 'approval' && (cls.cls !== undefined || cls.notInferable !== undefined || cls.reservedBy !== undefined)) {
      return refuseRoute(reply, 'bad-request', { detail: 'a permission prompt carries no class: class, notInferable and reservedBy go with an ask' });
    }
    return sendAnswer(reply, await questions.release({ kind, id: qid.id, fromId, ...(kind === 'ask' ? { cls } : {}) }, claimantDeps!));
  });

  /**
   * `POST /api/coordinators/:session/intent` — a session declares (`set`) or withdraws (`clear`) that it is about to delegate
   * (delegation broker wave 3, Task 15; spec 2026-10-04 §5.1). IDENTITY, never a restriction: it changes no lease, carrier or
   * cleanup state, creates no run, hold or capacity slot, and `Agent`/`Workflow` use needs no declaration.
   *
   * THE PATH PARAMETER IS NAMED `:session`, NOT `:id`, on purpose. Every `:id` in this file is a positive-integer resource id read
   * through `parseCanonicalPositiveSafeInteger`, and `routes.test.ts` pins that; a ccd session id is not one. The wire path is the
   * same either way.
   *
   * BOX-TOKEN GATED, and EXEMPT from the session gate like the claim lanes: its only caller is a fleet session through `ccrc-api`,
   * which holds the token and no cookie. Not one of the ungated release valves: nothing here releases a wedge.
   *
   * THE ORDER IS THE DESIGN, cheapest refusal first: the lane is configured (501), the box token (401), the body is exactly
   * `{action, byId, byUuid}` and `byId` is the session in the path (400, 403), the registry proves `byId` holds `byUuid`
   * (the claim lanes' attribution gate), the session's CURRENT incarnation is measured (`$REG/<id>.generation`, read before and
   * after, ruling R38), and only then the declaration is made DURABLE through the lane's own checkpoint door. The generation is read
   * once more when that write resolves: a proven move answers 409 `incarnation-changed` (the declaration landed on the previous
   * incarnation, nothing is undone, the retry declares for the new one). Attribution is
   * freshness, not forgery-proofness (`requireAttribution`'s own honesty): a session declares for itself, and the single UNIX
   * user means a determined one could present a neighbour's pair.
   *
   * THE CHECKPOINT IS THE AUTHORITY. `applyCheckpointChange` is the serialized door of the ONE `DelegationDurability` the watcher's
   * delegation lane opened (`watcher.delegationApplier()`); a second instance on the directory would race its journal, so this file
   * opens none. The change rebuilds the row and `coordinatorIntentByParent` together (`declareCoordinatorIntent`), and the answer is
   * sent only after the checkpoint is durably replaced. Nothing writes SQLite directly: the projection is the lane's repairable
   * output, so a projection that did not land (and any call that wrote nothing) is repaired once here and, if it stays broken,
   * reported as `stale` while the declaration stands in the checkpoint. A lane with no applier answers 503 `not-ready`; a failed
   * application answers 503 and says nothing landed that it can confirm; `set` and `clear` are idempotent, so the retry is safe.
   */
  app.post('/api/coordinators/:session/intent', async (req, reply) => {
    if (!deps.coord || watcher === undefined) return notConfigured(reply);
    if (!requireMailToken(req, reply, 'POST /api/coordinators/:session/intent')) return;

    const { session } = req.params as { session: string };
    const raw = req.body;
    const bad = (detail: string) => refuseRoute(reply, 'bad-request', { detail });
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return bad('the body is a JSON object {action, byId, byUuid}');
    const { action, byId, byUuid } = raw as Record<string, unknown>;
    if (Object.keys(raw).sort().join(',') !== 'action,byId,byUuid') return bad('the body carries exactly action, byId and byUuid');
    if (typeof action !== 'string' || !(COORDINATOR_INTENT_ACTIONS as readonly string[]).includes(action)) {
      return bad(`action is one of ${COORDINATOR_INTENT_ACTIONS.join(', ')}`);
    }
    if (typeof byId !== 'string' || !isSessionIdShape(byId) || typeof byUuid !== 'string' || byUuid === '' || !isSessionIdShape(session)) {
      return bad('byId and the session in the path are session ids, and byUuid is a non-empty string');
    }
    if (byId !== session) {
      return refuseRoute(reply, 'not-owner',
        { detail: 'byId is not the session in the path: a session declares its own intent and no other session\'s' });
    }
    if (!(await requireAttribution(reply, byId, byUuid, 'byUuid', 'coordinatorIntent'))) return;

    const generationOf = (id: string) => childReclaimGenerationRead(deps.io, deps.cfg.registryDir, id);
    const incarnation = (await settleParentIncarnations(generationOf, await readParentGenerations(generationOf, [byId]))).get(byId);
    if (incarnation === undefined || incarnation.kind !== 'measured') {
      return refuseRoute(reply, 'registry-unmeasurable',
        { detail: `the registry incarnation of ${byId} is unmeasured (${incarnation === undefined ? 'unread' : incarnation.reason}) — transient, retry` });
    }

    let durable: DelegationDurability | null = null;
    try { durable = await watcher.delegationApplier(); } catch { durable = null; }
    if (durable === null) {
      return refuseRoute(reply, 'not-ready', { detail: 'the delegation lane has no durable applier open yet — retry' });
    }
    const request = { action: action as (typeof COORDINATOR_INTENT_ACTIONS)[number], sessionId: byId, parentIncarnation: incarnation.incarnation,
      declaredAt: formatDelegationInstant(Date.now()) };
    let applied: Awaited<ReturnType<DelegationDurability['applyCheckpointChange']>>;
    try {
      applied = await durable.applyCheckpointChange((checkpoint) => declareCoordinatorIntent(checkpoint, request));
    } catch (err) {
      console.warn(`ccrc-server: coordinator-intent: the ${request.action} for ${byId} could not be made durable ` +
        `(${err instanceof Error ? err.message : String(err)})`);
      if (err instanceof DelegationCheckpointError && err.code === 'not-ready') {
        return refuseRoute(reply, 'not-ready',
          { detail: 'the delegation lane is recovering its checkpoint — retry' });
      }
      return refuseRoute(reply, 'application-failed',
        { detail: 'the declaration is not confirmed durable; set and clear are idempotent, so retry' });
    }

    // Durable now (or already so). The incarnation is read once more: the declaration was made for the one measured BEFORE the queued
    // write, and a session that was swapped or recreated meanwhile has a new one. Only a PROVEN move counts (a different value, or no
    // generation at all); a re-read that cannot be measured is no evidence, and the answer then stands. Nothing is undone: the row
    // of the incarnation it landed on is the truth for that incarnation. A port that REJECTS is a read that failed (`unreadable`), as it
    // is for the reads before the write (Task 15 N3), never a 500 for a declaration that is durable.
    let after: Awaited<ReturnType<typeof generationOf>>;
    try { after = await generationOf(byId); } catch { after = { kind: 'unreadable' }; }
    const moved = after.kind === 'absent' || (after.kind === 'value' && after.v !== incarnation.incarnation);
    // N1 (D-4008): a 200 says whether the re-read CONFIRMED the incarnation (`same`) or could not measure it (`unmeasured`), so an unknown
    // incarnation never reads as a confirmed one. `ccrc-api` prints the whole body, so the session sees it with no client change.
    const incarnationAfter: 'same' | 'unmeasured' = after.kind === 'value' && after.v === incarnation.incarnation ? 'same' : 'unmeasured';

    // SQLite is repairable output, and a call that wrote nothing still attempts the repair (queued, and cheap when nothing drifted),
    // so a retry after a stale answer heals it and the answer reports what is true. If the repair fails too, the answer says so
    // while the checkpoint keeps the declaration.
    let projection: 'projected' | 'stale' = applied.durable && applied.projection.status === 'projected' ? 'projected' : 'stale';
    if (projection === 'stale') {
      try { projection = (await durable.repairProjection()) === null ? 'stale' : 'projected'; } catch { projection = 'stale'; }
    }
    if (moved) {
      // N2: the detail follows what the re-read found and what was asked.
      const landed = `the ${request.action} landed on the previous incarnation (${incarnation.incarnation}) and stands there`;
      const detail = after.kind === 'absent'
        ? `the registry row of ${byId} is gone (no generation) since the ${request.action} was queued: ${landed}; there is nothing to retry until the id is recreated`
        : request.action === 'set'
          ? `the registry incarnation of ${byId} changed while the declaration was queued: ${landed}, and the new one has none — retry to declare for the new one`
          : `the registry incarnation of ${byId} changed while the clear was queued: ${landed}; the new incarnation never had a declaration, so there is nothing to clear for it`;
      return refuseRoute(reply, 'incarnation-changed' satisfies keyof typeof COORDINATOR_INTENT_REFUSALS,
        { incarnation: incarnation.incarnation, projection, detail });
    }
    const mine = applied.state.checkpoint.sessions.find((s) => s.sessionId === byId && s.parentIncarnation === incarnation.incarnation);
    return reply.code(200).send({
      ok: true, action: request.action, session: byId, incarnation: incarnation.incarnation, changed: applied.durable,
      explicitIntentAt: mine?.explicitIntentAt ?? null, effective: mine?.effective ?? false, effectiveBasis: mine?.effectiveBasis ?? [],
      projection, incarnationAfter,
    });
  });

  /**
   * Delegation wave 5 PR8: the lease doors (body in `delegationLeaseDoor.ts`, decisions in `delegation-lease-acts.ts`). The path parameter
   * is `:lease`, never `:id` (`routes.test.ts`'s integer pin). Retain is a lease parent's (or its coordinator's) through `ccrc-api`: box
   * token, EXEMPT from the session gate like the intent route. `operator-retain` and `resolve` are the operator's, session-gated when
   * armed and never EXEMPT; they consult no box token. Each answers a `LeaseDoorAnswer`; a refusal goes through `refuseRoute`.
   */
  const leaseDeps = (coord: CoordStore, w: NonNullable<typeof watcher>): LeaseDoorDeps => ({ io: deps.io, registryDir: deps.cfg.registryDir,
    fleetState: deps.fleetState, applier: () => w.delegationApplier(), runStampsNaming: (id) => runStampsOfSeries(coord, id), now: () => Date.now() });
  const leaseAnswer = (reply: FastifyReply, a: LeaseDoorAnswer) => (a.ok ? reply.code(200).send(a) : refuseRoute(reply, a.error, { detail: a.detail }));
  const leaseParam = (req: FastifyRequest): string => (req.params as { lease: string }).lease;
  app.post('/api/leases/:lease/retain', async (req, reply) => {
    if (!deps.coord || watcher === undefined) return notConfigured(reply);
    if (!requireMailToken(req, reply, 'POST /api/leases/:lease/retain')) return;
    const r = parseRetainRequest(req.body, leaseParam(req));
    if (!r.ok) return refuseRoute(reply, 'bad-request', { detail: r.detail });
    if (!(await requireAttribution(reply, r.byId, r.byUuid, 'byUuid'))) return;
    return leaseAnswer(reply, await retainLease(leaseDeps(deps.coord, watcher), r));
  });
  app.post('/api/leases/:lease/operator-retain', async (req, reply) => {
    if (!deps.coord || watcher === undefined) return notConfigured(reply);
    const r = parseOperatorRetainRequest(req.body, leaseParam(req));
    if (!r.ok) return refuseRoute(reply, 'bad-request', { detail: r.detail });
    return leaseAnswer(reply, await operatorRetainLease(leaseDeps(deps.coord, watcher), r.leaseId));
  });
  app.post('/api/leases/:lease/resolve', async (req, reply) => {
    if (!deps.coord || watcher === undefined) return notConfigured(reply);
    const r = parseResolveRequest(req.body, leaseParam(req));
    if (!r.ok) return refuseRoute(reply, 'bad-request', { detail: r.detail });
    return leaseAnswer(reply, await resolveLease(leaseDeps(deps.coord, watcher), r));
  });

  // Programme ledgers (plan PL3): the coordinator's item and goals routes. Handlers live in `ledgersRoutes.ts`
  // (a lane source of its own for `box-token-census.test.ts`); the gate and the sender check are this function's own.
  registerLedgerCoordinatorRoutes(app, {
    coord: deps.coord, requireMailToken, requireAttribution, notice, bus, now: () => Date.now(),
    presenceOf, secretOf: (program, slot) => readOperatorSecretMeta(deps.cfg.ccrcDir, program, slot),
    outbox: { deps, settledOf: outboxSettledOf(questions, deps.coord) },
  });
  // The coordinator call record (D-8126, wave A3): its handler lives in `coordCallsRoute.ts`, a lane source of its own.
  registerCoordCallsRoute(app, { coord: deps.coord, requireMailToken, requireAttribution, notice, bus, now: () => Date.now(), build: deps.build?.version ?? null });
  registerRequestRoutes(app, { coord: deps.coord, requireMailToken, requireAttribution, masker: deps.masker ?? SHAPE_ONLY_MASKER, ask: deps.decisions?.ask, now: () => Date.now() });
  // What a programme says is left (Overlord W2 remaining work A): its handler lives in `programmeRemainingRoute.ts`.
  registerProgrammeRemainingRoute(app, { coord: deps.coord, requireMailToken, requireAttribution, now: () => Date.now(), build: deps.build?.version ?? null });
  // A coordinator's flow outcome, recorded in shadow (Flows wave 3b): its handler lives in `flows/outcomeRoute.ts`.
  registerFlowOutcomeRoute(app, { coord: deps.coord, requireMailToken, requireAttribution, now: () => Date.now(),
    prefixFor: kickoffPrefixFor });

  // D-8125: the coordinator's review-cap door; its handler lives in `reviewRoundsRoute.ts`.
  registerReviewRoundsRoute(app, {
    coord: deps.coord, requireMailToken, requireAttribution, coordMutex, notice,
  });

  // Programme limits (spec 2026-12-07): the operator's doors over the limits and the mode; their handlers live in
  // `programmeLimitsRoutes.ts`.
  registerProgrammeLimitsRoutes(app, {
    coord: deps.coord, authEnabled: deps.cfg.authEnabled, sessionAuth, mailToken: () => deps.mailToken ?? null,
    notice: deps.notifyLog ? notice : null, now: () => Date.now(),
  });

  return { withAbandon, withSweepAbandon, serial: (fn) => coordMutex.run(fn) };
}
