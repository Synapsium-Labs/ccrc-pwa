import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import fastifyWebsocket from '@fastify/websocket';
import fastifyMultipart from '@fastify/multipart';
import fastifyRateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { pwaNotFound, pwaStaticOptions } from './pwaStatic.js';
import { configDirFor, fleetRebootTarget } from './config.js';
import type { Deps } from './deps.js';
import { assembleFleet, dropStaleLandings, fleetNow } from './fleet.js';
import { liveStateReaderOver, readLiveState } from './livestate.js';
import { readLaneStates, readLimits, projectHome, projectPlacement } from './limits.js';
import { loadFactsOf } from './accountLoad.js';
import { registerPoolRunwayRoute } from './poolRunwayRoute.js';
import { accountsConnect, lanesWire } from './accounts/lanes.js';
import { accountOriginClass } from './accounts/gate.js';
import { readSharesMeasured } from './shares.js';
import { CLASSES, MODELS_PUSH_MAX, modelsPushDecision, type LaneModelsAnswer, type ModelClass } from '../../shared/models.js';
import {
  accountPoolsEnforcement, accountPoolsUnavailableReason, poolFor, poolsEnforcement, poolsWire, readObservedEpochFromRegistry, readPoolEpoch,
  readProjectPools, readProjectPoolsWithRoot,
} from './pools.js';
import { poolRostered, poolVerdict, resolvedAccountPool, sessionPoolSideOf } from './poolrule.js';
import type { SessionPoolSide } from '../../shared/poolrule.js';
import { ACCOUNT_ID_RE, POOL_NAME_RE, rosterKindOf } from '../../shared/roster.js';
import { rosterFactsWireOf } from '../../shared/rosterFacts.js';
import { workspaceId } from '../../shared/slug.js';
import { withoutCcdRefusal } from '../../shared/ccd-refusal.js';
import type { RouteRefusal } from '../../shared/refusal.js';
import { isHelperId } from '../../shared/workflows.js';
import { buildAgreement, defaultCachePath, inventoryBuildAgreement, inventoryBuilds, loadSnapshot, rosterAgreement } from './fleetstate.js';
// The first `.mjs` imports in `server/src/`. Those two files are deliberately
// not TypeScript — `deploy/deploy.sh` runs them under a bare `node`, with no
// build step (see `shared/mark.mjs`'s header) — so reaching them from here
// needed `allowJs` plus `../shared/**/*.mjs` in `server/tsconfig.json`, or tsc
// emits only the `.ts` files and the BUILT server dies at startup on a module
// it cannot resolve. `server/test/module-format.test.ts` is what keeps that
// include list and the ESM-emit invariant honest.
import { generateAccountsSh } from '../../shared/generate.mjs';
import { bodyDigest } from '../../shared/mark.mjs';
import { ACTOR_FLAGS_CAP, BROWSER_ROUTE_CAP, CCD_ARGV, POOLS_CAP, ROUTE_APPLY_CAP, ROUTE_ARGV_CAP, SWAP_BUSY_CAP, WS_TITLE_CAP, WS_WRAPPER_CAP,
         capSupported, deviceActor,
         stopSurfaceSupported, verbSupported, type ActorFlags, type CcdArgv } from './ccdargv.js';
import { isFullLine, parsePrLines, prView, sweepFailureReason, unknownView } from './prstate.js';
import { parseAudit, parseReap } from './wsaudit.js';
import { readTasks } from './tasks/read.js';
import { Bus, type Notice } from './bus.js';
import type { FleetWatcher } from './watch.js';
import { NO_TICK, SessionStream, parseSince } from './sessionws.js';
import { BEAT_MS } from './sessionws.js';
// D-5866: the one verb question. Its own line, so the ccdargv import above is left as it stands.
import { ccdCan } from './ccdargv.js';
import {
  answerDialog, answerDialogMulti, answerDialogText, interrupt, interruptVerdict, moveDialogTab, submitEnter,
  type InterruptVerdict, type SendDeps,
} from './inject/send.js';
import { answerAsk, type AskDeps } from './inject/ask.js';
import { measuredIdentity, measuredProjectOf, readRegistryMeasured, readSessionRecord } from './registry.js';
import type { SessionRecord } from './registry.js';
import { readHookState } from './hookstate.js';
import { FLEET_ROWS_MAX_AGE_MS, fleetRowsUsable, listProjects, listProjectsWalked, ProjectWalkCache, type CcdResult } from './lifecycle.js';
import { localIO } from './io.js';
import { registerSetupRoutes } from './setup/routes.js';
import { firstRunServedIn } from './setup/firstRun.js';
import { anyStartOf, fleetCountOf, projectCountOf } from './setup/firstRunRead.js';
import { projectReadiness } from './readiness.js';
import { sessionCommands } from './commands.js';
import { CLIP_MIME, CLIP_NAME_RE, clipPath, clipStem, isSafeSessionId, stageUpload } from './clip.js';
import type { SpawnPty } from './pty.js';
import { SHAPE_ONLY_MASKER, type SecretMasker } from './accounts/mask.js';
import { itemChangedByMask, maskBody, maskEachItem, maskedError, maskFleetFrame } from './accounts/egress.js';
import { Viewers } from './viewer.js';
import { MAIL_TOKEN_HEADER, checkMailToken } from './coord/token.js';
import { registerCoordRoutes, sendCloseOutcome, type OperatorDoorWiring } from './coord/routes.js';
import { registerLedgerOperatorRoutes, waitingViewOf } from './coord/ledgersRoutes.js';
import { registerDecisionModelRoutes } from './coord/decisionModelRoutes.js';
import { registerLabelCardRoutes } from './coord/labelCardRoutes.js';
import { registerDocCommentsRoutes } from './coord/docCommentsRoutes.js';
import { registerDocCommentsCoordRoutes } from './coord/docCommentsCoordRoutes.js';
import { PAGE_MEMORY_READ_ROUTES, registerPageMemoryRoutes } from './coord/pageMemoryRoutes.js';
import { hasSecretMaskNotice } from '../../shared/docsTracker.js';
import * as pageStore from './coord/pageMemoryStore.js';
import {
  acceptComment, answerInTx as answerComment, coordCommentOf, coordListOf as coordCommentList, listOf as listComments,
  markReadInTx as markCommentRead, notifyFactsOf as notifyCommentFacts, notifyInTx as notifyComment, ownerFactsOf,
  programmeFactsOf as commentProgrammeFacts, replayOf as commentReplayOf,
} from './coord/docCommentsStore.js';
import { registerOverlordActRoutes } from './coord/overlordActRoutes.js';
import { actDoorsStoreOf } from './coord/overlordActsStore.js';
import { labelCardStoreOf } from './coord/labelQueueStore.js';
import { registerKitRoutes } from './kit/routes.js';
import { routeWithKit } from './kit/kitDispatch.js';
import { OVERLORD_PROJECT } from '../../shared/overlord-designation.js';
import { registerNameListRoutes } from './operatorModel/nameListRoutes.js';
import { promptTargetVerdict, type PromptTargetVerdict } from './operatorModel/messages.js';
import { NO_DESIGNATION, promptRecheck, recordOperatorPrompt } from './operatorModel/promptRecord.js';
import { moveOperatorMessage } from './operatorModel/messageLine.js';
import { insertReplyResponse, replyResponsesFor } from './coord/responsesStore.js';
import { readOperatorSecretMeta } from './coord/ledgersSecrets.js';
import { coordinatorPresenceIn, type WaitingView } from '../../shared/ledgers.js';
import { attributionVerdict, registryRowOf, registryUuidOf } from './coord/attribution.js';
import { queueSystemMail } from './coord/rundefsTx.js';
import { createQuestions, type OperatorDoorDeps, type Questions } from './coord/questions.js';
import { heldFor } from './coord/heldFor.js';
import { registerUpdateRoutes } from './update/routes.js';
import {
  artifactBytes, composeDocs, overlordDocsReadOver, pinnedReadOver, readPrimaryFolderList, readPrimaryIndex, readTree, registerDocsArtifactRoutes, registerDocsFolderReadRoutes, registerDocsFolderRegistryRoutes,
  registerDocsReadRoutes, registerDocsRefreshRoute, registerDocsSettingsRoutes,
} from './docs/routes.js';
import { registerReviewOpenRoute, registerReviewPageRoutes } from './review/routes.js';
import { installDocsRequestPolicy, installDocsResponsePolicy } from './docs/hooks.js';
import { openReviewStore } from './review/store.js';
import { startReviewSweep } from './review/sweep.js';
import { createReaderLabRuns } from './readerLab/runs.js';
import { installReaderLabCounter, registerReaderLabRoutes } from './readerLab/routes.js';
import { buildArtifactServer, createArtifactListenerState, installConsoleHostFence } from './artifacts/routes.js';
import { frameworkErrorPhrase, frameworkErrorStatus } from './artifacts/policy.js';
import { createArtifactStore } from './artifacts/store.js';
import { sessionLiveness } from './artifacts/liveness.js';
import { operatorActRoute, servedFleetReads, servedFromWatcher, servedProjectReads, takenAfter } from './servedRead.js';
import { registerTokenRoutes } from './token/routes.js';
import { registerLaneModelsRoutes } from './laneModelsRoutes.js';
import { registerApprovalCensusRoutes } from './coord/approvalCensusRoutes.js';
import { registerDelegationBackfillRoutes } from './coord/delegationBackfillRoutes.js';
import { overridesViewNow } from './overridesRead.js';
import { readLaneModels } from './laneModels.js';
import { registerLinearRoutes, registerLinearWorkspaceRoutes } from './linear/routes.js';
import { linearProxyAnswer, registerLinearProxyRoutes, type LinearProxyDeps } from './linear/proxyRoutes.js';
import { registerGatewayRoutes } from './kit/gatewayRoutes.js';
import { readHomeCensus } from './kit/homeCensus.js';
import { mcpRemote } from './kit/mcpRemote.js';
import { oauthHttp } from './kit/oauthHttp.js';
import { registerKitOAuthRoutes } from './kit/oauthRoutes.js';
import { oauthSession } from './kit/oauthSession.js';
import { OAuthStore, passthroughRowsOf } from './kit/oauthStore.js';
import { GATEWAY_SERVICES } from '../../shared/gateway.js';
import { registerLinkingRoutes } from './linking/routes.js';
import { registerContinuityRoutes, settleFactOf, settleLoads, type SandboxSettlePort } from './continuity/routes.js';
import { registerWorkStateRoutes } from './continuity/workStateRoutes.js';
import { workStateOf } from './continuity/workState.js';
import { workStateEntriesOf } from './continuity/workStateStore.js';
import { expectedSurfaceOf } from './continuity/sandboxCheck.js';
import { registerQuizRoutes } from './continuity/quizRoutes.js';
import { witnessPorts } from './continuity/witnessPorts.js';
import { markOperatorPrompt } from './continuity/promptHandoffs.js';
import { promptSession, type PromptSessionDeps } from './inject/promptSession.js';
import { nextStepTapPorts, tapNextStep } from './coord/nextStepTap.js';
import { CARD_REGISTRY_UNREAD } from './continuity/card.js';
import { intentOfCheckpoint } from './continuity/declaredIntent.js';
import { compactRefusal } from './continuity/compactOwner.js';
import { laneArmRowViewOf } from './coord/laneArm.js';
import { childReclaimGenerationRead } from './coord/childReclaim.js';
import { incarnationOf } from './coord/delegationLeaseDoor.js';
import { attributionIdentity, consoleSubject } from './auth/attributionIdentity.js';
import { registerPlanRoutes } from './coord/planRoutes.js';
import { otherLaneReadsOf } from './coord/otherLaneReads.js';
import { coordinatorReadingOf } from './coord/programmeCoordinatorReading.js';
import { registerHierarchyRoutes } from './coord/hierarchyRoutes.js';
import { registerFaceRoutes } from './face/routes.js';
import { registerFlowsRoutes } from './flows/routes.js';
import { ccdOverlordBody, stopCreatedOf } from './coord/overlordBody.js';
import { NO_OVERLORD_STORE, drainOwedStops, overlordLanePortOf, registerOverlordRoutes } from './coord/overlordRoutes.js';
import { recordFirstPrompts } from './coord/overlordStartSteps.js';
import { NO_WITNESS_YET, ladderConditionInputs, ladderRead, raiseLatch } from './coord/overlordLadderRead.js';
import { overlordGateRun, overlordReadGate, type OverlordGateDeps } from './coord/overlordGateRun.js';
import { ACT_CEILING_LATCH } from './coord/overlordActCeiling.js';
import { actCountPort, ceilingLatchPorts, opKeyPort } from './coord/overlordCeilingWiring.js';
import { registerOverlordInboxRoutes } from './coord/overlordInboxRoutes.js';
import { runOverlordRead } from './coord/overlordRead.js';
import { registerOverlordHistoryRoutes } from './coord/overlordHistoryRoutes.js';
import { registerOverlordSequenceRoutes } from './coord/overlordSequenceRoutes.js';
import { boardPortsOf, registerOverlordBoardRoutes } from './coord/overlordBoardRoutes.js';
import { readerPortsOf, registerOverlordReaderRoutes } from './coord/overlordReaderRoutes.js';
import { registerOverlordNamePoolRoutes } from './coord/overlordNamePoolRoutes.js';
import { readPrivateNameList } from './operatorModel/nameListRead.js';
import { PRIVATE_NAMES } from '../../shared/private-names.mjs';
import { sequenceAfter } from './coord/overlordSequenceStore.js';
import { invariantsReadOver } from './coord/invariantLane.js';
import { readTurnMarkMeasured } from './turnmark.js';
import { actKeyFact, advanceCounterGuarded, recordFenceRefusal } from './coord/overlordGateStore.js';
import { CONTINUITY_LANE, KIT_GATEWAY_LANE, OVERLORD_RESEARCH_LANE, WORK_STATE_LANE, laneArmGate } from '../../shared/lane-arm.js';
import { registerOverlordResearchRoutes } from './coord/overlordResearchRoutes.js';
import { fleetBoxNamesOf, researchFactsOf, serverResearchSourcesOf } from './coord/researchFacts.js';
import { NO_LADDER_AUTHORITY } from './coord/overlordAuthorityJournal.js';
import { renewalHostOf } from './continuity/renewalWiring.js';
import { anyStart, generationsOf } from './continuity/continuityStore.js';
import { placeMarkReporter } from './continuity/placeMarkReport.js';
import { registerResponseRoutes } from './responses/routes.js';
import { readLinearStore } from './linear/store.js';
import { trackerIdsIn } from './linking/policy.js';
import { UNSET_LINKING } from './coord/linkingStore.js';
import { createAccountGate } from './accounts/gate.js';
import { registerAccountRoutes } from './accounts/routes.js';
import { registerTestboxAdminRoutes } from './testboxAdmin.js';
import { AuthAttempts } from './accounts/attempts.js';
import { sessionIdHash } from './auth/sessions.js';
import { resolveTitle } from './linear/resolve.js';
import { classifyAddFailure, planCreate, publicTicketSlug, slugWithoutTeamIds } from './workspaceCreate.js';
import type { LinkingMode } from '../../shared/linking.js';
import { classifyProjectAddFailure, planProjectAdd } from './projectAdd.js';
import type { ProjectAddAnswer } from '../../shared/projectAdd.js';
import { classifyTitleFailure, planRetitle } from './workspaceTitle.js';
import { queueProgramKickoff } from './coord/kickoff.js';
import { buildDigest, correctDigestRow, digestDayFor, digestWindow, parseDigestCorrectBody, parseDigestDay, readDigestHour } from './coord/digest.js';
import { actHeadRecordedOf, newestActHeadAtOrBefore } from './coord/overlordActHeadStore.js';
import type { DigestActHead } from '../../shared/actJournalHead.js';
import { toRunSummary, type CoordStore } from './coord/store.js';
import { incarnationsOfSessions, withChildIds, withLastMoves, withVerdicts, withWorkerSeen } from './coord/runWire.js';
import { AuthSecretUnusable, readAuthSecret, verifyPassphrase, type AuthSecret } from './auth/secret.js';
import { ABSOLUTE_TTL_MS, SessionStore } from './auth/sessions.js';
import { LoginRateLimiter, PASSKEY_MAX_FAILURES } from './auth/ratelimit.js';
import { createStepUp } from './auth/stepup.js';
import { knownFleetIdentity } from './accounts/audit.js';
import {
  SESSION_COOKIE, cookiePolicyProblem, expireCookie, parseCookies, serializeCookie,
} from './auth/cookie.js';
import { SECRET_UNREAD, installGate, measureSecret, sessionVerdict, type GateDecision } from './auth/gate.js';
import { PasskeyStore } from './auth/credentials.js';
import {
  ChallengeStore, relyingPartyProblem, userHandleFor, verifyAssertion, verifyRegistration,
} from './auth/webauthn.js';
import {
  CLIP_EXT_ALT, FLEET_PROTO, FLEET_PROTO_MIN, HOLD_ROUTE_REASON_MAX_BYTES,
  PANE_HISTORY_LINES,
  PINNED_WINDOW_COLS, PINNED_WINDOW_ROWS,
  type AccountsResponse, type AccountUsage, type RosterWire, type AuthStatus, type CoordStatus, type Divergence,
  type FleetHealth, type FleetMsg,
  type FleetSession,
  type PasskeyAssertStart, type PasskeyListResponse, type PasskeyRegisterStart,
  type RunSummary,
  type SessionClientMsg, type SessionStreamMsg, type TaskItem,
  type DelegationProjectionWire, type FloorState, type ProjectRow, type ProjectPoolsWire, type ProjectRepoWire,
  isRegistryId, parseRouteFields, programKickoffVerdict, routeFieldsOrNull, routeForBrowserCap, routeParseDetail, type RouteFields,
} from '../../shared/api.js';
import { ARCHIVE_REFUSALS, ASK_OPERATOR_PRINCIPAL, PTY_EXIT_CLOSE, SERVER_CAPS, SWAP_REFUSALS, interruptRouteSource, type SwapRefusal } from '../../shared/api.js';
import { refuseRoute } from './refuse.js';
import { DrawerInterruptThrottle, drawerInterruptSource, recordInterrupt } from './interruptlog.js';
import { noticeBanner, noticeSink, notifyPushOnly, questionOutboxOf } from './notice.js';
import type { Dialog, DigestAnswer, DigestCorrectAnswer } from '../../shared/api.js';
import {
  busyReadFailsClosed, decideArchive, decideStopClaims, frameRowVerdict, stopFlags, worktreeOf, type ArchiveMeasure,
  type ClaimsCoordPort, type TurnVerdict,
} from './coord/archiveDoor.js';
import { measureClaimant, moveClaims } from './coord/reclaim.js';
import { overlordBodyOf } from './coord/overlordDesignation.js';
import { OPERATOR_UNMEASURED } from './coord/programmeLifecycleStore.js';
import { admitArchive } from './coord/archiveAdmission.js';
import { actArchive, replyArchiveRefused } from './archiveAct.js';
import { liveRowFor, liveRowWithHookFor, liveWordFor, turnReadDeps, turnVerdictFor } from './turnverdict.js';
import { turnWordOf } from './sessionReading.js';
import { ccdSwapRefusal, swapTurnRefusal } from './swapguard.js';

/**
 * A client frame off the per-session socket, or null if it isn't one.
 *
 * VALIDATED against `SessionClientMsg` rather than cast to it: `JSON.parse`
 * hands back `any` from a browser we do not control, and `as SessionClientMsg`
 * would assert the very thing this is asked to check — the same rule
 * `shared/api.ts`'s revivers are built on. Restating the frame's shape inline
 * here was a second copy of a contract in the one file whose whole discipline
 * is not having one (whole-branch review, Minor 5): the type is the contract,
 * so a member added to it lands here as a compile error rather than as a frame
 * silently ignored.
 */
export function asSessionClientMsg(raw: unknown): SessionClientMsg | null {
  if (raw === null || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  // H2 (D-8872): one finished helper's report, asked by its agent id (`isHelperId`, the one rule); anything else is null.
  if (o['type'] === 'helper-report') return isHelperId(o['id']) ? { type: 'helper-report', id: o['id'] } : null;
  // Desktop polish wave 171: one older chat page, asked by the opaque continuation the stream last sent. Anything but a
  // string forwards as '' so the stream answers `invalid` rather than leaving the request unanswered; the stream's codec
  // bounds the length before it parses anything.
  if (o['type'] === 'older-page') {
    return { type: 'older-page', continuation: typeof o['continuation'] === 'string' ? o['continuation'] : '' };
  }
  if (o['type'] !== 'visible' || typeof o['visible'] !== 'boolean') return null;
  return { type: 'visible', visible: o['visible'] };
}

/** Aggregate pool-read budget for one HTTP request. Watchers own a separate cadence-derived policy. */
const PROJECT_POOLS_REQUEST_BUDGET_MS = 10_000;

const DEFAULT_POOL_LEASE_MS = 15 * 60 * 1000;

/** How long a node may keep deciding from a projection it can no longer
 *  refresh. THE WHOLE DIAL between "an outage stops tagged placement" and "a
 *  stale node enforces yesterday's membership", and no value is right for both
 *  (design §5.8, left open). 15 minutes is fifteen missed pulls at
 *  `OnUnitActiveSec=60s`. Configurable because the right answer is a property
 *  of a fleet, not of this file.
 *
 *  VALIDATED (review round 1, Minor 8) rather than a bare `Number(env)`: a
 *  typo'd `CCRC_POOL_LEASE_MS` (`config.ts`'s `CCRC_PORT` bug, same shape)
 *  used to yield `NaN`, and `Date.now() + NaN` is `NaN` — a `leaseUntil` of
 *  `null` on the wire, which `ccd-pool-sync`'s renderer refuses outright
 *  (`whole_num` demands an integer), silently stopping every node's sync with
 *  no boot complaint anywhere. Falls back to the 15-minute default and warns
 *  once, loudly, on anything that is not a positive finite number — the same
 *  "quieter than the crash it replaces, so it must say so" rule `CCRC_PORT`
 *  follows.
 *
 *  PURE AND EXPORTED (review round 1, Minor 8 follow-up): `POOL_LEASE_MS`
 *  itself is a module-level constant resolved once at import time, which
 *  `config.ts`'s `CCRC_PORT` validation (a per-call `loadConfig(env)`) is
 *  not — so the DECISION is split out into this function precisely so a test
 *  can drive it directly with different `env` objects, the way
 *  `config.test.ts` drives `CCRC_PORT`, rather than only through the
 *  module-load-time side effect. */
export function resolvePoolLeaseMs(
  env: NodeJS.ProcessEnv,
): { value: number; warning: string | null } {
  const num = Number(env.CCRC_POOL_LEASE_MS);
  // >= 1000, NOT > 0 (item 9): every reader compares in whole SECONDS
  // (`Math.floor(POOL_LEASE_MS / 1000)`, below, and `ccd/ccd`'s own
  // `now=$(date +%s)`), so a sub-second value passed "positive finite" and
  // then floored to `0` — `leaseUntil = now`, a lease that is stale the
  // instant it is issued. Fail-SHUT, so never a live hazard, but a validator
  // that accepts a value its own emitter cannot express is a bug on its own
  // terms; refuse it here instead of letting the floor discover it silently.
  if (Number.isFinite(num) && num >= 1000) return { value: num, warning: null };
  const warning = env.CCRC_POOL_LEASE_MS !== undefined && env.CCRC_POOL_LEASE_MS !== ''
    ? `ccrc-server: CCRC_POOL_LEASE_MS=${JSON.stringify(env.CCRC_POOL_LEASE_MS.slice(0, 40))} is not a ` +
      `whole number of milliseconds >= 1000 (a value below one second floors to a lease that is already ` +
      `expired); falling back to the ${DEFAULT_POOL_LEASE_MS}ms default.`
    : null;
  return { value: DEFAULT_POOL_LEASE_MS, warning };
}
const poolLease = resolvePoolLeaseMs(process.env);
if (poolLease.warning !== null) console.warn(poolLease.warning);
export const POOL_LEASE_MS = poolLease.value;

/** Post-downscale ceiling for one attachment. */
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
/** The upload gate's extension test, built ONCE from `CLIP_EXTS`. Module scope
 *  because the route runs per request; no `g` flag, so it carries no lastIndex. */
const UPLOAD_EXT_RE = new RegExp(`\\.(${CLIP_EXT_ALT})$`, 'i');
/** Ceiling on attachments per prompt — a sanity bound, not a UX limit. */
const MAX_ATTACHMENTS = 4;
/** D-5995: the write routes whose answers are never masked: the auth ceremonies and the box-token claim and rotation,
 *  whose answers a reader needs byte for byte and which carry no session text, and the upload, whose answer is the
 *  clip path the server staged from the name of the file the operator picked (a name like `sk-learn-notes.md` must
 *  come back as staged, or the prompt names a file that is not there). */
export const WRITE_ANSWER_EXEMPT = /^\/api\/(?:auth\/|token\/|sessions\/:id\/upload$)/;
/** D-5995: the GET routes whose answers carry session-written text (a name, an ask summary, a reason, a run's or a
 *  claim's text), masked by the one answer hook. Every other GET route is masked inline or exempt, with its reason,
 *  in `secret-mask.test.ts`'s egress inventory. */
export const MASKED_GET_ROUTES: ReadonlySet<string> = new Set([
  '/api/fleet', '/api/digest', '/api/sessions/:id/pr', '/api/sessions/:id/workspace/audit', '/api/coord/stall-watch',
  '/api/runs', '/api/runs/find', '/api/programmes', '/api/runs/:id', '/api/runs/:id/record', '/api/runs/:id/signals', '/api/lifecycle', '/api/peers', '/api/claims', '/api/ledger', '/api/landing', '/api/asks',
  '/api/approvals/:id', '/api/coord/review-cap/:id',
  // Programme lifecycle W2: a programme's story carries every act's why, written by the operator, a coordinator or the Overlord.
  '/api/programmes/:slug/history',
  // The approval census's read (approvals PR 1): each row's summary is a prompt's command text, masked and redacted at
  // write; the hook masks the answer again with the masker's current fingerprints.
  '/api/approvals/census',
  // The programme ledgers (plan PL3): an item's title, reason and steps are written by sessions.
  '/api/programmes/:slug/items',
  // The operator's reads of the same text (plan PL4): the waiting list, and one programme's goals (an In short copy a session wrote).
  '/api/waiting', '/api/programmes/:slug/goals',
  // One item by its id (D-8194): the same session-written title, reason, steps and history.
  '/api/items/:id',
  // The stored-secrets read (the PL6 follow-up, programme item 9): no value, but each slot's asking item's title, which a session wrote.
  '/api/programmes/:slug/secrets',
  // The plan (D-8181): epic, checkpoint and ticket titles and a close's reason are written by sessions.
  '/api/programmes/:slug/plan',
  // The hierarchy settings (D-8181): the owner ids are session ids a coordinator took.
  '/api/hierarchy',
  // A project's Upkeep epic (D-8183): its tickets' titles are what a person typed in Linear.
  '/api/projects/:project/upkeep',
  // The per-team migration's map and report (D-8186): titles and identifiers are Linear text.
  '/api/migrations/:id',
  // A session's live notes (Overlord W1a, the notes piece): what each thread waits on and what comes next, written by it.
  '/api/sessions/:id/notes',
  // A session's work state (collaboration section 3): its goal, reasons, rejected approaches and artifacts, written by it.
  '/api/sessions/:id/work-state',
  // A session's pending timers, its own read and the operator's (Overlord W1a, the timers piece): each note a session wrote.
  '/api/timers', '/api/sessions/:id/timers',
  // The portfolio (Overlord W1): programme titles a coordinator wrote, and blocking items' titles a session wrote.
  '/api/portfolio', '/api/overlord/ladder', '/api/overlord/readiness',
  // Pages that remember (Docs interactive pages M1): a page's keys and values, text a page wrote.
  '/api/docs-page-memory', '/api/docs-page-memory/folder', '/api/docs-page-memory/revision', '/api/docs-page-memory/folder/revision', '/api/docs-page-memory/list',
  // The operator's messages, one by its id (W1 inbox piece): the text is the operator's own words, masked by the one answer hook.
  '/api/overlord/inbox', '/api/overlord/messages/:id',
  // The Overlord's board (W1 PR B2): programme titles, session ids and item titles a session wrote, each marked untrusted.
  '/api/overlord/board',
  // The Overlord's reader doors (W2r PR 1, C94): an item, a programme's story, the landing line and the feed, each text a session
  // wrote (the feed is masked inline too, as `GET /api/feed` is). The documents door is a POST, masked by the write-answer rule.
  '/api/overlord/items/:id', '/api/overlord/programmes/:slug/story', '/api/overlord/landing', '/api/overlord/feed',
  // The name pool read (delegated rulings PR 13): every name the pool has held, written by the Overlord through the name pool
  // door. Each passed the shape and private-name checks on arrival; the hook masks the answer all the same.
  '/api/overlord/name-pool/:askId',
  // The face door (review 4890 F2): its answer's `pool` carries the same names, which the Overlord wrote. A name the hook
  // masks no longer parses to itself, so the console drops it: the mask fails safe.
  '/api/face',
  // The chat's thread and an earlier generation's page (W1 chat): the operator's words, and the Overlord's text from its transcript.
  '/api/overlord/chat', '/api/overlord/chat/earlier',
  // The label cards (Overlord W2 label queue): a card may carry the operator's own cited words and a mail body a session wrote.
  '/api/labels',
  // The act read's console arm (Overlord W2 act reads A): the Overlord's own words on an act, masked by the one answer hook.
  '/api/acts',
  // The operator's read of the invariant monitor (sequence C): findings' messages and unmeasured reasons carry composed text, a
  // producer's error detail among it, as the ladder's and the readiness word's `why` do.
  '/api/overlord/invariants',
  // Docs settings (X2 P4.3): the link rules are operator-entered text, not fixed server vocabulary.
  '/api/docs/settings',
  // The box frames read (Desktop polish wave 187): a frame is text a build drew, reduced at source and checked again before it
  // is served; a text the masker would change is refused there, so this hook never changes a frame it passes.
  '/api/testbox/frames',
  // The kit's three reads (Kit W1 A8): a census `detail` is ccd's own words, and a name is what a home or an operator wrote.
  '/api/kit', '/api/kit/drift', '/api/kit/seed',
  // The hand run's kit read (Kit W3 PR B): package names an operator wrote; a masked change fails `ccd kit-run`'s digest check.
  '/api/kit/route',
  // The console sign-in's reads (Kit W5): a sign-in view's `detail` is the store's own words; the callback's 303 carries a word
  // and no body. Neither holds a token, but the one hook masks them like every kit read.
  '/api/kit/services', '/api/kit/oauth/callback',
  // Comments on a document section's destination read (spec 2026-11-30 §10, SC1): a programme slug and a session id.
  '/api/doc-comments/destination',
  // The console's list of its comments (SC2): the reader's words, a coordinator's answer and a label read from a document.
  '/api/doc-comments',
  // The coordinator's list of a programme's comments (SC3): no words and no label, but a document's path and a ref a person named.
  '/api/programmes/:slug/doc-comments',
  // The programmes on a flow (Flows wave 3a): each programme's title and (wave 3b) newest outcome, which its coordinator wrote.
  '/api/flows/:id/programmes',
]);
/** Whether the one answer hook masks a route's answer (D-5995). */
export const answerMasked = (method: string, url: string | undefined): boolean =>
  (method === 'GET' || method === 'HEAD' ? MASKED_GET_ROUTES.has(url ?? '') : !WRITE_ANSWER_EXEMPT.test(url ?? ''));
/** D-9434 (review 5086's I2): the masked GET routes whose answers the hook masks item by item, each string under its own
 *  budget (`egress.ts#maskEachItem`), not as one frame: page memory's five reads, whose every stored key and value passed
 *  the write's probe through the same pass, so each reads back byte for byte. Each is also in `MASKED_GET_ROUTES`. */
export const ITEM_MASKED_GET_ROUTES: ReadonlySet<string> = new Set(PAGE_MEMORY_READ_ROUTES);

/**
 * Which `AuthStatus` fields an UNAUTHENTICATED caller may see on the exempt
 * `GET /api/auth/status`. The whole enumerated leak, in one place: the gate is
 * armed, how many passkeys exist (so the login screen knows whether to offer the
 * button), and whether the login window is currently closed (so it knows whether
 * to offer a field that cannot succeed).
 *
 * A `Record<keyof AuthStatus, boolean>`, NOT a list of key names, and that is the
 * mechanism rather than the decoration: a field added to `AuthStatus` tomorrow is
 * a TS2739 here ("missing the following properties") until someone decides,
 * deliberately, whether an anonymous browser may see it. A spread or a
 * hand-written key list would let the next field widen the leak silently, which
 * is the failure this exists to prevent — the same shape `PR_REASON_MAP` and
 * `AUTH_VERDICT_MAP` use in `shared/api.ts`.
 *
 * Every field is visible today, so the anonymous body and the full one happen to
 * coincide. That is a fact about this build, not the contract.
 */
const ANON_VISIBLE: Record<keyof AuthStatus, boolean> = {
  authed: true, passkeysEnrolled: true, mode: true,
  // Deliberate (Task 5, spec D7): the login screen must say "your passkeys were
  // enrolled for a different box name" BEFORE anyone signs in, so the names ride
  // the anonymous body under `passkeysEnrolled`'s own ruling — an anonymous
  // caller learns that some passkey exists for some name, which the passkey
  // button being drawn already discloses. Names only; ids and counts stay where
  // they were.
  enrolledRpIds: true,
};

/** `full`, reduced to {@link ANON_VISIBLE}'s fields. */
function anonymousStatus(full: AuthStatus): Partial<AuthStatus> {
  return Object.fromEntries(
    Object.entries(full).filter(([k]) => ANON_VISIBLE[k as keyof AuthStatus]),
  ) as Partial<AuthStatus>;
}

/**
 * Which `PasskeyAssertStart` fields an UNAUTHENTICATED caller may see —
 * {@link ANON_VISIBLE}'s discipline applied to the other anonymous body on this
 * server, which had none (Task 8 review).
 *
 * All three are visible, because the ceremony cannot run without any of them: a
 * browser needs the challenge to sign, the `rpId` to scope the request, and the
 * credential ids to ask the authenticator for a non-discoverable key. A
 * credential id is an opaque handle, useless without the private key, and the
 * COUNT is already published by `AuthStatus.passkeysEnrolled` under the same
 * ruling.
 *
 * The point is not today's answer but tomorrow's: `PasskeySummary` exists now,
 * carrying `label`, `enrolledAt` and `lastUsedAt`, and "just send the summaries
 * here too" is a one-line change that would hand an anonymous tailnet caller a
 * fingerprint of the operator's devices. As a `Record<keyof …, boolean>` that
 * change is a TS2739 until somebody decides it deliberately.
 */
const ASSERT_START_VISIBLE: Record<keyof PasskeyAssertStart, boolean> = {
  challengeB64url: true, rpId: true, allowCredentialIdsB64url: true,
};

/** `full`, reduced to {@link ASSERT_START_VISIBLE}'s fields. */
function anonymousAssertStart(full: PasskeyAssertStart): Partial<PasskeyAssertStart> {
  return Object.fromEntries(
    Object.entries(full).filter(([k]) => ASSERT_START_VISIBLE[k as keyof PasskeyAssertStart]),
  ) as Partial<PasskeyAssertStart>;
}

/** `Deps` and `CollectLaneDeps` are declared in the type-only `deps.ts` (ARCH-03, D-6003); re-exported here so
 *  every caller that names them from `server.ts` still compiles. */
export type { CollectLaneDeps, Deps } from './deps.js';

declare module 'fastify' {
  interface FastifyInstance {
    reviewSweep: ReturnType<typeof startReviewSweep> | null;
  }
}

/** dist-pwa/ lives at the server package root (next to dist/); walk up from this
 *  module — src/ in dev, dist/server/src/ compiled — to the first package.json. */
function findPwaRoot(): string | null {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 6; i++) {
    if (existsSync(path.join(dir, 'package.json'))) {
      const pwa = path.join(dir, 'dist-pwa');
      return existsSync(path.join(pwa, 'index.html')) ? pwa : null;
    }
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return null;
}

export async function buildServer(deps: Deps, bus = new Bus(), watcher?: FleetWatcher): Promise<FastifyInstance> {
  // `frameworkErrors` (X5 A3, from the A1 reviews): Fastify answers a malformed percent-escape (400) and an over-long path
  // parameter (414) itself, before any hook (the artifact host fence included), with a body whose `message` ECHOES the request
  // path. A request misrouted here from an artifact host carries a capability token in its path. The answer keeps Fastify's
  // own status (`frameworkErrorStatus`, L1) and body less its `message`: `error` (the status's own reason phrase,
  // `frameworkErrorPhrase`, L1), `code` and `statusCode`, nothing of the path.
  const app = Fastify({
    logger: false,
    frameworkErrors: (err, _req, reply) => {
      const code = (err as { code?: unknown }).code;
      const status = frameworkErrorStatus(code);
      return (reply as FastifyReply).code(status).send({
        error: frameworkErrorPhrase(status), code: typeof code === 'string' ? code : undefined,
        statusCode: status,
      });
    },
  });
  await app.register(fastifyWebsocket);
  await app.register(fastifyMultipart, { limits: { fileSize: 25 * 1024 * 1024 } });
  // `global: false`: only a route that opts in with `config.rateLimit` is limited (coord/routes.ts).
  // The limiter is GLOBAL: a constant key, so it never reads `req.ip` (no proxy trust, spec 3b D5), and it
  // runs on `preHandler` so a route's own auth `onRequest` hook refuses before any budget is spent.
  await app.register(fastifyRateLimit, {
    global: false,
    hook: 'preHandler',
    keyGenerator: () => 'GET /api/runs/:id',
    // Thrown into Fastify's error path; the route's own `errorHandler` (coord/routes.ts) writes ccrc's refusal shape.
    errorResponseBuilder: () => Object.assign(new Error('rate-limited'), { statusCode: 429 }),
  });
  // D-5857: the one notice sink this server's writers outside `watch.ts` raise their feed rows through (`notice.ts`).
  const notice = noticeSink(deps);

  // Viewers is cheap and needs no config, unlike `push` — a caller that
  // didn't wire one into Deps (an older test, a one-off script) still gets
  // working suppression. Written BACK onto `deps`, not just held locally:
  // `FleetWatcher.pushOne` reads `this.deps.viewers` on every push, and a
  // presence instance only this route can see would be write-only — the
  // route marks visibility nobody ever reads, so nothing is actually
  // suppressed. `deps` is a shared reference (the same object `FleetWatcher`
  // was constructed with, or will be), so this makes both sides see the
  // SAME instance regardless of construction order.
  deps.viewers ??= new Viewers();
  const viewers = deps.viewers;

  // ── The session gate (Stage 3a) ───────────────────────────────────────
  //
  // Owned HERE rather than threaded through `Deps`, unlike `push`/`coord`/
  // `notifyLog`, and for a reason those three do not have: the store must be
  // LOADED exactly once, at boot, before any request can reach `verify` — a
  // second live-time `load()` re-reads the file into memory and can clobber a
  // create that has not flushed yet (`sessions.ts:152`, D-122's write-side
  // mirror). `buildServer` is the one async function every caller — index.ts,
  // every test — goes through exactly once, so putting the store here makes
  // "loaded once" structural instead of a rule each composition root has to
  // remember. An optional `Deps.auth` with a local fallback would be the
  // "second KeyedQueue" shape `Deps.queue`'s own docstring warns about.
  const authStore = new SessionStore(deps.cfg.sessionsPath);
  // One limiter per server (the `CoordMutex` model, not a module singleton):
  // independent test servers in one process must not share a lockout window.
  const loginLimiter = new LoginRateLimiter();
  // ── the passkey lane (Task 8) ─────────────────────────────────────────
  //
  // Owned here for `authStore`'s reason (loaded exactly once, at boot), and
  // built even when the gate is dark so the four routes can be REGISTERED
  // unconditionally — a route that exists only under a flag is a route the
  // gate sweep cannot measure in both flag positions, which is the property
  // `auth-gate.test.ts` rests on.
  //
  // WHAT IS TRUE WHILE DARK is "no disk", NOT "nothing is read" — this comment
  // claimed the stronger thing and was wrong (whole-branch review). The four
  // ceremony routes do 501 before they touch it, but `GET /api/auth/status` is
  // EXEMPT and calls `passkeys.count()` on every request including a dark one.
  // Harmless, and harmless for a structural reason worth stating rather than
  // rediscovering: `load()` is only called when armed, so on a dark box that
  // count reads an empty in-memory array and answers `0` without opening
  // anything. The no-disk property the sweep pins genuinely holds; the sentence
  // that used to describe it did not.
  //
  // `0` is also the RIGHT answer for that route to give while dark, not a
  // convenient one — see the `passkeysEnrolled` docstring on the status handler:
  // with the gate off there is no login screen to draw a passkey button on, and
  // `mode: 'off'` has already told the PWA to do nothing.
  const passkeys = new PasskeyStore(deps.cfg.passkeysPath);
  // TWO challenge stores, not one. A challenge issued to enrol a key must never
  // satisfy a login — `webauthn.ts`'s `ChallengeStore` docstring has the
  // argument; the split is what makes purpose confusion structurally impossible
  // rather than dependent on the `clientDataJSON.type` check alone.
  const registerChallenges = new ChallengeStore('register');
  const assertChallenges = new ChallengeStore('assert');
  // A SEPARATE, LOOSER budget from the passphrase door — see
  // `PASSKEY_MAX_FAILURES`. Separate STATE too: a passkey flood must not be able
  // to close the passphrase window, which would lock the operator out of the one
  // door that still works.
  const passkeyLimiter = new LoginRateLimiter(Date.now(), PASSKEY_MAX_FAILURES);
  if (deps.cfg.authEnabled) {
    // BOOT REFUSAL, uncaught on purpose: `readAuthSecret` throws
    // `AuthSecretUnusable` for a secret that is PRESENT but unreadable or
    // garbled, and `secret.ts`'s contract is that this kills the process rather
    // than starting on a secret the box cannot trust (`coord/db.ts`'s
    // `CoordDbUnmigratable` and `coord/token.ts`'s own refusals are the same
    // stance). `deploy.sh`'s `verify-service.sh` turns it into a failed deploy
    // with the journal attached. The gate re-reads per request too
    // (`measureSecret`) — that read never throws, because at REQUEST time the
    // answer must be a 401, not a 500.
    //
    // D-144 — AND THE REFUSAL SAYS THE STATE, NEVER THE BYTES. The throw stays
    // uncaught in the sense that matters (nothing here recovers, the process
    // still dies), but the message that reaches the journal is REWRITTEN,
    // because `AuthSecretUnusable`'s own message QUOTES THE FIELD IT CHOKED ON
    // — `unknown prefix "<field>"`, `N is not a plain decimal integer
    // ("<field>")` — and the plausible way to get an unusable `auth.scrypt` is
    // a misplaced copy of some OTHER secret. An uncaught rejection here is
    // printed by node with its message AND its `[cause]` chain, straight into
    // the journal, where `deploy.sh`'s `verify-service.sh` then tails it into a
    // deploy transcript and a ticket. D-140 closed exactly this leak in `ccrc
    // doctor` (which shells to `--check` and reports an exit CODE, never a
    // message); this was the last path by which a byte of the secret file
    // reached a log, and it is closed the same way and for the same reason.
    //
    // NO `{ cause: err }`, deliberately: attaching it would put the original
    // message back in the journal through the printer rather than through this
    // string, which is the same leak with an extra step. The original is
    // dropped on the floor — `ccrc doctor`'s `auth` check is the supported way
    // to measure this file, and it is the one that already knows how to do it
    // without printing it.
    let secret: AuthSecret | null;
    try {
      secret = readAuthSecret(deps.cfg.authSecretPath);
    } catch (err) {
      // `readAuthSecret` throws exactly one type; anything else is a
      // programming error and must not be dressed up as a secret-file verdict
      // (`measureSecret`'s rule at the request-time mirror of this seam).
      if (!(err instanceof AuthSecretUnusable)) throw err;
      throw new AuthSecretUnusable(
        `ccrc-server: REFUSING TO BOOT — ${deps.cfg.authSecretPath} exists and this process cannot ` +
        'use it (it does not parse as a scrypt secret line, or it cannot be read at all). CCRC_AUTH ' +
        'is on, and a present-but-unusable passphrase file is not "no passphrase": starting on it ' +
        'would be the fail-OPEN the flag exists to prevent. The parser\'s own reason is WITHHELD ' +
        'from this message on purpose — it quotes the field it choked on, and that field is file ' +
        'content (see D-140: `ccrc doctor` withholds it for the same reason). Measure the file with ' +
        '`ccrc doctor` (the `auth` check), which reports its state without printing any of it. ' +
        `To move it aside and set a fresh passphrase: mv ${deps.cfg.authSecretPath} ` +
        `${deps.cfg.authSecretPath}.broken && rm -f ${deps.cfg.sessionsPath} && ccrc passwd ` +
        '(`ccrc passwd` REFUSES to overwrite a file it cannot read — D-138).');
    }
    if (secret === null) {
      // ARMED WITH NO PASSPHRASE — every request will answer 401
      // `'unconfigured'` and nobody can log in. Not a boot refusal: the file is
      // absent, which is the honest "never configured" state, and `ccrc passwd`
      // creates it without a restart. But it is worth exactly one line in the
      // journal, because the symptom (a box that refuses a passphrase nobody
      // ever set) is otherwise indistinguishable from a wrong one.
      console.warn(`ccrc-server: CCRC_AUTH=on but no passphrase file at ${deps.cfg.authSecretPath} — ` +
        'the gate is ARMED and FAILING SHUT: every route answers 401 and no login can succeed. ' +
        'Run `ccrc passwd` on this box.');
    }
    // A MISCONFIGURED RELYING PARTY IS A WARNING, NOT A BOOT REFUSAL, and the
    // asymmetry with `readAuthSecret` above is deliberate: a bad `CCRC_RP_ID`
    // breaks PASSKEYS, while the passphrase door — the one every box has — keeps
    // working. Refusing to boot would take a working box off the air over an
    // optional feature. The routes answer 501 (see `rpProblem`), and this line
    // is what tells the operator why at deploy time rather than at the first tap.
    const rp = relyingPartyProblem(deps.cfg.rpId, deps.cfg.origin);
    if (rp !== null) {
      // WORDING MATTERS HERE and the first version got it wrong (Task 8 review):
      // it said "passkeys are disabled, the passphrase still works", which is
      // true of a bad `CCRC_RP_ID` and FALSE of a bad `CCRC_ORIGIN` — the same
      // unvalidated `cfg.origin` also goes to `installGate`, where every
      // websocket upgrade and every non-exempt write is compared against it. A
      // refused origin does not merely disable passkeys; it leaves a console
      // that can read and cannot act. The per-refusal warning in `gate.ts` is
      // the better diagnostic when it happens; this is the one that fires at
      // deploy time, before anyone has tried.
      console.warn(`ccrc-server: WebAuthn config is refused — ${rp}. Passkeys are DISABLED. ` +
        'If CCRC_ORIGIN is the bad value, every /ws/* upgrade and every non-exempt write will ' +
        'ALSO be refused for any browser that is not at it. The passphrase login itself still ' +
        'works. Fix CCRC_RP_ID / CCRC_ORIGIN and redeploy.');
    }
    // THE OTHER BOOT CHECK THAT IS ACTUALLY IMPLEMENTABLE (D-146). The one an
    // operator asks for first — "is CCRC_ORIGIN really this box's name?" — is
    // not, and `cookiePolicyProblem`'s docstring says why. This one compares two
    // values stated by the same operator in the same file and fires only when
    // they disagree with each other; the misconfiguration it catches otherwise
    // has NO signal at all, because nothing fails: the login answers 204, the
    // session row is written, and the browser silently discards the cookie.
    const cookieProblem = cookiePolicyProblem(deps.cfg.origin, deps.cfg.cookieSecure);
    if (cookieProblem !== null) console.warn(`ccrc-server: ${cookieProblem}`);
    await authStore.load();
    await passkeys.load();
    authStore.startSweep();
    app.addHook('onClose', async () => { authStore.stopSweep(); await authStore.flush(); });
  }
  // The artifact tier (X5 A1.3, html-artifacts design section 2.2): the second listener, built HERE for `authStore`'s
  // reason (one per server, made once, never on `Deps`). Its routes, hooks and handlers are all in `artifacts/routes.ts`;
  // this body only builds it, hands it out as the `artifactServer` decoration (null when the tier is off) with its
  // listen state, and closes it with the console. The console's host fence is an onRequest hook added before every
  // other, so a request naming an artifact host answers 421 before the gate runs; with the tier off it adds nothing.
  const artifactCfg = deps.cfg.artifact;
  // The one capability store (X5 A2.2), in memory, built first when the tier is on: the artifact instance reads it (A3.1's
  // wrapper) and it is handed to the docs plugin's mint-side doors below. Its liveness port asks `authStore` with the secret
  // measured afresh on every call: `secretNow` is declared further down this body and is only called at a request, after it exists.
  // The instance itself is built further down, after `composeDocs`: its content door (A3.3) reads bytes through that composition's
  // readers and lanes, so it is made, decorated and closed with the console there. The console's host fence stays here, an early
  // onRequest hook, and so do the store and the listen state.
  const artifactStore = artifactCfg.state === 'on' ? createArtifactStore(Date.now, sessionLiveness(authStore, () => secretNow())) : null;
  const artifactListener = artifactCfg.state === 'on' ? createArtifactListenerState() : null;
  app.decorate('artifactListener', artifactListener);
  installConsoleHostFence(app, artifactCfg);
  // The reader lab's door (the reader lab design, section 4): its counter is an onRequest hook added HERE, before the
  // gate's, so a probe the gate refuses (a sandboxed frame's WebSocket upgrade on an armed box) is still counted. It only
  // counts, for a run a session opened, and never answers: the gate below still decides every request. Its routes are
  // registered after the docs plugin.
  const readerLab = createReaderLabRuns();
  installReaderLabCounter(app, readerLab);
  // Unconditional — the flag is decided INSIDE the hook (`authVerdict`'s first
  // line), so there is exactly one place in the tree that answers "is this
  // request allowed", and the sweep in `auth-gate.test.ts` measures the same
  // hook in both flag positions.
  installGate(app, {
    enabled: deps.cfg.authEnabled, secretPath: deps.cfg.authSecretPath, store: authStore,
    cookieSecure: deps.cfg.cookieSecure, origin: deps.cfg.origin,
  });

  /** The session row's human-facing note — the device that logged in. NEVER a
   *  decision input (`sessions.ts`), and never logged; truncated because a
   *  user-agent is attacker-controlled text landing in a file we rewrite. */
  const deviceLabel = (req: FastifyRequest): string => {
    const ua = req.headers['user-agent'];
    return typeof ua === 'string' && ua.trim() !== '' ? ua.slice(0, 120) : 'unknown device';
  };

  /** The measured secret for THIS moment — `SECRET_UNREAD` when the flag is off,
   *  so nothing touches the disk on a box whose gate is dark. */
  const secretNow = () => (deps.cfg.authEnabled ? measureSecret(deps.cfg.authSecretPath) : SECRET_UNREAD);

  // Console speed S2: every route is timed from its response. The PATTERN is recorded (`/api/sessions/:id/...`), never the URL,
  // so an id or a nonce never reaches the recorder. It changes no answer and adds no header.
  app.addHook('onResponse', (req, reply, done) => {
    deps.perf?.route(req.method, req.routeOptions.url ?? '<unmatched>', reply.elapsedTime);
    done();
  });
  // Fix rounds 1-2 (F1, F2): operator acts (`operatorActRoute`) in flight, and when the last one ENDED, so a served read
  // never predates the operator's own act (`takenAfter`); one in flight counts as ending now. An act ends at the later of
  // its handler settling and its response closing: a client that aborts leaves it in flight until the box has answered. A
  // refusal inside the handler counts (the box may have acted); one the auth gate sends first ran nothing. Wrapped at
  // `onRoute`, not `onSend`: those are the masking backstop's, counted in secret-mask.
  let operatorActAt: number | null = null;
  let operatorActs = 0;
  const lastOperatorAct = (): number | null => (operatorActs > 0 ? Date.now() : operatorActAt);
  app.addHook('onRoute', (route) => {
    if (![route.method].flat().some((m) => operatorActRoute(m, route.url))) return;
    const inner = route.handler;
    route.handler = function (req, reply) {
      operatorActs += 1;
      let open = 2;   // the handler and the response
      const end = (): void => { open -= 1; if (open === 0) { operatorActs -= 1; operatorActAt = Date.now(); } };
      reply.raw.once('close', end);
      try { return Promise.resolve(inner.call(this, req, reply)).finally(end); } catch (err) { end(); throw err; }
    };
  });

  /**
   * THE CREDENTIAL QUESTION, as a value other route families can be handed —
   * the EXEMPT-BUT-AUTHENTICATED coordination GETs need the whole decision,
   * rather than a boolean, so each refusal can carry the same `AuthVerdict` the
   * gate would have sent (the class began with `GET /api/runs`, D-149).
   *
   * Passed as a FUNCTION rather than by exposing `authStore` on `Deps`: the
   * store must be loaded exactly once at boot, and putting it on `Deps` is the
   * "second KeyedQueue" shape that `Deps.queue`'s own docstring warns about.
   * `sessionVerdict`, not `authVerdict`, for `GET /api/auth/status`'s reason —
   * on an EXEMPT route `authVerdict` answers `reason: 'exempt'` without ever
   * looking at the cookie, and reading that as authentication would tell every
   * anonymous browser it was signed in.
   */
  const sessionAuth = (req: FastifyRequest): GateDecision => sessionVerdict(req, {
    enabled: deps.cfg.authEnabled, secret: secretNow(), store: authStore,
  }, Date.now());

  /**
   * The dec a HUMAN-DRIVEN route declares, or `null` when the deployed ccd is
   * not known to parse the flags (`capSupported`, false on no evidence).
   *
   * `surface: 'pwa'` because that is what this lane looks like from the box —
   * the same word `POST /api/sessions/:id/stop` already sends, and it is a
   * DECLARATION rather than an authentication either way (`StopSurface`'s own
   * docstring). `actor` comes from what the GATE MEASURED (`sessionAuth(req)`),
   * never from `deviceLabel(req)`: the request's own `user-agent` is a claim,
   * the session row's label is a claim that was presented with a live
   * credential, and only the second is worth recording as provenance.
   * `reason: null` because these routes take no reason on the wire and
   * inventing one would put a sentence the operator never wrote into a
   * provenance record; `--reason` exists on ccd for the CLI callers wave 5
   * serves. Nothing about the REQUEST BODY changes, so the PWA is untouched.
   */
  const pwaDec = (req: FastifyRequest): ActorFlags | null =>
    capSupported(deps.fleetState, ACTOR_FLAGS_CAP)
      ? { surface: 'pwa', actor: deviceActor(sessionAuth(req).device), reason: null }
      : null;

  /**
   * `POST /api/auth/login` — one of the two EXEMPT auth routes (`gate.ts`'s
   * table); a gate that gated its own door would be a box nobody can enter.
   *
   * THE BRAKE ADMITS, IT DOES NOT MERELY READ (review Important 1). The first
   * act is `reserve()`, which takes a slot against the SAME `MAX_FAILURES`
   * budget the recorded failures spend, and the slot is held until this handler
   * returns. The distinction is the whole defence: a brake that only READ the
   * failure count would bound a sequential attacker and nothing else, because a
   * failure is not recorded until the ~100 ms scrypt derivation resolves — so N
   * requests fired AT ONCE would all see `count === 0`, all pass, and all queue
   * a 64 MiB / N=65536 derivation onto libuv's 4-slot threadpool, starving every
   * `fs/promises` caller in this server (fleet assembly, clip reads, the session
   * store's own flush) for as long as the flood lasted. That was a remote DoS
   * against an armed box, reachable by anyone who can open a socket, and the
   * earlier version of this comment — "a flood cannot make this box spend
   * scrypt" — was true request-at-a-time and false under concurrency. What is
   * true now: at most `MAX_FAILURES` derivations can be in flight at once, and a
   * flood is refused 429 rather than queued.
   *
   * `finally { slot.release() }` IS LOAD-BEARING. Every exit path — 400, the
   * unconfigured 401, the wrong-passphrase 401, the 204, and a throw out of
   * `verifyPassphrase` — must give the slot back, because a leaked slot never
   * times out: `MAX_FAILURES` of them brick login until the process restarts.
   * `release` is idempotent, so this cannot double-decrement either.
   *
   * The passphrase is verified with the ASYNC `crypto.scrypt`
   * (`verifyPassphrase`): at N=65536 a sync derivation is ~100 ms of stalled
   * event loop, and this server runs pty and websocket lanes on it. Only a
   * proven-correct passphrase reaches `store.create`.
   *
   * FAILURES ARE COUNTED, ATTEMPTS ARE NOT (`ratelimit.ts`): a malformed body or
   * an unconfigured box spends none of the window — neither is a guess. It still
   * spends a SLOT for its (very short) lifetime, which is the concurrency half
   * of the same budget and is what stops a flood of any shape.
   *
   * 204 + `Set-Cookie` on success, with NO body, and `shared/api.ts` deliberately
   * declares no `LoginResponse` to go with it: the cookie IS the response.
   *
   * NEVER LOGS THE PRESENTED PASSPHRASE, the minted token, or the cookie — the
   * rule `/api/notify` states for the box token (:443-446), with more force.
   */
  app.post('/api/auth/login', async (req, reply) => {
    if (!deps.cfg.authEnabled) return reply.code(501).send({ ok: false, error: 'not-configured' });
    const now = Date.now();
    const slot = loginLimiter.reserve(now);
    if (!slot.ok) {
      // 429 with `Retry-After` in SECONDS (the header's unit), rounded UP so a
      // client that obeys it never returns while the window is still closed.
      // `retryAfter` is the window's end, which is an UPPER bound when the
      // refusal came from concurrency rather than from recorded failures (those
      // slots free themselves in ~100 ms) — the window is the only clock this
      // policy has, and erring long is the safe direction for a brake.
      // The verdict rides in the body for the same reason every other refusal
      // here carries one: the login screen's sentence is "wait", not "retry".
      return reply.code(429).header('retry-after', String(Math.ceil(slot.retryAfter / 1000)))
        .send({ ok: false, error: 'unauthenticated', verdict: 'locked-out', retryAfter: slot.retryAfter });
    }
    try {
      const body = (req.body ?? {}) as { passphrase?: unknown };
      if (typeof body.passphrase !== 'string' || body.passphrase === '') {
        return reply.code(400).send({ ok: false, error: 'bad-request' });
      }
      const measured = secretNow();
      if (measured.kind !== 'ok') {
        if (measured.kind === 'unusable') {
          // The file was broken WHILE the server ran (boot would have refused
          // otherwise). One journal line naming the state, never its contents.
          console.warn(`ccrc-server: /api/auth/login cannot read ${deps.cfg.authSecretPath} — ` +
            'the passphrase file is present but unusable, so no login can succeed. ' +
            'Re-run `ccrc passwd` on this box.');
        }
        // ONE verdict for both `'absent'` and `'unusable'`, and that is a wire
        // limit rather than a collapse: `AuthVerdict` has six members and none of
        // them is "present but unreadable". Both mean the same thing to the person
        // typing — nothing you enter can match, run `ccrc passwd` — while the two
        // stay distinct where it matters, in `SecretState` and in the journal.
        return reply.code(401).send({ ok: false, error: 'unauthenticated', verdict: 'unconfigured' });
      }
      if (!(await verifyPassphrase(measured.secret, body.passphrase))) {
        // Recorded INSIDE the try, released after: for the instant between them
        // this attempt counts twice against the budget (once as a failure, once
        // as a slot). Conservative in the safe direction — it can only refuse a
        // concurrent caller slightly sooner, never admit one.
        loginLimiter.fail(now);
        return reply.code(401).send({ ok: false, error: 'unauthenticated', verdict: 'wrong' });
      }
      loginLimiter.succeed(now);
      const { token } = await authStore.create(deviceLabel(req), measured.secret.generation, now);
      // `Max-Age` mirrors the session's own ABSOLUTE ttl, derived from the store's
      // constant rather than re-typed: a jar that outlives the server's record
      // would keep presenting a token that can only ever answer `'expired'`.
      return reply
        .header('set-cookie', serializeCookie(SESSION_COOKIE, token, {
          secure: deps.cfg.cookieSecure, maxAgeSeconds: Math.floor(ABSOLUTE_TTL_MS / 1000),
        }))
        .code(204).send();
    } finally {
      slot.release();
    }
  });

  /**
   * `POST /api/auth/logout` — NOT exempt, deliberately: logging out is something
   * only a logged-in caller can do, and an ungated logout is a way for anyone on
   * the tailnet to revoke a session id they guessed.
   *
   * Revokes THIS session only (`revokeThis`, not `revokeAll`) — the phone
   * logging out must not sign the laptop out too. The "log out everywhere"
   * control is `revokeAll`, and the passphrase rotation that invalidates every
   * session at once is `ccrc passwd`'s generation bump.
   *
   * The cookie is expired through `expireCookie`, which shares
   * `serializeCookie`'s attributes — a browser only replaces a cookie whose
   * name/Path/Domain all match.
   */
  app.post('/api/auth/logout', async (req, reply) => {
    if (!deps.cfg.authEnabled) return reply.code(501).send({ ok: false, error: 'not-configured' });
    const token = parseCookies(req.headers.cookie).get(SESSION_COOKIE);
    if (token !== undefined) await authStore.revokeThis(token);
    return reply
      .header('set-cookie', expireCookie(SESSION_COOKIE, { secure: deps.cfg.cookieSecure }))
      .code(204).send();
  });

  // ── the passkey ceremonies (Task 8) ───────────────────────────────────
  //
  // FOUR ROUTES, TWO GATE DECISIONS, and the split is the security design:
  //
  //   register/start, register/finish → GATED. Enrolling a key requires already
  //     being signed in. This is what makes `attestation: 'none'` safe (see
  //     `webauthn.ts`) — an ungated enrol route would let anyone on the tailnet
  //     register their own authenticator and own the box forever.
  //   assert/start, assert/finish     → EXEMPT (`gate.ts`, reason 5). These ARE
  //     the door; gating them would make every enrolled key unusable, exactly as
  //     gating `POST /api/auth/login` would.
  //
  // ALL FOUR ARE FLAG-AWARE: with `CCRC_AUTH` off they answer `501
  // not-configured`, like login and logout, because there is no session gate to
  // enrol into or to log into. `auth-gate.test.ts`'s `FLAG_AWARE` set names them.
  //
  // NEVER LOGS a credential id's owner, a cookie, a token or a passphrase. The
  // refusal REASON goes to the journal and NEVER to the wire — every failure
  // below answers one indistinguishable `401 { verdict: 'wrong' }`, so the
  // endpoint cannot be used as an oracle ("that id exists but its counter is
  // stale" is a very different sentence from "no such credential").

  /** The box's WebAuthn config, re-measured per request — `null` when it is
   *  coherent. Measured rather than cached so `ccrc doctor`'s eventual fix takes
   *  effect without a restart, and because it is two string comparisons. */
  const rpProblem = (): string | null => relyingPartyProblem(deps.cfg.rpId, deps.cfg.origin);

  /** The shared preamble of all four routes: the flag, then the config. Returns
   *  `true` when the route has already answered and the handler must stop.
   *
   *  THE CONFIG PROBLEM IS LOGGED, NOT SENT. On `assert/*` the caller is
   *  unauthenticated, and "your CCRC_RP_ID is a public suffix" published to the
   *  tailnet is a free map of the box's misconfiguration. One journal line, one
   *  bare 501. */
  /**
   * The RP problems already written to the journal, so an anonymous caller
   * cannot make this box write log lines by looping a bodyless POST at a
   * misconfigured route (found by the Task 8 review).
   *
   * A SET RATHER THAN A BOOLEAN because the value it guards is a string an
   * operator may fix and re-break differently, and the second, different problem
   * deserves its own line. It is bounded by construction: `relyingPartyProblem`
   * returns one of a fixed handful of sentences derived from two config values
   * that do not change while the process runs, so this cannot grow with traffic.
   * Per-server, not module-level, for `loginLimiter`'s reason — independent test
   * servers in one process must not silence each other's warnings.
   */
  const warnedRpProblems = new Set<string>();
  const passkeyUnavailable = (reply: FastifyReply): boolean => {
    if (!deps.cfg.authEnabled) {
      void reply.code(501).send({ ok: false, error: 'not-configured' });
      return true;
    }
    const problem = rpProblem();
    if (problem !== null) {
      if (!warnedRpProblems.has(problem)) {
        warnedRpProblems.add(problem);
        console.warn(`ccrc-server: refusing a passkey ceremony — ${problem}`);
      }
      void reply.code(501).send({ ok: false, error: 'not-configured' });
      return true;
    }
    return false;
  };

  /**
   * `POST /api/auth/passkey/register/start` — GATED. Issues a single-use,
   * two-minute registration challenge.
   *
   * `rpId` is SENT to the client rather than left for it to infer from its own
   * origin, and `shared/api.ts`'s `PasskeyRegisterStart` carries the argument:
   * the client deriving it by stripping labels off `location.hostname` is the
   * public-suffix hazard with a different author. One configured value, echoed,
   * so the ceremony and the stored binding cannot disagree.
   */
  app.post('/api/auth/passkey/register/start', async (_req, reply): Promise<PasskeyRegisterStart | void> => {
    if (passkeyUnavailable(reply)) return;
    return {
      challengeB64url: registerChallenges.issue(Date.now()),
      rpId: deps.cfg.rpId,
      userHandleB64url: userHandleFor(deps.cfg.rpId),
    };
  });

  /**
   * `POST /api/auth/passkey/register/finish` — GATED. Verifies the ceremony and
   * stores the credential.
   *
   * NO RATE LIMIT, deliberately: the caller has already proven the passphrase,
   * so there is no credential here to guess, and the only budget worth bounding
   * is the row count (`MAX_CREDENTIALS`) and the challenge map (which is capped
   * and self-evicting). A limiter here would only be a way for the operator to
   * lock themselves out of enrolling.
   *
   * `rpId`/`origin` are RECORDED ON THE ROW from config, which is the property
   * that makes a Stage 3b rename fail LOUDLY — see `StoredCredential`.
   */
  app.post('/api/auth/passkey/register/finish', async (req, reply) => {
    if (passkeyUnavailable(reply)) return;
    const now = Date.now();
    const body = (req.body ?? {}) as Record<string, unknown>;
    const result = verifyRegistration({
      credentialIdB64url: body['credentialIdB64url'],
      publicKeySpkiB64url: body['publicKeySpkiB64url'],
      algorithm: body['algorithm'],
      authenticatorDataB64url: body['authenticatorDataB64url'],
      clientDataJsonB64url: body['clientDataJsonB64url'],
    }, { rpId: deps.cfg.rpId, origin: deps.cfg.origin }, registerChallenges, now);
    if (!result.ok) {
      // The REASON is worth a journal line here, unlike on the assertion path,
      // because the caller is the operator and the answer is actionable ("your
      // key cannot do user verification").
      console.warn(`ccrc-server: passkey enrolment refused (${result.reason}): ${result.detail}`);
      return reply.code(400).send({ ok: false, error: 'bad-request', reason: result.reason });
    }
    const stored = await passkeys.add({
      credentialId: result.credentialId,
      spkiB64url: result.spkiB64url,
      algorithm: result.algorithm,
      rpId: deps.cfg.rpId,
      origin: deps.cfg.origin,
      signCount: result.signCount,
      uvAtEnrollment: result.uv,
      enrolledAt: now,
      lastUsedAt: now,
      label: deviceLabel(req),
    });
    // A DISCRIMINATED RESULT, not a boolean (D-133): three different things can
    // stop an enrolment and the operator needs a different sentence for each.
    // `write-failed` especially — that used to answer `204 Passkey added` for a
    // credential that would vanish on the next restart.
    if (!stored.ok) {
      const status = stored.reason === 'full' ? 409 : stored.reason === 'unusable' ? 409 : 500;
      console.warn(`ccrc-server: passkey enrolment could not be stored (${stored.reason})`);
      return reply.code(status).send({ ok: false, error: `passkey-store-${stored.reason}` });
    }
    return reply.code(204).send();
  });

  /**
   * `GET /api/auth/passkeys` — the enrolment screen's view. GATED, like the
   * register pair and for the same reason: which keys exist, when they were
   * enrolled and when each was last used is the operator's own inventory, and it
   * is exactly the fingerprinting material that must not leave the box to an
   * anonymous caller. `assert/start` publishes the bare ids because the ceremony
   * cannot run without them; this publishes the rest because the REVOCATION
   * decision cannot be made without them. Two audiences, two shapes.
   */
  app.get('/api/auth/passkeys', async (_req, reply): Promise<PasskeyListResponse | void> => {
    if (passkeyUnavailable(reply)) return;
    return {
      credentials: passkeys.list(),
      // NOT derivable from an empty list — see `PasskeyListResponse` (D-132).
      storeUnreadable: !passkeys.canEnroll(),
    };
  });

  /**
   * `DELETE /api/auth/passkey/:id` — REVOCATION. GATED.
   *
   * WHY THIS EXISTS AT ALL (operator ruling, Task 8 review). Without it a lost or
   * compromised authenticator could not be un-enrolled: `PasskeyStore.remove`
   * had no caller, there was no list in the UI, and the obvious workaround —
   * `rm ~/.ccrc/passkeys.json` — DOES NOT WORK on a running server. `load()`
   * happens once at boot and `ensureLoaded()` caches the promise forever, while
   * `add`/`recordUse` re-serialize the whole in-memory array, so the next
   * accepted assertion RESURRECTS the deleted row. The correct recovery was
   * "`rm` plus a service restart", documented nowhere, and the store's own
   * docstring ("it is removed when the operator removes it") rested on a
   * lifecycle step that had never been built.
   *
   * IT TAKES EFFECT IMMEDIATELY IN THE RUNNING PROCESS — in-memory removal first,
   * then the flush — which is the whole point given the resurrection above. No
   * restart, and a revoked credential's very next assertion is refused as
   * `unknown-credential`.
   *
   * `ccrc passwd` KEEPS ITS CURRENT MEANING: it bumps the secret generation,
   * which invalidates SESSIONS, not authenticators. There is deliberately no
   * generation stamp on `StoredCredential` — a passkey is a credential in its own
   * right, exactly as it is on any ordinary service, and the documented emergency
   * procedure is "revoke the passkey, then rotate the passphrase". Conflating the
   * two would mean a passphrase rotation silently un-enrolled every device, which
   * is a surprise in the direction of a lockout.
   *
   * 404 for an id that is not enrolled — the caller is already authenticated, so
   * there is no oracle to protect here, and "that key is already gone" is the
   * true and useful answer.
   */
  app.delete('/api/auth/passkey/:id', async (req, reply) => {
    if (passkeyUnavailable(reply)) return;
    const { id } = req.params as { id: string };
    const removed = await passkeys.remove(id);
    if (!removed) return reply.code(404).send({ ok: false, error: 'no-such-passkey' });
    return reply.code(204).send();
  });

  /**
   * `POST /api/auth/passkey/assert/start` — EXEMPT. Issues a login challenge and
   * the credential ids the ceremony cannot run without.
   *
   * WHAT THIS PUBLISHES TO AN ANONYMOUS CALLER, stated rather than incidental: a
   * fresh random challenge, the configured `rpId`, and the list of enrolled
   * credential ids. A credential id is an opaque handle — useless without the
   * private key, which never leaves the authenticator — and the COUNT is already
   * published by `GET /api/auth/status`'s `passkeysEnrolled` under the same
   * ruling (`ANON_VISIBLE`). A box with no keys answers an empty list, and the
   * client falls back to the passphrase rather than prompting for a key that
   * cannot exist.
   */
  app.post('/api/auth/passkey/assert/start', async (_req, reply): Promise<Partial<PasskeyAssertStart> | void> => {
    if (passkeyUnavailable(reply)) return;
    const now = Date.now();
    const slot = passkeyLimiter.reserve(now);
    if (!slot.ok) {
      void reply.code(429).header('retry-after', String(Math.ceil(slot.retryAfter / 1000)))
        .send({ ok: false, error: 'unauthenticated', verdict: 'locked-out', retryAfter: slot.retryAfter });
      return;
    }
    try {
      // ISSUANCE SPENDS THE BUDGET (D-131). Without this the route was
      // effectively unmetered: the handler is `async` but has no `await` —
      // `issue()` and `ids()` are synchronous — so the reservation was released
      // in the same tick and `inFlight` never exceeded 1, and nothing here ever
      // called `fail()`. `loginVerdict` therefore evaluated `0 + 0 < 60` on
      // every request, forever. An anonymous peer looping this route evicted the
      // operator's in-flight challenge (the map is 64 entries, oldest-first)
      // faster than a Face ID prompt can resolve, turning a legitimate sign-in
      // into "That passphrase didn't match" for the duration of the flood.
      //
      // `spend`, not `fail`: minting a challenge is not a failed guess. Same
      // window, same reducer, honest name at the call site (`ratelimit.ts`).
      passkeyLimiter.spend(now);
      const full: PasskeyAssertStart = {
        challengeB64url: assertChallenges.issue(now),
        rpId: deps.cfg.rpId,
        allowCredentialIdsB64url: passkeys.ids(),
      };
      // ENUMERATED, like `ANON_VISIBLE` on the status route, and for the same
      // reason: this body goes to an UNAUTHENTICATED caller, so a field added to
      // `PasskeyAssertStart` next month must be a compile error here — a
      // deliberate decision — rather than a leak that ships with tsc clean and
      // nothing red.
      return anonymousAssertStart(full);
    } finally {
      slot.release();
    }
  });

  /**
   * `POST /api/auth/passkey/assert/finish` — EXEMPT. THE PASSKEY DOOR.
   *
   * Every check lives in `webauthn.ts`'s `verifyAssertion` (pure, no fastify, no
   * disk); this handler is the delivery half — the brake, the lookup, the
   * counter write and the cookie.
   *
   * `slot.release()` IN A `finally` IS LOAD-BEARING, exactly as on the passphrase
   * door: a leaked slot never times out, and `PASSKEY_MAX_FAILURES` of them brick
   * the passkey lane until the process restarts.
   *
   * THE UNCONFIGURED-SECRET ARM IS NOT AN OVERSIGHT. A session is stamped with
   * the passphrase secret's GENERATION (`sessions.ts`) — that is how `ccrc
   * passwd` invalidates every live session at once — so there is no session to
   * mint on a box with no passphrase file. It is also the D-39 inversion applied
   * consistently: an unconfigured box must never be enterable, by ANY door. In
   * practice the state is unreachable, because enrolling a key requires a session
   * and a session requires the passphrase; it is spelled out anyway, denying,
   * because "unreachable" is a claim about today's routes.
   *
   * ONE REFUSAL SHAPE FOR EVERY FAILURE — unknown credential, wrong origin, stale
   * counter, bad signature — so the route is not an oracle. The reason goes to
   * the journal.
   */
  app.post('/api/auth/passkey/assert/finish', async (req, reply) => {
    if (passkeyUnavailable(reply)) return;
    const now = Date.now();
    const slot = passkeyLimiter.reserve(now);
    if (!slot.ok) {
      return reply.code(429).header('retry-after', String(Math.ceil(slot.retryAfter / 1000)))
        .send({ ok: false, error: 'unauthenticated', verdict: 'locked-out', retryAfter: slot.retryAfter });
    }
    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const credentialId = body['credentialIdB64url'];
      if (typeof credentialId !== 'string' || credentialId === '') {
        return reply.code(400).send({ ok: false, error: 'bad-request' });
      }
      const measured = secretNow();
      if (measured.kind !== 'ok') {
        return reply.code(401).send({ ok: false, error: 'unauthenticated', verdict: 'unconfigured' });
      }
      const cred = passkeys.find(credentialId);
      // A failure, counted, and the SAME body an unverifiable signature gets.
      if (cred === undefined) {
        passkeyLimiter.fail(now);
        // A DIFFERENT SENTENCE from the verifier's own `unknown-credential`
        // (which means "the id does not match the row supplied"): these are two
        // different facts — "no such credential is enrolled here" versus "the
        // caller was handed the wrong row" — and one log line for both would
        // make the two indistinguishable in the only place they are allowed to
        // differ. The WIRE answer stays identical; see this route's docstring.
        console.warn('ccrc-server: passkey assertion refused (unknown-credential): ' +
          'no credential with that id is enrolled on this box');
        return reply.code(401).send({ ok: false, error: 'unauthenticated', verdict: 'wrong' });
      }
      const result = verifyAssertion({
        credentialIdB64url: credentialId,
        authenticatorDataB64url: body['authenticatorDataB64url'],
        clientDataJsonB64url: body['clientDataJsonB64url'],
        signatureB64url: body['signatureB64url'],
      }, cred, assertChallenges, now);
      if (!result.ok) {
        passkeyLimiter.fail(now);
        console.warn(`ccrc-server: passkey assertion refused (${result.reason}): ${result.detail}`);
        return reply.code(401).send({ ok: false, error: 'unauthenticated', verdict: 'wrong' });
      }
      // THE COUNTER IS ADVANCED BEFORE THE SESSION IS MINTED. In-memory first and
      // unconditionally (`credentials.ts`), so a replay of this exact assertion
      // is refused by the counter even if the disk write fails — the challenge is
      // already spent too, which is the second, independent wall.
      await passkeys.recordUse(cred.credentialId, result.signCount, now);
      passkeyLimiter.succeed(now);
      const { token } = await authStore.create(deviceLabel(req), measured.secret.generation, now);
      return reply
        .header('set-cookie', serializeCookie(SESSION_COOKIE, token, {
          secure: deps.cfg.cookieSecure, maxAgeSeconds: Math.floor(ABSOLUTE_TTL_MS / 1000),
        }))
        .code(204).send();
    } finally {
      slot.release();
    }
  });

  // ── step-up that keeps the session (D-5512, plan Task A5) ─────────────
  //
  // THREE ROUTES, ALL GATED (none is in `EXEMPT`): only a live session can step
  // up, so a box token, an anonymous caller and every session on the fleet box
  // get the gate's 401 before a handler runs. They answer `auth-off` while the
  // gate is dark. Finishing stamps `assertedAt` on THE REQUESTING SESSION ONLY:
  // no session is minted, no cookie set, `generation` kept. Their own challenge
  // store (purpose `step-up`, bound to the session's `idHash`) and their own
  // per-session budget, never `loginLimiter`'s. The handlers and the reasons
  // are `auth/stepup.ts`; the registrations stay HERE, by literal path, so
  // `auth-gate.test.ts`'s sweep reads them.
  const stepUp = createStepUp({
    enabled: deps.cfg.authEnabled, store: authStore, passkeys, secretNow, rpProblem, rpId: deps.cfg.rpId,
    device: (req) => sessionAuth(req).device,
    audit: deps.accountAudit, fleetIdentity: () => knownFleetIdentity(deps.fleetIdentity),
  });
  // `Cache-Control: no-store` on EVERY step-up answer, refusals included (spec
  // §3.3) — an `onSend` hook, so the gate's own 401 carries it too.
  app.addHook('onSend', stepUp.noStore);
  app.post('/api/auth/step-up/start', stepUp.start);
  app.post('/api/auth/step-up/finish', stepUp.finish);
  app.post('/api/auth/step-up/passphrase', stepUp.passphrase);

  /**
   * `GET /api/auth/status` — the box's standing gate posture (`AuthStatus`).
   *
   * EXEMPT, by operator ruling, and the ruling is "exempt with a MINIMIZED
   * anonymous body". The plan's exempt list named `/api/auth/login` and no other
   * auth route; Task 1's own `AuthStatus` docstring contradicts it in three
   * places — "what the login screen reads BEFORE anyone types anything", the
   * `passkeysEnrolled > 0` decision about whether to draw the passkey button,
   * and `'locked-out'` existing so "a browser arriving mid-window needs to be
   * told to wait before it offers a field that cannot succeed". Gated, all three
   * are unreachable and `authed` is a dead field. So it is exempt, and the leak
   * that buys is ENUMERATED rather than incidental — see {@link ANON_VISIBLE}.
   *
   * `authed` IS COMPUTED FROM THE COOKIE PATH, never from `decision.allow`.
   * `allow` is true for three different reasons (`GateDecision.reason`), and on
   * an EXEMPT route it is true because the route is exempt — before the cookie
   * or the secret has been looked at at all. Reading `authed` off it would tell
   * every anonymous browser it was signed in, and would do so most loudly on a
   * box whose secret is `'absent'`, which is exactly the state the D-39 arm
   * exists to refuse. `reason === 'session'` is the only value that means a
   * credential verified.
   *
   * `passkeysEnrolled` IS A REAL COUNT since Task 8 — the number of rows in
   * `~/.ccrc/passkeys.json` — and it is `0` on a DARK box regardless of what is
   * enrolled, because the store is only loaded when the flag is armed. That is
   * not a lie: with the gate off there is no login screen to draw a passkey
   * button on, `mode: 'off'` already tells the PWA to do nothing, and loading
   * the file would break the "a dark box touches no disk" property
   * `auth-gate.test.ts` pins.
   *
   * `mode` never says "armed but no secret file" — `AuthVerdict`'s
   * `'unconfigured'`. That omission is `AuthStatus`'s own, deliberately: this
   * route is unauthenticated, and publishing it here would advertise exactly
   * which boxes are unenterable-but-open. `ccrc doctor` (Task 9) reports it, and
   * the login route says it to someone who has actually tried to get in.
   */
  app.get('/api/auth/status', async (req): Promise<Partial<AuthStatus>> => {
    const now = Date.now();
    // `sessionVerdict`, NOT `authVerdict`: this route is EXEMPT, so `authVerdict`
    // would answer `allow: true, reason: 'exempt'` and never look at the cookie
    // at all. The credential question has to be asked directly.
    const decision = sessionVerdict(req, {
      enabled: deps.cfg.authEnabled, secret: secretNow(), store: authStore,
    }, now);
    // `check()` is a READ that never increments and never admits (`ratelimit.ts`);
    // it only rolls an expired window forward, which is the same thing the next
    // login would do.
    const mode = !deps.cfg.authEnabled
      ? 'off'
      : loginLimiter.check(now).ok ? 'passphrase' : 'locked-out';
    // With the gate dark, everyone is authed — `AuthStatus`'s own definition of
    // `'off'`. Armed, only a verified session counts.
    const authed = !deps.cfg.authEnabled || decision.reason === 'session';
    // Typed as `AuthStatus` HERE, at the producer, so a field added to the wire
    // type is a compile error in this handler rather than a silently missing key
    // (the `FleetHealth` precedent, :211).
    //
    // `enrolledRpIds` is EMITTED ONLY WHEN NON-EMPTY (Task 5): absent means
    // "unknown" — an older server's silence — and emitting `[]` would make this
    // build spell "no passkeys" the same way, so the PWA's single reader could
    // never tell the two apart again. On a DARK box the store is never loaded
    // and the projection is empty, so the field stays absent there too — the
    // same no-disk property `passkeysEnrolled`'s `0` rides on.
    const rpIds = passkeys.enrolledRpIds();
    const full: AuthStatus = {
      authed, passkeysEnrolled: passkeys.count(), mode,
      ...(rpIds.length > 0 ? { enrolledRpIds: rpIds } : {}),
    };
    return authed ? full : anonymousStatus(full);
  });

  // The release version rides as a SIBLING of `build` (stage 4 spec §3 :87),
  // and ONLY when the stamp carries one — an unversioned box's body stays
  // byte-identical to before, which is the additive rule every wire surface
  // carrying `version` follows. Emitting `version: undefined` instead would
  // serialise away, but the conditional keeps the two cases distinguishable
  // in tests (`toEqual` is strict about keys) and in intent.
  // `caps` (D-5232's mechanism, Task 9b; spec §6.1) is additive and always present: the words this server advertises,
  // which a fleet node's `ccd-update-sync` records for the hook's gated arms. deploy.sh's gate greps `"sha"` and the
  // update health gate reads `.version`, so neither sees it.
  app.get('/health', async () => {
    const build = deps.build ?? null;
    return build?.version !== undefined
      ? { ok: true, build, version: build.version, caps: SERVER_CAPS }
      : { ok: true, build, caps: SERVER_CAPS };
  });

  const stateCachePath = deps.stateCachePath ?? defaultCachePath();
  // D-5995: route answers are masked as one frame each, in ONE hook, so no route can forget it: EVERY write route's
  // answer (an inject answer carries the pane tail, the box's draft or the next dialog; a claim conflict carries its
  // intent), and the GET routes in `MASKED_GET_ROUTES`, whose answers carry session-written text. Exempt writes are
  // only those whose answers must reach their reader byte for byte: the auth ceremonies' challenges and options, and
  // the box token a claim hands out (`WRITE_ANSWER_EXEMPT`; none carries session text). A callback hook, never an
  // async one: it completes in the tick of the route's `reply.send`, so a handler that sends and then resolves is
  // answered once.
  // The fleet answer keeps each row's server-built identity fields as they are (`maskFleetFrame`).
  const maskedSend = new WeakSet<FastifyReply>();
  app.addHook('preSerialization', (req, reply, payload, done) => {
    if (!answerMasked(req.method, req.routeOptions.url)) { done(null, payload); return; }
    maskedSend.add(reply);
    const mk = deps.masker ?? SHAPE_ONLY_MASKER;
    const url = req.routeOptions.url ?? '';
    done(null, url === '/api/fleet' ? maskFleetFrame(mk, payload) : ITEM_MASKED_GET_ROUTES.has(url) ? maskEachItem(mk, payload) : mk.maskDeep(payload));
  });
  // D-5995, the backstop behind it: `preSerialization` never runs for a string, Buffer or stream body, nor for an
  // error's answer, so on the same routes a body that hook did not mask is masked as text here (a binary media type
  // passes). A callback hook, for the reason above.
  app.addHook('onSend', (req, reply, payload, done) => {
    done(null, maskedSend.has(reply) || !answerMasked(req.method, req.routeOptions.url)
      ? payload : maskBody(deps.masker ?? SHAPE_ONLY_MASKER, payload, reply.getHeader('content-type')));
  });
  // D-5995: the default error handler answers with `err.message`, on EVERY route, masked or exempt, so the message is
  // masked first and the error handed on to it (a throw here reaches the default handler, which sets the status and
  // logs). The docs plugin's own handler sits below this one, and hands its defects up to it.
  app.setErrorHandler((err, _req, _reply) => {
    throw maskedError(deps.masker ?? SHAPE_ONLY_MASKER, err);
  });

  // Degraded mode: while the remote fleet host is unreachable, serve the
  // last-known-good snapshot (fleetstate.ts, written by FleetWatcher on every
  // successful poll) instead of a live assemble that would otherwise read as
  // an empty fleet. `stale`/`downSince` let the PWA bannner explain why.
  // D-5995: session text in a fleet answer (an ask summary, a task's active form) is masked before it is serialized,
  // on every arm of the route; each row's server-built identity fields (its id, its names) are kept as they are.
  app.get('/api/fleet', async () => {
    const linkDown = deps.cfg.fleetMode === 'remote' && deps.fleetState !== undefined && !deps.fleetState.connected;
    if (linkDown && deps.fleetState) {
      const snap = await loadSnapshot(stateCachePath);
      // NO `pools` KEY on this arm, deliberately: nothing about pools is
      // persisted (spec §5.4.1), so there is nothing measured to serve, and a
      // cached tag rendered as live policy would lie. Absence reads as
      // "unknown" on the PWA, which is the truth here.
      if (snap) return { sessions: dropStaleLandings(snap.sessions, Date.now()), stale: true, downSince: deps.fleetState.downSince };
    }
    // Console speed S2: the watcher's last listed tick answers whole with its age (no registry read, no pools read, no
    // assembly) while BOTH the listing and the pools read beside its wire are fresh (`servedFleetReads`). Anything less
    // falls to the reads below, which are today's, and so does a link that is down with no snapshot (F3).
    const servedFleet = servedFleetReads(watcher?.currentFleetListing() ?? null, takenAfter(watcher?.currentProjectPoolsRead() ?? null, lastOperatorAct()), Date.now());
    const servedPools = servedFleet.serve ? watcher?.currentPools() ?? null : null;
    if (servedFleet.serve && servedPools !== null && !linkDown) return { sessions: dropStaleLandings(servedFleet.listing.sessions, Date.now()), pools: servedPools, ageMs: servedFleet.ageMs };
    // ONE registry read for this request (spec §2.3), handed to `assembleFleet` as its `records`; that function's own
    // fallback read is reached by tests alone. An UNLISTABLE registry is not an empty fleet: `{sessions: []}` would
    // tell the phone every session had gone. So this serves what the process last knew (the watcher's last
    // broadcast, else the last-known-good snapshot, else nothing), marked `stale: true`, the disconnected arm's word.
    // No `pools` key, for that arm's reason (nothing measured to serve). No `downSince` either, even when the link
    // recorded one: the link may be up and the listing failed, or a disconnected remote box had no snapshot and fell
    // through to here, and only the disconnected arm above carries `downSince`. Its counterpart on a listable
    // registry is `fleet-health.test.ts`'s disconnected case with no cache, which takes the live assemble.
    // [registry-refused:stale]
    const reg = await readRegistryMeasured(deps.io, deps.cfg);
    if (!reg.listed) {
      return { sessions: dropStaleLandings(watcher?.currentFleet() ?? (await loadSnapshot(stateCachePath))?.sessions ?? [], Date.now()), stale: true };
    }
    // FIRST PAINT (spec §5.4.4). The `pools` frame is emitted ON CHANGE from
    // the watcher tick, so a client connecting into a quiet fleet would
    // otherwise see no tags until one moved; this is where it gets the
    // measured answer, off its own root listing. The request supplies its own
    // aggregate ten-second budget rather than inheriting watcher policy; the
    // race also bounds localIO, which ignores per-operation timeouts (D-2484).
    //
    // `observedEpoch` (item 1, wave-1 fix round A) rides the SAME budget,
    // read concurrently via `Promise.all` rather than serially after
    // `poolsRead` — one more `readFileMeasured` alongside the marker sweep,
    // not a second round trip. See `readObservedEpochFromRegistry`'s own
    // docstring for why this replaced `deps.fleetState?.observedEpoch` here.
    const [poolsRead, observedEpoch] = await Promise.all([
      readProjectPools(
        deps.io,
        deps.cfg,
        (timeoutMs, signal) => deps.io.readdir(deps.cfg.registryDir, timeoutMs, signal),
        PROJECT_POOLS_REQUEST_BUDGET_MS,
      ),
      readObservedEpochFromRegistry(deps.io, deps.cfg, PROJECT_POOLS_REQUEST_BUDGET_MS),
    ]);
    return {
      sessions: await assembleFleet(deps.io, deps.cfg, deps.tmux, liveStateReaderOver(deps.io), fleetNow(), {
        pendingDialogs: watcher?.currentPending(), statuslines: watcher?.currentStatuslines(),
        taskProgress: watcher?.currentTaskProgress(), prStates: watcher?.currentPrStates(),
        hookStates: watcher?.currentHookStates(), records: reg.records, coord: deps.coord,
        usageReadings: watcher?.currentUsage(), headBranches: watcher?.currentHeadBranches(), landings: watcher?.currentLandings(), providerRetries: watcher?.currentProviderRetries(),
        generationHeadroom: watcher?.currentGenerationHeadroom(),
      }),
      pools: poolsWire(
        poolsRead,
        poolsEnforcement(deps.fleetState?.ccdVerbs ?? null),
        // T9-R2: the epoch/observedEpoch producer. `readPoolEpoch` (pools.ts)
        // leaves `epoch` off the wire entirely whether `deps.coord` is absent
        // (no coordination db wired) OR `poolEpoch()` throws — degraded the
        // same way `readAccountPoolEdges()` above degrades its own coord.db
        // read (F1, pre-merge gate: a bare `?.` only short-circuited the
        // absent case, so a broken coord.db used to 500 this whole route
        // instead of just leaving this one freshness field off the wire).
        // `observedEpoch` above is now THIS REQUEST's own `$REG/pool-epoch`
        // measurement, not a forward of `deps.fleetState`'s handshake-sampled
        // value — that value was sampled once per WS connection and never
        // refreshed for a link that can live for days.
        readPoolEpoch(deps.coord),
        observedEpoch,
        // F2 (pre-merge gate): `accountPools`, the same three-state shape as
        // `enforcement` above, derived off the same `ccdVerbs` list — the
        // `account-pools` capability token Task 2 added to `cmd_caps`, read
        // the way `poolsEnforcement` already reads the project-pool verb.
        accountPoolsEnforcement(deps.fleetState?.ccdVerbs ?? null),
        // D-8283: why it is `unavailable`, so a single-box install is not told its ccd is old.
        accountPoolsUnavailableReason(deps.fleetState?.ccdVerbs ?? null),
      ),
    };
  });

  // The digest of the projection THIS box's roster produces, once per roster (D-6057 (5)): `reloadRoster`
  // swaps `deps.cfg.roster` for a new object when the box answers a different one, so the digest is re-derived the
  // first time it is read after a swap and never on an unchanged roster.
  let ownRosterFpOf: { roster: typeof deps.cfg.roster; fp: string } | null = null;
  const ownRosterFp = (): string => {
    if (ownRosterFpOf?.roster !== deps.cfg.roster) {
      ownRosterFpOf = { roster: deps.cfg.roster, fp: bodyDigest(generateAccountsSh(deps.cfg.roster)) };
    }
    return ownRosterFpOf.fp;
  };

  // Typed at the producer (`FleetHealth`, shared/api.ts): before this
  // annotation the two returns below were structurally checked against
  // nothing, so a typo like `roster: 'unknowable'` compiled clean — measured
  // directly (Stage 2d Task 4): mutating the local-mode arm's `'unknown'` to
  // `'unknowable'` with NO annotation on this handler left `tsc --noEmit`
  // green; the SAME mutation with the annotation below refuses
  // (`TS2322: Type '"unknowable"' is not assignable to type '"agreed" |
  // "divergent" | "unknown" | undefined'`). Both branches already conformed —
  // this closes the gap between them and the wire contract PWA reads
  // (`pwa/src/lib/api.ts`'s `fleetHealth()`), rather than changing behavior.
  app.get('/api/fleet/health', async (): Promise<FleetHealth> => {
    // Read ONCE, off the watcher, exactly the way `/api/fleet` reads
    // `watcher?.currentPending()` — the mirror's cursor, error tally and
    // recorded-once gap names live in memory ON IT, and no route may re-mint
    // one. `undefined` when this box has no watcher or has not swept yet,
    // which the wire renders as an ABSENT block: absence-permits, and a reader
    // must treat it as `'unknown'`, never as `'ok'` and never as an empty
    // history.
    const lifecycle = watcher?.lifecycleHealth() ?? undefined;
    // The delegation broker's report-only observation health (wave 3, Task 13), from the checkpoint's own intervals. Absent until the
    // lane has run, and on a box with no coordination database: absence reads as UNKNOWN, never as healthy (`FleetHealth.delegation`).
    const delegation = watcher?.currentDelegationHealth() ?? undefined;
    // The ranked held bytes (D-5943), composed by the expiry lane once per pass and read here ONCE. Absent before the
    // lane's first pass: absence reads as UNKNOWN, never as nothing held (`FleetHealth.archivedHeld`).
    const archivedHeld = watcher?.archivedHeld() ?? undefined;
    // The disk alarm's block (D-6615), held by `sweepDisk`. Absent before its first sweep: absence reads as UNKNOWN.
    const disk = watcher?.disk() ?? undefined;
    // The host's PSI and the link's classification by it (#1170). Local mode has no link: it is always up.
    const psi = watcher?.pressure(deps.cfg.fleetMode !== 'remote' || deps.fleetState?.connected === true) ?? undefined;
    // The fleet box's backup health (D-7858), judged now from the last read. Absent before one landed: UNKNOWN.
    const backup = watcher?.backup() ?? undefined;
    // The console's own timers (console speed S1/S2): absent when no recorder is wired, which a reader treats as unknown.
    const perfBlock = deps.perf ? { perf: deps.perf.health(Date.now()) } : {};
    if (deps.cfg.fleetMode === 'remote' && deps.fleetState) {
      // The two stamps: with a coordination database, the inventory's rows —
      // re-measured every minute by `sweepInventory`, superseded rows excluded
      // (design 2026-09-20 §14); without one (tests and scripts that build
      // `Deps` by hand), what this box read at boot (`deps.build`) and what the
      // fleet host said on its last `ready` (`fleetState.build`). `?? null`
      // because `Deps.build` is optional for such callers — an absent stamp
      // and a null one are the same condition, exactly as `/health` treats
      // them. `buildAgreement` decides from whichever pair this is; the pair
      // itself is not on the wire (`FleetHealth.builds` retired in wave 33).
      const builds = deps.coord
        ? inventoryBuilds(deps.coord)
        : { own: deps.build ?? null, fleet: deps.fleetState.build ?? null };
      return {
        mode: 'remote',
        connected: deps.fleetState.connected,
        downSince: deps.fleetState.downSince,
        roster: rosterAgreement(deps.fleetState.rosterFp, ownRosterFp()),
        build: buildAgreement(builds.fleet, builds.own),
        projectPools: poolsEnforcement(deps.fleetState?.ccdVerbs ?? null),
        // D-8382: whether the reboot button can work, said before the tap; a boolean, never the token or the id.
        rebootConfigured: fleetRebootTarget(deps.cfg) !== null,
        ...(lifecycle ? { lifecycle } : {}),
        ...(delegation ? { delegation } : {}),
        ...(archivedHeld ? { archivedHeld } : {}),
        ...(disk ? { disk } : {}),
        ...(psi ? { psi } : {}),
        ...(backup ? { backup } : {}),
        ...perfBlock,
      };
    }
    // Local mode drives ccd on this same box, off this same roster: there is
    // no second copy to disagree with, so the question does not arise. Said as
    // `'unknown'` rather than `'agreed'` on purpose — nothing was compared,
    // and a reader that later learns to show `'agreed'` as a green tick would
    // otherwise be showing one for a check that never ran. The build answer is
    // `'unknown'` for the identical reason, one box down: there is only one
    // build here, and a box cannot be skewed against itself.
    return {
      mode: deps.cfg.fleetMode, connected: true, downSince: null,
      roster: 'unknown', build: 'unknown',
      // Local mode measures its OWN ccd at boot (`readLocalCcdCaps`), so
      // `unknown` here is "not measured yet", never "local mode cannot tell".
      projectPools: poolsEnforcement(deps.fleetState?.ccdVerbs ?? null),
      // BOTH ARMS. Local mode drives ccd on this same box and mirrors the same
      // journal — there is no second box to disagree with, but there is still a
      // journal, and a block that appeared only in remote mode would make the
      // dev box permanently unable to see its own mirror stall.
      ...(lifecycle ? { lifecycle } : {}),
      ...(delegation ? { delegation } : {}),
      ...(archivedHeld ? { archivedHeld } : {}),
      ...(disk ? { disk } : {}),
      ...(psi ? { psi } : {}),
      ...(backup ? { backup } : {}),
      ...perfBlock,
    };
  });

  // Fleet-host reboot: guarded to remote mode with Hetzner creds configured.
  // A fleet host generally carries more than the fleet, so the PWA's confirm
  // dialog names that collateral before this ever fires — stated as the
  // property every box has rather than as the co-tenants of any one box.
  app.post('/api/fleet/reboot', async (req, reply) => {
    if (deps.cfg.fleetMode !== 'remote') return reply.code(409).send({ ok: false, error: 'not-remote' });
    const target = fleetRebootTarget(deps.cfg);
    if (target === null) return reply.code(501).send({ ok: false, error: 'not-configured' });
    try {
      const res = await fetch(`https://api.hetzner.cloud/v1/servers/${target.serverId}/actions/reboot`, {
        method: 'POST',
        headers: { authorization: `Bearer ${target.token}`, 'content-type': 'application/json' },
      });
      if (!res.ok) return reply.code(502).send({ ok: false, error: 'hetzner-error' });
      return reply.code(202).send({ ok: true });
    } catch {
      return reply.code(502).send({ ok: false, error: 'hetzner-error' });
    }
  });

  // D-8382: Overrides in force and the approvals topology, read only (`overridesRead.ts`): no write twin, because every
  // override is placed and lifted at a terminal. Session-gated when armed (not EXEMPT), no box token.
  app.get('/api/fleet/overrides', async () => ({ ok: true, ...await overridesViewNow(deps) }));

  // D-8406: a lane's classes as its own files say them (`laneModels.ts`): each class's model and the catalogue's label,
  // for the session's model picker and the new-session sheet. Read only. Session-gated when armed (not EXEMPT), no box
  // token. A lane the roster does not hold is `not-found` before any file is named, so no path is built from a word
  // the roster never vetted.
  app.get('/api/models/:lane', async (req, reply) => {
    const { lane } = req.params as { lane: string };
    if (!deps.cfg.roster.byId.has(lane)) return refuseRoute(reply, 'not-found');
    reply.header('cache-control', 'no-store');
    const answer: LaneModelsAnswer = { ok: true, lane, models: await readLaneModels(deps.io, lane) };
    return answer;
  });

  // Web Push: the PWA fetches the VAPID public key, then registers its push
  // subscription here. Notifications fire from the FleetWatcher on a new
  // question or a busy→idle finish. 501 when push isn't configured.
  app.get('/api/push/key', async (_req, reply) => {
    if (!deps.push) return reply.code(501).send({ error: 'not-configured' });
    return { key: deps.push.publicKey };
  });
  app.post('/api/push/subscribe', async (req, reply) => {
    if (!deps.push) return reply.code(501).send({ error: 'not-configured' });
    const sub = req.body as { endpoint?: unknown; keys?: unknown };
    if (typeof sub?.endpoint !== 'string' || typeof sub?.keys !== 'object' || sub.keys === null) {
      return reply.code(400).send({ error: 'bad-subscription' });
    }
    await deps.push.subscribe(sub as never);
    return reply.code(201).send({ ok: true });
  });
  app.post('/api/push/unsubscribe', async (req, reply) => {
    const ep = (req.body as { endpoint?: unknown })?.endpoint;
    if (deps.push && typeof ep === 'string') await deps.push.unsubscribe(ep);
    return { ok: true };
  });

  // A phone that was offline (asleep, backgrounded past the SW's leash, or
  // simply off) has no way to learn what it missed — this is the pull side of
  // that gap. `resync: true` when the epoch moved or the client's seq predates
  // the retained ring: the honest answer is "I cannot prove you saw
  // everything", and the client's job is to drop its watermark and trust the
  // fresh fleet snapshot rather than fabricate badges for events it cannot
  // enumerate. 501 when no log is wired (same shape as the push routes above).
  app.get('/api/notifications/catchup', async (req, reply) => {
    if (!deps.notifyLog) return reply.code(501).send({ error: 'not-configured' });
    const q = req.query as { epoch?: string; seq?: string };
    const seq = Number(q.seq);
    // Each event's `title` and `body` came off a session (a pane-parsed ask, a mail subject): masked before they leave
    // (D-5513).
    return (deps.masker ?? SHAPE_ONLY_MASKER).maskDeep(deps.notifyLog.catchUp(q.epoch ?? null, Number.isFinite(seq) ? seq : 0));
  });

  /** `GET /api/accounts`'s `roster`, the browser's fields only (`RosterWire`), over ONE pool-edges snapshot. The lane
   *  routes (`accounts/routes.ts`, accounts plan Task A14) answer the same rows after a switch. */
  const rosterWireOf = (accountEdges: ReturnType<typeof readAccountPoolEdges>): RosterWire[] =>
    deps.cfg.roster.accounts.map((a) => ({
      id: a.id, label: a.label, hue: a.hue, homeAble: a.homeAble, hidden: a.hidden,
      pool: a.pool, ...rosterFactsWireOf(a),
      ...rosterKindOf(a),
      // T7-R2 (D-3076): the RESOLVED membership (central
      // beats declared beats untagged, design §5.6) — `pool` above is the
      // declared carrier alone, and a client that computed its own
      // crossing warning from it would contradict what `POST
      // /api/sessions`/`POST /api/sessions/:id/swap`'s `refusePool`
      // actually decides the moment a central `pool_edges` row exists
      // (`NewSessionSheet.tsx`'s crossing warning, measured live before this field
      // existed). Reads the ONE `accountEdges` snapshot it is handed, not a
      // fresh per-account read.
      resolvedPool: resolvedAccountPool(a.id, a, accountEdges),
    }));

  // Account usage read straight from telemetry (cc-limits), independent of which
  // sessions are running or where they've swapped — so it survives restarts,
  // respawns, and swaps. Ordered by the roster's declaration order.
  app.get('/api/accounts', async (req, reply): Promise<AccountsResponse> => {
    // `no-store` on every answer (accounts plan Task A12): a session reader's carries identities and key hints.
    reply.header('cache-control', 'no-store');
    // Console speed S2: the watcher's last tick of the limits while it is fresh, with its age on the answer; else the read as before.
    const servedLimits = servedFromWatcher(takenAfter(watcher?.currentLimits() ?? null, lastOperatorAct()), Date.now());
    const limits = servedLimits.serve ? servedLimits.value.limits : await readLimits(deps.io, deps.cfg);
    // ONE central-edges read for the WHOLE request (review round 1, Minor 1),
    // exactly the way `shares`/`limits` are each one read for every row below
    // rather than one per account: `deps.coord?.accountPoolEdges()` inside
    // the per-account `.map` used to run N synchronous sqlite reads on a
    // route the PWA polls every 20s, AND risked a TORN VIEW — a
    // `setAccountPools` landing mid-iteration could mix pre- and post-write
    // membership across the same response. `readAccountPoolEdges()` (review
    // round 3, M3) degrades the WHOLE response to the declared-only answer
    // (the pre-account-pools shape) on a throw, never a 500 — this is a READ
    // for display, not `refusePool`'s placement decision (Minor 9's guard,
    // which DOES refuse and warn, because that call IS one).
    const accountEdges = readAccountPoolEdges();
    // Rebuilt per request from `deps.cfg.roster`, not hoisted to module scope:
    // the roster is runtime data read at boot (`~/.ccrc/accounts.json`), so a
    // module-level rank table would be built before any roster exists.
    //
    // The unknown-wrapper fallback is load-bearing and stays: a wrapper the
    // roster does not have — a stale `.cc-limits/<name>.json` from a removed
    // account, a typo'd registry write — sorts LAST rather than disappearing off
    // the screen, and `accounts-route.test.ts` pins exactly that.
    //
    // `order.length`, not the `99` it was written as: 99 was safe by
    // construction while `Wrapper` was a five-member union, and stopped being
    // safe the moment the roster became arbitrary JSON off disk. A 100th
    // account would have TIED with every unknown and fallen through to the
    // alphabetical tie-break below — the roster's declaration order silently
    // abandoned past the hundredth entry. This is the widening quietly dropping
    // a bound the compiler used to guarantee (review round 1, finding 3);
    // `order.length` is exact, is always one past the last real rank, and costs
    // nothing.
    const order = deps.cfg.roster.accounts.map((a) => a.id);
    const rank = (w: string): number => { const i = order.indexOf(w); return i < 0 ? order.length : i; };
    const accounts: AccountUsage[] = Object.entries(limits)
      .map(([wrapper, l]): AccountUsage => ({
        wrapper, five: l.five, seven: l.seven, ts: l.ts,
        fiveResetAt: l.fiveResetAt, sevenResetAt: l.sevenResetAt,
        fiveRolledOver: l.fiveRolledOver, sevenRolledOver: l.sevenRolledOver,
        // Spread, not a plain key: a row whose producer said nothing must reach
        // the wire with the shape it has always had.
        ...(typeof l.fiveWindowMinutes === 'number'
              ? { fiveWindowMinutes: l.fiveWindowMinutes } : {}),
        disabled: l.disabled, authDead: l.authDead,
      }))
      .sort((a, b) => rank(a.wrapper) - rank(b.wrapper) || (a.wrapper < b.wrapper ? -1 : 1));
    // Where a new workspace would land, computed HERE from the same telemetry
    // rather than in the PWA: ccd's `_ws_least_loaded` is the routing rule and
    // this is already the second implementation of it — a third would drift
    // from both. The `+` only displays what this says.
    //
    // `roster` ships every account the box knows, including ones telemetry has
    // never mentioned — `accounts` above is built from `.cc-limits/*.json`, so
    // an account that has never run has no row there at all, and the PWA would
    // otherwise have no way to learn its label or colour. Only the fields a
    // browser can use (`RosterWire`): `exec` and `configDirSuffix` stay
    // server-side. The lane's kind (`provider`, `kind`, `telemetry`, `managed`)
    // is `rosterKindOf`'s one derivation, spread here (D-5517, D-5751).
    const today: AccountsResponse = {
      accounts,
      // THE UNTAGGED FORECAST, said out loud (account pools, spec §5.6): this
      // field answers "where would a new workspace land on a project with no
      // pool tag", which is what it has always meant and is now the only thing
      // it can mean. Per-project placement rides `ProjectRow.placement` on
      // `GET /api/projects`.
      // `edges` threaded through (ruling T7-R3): the ranking forecast now
      // agrees with `refusePool`'s refusal pre-check about which accounts a
      // central tag has moved.
      projected: projectHome(deps.cfg.roster, limits, { state: 'untagged' }, accountEdges),
      roster: rosterWireOf(accountEdges),
      ...(servedLimits.serve ? { ageMs: servedLimits.ageMs } : {}),
    };
    // `lanes` and `connect` for the SESSION verdict only (D-5511, D-5517): a dark gate's reader, and a box token (which
    // an armed gate refuses before this handler), get today's three fields and nothing else (plus `ageMs`
    // when the limits were served from the watcher). The lane states are read
    // only here, so no other `readLimits` caller pays for them.
    const auth = sessionAuth(req);
    if (!deps.cfg.authEnabled || !auth.allow || auth.reason !== 'session') return today;
    const lanes = lanesWire(today.roster, limits, await readLaneStates(deps.io, deps.cfg),
      deps.masker ?? SHAPE_ONLY_MASKER, Date.now());
    // The in-flight sign-in (A21, D-7793), from the server's memory: `mine` only for the session that started it.
    const sessionToken = parseCookies(req.headers.cookie).get(SESSION_COOKIE);
    const viewer = sessionToken === undefined || sessionToken === '' ? null : sessionIdHash(sessionToken);
    for (const [id, lane] of Object.entries(lanes)) {
      const attempt = authAttempts.wireOf(id, viewer);
      if (attempt !== undefined) lane.authAttempt = attempt;
    }
    const connect = accountsConnect({
      ccdVerbs: deps.fleetState?.ccdVerbs ?? null, origin: accountOriginClass(deps.cfg.origin),
      stepUpFreshUntil: stepUp.stepUpFreshUntil(req),
    });
    return { ...today, lanes, connect };
  });

  // D-5995: a broadcast is masked and serialized ONCE, and that text handed to every socket: the bus hands each
  // listener the same object, which keys the cache. It is masked again only once the masker's keys or rows have
  // changed (`version`), so a later socket's cold frame is never one masked under fewer keys.
  const frameCache = new WeakMap<object, { v: number; json: string }>();
  const maskedFrame = (key: object, frame: (mk: SecretMasker) => FleetMsg): string => {
    const mk = deps.masker ?? SHAPE_ONLY_MASKER;
    const v = mk.version;
    const hit = frameCache.get(key);
    if (hit !== undefined && hit.v === v) return hit.json;
    const json = JSON.stringify(frame(mk));
    frameCache.set(key, { v, json });
    return json;
  };
  // Programme ledgers (plan PL4): what waits on the operator, built ONCE per change and handed to every socket, so a broadcast is
  // masked and serialized once (`maskedFrame` keys on the object). Every emit drops it; a new socket always builds afresh, so
  // a label that moves with the clock (the stale one) is current at connect.
  // The coordinator's presence for an item's stale label, built ONCE and handed to both lanes' routes and the frame (review 1335
  // F4): the watcher's last fleet frame and its registry ids, so an id the registry lists but the frame lacks is a doubt.
  const presenceOf = (id: string) => coordinatorPresenceIn(watcher?.currentFleet() ?? null, watcher?.currentRegistryIds() ?? null, id);
  // The live signal for an ask (Overlord W1), once for the ledger routes and the frame: no watcher answers `unmeasured`.
  const liveAsk = (childId: string) => (watcher === undefined ? { kind: 'unmeasured' as const } : watcher.liveAskKey(childId));
  let waitingBuilt: WaitingView | null = null;
  // A build that threw stands until the next cache drop, so the sockets of one change share ONE attempt and one failure
  // (review 1336 F4), and the warning is said once per distinct error, not once per socket per fleet emit.
  let waitingFailed = false;
  let waitingWarned: string | null = null;
  const dropWaiting = (): void => { waitingBuilt = null; waitingFailed = false; };
  // A ledger write drops it, and so does a fleet emit: presence and the clock move the stale label with no ledger write (F3).
  bus.on('waiting', dropWaiting);
  bus.on('fleet', dropWaiting);
  const waitingNow = (fresh: boolean): WaitingView | null => {
    if (!deps.coord) return null;
    if (fresh) dropWaiting();
    if (waitingFailed) return null;
    try {
      waitingBuilt ??= waitingViewOf(deps.coord, Date.now(), presenceOf, liveAsk, (p, slot) => readOperatorSecretMeta(deps.cfg.ccrcDir, p, slot));
      waitingWarned = null;
      return waitingBuilt;
    } catch (err) {
      // A row this box cannot read (a corrupt JSON column) sends no frame; the read route says the same in its own answer.
      // A parse error can quote a session-written column, so the line goes through the masker like every other egress.
      waitingFailed = true;
      const line = (deps.masker ?? SHAPE_ONLY_MASKER).maskText(`ccrc-server: waiting frame not built: ${err instanceof Error ? err.message : String(err)}`);
      if (line !== waitingWarned) console.warn(line);
      waitingWarned = line;
      return null;
    }
  };
  app.get('/ws/fleet', { websocket: true }, (socket) => {
    // The dormant protocol handshake (Rider E): sent SYNCHRONOUSLY, before the
    // awaited assembleFleet below, so it is always the first frame a client
    // sees — the one thing a stale client needs to learn before anything else
    // arrives. Every already-deployed PWA drops an unknown frame type
    // silently (fleet.ts), so this costs nothing while FLEET_PROTO_MIN stays
    // at FLEET_PROTO; it only bites the day MIN is raised on purpose.
    socket.send(JSON.stringify({ type: 'hello', proto: FLEET_PROTO, min: FLEET_PROTO_MIN } satisfies FleetMsg));
    // F13: the close listener before the timer, and the timer unref'd, as the session beat does.
    socket.on('close', () => { clearInterval(beat); });
    const beat = setInterval(() => socket.send(JSON.stringify({ type: 'beat', at: Date.now() } satisfies FleetMsg)), BEAT_MS).unref();
    // D-5995: the session-derived frames (fleet, notice, runs, coord) are masked before they are serialized, once per
    // broadcast (`maskedFrame`); a fleet row's server-built identity fields are kept as they are (`maskFleetFrame`).
    const sendFleet = (sessions: FleetSession[]) =>
      socket.send(maskedFrame(sessions, (mk) => maskFleetFrame(mk, { type: 'fleet', sessions } satisfies FleetMsg)));
    // THE COLD FRAME IS THE WATCHER'S LAST BROADCAST once there is one
    // (`currentFleet`), less any landing past its window (`dropStaleLandings`,
    // D-7481), and a snapshot is assembled only before it. The watcher
    // re-emits only on change (`lastJson`), so a cold frame ASSEMBLED apart
    // from that broadcast would never be corrected: one assembled from watcher
    // state captured at connect could land AFTER a newer broadcast and replace
    // it, and one assembled off a registry listing that failed once sent
    // `fleet: []` to a fleet that was there. The one difference the cold frame
    // may carry is the landings it drops. Those are past their window: the
    // next listable tick assembles without them and re-emits, and until then
    // the PWA's `landingOf` hides them too (review 1226, F1).
    // Before the first broadcast the snapshot is all there is, and
    // `broadcastSeen` still keeps it from landing on a broadcast that beat it:
    // anything newer it did read differs from `lastJson`, so the next tick
    // broadcasts that anyway.
    let broadcastSeen = false;
    const onFleet = (sessions: FleetSession[]) => {
      broadcastSeen = true;
      sendFleet(sessions);
    };
    const onNotice = (n: Notice) => socket.send(maskedFrame(n, (mk) => mk.maskDeep({ type: 'notice', ...n } satisfies FleetMsg)));
    // D-7334: the frame carries the stall watch's quiet time, as the watcher's last runs frame read it (`emitRuns`, whose
    // byte-equality guard keys on it, so a Settings change re-emits). Absent before that first frame.
    const onRuns = (runs: RunSummary[]) => {
      const stallQuietMs = watcher?.currentStallQuietMs() ?? null;
      socket.send(maskedFrame(runs, (mk) => mk.maskDeep(
        { type: 'runs', runs, ...(stallQuietMs === null ? {} : { stallQuietMs }) } satisfies FleetMsg)));
    };
    const onCoord = (coord: CoordStatus) =>
      socket.send(maskedFrame(coord, (mk) => mk.maskDeep({ type: 'coord', coord } satisfies FleetMsg)));
    const onPools = (pools: ProjectPoolsWire) =>
      socket.send(JSON.stringify({ type: 'pools', pools } satisfies FleetMsg));
    // Delegation broker wave 4: masked like the session-derived frames (a display name is the session's own text); `null` withdraws it.
    const onDelegation = (delegation: DelegationProjectionWire | null) =>
      socket.send(delegation === null
        ? JSON.stringify({ type: 'delegation', delegation: null } satisfies FleetMsg)   // nothing to mask; the cache keys on an object
        : maskedFrame(delegation, (mk) => mk.maskDeep({ type: 'delegation', delegation } satisfies FleetMsg)));
    // Programme ledgers (plan PL4): masked like the session-derived frames (an item's text is a session's own). Additive, no
    // `FLEET_PROTO` bump. Sent on connect (below) and on every `bus 'waiting'`.
    // The last frame THIS socket was sent, masked: a fleet emit re-sends only when the bytes changed (as the runs frame does),
    // so a label the clock or a coordinator's presence moved reaches a connected tab with no timer and no push (review 1335 F3).
    let lastWaitingJson: string | null = null;
    const onWaiting = (fresh: boolean, onlyIfChanged: boolean) => {
      const waiting = waitingNow(fresh);
      if (waiting === null) return;
      const json = maskedFrame(waiting, (mk) => mk.maskDeep({ type: 'waiting', waiting } satisfies FleetMsg));
      if (onlyIfChanged && json === lastWaitingJson) return;
      lastWaitingJson = json;
      socket.send(json);
    };
    const onWaitingEvent = () => onWaiting(false, false);
    const onFleetWaiting = () => onWaiting(false, true);
    // §1.6's census. NO COLD START, deliberately: the sweep's own byte-equality
    // guard re-broadcasts to every connected client the next time the census
    // changes, and there is no `currentDivergences()` to serve — a fabricated
    // empty census on connect would claim a measurement this process may not
    // have taken yet, which is exactly the rule `onCoord`'s own `null` follows
    // two lines below.
    const onDivergence = (divergences: Divergence[]) =>
      socket.send(JSON.stringify({ type: 'divergence', divergences } satisfies FleetMsg));
    // The `runs` cold start is chained AFTER `fleet`'s own, not fired
    // alongside it: `fleet` is itself async (`assembleFleet` awaits tmux/IO),
    // while a `coord.runs()` read is synchronous, so firing both
    // independently would race — and often WIN, sending `runs` before
    // `fleet` ever resolves. Chaining pins the wire order every client (and
    // `fleetws.test.ts`) can rely on: hello, fleet, runs — or hello, runs when
    // the cold read could not list the registry, which sends no `fleet` frame.
    const broadcast = watcher?.currentFleet() ?? null;
    // `null` means the registry could not be listed (spec §2.3). This socket then gets NO cold `fleet` frame: an
    // assembled `[]` would tell it every session had gone, and the `fleet` frame has no stale marker to say
    // otherwise (this wave adds no wire field). The next broadcast reaches it as it reaches any connected client,
    // and the `runs` frame below is still sent.
    let cold: Promise<FleetSession[] | null>;
    if (broadcast !== null) {
      cold = Promise.resolve(dropStaleLandings(broadcast, Date.now()));
    } else {
      // [registry-refused:stale]
      cold = readRegistryMeasured(deps.io, deps.cfg).then((reg) => (reg.listed
        ? assembleFleet(deps.io, deps.cfg, deps.tmux, liveStateReaderOver(deps.io), fleetNow(), {
          pendingDialogs: watcher?.currentPending(), statuslines: watcher?.currentStatuslines(),
          taskProgress: watcher?.currentTaskProgress(), prStates: watcher?.currentPrStates(),
          hookStates: watcher?.currentHookStates(), records: reg.records, coord: deps.coord,
          usageReadings: watcher?.currentUsage(), headBranches: watcher?.currentHeadBranches(), landings: watcher?.currentLandings(), providerRetries: watcher?.currentProviderRetries(),
          generationHeadroom: watcher?.currentGenerationHeadroom(),
        })
        : null));
    }
    void cold.then((sessions) => {
      if (sessions !== null && !broadcastSeen) sendFleet(sessions);
      // Cold start for THIS socket, same reasoning as the `fleet` push just
      // above: the `runs` frame is only emitted ON CHANGE (`FleetWatcher.
      // emitRuns`'s own byte-equality guard), so a client connecting into a
      // quiet fleet would otherwise see no runs until one moved. No `coord`
      // -> no frame at all, same as every other coord-gated surface here.
      //
      // GUARDED (review finding 1): `coord.runs()` is a synchronous
      // `node:sqlite` read, and this `.then()` callback has no `.catch`
      // anywhere on its chain — an unguarded throw here (a full disk, a
      // second connection holding coord.db's write lock) becomes an
      // unhandled promise rejection and kills the server for every socket,
      // not just the one client connecting. Skipping the cold-start `runs`
      // frame is the honest degrade: the socket still gets `hello`/`fleet`,
      // and the next real transition's `FleetWatcher.emitRuns` broadcast
      // reaches it exactly as it would any other already-connected client.
      if (deps.coord) {
        try {
          const read = deps.coord.runs();
          // D-2545: SKIP THE FRAME, same degrade as the throw arm below and for
          // the same stated reason. A refusal here is not an empty fleet — an
          // empty `runs` frame would tell this client every run had closed —
          // so nothing is sent and the next successful broadcast reaches this
          // socket exactly as it would any other already-connected client.
          if (!read.ok) {
            console.warn(`ccrc-server: /ws/fleet cold-start runs() refused (${read.detail}) — no runs frame for this socket`);
          } else {
            // ARCH-61 (#796): `childIds` against the fleet this socket's frame carries; with no listable registry there is
            // no reading of the sessions to decide against, so the frame goes without it (absence permits).
            // D-7334: each run's last move, in one read for the frame (`withLastMoves`); a failed read leaves the field off.
            const summaries = withLastMoves(deps.coord, read.runs.map(toRunSummary), (d) => console.warn(`ccrc-server: /ws/fleet cold-start could not read the runs' last moves (${d}) — lastMoveAt absent`));
            const withIds = sessions === null ? summaries : withChildIds(deps.coord, summaries, incarnationsOfSessions(deps.coord, sessions), (c, d) => console.warn(`ccrc-server: /ws/fleet cold-start could not read the series of ${c} (${d}) — childIds absent for its runs`));
            // D-8071: the stuck verdict's fields, from the watcher's one reader (`withVerdicts`); no watcher or an empty reader stamps nothing.
            // D-8285: and the worker heartbeat, from the stall sweep's board (`withWorkerSeen`), on the same terms.
            onRuns(watcher === undefined ? withIds : withWorkerSeen(watcher.workerSeen, withVerdicts(watcher.runVerdicts, withIds)));
          }
        }
        catch (err) {
          console.warn(`ccrc-server: /ws/fleet cold-start runs() failed (${err instanceof Error ? err.message : String(err)})`);
        }
      }
      // Chained after `runs` inside this SAME `.then`, for the reason above:
      // the wire order every client and `fleetws.test.ts` rely on is hello,
      // fleet, runs, coord. Unlike `runs` this needs no `try` — it is a field
      // read off the watcher, no `node:sqlite` anywhere — and no `deps.coord`
      // gate either: a pause is a fleet-host file, and a box with no
      // coordination database still has one.
      //
      // A `null` current value sends NOTHING. That is the whole rule: this
      // process has never measured, and a fabricated `clear` here would render
      // "running" for a state nobody has looked at (Build 4, spec §4.2).
      const coordNow = watcher?.currentCoord();
      if (coordNow) onCoord(coordNow);
      // Chained AFTER `coord`, so the wire order is hello, fleet, runs, coord,
      // pools. A `null` current value sends NOTHING, `coord`'s rule verbatim:
      // this process has never measured, and an invented empty map would tell
      // the phone that nothing on the fleet is tagged.
      const poolsNow = watcher?.currentPools();
      if (poolsNow) onPools(poolsNow);
      // Chained after `pools`: hello, fleet, runs, coord, pools, delegation; a null value sends NOTHING, `coord`'s rule.
      const delegationNow = watcher?.currentDelegation();
      if (delegationNow) onDelegation(delegationNow);
      // Chained after `delegation`: the operator's waiting list, whole; nothing on a box with no coordination database.
      onWaiting(true, false);
    });
    bus.on('fleet', onFleet);
    bus.on('notice', onNotice);
    bus.on('runs', onRuns);
    bus.on('coord', onCoord);
    bus.on('divergence', onDivergence);
    bus.on('pools', onPools);
    bus.on('delegation', onDelegation);
    bus.on('waiting', onWaitingEvent);
    bus.on('fleet', onFleetWaiting);
    socket.on('close', () => {
      bus.off('fleet', onFleet);
      bus.off('notice', onNotice);
      bus.off('runs', onRuns);
      bus.off('coord', onCoord);
      bus.off('divergence', onDivergence);
      bus.off('pools', onPools);
      bus.off('delegation', onDelegation);
      bus.off('waiting', onWaitingEvent);
      bus.off('fleet', onFleetWaiting);
    });
  });

  // Swap-notice ingestion: ccd's ~/.cc-sessions/notify.sh hook POSTs here.
  // Every notice fans out fleet-wide; a `cc swap:` message also targets the
  // moved session's stream so its chat surfaces the account change inline; and
  // a model-class line carrying `push: true` (the models advance step's,
  // `notify.sh --push`) also goes to the operator's phone.
  //
  // AUTHENTICATED SINCE BUILD 7 (operator ruling, spec:150-155). This was the
  // one box->server ingress carrying zero identity while the server
  // regex-routed its body INTO a session's chat stream. FAIL-SHUT since the
  // box-token lifecycle (spec 4.3): the one-deploy-generation `legacy`
  // tolerance and the `unconfigured` pass-through are both gone, so every
  // verdict but `'ok'` is a 401 here exactly as on every other box-token lane.
  app.post('/api/notify', async (req, reply) => {
    const verdict = checkMailToken(deps.mailToken ?? null, req.headers[MAIL_TOKEN_HEADER], 'POST /api/notify');
    if (verdict === 'legacy' || verdict === 'unconfigured') {
      // Logged for the same reason the wrong-token arm below is: three silent
      // layers (notify.sh's `|| true`, ccd's `/dev/null`, `logger: false`) sit
      // between this refusal and any operator.
      console.warn(verdict === 'legacy'
        ? 'ccrc-server: /api/notify refused a request with NO box token (401) — the fleet box\'s ' +
          'notify.sh has no token file to read'
        : 'ccrc-server: /api/notify refused a request: this server holds no box token (401)');
      return reply.code(401).send({ ok: false, error: 'unauthenticated' });
    }
    if (verdict === 'bad') {
      // `Fastify({ logger: false })` (above) means a bare 401 leaves NOTHING
      // in the journal — three silent layers stack on top of it too
      // (notify.sh's own `|| true`, and ccd invoking it with its output
      // redirected to `/dev/null`), so this line is the only place a wrong
      // token — a stray trailing space, a stale copy after a rotation — ever
      // becomes visible to an operator, the same way `legacy` and
      // `unconfigured` already are above (they refuse too). Never logs the presented value: that would put the secret
      // (or a caller's guess at it) in a log file readable by anyone who can
      // read the log.
      console.warn('ccrc-server: /api/notify refused a request with the WRONG box token (401) — ' +
        'run ccrc doctor on both boxes (its box-token line), and ccrc token probe --file ~/.cc-secrets/ccrc-mail.token on the fleet box ' +
        '(add --url <server> on a box with no ~/.ccrc/agent.env)');
      return reply.code(401).send({ ok: false, error: 'unauthenticated' });
    }
    const body = (req.body ?? {}) as { message?: unknown; push?: unknown };
    if (typeof body.message !== 'string') {
      return reply.code(400).send({ ok: false, error: 'bad-request' });
    }
    const message = body.message;
    noticeBanner({ bus }, message);
    // Auto-advance spec §2.3 steps 5 and 6 (plan W2 Task 12): a class that
    // moved, or was held back, reaches the PHONE too - the banner alone reaches
    // only an open console. Exactly `true`, never a truthy string, and behind
    // the same box-token gate as the banner above.
    //
    // WHETHER IT MAY IS NOT DECIDED HERE: `modelsPushDecision` (shared/models.mjs,
    // pure) answers pushable or refused-with-a-reason, from the message and the
    // roster this server holds at this request, and this route only applies the
    // answer. The box token proves "a process on the fleet box" and no more
    // (notify.sh's own header), so only a model-class line of a codex-kind lane
    // is pushable (D-5211). THE LANE MUST BE codex-kind IN THE ROSTER THIS
    // SERVER HOLDS, not only in the one the advance step read: the step gates
    // on `~/.ccrc/accounts.json` on the box it runs on, and this route on
    // `deps.cfg.roster`. In local mode that is one box, and one file while the
    // server reads its default path (`CCRC_HOME` and `CCRC_ACCOUNTS` can move
    // it), though the roster in memory can still lag the file (below). In
    // remote mode they are two rosters on two boxes, which the server compares
    // only by a digest of accounts.sh, and that digest does not carry a lane's
    // `exec.kind`, so the two can differ there and still read as agreed. The
    // refusal names the lane and says what to fix in this server's own mode.
    //
    // WHAT TO FIX, BY MODE. This route reads `deps.cfg.roster` at each request
    // and keeps no copy of its own. `cfg.roster` itself is read once, from this
    // box's accounts.json, by `loadRoster` in `loadConfig` (config.ts), and
    // nothing watches the file. After that only `reloadRoster` changes it. Its
    // one caller is the reload hook of index.ts's `reconcilingAccountOps`
    // wrapper, whose answers arrive from two places: the egress masker's re-key
    // (a `roster` sub, run only while the masker holds rows of an older
    // box-token generation, that is after a rotation), and the divergence
    // reconcile (remote mode only, run when the fleet's `rosterFp` differs from
    // the digest of the accounts.sh this server's roster generates). No route
    // drives an account verb yet: deps.ts names the account routes as the
    // wrapper's consumers, and none exists. So nothing re-reads the roster
    // because a lane's `exec.kind` alone differs: the divergence reconcile's
    // digest does not carry `exec.kind`, the re-key runs only after a box-token
    // rotation, and no account route drives a verb. When a roster answer does
    // land, `reloadRoster` takes it only if its fleet identity is the one the
    // server knows and its roster parses; it then replaces `cfg.roster` when the
    // answer differs from the roster in memory and, in remote mode, rewrites
    // this box's copy from it too. So the fix that works, in both modes, is
    // made in THIS box's accounts.json, then a restart. A codex row needs
    // its whole exec block, not `exec.kind` alone (`parseRoster` in
    // shared/roster.ts requires `provider` "openai", `authDir` and two ports of
    // its own), and a roster with an incomplete one stops the server at start,
    // since index.ts runs `loadConfig` at module top level, uncaught. In LOCAL
    // mode this box's accounts.json is the box's own. In REMOTE mode it is a
    // copy of the fleet box's roster, which the next roster answer from the
    // fleet box that differs from memory replaces wholesale (`reloadRoster`
    // writes the answer's whole roster over it), so the remedy is to copy the
    // fleet box's whole accounts.json over it: a copy of the lane's row alone can
    // still stop the restart, as a second row with the same id, or a port the
    // fleet box has since given another lane.
    //
    // What a pushable line can carry is stated in the policy's docstring: up to
    // 120 characters of printable ASCII in a failure line's reason slot, and
    // URL-shaped model ids. That residual is accepted (D-5211), and a models
    // push records no feed entry and has no per-(lane, class) rate cap. A line
    // over the cap (a failure line with long model ids) is refused too, by
    // design: it gets the banner, and the log line says that and why, with the
    // cap written from MODELS_PUSH_MAX. The message itself is never logged: it
    // is free text from a process we do not trust.
    //
    // THE PUSH IS THE NOTICE FUNNEL'S (ARCH-59, #794): `notifyPushOnly` (notice.ts) sends it, so no `PushService.notify`
    // call is left in this file (the census in notify-push.test.ts counts the callers). It is the push-only entry, not
    // `notify()`: D-5211 rules a feed record out for a models push, and no `NotifyEvent` kind fits a model-class line
    // (a new kind widens shared/api.ts's union and the PWA's per-kind tables, an existing one misfiles it). The banner's
    // bus frames are the funnel's too (`noticeBanner`): a transient channel read by the open sockets, not a record.
    //
    // The decision is made whether or not a push service exists: no VAPID keys
    // is delivery configuration, not a way around the policy. With none,
    // `deps.push` is undefined and nothing is sent. The response never waits
    // for the send, and a send that rejects (a subscription store that cannot
    // be written) is logged by the funnel rather than left unhandled: the banner has already
    // gone out. The tag is the decision's (per lane and class, D-5212).
    if (body.push === true) {
      const decision = modelsPushDecision(message, deps.cfg.roster.byId);
      if (decision.verdict === 'refused') {
        // Per reason, what to do or what to expect; never the message.
        const detail = 'lane' in decision
          ? `: the server box's roster row for lane ${decision.lane} must exist and carry exec.kind "codex" or telemetry "anthropic" `
            + '(the server decides from the roster it holds)'
            + (deps.cfg.fleetMode === 'remote'
              ? '; copy the fleet box\'s whole accounts.json over this server box\'s accounts.json, '
                + 'and restart the server: this server box\'s file is a copy of the fleet box\'s roster, and a later '
                + 'roster answer from the fleet box replaces it'
              : '; if the lane is meant to be a codex lane, its row in this box\'s accounts.json needs a complete codex '
                + 'exec block, not exec.kind alone (exec.provider "openai", exec.authDir, and two ports of its own, '
                + 'exec.proxyPort and exec.litellmPort), and the server refuses a roster with an incomplete one at '
                + 'start: fix the row, and restart the server; if it is meant to be an Anthropic lane, its row in this '
                + 'box\'s accounts.json needs telemetry "anthropic", and no codex exec block: fix the row, and restart '
                + 'the server')
          : decision.reason === 'over-cap'
            ? `: the line is longer than the push cap of ${MODELS_PUSH_MAX} characters; a failure line with long model `
              + 'ids is refused this way by design, and the banner carries it'
            : '';
        console.warn('ccrc-server: /api/notify: push:true on a notice that is not a model-class line of a codex-kind '
          + `or Anthropic lane (${decision.reason})${detail}; the banner went out, the phone push did not`);
      } else {
        notifyPushOnly(deps, { title: 'Model classes', body: message, tag: decision.tag, url: '/accounts' },
          'ccrc-server: /api/notify: the push did not go out');
      }
    }
    return { ok: true };
  });

  // `sendDeps`/`askDeps` are built HERE, ahead of `registerCoordRoutes`
  // below, rather than beside the `/api/sessions/:id/{prompt,dialog,ask}`
  // routes further down this file (where they used to live) — Task 9's
  // `POST /api/questions/ask-<n>/rule` (`coord/routes.ts`, the parent's answer) must serialize through
  // this SAME `askDeps`/`queue`, not a second one it builds for itself, so
  // both routes agree on the one per-session lock. `knownId` stays where it
  // was: nothing here depends on it.
  // `maskDraft`: the 409's `draft` reached the client masked, so "Send it" may claim the box in its masked form (D-5995).
  const sendDeps: SendDeps = { tmux: deps.tmux, queue: deps.queue, maskDraft: (t) => (deps.masker ?? SHAPE_ONLY_MASKER).maskText(t) };
  // Same queue/tmux as sendDeps — answerAsk and sendPrompt/answerDialog must
  // serialize through the ONE per-session lock, not independent ones.
  const askDeps: AskDeps = {
    ...sendDeps,
    // C0.3: one session's own row, not the whole registry — see
    // `registry.ts`'s `readSessionRecord`.
    readAsk: async (id: string) => {
      const read = await readSessionRecord(deps.io, deps.cfg, id);
      switch (read.kind) {
        case 'found': break;
        case 'absent': case 'unmeasurable': case 'unlistable': return null;
        // Masked on both of its paths (spec §2.3): `knownId` refuses a
        // non-registry id on `POST /api/questions/session-<id>/answer` (the
        // operator's ask, since W7 C7p retired `/api/sessions/:id/ask`), and on
        // `POST /api/questions/ask-<n>/rule` `freshAskAt`'s own `bad-id` answers
        // `child-unmeasurable` before `answerAsk` reaches this read. `null`,
        // the safe word, all the same.
        case 'bad-id': return null;
        default: {
          const _x: never = read;
          return _x;
        }
      }
      // Display/connectivity — DEGRADE-AND-HEAL: an unmeasured uuid would
      // look up hookstate under a value that matches no real file, reading
      // as "no ask" rather than "we don't know" — null here is the honest
      // answer and this route is polled, so it heals on the next read.
      const identity = measuredIdentity(read.record);
      if (identity === null) return null;
      const hs = await readHookState(deps.io, deps.cfg.registryDir, id, identity.uuid, Date.now());
      return hs === null ? null : { ask: hs.ask, state: hs.state };
    },
  };

  // `freshAskAt` (D-2170's fail-shut re-measurement `takeAskForAnswer`'s CAS
  // is checked against) is `registry.ts`'s export, fix round 1 finding 2, so a
  // security-relevant fail-shut guard has no second copy that could silently
  // drift. Since W3 Q3f (D-7030) both answer paths read it in one file,
  // `coord/questions.ts` (the operator's core and the claimant's). See
  // `registry.ts`'s own doc comment on it for the full reasoning, and
  // `coord/questions.ts`'s operator ask ladder (Task 12, D-2171) for why a lost
  // CAS never refuses the operator regardless of which unmeasurable arm fired.

  // Build 7 coordination: mail ingress + ack (this build) and run routes
  // (Task 9) — registered from their own module because six-plus routes
  // sharing one token+attribution gate inline here would be a second copy of
  // that gate. 501 `{ok:false,error:'not-configured'}` without `deps.coord`,
  // the same shape as the push routes and `/api/notifications/catchup` above.
  // The 4th argument serves the EXEMPT-BUT-AUTHENTICATED coordination GETs:
  // each handler accepts either the box token from a cookieless fleet caller or
  // a live PWA session. The session half can only be decided here, where
  // `authStore` lives (the class began with `GET /api/runs`, D-149).
  //
  // The 5th argument (Task 9) is `askDeps`, ONE PER SERVER, so `answerAsk`
  // reached from `POST /api/questions/ask-<n>/rule` serializes through the exact
  // same `KeyedQueue` as `/api/sessions/:id/{prompt,dialog,ask}` below —
  // independent queues would let a parent's pre-emption race a child's own
  // in-flight prompt against the identical tmux pane.
  //
  // The 6th argument (Task 10) is this function's own `watcher` parameter,
  // passed straight through. Since W3 Q3f (D-7030) the decline drops the
  // in-memory hold and fires the deferred push through the watcher's own
  // `Questions` instance (the 8th argument, `watcher.questions`) and the doors
  // sink the watcher gave it, the moment a parent declines, rather than making
  // the operator wait out the rest of the grace window. `Deps` deliberately does
  // not carry the watcher (this function's own third argument), so there is
  // no second place this wiring could come from.
  //
  // It answers with its handle (workspace lifecycle §5.2): the coordination serialiser with the operator abandon inside
  // it, which the archive door below runs its `{programme:'end'}` on.
  // D-7026: this server's ONE owner of question state, the watcher's own when it is given one (`index.ts` hands it
  // one, so production has exactly one instance), and its own otherwise; never module scope.
  const questions: Questions = watcher?.questions // its own instance writes an ask's push outbox row (Overlord W1)
    ?? createQuestions(deps, { heldFor, outbox: questionOutboxOf(deps, () => questions) });
  // W3 Q3f (D-7030): what the operator's core reads (`questions.answer`), built ONCE and handed to the family's
  // `POST /api/questions/:id/answer` in `coord/routes.ts` (the old operator doors that read it too were retired in W7
  // C7p, D-7194): the presses over this server's `askDeps` and `sendDeps`, the answered frame's emit, and the child's
  // hookstate as the watcher last read it. `coord`, `io` and `cfg` are read at the call, as the old doors read them. The
  // emit and `knownId` are declared below, beside the session routes, so both are read lazily, at a request.
  const operatorDoorDeps: OperatorDoorDeps = {
    get coord() { return deps.coord; }, get io() { return deps.io; }, get cfg() { return deps.cfg; }, notice,
    pressAsk: (id, key, optionIndexes) => answerAsk(askDeps, id, key, optionIndexes),
    pressDialog: (id, dialogId, optionIndex) => answerDialog(sendDeps, id, dialogId, optionIndex),
    pressDialogText: (id, dialogId, optionIndex, text) => answerDialogText(sendDeps, id, dialogId, optionIndex, text),
    pressDialogMulti: (id, dialogId, optionIndexes) => answerDialogMulti(sendDeps, id, dialogId, optionIndexes),
    answered: (id, route, res) => answeredFrame(id, route, res),
    hookStateOf: (id) => watcher?.currentHookStates().get(id) ?? null,
  };
  const operatorDoors = (): OperatorDoorWiring => ({ knownId, answerDeps: operatorDoorDeps, gate: accountGate });
  const coordRoutes = registerCoordRoutes(app, deps, bus, sessionAuth, askDeps, watcher, notice, questions, operatorDoors, presenceOf);
  // The dead-coordinator lane (workspace lifecycle §5.4) ends a programme only on this same serialiser: the watcher is
  // handed the sweep's abandon here, and has no other way to close a run. Called optionally: a test's stand-in watcher
  // (a structural double, not a `FleetWatcher`) carries no such method, and has no lane to hand it to.
  watcher?.useCoordSerialiser?.(coordRoutes);
  // The stop-done lane (D-5370) stops a finished run's worker on the same serialiser, so a dispatch opening a run onto
  // it cannot fall between the lane's store read and its `ccd stop`. Optional for the same stand-in watcher's reason.
  watcher?.useStopDoneSerialiser?.(coordRoutes);
  // The plan verbs (Linear hierarchy design §4.3, D-8181) in a file of their own, after `registerCoordRoutes` so their writes take
  // its handle's `serial`: one mutex holds a plan write and a run's open apart. The follow-up verb's own-epic check reads the
  // caller's open run (the binding's one view, `bindingsOf(...).worker()`, ARCH-42), and that run's ticket's epic, from the
  // plan port.
  // Overlord W1 other lanes (H10): one reads instance for the plan doors and the Linear proxy's writes. With no store the
  // designation reads unmeasured, so only a caller whose launch profile reads overlord or cannot be read is refused.
  const otherLaneReads = otherLaneReadsOf({ coord: deps.coord ?? { designationRead: () => ({ kind: 'unmeasured', why: 'no coordination store' }) }, io: deps.io, cfg: deps.cfg });
  registerPlanRoutes(app, {
    coord: deps.coord, plan: deps.plan, serial: coordRoutes.serial, mailToken: () => deps.mailToken ?? null,
    attribute: (id, uuid) => attributionVerdict(deps.io, deps.cfg, id, uuid, 'byUuid'), otherLaneReads,
    sessionAuth, authEnabled: deps.cfg.authEnabled, readLinearStore: () => readLinearStore(deps.cfg.ccrcDir),
    runOfSession: (id) => {
      const open = deps.coord?.bindingsOf(id).worker();
      const run = open?.ok === true ? open.siblings[0] : undefined;
      return run === undefined ? null : { program: run.program, epicId: deps.plan?.epicOfRun(run.id) ?? null };
    },
    now: () => Date.now(), privateTrackerKeys: deps.cfg.privateTrackerKeys, presenceOf, runVerdicts: watcher?.runVerdicts,
    inboundRecheck: (row) => deps.driftPass?.recheckInbound(row) ?? Promise.resolve({ kind: 'unmeasured', word: null }),
    migration: deps.linearMigration ?? undefined,
  });

  // The per-project hierarchy settings (D-8181), in a file of their own, on the same mutex as the plan writes.
  registerHierarchyRoutes(app, {
    plan: deps.plan, serial: coordRoutes.serial, presenceOf, by: (req) => pwaDec(req)?.actor ?? deviceActor(sessionAuth(req).device),
    itemOf: (id) => deps.coord?.itemById(id) ?? null, checkInitiatives: async (w) => deps.planSync?.checkInitiatives(w) ?? false,
    driftAct: (i, a, b, slots) => deps.driftPass?.act(i, a, b, slots) ?? { ok: false, word: 'unavailable' },
    migration: deps.linearMigration ?? undefined, readLinearStore: () => readLinearStore(deps.cfg.ccrcDir),
  });
  // The Linear migration lane's rollout step (D-9221) acts on the coordination serialiser, bound late like the other lanes.
  deps.linearMigration?.useSerial(coordRoutes.serial);

  // The update control plane (design 2026-09-20 §12, update-management W2),
  // registered from its own file — which is why `auth-gate.test.ts`'s `ROUTES`
  // and `box-token-census.test.ts`'s lane sources both read `update/routes.ts` by
  // name. `sessionAuth` for its one dual-credential read; `watcher` so a read
  // that finds no row for this box yet measures once instead of answering an
  // empty node list.
  registerUpdateRoutes(app, deps, sessionAuth, watcher);

  // The box-token lifecycle's claim door and "Rotate now" (spec 4.6), registered
  // from their own file — the fourth that `auth-gate.test.ts`'s `ROUTES` and
  // `box-token-census.test.ts`'s lane sources read by name. `deps.tokenDriver`
  // is read at request time, so a box with no driver answers `no-claim`/`501`.
  registerTokenRoutes(app, deps);
  // The first-run panel's read, `GET /api/setup`: session-gated when armed, no box token (`setup/routes.ts`). The record is
  // on the box that ran the terminal finish, so the read is served only where `firstRunServedIn` says (local mode); a
  // remote-mode server has no such route, and the console reads its 404 as absent and draws no panel.
  if (firstRunServedIn(deps.cfg.fleetMode)) registerSetupRoutes(app, () => ({
    readSetup: () => localIO.readFileMeasured(path.join(deps.cfg.ccrcDir, 'setup.json')),
    projectCount: async () => projectCountOf(await listProjectsWalked(deps.io, deps.cfg,
      fleetRowsUsable(watcher?.currentFleetListing() ?? null, Date.now(), FLEET_ROWS_MAX_AGE_MS) ?? undefined, projectWalk)),
    fleetSessions: () => fleetCountOf(watcher?.currentFleetListing() ?? null),
    anyStart: () => (deps.coord === undefined ? 'unmeasured' : anyStartOf(anyStart(deps.coord.db))),
    signInArmed: deps.cfg.authEnabled,
  }));
  // The Models sheet's write door, `POST /api/models/:lane` (model-class-advance R4): Revert only, registered
  // from its own file, which `auth-gate.test.ts`'s `ROUTES` and the box-token census (`MODELS_DOORS`) read by name.
  registerLaneModelsRoutes(app, {
    io: deps.io, hasLane: (l) => deps.cfg.roster.byId.has(l),
    actorOf: (req) => deviceActor(sessionAuth(req).device),
  });
  // The approval census's read (approvals plan 2026-11-18, Task 1.4): session-gated, no box token, registered from its own
  // file, which `auth-gate.test.ts`'s `ROUTES` and the box-token census (`APPROVAL_CENSUS_DOORS`) read by name.
  registerApprovalCensusRoutes(app, { sources: (fromMs, toMs) => questions.censusSources(fromMs, toMs), wall: () => deps.time.clock.wall() });
  // The one-time pass over the delegation broker's unmeasured records (session helpers S2, D-8874): its dry run, pass and undo, session-gated,
  // no box token, registered from its own file, which `auth-gate.test.ts`'s `ROUTES` and the box-token census (`DELEGATION_BACKFILL_DOORS`) read.
  registerDelegationBackfillRoutes(app, {
    applier: async () => (watcher === undefined ? null : watcher.delegationApplier()), io: deps.io, registryDir: deps.cfg.registryDir,
    listedIds: () => watcher?.currentRegistryIds() ?? null, now: () => deps.time.clock.wall(), signedIn: (req) => deps.cfg.authEnabled && sessionAuth(req).reason === 'session',
  });
  // The Linear connection's two credential writes take the account gate with a step-up (D-5511, D-5512), built here
  // from the same measured inputs every gate decision reads: no ccd verb is involved, so its routes ask `cap: null`.
  const accountGate = createAccountGate({
    enabled: deps.cfg.authEnabled, origin: deps.cfg.origin, sessionAuth, fleetState: () => deps.fleetState, stepUp,
  });
  // The sign-in's in-memory attempts (accounts plan Task A21, D-7793): one store per server, read by the sign-in routes
  // and by `GET /api/accounts`'s `LaneWire.authAttempt`. Its expiry timers never hold the process, and close with it.
  const authAttempts = deps.authAttempts ?? new AuthAttempts();
  app.addHook('onClose', async () => { authAttempts.close(); });
  // The one Linear rate service (spec §6.7) and the one background refresher (spec §4.3) are passed through as they
  // are, possibly absent: never a default built here.
  registerLinearRoutes(app, {
    ccrcDir: deps.cfg.ccrcDir, gate: accountGate, rate: deps.linearRate ?? null, refresher: deps.linearRefresher ?? null,
    fetch: deps.linear?.fetch, timeoutMs: deps.linear?.timeoutMs,
  });
  // The Settings routes for workspace keys (#1444, spec §10.1), beside the connection's in the same file: the same gate,
  // rate service and refresher, and the one journal every key act writes first, each passed through as it is (possibly
  // absent, never a default).
  registerLinearWorkspaceRoutes(app, {
    ccrcDir: deps.cfg.ccrcDir, gate: accountGate, rate: deps.linearRate ?? null, refresher: deps.linearRefresher ?? null,
    journal: deps.linearJournal ?? null, fetch: deps.linear?.fetch, timeoutMs: deps.linear?.timeoutMs,
    // D-8405: a key act that learned a workspace's teams runs the automatic team link at once.
    onTeamsLearned: () => watcher?.linkTeamsSoon(),
  });
  // The Linear proxy's thirteen box-token routes (#1444, spec §6), beside the connection's: the same rate service and
  // refresher, the one journal and the policy point, each passed through as it is (possibly absent, never a default),
  // the box token read at request time as every lane reads it, and `attributionVerdict` over this server's registry.
  const linearProxyDeps: LinearProxyDeps = {
    ccrcDir: deps.cfg.ccrcDir, mailToken: () => deps.mailToken ?? null,
    attribute: (id, uuid) => attributionVerdict(deps.io, deps.cfg, id, uuid, 'byUuid'), otherLaneReads,
    rate: deps.linearRate ?? null, refresher: deps.linearRefresher ?? null,
    journal: deps.linearJournal ?? null, policy: deps.linearPolicy ?? null,
    fetch: deps.linear?.fetch, timeoutMs: deps.linear?.timeoutMs,
    // D-8183: the plan owns the tickets of a managed team (`plan-owned`).
    managed: (w, t) => deps.plan?.managedTeams().some((m) => m.workspaceId === w && m.teamKey.toUpperCase() === t.toUpperCase()) ?? false,
    boundIssue: (w, i) => deps.plan?.issueBound(w, i) ?? false,
  };
  registerLinearProxyRoutes(app, linearProxyDeps);
  // The console sign-in to remote OAuth MCP services (Kit W5, Task 6): ONE composition per server of the sign-in store (coord.db's
  // row and the server's own slots, each value registered with the egress masker), the OAuth HTTP adapter and the MCP client,
  // over the gateway table's passthrough rows. Its pending flows live in its closure, so a restart forgets them. It serves the
  // sign-in doors below and (Task 7) the gateway's passthrough lane. No coordination store: no composition, `store-unavailable`.
  const kitOAuthRows = passthroughRowsOf(GATEWAY_SERVICES);
  const kitOAuth = deps.coord === undefined ? undefined : oauthSession({
    store: new OAuthStore({
      ccrcDir: deps.cfg.ccrcDir, db: deps.coord.db, rows: kitOAuthRows,
      register: (l, v, o) => deps.masker?.ingestSecret(l, v, o) ?? 'unregistered',
    }),
    http: oauthHttp(fetch), mcp: mcpRemote(fetch), rows: kitOAuthRows,
    random: (n) => new Uint8Array(randomBytes(n)), sha256: (s) => new Uint8Array(createHash('sha256').update(s).digest()),
    now: () => deps.time.clock.wall(),
  });
  // The credential gateway's two box-token doors (Kit W4, Task 5): the same attribution, the fleet box's reads, the Shadow lanes
  // row `kit-gateway` read at each call, and the Linear proxy's in-process entry over the SAME deps, so the proxy stays the one
  // owner of the key, the buckets, the policy point and the journal. Its budget and its record are built inside, one per server.
  const gateway = registerGatewayRoutes(app, {
    mailToken: () => deps.mailToken ?? null,
    attribute: (id, uuid) => attributionVerdict(deps.io, deps.cfg, id, uuid, 'byUuid'),
    io: deps.io, registryDir: deps.cfg.registryDir,
    lane: () => (deps.coord !== undefined
      && laneArmRowViewOf(KIT_GATEWAY_LANE, deps.coord.laneArmSetting(KIT_GATEWAY_LANE), laneArmGate(KIT_GATEWAY_LANE)).live ? 'live' : 'shadow'),
    linear: (ask) => linearProxyAnswer(linearProxyDeps, ask),
    now: () => deps.time.clock.wall(),
    // Kit W5, Task 7: the passthrough services, over the one sign-in composition, each decided by its own row's Shadow lanes row
    // (`kit-gateway-oauth` for Atlassian), read as `kit-gateway` is: live only on its exact `live`, an unreadable row shadow.
    passthrough: {
      session: () => kitOAuth,
      lane: (lane) => (deps.coord !== undefined && laneArmRowViewOf(lane, deps.coord.laneArmSetting(lane), laneArmGate(lane)).live ? 'live' : 'shadow'),
      // A live call's input, keys and leaves, goes out masked by the one masker the answer hook masks with, and then by the
      // egress profile (review 4749 F3; the verdict's `gatewayPassthroughInput` composes the two).
      mask: (text) => (deps.masker ?? SHAPE_ONLY_MASKER).maskText(text),
    },
  });
  // The caller identity port (Overlord W1 gates A, §3.6 H2): its one adapter, over the readers the continuity routes take.
  const identity = attributionIdentity({
    attribute: (id, uuid, field) => attributionVerdict(deps.io, deps.cfg, id, uuid, field),
    incarnation: (id) => incarnationOf({ io: deps.io, registryDir: deps.cfg.registryDir }, id),
    // The start consent's actor (auto-start PR 1, Task 8): minted only while the consent reads `on` and the guard `coherent`.
    ...(deps.coord === undefined ? {} : {
      consent: () => ({ read: deps.coord!.consentRead(), authority: deps.overlordAuthorityGuard?.state() ?? { kind: 'unmeasured', why: 'journal' } as const }),
    }),
  });
  // The console's actor text for the doors that work dark, through the port's console arm and its ONE mapping (gates B,
  // ladder review F4): the device's actor, `unmeasured`, or `flag-off`. The `??` never fires: the port made the answer.
  const consoleActor = (req: FastifyRequest): string =>
    consoleSubject(identity.console(deps.cfg.authEnabled, deps.cfg.authEnabled ? sessionAuth(req).device : null)) ?? 'unmeasured';
  // The ladder's composed read, built once for its doors and the gate.
  const ladderDeps = deps.coord === undefined ? undefined : { coord: deps.coord, inputs: deps.ladderInputs ?? ladderConditionInputs({ coord: deps.coord, serverCaps: deps.ladderServerCaps ?? SERVER_CAPS, sidecar: (id) => watcher?.currentUsage().get(id), isolation: deps.isolation, accountFacts: () => { const l = watcher?.currentLimits(); return l === null || l === undefined ? null : loadFactsOf(deps.cfg.roster, l.limits, deps.coord!.accountPoolEdges(), Math.floor(deps.time.clock.wall() / 1000), deps.coord!.accountHolds()); }, noWitnessSinceBoot: () => deps.overlordAuthorityExchange?.noWitnessSinceBoot() ?? 'unmeasured' }), witness: deps.ladderWitness ?? deps.overlordAuthorityExchange, serverCaps: deps.ladderServerCaps ?? SERVER_CAPS, journal: deps.overlordAuthority ?? NO_LADDER_AUTHORITY };
  // THE OVERLORD GATE (W1 gates B, §11.2): its one runner, each fact read through its owner's reader. The witness ports are
  // door process B's (`continuity/witnessPorts.ts`): `unmeasured` (502) until the fleet's ccd advertises `door-witness-v1`.
  const noCoord = 'no coordination store';
  const continuityLive = () => deps.coord !== undefined && laneArmRowViewOf(CONTINUITY_LANE, deps.coord.laneArmSetting(CONTINUITY_LANE)).live;
  const gateDeps: OverlordGateDeps = {
    identity, serverWords: () => SERVER_CAPS, now: () => deps.time.clock.wall(),
    designation: () => deps.coord?.designationRead() ?? { kind: 'unmeasured', why: noCoord },
    authority: () => deps.overlordAuthorityGuard?.state() ?? { kind: 'unmeasured', why: 'journal' },
    ladder: () => { if (ladderDeps === undefined) return { kind: 'unmeasured', why: noCoord }; const r = ladderRead(ladderDeps.coord, ladderDeps.inputs, ladderDeps.witness ?? NO_WITNESS_YET, ladderDeps.serverCaps); return r.kind === 'measured' ? { kind: 'read', rung: r.effective } : r; },
    generations: () => deps.coord?.liveGenerations() ?? { ok: false, detail: noCoord },
    continuityLive,
    cardRead: (startId) => deps.coord?.cardReadOfStart(startId) ?? { ok: false, detail: noCoord },
    actKey: (g, key) => (deps.coord === undefined ? { kind: 'unmeasured', why: noCoord } : actKeyFact(deps.coord.db, g, key)),
    counter: (g, c) => (deps.coord === undefined ? 'unmeasured' : advanceCounterGuarded(deps.coord.db, g, c)),
    ...witnessPorts({ coord: deps.coord, fleetState: () => deps.fleetState, journal: deps.overlordAuthority ?? NO_LADDER_AUTHORITY, clock: { wall: () => deps.time.clock.wall() }, entropy: { hex: (n) => deps.time.entropy.hex(n) }, push: (p) => notifyPushOnly(deps, p, 'ccrc-server: the unwitnessed-latch push was rejected') }),
    recordFenceRefusal: (row) => { if (deps.coord === undefined || !recordFenceRefusal(deps.coord.db, row).ok) console.warn(`ccrc-server: a fence refusal at ${row.door} (${row.why}) could not be recorded`); },
    // The timer doors' profile read (Overlord W1): the other-lane refusals' one reader; asking its designation first notes the
    // unmeasured episode on their one module-scope latch, so the whole server logs one line an episode.
    profile: (id) => { otherLaneReads.designation(); return otherLaneReads.profile(id); },
    // Step 10's act counts from the act store (W2 act rows A); the ceiling-hit latch through the ladder's one writer, under the
    // caller's actor, unless one stands (W2 act catalogue A). Both producers are composed in `overlordCeilingWiring.ts`.
    actCount: actCountPort(deps.coord),
    // Step 7k's operation-key lookup from the act store (W2 act rows A part two), composed there too.
    opKey: opKeyPort(deps.coord),
    ceilingLatch: ceilingLatchPorts({ rows: () => deps.coord?.ladderRows(), warn: (l) => console.warn(l),
      raise: deps.coord === undefined ? undefined : (detail, actor) => raiseLatch({ coord: deps.coord!, journal: deps.overlordAuthority ?? NO_LADDER_AUTHORITY, clock: { wall: () => deps.time.clock.wall() }, entropy: { hex: (n) => deps.time.entropy.hex(n) } }, ACT_CEILING_LATCH, detail, actor) }),
  };
  const gate = overlordGateRun(gateDeps);
  // The inbox wake asks the same readers as a read (no fence, no witness, nothing recorded), through its own handle.
  watcher?.useInboxReadGate?.(overlordReadGate(gateDeps));
  // The linking standard's routes (D-8147), from their own file: the operator's team key and override per project, and (D-8809)
  // the Overlord's confirm of a team candidate behind the gate above.
  registerLinkingRoutes(app, {
    coord: deps.coord, by: (req) => pwaDec(req)?.actor ?? deviceActor(sessionAuth(req).device),
    mailToken: () => deps.mailToken ?? null,
    attribute: (id, uuid) => attributionVerdict(deps.io, deps.cfg, id, uuid, 'byUuid'),
    readRecord: (id) => readSessionRecord(deps.io, deps.cfg, id),
    runCcd: deps.runCcd, fleetState: () => deps.fleetState, readLinearStore: () => readLinearStore(deps.cfg.ccrcDir),
    privateTrackerKeys: deps.cfg.privateTrackerKeys, gate, notice, bus, build: deps.build?.version ?? null,
    // Linear-hierarchy wave 8 (#3123): the one attached-issues capture, through the plan sync's own call deps (the central key,
    // the one rate service), and the URLs the watcher's PR sweep last read. No Linear services built: the door is `unavailable`.
    attachedCapture: {
      ccrcDir: deps.cfg.ccrcDir,
      call: () => (deps.linearRate === undefined || deps.linearJournal === undefined || deps.linearPolicy === undefined ? null : {
        ccrcDir: deps.cfg.ccrcDir, rate: deps.linearRate, journal: deps.linearJournal, policy: deps.linearPolicy,
        fetch: deps.linear?.fetch, timeoutMs: deps.linear?.timeoutMs,
      }),
      mergedUrls: (project) => watcher?.mergedPullUrlsOf(project) ?? null,
    },
  });
  // The Overlord's designation store and body (designation A), built once: the designation doors below and the continuity routes'
  // settle step (W1 sandbox B) share one body, with the stop route's own path as `stopCreated`, and so one owed-stop drain.
  const designationStore = deps.coord !== undefined && deps.overlordAuthority !== undefined ? { coord: deps.coord, journal: deps.overlordAuthority } : undefined;
  const overlordStore = designationStore ?? NO_OVERLORD_STORE;
  if (overlordStore === NO_OVERLORD_STORE) console.warn('ccrc-server: the Overlord designation doors answer unavailable (no coordination store or authority journal)');
  // D-5242: waking a hibernated row is an ASKED wake, recorded in the wake budget's window so the mail lane's automatic wakes do
  // not land on top of it; read from the listing alone, an unlistable registry records nothing. The ensure route and Restart's.
  const askedWake = async (id: string): Promise<void> => {
    if (watcher?.admitWake === undefined) return;
    const names = await deps.io.readdir(deps.cfg.registryDir);
    if (names !== null && names.includes(`${id}.hibernated`)) watcher.admitWake('asked', id);
  };
  const overlordBody = ccdOverlordBody({
    runCcd: deps.runCcd, fleetState: () => deps.fleetState, rowOf: (id) => readSessionRecord(deps.io, deps.cfg, id), askedWake,
    generationOf: (id) => childReclaimGenerationRead(deps.io, deps.cfg.registryDir, id),
    // The stop route's own identity measurement, pair refusal and argv, handed over: the route and this lane share one of each.
    stop: stopCreatedOf({
      read: (id) => readSessionRecord(deps.io, deps.cfg, id), runCcd: deps.runCcd,
      identityOf: measuredIdentity, pairRefused: stopPairRefused, argvFor: stopArgvFor,
    }),
    projects: async () => { const l = await listProjects(deps.io, deps.cfg, undefined, projectWalk); return l.registry === 'listed' ? l.projects.map((p) => p.name) : null; },
    projectsChanged: () => projectWalk.drop(),
  });
  // The Overlord's inbox doors (W1 inbox piece) and its history door (W1 PR B1): box-token lanes behind the gate above, each read
  // counted and recorded by the one runner; the history door's link is the fleet state's, the one agent link this server holds.
  const readRunner = runOverlordRead({ ledger: deps.operatorModel, now: () => deps.time.clock.wall(),
    turn: (id, uuid) => readTurnMarkMeasured(deps.io, deps.cfg.registryDir, id, uuid, null).then((r) => (r.ok ? r.state : r.reason), () => 'unmeasured' as const) });
  registerOverlordInboxRoutes(app, {
    mailToken: () => deps.mailToken ?? null, gate, inboxStore: deps.operatorModel, reads: deps.coord, continuityLive, now: () => deps.time.clock.wall(), readRunner,
  });
  registerOverlordHistoryRoutes(app, { mailToken: () => deps.mailToken ?? null, gate, readRunner, io: deps.io, links: () => (deps.fleetState === undefined ? [] : [deps.fleetState]) });
  // The Overlord's cursor read of the sequence (W1 sequence C): `coord.db`'s one cursor read and the restore counter's one reader.
  registerOverlordSequenceRoutes(app, { mailToken: () => deps.mailToken ?? null, gate, readRunner,
    sequence: (after, limit) => (deps.coord === undefined ? { kind: 'unmeasured', why: 'no coordination store' } : sequenceAfter(deps.coord.db, after, limit)),
    restoreGeneration: () => deps.overlordRestore?.restoreGeneration() ?? { kind: 'unmeasured' } });
  // The Overlord's board (W1 PR B2): one composed read over the readers the console's own reads call, through this server's walk cache.
  registerOverlordBoardRoutes(app, { mailToken: () => deps.mailToken ?? null, gate, readRunner, board: boardPortsOf({ coord: deps.coord, io: deps.io,
    cfg: deps.cfg, cache: () => projectWalk, watcher, liveAsk, now: () => deps.time.clock.wall(), readiness: deps.overlordReadiness, isolation: deps.isolation,
    ladder: ladderDeps === undefined ? undefined : () => ladderRead(ladderDeps.coord, ladderDeps.inputs, ladderDeps.witness ?? NO_WITNESS_YET, ladderDeps.serverCaps) }) });
  // The Overlord's account reads, one object for the designation doors and the designation's lane port.
  const overlordAccountReads = { roster: () => deps.cfg.roster, limits: () => readLimits(deps.io, deps.cfg), shares: () => readSharesMeasured(deps.io, deps.cfg.registryDir) };
  // The facts the designation doors' deciders read, each at request time; one object for the doors and the start lane's pass.
  const overlordDoorFacts = {
    ccdWords: () => deps.fleetState?.ccdVerbs ?? null, serverWords: SERVER_CAPS, builds: () => inventoryBuildAgreement(deps.coord ?? { nodes: () => [] }),
    ...overlordAccountReads,
    authority: deps.overlordAuthorityGuard === undefined ? undefined : () => deps.overlordAuthorityGuard!.state(),
    // Designation B: Rebind's re-measurement is the reclaim door's own; Restart reads the watcher's last listing and fleet.
    oldBody: async (id: string) => (deps.coord === undefined ? 'unmeasurable' as const : (await measureClaimant({ coord: deps.coord, io: deps.io, cfg: deps.cfg, tmux: deps.tmux }, id, deps.time.clock.wall())).state),
    body: (id: string) => overlordBodyOf({ sessionId: id, listedIds: watcher?.currentRegistryIds() ?? null, session: watcher?.currentFleet()?.find((x) => x.id === id) ?? null }),
    // A start asks the history op in remote mode only (overlord-v1's guard, call 1941): the configuration's mode, never the links'.
    fleetMode: () => deps.cfg.fleetMode,
  };
  // The agent links the history door chooses over: the chat's reads and the start lane's pass ask the same list.
  const overlordLinks = () => (deps.fleetState === undefined ? [] : [deps.fleetState]);
  // The first prompt's host and the Overlord's kit route (Kit W3): one of each for the designation doors and the start lane's pass.
  // Wave 357, fix B: the doors' host remembers each Overlord first prompt it sent, so the renewal act types no second one.
  const overlordPrompts = recordFirstPrompts(
    renewalHostOf(deps, deps.coord ?? { startsOf: () => ({ ok: false, detail: 'no coordination store' }) }), () => deps.time.clock.wall());
  const overlordHost = overlordPrompts.host;
  const overlordKitRoute = (route: RouteFields): RouteFields => routeWithKit(deps.coord, deps.fleetState, 'overlord', OVERLORD_PROJECT, route) ?? route;
  // The loads door's settle step (W1 sandbox B, Task 9): the designation's writers and its one drain, on the serialiser.
  const settlePort: SandboxSettlePort | undefined = designationStore === undefined ? undefined : { serial: coordRoutes.serial, read: () => designationStore.coord.designationRead(),
      expected: () => expectedSurfaceOf('overlord', deps.overlordSandbox?.ownLists), settled: deps.overlordSandbox?.settled,
      goLive: (id, g, at) => {
        const r = designationStore.coord.goLive(designationStore.journal, id, g, at);
        if (!r.ok) return { ok: false, detail: r.detail };
        return 'failed' in r ? { ok: true, failed: r.failed } : { ok: true, previous: r.changed ? r.previous : null };
      },
      failPending: (id, at, hold) => designationStore.coord.failPending(id, 'overlord-sandbox-unmet', at, true, hold), laneOf: async (id) => { const r = await readSessionRecord(deps.io, deps.cfg, id); return r.kind === 'found' && !r.record.unmeasured.includes('wrapper') ? r.record.wrapper : null; },
      drain: async (id, unrecorded) => { await drainOwedStops({ body: overlordBody, coord: designationStore.coord }, [id], new Set(unrecorded ? [id] : [])); },
      workspaceOf: async (id) => { const p = measuredProjectOf(await readSessionRecord(deps.io, deps.cfg, id)); return p === null ? { kind: 'unmeasured', reason: 'the registry did not measure its project' } : { kind: 'measured', project: p }; } };
  // Designation B: the watcher's one port into the designation (the deadline sweep, the write-set before each renewal).
  if (settlePort !== undefined && designationStore !== undefined) {
    const sc = designationStore.coord;
    watcher?.useOverlordLane?.(overlordLanePortOf({ serial: coordRoutes.serial, coord: sc, body: overlordBody, clock: { wall: () => deps.time.clock.wall() }, facts: overlordAccountReads,
      settle: { fact: (id) => settleFactOf(settlePort, sc, id), again: (id, startId) => settleLoads(settlePort, sc, id, startId, () => deps.time.clock.wall()) },
      prompted: overlordPrompts.prompted,
      // Auto-start PR 2, Task 9: the start lane's pass, over the doors' own facts; sign-in read without a request (D-9309). PR 3,
      // Task 8: it acts, under the identity port's consent actor, through the doors' own journal, host and kit route.
      start: { coord: sc, body: overlordBody, facts: overlordDoorFacts, chat: { links: overlordLinks }, journal: designationStore.journal, identity,
        host: overlordHost, kitRoute: overlordKitRoute,
        signIn: () => ({ enabled: deps.cfg.authEnabled, origin: deps.cfg.origin }),
        entropy: { uuid: () => deps.time.entropy.uuid(), hex: (n) => deps.time.entropy.hex(n) } } }));
  }
  // The registry reads the continuity doors and the work-state doors share, built once.
  const continuityCardRegistry = {
    childMark: async (id: string) => {
      const r = await readSessionRecord(deps.io, deps.cfg, id);
      return r.kind === 'found' ? r.record.child : r.kind === 'absent' ? { kind: 'none' as const } : CARD_REGISTRY_UNREAD;
    },
    incarnation: (id: string) => childReclaimGenerationRead(deps.io, deps.cfg.registryDir, id),
    declaredIntent: (id: string, incarnation: string) => intentOfCheckpoint(watcher?.delegationCheckpointIfReady() ?? null, id, incarnation),
    // The card's work state (Task 6): the stored entries folded, and whether the Shadow lanes row is Live (unreadable or absent: no).
    workState: (id: string, incarnation: string, runId: number | null) => { if (deps.coord === undefined) return { ok: false as const }; const r = workStateEntriesOf(deps.coord.db, id, incarnation, runId); return r.ok ? { ok: true as const, state: workStateOf(r.entries, r.unreadable) } : { ok: false as const }; },
    workStateLive: () => { try { return deps.coord !== undefined && laneArmRowViewOf(WORK_STATE_LANE, deps.coord.laneArmSetting(WORK_STATE_LANE)).live; } catch { return false; } },
  };
  const continuitySetterStamp = (id: string) => incarnationOf({ io: deps.io, registryDir: deps.cfg.registryDir }, id);
  // The work state's doors (collaboration section 3, Task 4): a session's own typed state, beside the continuity routes.
  registerWorkStateRoutes(app, {
    coord: deps.coord, db: deps.coord?.db, mailToken: () => deps.mailToken ?? null, authEnabled: deps.cfg.authEnabled, sessionAuth,
    attributeReader: (id, uuid) => attributionVerdict(deps.io, deps.cfg, id, uuid, 'byUuid'),
    setterStamp: continuitySetterStamp, cardRegistry: continuityCardRegistry, masker: deps.masker,
    laneArmSetting: (lane) => deps.coord?.laneArmSetting(lane) ?? { kind: 'unreadable', detail: 'no coordination store' },
    now: () => deps.time.clock.wall(),
  });
  // The continuity routes (Overlord §3.3.11, W1a): the hook's start report, a box-token lane in a file of its own.
  registerContinuityRoutes(app, {
    settle: settlePort,
    coord: deps.coord, mailToken: () => deps.mailToken ?? null, wall: () => deps.time.clock.wall(), operatorModel: () => deps.operatorModel,
    entropy: { hex: (n) => deps.time.entropy.hex(n) },
    pickUp: { sessionOf: (m) => deps.operatorModel?.messageSessionOf(m) ?? { kind: 'unmeasured', why: 'no private store' },
      stateOf: (m) => deps.operatorModel?.messageStateOf(m) ?? { kind: 'unmeasured', why: 'no private store' },
      // The pick-up's move and its sequence line, in one synchronous segment (call 1218).
      pickUp: (m, at) => deps.operatorModel === undefined ? { ok: false, error: 'not-open', detail: 'no private store' }
        : moveOperatorMessage({ store: deps.operatorModel, coordDb: deps.coord?.db, warn: (l) => { console.warn(l); } }, m, 'pick-up', 'hook', at) },
    // The reply report (Overlord W1 chat, PR B): the record in the private store, then its response row in coord.db.
    replies: { designation: () => deps.coord?.designationRead() ?? { kind: 'unmeasured', why: 'no coordination store' }, mask: (t) => (deps.masker ?? SHAPE_ONLY_MASKER).maskText(t),
      record: (r) => deps.operatorModel?.recordReply(r) ?? { ok: false, error: 'not-open', detail: 'no private store' },
      respond: (rid, at) => (deps.coord === undefined || deps.responseStamp === undefined ? { inserted: false } : insertReplyResponse(deps.coord.db, rid, deps.responseStamp(), at)) },
    attribute: (id, uuid) => attributionVerdict(deps.io, deps.cfg, id, uuid, 'fromUuid'),
    attributeReader: (id, uuid) => attributionVerdict(deps.io, deps.cfg, id, uuid, 'byUuid'),
    // The turn-end arm's marker read (collaboration section 2, D-9421).
    turnMark: (id, uuid) => readTurnMarkMeasured(deps.io, deps.cfg.registryDir, id, uuid, null),
    // The card's registry reads (the row's child mark, or that the registry could not say; its incarnation) and declared
    // intent, read from the delegation checkpoint, the authority (`not-ready` until the lane has one).
    cardRegistry: continuityCardRegistry,
    // The timer set door's stamp: two agreeing reads of `.generation` (slug setter-stamp-is-a-double-read).
    setterStamp: continuitySetterStamp,
    restoreGeneration: () => deps.overlordRestore?.restoreGeneration() ?? { kind: 'unmeasured' },
    operatorActor: consoleActor, gate,
    notice,
    masker: deps.masker,
  });
  // The replay quiz's record door (box token, the operator's shell and the weekly timer) and its rule door (session and step-up),
  // from their own file. Run 3212 adds the unattended confirm door, which confirms only a run whose record's single-use key and sha
  // it is handed (review 3232 F1), the tick report, the coordinator's Live door (attributed on `fromUuid`, with a record-only feed
  // row) and the operator's withdraw (session-gated). Their mail rides `queueSystemMail` as the operator's sender, as the
  // watcher's notices do: the baseline's wake (keyed on its run, retried each tick) and the stop and waiting-streak mails.
  registerQuizRoutes(app, { coord: deps.coord, mailToken: () => deps.mailToken ?? null, wall: () => deps.time.clock.wall(), gate: accountGate,
    attribute: (id, uuid) => attributionVerdict(deps.io, deps.cfg, id, uuid, 'fromUuid'), notice, entropy: { hex: (n) => deps.time.entropy.hex(n) },
    mail: (m) => (deps.coord === undefined ? false : queueSystemMail(deps.coord, null, { fromId: ASK_OPERATOR_PRINCIPAL, runId: null, kind: 'status', ...m }).queued) });
  // The lane routes, Check and the kill switch (accounts plan Task A14, D-7732), registered from their own file, which
  // `auth-gate.test.ts`'s `ROUTES` and `box-token-census.test.ts` read by name. Each takes the same account gate on the
  // `account-v2` cap, and runs the ONE reconciling `AccountOps` arm `index.ts` built; a server with none (a test, a
  // script) answers `unavailable` once the gate passes. The answer's lane is re-read through `lanesWire`, the GET's.
  const accountOps = deps.accountOps;
  // The registry rows naming a lane (its `wrapper` or `home`), for discard's route-side check (accounts plan Task A17,
  // D-7739). An unlistable registry answers null, which refuses the discard rather than reading as no session.
  const accountSessionsOn = async (id: string): Promise<readonly string[] | null> => {
    // [registry-refused:refuses] an unlistable registry refuses the discard; the verb counts every row again
    const reg = await readRegistryMeasured(deps.io, deps.cfg);
    return reg.listed ? reg.records.filter((r) => r.wrapper === id || r.home === id).map((r) => r.id) : null;
  };
  registerAccountRoutes(app, {
    attempts: authAttempts,
    // The sign-in's status file, over the same measured read as the lane states (the agent's `read` op in remote mode).
    authStatus: async (id) => {
      const r = await deps.io.readFileMeasured(path.join(deps.cfg.registryDir, '.auth', `${id}.json`));
      return r.ok ? { kind: 'read', content: r.content } : { kind: r.reason === 'absent' ? 'absent' : 'unreadable' };
    },
    // `GET …/auth`'s answer, masked in the handler and refused when the mask changed it (A21, D-7792).
    mask: (v) => (deps.masker ?? SHAPE_ONLY_MASKER).maskDeep(v),
    gate: accountGate,
    ops: { run: async (...a) => accountOps === undefined ? { kind: 'not-started' } : accountOps.run(...a) },
    laneOf: (id) => {
      const entry = deps.cfg.roster.byId.get(id);
      return entry === undefined ? null : { provider: rosterKindOf(entry).provider ?? null };
    },
    view: async (id) => {
      const limits = await readLimits(deps.io, deps.cfg);
      const roster = rosterWireOf(readAccountPoolEdges());
      const lanes = lanesWire(roster.filter((r) => r.id === id), limits, await readLaneStates(deps.io, deps.cfg),
        deps.masker ?? SHAPE_ONLY_MASKER, Date.now());
      return { roster, lane: lanes[id] ?? null };
    },
    audit: deps.accountAudit,
    fleetIdentity: () => knownFleetIdentity(deps.fleetIdentity),
    // The write routes (A17): discard's check reads the lane-state file and the kill-switch marker, and the registry.
    laneState: async (id) => {
      const read = await readLaneStates(deps.io, deps.cfg);
      return { lane: read.lanes[id] ?? { kind: 'absent' }, disabled: read.disabled.has(id) };
    },
    sessionsOn: accountSessionsOn,
  });
  // The test box connect routes (test box connect plan TC12, D-8166), registered from their own file, which
  // `auth-gate.test.ts`'s `ROUTES` reads by name: session-only behind the same account gate, on the `testbox-admin-v1` cap, a
  // step-up on the four subs that put, replace or remove a credential or a pin. The ONE `TestboxAdminOps` arm `index.ts`
  // built; a server with none (a test, a script) answers `fleetFailed` once the gate passes.
  const testboxAdminOps = deps.testboxAdmin;
  registerTestboxAdminRoutes(app, {
    gate: accountGate,
    ops: { run: async (sub, fields) => testboxAdminOps === undefined ? { kind: 'not-started' } : testboxAdminOps.run(sub, fields) },
    audit: deps.testboxAudit,
    fleetIdentity: () => knownFleetIdentity(deps.fleetIdentity),
  });

  // The native Docs reader's API (design 2026-10-01 section 3.4), registered from its own files as ONE encapsulated
  // plugin, so its provenance hook, its request-body error handler and its response policy reach its four routes and
  // nothing else; which is why `auth-gate.test.ts`'s `ROUTES` and `box-token-census.test.ts`'s docs describe read
  // `docs/routes.ts` by name. The root's gate hook runs before the plugin's own, so a signed-out request meets the
  // gate first. The composition is built here, once per `buildServer` (two servers share no lane and no cache), over
  // a getter: the adapter reads `deps.fleetState` at every call, so it sees the one state object the link mutates in
  // place, and a replaced one too. Registered UNCONDITIONALLY: before the handshake, and in local mode with no
  // measured caps, the adapter itself refuses every call before any exec. The read registration is never handed a
  // fetcher; only the refresh is.
  const docsCoord = deps.coord;
  const docs = composeDocs({ runCcd: deps.runCcd, get fleetState() { return deps.fleetState; } }, {
    settings: docsCoord == null ? undefined : {
      // Call at use, like the neighbouring ports: a partial store in an unrelated fixture need not implement these.
      read: () => docsCoord.readDocsSettings(),
      write: (...args) => docsCoord.writeDocsSettings(...args),
    },
    programmeFacts: docsCoord == null ? undefined : { read: (slug) => docsCoord.programmeDocFacts(slug) },
  });
  // The artifact tier's own instance (X5 A1.3, A3.3), built here because its content door reads bytes through the docs composition
  // above (`artifactBytes` over its readers and lanes, the console's own read path). It is handed out as the `artifactServer`
  // decoration (null when the tier is off), before this function returns, and closed with the console.
  const artifactApp = artifactCfg.state === 'on' && artifactStore !== null
    ? buildArtifactServer({ cfg: artifactCfg, store: artifactStore, bytes: artifactBytes(docs.readers, docs.lanes), now: Date.now })
    : null;
  app.decorate('artifactServer', artifactApp);
  if (artifactApp !== null) app.addHook('onClose', async () => { await artifactApp.close(); });
  // The open coordination store, for the doors that bind the store files' functions (the comment doors below, the page memory doors
  // inside the docs plugin). No store: the accessor throws, and each door answers `unavailable`.
  const commentsDb = (): NonNullable<Deps['coord']> => {
    if (deps.coord === undefined) throw new Error('no coordination store');
    return deps.coord;
  };
  await app.register(async (app) => {
    installDocsRequestPolicy(app);
    installDocsResponsePolicy(app);
    registerDocsReadRoutes(app, docs.readers, docs.lanes, docs.programmeFacts);
    registerDocsRefreshRoute(app, docs.readers, docs.fetchers, docs.lanes);
    // The outside folders (X2 P2.3, spec 2026-11-18 §4.1 and §7): the reads never see the registry's writes, and both
    // ask L1 with the sign-in state and whether the request carries a session; Add also takes the account gate.
    const folderSignIn = (): 'armed' | 'dark' => (deps.cfg.authEnabled ? 'armed' : 'dark');
    const folderSession = (req: FastifyRequest): boolean => { const d = sessionAuth(req); return d.allow && d.reason === 'session'; };
    registerDocsFolderReadRoutes(app, docs.folderReaders, docs.lanes, { signIn: folderSignIn, hasSession: folderSession });
    registerDocsFolderRegistryRoutes(app, docs.folderRegistries, docs.lanes,
      { gate: accountGate, signIn: folderSignIn, hasSession: folderSession });
    registerDocsSettingsRoutes(app, {
      ...docs.settings, gate: accountGate, signIn: folderSignIn, hasSession: folderSession,
      now: () => deps.time.clock.wall(),
      maskChanges: (answer) => !isDeepStrictEqual((deps.masker ?? SHAPE_ONLY_MASKER).maskDeep(answer), answer),
    });
    // The artifact tier's five mint-side doors (X5 A2.3): the availability read, the scope read, the mint, Revoke and Revoke all.
    // The scope read and the mint take the account gate; the mint draws its token again while the answer mask would alter it.
    registerDocsArtifactRoutes(app, docs.readers, docs.lanes, {
      gate: accountGate, signIn: folderSignIn, tier: artifactCfg, listener: artifactListener, store: artifactStore,
      consoleOrigin: deps.cfg.origin,
      maskChanges: (answer) => !isDeepStrictEqual((deps.masker ?? SHAPE_ONLY_MASKER).maskDeep(answer), answer),
    });
    // Pages that remember (Docs interactive pages M1, design §6.2): inside this scope, so the docs wall applies to all eight doors.
    // The actor is the rank door's dark-allowed form; the folder twins list folders on the primary's read lane; the masker's probe
    // is the read's own item mask (D-9434) plus the one owner's notice check (`hasSecretMaskNotice`); the store files' functions
    // are bound to the open store's handle here.
    const db = () => commentsDb().db;
    registerPageMemoryRoutes(app, {
      actor: (req) => consoleSubject(identity.console(deps.cfg.authEnabled, deps.cfg.authEnabled ? sessionAuth(req).device : null)),
      signIn: folderSignIn, hasSession: folderSession, now: () => deps.time.clock.wall(),
      folderList: () => readPrimaryFolderList(docs.folderReaders, docs.lanes, new AbortController().signal),
      looksSecret: (text) => itemChangedByMask(deps.masker ?? SHAPE_ONLY_MASKER, text) || hasSecretMaskNotice(text),
      readPage: (k) => pageStore.readPage(db(), k), readValues: (k) => pageStore.readValues(db(), k), readStored: (k) => pageStore.readStored(db(), k),
      readRevision: (k) => pageStore.readRevision(db(), k), roomLeft: (k) => pageStore.roomLeft(db(), k), pageCount: () => pageStore.pageCount(db()),
      listPages: () => pageStore.listPages(db()),
      applyBatch: (k, b, v, by, now) => pageStore.applyBatch(db(), k, b, v, by, now), clearPages: (f) => pageStore.clearPages(db(), f),
    });
  });
  registerReaderLabRoutes(app, readerLab);
  // The operator's character choice (the Overlord face plan, Task 6), from its own file: two session-gated routes, no box token.
  // The face door serves the unused pool names checked under the private-name list in force (delegated rulings PR 13).
  registerFaceRoutes(app, { coord: deps.coord, list: () => readPrivateNameList(deps.operatorModel, deps.cfg.ccrcDir) });
  // Kit wave 15 PR A: every Flows write asks the account gate first (`flows/routes.ts`'s header).
  registerFlowsRoutes(app, { coord: deps.coord, gate: accountGate });
  // Comments on a document section's reader doors (spec 2026-11-30 §5, §6): the destination read (SC1), the send and the list
  // (SC2), behind the account gate, over the Docs index the server reads itself, the committed whole read, the store file's
  // functions (its one writer's transaction among them), bound here to the open store's handle, since binding is the
  // composition root's work (the route file holds no handle), and one registry reading of the bound session. No store: every
  // bound function throws, and the door answers `unavailable` (`commentsDb`, above the docs plugin).
  registerDocCommentsRoutes(app, {
    gate: accountGate,
    docsIndex: () => readPrimaryIndex(docs.readers, docs.lanes, new AbortController().signal),
    ownerFacts: (q) => (deps.coord === undefined ? { ok: false } : ownerFactsOf(deps.coord.db, q)),
    coordinatorReading: (s) => coordinatorReadingOf(deps.io, deps.cfg, s),
    pinnedRead: pinnedReadOver(docs.readers, docs.lanes),
    replayOf: (id) => commentReplayOf(commentsDb().db, id),
    accept: (a) => acceptComment(commentsDb().db, commentsDb(), a),
    list: (q) => listComments(commentsDb().db, q),
    notifyFacts: (id) => notifyCommentFacts(commentsDb().db, id),
    programmeFacts: (slug) => (deps.coord === undefined ? { ok: false } : commentProgrammeFacts(deps.coord.db, slug)),
    renotify: (n) => notifyComment(commentsDb().db, commentsDb(), n),
    now: () => deps.time.clock.wall(),
  });
  // The coordinator's three doors (spec 2026-11-30 §7, SC3): box-token lanes, attribution over this server's registry, then
  // `claimsProgramme` on the comment's programme; the store file's functions bound here as above, and the notice funnel.
  registerDocCommentsCoordRoutes(app, {
    mailToken: () => deps.mailToken ?? null,
    attribute: (id, uuid) => attributionVerdict(deps.io, deps.cfg, id, uuid, 'byUuid'),
    claimsProgramme: (session, programme, uuid) => commentsDb().claimsProgramme(session, programme, uuid),
    list: (programme) => coordCommentList(commentsDb().db, programme),
    comment: (id) => coordCommentOf(commentsDb().db, id),
    markRead: (id, by, now) => markCommentRead(commentsDb().db, id, by, now),
    answer: (a) => answerComment(commentsDb().db, a),
    notice,
    now: () => deps.time.clock.wall(),
  });
  // The Overlord's reader doors (W2r PR 1, C94): box-token lanes behind the gate above, each read counted and recorded by the one
  // runner, over the readers the console's own routes call: the Docs reader's (this node's), the item read's builder, the story,
  // the landing line's one read with the watcher's control snapshot, and the feed, masked as its route masks it.
  registerOverlordReaderRoutes(app, { mailToken: () => deps.mailToken ?? null, gate, readRunner, readers: readerPortsOf({
    coord: deps.coord, docs: overlordDocsReadOver(docs.readers, docs.lanes), ccrcDir: deps.cfg.ccrcDir, presenceOf,
    landingControl: (project, now) => watcher?.currentLandingControl(project, now), masker: deps.masker ?? SHAPE_ONLY_MASKER,
    now: () => deps.time.clock.wall() }) });
  // The name pool's two doors (delegated rulings PR 13): box-token lanes behind the gate above, the read of one open ask through
  // the one runner and the batch that answers it, checked on arrival against the built-in list and the uploaded one.
  registerOverlordNamePoolRoutes(app, { mailToken: () => deps.mailToken ?? null, gate, readRunner, reads: deps.coord,
    list: () => readPrivateNameList(deps.operatorModel, deps.cfg.ccrcDir), builtIn: PRIVATE_NAMES,
    now: () => deps.time.clock.wall() });
  // The research ask door (Overlord W2r PR 3, C93, C95): a box-token lane behind the gate above, in shadow: each question is
  // checked, recorded with its line through the one runner, and nothing leaves. The facts are read per ask from this server's
  // own reads: the watcher's fleet listing and repo cells, the runs' programmes, the roster, the console's origin, the fleet box's
  // names from its agent's ready (W2r PR 4) and the private-name list.
  registerOverlordResearchRoutes(app, { mailToken: () => deps.mailToken ?? null, gate, readRunner, store: deps.operatorModel,
    laneArm: () => deps.coord?.laneArmSetting(OVERLORD_RESEARCH_LANE) ?? { kind: 'absent' },
    facts: () => {
      const sources = serverResearchSourcesOf({
        listing: () => watcher?.currentFleetListing() ?? null, coord: () => deps.coord,
        accounts: () => deps.cfg.roster.accounts.map((a) => a.id), console: () => ({ origin: deps.cfg.origin, rpId: deps.cfg.rpId }),
        nameList: () => readPrivateNameList(deps.operatorModel, deps.cfg.ccrcDir),
        maskText: (text) => (deps.masker ?? SHAPE_ONLY_MASKER).maskText(text),
        repos: () => watcher?.currentProjectRepos() ?? null,
        fleetBox: () => fleetBoxNamesOf(deps.cfg.fleetMode, deps.fleetState),
      });
      return { question: researchFactsOf(sources), maskText: sources.maskText,
        registeredSpans: (deps.masker ?? SHAPE_ONLY_MASKER).researchSubstringSpans() };
    }, now: () => deps.time.clock.wall() });
  // The Overlord's designation doors (Overlord W1 designation A, plan Tasks 4 and 5): the body over ccd, with the stop route's own
  // path as `stopCreated`, and the first prompt through the renewal lane's `SessionHost`.
  registerOverlordRoutes(app, {
    gate: accountGate, identity, serial: coordRoutes.serial, ...overlordStore, exchange: deps.overlordAuthorityExchange, consoleFacts: (req) => ({ armed: deps.cfg.authEnabled, device: deps.cfg.authEnabled ? sessionAuth(req).device : null }), host: overlordHost,
    kitRoute: overlordKitRoute,   // Kit W3: the Overlord's kit
    ladder: ladderDeps, restore: deps.overlordRestore, readiness: () => deps.overlordReadiness?.read() ?? null, actHead: deps.actHead?.read, liveSpend: (sid) => (watcher === undefined ? { kind: 'not-ready' as const } : watcher.liveSpendReading(sid)),
    // The chat's two reads (W1 chat): the one runner, the store's page, the identity's generations, the readiness changes, the link.
    chat: { readRunner, messages: deps.operatorModel,
      generationsOf: (i) => (deps.coord === undefined ? { ok: false, detail: 'no coordination store' } : generationsOf(deps.coord.db, i)),
      readinessChanges: (s, u) => deps.coord?.readinessChanges(s, u) ?? { ok: false, detail: 'no coordination store' },
      replyResponses: (ids) => (deps.coord === undefined ? { ok: false, detail: 'no coordination store' } : replyResponsesFor(deps.coord.db, ids)),
      links: overlordLinks, io: deps.io },
    invariants: deps.invariantMonitor === undefined || deps.coord === undefined ? undefined : invariantsReadOver(deps.invariantMonitor, deps.coord.db),
    // Read at call time, as the continuity routes read `deps.time`: a test server may hand none.
    clock: { wall: () => deps.time.clock.wall() }, entropy: { uuid: () => deps.time.entropy.uuid(), hex: (n) => deps.time.entropy.hex(n) }, dec: pwaDec,
    body: overlordBody,
    facts: overlordDoorFacts,
  });
  registerResponseRoutes(app, { coord: deps.coord, time: deps.time, gate: accountGate, notice, actorOf: consoleActor });

  // The visible Overlord place's report: a visible frame of the bound session refreshes the @overlord-place mark, at most once a minute.
  const reportPlaceVisible = placeMarkReporter(deps.coord, () => deps.time.clock.wall());
  app.get('/ws/session/:id', { websocket: true }, (socket, req) => {
    const { id } = req.params as { id: string };
    const q = req.query as { since?: string; sinceFile?: string };
    const since = parseSince(q.since, q.sinceFile);
    // D-8611: a box with no watcher hands NO_TICK; its streams read for themselves and re-resolve on the backstop alone.
    const stream = new SessionStream(deps, bus, id, (m: SessionStreamMsg) => socket.send(JSON.stringify(m)), since, watcher ?? NO_TICK);
    void stream.start();
    // A per-connection token, not the session id: one socket's close drops
    // only its OWN claim, so a second tab watching the same session doesn't
    // get un-notified by the first one's disconnect. It is the TTL, not this
    // key, that handles a socket dying WITHOUT a close frame — every frame
    // below re-stamps the claim, and the client sends one every
    // VIEWER_REFRESH_MS for exactly that reason (see the Viewers class's own doc).
    const token = Symbol('viewer');
    // D-5242's presence contract: the OPEN claim, stamped at connect and re-stamped by EVERY frame — before the frame
    // is parsed, so even one that fails to parse proves the socket alive. A hidden tab beats too, and holds its session
    // awake for `VIEWER_OPEN_TTL_MS` after its last frame; `drop` at close removes both claims.
    viewers.markOpen(token, id);
    socket.on('message', (raw) => {
      viewers.touch(token);
      try {
        const m = asSessionClientMsg(JSON.parse(String(raw)));
        if (m?.type === 'visible') { viewers.setVisible(token, m.visible ? id : null); reportPlaceVisible(id, m.visible); }
        else if (m?.type === 'helper-report') stream.helperReport(m.id);
        else if (m?.type === 'older-page') stream.olderPage(m.continuation);
      } catch { /* a client that sends garbage simply isn't reporting visibility */ }
    });
    socket.on('close', () => {
      viewers.drop(token);
      stream.stop();
    });
  });

  // Terminal drawer: attach a pty to the session's tmux window. Lazy-import the
  // native node-pty binding only when no stub is injected (keeps tests hermetic).
  const spawnPty: SpawnPty = deps.spawnPty ?? (await import('./pty.js')).attachPty;
  const dim = (v: string | undefined, dflt: number): number => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : dflt;
  };

  const drawerInterrupts = new DrawerInterruptThrottle();   // D-5237: one lone ESC / Ctrl-C row per session per 2 s
  const drawerMarks = new DrawerInterruptThrottle(undefined, { earlierAdmits: true });   // the drawer's input marks as a typed prompt does, once per session per 2 s; a wall clock stepped back admits
  app.get('/ws/pty/:id', { websocket: true }, (socket, req) => {
    const { id } = req.params as { id: string };
    const q = req.query as { cols?: string; rows?: string };
    const cols = dim(q.cols, 80);
    const rows = dim(q.rows, 24);
    // THE LATCH, AND IT GOES BEFORE THE ATTACH (spec §5.1, F3, F14).
    //
    // ccd spawns every session `window-size latest` (`_spawn_start` in
    // `ccd/ccd`), and
    // tmux's own default is `latest` too — so the window follows whichever
    // client most recently typed. A phone's pty client is a full tmux client
    // (F6), so the first phone attach NARROWS the window, tmux REFLOWS the
    // stored lines to the new width, and everything past `history-limit` is
    // shed on the next scrolled line and never comes back. That reflow is
    // measured, not assumed (F1, private tmux 3.4 socket): `resize-window -x 43`
    // on a 220-column pane holding 1853 stored lines takes `history_size` to
    // 9460, and at `history-limit 2000` the next output sheds the overflow for
    // good.
    //
    // `resize-window` latches `window-size manual` (F3), so once it ARRIVES the
    // attaching client cannot move the window. MEASURED end to end on one
    // session (F14), 1153 stored lines / 1203 logical: unpinned, a 43-column
    // attach left 1046 logical of 1203 — 157 destroyed; pinned first, the window
    // read `manual`, stayed 220 throughout, and the history was untouched.
    //
    // ISSUING IT FIRST IS A BIAS, NOT A BARRIER, and the difference is measured.
    // An earlier version of this comment said the later client "cannot move the
    // window at all"; that is too strong. Both commands are in flight at once —
    // this one is merely started first — and a harness TIGHTER than shipped
    // raced them 40 times and saw the attach win TWICE, with the window at 43
    // for transients of 0.47 ms and 4.28 ms before the pin landed. It is not a
    // data-loss defect: tmux 3.4 does not collect history during a reflow, and
    // the narrow-then-wide round trip was measured LOSSLESS even at 3.7x the
    // limit (1452 stored / 1502 logical at 220, out to 43 where `history_size`
    // reads 7463, and back to 220 byte-identical).
    //
    // THAT ROUND TRIP WAS MEASURED WITH NO OUTPUT IN FLIGHT, and the condition
    // is load-bearing: the first paragraph above is the counterexample. A line
    // that lands WHILE the window sits at 43 is written into a history already
    // reflowed past `history-limit`, and the overflow it sheds is gone. So what
    // losing the race costs is bounded by what the pane emits during a transient
    // measured at 0.47 ms and 4.28 ms — usually nothing, and never nothing by
    // guarantee. The pin is what keeps that window from being the whole session,
    // which is why it is issued here rather than dropped.
    //
    // NOT AWAITED, and that is deliberate: the socket handler is L4 and decides
    // nothing, `resizeWindow` answers a boolean this route has no branch for,
    // and a tmux that cannot be reached is a session the attach below will fail
    // on anyway. Awaiting it would ALSO put a round trip to the fleet box in
    // front of every drawer open in remote mode, to buy back a transient that
    // costs no history. What it must not be is LATER than the attach.
    //
    // WHAT THE TEST CAN SEE is issue ORDER, and only that: `pty.test.ts` drives
    // one ordered log shared by the Runner and the spawn stub, so it pins that
    // the pin is issued before the attach. It cannot pin arrival, because a unit
    // test has no tmux to arrive at. The claim above about arrival is a
    // measurement on a private socket, not something this suite re-checks.
    //
    // NO PER-CLIENT GRID MAP rides with it (§5.1): the window is one fixed size
    // for every drawer, so a second drawer closing restores nothing anyone was
    // depending on, and the close handler's own 220x50 becomes a no-op rather
    // than the defect PR #96's handoff was built to cure.
    //
    // THE DRAWER NO LONGER LEANS ON THIS PIN. It attaches a client the
    // window's own size, 220 columns by 50 rows plus tmux's status row (spec
    // 2026-10-14 §5.1, D-5005), and a client that size moves nothing under
    // `latest`. So the pin is no longer how a drawer keeps its own client from
    // narrowing the window: it repairs a window something else moved, and it
    // holds against a client that is not the window's size — an older bundle,
    // which still dials its own grid (spec 2026-10-14 §8, I7). A wide drawer
    // may later have the window follow it, never below `READER_MIN_COLS`,
    // through that spec's guarded sizer (§6, stage 2).
    void deps.tmux.resizeWindow(id, PINNED_WINDOW_COLS, PINNED_WINDOW_ROWS);
    const p = spawnPty(id, cols, rows);
    // server->client: raw utf8 frames, each masked first (D-5513, accounts plan Task A10). HERE, not in `pty.ts`:
    // this is the one point both drawer arms pass, the local `attachPty` and the remote `createSpawnPty`. A chunk that
    // ends inside a run that could begin a secret is held back until the next chunk or 6 ms (`DrawerMask`, D-5995).
    const drawerMask = (deps.masker ?? SHAPE_ONLY_MASKER).drawer((text) => socket.send(text));
    const sub = p.onData((data) => drawerMask.push(data));
    const exitSub = p.onExit?.(() => socket.close(PTY_EXIT_CLOSE, 'pty-exit'));   // a drawer never sits open on a dead pty (D-6368)
    socket.on('message', (raw) => {
      try {
        const m = JSON.parse(String(raw)) as { type?: unknown; data?: unknown; cols?: unknown; rows?: unknown };
        if (m.type === 'input' && typeof m.data === 'string') {
          p.write(m.data);   // D-5237: the bytes pass through unchanged; a lone ESC or Ctrl-C is also recorded
          const src = drawerInterruptSource(m.data);
          if (src !== null && drawerInterrupts.admit(id, Date.now())) recordInterrupt({ notice }, id, src, 'sent');
          if (deps.coord !== undefined && drawerMarks.admit(id, deps.time.clock.wall())) markOperatorPrompt(deps.coord, id, deps.time.clock.wall(), (l) => console.warn(l));
        } else if (m.type === 'resize' && typeof m.cols === 'number' && typeof m.rows === 'number') {
          p.resize(m.cols, m.rows);
        }
      } catch { /* ignore malformed frames */ }
    });
    socket.on('close', () => {
      sub.dispose();
      exitSub?.dispose();
      drawerMask.dispose();
      p.kill();
      // Restore the canonical size ccd spawned with — a phone-sized drawer must
      // not leave the session shrunken (wrapped panes break capture parsing).
      void deps.tmux.resizeWindow(id, PINNED_WINDOW_COLS, PINNED_WINDOW_ROWS);
    });
  });

  /**
   * The drawer's scrollback, and the whole of why it is a READ.
   *
   * `tmux attach` puts the CLIENT on the alternate screen (every attach begins
   * ESC[?1049h — measured off a real pty), where xterm has no scrollback and
   * turns a wheel notch into arrow keys aimed at the pane. tmux holds the
   * pane's history regardless, so the fix is to read that history rather than
   * to make the wheel drive the pane.
   *
   * The PANE's own alt flag is a SEPARATE layer and it is not always 0 — an
   * earlier note here said `alternate_on=0` on every live session; measured
   * across ten, two read 1. It does not matter, and that is worth stating so
   * nobody "fixes" it: entering the alternate screen SAVES the normal-screen
   * grid rather than dropping it, so `capture-pane` without `-a` still answers
   * out of history. Measured on a private socket — 400 lines written, then
   * ESC[?1049h: `alternate_on` flips to 1 and `capture-pane -S -400` still
   * returns all 353 retained history lines.
   *
   * WHY NOT copy-mode, which is the other way to scroll a pane: copy mode is
   * PANE state, not client state — a second attached client is dragged into the
   * scrolled view too — and while a pane is in it `send-keys -l` does not
   * deliver. Measured against tmux 3.4 with a client attached: the literal
   * write HUNG (killed at 5 s), the Enter after it was eaten by the mode, and
   * the text never reached the program — i.e. every prompt this server injects
   * would wedge for as long as the mode lasted, and nothing in this tree can
   * see or clear it. `capture-pane` mutates nothing: pane mode and attached
   * clients measure identical either side of it.
   *
   * NO `knownId` GATE, deliberately (so it is absent from `routes.test.ts`'s
   * census by construction, not by exemption): this route's own answer IS the
   * measurement of whether the pane is there, taken against the pane rather
   * than against a registry listing, and it tells `gone` from `unmeasured`
   * where `knownId` folds both into 404.
   */
  app.get('/api/sessions/:id/pane/history', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!isSafeSessionId(id)) return reply.code(400).send({ ok: false, error: 'bad-session-id' });
    // THE MEASUREMENT COMES FIRST, AND IT SIZES THE READ (spec §5.2). PR #96
    // captured 2000 lines and then asked how many there were, so a pane holding
    // 47 paid for 2000 and the answer's own `lines` was a constant rather than
    // a fact. One `list-panes -F` costs a single tmux round trip and turns the
    // capture window into a measurement.
    //
    // A MEASURED ZERO KEEPS THE CONSTANT: `-S -0` starts at the screen's own
    // top and returns nothing above it, which one layer up is indistinguishable
    // from a failed read. The zero still travels as `scrollback: 0`, which is
    // the fact the drawer refuses to open a layer on.
    //
    // AN UNMEASURABLE PROBE DOES NOT FAIL THE ROUTE. It falls back to the
    // constant and OMITS the three measured fields — absence-permitting, and
    // absent is not zero. The CAPTURE is what decides the status, because the
    // capture is what the reader came for: `gone` -> 404, anything else -> 502
    // carrying tmux's own message.
    const probe = await deps.tmux.paneProbe(id);
    const asked = probe.ok && probe.history > 0 ? probe.history : PANE_HISTORY_LINES;
    const r = await deps.tmux.captureHistory(id, asked);
    if (!r.ok) {
      return r.reason === 'gone'
        ? reply.code(404).send({ ok: false, error: 'gone' })
        : reply.code(502).send({ ok: false, error: 'unmeasured', detail: r.detail });
    }
    // `width` rides along so the DRAWER can size its own scrollback against the
    // pane's width rather than a constant multiplier: a stored line re-wrapped
    // at the reader's width is at most ceil(paneWidth / readerCols) rows, and
    // the census holds a 302-column window, so the multiplier is measured
    // rather than assumed (spec §5.4).
    // The text is masked before it leaves (D-5513), in rows mode: `-J` joins the pane's own wraps, and Claude Code's
    // TUI hard-wraps a long line into indented rows of its own. In slices, so a 2,000-line history never blocks the
    // event loop past the 25 ms bound (D-5995).
    const text = await (deps.masker ?? SHAPE_ONLY_MASKER).maskTextSliced(r.text, { rows: true });
    return probe.ok
      ? { ok: true, text, lines: asked, scrollback: probe.history, alternate: probe.alternate, width: probe.width }
      : { ok: true, text, lines: asked };
  });

  // Write routes: serialized per session through one KeyedQueue; injection
  // errors map to 409 with the {ok:false,...} body, unknown session ids to 404.
  // `sendDeps`/`askDeps` themselves are built ABOVE, ahead of
  // `registerCoordRoutes` — see that call site's own comment.
  //
  // C0.2: `knownId` gates 19 request-id routes (15 POST, 4 GET — every one of
  // them a per-request check, not a periodic sweep) plus the constructed-id
  // revival probe below, and previously called `readRegistry` — a 24-session
  // fleet's floor is 97 agent-WS operations [registry-read-census:fleet]
  // per call in remote mode, before its other listed fields and conditional reconfirmation, in front of
  // every human keystroke — purely to answer "does
  // this id exist". Its FIRST statement is the registry-id predicate
  // (`isRegistryId`, L0; path-identity spec §2.3): a name ccd could read as a
  // flag (`--actor`), a dot-leading name, or one past the file-name cap is
  // unknown before any listing is spent on it, so these routes hand an
  // id-taking argv nothing but a registry id. `isSafeSessionId`, which most of
  // them still ask first, stays the clip path-component rule: it admits
  // `--actor` and is not the injection guard. ccd re-checks
  // `[[ -f "$REG/$id.uuid" ]]` on the box regardless. Two request-id routes
  // stand outside this census and ask the predicate at their own heads
  // (`/ensure`, and the crossing arm of `/swap`), so the count above is still
  // what `routes.test.ts` measures. An `:id` over 100 characters reaches none
  // of these handlers: Fastify's default `maxParamLength` answers 414 first.
  // One
  // `readdir` plus membership in the listing is the SAME evidence
  // `coord/routes.ts`'s `names.includes(`${fromId}.uuid`)` already trusts for
  // exactly this question, and it fails shut the same way `readRegistry`
  // always did: an unlistable registry directory reads as "unknown", never as
  // "known".
  //
  // Side benefit: this no longer runs `readRegistry`'s full per-session parse
  // (4 [registry-read-census:fields] unconditional reads plus one per other listed field; identity failures follow
  // `registry.ts`'s measured drop/degrade ladder), so a transient
  // failure to read one of a LIVE session's own sibling fields (e.g.
  // `workdir`) can no longer 404 a prompt typed into that session.
  const knownId = async (id: string, names?: readonly string[] | null): Promise<boolean> => {
    // Before the listing, and whatever a passed-in listing says (path-identity
    // spec §2.3): a planted `$REG/--actor.uuid` is exactly the row this refuses.
    if (!isRegistryId(id)) return false;
    // `names` PASSED IN by a caller that already listed (the sessions route,
    // which needs the same listing for `readProjectPools`): one readdir, one
    // membership test, and the two answers cannot disagree. `undefined` — every
    // other caller — takes its own, exactly as before.
    const listed = names === undefined ? await deps.io.readdir(deps.cfg.registryDir) : names;
    return listed !== null && listed.includes(`${id}.uuid`);
  };
  const promptDeps: PromptSessionDeps = { knownId, send: sendDeps, coord: deps.coord, wall: () => deps.time.clock.wall(), warn: (l) => console.warn(l) };
  const tapPorts = nextStepTapPorts(deps.coord, { prNumberOf: (sid) => watcher?.currentPrStates().get(sid)?.number ?? null, send: (sid, text) => promptSession(promptDeps, sid, text, { onDraft: 'refuse', attachments: [] }), now: () => deps.time.clock.wall(), warn: (l) => console.warn(l) });

  app.post('/api/sessions/:id/prompt', async (req, reply) => {
    const { id } = req.params as { id: string };
    // A next-step tap goes to the request's owner at the tap, whatever `:id` says (home requests A, HQ5): `nextStepTap.ts`.
    if ((req.body as { nextStep?: unknown } | null)?.nextStep !== undefined) return tapNextStep(tapPorts, req.body, reply);
    if (!(await knownId(id))) return reply.code(404).send({ ok: false, error: 'unknown-session' });
    const body = (req.body ?? {}) as { text?: unknown; replaceDraft?: unknown; attachments?: unknown; resume?: unknown; overlordTerm?: unknown };
    // The designated session's prompt is recorded, then nudged through the mail lane; nothing is typed (Overlord W1 private store, Task 5).
    const designation = () => deps.coord?.designationRead() ?? NO_DESIGNATION;
    const aimed = async (verdict: PromptTargetVerdict) => {
      if (verdict.kind === 'refuse') return refuseRoute(reply, verdict.word, { detail: verdict.detail });
      if (verdict.kind === 'type') return null;
      const out = await recordOperatorPrompt({ gate: (ask) => accountGate(req, reply, ask), identity, store: deps.operatorModel, coord: deps.coord, masker: deps.masker, wall: () => deps.time.clock.wall(), warn: (l) => console.warn(l) }, id, verdict.term, body);
      return out.kind === 'replied' ? reply : reply.code(out.status).send(out.body);
    };
    const first = await aimed(promptTargetVerdict(designation(), id, body));
    if (first !== null) return first;
    const raw = Array.isArray(body.attachments) ? body.attachments : [];
    if (raw.length > MAX_ATTACHMENTS) {
      return reply.code(400).send({ ok: false, error: 'bad-attachment' });
    }
    const attachments: string[] = [];
    for (const a of raw) {
      if (typeof a !== 'string') return reply.code(400).send({ ok: false, error: 'bad-attachment' });
      const name = a.slice(a.lastIndexOf('/') + 1);
      if (!CLIP_NAME_RE.test(name)) {
        return reply.code(400).send({ ok: false, error: 'bad-attachment' });
      }
      let resolved: string;
      try {
        resolved = clipPath(deps.cfg.clipsDir, id, name);
      } catch {
        return reply.code(400).send({ ok: false, error: 'bad-attachment' });
      }
      // The client must name the file that staging returned, in THIS session.
      if (resolved !== a) return reply.code(400).send({ ok: false, error: 'bad-attachment' });
      attachments.push(resolved);
    }
    if (typeof body.text !== 'string' || (body.text.length === 0 && attachments.length === 0)) {
      return reply.code(400).send({ ok: false, error: 'bad-request' });
    }
    // The tail (the known id, `renewing`, the send, the refusal log line and W1a's mark) is `promptSession`'s, unchanged.
    // D-6367: Retry over our own left text. `resume === true` is this field's one reader; anything else is today's call.
    const res = await promptSession(promptDeps, id, body.text, {
      onDraft: body.replaceDraft === true ? 'replace' : 'refuse', attachments,
      ...(body.resume === true ? { resumeIfOwn: 'whole' as const } : {}),
      recheck: promptRecheck(designation, id, body),
    });
    if (!res.ok && res.error === 'unknown-session') return reply.code(404).send(res);
    if (!res.ok && res.error === 'renewing') return refuseRoute(reply, 'renewing');
    // The designation moved while the send waited its turn: nothing was typed, so the words are recorded or refused as a new prompt.
    if (!res.ok && res.error === 'target-moved') return (await aimed(promptTargetVerdict(designation(), id, body))) ?? refuseRoute(reply, 'stale-designation');
    return res.ok ? res : reply.code(409).send(res);
  });

  /**
   * The PWA pickers' write, LIVE (routing spec 2026-09-14 §5.3, slice 4, Task
   * 5). A tap on the model or effort sheet no longer types `/model <alias>`
   * or `/effort <level>` into the pane directly — it writes ONE field of the
   * routing record and asks ccd to apply it, session-only keystrokes, once
   * the write itself has landed. `no-routing-keystroke-from-server.test.ts`
   * is the census that keeps a slash command from creeping back into this
   * file or `pwa/src`.
   *
   * Session-gated like `/prompt` directly above (NOT in `auth/gate.ts`'s
   * `EXEMPT` table) — a picker tap is exactly as human-driven as a typed
   * prompt, and `sessions-route-route.test.ts` pins the absence.
   *
   * `{field, value}`, one pair, never the multi-field `{route: {...}}` body
   * the operator's own spawn/dispatch doors take (`parseOperatorRoute`
   * above): the picker taps ONE control, and `routeApply` builds ONE `--set`.
   * `parseRouteFields` is reused for its SHAPE guard and its `lane-only`
   * refusal (a launch-profile or `precompact` field is a lane's alone, so the
   * 400 then carries a `detail` naming it; review 1970 N3) — built from the
   * single named field so its `Object.keys(...).length !== 1` arm can never
   * see more than the one key this body can produce, defensive against the
   * function's own general contract rather than reachable from this route.
   *
   * 501 `unsupported`, never a silent drop, when the box has not advertised
   * `route-apply-v1` — the operator tapped a live control and would otherwise
   * see `{ok:true}` for a write nobody applied (`parseOperatorRoute`'s own
   * docstring makes the same argument for the spawn-time `--route`).
   */
  app.post('/api/sessions/:id/route', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!(await knownId(id))) return reply.code(404).send({ ok: false, error: 'unknown-session' });
    const body = (req.body ?? {}) as { field?: unknown; value?: unknown };
    const parsed = parseRouteFields(typeof body.field === 'string' ? { [body.field]: body.value } : null);
    if (!parsed.ok || Object.keys(parsed.route).length !== 1) {
      // A lane-only field (`ROUTE_LANE_ONLY_FIELDS`: the launch-profile lane's three and the generations lane's
      // `precompact`) is real but a lane's alone, so the 400 says which and why.
      const laneOnly = !parsed.ok && parsed.why === 'lane-only' ? { detail: routeParseDetail(parsed) } : {};
      return reply.code(400).send({ ok: false, error: 'bad-request', ...laneOnly });
    }
    if (!ccdCan(deps.fleetState, 'routeApply')) return reply.code(501).send({ ok: false, error: 'unsupported' });
    // D-8121: the `browser` field needs `browser-route-v1` (an older ccd refuses it by name). It is applied at the
    // session's next spawn, never live: `--apply` types nothing for it.
    if (routeForBrowserCap(parsed.route, capSupported(deps.fleetState, BROWSER_ROUTE_CAP)).dropped) {
      return refuseRoute(reply, 'unsupported');
    }
    const [field, value] = Object.entries(parsed.route)[0] as [string, string];
    // The launch-profile lane owns `compact` while it and `continuity` are live (`compactRefusal`, review 2024 F3, 2149 F11).
    const owned = compactRefusal(field, (lane) => deps.coord !== undefined && laneArmRowViewOf(lane, deps.coord.laneArmSetting(lane)).live);
    if (owned !== null) return refuseRoute(reply, 'bad-request', { detail: owned });
    const applied = await runCcdOr502(reply, CCD_ARGV.routeApply(id, field, value, pwaDec(req)));
    // The pick was applied (a ccd failure has already sent its 502): marks as a typed prompt does.
    if (!reply.sent && deps.coord !== undefined) markOperatorPrompt(deps.coord, id, deps.time.clock.wall(), (l) => console.warn(l));
    return applied;
  });

  /**
   * `GET /api/digest?day=YYYY-MM-DD` (coordinator-first routing spec §10, plan Task 17, D-5300): the digest of what
   * coordinators decided in the operator's name over the 24 hours before that day's digest hour, built from the
   * durable `asks` and `approvals` tables, so any past day can be read and a missed push loses nothing. With no `day`,
   * the newest day whose window has closed. Session-gated when armed (not EXEMPT); no box token. A read: it changes
   * nothing, and it never sends the push (the beat in `watch.ts` does).
   */
  app.get('/api/digest', async (req, reply) => {
    if (!deps.coord) return refuseRoute(reply, 'not-configured');
    const q = (req.query ?? {}) as { day?: unknown };
    const hourUtc = readDigestHour(deps.cfg.ccrcDir);
    const day = q.day === undefined ? digestDayFor(Date.now(), hourUtc) : parseDigestDay(q.day);
    if (day === null) return refuseRoute(reply, 'bad-request');
    const { fromMs, toMs } = digestWindow(day, hourUtc);
    // A `?day=` whose window has not closed yet: a drift line's age stops at now, never past it.
    const built = buildDigest(deps.coord, fromMs, toMs, Math.min(toMs, Date.now()));
    if (!built.ok) return refuseRoute(reply, 'digest-unreadable', { detail: built.detail });
    const mark = deps.coord.digestDay(day);
    // The act journal's newest head at or before the day (W2 act journal A): its line, or `unmeasured`, never folded into none.
    const head = newestActHeadAtOrBefore(deps.coord.db, day);
    const answer: DigestAnswer & DigestActHead = {
      v: 1, day, hourUtc, fromMs, toMs, ...built.digest,
      sentAt: mark?.sentAt ?? null, pushed: mark !== null && mark.count > 0,
      ...(head.kind === 'unmeasured' ? { actHead: 'unmeasured' as const } : head.value === 'absent' ? {} : { actHead: actHeadRecordedOf(head.value) }),
    };
    return answer;
  });

  registerNameListRoutes(app, { store: () => deps.operatorModel, ccrcDir: deps.cfg.ccrcDir, gate: accountGate, identity, time: deps.time, registerSecret: (l, v, o) => deps.masker?.ingestSecret(l, v, o) ?? 'unregistered' });
  registerOverlordActRoutes(app, { gate: accountGate, authEnabled: deps.cfg.authEnabled, sessionAuth, mailToken: () => deps.mailToken ?? null,
    serverWords: () => SERVER_CAPS, store: () => (deps.coord ? actDoorsStoreOf(deps.coord.db) : undefined), now: () => deps.time.clock.wall(),
    changed: () => { bus.emit('waiting'); } });
  registerLabelCardRoutes(app, { gate: accountGate, store: () => (deps.coord ? labelCardStoreOf(deps.coord.db) : undefined),
    messages: () => deps.operatorModel, mail: () => deps.coord, now: () => deps.time.clock.wall() });
  // The kit's six operator doors (Kit W1 A8): the store is coord.db's, the fleet and the launch-profile lane's roles are the watcher's.
  // The hand run's kit read (Kit W3 PR B, `GET /api/kit/route`) checks the box token.
  registerKitRoutes(app, { gate: accountGate, db: () => deps.coord?.db, runCcd: deps.runCcd, fleetState: () => deps.fleetState,
    fleet: () => watcher?.currentFleetListing()?.sessions ?? null, kitPins: () => watcher?.currentKitPins() ?? null,
    profileRoles: () => watcher?.lastProfileRoles() ?? null, now: () => deps.time.clock.wall(), gateway: () => gateway.ring.view(),
    // The passthrough record, with each service's last failed catalog fetch beside it from the composition that owns that fact
    // (review 4749 I1), only when one has failed.
    gatewayOAuth: () => {
      const view = gateway.oauthRing.view();
      const catalogFailed = kitOAuth?.catalogFailed() ?? {};
      return Object.keys(catalogFailed).length === 0 ? view : { ...view, catalogFailed };
    },
    mailToken: () => deps.mailToken ?? null });
  // The console sign-in doors (Kit W5, Task 6): every one behind the account gate (the sign-in with a step-up), none the box
  // token's. `origin` is `CCRC_ORIGIN` as set, never its localhost default: the callback mode refuses `origin-unset` without it.
  registerKitOAuthRoutes(app, {
    gate: accountGate, session: () => kitOAuth,
    origin: () => (deps.cfg.originSet ? deps.cfg.origin : null),
    homes: async () => {
      const c = await readHomeCensus(deps.runCcd, deps.fleetState);
      return c.kind === 'read' ? c.line.homes : null;
    },
  });
  registerDecisionModelRoutes(app, {
    store: () => deps.decisions?.store, ccrcDir: deps.cfg.ccrcDir, gate: accountGate, time: deps.time, notice,
    actorOf: consoleActor,
    registerSecret: (l, v, o) => deps.masker?.ingestSecret(l, v, o) ?? 'unregistered',
    resolve: (h) => deps.decisions?.resolve(h) ?? Promise.resolve([]),
  });
  // Programme ledgers (plan PL4): the operator's tick, dismiss, waiting list and goals. Session-gated, no box token, except the
  // goals read (D-8126), which takes a session OR the box token, so it is handed `authEnabled`, `sessionAuth` and the token.
  // The secret's route (plan PL6) takes the account gate with a step-up, writes the slot under `cfg.ccrcDir`, and registers
  // the value with the egress masker (no masker: `unregistered`, said in the answer, never a silent skip). The PL6 follow-up's
  // stored-secrets read and Remove door ride the same registration; a Remove retires the slot's lane in the masker.
  registerLedgerOperatorRoutes(app, {
    coord: deps.coord, bus, now: () => Date.now(), presenceOf, gate: accountGate, identity, ccrcDir: deps.cfg.ccrcDir,
    // The operator's act on an end-request item runs the abandon arm in the same hold the abandon route uses (D-8076).
    withAbandon: coordRoutes.withAbandon, sendClose: sendCloseOutcome,
    authEnabled: deps.cfg.authEnabled, sessionAuth, mailToken: () => deps.mailToken ?? null,
    // Overlord wave 311: a switch item's act records the Shadow lanes change in the feed, as the lane-arm door does.
    notice,
    registerSecret: (laneId, value, o) => deps.masker?.ingestSecret(laneId, value, o) ?? 'unregistered',
    retireSecret: (laneId) => { deps.masker?.retireSecret(laneId); },
    ...(deps.plan === undefined ? {} : { plan: deps.plan }),
    liveAsk, liveSpend: (sid) => (watcher === undefined ? { kind: 'not-ready' as const } : watcher.liveSpendReading(sid)),
    // Programme lifecycle W2: the start naming a session and the hand-over run the reclaim ladder on the serialiser.
    ...(deps.coord === undefined ? {} : { lifecycle: { reclaim: { coord: deps.coord, io: deps.io, cfg: deps.cfg, tmux: deps.tmux, otherLaneReads },
      serial: coordRoutes.serial, readingOf: (s: string) => coordinatorReadingOf(deps.io, deps.cfg, s),
      attribute: (id: string, uuid: string) => attributionVerdict(deps.io, deps.cfg, id, uuid, 'byUuid'),
      registryUuidOf: (s: string) => registryUuidOf(deps.io, deps.cfg, s),
      registryRowOf: (s: string) => registryRowOf(deps.io, deps.cfg, s) } }),
  });

  /**
   * `POST /api/digest/correct` (spec §10, D-5300): the operator's correction of one digest line, `{rowKind, id,
   * text}`. Queues durable system mail from `operator` to the row's coordinator (kind `finding`, subject "Operator
   * correction on ask N" or "... approval N", the text verbatim) and marks the row `corrected`, which spec §11 counts.
   * Session-gated when armed (not EXEMPT); no box token: the operator's door, like the kickoff route below. A row that
   * is no coordinator's decision is `409 not-coordinator`; a second correction while the first is undelivered is
   * `409 duplicate`.
   */
  app.post('/api/digest/correct', async (req, reply) => {
    if (!deps.coord) return refuseRoute(reply, 'not-configured');
    const parsed = parseDigestCorrectBody(req.body);
    if (!parsed.ok) return refuseRoute(reply, parsed.why);
    const out = correctDigestRow(deps.coord, parsed.body);
    if (!out.ok) return refuseRoute(reply, out.why);
    // Overturning a big call moves it out of the operator's open calls into the cleared ones, so the live Waiting frame
    // re-reads (the Seen door and the call route do the same); an ask or approval correction changes no waiting view.
    if (parsed.body.rowKind === 'call') bus.emit('waiting');
    const answer: DigestCorrectAnswer = { ok: true, mailId: out.mailId, deliveryId: out.deliveryId };
    return answer;
  });

  /**
   * The program kickoff, as MAIL (program-leverage wave 4, F4). The sibling
   * above types into a pane, synchronously, with no idle gate — right for the
   * operator's own keystrokes, and until this wave it was also how a brand-new
   * coordinator was briefed: the start-program sheet fired `api.prompt` the
   * instant the new session's row appeared in a `/ws/fleet` frame, racing ccd's
   * own cold-start prompt clearing, and a failure was a toast with no retry and
   * no durable record. That was the last machine injection in the tree that
   * bypassed the delivery lane, which wave briefs have refused since Build 4.
   *
   * WHY A SIBLING ROUTE AND NOT A FIELD ON `POST /api/sessions` (D-1039): that
   * handler's success body is the literal `{ok:true}` and `ccd`'s stdout id is
   * discarded, so it never learns who to mail; recomputing `${wrapper}-${project}`
   * is the second implementation of ccd's own rule that D-291 refused; and
   * `cmd_start` is idempotent, so the id it would print can name a session that
   * was ALREADY RUNNING and may be mid-task — the exact hijack D-292 exists to
   * prevent, relocated to a place where the only guard against it (the sheet's
   * pre-tap refusal) is not in the loop. The id belongs in the path, measured
   * from a real fleet frame, which is where D-291/D-292 already do their work.
   *
   * WHY IT DECIDES NOTHING: the queueing is `coord/kickoff.ts`'s
   * `queueProgramKickoff`, so wave 5's coordinator-reclaim door can re-kickoff a
   * revived coordinator without a sheet. This handler is a union->status map, as
   * the ring requires of L4.
   *
   * The body carries `{slug, title}` and — since wave 5 — an optional
   * `{runId, wave}` pair, never prose: the server composes the sentence from one
   * of TWO L0 constants, so the route stays strictly NARROWER than the one above.
   * It can queue a program kickoff and nothing else; the pair chooses WHICH
   * kickoff, never what it says. Both fields or neither: see the guard below for
   * why a half-present pair is a 400 rather than a wave-1 kickoff.
   */
  app.post('/api/sessions/:id/kickoff', async (req, reply) => {
    // 501 `{ok:false,error:'not-configured'}` — `server.ts` has no
    // `notConfigured` helper (`coord/routes.ts`'s is a local const inside
    // `registerCoordRoutes`), and this is the shape this file's own comment
    // above already names. NOT the push routes' bare `{error:…}` without
    // `ok:false`. And unlike `/api/fleet` or `/api/sessions/:id`, which degrade
    // without a store because they must work on a box that does no
    // coordination, this route cannot: no coord, no durable mail, so a 200 here
    // would be a promise nothing kept.
    if (!deps.coord) return reply.code(501).send({ ok: false, error: 'not-configured' });
    const coord = deps.coord;
    const { id } = req.params as { id: string };
    if (!isSafeSessionId(id)) return reply.code(400).send({ ok: false, error: 'bad-session-id' });
    const body = (req.body ?? {}) as
      { slug?: unknown; title?: unknown; runId?: unknown; wave?: unknown };
    if (typeof body.slug !== 'string'
      || typeof body.title !== 'string' || body.title.trim() === '') {
      return reply.code(400).send({ ok: false, error: 'bad-request' });
    }
    // The route distinguishes absent-both from any attempted resume, but makes
    // no numeric decision. The shared verdict alone rejects half-present,
    // fractional, non-positive, unsafe, and exponent-scale pairs; its success
    // arm carries the normalized pair used by the authoritative queue seam.
    // That keeps shaping, resume validation, composer selection, and UTF-8
    // measurement in one browser/server-compatible decision before registry I/O.
    const resumeInput = body.runId === undefined && body.wave === undefined
      ? undefined
      : { runId: body.runId, wave: body.wave };
    const kickoff = programKickoffVerdict(body.slug, body.title, resumeInput);
    if (!kickoff.ok) {
      return reply.code(kickoff.kind === 'oversize' ? 413 : 400).send({
        ok: false,
        error: kickoff.kind,
        ...('limit' in kickoff ? { limit: kickoff.limit } : {}),
        detail: kickoff.detail,
      });
    }
    // Deliberately NOT `knownId` (above), whose `names !== null &&` folds an
    // unlistable registry into "unknown" — right for a keystroke route that
    // should fail shut, wrong here: it would tell the sheet "that session does
    // not exist" when the truth is "this box could not read its registry", and
    // the sheet's only remaining act would be to give up. Same split, and the
    // same two bodies, as `POST /api/sessions/:id/stop` below.
    const read = await readSessionRecord(deps.io, deps.cfg, id);
    switch (read.kind) {
      case 'found': break;
      case 'unlistable': return refuseRoute(reply, 'registry-unmeasurable');
      case 'absent': case 'unmeasurable': return refuseRoute(reply, 'unknown-session');
      // An id `isRegistryId` refuses (spec §2.3) is a malformed request, never an unknown session: 400 in
      // this file's request-shape word, the one `isSafeSessionId` above answers.
      case 'bad-id': return refuseRoute(reply, 'bad-session-id');
      default: {
        const _x: never = read;
        return refuseRoute(reply, 'internal', { kind: (_x as { kind: string }).kind });
      }
    }
    const out = queueProgramKickoff({ coord }, id,
      { slug: kickoff.slug, title: kickoff.title }, kickoff.resume);
    // 413 in the shape every other cap on this server answers in (claims paths,
    // claim intent, ledger title, and `POST /api/mail` itself). The seam
    // MEASURED it and named it; this maps, and decides nothing — `out.kind` is
    // carried rather than re-spelled here, so the code has one definition.
    if (!out.ok) {
      return reply.code(413).send({ ok: false, error: out.kind, limit: out.limit, detail: out.detail });
    }
    // `queued: false` is not a failure — a kickoff IS waiting for this session —
    // but it is not the same fact as "queued just now", so it rides the body
    // rather than collapsing into one 200 the caller cannot read.
    return { ok: true, queued: out.queued };
  });

  /** After an answer route (decisions `ask-answer-returns-next-screen`, `dialog-frame-log`): a refusal is logged by its
   *  code, since until now nothing recorded one; an answer that saw the pane move hands that screen to every open
   *  stream of the session (`answered:<id>`, `SessionStream`'s `onAnswered`). */
  const answeredFrame = (
    id: string, route: string, res: { ok: true; next?: Dialog | null } | { ok: false; error: string },
  ): void => {
    if (!res.ok) {
      console.log(`ccrc-server: dialog-refused ${id} ${route} ${res.error}`);
      return;
    }
    if (res.next !== undefined) bus.emit(`answered:${id}`, res.next);
  };

  /**
   * Decision `ask-dialog-tab-route`: move an AskUserQuestion's pane to another tab with ←/→ (the sheet's arrow keys and
   * its tab strip), each step proved by the screen it lands on, never Enter (`moveDialogTab`, `inject/send.ts`). The
   * screen it lands on goes back as `next` and to every open stream (`answeredFrame`), as an answer's does. A malformed
   * body is the caller's to fix (400 `bad-request`); every other refusal is a 409.
   */
  app.post('/api/sessions/:id/dialog/tab', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!(await knownId(id))) return reply.code(404).send({ ok: false, error: 'unknown-session' });
    const res = await moveDialogTab(sendDeps, id, req.body ?? null);
    answeredFrame(id, 'dialog/tab', res);
    if (res.ok && deps.coord !== undefined) markOperatorPrompt(deps.coord, id, deps.time.clock.wall(), (l) => console.warn(l));   // the pane moved: marks as a typed prompt does
    if (res.ok) return res;
    return reply.code(res.error === 'bad-request' ? 400 : 409).send(res);
  });

  app.get('/api/sessions/:id/commands', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!(await knownId(id))) return reply.code(404).send({ ok: false, error: 'unknown-session' });
    return sessionCommands(deps, id, (dir, pid) => readLiveState(deps.io, dir, pid));
  });

  app.post('/api/sessions/:id/interrupt', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!(await knownId(id))) return reply.code(404).send({ ok: false, error: 'unknown-session' });
    // D-5236: what Escape would interrupt, from the RAW live word (never `liveSessionStatus()`'s collapse, which reads `shell`
    // and `waiting` busy) and the frame's row with its hook stamp — the turn reads' one home, `turnverdict.ts`.
    // `interruptVerdict` holds the rule. A row that cannot be found, or a word that cannot be read, is `not-busy`, as
    // the old interrupt reader answered it (D-115); with an unmeasured identity no row is read, so any non-idle word sends Escape.
    const res = await interrupt(sendDeps, id, async (): Promise<InterruptVerdict> => {
      const read = await readSessionRecord(deps.io, deps.cfg, id);
      // `bad-id` is masked here (spec §2.3): `knownId` above refuses a non-registry id before this read. Were it ever
      // reached, it folds with `absent` and `unlistable` into `idle`, the safe word: `not-busy`, with zero keys sent.
      if (read.kind !== 'found') return { kind: 'idle' };
      const word = await liveWordFor(turnReads, read.record);
      const identity = measuredIdentity(read.record);
      if (!word.ok || turnWordOf(word.word) === 'idle' || identity === null) {
        return interruptVerdict({ word, row: null, hookUpdatedAt: null, hookEvent: null });
      }
      return interruptVerdict({ word, ...(await liveRowWithHookFor(turnReads, read.record, identity.uuid)) });
    });
    // D-5237: every answer is recorded with the client's source (anything else is `unknown`) and its outcome; never pushed.
    recordInterrupt({ notice }, id, interruptRouteSource((req.body as { source?: unknown } | null)?.source), res.ok ? 'sent' : res.error);
    if (res.ok && deps.coord !== undefined) markOperatorPrompt(deps.coord, id, deps.time.clock.wall(), (l) => console.warn(l));   // Escape was sent: marks as a typed prompt does
    return res.ok ? res : reply.code(409).send(res);
  });

  app.post('/api/sessions/:id/submit', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!(await knownId(id))) return reply.code(404).send({ ok: false, error: 'unknown-session' });
    // `expect` is REQUIRED and must say something: this route presses Enter on
    // whatever the box holds, so a caller that cannot state what it believes is
    // there has no business submitting it (see `submitEnter`'s own doc). A
    // blank claim would gate on nothing — `draftOf` never returns a blank
    // non-empty row — so it is refused here rather than silently accepted.
    const body = (req.body ?? {}) as { expect?: unknown };
    if (typeof body.expect !== 'string' || body.expect.trim() === '') {
      return reply.code(400).send({ ok: false, error: 'bad-request' });
    }
    const res = await submitEnter(sendDeps, id, body.expect);
    if (res.ok && deps.coord !== undefined) markOperatorPrompt(deps.coord, id, deps.time.clock.wall(), (l) => console.warn(l));   // marks as a typed prompt does
    return res.ok ? res : reply.code(409).send(res);
  });

  // Lifecycle + projects routes: shell out to ccd; failures map to 502 with
  // stderr. Named for the response shape it adds, not for the call it makes —
  // `deps.runCcd` is the call, and routes needing another shape (a 200 carrying
  // `phase:unknown`, a parsed WsAudit/ReapResult, a 501 hoisted out of a queued
  // fn) compose from `deps.runCcd` directly rather than reaching for a runner.

  /**
   * `accountPoolEdges()`, degraded to declared-only on a throw — the shape
   * `GET /api/accounts` and `GET /api/projects` both want (review round 3,
   * M3). This collapses the SILENT-degrade behaviour to one definition
   * instead of two duplicated try/catch blocks, and `refusePool` below
   * keeps its OWN inline version deliberately, which additionally
   * `console.warn`s and REFUSES (503) rather than degrading — because that
   * call is a placement DECISION and an operator needs a trace when coord.db
   * is unreadable, while a display read (the PWA polls `GET /api/accounts`
   * every 20s) would turn a warn into noise nobody could act on.
   *
   * NOT A COMPLETE CENSUS (review round 4, P4 — corrected): a round-3
   * version of this comment claimed "the two distinct degrade behaviours in
   * this file are now exactly two, not three." False — `GET /api/pools/epoch`
   * calls `deps.coord.accountPoolEdges()` bare and uncaught (this file,
   * below), a THIRD behaviour: fail-SHUT, a throw there 500s the request
   * rather than degrading or warning-then-refusing. Unchanged by this round
   * and not a new hazard — `ccd-pool-sync` on the fleet side treats a
   * non-200 response as "unmeasured", logs it, and writes nothing, so a
   * 500 there is no worse for the fleet than any other transient failure —
   * but the sentence this replaces read as a complete inventory and was not.
   */
  const readAccountPoolEdges = (): ReadonlyMap<string, readonly string[]> => {
    try {
      return deps.coord?.accountPoolEdges() ?? new Map();
    } catch {
      return new Map();
    }
  };

  /**
   * The pool pre-check every placement route makes (account pools, spec §5.6).
   * Returns `null` when the caller may proceed, or a REPLY that has already
   * been sent. The routes call `poolVerdict` through this and never re-derive
   * the rule — L4 owns fastify and does not DECIDE.
   *
   * 409 is "this account is wrong for this project", overridable with
   * `crossPool`. 503 is "nobody can decide", which is NOT overridable here:
   * the tag is unreadable or malformed, and `ccd` refuses it too.
   *
   * THE SERVER'S FORECAST READS coord.db DIRECTLY, NEVER THE PROJECTION (spec
   * §5.7) — `deps.coord?.accountPoolEdges() ?? new Map()`, so every 409/503
   * this issues is immediate and exact rather than as stale as the fleet's
   * last pull. A box with no coordination database configured has no central
   * edges to read, so it falls back to the declared roster tag alone —
   * unchanged from before account pools existed.
   *
   * GUARDED (review round 1, Minor 9): `accountPoolEdges()` is a synchronous
   * `node:sqlite` read on every call into this function — every session
   * create, swap and prefer now touches coord.db, not only the four new pool
   * routes — and a throwing `DatabaseSync` (a locked or corrupt file) would
   * otherwise turn this 503-shaped condition ("nobody can decide") into an
   * uncaught 500. Reads as `pool-undecidable`/`unreadable`, the same
   * vocabulary `refusePool`'s other undecidable arms already use, rather than
   * inventing a fifth word for a read that failed.
   *
   * NOT SILENT (review round 2, Minor): the 500 this replaces at least
   * printed. A `console.warn` here is the operator's only trace that coord.db
   * is unreadable — the 503 body alone cannot distinguish "the tag genuinely
   * cannot be read" from "this box's own database is broken".
   */
  const refusePool = (
    reply: FastifyReply, wrapper: string, pool: SessionPoolSide,
  ): FastifyReply | null => {
    let edges: ReadonlyMap<string, readonly string[]>;
    try {
      edges = deps.coord?.accountPoolEdges() ?? new Map();
    } catch (err) {
      console.warn('ccrc-server: accountPoolEdges() failed ' +
        `(${err instanceof Error ? err.message : String(err)}) — refusing ${wrapper} as pool-unreadable`);
      return reply.code(503).send({ ok: false, error: 'pool-unreadable', state: 'unreadable' });
    }
    const v = poolVerdict(deps.cfg.roster, wrapper, pool, edges);
    if (v.ok) return null;
    // A set mismatch (C46) names the set's spelling where a project's names its tag; `accountPool` is null for an untagged account.
    return v.reason === 'pool-mismatch'
      ? reply.code(409).send({ ok: false, error: 'pool-mismatch', ...(v.side === 'set'
        ? { accountPool: 'pool' in v.account ? v.account.pool : null, set: v.set }
        : { accountPool: v.accountPool, projectPool: v.projectPool }) })
      : reply.code(503).send({ ok: false, error: 'pool-unreadable', state: v.state });
  };

  /** ccd failed in a way no route maps to a refusal word: its stderr, at 502. One send for every caller. */
  const ccd502 = (reply: FastifyReply, res: { stderr: string }, extra: Record<string, unknown> = {}) =>
    reply.code(502).send({ ok: false, stderr: withoutCcdRefusal(res.stderr), ...extra });
  const runCcdOr502 = async (reply: FastifyReply, argv: CcdArgv, extra: Record<string, unknown> = {}) => {
    const res = await deps.runCcd(argv);
    return res.ok ? { ok: true, ...extra } : ccd502(reply, res, extra);
  };

  /**
   * `route?` on an OPERATOR's own body (`POST /api/sessions`, `POST
   * /api/projects/:project/workspaces` — routing spec §5.3, slice 4).
   * `refusePool`'s own shape just above: `reply: null` means the caller may
   * proceed, with `.route` carrying the parsed value; anything else has
   * ALREADY sent the reply.
   *
   * THIS DIFFERS FROM DISPATCH'S OWN RULE ON PURPOSE. `dispatch.ts`'s wave-1
   * and wave-N≥2 arms OMIT a missing capability and JOURNAL it — an
   * unattended coordinator wave must not fail outright on an old ccd. An
   * operator who tapped a routing control and gets back today's plain argv,
   * with no error and no journal a phone screen shows, has been silently
   * downgraded and would never know it. So a bad shape is 400 and a box that
   * cannot yet parse `--route` is 501 — never a quiet fallback to the argv
   * `route === undefined` gets for free, which is `route === undefined`'s
   * own case just below and the ONLY one that stays silent, because there was
   * nothing asked for it to silently drop.
   */
  const parseOperatorRoute = (
    reply: FastifyReply, route: unknown,
  ): { reply: FastifyReply; route?: undefined } | { reply: null; route: RouteFields | null } => {
    if (route === undefined) return { reply: null, route: null };
    const parsed = parseRouteFields(route);
    if (!parsed.ok) {
      // `routeParseDetail` (`shared/api.ts`, fix round 2 finding #2): the
      // refusal GRAMMAR is shared with `dispatch.ts`, which spelled the same
      // template string out verbatim. The CURRENCY is not — a 400 reply here,
      // a typed `DispatchOutcome` there — and that stays at each call site.
      return { reply: reply.code(400).send({ ok: false, error: 'bad-request',
        detail: routeParseDetail(parsed) }) };
    }
    // An empty `{}` names no field — `wsAdd`/`wsAddWorker`'s reason for
    // treating it as `routeFlags(null)` would anyway: there is nothing to gate
    // the 501 on, so it is never spent asking whether the box can parse a flag
    // this call was never going to send. `routeFieldsOrNull` is that collapse,
    // shared with `dispatch.ts` for the same reason the grammar above is.
    const fields = routeFieldsOrNull(parsed.route);
    if (fields !== null && !capSupported(deps.fleetState, ROUTE_ARGV_CAP)) {
      return { reply: reply.code(501).send({ ok: false, error: 'unsupported' }) };
    }
    // D-8121: an older ccd refuses `browser` by name, so the operator hears 501 rather than a spawn that fails.
    if (routeForBrowserCap(fields, capSupported(deps.fleetState, BROWSER_ROUTE_CAP)).dropped) {
      return { reply: refuseRoute(reply, 'unsupported') };
    }
    return { reply: null, route: fields };
  };

  // F3 — the program-ready readiness join (program-leverage wave 3). Read ONCE
  // off the watcher, exactly the way `/api/fleet` above reads
  // `watcher?.currentPending()`: the expensive half (two skill files per
  // rostered HOME plus the box token, an agent round trip each in remote fleet
  // mode) is swept on a ten-minute clock, and this handler must never
  // re-measure it.
  //
  // THREE outcomes reach the wire and they are three different facts: no key
  // at all (a build without this feature), `null` (this build, nothing swept
  // yet), an object (measured). Folding the first two together would erase the
  // difference between "upgrade the server" and "wait a moment".
  //
  // `null` also covers "this process has no watcher", which `index.ts` never
  // produces — it constructs one unconditionally — so in the shipped server
  // that arm means "not swept yet" and nothing else. Same shape of reasoning
  // as D-1024: the arm is kept because a build that could not express it could
  // never report the day it becomes reachable.
  // D-6436: the route's one walk cache; the registry half comes from the watcher's listed tick while it is current.
  const projectWalk = new ProjectWalkCache();
  app.get('/api/projects', async (req, reply) => {
    // `?class=` (routing spec, slice 4, Task 6): the placement FORECAST by
    // class, so a caller can ask "who could take this project running that
    // class of model today" rather than only the class-blind default.
    // Validated BEFORE any read — a bad value is refused, never silently
    // treated as `default` — and `default` (or an absent query) takes the
    // pre-slice-4 path with no shares read at all, so the answer stays
    // byte-identical to what this route has always sent.
    const q = req.query as { class?: unknown };
    let cls: ModelClass | 'default' = 'default';
    // Absent entirely (no key at all) is the ONLY silent case — an empty
    // `?class=` is present and outside the vocabulary just as much as a
    // misspelled one, so it is refused rather than quietly read as `default`.
    if (q.class !== undefined) {
      if (typeof q.class === 'string' && (q.class === 'default' || (CLASSES as readonly string[]).includes(q.class))) {
        cls = q.class as ModelClass | 'default';
      } else {
        return reply.code(400).send({ ok: false, error: 'bad-request', detail: 'class: not in the vocabulary' });
      }
    }
    const rows = fleetRowsUsable(watcher?.currentFleetListing() ?? null, Date.now(), FLEET_ROWS_MAX_AGE_MS) ?? undefined;
    const listed = await listProjects(deps.io, deps.cfg, rows, projectWalk);
    // The pool half, composed HERE and never inside `listProjects`: that is the
    // fleet read (a readdir of the projects root unioned with registry
    // workdirs) and this is policy off the registry, exactly the split
    // `readiness` already draws. One root readdir feeds `readProjectPools`,
    // which needs the PARENT listing to tell an absent `pools/` from an
    // unlistable one (`pools.ts`, spec §5.4.4). This request uses the shared
    // request-lane budget rather than inheriting the watcher's cadence slice.
    // Console speed S2: both from the watcher's last tick while both are fresh (`servedProjectReads`), else read as before.
    const servedReads = servedProjectReads(takenAfter(watcher?.currentProjectPoolsRead() ?? null, lastOperatorAct()), takenAfter(watcher?.currentLimits() ?? null, lastOperatorAct()), Date.now());
    const poolsRead = servedReads.serve ? servedReads.pools.read : await readProjectPools(
      deps.io,
      deps.cfg,
      (timeoutMs, signal) => deps.io.readdir(deps.cfg.registryDir, timeoutMs, signal),
      PROJECT_POOLS_REQUEST_BUDGET_MS,
    );
    const limits = servedReads.serve ? servedReads.limits.limits : await readLimits(deps.io, deps.cfg);
    const servedAge = servedReads.serve ? { ageMs: servedReads.ageMs } : {};
    // ONE shares read for the whole request, exactly the way `limits` above
    // is one `readLimits` for every row — and skipped entirely for the
    // default class, so a caller that never asked for a class never pays for
    // a read whose answer it could not use.
    const shares = cls === 'default' ? { kind: 'absent' as const } : await readSharesMeasured(deps.io, deps.cfg.registryDir);
    const nowS = Math.floor(Date.now() / 1000);
    // ONE central-edges read for the whole request (ruling T7-R3, on
    // `shares`'s exact precedent one line up): every project's forecast
    // reads the SAME snapshot, so a `setAccountPools` landing mid-response
    // cannot mix pre- and post-write membership across rows, and this
    // now agrees with `refusePool`'s own per-request read about which
    // accounts a central tag has moved. `readAccountPoolEdges()` (review
    // round 3, M3) degrades to declared-only on a throwing coord.db (a READ
    // for display, not `refusePool`'s placement decision — Minor 9's guard
    // is the one that refuses and warns).
    const projectEdges = readAccountPoolEdges();
    const poolCells = (p: ProjectRow): Pick<ProjectRow, 'pool' | 'placement'> => {
      const pool = poolFor(poolsRead, p.name);
      return { pool, placement: projectPlacement(deps.cfg.roster, limits, pool, projectEdges, cls, shares, nowS) };
    };
    // A project the sweep has not reached reads `unmeasured`, NOT `absent`.
    // That includes every project with no workspaces — the sweep enumerates
    // workspaces — and saying `absent` there would claim a measurement that
    // never happened about four projects on this fleet that genuinely have no
    // origin, making the true answer and the unasked question the same value.
    const repos = watcher?.currentProjectRepos() ?? new Map<string, ProjectRepoWire>();
    const repoCell = (p: ProjectRow): Pick<ProjectRow, 'repo'> =>
      ({ repo: repos.get(p.name) ?? { state: 'unmeasured' } });
    // D-8147: every project's linking facts from ONE read of `project_linking`; a project with no row reads unmeasured.
    // No coordination store, or one that cannot be read, leaves the key off the wire (an older server's shape).
    let linked: ReturnType<CoordStore['linkingAll']> | undefined;
    try { linked = deps.coord?.linkingAll(); } catch { linked = undefined; }
    const linkingCell = (p: ProjectRow): Pick<ProjectRow, 'linking'> =>
      linked === undefined ? {} : { linking: linked.get(p.name) ?? UNSET_LINKING };
    const fleet = watcher?.currentReadiness();
    if (fleet === undefined) {
      return {
        ...listed,
        projects: listed.projects.map((p) => ({ ...p, readiness: null, ...poolCells(p), ...repoCell(p), ...linkingCell(p) })),
        ...servedAge,
      };
    }
    const coord = deps.coord;
    return {
      ...listed,
      projects: listed.projects.map((p) => {
        // Caught PER PROJECT: one unreadable row must not blank the rest.
        // `ledgerFloor` has no result type — a sick store throws — and a
        // failed read is `unmeasurable`, never `not-seeded`, which would send
        // an operator to seed a floor that may already exist.
        let floor: FloorState;
        try {
          floor = coord === undefined
            ? 'unmeasurable'
            : coord.ledgerFloor(p.name) === null ? 'not-seeded' : 'seeded';
        } catch {
          floor = 'unmeasurable';
        }
        return { ...p, readiness: projectReadiness(fleet, floor), ...poolCells(p), ...repoCell(p), ...linkingCell(p) };
      }),
      ...servedAge,
    };
  });

  app.post('/api/sessions', async (req, reply) => {
    const body = (req.body ?? {}) as {
      wrapper?: unknown; project?: unknown; workdir?: unknown; enable?: unknown; crossPool?: unknown; route?: unknown;
    };
    if (typeof body.wrapper !== 'string' || body.wrapper.length === 0
      || typeof body.project !== 'string' || body.project.length === 0) {
      return reply.code(400).send({ ok: false, error: 'bad-request' });
    }
    // BEFORE `knownId`/the revival logic below (routing spec §5.3, slice 4):
    // a bad `route` body must never reach ccd, on either the creation or the
    // revival arm — see `parseOperatorRoute`'s own docstring for why an
    // operator's ask is refused rather than silently dropped.
    const routed = parseOperatorRoute(reply, body.route);
    if (routed.reply !== null) return routed.reply;
    const workdir = typeof body.workdir === 'string' && body.workdir.length > 0 ? body.workdir : undefined;
    // ONE bounded registry listing, two questions: is this a revival, and, only
    // for an ordinary creation, what is this project's tag. The predicate keeps
    // revivals CREATION-ONLY and declared crossings authoritative on the fleet
    // box without starting marker I/O that either verdict never uses.
    // `cmd_start` makes the same distinction (spec §5.5.5): on revival THE
    // REGISTRY WINS over the wrapper argument, and ruling 5's auto path moves an
    // already-running wrong-pool session at the next boundary.
    const candidateId = `${body.wrapper}-${body.project}`;
    const measured = await readProjectPoolsWithRoot(
      deps.io,
      deps.cfg,
      (timeoutMs, signal) => deps.io.readdir(deps.cfg.registryDir, timeoutMs, signal),
      PROJECT_POOLS_REQUEST_BUDGET_MS,
      (names) => body.crossPool !== true
        && (names === null || !names.includes(`${candidateId}.uuid`)),
    );
    const revival = await knownId(candidateId, measured.rootNames);
    // Kit W3: a creation is minted with the plain role's kit (a revival keeps the kit its row was minted with: `kit` is mint-only).
    // A creation is a MEASURED absence only (review 4574 F2): `knownId` answers false on an unmeasured listing too (`rootNames`
    // null), and a kit sent to a standing row makes ccd refuse the whole start, so an unmeasured listing starts with no kit, as
    // before Kit W3.
    const created = !revival && measured.rootNames !== null;
    const route = created ? routeWithKit(deps.coord, deps.fleetState, 'plain', body.project, routed.route) : routed.route;
    if (!revival) {
      if (body.crossPool === true) {
        // REFUSE ON NO EVIDENCE — `capSupported`, never `verbSupported`. A flag
        // an old ccd mis-binds exits 0 and records nothing, which
        // `runCcdOr502` renders as success.
        if (!capSupported(deps.fleetState, POOLS_CAP)) {
          return reply.code(501).send({ ok: false, error: 'unsupported' });
        }
        return runCcdOr502(reply, body.enable === false
          ? CCD_ARGV.startCross(body.wrapper, body.project, workdir, route)
          : CCD_ARGV.enableCross(body.wrapper, body.project, workdir, route));
      }
      const pool = poolFor(
        measured.poolsRead ? measured.pools : { listed: false },
        body.project,
      );
      const refused = refusePool(reply, body.wrapper, pool);
      if (refused) return refused;
    }
    // enable = start + systemd enable. The ternary picks the ENTRY rather than
    // interpolating a verb into an array, so both spellings are enumerated by
    // whitelist-subset.test.ts and neither can drift out of the agent's list.
    //
    // `routed.route` reaches EVERY arm below it — the crossPool branch just
    // above (its own `startCross`/`enableCross` call), the creating arm and
    // the revival arm (Task 2 made `start`/`enable` write the pairs whether
    // the row is new or old) — so no arm this handler can take drops an
    // operator's route (fix round 1, finding #1: the crossPool branch used to
    // return before ever reaching `routed.route`, silently dropping it).
    return runCcdOr502(reply, body.enable === false
      ? CCD_ARGV.start(body.wrapper, body.project, workdir, route)
      : CCD_ARGV.enable(body.wrapper, body.project, workdir, route));
  });

  app.post('/api/sessions/:id/ensure', async (req, reply) => {
    const { id } = req.params as { id: string };
    // NOT behind `knownId`, whose census of 21 stays what `routes.test.ts`
    // measures: the route asks the registry-id predicate itself, first
    // (path-identity spec §2.3, as built). ccd's `cmd_ensure` binds its argument
    // literally and dies on an absent row, so this is no redirect today; the
    // check keeps a name ccd could read as a flag from ever reaching the argv.
    if (!isRegistryId(id)) return refuseRoute(reply, 'bad-session-id');
    // D-5242: an ASKED wake, never refused for the fleet-wide wake budget (the operator asked); `askedWake` above.
    await askedWake(id);
    return runCcdOr502(reply, CCD_ARGV.ensure(id));
  });

  app.post('/api/projects/:project/workspaces', async (req, reply) => {
    const { project } = req.params as { project: string };
    const body = (req.body ?? {}) as { route?: unknown; name?: unknown; wrapper?: unknown };
    const routed = parseOperatorRoute(reply, body.route);
    if (routed.reply !== null) return routed.reply;
    // NAMED WORKSPACES (S5): what to do with `name`/`wrapper` is `planCreate`'s (L1, `workspaceCreate.ts`), decided
    // before any argv exists; this handler only acts on it. `plain` is today's create, below, untouched.
    const plan = planCreate(project, body, {
      title: capSupported(deps.fleetState, WS_TITLE_CAP), wrapper: capSupported(deps.fleetState, WS_WRAPPER_CAP),
    });
    if (plan.kind === 'refuse') return refuseRoute(reply, plan.refusal.error, plan.refusal.extra);
    // The operator's create declares who made it (D-5301): `pwaDec`, the
    // human-driven routes' one dec, cap-gated so an old ccd gets the bare argv.
    // D-5369: the actor is the device actually used, not spec §8's literal
    // `--actor operator`.
    // Kit W3: every console create is minted with the plain role's kit (`routeWithKit` rules whether it rides).
    const route = routeWithKit(deps.coord, deps.fleetState, 'plain', project, routed.route);
    if (plan.kind === 'plain') return runCcdOr502(reply, CCD_ARGV.wsAdd(project, route, pwaDec(req)));

    // The title is resolved HERE, at the create, with the preview's own `resolveTitle`, so the one the board shows is
    // the one the sheet showed whenever Linear answers; every failure arm degrades to the offline title and the create
    // goes on (M5). It is sanitised inside `resolveTitle`, so ccd's control-character and byte-cap refusals cannot turn a
    // lookup into a 502. The id is ccd's `$project-$slug` (`cmd_ws_add`).
    const { title } = await resolveTitle(plan.name, plan.ask.ticket, {
      ccrcDir: deps.cfg.ccrcDir, rate: deps.linearRate ?? null, fetch: deps.linear?.fetch, timeoutMs: deps.linear?.timeoutMs,
    });
    // D-8147: in a PUBLIC project the slug (the branch) is the title's words, never the ticket id.
    let slug = plan.ask.slug;
    if (deps.coord !== undefined) {
      // A row that cannot be read is not "no key": the slug is the public branch, so the create is refused instead.
      let row: ReturnType<CoordStore['linkingOf']>;
      try { row = deps.coord.linkingOf(project); } catch { return refuseRoute(reply, 'unavailable'); }
      // Anything but a measured or chosen PRIVATE reading (unmeasured and failed ones included) counts as public.
      if (row.teamKey !== null && row.mode !== 'private') {
        // Only the project's own team's ticket is rewritten: a name like `phase-2` parses as a ticket but is no tracker id.
        if (plan.ask.ticket !== null && plan.ask.ticket.key.toUpperCase() === row.teamKey.toUpperCase()) {
          const words = publicTicketSlug(title, plan.ask.ticket, project);
          if (!words.ok) return refuseRoute(reply, words.error);
          slug = words.slug;
        }
        // The team's id anywhere else in the slug (`fix key-123 crash`) reaches the public branch just the same.
        const bare = slugWithoutTeamIds(slug, row.teamKey, project);
        if (!bare.ok) return refuseRoute(reply, bare.error);
        slug = bare.slug;
      }
    }
    const res = await deps.runCcd(CCD_ARGV.wsAddNamed(project, slug, { title, wrapper: plan.wrapper }, route, pwaDec(req)));
    if (res.ok) return { ok: true, id: workspaceId(project, slug), slug, title };
    const failure = classifyAddFailure(res);
    switch (failure.kind) {
      case 'slug-taken': return refuseRoute(reply, 'slug-taken');
      case 'bad-slug': return refuseRoute(reply, 'bad-slug');
      // `leftBehind` only when true: a pre-flight refusal keeps its body, and the post-worktree one is told apart by it.
      case 'account-refused': return refuseRoute(reply, 'account-refused', failure.leftBehind ? { reason: failure.reason, leftBehind: true } : { reason: failure.reason });
      case 'other': return ccd502(reply, res);
    }
  });

  /**
   * The project add (add-project spec 2026-11-04 §4). `planProjectAdd` (L1, `projectAdd.ts`) decides the body, the
   * `CCD_ARGV` entry it takes and, from the deployed ccd's caps, whether it can be sent; ccd's `project-add` is the only
   * writer of the new directory. On success the walk cache is dropped, so the next `GET /api/projects` lists the new
   * project rather than up to `PROJECT_WALK_TTL_MS` later; so it is on `outcome-unknown` (a lost answer: the box may
   * have added it), so the sheet's re-read shows what the box holds. NOT in `auth/gate.ts`'s EXEMPT table — session-gated
   * when armed, open dark, like the pool route below. NO BOX TOKEN: this is fleet control, not a coordination write.
   */
  app.post('/api/projects', async (req, reply) => {
    const plan = planProjectAdd(req.body, deps.fleetState);
    if (plan.kind === 'refuse') return refuseRoute(reply, plan.error);
    const res = await deps.runCcd(plan.argv);
    if (!res.ok) {
      const failure = classifyProjectAddFailure(res);
      if (failure === 'other') return ccd502(reply, res);
      if (failure === 'unknown') projectWalk.drop();
      return refuseRoute(reply, failure === 'exists' ? 'project-exists' : 'outcome-unknown');
    }
    projectWalk.drop();
    watcher?.linkTeamsSoon([plan.name]);   // D-8405: a project that appears is linked now, not at the next sweep
    return { ok: true, name: plan.name, source: plan.source } satisfies ProjectAddAnswer;
  });

  /**
   * The project's pool tag (account pools, spec §5.4.2). `{ pool: string }`
   * tags, `{ pool: null }` clears.
   *
   * THE TERNARY PICKS THE ENTRY, not a verb interpolated into an array —
   * `start`/`enable`'s rule (`ccdargv.ts:181`), so both spellings are
   * enumerated by `whitelist-subset.test.ts`.
   *
   * `:project` GOES THROUGH UNVALIDATED, exactly as `/workspaces` above sends
   * it: `_ws_project_valid` on the box is the grammar and the authority, and
   * this server's own reader never joins a request-supplied name into a path
   * (`poolFor` is a Map lookup against names a LISTING returned), so nothing
   * here can escape `pools/`. `isSafeProjectSegment`'s stricter grammar
   * deliberately does not enter — it refuses a leading `-`/`_` that ccd
   * accepts, and applying it would make some taggable projects untaggable from
   * the phone.
   *
   * THE 200 IS MEASURED, NOT ECHOED. Unlike `$REG/coordinator-paused`, this
   * file IS under the agent's read roots, so the truthful answer is available
   * before the reply leaves — and `requested` would report a tag the box may
   * have declined to write. The re-read is a fresh `readdir` + one read, on a
   * route a human taps.
   *
   * NOT in `auth/gate.ts`'s EXEMPT table — session-gated when armed, open dark,
   * like `/workspaces` and `/swap`. NO BOX TOKEN: this is fleet control, not a
   * coordination write.
   */
  app.post('/api/projects/:project/pool', async (req, reply) => {
    const { project } = req.params as { project: string };
    const body = (req.body ?? {}) as { pool?: unknown };
    if (body.pool !== null && typeof body.pool !== 'string') {
      return reply.code(400).send({ ok: false, error: 'bad-request' });
    }
    if (body.pool !== null && !POOL_NAME_RE.test(body.pool)) {
      return reply.code(400).send({ ok: false, error: 'bad-pool-name' });
    }
    const argv = body.pool === null
      ? CCD_ARGV.projectPoolClear(project)
      : CCD_ARGV.projectPoolSet(project, body.pool);
    if (!ccdCan(deps.fleetState, body.pool === null ? 'projectPoolClear' : 'projectPoolSet')) {
      return reply.code(501).send({ ok: false, error: 'unsupported' });
    }
    const res = await deps.runCcd(argv);
    if (!res.ok) return reply.code(502).send({ ok: false, stderr: withoutCcdRefusal(res.stderr) });
    const measured = poolFor(await readProjectPools(
      deps.io,
      deps.cfg,
      (timeoutMs, signal) => deps.io.readdir(deps.cfg.registryDir, timeoutMs, signal),
      PROJECT_POOLS_REQUEST_BUDGET_MS,
    ), project);
    // A WARNING, never a refusal (O4): this box's `accounts.json` is one of two
    // hand-owned copies and can lag the fleet's, so "no account carries that
    // name" is a thing worth saying and not a thing worth blocking on.
    const warn = body.pool !== null && !poolRostered(deps.cfg.roster, body.pool);
    return { ok: true, pool: measured, ...(warn ? { warning: 'unknown-pool' as const } : {}) };
  });

  /**
   * An account's pool membership (account pools, design 2026-09-18 §5.5).
   * `{ pools: [] }` clears.
   *
   * THE STANCE IS THE PROJECT-POOL ROUTE'S, copied deliberately: NOT in
   * `auth/gate.ts`'s EXEMPT table — session-gated when armed, open dark. NO BOX
   * TOKEN: this is fleet control, not a coordination write.
   *
   * THE 200 IS MEASURED, NOT ECHOED — and here the measurement is cheap and
   * exact, because the authority is this box's own coord.db, not a file on the
   * fleet. The epoch returned is re-read from `pool_epoch` after the write.
   *
   * `:id` IS VALIDATED against {@link ACCOUNT_ID_RE}, 400 `bad-account-id` —
   * NOT unvalidated the way `:project` is next door (review round 1, I5).
   * `:project` is safe unvalidated because nothing downstream joins it into
   * anything but a Map lookup; this `:id` becomes a KEY IN THE POOL-EPOCH
   * DOCUMENT `ccd-pool-sync` renders, and that document's grammar refuses the
   * WHOLE thing — not just the one bad row — on an id off-grammar (measured:
   * `acct%20a` poisons the document, every node then reads `unmeasured`,
   * keeps its stale projection and retries every 60s indefinitely). An id
   * OFF THIS GRAMMAR is refused before it ever reaches the store; an id ON
   * the grammar that no ROSTERED account carries is still a WARNING, not a
   * refusal — this box's `accounts.json` is one of two hand-owned copies and
   * can lag the fleet's, so "no such account here" may be about to become
   * false.
   *
   * NO NUDGE. Convergence is owned by `ccd-pool-sync.timer`'s pull (ruling R2);
   * the fleet honours this within `OnUnitActiveSec=60s`, and the PWA shows
   * `epoch N / observed M` so the lag is visible rather than mysterious.
   */
  app.post('/api/pools/accounts/:id', async (req, reply) => {
    // `notConfigured` is a LOCAL const inside `coord/routes.ts:448`, not an
    // export — these routes live in `server.ts`, so the 501 is spelled here.
    if (!deps.coord || !deps.poolEdgeLog) {
      return reply.code(501).send({ ok: false, error: 'not-configured' });
    }
    const { id } = req.params as { id: string };
    if (!ACCOUNT_ID_RE.test(id)) {
      return reply.code(400).send({ ok: false, error: 'bad-account-id' });
    }
    const body = (req.body ?? {}) as { pools?: unknown };
    if (!Array.isArray(body.pools) || body.pools.some((p) => typeof p !== 'string')) {
      return reply.code(400).send({ ok: false, error: 'bad-request' });
    }
    const pools = body.pools as string[];
    // POOL_NAME_RE imported from shared/roster.ts, never re-spelled here.
    if (pools.some((p) => !POOL_NAME_RE.test(p))) {
      return reply.code(400).send({ ok: false, error: 'bad-pool-name' });
    }
    // NO length>1 PRE-CHECK HERE (review round 1, Minor 7 — dropped): it used
    // to re-spell the store's own one-pool-per-account rule under a SECOND
    // error token (`one-pool-per-account`), a second vocabulary for one
    // condition, and it made `setAccountPools`'s real refusal branch below
    // unreachable through this route, so the "never a silent 200" test could
    // only prove the PRE-CHECK worked, not the discrimination. The store
    // (`multi-pool-not-supported`, `SET_ACCOUNT_POOLS_REFUSE_CODES`) is the
    // one place wave 1's one-pool-per-account rule is now spelled.
    const written = deps.coord.setAccountPools(
      // `addedBy` is NULL on this path and that is a real answer, not a gap:
      // there is no session-id accessor on an armed request here, and identity
      // on this fleet is ATTRIBUTION, never authentication. A later wave that
      // wants a name must add a reader, not guess one.
      { accountId: id, pools, addedBy: null }, deps.poolEdgeLog);
    // THE OBLIGATION THE TYPE SYSTEM WILL NOT ENFORCE (store.ts:138-143,
    // :172-177): `written` MUST be bound and its `.ok` discriminated before any
    // effect is drawn from it — discarding the call outright compiles clean and
    // silent, and a refusal would then read as a success.
    if (!written.ok) {
      return reply.code(400).send({ ok: false, error: written.error, pools: written.pools });
    }
    const measured = deps.coord.poolEpoch();
    // `roster.byId`, not `.accounts.some(...)` (review round 1, Minor 11): the
    // index this Map exists for, rather than a linear scan that reimplements it.
    const warn = !deps.cfg.roster.byId.has(id);
    return {
      ok: true, epoch: measured.epoch,
      ...(warn ? { warning: 'unknown-account' as const } : {}),
    };
  });

  /**
   * The projection `ccd-pool-sync` pulls. DUAL-CREDENTIAL, the `GET /api/feed`
   * shape: a session for the PWA, the box token for the fleet's sync script.
   *
   * ALWAYS EMITTED, even when nothing is tagged. `accounts: {}` means SYNCED,
   * NOTHING TAGGED; no document at all means NEVER SYNCED, which the node reads
   * as `unreadable` and refuses into a tagged project. Folding those two would
   * silently lift every constraint on a cold node — the EKS default path.
   *
   * EMITS THE RESOLVED POOL, central-if-present-else-declared, not central
   * edges alone (review round 3, W1 — the fail-open the whole wave missed).
   * MEASURED: `_acct_pool_state` in `ccd/ccd` reads ONLY `$REG/pool-epoch`
   * — Task 2 deliberately stopped `_pool_ok` consulting the declared
   * `accounts.sh` tag at placement — so an id this document omitted read
   * `untagged` on the fleet. Emitting central edges alone meant a DECLARED-only
   * account (no central row) vanished from the document entirely: `ccd`
   * answered `untagged` and SERVED a project the server's own
   * `resolvedAccountPool` would answer `tagged` and 409 — the declared
   * constraint enforced by the server and NOT by the fleet, spec §5.6 rule 2's
   * fail-open arriving through the new path instead of the old one it was
   * written to close. The document GRAMMAR is unchanged (still `acct <id>
   * <pool>` lines, one per tagged account) — only WHICH accounts and WHICH
   * pool value are chosen, so `ccd-pool-sync`'s renderer and
   * `_acct_pool_state`'s reader need no edit and neither of those closed
   * tasks reopens.
   *
   * WHAT THIS CHANGES ABOUT `epoch` (review round 4, P5 — recorded, not a
   * defect): before W1, `accounts` derived SOLELY from `pool_edges`, every
   * mutation of which bumps `poolEpoch()` — so `epoch` changing was a
   * reliable proxy for "this document's content changed". `accounts` now
   * ALSO derives from `deps.cfg.roster` (read at boot from `accounts.json`,
   * which carries no epoch of its own), so a DECLARED-pool edit changes this
   * response while `epoch` stands still — a live document can now read
   * `epoch 0` with a real `acct` row, which was structurally impossible
   * before this round. Nothing downstream breaks: `ccd-pool-sync` pulls on
   * a timer regardless of whether `epoch` moved, and `_acct_pool_state`
   * parses only the `epoch`/`issued`/`lease` lines plus whichever `acct`
   * rows are present, never diffing against a remembered epoch. But the
   * PWA's `epoch N / observed M` staleness indicator (design §5.9) no
   * longer implies "the fleet's document matches this response" — it now
   * means "the fleet has pulled since the last CENTRAL change", and says
   * nothing about a declared-only edit made since. That indicator was
   * already ruled a staleness signal rather than a health one; this makes
   * it weaker still, and a future reader of it should know that before
   * trusting it further than "the timer is still running".
   *
   * AUTHENTICATE BEFORE `not-configured` (review round 1, I3+I4 — fixed;
   * this route is EXEMPT-BUT-AUTHENTICATED in `auth/gate.ts`, so its own check
   * is the ONLY door on an armed box, and answering `501` to an anonymous
   * caller before that check ran would be an information leak the route's own
   * comment and EXEMPT reason both claimed did not exist). `GET /api/feed`
   * does this for the identical reason — `coord/routes.ts:2533-2551`'s own
   * comment: "Authenticate before `not-configured`, preserving the global
   * gate's information boundary on an armed box."
   *
   * `leaseUntil`/`issuedAt` are UNIX SECONDS, not milliseconds (review round 1,
   * C1 — CRITICAL, fixed). Every reader in the tree (`_acct_pool_state`'s
   * lease check, `now > lease`) compares in seconds; emitting `Date.now()` (ms) made
   * the `stale` arm unreachable for ~56,700 years, pinning
   * `POOL_LEASE_MS`'s whole dial to "a dead control plane's last projection
   * is enforced forever" — exactly the hazard spec §5.8 exists to bound.
   * `pool-accounts-route.test.ts`'s cross-side test feeds this route's own
   * output through `ccd-pool-sync`'s real python renderer to keep this from
   * silently drifting back to milliseconds.
   */
  app.get('/api/pools/epoch', async (req, reply) => {
    // The `GET /api/feed` guard, copied shape-for-shape (coord/routes.ts:2533-2551):
    // session FIRST, box token as the fallback, 401 only when both fail —
    // and BEFORE the `not-configured` check below, on that same route's
    // reasoning.
    if (deps.cfg.authEnabled) {
      const session = sessionAuth(req);
      if (session.reason !== 'session') {
        const token = checkMailToken(deps.mailToken ?? null, req.headers[MAIL_TOKEN_HEADER], 'GET /api/pools/epoch');
        if (token !== 'ok') {
          return reply.code(401).send({ ok: false, error: 'unauthenticated', verdict: session.verdict });
        }
      }
    }
    if (!deps.coord) return reply.code(501).send({ ok: false, error: 'not-configured' });
    const { epoch, issuedAt } = deps.coord.poolEpoch();
    const edges = deps.coord.accountPoolEdges();
    // THE UNION, not `edges.keys()` alone: a DECLARED-only account (roster
    // `pool` set, no `pool_edges` row) must still appear here, or it silently
    // reads `untagged` on the fleet (W1). A central edge can also name a
    // wrapper this box's roster does not carry (spec §3.3, O4), which is why
    // the roster side of the union is `.accounts`, not filtered to home-able.
    const ids = new Set<string>([...deps.cfg.roster.accounts.map((a) => a.id), ...edges.keys()]);
    const accounts: Record<string, { pools: string[] }> = {};
    for (const id of ids) {
      // `resolvedAccountPool` — the SAME function the ranking forecast
      // (`GET /api/projects`, `GET /api/accounts`) uses — decides this
      // document's central/declared choice. Omits exactly the accounts
      // `resolvedAccountPool` calls `untagged` — no central row AND no
      // declared `pool` — which is the one case this document has always
      // left out.
      //
      // CORRECTED (review round 4, P2): this comment used to claim
      // `refusePool` also calls `resolvedAccountPool`, "so this document's
      // central/declared choice can never drift from what those two
      // decide." False — `refusePool` calls `poolVerdict`, which re-spells
      // the precedence INLINE rather than composing `resolvedAccountPool`
      // (`poolrule.ts:96-102`'s own docstring gives the reason: a central
      // edge must decide even for a wrapper this box's roster does not
      // carry, which `resolvedAccountPool` cannot answer without an
      // `AccountDef`-shaped id lookup `poolVerdict` does not want to do
      // twice). So precedence is spelled TWICE, not once — this document
      // and `GET /api/projects`/`GET /api/accounts` through
      // `resolvedAccountPool`, `refusePool` through `poolVerdict` — kept
      // equal by TEST COVERAGE (a flip in either spelling reds 3 tests
      // across `pools.test.ts`/`pool-accounts-route.test.ts`), not by
      // construction. There is no compiler-enforced guarantee here that the
      // two can never drift.
      const resolved = resolvedAccountPool(id, deps.cfg.roster.byId.get(id), edges);
      if (resolved.state === 'tagged') accounts[id] = { pools: [...resolved.pools] };
    }
    // ABSOLUTE, ISSUED FROM THIS BOX'S CLOCK (item 10): `leaseUntil` is a
    // UNIX-seconds timestamp, not a duration, and it travels the wire as one.
    // `ccd/ccd`'s `_acct_pool_state` compares it against ITS OWN `date +%s`
    // on the fleet box — nothing resynchronises the two clocks in between —
    // so any clock skew between this server box and the fleet box shifts the
    // whole staleness dial directly: a fleet box running fast reads `stale`
    // early, one running slow serves a projection past this box's own idea
    // of the lease. NTP-typical skew is noise against the 15-minute default,
    // but a badly drifted box is a silent input to §5.8's dial that nothing
    // here measures or reports.
    const nowS = Math.floor(Date.now() / 1000);
    return {
      epoch,
      issuedAt: Math.floor(issuedAt / 1000),
      leaseUntil: nowS + Math.floor(POOL_LEASE_MS / 1000),
      accounts,
    };
  });
  // The operator's runway read (serviceability PR B; the home plan's question 6): session-gated, masked, read-only.
  registerPoolRunwayRoute(app, { roster: () => deps.cfg.roster, limits: () => readLimits(deps.io, deps.cfg), coord: deps.coord, clock: { wall: () => deps.time.clock.wall() } });

  /**
   * The wrapper a legacy stop names: the ORIGINAL one baked into the id when the id ends in `-<project>`, else the
   * row's `.wrapper`. One rule, read by `stopArgvFor`, which composes the pair, and by `stopPairRefused`, which vets
   * it first, so the part the check reads is the part the argv carries.
   */
  function stopPairWrapper(id: string, rec: SessionRecord, identity: { wrapper: string }): string {
    return id.endsWith(`-${rec.project}`) ? id.slice(0, id.length - rec.project.length - 1) : identity.wrapper;
  }

  /**
   * True when a stop of this row would hand `CCD_ARGV.stopPair` a pair that is not the id, or a part that is not a
   * registry id (path identity W1a, a coordinator ruling at plan review).
   *
   * THE PAIR IS THE ID, and that clause is the rule that does the work. ccd recomputes `<wrapper>-<project>`, so an
   * id that does not end in `-<project>` makes the pair name a different session (a workspace row whose `.workspace`
   * read failed reads as legacy, and its pair would stop the project's main checkout; a legacy row whose `.project`
   * is absent or unreadable reads as `project = id`, and its pair would stop `<wrapper>-<id>`). Those are exactly the
   * fallback-arm rows, whose wrapper would be the row's `.wrapper`: the clause refuses every one, so that fallback
   * never reaches `stopPair`, and the pair it carries is always the id split at its `-<project>` suffix. Refusing it
   * changes no well-formed stop, because an id ending in `-<project>` always equals its pair.
   *
   * THE PARTS stay checked, as defence in depth: each part must pass `isRegistryId` (the session-id charset, which has
   * no `=`, and no leading `-` or `.`), though a part reading `--surface=<word>`, which `cmd_stop`'s `--surface=*` arm
   * strips from ANY position to make the pair a one-argument stop of the OTHER token, is always on the fallback arm,
   * where the pair clause refuses alone, and on the prefix arm neither part can hold `=`, being a piece of the id the
   * caller already vetted.
   * - The project clause is defence in depth. ccd refuses a dash-leading project only once ccd's own half of the id
   *   gate lands (W1b); until then this clause refuses a row whose id ends in `-<project>` with a project that is not
   *   a registry id (`demo-a--x` with `.project` `-x`), which the pair clause passes.
   * - The wrapper clause is an equivalent mutant, kept as the part check's other half. On the fallback arm the pair
   *   clause refuses on its own (`<wrapper>-<project>` ends in `-<project>`, so it never equals an id that does not);
   *   on the prefix arm the wrapper is a non-empty prefix of an id the caller already vetted with `isRegistryId`, so
   *   it passes. Deleting the clause changes no outcome.
   *
   * Both callers of `stopArgvFor` ask this in their identity arm and answer what an unmeasured identity field
   * answers, 502 `registry-unmeasurable`, with no argv composed; the archive door asks it before its turn read, its
   * claim reads and the programme's end. A workspace row is never refused here: it stops by its id, which each
   * caller's id gate has already vetted.
   */
  function stopPairRefused(id: string, rec: SessionRecord, identity: { wrapper: string }): boolean {
    if (rec.workspace !== null) return false;
    const wrapper = stopPairWrapper(id, rec, identity);
    return !isRegistryId(wrapper) || !isRegistryId(rec.project) || `${wrapper}-${rec.project}` !== id;
  }

  /**
   * The stop argv — ONE spelling, two callers, both the PWA's own controls: `POST /api/sessions/:id/stop` ("Stop only",
   * offered after an archive refusal the phone cannot fix) and the archive door (workspace lifecycle §5.2), which stops
   * a main checkout, or a busy session the operator chose to interrupt.
   *
   * `pwa` is hard-coded here, not threaded from the request: both callers are
   * the PWA's own buttons (grep confirms it — nothing else in server/ or pwa/
   * reaches CCD_ARGV.stopId/stopPair), so there is no other identity this
   * declaration could honestly carry. `null` — omit the flag — when the
   * deployed ccd is not KNOWN to understand it (fix round 2, task 14,
   * Important #1): a bare `['stop', id]` is what every ccd generation has
   * always understood, where a flagged argv against an old one misparses —
   * measured on the old trailing spelling `['stop', id, '--surface', 'pwa']`,
   * it stopped a session named `<id>---surface`: exit 0, nothing real
   * touched, and the caller reads that as success. This is the
   * deploy-ordering hazard `deploy/deploy.sh` itself does not close (the
   * agent target installs `ccd`; the default server target never does, and
   * neither cross-checks the other's version), so the check has to live here
   * instead of being a rollout note.
   *
   * With the capability, the pair LEADS the id (path identity W1a, spec §2.3,
   * §2.4): `['stop', '--surface', 'pwa', id]` for a workspace id and
   * `['stop', '--surface', 'pwa', w, p]` for a legacy one. With the id first,
   * an id spelled `--surface` became a stop of `pwa`; with the pair first,
   * ccd consumes the pair and refuses that id by usage. Both callers refuse
   * such an id before this runs (`/stop` through `readSessionRecord`'s
   * `bad-id`, the archive door through `knownId`); the order is the lock
   * behind them, argued once on `CCD_ARGV.stopId`.
   *
   * A legacy row's PAIR PARTS are vetted before this runs as well: both
   * callers ask `stopPairRefused` (above) in their identity arm and answer
   * 502 `registry-unmeasurable` for a wrapper part or project part that is
   * not a registry id, so `stopPair` below never carries one.
   *
   * A `function` declaration on purpose: `verb-gate.test.ts` reads a call site's skew gate off its enclosing
   * function, and `stop` is ungated by decision (every ccd generation has the verb), as it was inside `/stop`.
   */
  function stopArgvFor(id: string, rec: SessionRecord, identity: { wrapper: string }): CcdArgv {
    const surface = stopSurfaceSupported(deps.fleetState) ? 'pwa' : null;
    // A workspace id is `<project>-<slug>` and encodes no wrapper at all, so
    // there is nothing to reverse: the prefix rule below would fall through to
    // identity.wrapper and ccd would recompute `<wrapper>-<project>` — a
    // DIFFERENT, live session, killed while the workspace kept running and
    // the PWA reported success. ccd stop's one-argument form takes the id
    // whole.
    if (rec.workspace !== null) return CCD_ARGV.stopId(id, surface);
    // Legacy ids DO encode a wrapper, and ccd stop's two-argument form
    // recomputes them — so it needs the ORIGINAL wrapper baked into the id, not
    // identity.wrapper, which a prior swap flips to the new account while the
    // id/tmux name keep the old prefix. `stopPairWrapper` holds that rule, and
    // both callers have already asked `stopPairRefused` of the same two parts.
    const originalWrapper = stopPairWrapper(id, rec, identity);
    return CCD_ARGV.stopPair(originalWrapper, rec.project, surface);
  }

  /** The turn reads' deps — `liveRowFor` and `turnVerdictFor` live in `turnverdict.ts`, their one home (D-5238), and
   *  read the watcher's newest pane-scraped pieces through thunks at call time. */
  const turnReads = turnReadDeps(deps, watcher);

  /** D-8199: the claims reads and the move, as the archive and stop doors hand them to their deciders — the binding read
   *  and `reclaim.ts#moveClaims` over this server's store, registry and tmux. Called inside the coordination serialiser. */
  const claimsPort = (coord: CoordStore, id: string): ClaimsCoordPort => ({
    bindingsOf: (sid) => coord.bindingsOf(sid),
    moveClaims: (choice, claimed) => moveClaims({ coord, io: deps.io, cfg: deps.cfg, tmux: deps.tmux, otherLaneReads }, id, choice, claimed),
  });

  app.post('/api/sessions/:id/stop', async (req, reply) => {
    const { id } = req.params as { id: string };
    // C0.3: one session's own row, not the whole registry.
    const read = await readSessionRecord(deps.io, deps.cfg, id);
    switch (read.kind) {
      case 'found': break;
      // Fix (blocking review finding 3): `unlistable` is the SAME
      // registry-unmeasurable fact the identity gate below already answers
      // 503 for — the whole-fleet cousin of a degraded row, and just as much
      // not a proof this session is unknown ("404 would be a LIE" applies
      // here too: the whole-fleet collapse proves nothing about THIS id one
      // way or the other). Only `absent` — a listing that plainly does not
      // name this id at all — earns the terminal unknown-session answer; a
      // route that answered 404 for both would be reopening the exact
      // overloaded-null this 502 gate exists to close, one branch over.
      case 'unlistable': return refuseRoute(reply, 'registry-unmeasurable');
      case 'absent': case 'unmeasurable': return refuseRoute(reply, 'unknown-session');
      // This read is the ONLY gate in front of `stopArgvFor` (spec §2.3), so an id `isRegistryId` refuses
      // is refused here, before any argv: 400, this file's request-shape word, never a proven absence's 404.
      case 'bad-id': return refuseRoute(reply, 'bad-session-id');
      default: {
        const _x: never = read;
        return refuseRoute(reply, 'internal', { kind: (_x as { kind: string }).kind });
      }
    }
    // REFUSE, not degrade: this is identity, and stopPair below RECOMPUTES a
    // wrapper/project pair from these very fields to kill a tmux session by
    // name. Two unmeasured fields could otherwise conspire to name the WRONG
    // session — 404 unknown-session would be a LIE (the row is right there,
    // just unmeasured), so this answers 502, the fleet's own
    // registry-unmeasurable shape, instead. A legacy row whose pair part is
    // not a registry id (`stopPairRefused`) is refused the same way: a
    // measured field that would aim the stop at a session nobody named is no
    // more an identity than an unmeasured one.
    const identity = measuredIdentity(read.record);
    if (identity === null || stopPairRefused(id, read.record, identity)) {
      return refuseRoute(reply, 'registry-unmeasurable');
    }
    const rec = read.record;
    // D-8199: a session that claims open runs is asked what happens to them before it is stopped (`decideStopClaims`),
    // on the coordination serialiser; a stop that is half of a restart (`restart`, the id is kept) asks nothing. The
    // body is read after the identity gates, so a refused id or row moves nothing.
    const flags = stopFlags(req.body);
    if (flags === null) return refuseRoute(reply, 'bad-request');
    const coord = deps.coord;
    const claims = coord === undefined ? { ok: true as const, moved: null }
      : await coordRoutes.serial(() => decideStopClaims(claimsPort(coord, id), id, flags));
    if (!claims.ok) {
      const { ok: _ok, error, ...extra } = claims.reply.body as { ok: false; error: RouteRefusal } & Record<string, unknown>;
      return refuseRoute(reply, error, extra);
    }
    // `claimsUnreadable`: the store could not be read, so nothing was moved and the stop goes through regardless — the
    // escape hatch never fails shut (`decideStopClaims`).
    const movedSpread = { ...(claims.moved !== null ? { moved: claims.moved } : {}),
      ...('claimsUnreadable' in claims && claims.claimsUnreadable !== undefined ? { claimsUnreadable: claims.claimsUnreadable } : {}) };
    // The argv is `stopArgvFor`'s (above), shared with the archive door: `--surface` and the two id shapes are argued
    // there.
    // A stop that failed after the claims moved says so (`moved`), as the archive door's answers do.
    return runCcdOr502(reply, stopArgvFor(id, rec, identity), movedSpread);
  });

  // Attachment upload: stage the bytes under ~/.cc-clips/<id>/ and return the
  // path. Nothing is typed into the session — the prompt route injects it at
  // send. Images and documents take the SAME lane: the server has no decoder
  // for either, and a document's whole point is that it arrives byte-identical.
  app.post('/api/sessions/:id/upload', async (req, reply) => {
    const { id } = req.params as { id: string };
    // Both gates run BEFORE req.file(). Replying without consuming the multipart
    // body can cost the client the JSON response, so drain first — same reason
    // the 415 path below calls part.file.resume().
    if (!isSafeSessionId(id)) {
      req.raw.resume();
      return reply.code(400).send({ ok: false, error: 'bad-session-id' });
    }
    if (!(await knownId(id))) {
      req.raw.resume();
      return reply.code(404).send({ ok: false, error: 'unknown-session' });
    }
    const part = await req.file();
    if (!part) return reply.code(400).send({ ok: false, error: 'bad-request' });
    const filename = part.filename ?? '';
    // The EXTENSION decides, never the part's Content-Type: a client picks that
    // and a phone's is routinely wrong or absent for documents (a .md arrives as
    // text/markdown, text/plain or '' depending on the OS). The extension is also
    // what the stored name, the clip route's MIME table and CLIP_PATH_RE all key
    // on, so gating on anything else would admit a file the rest cannot serve.
    const m = UPLOAD_EXT_RE.exec(filename);
    if (!m) {
      part.file.resume();   // drain the rejected stream so the request finishes cleanly
      return reply.code(415).send({ ok: false, error: 'unsupported-type' });
    }
    const data = await part.toBuffer();
    if (data.byteLength > MAX_UPLOAD_BYTES) {
      return reply.code(413).send({ ok: false, error: 'too-large' });
    }
    // `now` and `rand` keep their defaults — the stem is the only thing this
    // call has to say, and it is what makes four staged documents tellable
    // apart once they are four paths in one prompt.
    const clip = await stageUpload(
      deps.io, deps.cfg, id, data, m[1]!.toLowerCase(), undefined, undefined, clipStem(filename),
    );
    return { ok: true, clip };
  });

  // Thumbnails for sent messages. Names are unique, so the bytes behind one can
  // never change — hence `immutable`.
  app.get('/api/sessions/:id/clip/:name', async (req, reply) => {
    const { id, name } = req.params as { id: string; name: string };
    if (!isSafeSessionId(id) || !CLIP_NAME_RE.test(name)) {
      return reply.code(400).send({ ok: false, error: 'bad-request' });
    }
    // `ccd stop` leaves the registry entry, so a stopped session's thumbnails
    // still resolve.
    if (!(await knownId(id))) return reply.code(404).send({ ok: false, error: 'unknown-session' });
    let file: string;
    try {
      file = clipPath(deps.cfg.clipsDir, id, name);
    } catch {
      return reply.code(400).send({ ok: false, error: 'bad-request' });
    }
    const r = await deps.io.readFileB64Measured(file);
    if (!r.ok) {
      // THREE facts, three answers. 404 asserts the clip does not exist and is
      // now said only when the read PROVED it. An over-cap clip is a real file
      // this transport cannot carry — 413, the same status the upload route
      // gives the same ceiling (`MAX_UPLOAD_BYTES`, server.ts:2152-2153), with
      // the measured size when the agent sent one. Everything else — a dropped
      // agent round trip, a whitelist refusal, an EACCES — is 502, matching
      // `GET /api/peers?of=`'s `registry-unmeasurable` rather than
      // manufacturing an absence out of a failure to look (D-114); this route
      // used to fold all six conditions into one 404 (D-1402).
      if (r.reason === 'absent') return reply.code(404).send({ ok: false, error: 'not-found' });
      if (r.reason === 'too-large') {
        return reply.code(413).send({ ok: false, error: 'too-large', ...(r.size !== null ? { bytes: r.size } : {}) });
      }
      return reply.code(502).send({ ok: false, error: 'clip-unmeasurable' });
    }
    const ext = name.slice(name.lastIndexOf('.') + 1).toLowerCase();
    return reply
      .type(CLIP_MIME[ext] ?? 'application/octet-stream')
      // These are bytes a client uploaded, served back from the app's OWN
      // origin. `CLIP_MIME` names no script type and never should, but that is
      // only half of it: without `nosniff` a browser may decide for itself that
      // a `text/plain` clip is really HTML and run it here. Cheap before
      // documents were admitted, load-bearing now that the store holds text the
      // user wrote.
      .header('x-content-type-options', 'nosniff')
      .header('cache-control', 'private, max-age=31536000, immutable')
      .send(Buffer.from(r.dataB64, 'base64'));
  });

  app.post('/api/sessions/:id/swap', async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as { wrapper?: unknown; crossPool?: unknown; interrupt?: unknown };
    if (typeof body.wrapper !== 'string' || body.wrapper.length === 0) {
      return reply.code(400).send({ ok: false, error: 'bad-request' });
    }
    // D-5240: `interrupt: true` is the operator's consent to lose a MEASURED turn ("swap anyway"). It reaches ccd as
    // `--interrupt` only on a box that advertises `swap-busy-v1`; an older ccd gets the old argv, which refuses nothing.
    const interrupt = body.interrupt === true;
    const consentArgv = interrupt && capSupported(deps.fleetState, SWAP_BUSY_CAP);
    // ONE queued invocation for both arms (D-2177, below), and since D-5240 one turn gate (below) — the only
    // server-side preflight they share. A declared crossing asks the registry-id predicate of its id first (400
    // `bad-session-id`), then gets the 501 skew refusal, and deliberately skips the pool verdict;
    // ccd re-measures session and tag on the fleet box. The ordinary arm owns
    // the pool refusal; both own the early 404/503 ladder, the crossing since D-5240 (D-5379), whose turn gate needs the row.
    // Every applicable refusal is
    // decided BEFORE queue entry. `lifecycle.test.ts` pins ordinary-arm queueing;
    // `swap-route-pool.test.ts` pins crossing-arm queueing and each arm's
    // applicable held-slot refusals (D-1684, D-2468, D-2481); `swap-route-busy.test.ts` the turn gate (D-5240).
    const cross = body.crossPool === true;
    if (cross) {
      // FIRST in this arm, ahead of the skew gate (path-identity spec §2.3, as
      // built), so a crossing with a bad id answers 400, never the 501. The
      // shared `readSessionRecord` below refuses the same id as `bad-id`, but
      // only after the skew gate. It sits in the arm, not at the route's head,
      // where it would also answer for the ordinary arm and mask that arm's own
      // read.
      if (!isRegistryId(id)) return refuseRoute(reply, 'bad-session-id');
      // The declared crossing skips the verdict entirely — that IS the
      // override. It does not skip the SKEW gate: `capSupported` refuses on no
      // evidence, for the reason spelled out on `CCD_ARGV.swapCross`. An
      // undecidable tag still stops the swap, one box over: `cmd_swap`'s own
      // guard dies on it with or without the flag, and that reaches the caller
      // as a 502 carrying ccd's sentence.
      if (!capSupported(deps.fleetState, POOLS_CAP)) {
        return reply.code(501).send({ ok: false, error: 'unsupported' });
      }
    }
    // The row: for the ordinary arm's `project` (the pool refusal) and for both arms' turn gate. `readSessionRecord`
    // reads one id, not the fleet; the ladder is `/stop`'s because an unlistable registry proves nothing about THIS
    // id and 404 would be a lie.
    const read = await readSessionRecord(deps.io, deps.cfg, id);
    switch (read.kind) {
      case 'found': break;
      case 'unlistable': return refuseRoute(reply, 'registry-unmeasurable');
      case 'absent': case 'unmeasurable': return refuseRoute(reply, 'unknown-session');
      // The ordinary arm's id gate (spec §2.3): an id `isRegistryId` refuses is a malformed request.
      case 'bad-id': return refuseRoute(reply, 'bad-session-id');
      default: {
        const _x: never = read;
        return refuseRoute(reply, 'internal', { kind: (_x as { kind: string }).kind });
      }
    }
    // D-5242: an ASLEEP row (`ccd hibernate`'s `.hibernated`) has no running session to move, on either arm and whatever
    // the consent — and its turn reads `unmeasured`, which would answer the misleading `status-unknown`. Wake it first.
    if (read.record.hibernatedAt !== null) return refuseRoute(reply, SWAP_REFUSALS.hibernated);
    if (!cross) {
      // The pool verdict is a best-effort early refusal: it avoids
      // queueing a swap that is already known to violate the pool rule. The
      // queue wait can stale this snapshot, so `cmd_swap` re-measures and is the
      // authoritative gate at execution time.
      const pool = poolFor(await readProjectPools(
        deps.io,
        deps.cfg,
        (timeoutMs, signal) => deps.io.readdir(deps.cfg.registryDir, timeoutMs, signal),
        PROJECT_POOLS_REQUEST_BUDGET_MS,
      ), read.record.project);
      // The session's own side: its set when its route record carries one, else the project's (C46, `sessionPoolSideOf`).
      const refused = refusePool(reply, body.wrapper, sessionPoolSideOf(read.record.route, pool));
      if (refused) return refused;
    }
    // D-5240: the turn gate, archive's fail-closed `turnVerdictFor` under archive's consent rule (`swapTurnRefusal`):
    // `busy` without consent is `409 session-busy`, `unmeasured` is `409 status-unknown` with or without it. Read here,
    // before the queue, and again inside the job, so a turn that began during the wait is refused the same way. An
    // identity field that could not be read is `/archive`'s 502 (D-5380, D-5971): the turn reads need the uuid.
    const identity = measuredIdentity(read.record);
    if (identity === null) return refuseRoute(reply, 'registry-unmeasurable');
    const rec = read.record;
    const turnRefusal = async (): Promise<SwapRefusal | null> =>
      swapTurnRefusal(await turnVerdictFor(turnReads, rec, identity.uuid), interrupt);
    const early = await turnRefusal();
    if (early !== null) return refuseRoute(reply, early);
    const wrapper = body.wrapper;
    const argv: CcdArgv = cross
      ? (consentArgv ? CCD_ARGV.swapCrossInterrupt(id, wrapper) : CCD_ARGV.swapCross(id, wrapper))
      : (consentArgv ? CCD_ARGV.swapInterrupt(id, wrapper) : CCD_ARGV.swap(id, wrapper));
    // D-2177: `cmd_swap` stops the supervisor unit and kills the tmux pane
    // (`remote/runner.ts`'s own comment on its budget), so it must never run
    // between `answerAsk`'s pane capture and its keystroke — it would tear the
    // pane down mid-answer. Through the SAME per-session `KeyedQueue` key
    // (`id`) that every other write (`sendPrompt`, `answerDialog`,
    // `answerAsk`) already shares via `sendDeps`/`askDeps` above, it cannot
    // run until any in-flight write for this session has finished, exactly
    // like the PR-open route below — deterministically, for a swap that
    // arrives here. BOTH ARMS ride it: a declared crossing is serialized
    // exactly like an ordinary swap.
    //
    // CORRECTED AGAINST THIS TREE. D-2177's own entry — and this comment,
    // before this line — called `cmd_swap` "the one live-pane-destroying
    // operation" not routed through the queue. It is not.
    // `POST /api/sessions/:id/stop` runs `cmd_stop`, which ends in `tmux
    // kill-session` (`grep -n '^cmd_stop()' ccd/ccd`), through `runCcdOr502`
    // with no queue at all — and `POST /api/sessions/:id/archive` is a
    // SECOND: `cmd_ws_archive` ends in the same `_ws_unsupervise` + `tmux
    // kill-session` pair (`grep -n '^cmd_ws_archive()' ccd/ccd`, whose own
    // header calls the pane "its one cost"), and it too reaches ccd with no
    // queue. The PR-open, forget and reap routes below were already
    // queued; `/restore` is unqueued but `cmd_ws_restore` kills no pane.
    // What is true is narrower, and is still why this one was worth
    // closing: a swap is the pane-destroying write that is supposed to
    // PRESERVE the conversation it interrupts, so an answer lost to it is
    // lost for nothing. Both the `/stop` and the `/archive` gap are real
    // and unclosed.
    //
    // And this closes only the IN-PROCESS path. `cmd_swap` also fires from
    // `_auto_swap_check` (`grep -n '^_auto_swap_check()' ccd/ccd` — stated as
    // a grep, not a line number, for the reason `_dispatch_swap`'s own
    // comment gives: the number this said was already stale), which does not
    // call it directly but hands `ccd swap` to `_dispatch_swap`, i.e. its OWN
    // transient systemd unit, on `cmd_supervise`'s 5-second tick, on the
    // fleet box, entirely outside this server and this queue — the HTTP
    // chokepoint this queue lives behind is a contract the PWA honours, not
    // an OS wall around the tmux pane (CLAUDE.md's own words for the exec
    // whitelist apply here just as much). Nothing server-side can queue a
    // swap that never asks the server. `answerAsk`'s own `sendKey` return
    // check (`inject/ask.ts`, same commit) is what actually covers that
    // box-local case: it is what turns the auto-swap's keystroke loss into a
    // refusal instead of a false ok:true, and it is the only one of the two
    // halves that reaches it.
    const res = await sendDeps.queue.run(id, async (): Promise<{ refused: SwapRefusal } | { ran: CcdResult }> => {
      const late = await turnRefusal();
      return late !== null ? { refused: late } : { ran: await deps.runCcd(argv) };
    });
    if ('refused' in res) return refuseRoute(reply, res.refused);
    if (res.ran.ok) return { ok: true };
    // ccd's own two refusals (D-5240: `cmd_swap`'s manual gate, after both reads above) are the same two 409s, so a
    // turn that began between the in-queue read and ccd's act reaches the operator as `session-busy` with its "swap
    // anyway". Every other ccd failure keeps the generic 502 with ccd's sentence.
    // D-6840: a call that never ran has no refusal word to read, only the runner's own words (the 502).
    const ccdRefused = res.ran.ran === false ? null : ccdSwapRefusal(res.ran.stderr);
    if (ccdRefused !== null) return refuseRoute(reply, ccdRefused);   // `ccd: hibernated:` too (D-5242)
    return reply.code(502).send({ ok: false, stderr: res.ran.stderr });
  });

  // ── PR lifecycle ────────────────────────────────────────────────
  // Every one of these calls isSafeSessionId FIRST: the deleted workspace
  // route did not, and an id is about to become part of an argv.
  // `.tasks` only, and `readTasks`' `unmeasured` count dropped on the floor
  // deliberately (D-115): the sole consumer is `draftPr`'s "## Plan" checklist,
  // which prints `- [ ] <subject>` per task into a PR BODY. A file whose bytes
  // never came back has no subject to print, and a "- [ ] (1 task unreadable)"
  // line would put this server's fs trouble into a durable artifact other
  // people read as the author's own words. The count belongs on the fleet
  // card's `done/total`, where `watch.ts` spends it. `null` here still means
  // something else entirely — no registry record or no config dir for the
  // wrapper, i.e. no task list could be looked for at all — and `draftPr`
  // treats that as "print no Plan section", same as an empty list.
  const prTasks = async (id: string): Promise<TaskItem[] | null> => {
    const read = await readSessionRecord(deps.io, deps.cfg, id);
    const rec = read.kind === 'found' ? read.record : undefined;
    const cfgDir = rec ? configDirFor(deps.cfg, rec.wrapper) : undefined;
    return rec && cfgDir ? (await readTasks(deps.io, cfgDir, rec.uuid)).tasks : null;
  };

  // D-8147: the session's project's linking, for the PR paths: the rule that applies, the team's key and the session's
  // branch. FAIL CLOSED: on a server WITH a coordination store, a reading that cannot be made (the registry listing or
  // record unreadable, `.project` not measured, the store's read throwing) is `unreadable`, never "public with no key": with
  // no key `trackerIdsIn` finds nothing, so a guessed-public reading would let a stored team's id through. A server with
  // no store has no key stored anywhere, so there is nothing to protect and today's draft stands.
  type SessionLinking =
    | { ok: true; mode: LinkingMode; teamKey: string | null; branch: string | null }
    | { ok: false; word: 'registry-unmeasurable' | 'unavailable' };
  const sessionLinking = async (id: string): Promise<SessionLinking> => {
    const coord = deps.coord;
    if (coord === undefined) return { ok: true, mode: 'public', teamKey: null, branch: null };
    const read = await readSessionRecord(deps.io, deps.cfg, id);
    const project = measuredProjectOf(read);
    if (project === null) return { ok: false, word: 'registry-unmeasurable' };
    try {
      const row = coord.linkingOf(project);
      return { ok: true, mode: row.mode, teamKey: row.teamKey, branch: read.kind === 'found' ? read.record.branch : null };
    } catch { return { ok: false, word: 'unavailable' }; }
  };

  app.get('/api/sessions/:id/pr', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!isSafeSessionId(id)) return reply.code(400).send({ ok: false, error: 'bad-session-id' });
    if (!(await knownId(id))) return reply.code(404).send({ ok: false, error: 'unknown-session' });
    const argv = CCD_ARGV.prStateSession(id);
    // Both of these are ANSWERS, not errors and never 502s: the cap must still
    // render, name the reason and offer Retry. `unknownView` is the only way
    // either is built — a branch returning a bare `{}` with no `pr` key is the
    // silence §2 forbids, and the client would render it as "no control" rather
    // than "we could not look".
    if (!ccdCan(deps.fleetState, 'prStateSession')) return unknownView('unsupported');
    // The task read starts beside pr-state, not after it, and is caught at once (below): a failed pr-state answers
    // `unknownView` and ignores it, and a rejection while pr-state is pending is not unhandled. Never `Promise.all`.
    const tasks = prTasks(id);
    const linking = sessionLinking(id);
    tasks.catch(() => {}); // caught from the start: a read that rejects while pr-state is pending is not unhandled
    const res = await deps.runCcd(argv);
    if (!res.ok) return unknownView(sweepFailureReason(res));
    const [first] = parsePrLines(res.stdout);
    // A project whose linking could not be read drafts nothing: the draft's id guard needs the key, and a draft made
    // without it could carry the team's id into a public repository. The cap says so and offers Retry.
    const read = await linking;
    if (!read.ok) return unknownView(read.word === 'unavailable' ? 'unavailable' : 'error');
    return prView(first ?? null, await tasks, null, read);
  });

  app.post('/api/sessions/:id/pr', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!isSafeSessionId(id)) return reply.code(400).send({ ok: false, error: 'bad-session-id' });
    if (!(await knownId(id))) return reply.code(404).send({ ok: false, error: 'unknown-session' });
    const body = (req.body ?? {}) as { title?: unknown; body?: unknown; draft?: unknown };
    if (typeof body.title !== 'string' || body.title.trim() === ''
      || typeof body.body !== 'string' || body.body.trim() === '') {
      return reply.code(400).send({ ok: false, error: 'bad-request' });
    }
    // D-8147: a PUBLIC project's pull request never names its team's tracker id (Linear links it from its side).
    const linking = await sessionLinking(id);
    if (!linking.ok) return refuseRoute(reply, linking.word);
    if (linking.mode !== 'private' && linking.teamKey !== null) {
      const ids = trackerIdsIn(`${body.title}\n${body.body}`, linking.teamKey);
      if (ids.length > 0) return refuseRoute(reply, 'tracker-id-public', { ids, mode: linking.mode });
      // The branch is pushed to the repository too: a head branch carrying the team's ticket ANYWHERE in its name (not
      // only at the start) is refused, and said so.
      const refs = linking.branch === null ? [] : trackerIdsIn(linking.branch, linking.teamKey);
      if (refs.length > 0) return refuseRoute(reply, 'tracker-id-public', { ids: refs, in: 'branch', mode: linking.mode });
      // The commits are pushed with the branch and keep their own messages (the draft's list is redacted, the commits
      // are not), so they are read AGAIN here, at the act, and a subject or body naming the team's id is refused. Commits
      // that cannot be read in full prove nothing, so they refuse too.
      if (!ccdCan(deps.fleetState, 'prStateSession')) return refuseRoute(reply, 'unavailable', { detail: 'commits-unread' });
      const state = await deps.runCcd(CCD_ARGV.prStateSession(id));
      // A runner that never ran proves nothing about the commits (D-6840): the same refusal as an unread answer.
      if (state.ran === false) return refuseRoute(reply, 'unavailable', { detail: 'commits-unread' });
      const [line] = state.ok ? parsePrLines(state.stdout) : [];
      if (line === undefined || !isFullLine(line) || typeof line.ahead !== 'number' || line.commits.length < line.ahead) {
        return refuseRoute(reply, 'unavailable', { detail: 'commits-unread' });
      }
      const inCommits = trackerIdsIn(line.commits.map((c) => `${c.subject}\n${c.body}`).join('\n'), linking.teamKey);
      if (inCommits.length > 0) return refuseRoute(reply, 'tracker-id-public', { ids: inCommits, in: 'commits', mode: linking.mode });
    }
    const b64 = Buffer.from(body.body, 'utf8').toString('base64');
    const argv = CCD_ARGV.prOpen(id, body.title, b64, body.draft === true);
    // Hoisted OUT of the queued fn, mirroring the reap route below. A 501 sent
    // from inside the queue callback returns a FastifyReply, which has no `ok`,
    // so the old `'ok' in res` guard fell through and reply.code(502).send()
    // ran after send() had already fired — FST_ERR_REP_ALREADY_SENT.
    if (!ccdCan(deps.fleetState, 'prOpen')) {
      return reply.code(501).send({ ok: false, error: 'unsupported' });
    }
    // Through the per-session queue, so it serialises with every other write.
    const r = await sendDeps.queue.run(id, () => deps.runCcd(argv));
    return r.ok ? { ok: true } : reply.code(502).send({ ok: false, stderr: withoutCcdRefusal(r.stderr) });
  });

  /**
   * The ONE "Archive" (workspace lifecycle spec §5.2): every session's menu and actions sheet sends here, for both
   * kinds of row. A workspace is archived (`ws-archive`); a main checkout is STOPPED and folds into the Archived fold
   * (`inArchivedFold`), never deleted — it never reaches `ws-archive`, so nothing writes `.archived` for one.
   * `POST /api/sessions/:id/stop` and `ccd stop` are unchanged; this door runs the stop argv that route builds
   * (`stopArgvFor`) when it stops.
   *
   * THE DECISION IS `decideArchive`'s (`coord/archiveDoor.ts`): every check that can refuse — a turn in progress, a
   * worktree this box PROVES gone, a run naming this session as worker (`run-open`, `{force}` proceeds), a run naming
   * it as claimant (`coordinator-has-open-runs`, `{programme:'end'}` ends the programme), the verb — before any act
   * that cannot be undone. What only ccd can measure (its status read, the manifest, and in remote mode the worktree)
   * refuses inside `ws-archive`, before ITS act; `archiveOutcome` carries `ended` on that answer. This handler
   * measures, hands the measurements over, and does what the decision says, in its order: end the programme (inside
   * the decision), stop (`{interrupt}`, or a main checkout), archive (a workspace). A main checkout's turn is read
   * fail-closed (`turnVerdictFor`) — and so is a workspace's, when the programme is to end or it is archived with
   * `interrupt` (`busyReadFailsClosed`, D-3877, 3881) — into THREE words (3881): a turn measured in progress is
   * `409 session-busy`, which `interrupt` consents to; one nobody could measure is `409 status-unknown`, whatever the
   * consents. A stop nobody
   * consented to interrupt re-reads it at the act and refuses in the same two words (`refusedAtStop`): `cmd_stop`
   * refuses nothing, so that read is the only guard between a turn begun — or a state that became unreadable — during
   * the claim reads, the mutex wait or the programme end and its loss.
   *
   * ON THE COORDINATION SERIALISER. `server.ts` used to hold no handle on `coordMutex`, so a forced archive could race
   * an in-flight dispatch or close; `registerCoordRoutes` now returns it (`CoordRoutesHandle.withAbandon`), and the
   * claim reads and the programme's end run inside it, beside every other coordination write. The stop and `ws-archive` run
   * after it is released: a slow manifest must not hold every coordinator's close behind it.
   *
   * NO box token, still. Its tokenless reachability from the phone is what README's holds section blesses, and with
   * `{programme:'end'}` it is a coordination WRITE as well — session-gated with no box token, like the abandon door
   * whose decision it reuses (D-282's argument: the party that holds the token is the coordinator being archived).
   * It is registered here, where `coord-pause-route.test.ts` cannot see it, so `box-token-census.test.ts` names it
   * beside the kickoff route.
   */
  app.post('/api/sessions/:id/archive', async (req, reply) => {
    const { id } = req.params as { id: string };
    // ARCH-36: the gates in front of the first measurement are `admitArchive`'s (`coord/archiveAdmission.ts`), asked in
    // its order; the row and its identity come back from it. A registry that did not LIST is `registry-unmeasurable`
    // (D-5971), asked BEFORE `knownId`, whose call is left as every other request-id gate's (`routes.test.ts` derives
    // that census); `/stop`'s pair-part refusal is the last gate, ahead of the turn read, the claim reads and the
    // programme's end, so a refused part ends nothing, stops nothing and composes no argv.
    const admitted = await admitArchive<SessionRecord, NonNullable<ReturnType<typeof measuredIdentity>>>(id, req.body, {
      idSafe: isSafeSessionId,
      registryListed: async () => (await deps.io.readdir(deps.cfg.registryDir)) !== null,
      known: () => knownId(id),
      readRecord: async () => {
        const read = await readSessionRecord(deps.io, deps.cfg, id);
        return read.kind === 'found' ? { kind: 'found', record: read.record } : { kind: read.kind };
      },
      identityOf: measuredIdentity,
      pairRefused: (rec, identity) => stopPairRefused(id, rec, identity),
    });
    if (!admitted.ok) return refuseRoute(reply, admitted.word);
    const { flags, record: rec, identity } = admitted;
    const archiveArgv = rec.workspace === null ? null : CCD_ARGV.wsArchive(id, pwaDec(req));
    const measure: ArchiveMeasure = {
      workspace: rec.workspace !== null,
      // WHICH read is `busyReadFailsClosed`'s to say (D-3877): the fail-closed `turnVerdictFor` for a main checkout (its
      // stop's only guard), for a workspace whose programme is about to END, `interrupt` or not (3881), and for a
      // workspace archived with `interrupt`, whose stop runs ahead of ccd's own read (F7); otherwise the frame's own
      // row (`frameRowVerdict`), with `ws-archive`'s fail-closed `_ws_status` behind it — busy or idle, and unmeasured
      // for a row whose status was not measured (D-5274).
      turn: busyReadFailsClosed(rec.workspace !== null, flags)
        ? await turnVerdictFor(turnReads, rec, identity.uuid)
        : frameRowVerdict(await liveRowFor(turnReads, rec, identity.uuid)), // D-5274: an unmeasured row is refused, never busy
      // In remote mode this stat is outside the agent's read roots and answers `unmeasured`, which proceeds — ccd's
      // own `[[ -d $workdir ]]` refusal measures it there (`ArchiveMeasure.worktree`).
      worktree: rec.workspace === null ? 'present' : worktreeOf(await deps.io.statMeasured(rec.workdir)),
      verbSupported: archiveArgv === null || ccdCan(deps.fleetState, 'wsArchive'),
    };
    const coord = deps.coord;
    const plan = coord === undefined
      ? await decideArchive(null, id, flags, measure)
      : await coordRoutes.withAbandon(coord, (abandon, abandonRefusal) => decideArchive({
        ...claimsPort(coord, id),
        abandonRefusal,
        abandon,
        boundProgramme: (sid) => { const own = coord.programmeOf(sid, null); return own !== null && own.placeholder === null ? own.slug : null; },
        endProgramme: (slug) => { coord.decideProgramme({ slug, to: 'abandoned', edge: 'ended', actor: OPERATOR_UNMEASURED,
          why: 'archived with programme end' }, Date.now()); },
      }, id, flags, measure));
    if (!plan.ok) return replyArchiveRefused(reply, id, plan);
    return actArchive(reply, plan, flags, archiveArgv, {
      turnVerdict: () => turnVerdictFor(turnReads, rec, identity.uuid),
      stopArgv: () => stopArgvFor(id, rec, identity),
      paneLive: async () => (await deps.tmux.sessionVerdict(id)).verdict === 'live',
      runCcd: deps.runCcd,
    });
  });

  app.post('/api/sessions/:id/restore', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!isSafeSessionId(id)) return reply.code(400).send({ ok: false, error: 'bad-session-id' });
    if (!(await knownId(id))) return reply.code(404).send({ ok: false, error: 'unknown-session' });
    const argv = CCD_ARGV.wsRestore(id, pwaDec(req));
    // Same generation, same skew, same answer as `/archive` above.
    if (!ccdCan(deps.fleetState, 'wsRestore')) {
      return reply.code(501).send({ ok: false, error: 'unsupported' });
    }
    return runCcdOr502(reply, argv);
  });

  app.post('/api/sessions/:id/forget', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!isSafeSessionId(id)) return reply.code(400).send({ ok: false, error: 'bad-session-id' });
    if (!(await knownId(id))) return reply.code(404).send({ ok: false, error: 'unknown-session' });
    const argv = CCD_ARGV.forget(id);
    if (!ccdCan(deps.fleetState, 'forget')) {
      return reply.code(501).send({ ok: false, error: 'unsupported' });
    }
    // Every gate that decides the removal — not a workspace, not held, not
    // alive — is re-proven by ccd on the box; the server adds nothing to that
    // judgement. Through the per-session queue like the reap, so a purge
    // cannot interleave with another write to the same session.
    const r = await sendDeps.queue.run(id, () => deps.runCcd(argv));
    return r.ok ? { ok: true } : reply.code(502).send({ ok: false, stderr: withoutCcdRefusal(r.stderr) });
  });

  // D-8123: the operator's "Wait until reset" on a session the limit watchdog found no room for. Session-gated like the swap
  // route (no box token reaches it), and it moves nothing: ccd appends `choice=wait` to the session's OPEN `limitwait` record
  // and the watchdog then forces no move for it. `not-waiting` is ccd's refusal, a record that closed (the session landed, or
  // its limit cleared) before the tap arrived: a 409 the row reads as "it moved on its own". Through the per-session queue,
  // so the tap cannot interleave with a swap or a send for the same session.
  app.post('/api/sessions/:id/limit-wait', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!isSafeSessionId(id)) return refuseRoute(reply, 'bad-session-id');
    if (!(await knownId(id))) return refuseRoute(reply, 'unknown-session');
    if (!ccdCan(deps.fleetState, 'limitWait')) return refuseRoute(reply, 'unsupported');
    const argv = CCD_ARGV.limitWait(id);
    const r = await sendDeps.queue.run(id, () => deps.runCcd(argv));
    if (r.ok) return { ok: true };
    // The not-ran arm first (D-6840): a ccd that never ran has said nothing, so its words are not read for a refusal.
    if (r.ran === false) return ccd502(reply, r);
    if (/^ccd: not-waiting\b/m.test(r.stderr)) return refuseRoute(reply, 'not-waiting');
    return ccd502(reply, r);
  });

  app.post('/api/sessions/:id/hold', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!isSafeSessionId(id)) return reply.code(400).send({ ok: false, error: 'bad-session-id' });
    if (!(await knownId(id))) return reply.code(404).send({ ok: false, error: 'unknown-session' });
    const body = (req.body ?? {}) as { reason?: unknown };
    // A hold nobody can explain is an orphan by construction — reject it here
    // too, before building any argv, rather than letting an empty string cross
    // the wire and die in ccd's refusal.
    //
    // `.trim()`, and ccd's `cmd_ws_hold` now agrees: its guard was `[[ -n
    // "$reason" ]]`, which passed `--reason "   "` while this one refused it,
    // and `registry.ts`'s `field()` trims what it reads — so a whitespace
    // reason landed as `held: ''`, enforced everywhere and displayed nowhere
    // (fix-wave finding 9). The three layers refuse the same INPUT; they do
    // not all say the same thing about it, and nothing should claim they do:
    // this one answers a 400 `bad-request` code with no sentence at all, which
    // is what a non-PWA client gets, while ccd and the composer share
    // `HOLD_EMPTY_REASON_TEXT`'s wording.
    if (typeof body.reason !== 'string' || body.reason.trim() === '') {
      return reply.code(400).send({ ok: false, error: 'bad-request' });
    }
    // THE BUDGET, not a repair (D-2546). Nothing downstream truncates, crashes
    // or mis-renders at any width — the census found no binding constraint, and
    // the one discriminating reader (the session hook) degrades to silence by
    // its own shape gate. `HOLD_ROUTE_REASON_MAX_BYTES` is an operator-ruled
    // budget for free-form text in a registry field; its own docstring carries
    // the warrant for the number, why it is a separate constant from the
    // structurally identical `LC_REASON_MAX_BYTES`, and why it is a CONTRACT AT
    // THIS CHOKEPOINT rather than an OS wall (`ccd ws-hold` stays directly
    // callable on the box at any width).
    //
    // MEASURED ON THE UNTRIMMED STRING — the one `wsHold` is about to forward
    // verbatim, not the trimmed copy the emptiness test above reads. A cap and
    // the value it bounds must be the same value, or padding is a way to
    // exceed it; the check above asks a different question ("did the operator
    // say anything at all?") and is entitled to its own reading.
    //
    // BYTES, UTF-8, matching the constant's unit and NOT `HOLD_REASON_MAX_CHARS`'s
    // characters — that one sizes the hook's readable display window, this one
    // bounds an HTTP ingress.
    //
    // A DISTINCT CODE from the `bad-request` directly above, deliberately:
    // "you sent the wrong shape" and "your reason is too long" are two
    // conditions a caller acts on differently (retype versus shorten), and
    // collapsing them is the overloaded-value-at-a-seam defect in its
    // error-code form. `oversize` is the mail seam's own spelling for exactly
    // this condition. REFUSED, never truncated: a shortened hold reason is a
    // silently altered operator statement.
    //
    // 413, not 400 (D-2731): every other `oversize` in this tree answers 413 —
    // the kickoff seam three hundred lines up and all four mail seams in
    // `coord/routes.ts` — and a client that routes on `err.status` rather than
    // on the slug (`AbandonSheet` does) reads a 400 as "you sent the wrong
    // shape", which is the one distinction the paragraph above exists to keep.
    if (Buffer.byteLength(body.reason, 'utf8') > HOLD_ROUTE_REASON_MAX_BYTES) {
      return reply.code(413).send({ ok: false, error: 'oversize',
        limit: HOLD_ROUTE_REASON_MAX_BYTES,
        detail: `reason exceeds ${HOLD_ROUTE_REASON_MAX_BYTES} bytes — it is written verbatim into ` +
          'the registry hold field and refused rather than shortened' });
    }
    const argv = CCD_ARGV.wsHold(id, body.reason, pwaDec(req));
    // Same verb generation and same skew answer as `/archive`/`/restore`
    // above — ws-hold/ws-release ship in the same branch that added them.
    if (!ccdCan(deps.fleetState, 'wsHold')) {
      return reply.code(501).send({ ok: false, error: 'unsupported' });
    }
    return runCcdOr502(reply, argv);
  });

  app.post('/api/sessions/:id/release', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!isSafeSessionId(id)) return reply.code(400).send({ ok: false, error: 'bad-session-id' });
    if (!(await knownId(id))) return reply.code(404).send({ ok: false, error: 'unknown-session' });
    const argv = CCD_ARGV.wsRelease(id, pwaDec(req));
    // Same generation, same skew, same answer as `/hold` above.
    if (!ccdCan(deps.fleetState, 'wsRelease')) {
      return reply.code(501).send({ ok: false, error: 'unsupported' });
    }
    return runCcdOr502(reply, argv);
  });

  /**
   * Rename an existing workspace (named workspaces S9, design 2026-10-20 §6): set its display title, or clear it. The
   * SLUG NEVER CHANGES: ccd's `ws-title` writes the registry's `title` and `named` fields and nothing else. Body:
   * `{title: string}` (free text, a Linear ticket or a pasted link, resolved with the create's own `resolveTitle`) or
   * `{clear: true}`. Answers `{ok: true, id, title}` (`title: null` after a clear).
   *
   * What to do with the body, and what each ccd refusal MEANS, are `workspaceTitle.ts`'s (L1); this handler acts on
   * them. A box that does not list the verb `ws-title` in `ccd caps` is `501 unsupported` before any argv exists
   * (`capSupported`, never `verbSupported`: no evidence refuses). Session-gated when the auth gate is armed, like every
   * other PWA write; NO box token, it is not coordination. A MAIN CHECKOUT is refused by ccd (`not-a-workspace`), and the
   * PWA does not offer it there. Nothing caches the title: `/api/fleet` and the watcher's frame re-read the registry.
   */
  app.post('/api/sessions/:id/title', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!isRegistryId(id)) return refuseRoute(reply, 'bad-session-id');
    if (!(await knownId(id))) return refuseRoute(reply, 'unknown-session');
    const body = (req.body ?? {}) as { title?: unknown; clear?: unknown };
    const plan = planRetitle(body, { verb: ccdCan(deps.fleetState, 'wsTitle') });
    if (plan.kind === 'refuse') return refuseRoute(reply, plan.refusal.error, plan.refusal.extra);

    // The title is resolved HERE, as the create does: Linear's when the text is a ticket and Linear answers, the offline
    // title otherwise (never a failure), and sanitised inside `resolveTitle`, so ccd's text refusals are not reachable
    // through a lookup.
    const title = plan.kind === 'clear' ? null : (await resolveTitle(plan.name, plan.ticket, {
      ccrcDir: deps.cfg.ccrcDir, rate: deps.linearRate ?? null, fetch: deps.linear?.fetch, timeoutMs: deps.linear?.timeoutMs,
    })).title;
    const argv = CCD_ARGV.wsTitle(id, title === null ? { clear: true } : { title });
    // Through the per-session queue, like the reap and the forget, so a rename cannot interleave with another write to
    // the same session.
    const res = await sendDeps.queue.run(id, () => deps.runCcd(argv));
    if (res.ok) return { ok: true, id, title };
    const failure = classifyTitleFailure(res);
    switch (failure.kind) {
      case 'bad-session-id': return refuseRoute(reply, 'bad-session-id');
      case 'unknown-session': return refuseRoute(reply, 'unknown-session');
      case 'not-a-workspace': return refuseRoute(reply, 'not-a-workspace');
      case 'bad-title': return refuseRoute(reply, 'bad-title', { reason: failure.reason });
      case 'not-saved': return refuseRoute(reply, 'title-not-saved');
      case 'other': return ccd502(reply, res);
    }
  });

  app.get('/api/sessions/:id/workspace/audit', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!isSafeSessionId(id)) return reply.code(400).send({ ok: false, error: 'bad-session-id' });
    if (!(await knownId(id))) return reply.code(404).send({ ok: false, error: 'unknown-session' });
    const argv = CCD_ARGV.wsAudit(id);
    // integration New Finding 10 — against a fleet host running a ccd without
    // `ws-audit`, the call went out anyway, ccd answered on stderr, `parseAudit`
    // returned null and the route 502'd — so version skew rendered as a failure
    // of the workspace rather than as the "unsupported" answer the rest of the
    // branch gives. Same shape and same body as the reap route below, which is
    // the route this one exists to feed: a 501 the client can tell apart from
    // "ccd tried and could not".
    //
    // ROUND-3 CORRECTION. The sentence that stood here claimed this was "the
    // ONE ccd route with no `verbSupported` gate (measured: server.ts:434,
    // :456, :499 had it, the audit route did not)". That was FALSE, and the
    // measurement it cited is why: it grepped for the routes that ALREADY HAD
    // a gate, not for the routes that NEEDED one. `/archive`, `/restore` and
    // `FleetWatcher`'s merge sweep were all missing theirs, all three are the
    // same verb generation as this route, and all three were added by this
    // same branch. All three were gated. (Two still are; the merge sweep makes
    // no ccd call at all now, so there is nothing left of it to gate.) The
    // claim of completeness is no longer made in prose: `verb-gate.test.ts`
    // parses `server/src` for every `CCD_ARGV.*` call site and fails on an
    // ungated one it has not been told
    // about, so the next omission breaks a test instead of being asserted away
    // by a comment.
    if (!ccdCan(deps.fleetState, 'wsAudit')) {
      return reply.code(501).send({ ok: false, error: 'unsupported' });
    }
    const res = await deps.runCcd(argv);
    const audit = parseAudit(res.stdout);
    if (audit === null) return reply.code(502).send({ ok: false, stderr: withoutCcdRefusal(res.stderr) });
    return audit;
  });

  app.post('/api/sessions/:id/workspace/reap', async (req, reply) => {
    const { id } = req.params as { id: string };
    if (!isSafeSessionId(id)) return reply.code(400).send({ ok: false, error: 'bad-session-id' });
    if (!(await knownId(id))) return reply.code(404).send({ ok: false, error: 'unknown-session' });
    const body = (req.body ?? {}) as { expect?: unknown };
    // The shape check is a courtesy, not the guard: the guard is that ccd
    // recomputes the fingerprint and compares it there.
    if (typeof body.expect !== 'string' || !/^[0-9a-f]{64}$/.test(body.expect)) {
      return reply.code(400).send({ ok: false, error: 'bad-request' });
    }
    const argv = CCD_ARGV.wsReap(body.expect, id);
    if (!ccdCan(deps.fleetState, 'wsReap')) {
      return reply.code(501).send({ ok: false, error: 'unsupported' });
    }
    const res = await sendDeps.queue.run(id, () => deps.runCcd(argv));
    // D-6840: the reap is destructive, so a call that never ran, or may have, is `indeterminate` (the
    // empty-handed `parseReap`), never a refusal built from the runner's forged stderr.
    if (res.ran === false) return parseReap('', 1, '');
    return parseReap(res.stdout, res.ok ? 0 : 1, res.stderr);
  });

  // Static PWA (populated by Plan 2's build): serve dist-pwa/ at / with SPA
  // fallback to index.html; absent -> skip (API-only mode).
  const pwaRoot = deps.pwaRoot !== undefined ? deps.pwaRoot : findPwaRoot();
  if (pwaRoot) {
    // No size/mtime validators: a release's sw.js kept the same weak ETag, so no deploy reached a
    // browser with the worker installed (pwaStatic.ts).
    await app.register(fastifyStatic, pwaStaticOptions(pwaRoot));
    app.setNotFoundHandler(pwaNotFound);
  }

  // Stop the beat, then let a server-caps write a tick already started land (landing-order wave 3c): it writes under
  // `<ccrcDir>`, and a caller that removes that directory after close (a test's teardown) raced it (`ENOTEMPTY`).
  // `serverCapsNow` never rejects, so this never fails a close.
  if (watcher) app.addHook('onClose', async () => { watcher.stop(); await watcher.serverCapsSettled(); });

  // A manually assembled server without the injected clock has no review lane. Keep the route registered, but do
  // not open a store or start work it cannot safely age. Both production assemblies supply the process clock.
  const reviewClock = deps.time?.clock;
  const review = reviewClock === undefined
    ? { ok: false as const, why: 'clock-unwired' as const }
    : deps.review?.store === undefined
      ? await openReviewStore(deps.cfg.reviewStoreDir, deps.review?.fs)
      : { ok: true as const, store: deps.review.store };
  const reviewAccess = review.ok && reviewClock !== undefined
    ? { store: review.store, wall: () => reviewClock.wall() }
    : null;
  registerReviewOpenRoute(app, reviewAccess);
  registerReviewPageRoutes(app, pwaRoot);
  const reviewAbort = new AbortController();
  const node = docs.readers.primary;
  const reviewSweep = reviewAccess === null ? null : startReviewSweep(reviewAccess.store, {
    tree: async (project, servedRef) => {
      try {
        // The Docs plugin already verified both primary entries. Use its flight, lane and caches.
        const run = await readTree(docs.readers.byNode.get(node)!, docs.lanes.byNode.get(node)!,
          { node, project }, { kind: 'qualified', ref: servedRef }, reviewAbort.signal);
        return run.kind === 'ran' && run.value.ok ? { ok: true, tree: run.value.answer } : { ok: false };
      } catch {
        return { ok: false };
      }
    },
  }, reviewAccess.wall);
  app.decorate('reviewSweep', reviewSweep);
  if (!review.ok) console.warn(`ccrc-server: draft review unavailable (${review.why})`);
  if (reviewSweep !== null) app.addHook('onClose', async () => {
    reviewAbort.abort();
    await reviewSweep.stop();
  });
  return app;
}
