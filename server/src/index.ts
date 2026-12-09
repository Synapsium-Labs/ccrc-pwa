import { buildServer, type CollectLaneDeps, type Deps } from './server.js';
import { listenArtifactServer } from './artifacts/routes.js';
import { derivedRoleNote, loadConfig } from './config.js';
import { reloadRoster, rosterAnswerOf } from './config.js';
import { reconcilingAccountOps } from './accounts/reconcile.js';
import { bodyDigest } from '../../shared/mark.mjs';
import { generateAccountsSh } from '../../shared/generate.mjs';
import { readBuildInfo, type BuildInfo } from './buildinfo.js';
import { realRunner, Tmux } from './exec.js';
import { ccdRunner } from './lifecycle.js';
import { localIOFor } from './io.js';
import { attachPty } from './pty.js';
import { Bus } from './bus.js';
import { FleetWatcher } from './watch.js';
import { installShutdownSeal } from './shutdownseal.js';
import { connectFleet, type FleetClient } from './remote/client.js';
import { codeRootOf, measureServerFacts, realPeerSeams } from './isolationFacts.js';
import { wireIsolation } from './isolationLog.js';
import { bootPushOutbox } from './pushSender.js';
import { responseStampNow } from './responses/stamp.js';
import { PerfRecorder } from './perf/recorder.js';
import { makeRefreshCaps } from './refreshcaps.js';
import { recordCcdVerbs } from './fleetstate.js';
import { FleetIdentityCell } from './fleetidentity.js';
import { PushService } from './push.js';
import { NotifyLog } from './notifylog.js';
import { Viewers } from './viewer.js';
import { KeyedQueue } from './inject/queue.js';
import { systemTimePorts } from './time/system.js';
import { OverlordAuthorityJournal, overlordAuthorityFileAt } from './coord/overlordAuthorityJournal.js';
import { OverlordAuthorityGuard, runOverlordAuthorityBoot, type AuthorityBootPort } from './coord/overlordAuthorityGuard.js';
import { OverlordActJournal, overlordActsFileAt } from './coord/overlordActJournal.js';
import { readActHeadAnswer, runActHeadSignPass } from './coord/overlordActHeadLane.js';
import { loadOrCreateApprovalSigner, serverApprovalsDisabled, type ApprovalSigner } from './coord/approvalsign.js';
import { digestDayFor, readDigestHour } from './coord/digest.js';
import { raiseRestoreDetectedOn } from './coord/overlordRestoreLatch.js';
import { OverlordAuthorityExchange } from './coord/overlordAuthorityExchange.js';
import { witnessLinkOver } from './coord/overlordAuthorityWitnessLink.js';
import type { PrivacyJournalHead } from './coord/privacyJournalHead.js';
import { OverlordRestoreState } from './coord/overlordRestoreState.js';
import { invariantMonitorOver } from './coord/invariantLane.js';
import { readinessLaneOver } from './coord/overlordReadinessWiring.js';
import { bootBoxToken } from './token/boot.js';
import { BoxTokenDriver } from './token/driver.js';
import { fileBothRoleWriter, fileTokenStore, tokenPaths } from './token/files.js';
import { gateRowsOver, generationReaderOver, tokenSyncLinkOver } from './token/link.js';
import { coordinationRestoreRefusal, openCoordDb } from './coord/db.js';
import { openOperatorModelStore, operatorModelBootLines, type WitnessedMessageIds } from './operatorModel/store.js';
import { bootPassSummary, requestCitations, runOperatorModelBootPass } from './operatorModel/bootPass.js';
import { citedMessagesForBoot } from './coord/overlordRequestStore.js';
import { replyBootSummary, runReplyResponseBoot } from './operatorModel/replyBoot.js';
import { readPrivateNameList } from './operatorModel/nameListRead.js';
import { privateStateReadsOf } from './operatorModel/decisionStateReads.js';
import { COORDINATION_RESTORE_MARKER_FILE } from './coord/delegation-checkpoint.js';
import { CoordStore } from './coord/store.js';
import { MAIL_HOLD_LANE_ROW } from './coord/mailHoldLane.js';
import { createLandingJournal } from './coord/landingJournal.js';
import { PoolEdgeLog, defaultPoolEdgeLogPath } from './coord/pooledgelog.js';
import { UpdateIntentLog, defaultUpdateIntentLogPath } from './coord/updateintentlog.js';
import { collectLaneJournalAt, defaultCollectLaneJournalPath } from './coord/collectLaneJournal.js';
import { operatorSecretRows, withOperatorSecretRows } from './coord/ledgersSecrets.js';
import { readLocalCcdCaps } from './localcaps.js';
import { localUpdateSpawnFor } from './update/converge.js';
import { UPDATE_OP_TIMEOUT_MS } from '../../shared/agent-protocol.js';
import { coordinatorPresenceIn } from '../../shared/ledgers.js';
import { apiBaseProblem, createCataloguePoller } from './update/catalogue.js';
import { AccountAudit, actorOf, knownFleetIdentity } from './accounts/audit.js';
import { LinearJournal } from './linear/journal.js';
import { planStorePort } from './coord/planStore.js';
import { COORDINATOR_SKILL_REVISION } from './coord/skillRollout.js';
import { quizLanePortOf } from './continuity/quizStore.js';
import { QUIZ_RECORD_READY } from './continuity/quiz.js';
import { SERVER_CAPS, canonicalJson } from '../../shared/api.js';
import { followUpLanePortOf } from './coord/followUpLane.js';
import { NO_WITNESS_YET, ladderConditionInputs, ladderRead } from './coord/overlordLadderRead.js';
import { loadFactsOf } from './accountLoad.js';
import { DECISION_QUESTIONS, type DecisionHostKind } from '../../shared/decisionModel.js';
import { decisionEgressOf, isPrivateAddress } from './coord/decisionModel.js';
import { createHttpDecisionModel, readDecisionModelKey } from './coord/decisionModelHttp.js';
import { decisionArmingStore, decisionAskStore, releaseDecisionReservations } from './coord/decisionModelStore.js';
import type { DecisionEgress, DecisionFetch, DecisionStateReads, LabelledCases } from './coord/decisionModelPort.js';
import { labelLaneReadsOf, labelledCasesOf, labelRefFactsOf } from './coord/labelQueueStore.js';
import type { MeasuredLabels } from './coord/labelQueuePorts.js';
import { allowAll } from './linear/policyPoint.js';
import { LinearRateService } from './linear/rate.js';
import { LinearRefresher } from './linear/refresher.js';
import { planSyncFor } from './linear/planSync.js';
import { driftPassFor } from './linear/driftPass.js';
import { linearMigrationFor } from './linear/migration.js';
import { noticeSink } from './notice.js';
import { readLinearStore } from './linear/store.js';
import { measuredTeamRoutes } from './linear/route.js';
import { fleetTicketLaneFor } from './coord/fleetTicketLane.js';
import { accountOpsFor } from './accounts/ops.js';
import { TestboxAudit } from './testboxAudit.js';
import { testboxCaptureTransport } from './testboxCapture.js';
import { testboxBuildCopy } from './testboxBuildCopy.js';
import { testboxAdminOpsFor } from './testboxAdmin.js';
import { SecretMasker, SHAPE_ONLY_MASKER, fingerprintAnswerOf, fingerprintGeneration, fingerprintRow } from './accounts/mask.js';
import { mkdirSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const cfg = loadConfig();

// Read once at boot: what THIS box's deploy stamped it as, or null on a dev
// checkout / never-stamped box. See buildinfo.ts — never a throw.
const build = readBuildInfo(cfg.buildInfoPath);

// Web Push is optional — only wired when a VAPID keypair is configured.
const push = cfg.vapidPublic && cfg.vapidPrivate
  ? new PushService(
      { publicKey: cfg.vapidPublic, privateKey: cfg.vapidPrivate, subject: cfg.vapidSubject },
      path.join(cfg.home, '.ccrc', 'push-subs.json'),
      SHAPE_ONLY_MASKER,
    )
  : undefined;

// Unlike `push`, these need no configuration — the catch-up log and presence
// suppression are useful even on a box with no VAPID keys, so both are always
// wired. Same directory as the push subscription store.
const notifyLog = new NotifyLog(path.join(cfg.home, '.ccrc', 'notify-log.json'));
const viewers = new Viewers();

// The box token (spec 4.2, D-4388): minted, adopted or recovered by `bootBoxToken`,
// which refuses a hand-made unusable or placeholder file exactly as
// `readMailToken` did and never adopts a retired value. Every warning it
// returns is one line with paths and words only. The holder replaces the old
// string: every call site still reads `deps.mailToken ?? null` at request time,
// and the driver below mutates the holder in place.
const tokenBoot = await bootBoxToken({
  mailTokenPath: cfg.mailTokenPath, home: cfg.home, role: cfg.role, roleSource: cfg.roleSource,
  fleetMode: cfg.fleetMode, now: Date.now(),
});
for (const line of tokenBoot.warnings) console.warn(line);
const mailToken = tokenBoot.holder;

// R24 (delegation broker wave 3): an active coordination restore marker stops the process BEFORE coord.db is opened, and so does a
// marker that cannot be measured (fail closed). `ccrc coordination-snapshot` publishes the marker while it replaces coord.db and the
// delegation journal and checkpoint, so booting over it would open a half-replaced set. Refused the way the agent-link check below
// refuses: one `ccrc-server:` line on stderr, then a nonzero exit.
const restoreRefusal = coordinationRestoreRefusal(cfg.ccrcDir, COORDINATION_RESTORE_MARKER_FILE);
if (restoreRefusal !== null) {
  console.error(restoreRefusal);
  process.exit(1);
}

// Opened at the root, before the watcher: a database that cannot be migrated
// must stop the process, not be discovered by the first sweep that touches
// it. The throw is deliberately uncaught — `deploy.sh`'s `verify-service.sh
// ccrc.service` (added this build) is what turns it into a failed deploy with
// the journal tail attached, rather than a green deploy in front of a
// three-second crash loop.
// The process's ONE set of time ports (Overlord spec §11.5): both modes and every consumer get the same object, through
// `Deps.time`. Nothing else builds the system adapters (`single-definition/time-ports.test.ts`). Built before the store,
// whose boot pass below reads its clock; it takes no argument and reads nothing the store builds.
const time = systemTimePorts();
const coordDb = openCoordDb(cfg.coordDbPath);
// Landing order wave 5f (shared contract §6): the store owns ONE authority journal, `landing.log` inside `cfg.ccrcDir`
// (made here, because the adapter never creates a directory), and its landing entrances start fenced. The replay below
// is the only thing that opens them, and it runs before the HTTP server, the watchers and every timer, in both fleet
// modes (one store, built above the mode branch). A callback that cannot prove the connection closed stops the process.
mkdirSync(cfg.ccrcDir, { recursive: true });
const coord = new CoordStore(coordDb, {
  landingJournal: createLandingJournal(cfg.ccrcDir),
  onUnusableConnection: (): never => { console.error('ccrc-server: landing connection unusable, stopping'); process.exit(1); },
});
const landingReplay = coord.replayLandingJournal();
if (!landingReplay.ok) {
  console.error(`ccrc-server: landing journal recovery refused ${landingReplay.error}`);
  try { coordDb.close(); } catch { /* the process stops either way */ }
  process.exit(1);
}
// Programme lifecycle W1 (spec §15, D-8983): the boot re-measure, before any door opens, so an end or a claim an older build
// wrote after a rollback is recorded and put through the migration's rules. A second boot writes nothing. It is a
// re-measurement, not a migration (W1 review, A5): its transaction rolls back whole on a throw, and the server starts on
// the rows as they are, saying so, rather than refusing every boot until a rollback.
try {
  const rm = coord.remeasureProgrammesAtBoot(time.clock.wall());
  if (rm.started + rm.states + rm.released + rm.bound + rm.renewed > 0) {
    console.warn(`ccrc-server: programme lifecycle re-measure: ${rm.started} started, ${rm.states} states, ${rm.released} released, ${rm.bound} bound, ${rm.renewed} renewed`);
  }
} catch (err) {
  console.warn(`ccrc-server: programme lifecycle re-measure failed and wrote nothing (${err instanceof Error ? err.message : String(err)}); the rows are served as they are`);
}
// The Overlord's private store (context C11; Overlord W1 private store A): opened after coord.db and before the watcher, and
// its throw (`PrivateStoreUnmigratable`) stops the process as coord.db's does. Its privacy journal never stops it: a journal
// the open cannot trust leaves every message record refused (`journal-unreadable`), and `operatorModelBootLines` says what to do.
let readWitnessedMessageIds: WitnessedMessageIds['witnessHighestIds'] = () => 'unmeasured';
const operatorModel = openOperatorModelStore(cfg.operatorModelDbPath, cfg.ccrcDir, time.clock.wall(),
  { witnessHighestIds: () => readWitnessedMessageIds() });
for (const line of operatorModelBootLines(operatorModel, cfg.home)) console.warn(`ccrc-server: ${line}`);
// I8, once, with both stores open and before the watcher: re-derive what a crash left (counts only, never a text).
// The citations port is W2's measured adapter (request record A): the request record's cited messages, with no restore floor
// until act journal B's Confirm the restore supplies one.
{ const bp = runOperatorModelBootPass({ operatorModel: operatorModel.store, coord,
    citations: () => requestCitations(citedMessagesForBoot(coordDb), { kind: 'none' }), now: () => time.clock.wall() });
  console.warn(`ccrc-server: ${bootPassSummary(bp.counts)}`); for (const line of bp.lines) console.warn(`ccrc-server: ${line}`); }
// The push outbox's boot pass (Overlord W1, `pushSender.ts#bootPushOutbox`): synchronously, before the fleet link
// connects, the server listens or the watcher starts, so nothing can push before it and every `sending` row it finds
// belongs to a process that died.
bootPushOutbox(coord, time.clock);
// The response record's boot (Overlord W1, question 17): one `response_boots` row, before anything can push, so every
// response row this process writes carries this boot's epoch (or `unmeasured` when the row could not be written).
const responseBoot = coord.recordResponseBoot(build?.sha ?? null, time.clock.wall());
if (!responseBoot.ok) console.warn(`ccrc-server: response record: ${responseBoot.detail}; this process's response rows are stamped unmeasured`);
// The Overlord's start lane records its boot (spec §3.2.1, C84; auto-start PR 1, Task 9): right after this process's own
// `response_boots` row and before the responses lane's first retention pass, so a boot of a build without the lane since the
// lane last recorded one is still a row here, and holds the consent's `on` record (it reads `unconfirmed` until a new confirm).
for (const line of coord.recordLaneBoot(responseBoot.ok ? responseBoot.epoch : 'unwritten', time.clock.wall())) console.warn(`ccrc-server: ${line}`);
// The Overlord authority journal (Overlord W1, `coord/overlordAuthorityJournal.ts`, spec §7.6): built once, its guard
// passed to the writer as its port, and its boot coherence (Table 7.6a, after the torn-tail heal) run before the fleet link,
// the HTTP server, the watchers and every timer. A detected rollback fences the doors, never the boot: the server starts
// whatever the verdict, and the boot step logs it.
const overlordAuthorityPort: AuthorityBootPort = {
  healTornTail: () => overlordAuthority.healTornTail(coordDb), measure: () => overlordAuthority.measure(coordDb),
};
const overlordAuthorityGuard: OverlordAuthorityGuard = new OverlordAuthorityGuard(overlordAuthorityPort);
const overlordAuthority: OverlordAuthorityJournal = new OverlordAuthorityJournal(
  overlordAuthorityFileAt(cfg.ccrcDir), { clock: time.clock }, overlordAuthorityGuard);
// The ladder's `restore-detected` latch is raised on the guard's report, registered BEFORE the boot step so a non-coherent boot
// verdict raises too (ruling F4; `coord/overlordRestoreLatch.ts`).
raiseRestoreDetectedOn(overlordAuthorityGuard, { coord, journal: overlordAuthority, clock: time.clock, entropy: time.entropy, inTransaction: () => coordDb.isTransaction, warn: (line) => console.warn(line) });
runOverlordAuthorityBoot(overlordAuthorityPort, overlordAuthorityGuard, (line) => console.warn(line));
// The Overlord act journal (W2 act journal A, `coord/overlordActJournal.ts`, §7.6): the file's one writer, on the same guard, its
// torn tail healed at boot after the authority journal's. Act rows A's store takes it as its port when its writers gain a caller.
const overlordActs = new OverlordActJournal(overlordActsFileAt(cfg.ccrcDir), { clock: time.clock }, overlordAuthorityGuard);
const actHeal = overlordActs.healTornTail(coordDb);
if (actHeal.kind === 'healed') console.warn(`ccrc-server: the Overlord act journal's torn tail was kept aside as ${actHeal.name} and cut`);
if (actHeal.kind === 'cut-failed') console.warn(`ccrc-server: the Overlord act journal's torn-tail cut failed (${actHeal.error})`);
// The process's ONE `PoolEdgeLog` — beside `coord`, same reason as
// `routes.ts`'s `LedgerLog`: `CoordStore.setAccountPools` calls `log.append`
// INSIDE its transaction, so every caller needs to share this one instance
// rather than each route constructing its own.
const poolEdgeLog = new PoolEdgeLog(defaultPoolEdgeLogPath(cfg.home));

// The process's ONE catalogue poller (design 2026-09-20 §7), beside `coord`
// because its only write is `coord.applyReleaseListing`. Its state and ETag
// are memory (D-3182). A box whose release source
// could not be read (Task 9, D-3175) still builds one: every poll
// then answers `no-release-source` and sends nothing — said once, here.
const catalogue = createCataloguePoller({ source: cfg.releaseSource, apiUrl: cfg.releaseApiUrl, store: coord });
if (cfg.releaseSource.ok === false) {
  // `env-malformed` carries `path: null` (Task 9): the fault is the env pair, not a file.
  const where = cfg.releaseSource.why === 'env-malformed'
    ? 'CCRC_RELEASE_OWNER/CCRC_RELEASE_REPO are both set and one is not a plain GitHub name'
    : cfg.releaseSource.path;
  console.warn(`ccrc-server: no release source (${cfg.releaseSource.why}: ${where}) — the update ` +
    'catalogue will not poll. Set BOTH CCRC_RELEASE_OWNER and CCRC_RELEASE_REPO in ~/.ccrc/ccrc.env, or run the ' +
    'server from an installed tree whose ccd/ccrc carries its release-source lines.');
}

// D-3209: validated once, beside the release-source check above — a bad
// `apiUrl` is just as fatal to the catalogue lane as a missing owner/repo.
const releaseApiUrlProblem = apiBaseProblem(cfg.releaseApiUrl);
if (releaseApiUrlProblem !== null) {
  console.warn(`ccrc-server: ${releaseApiUrlProblem} — the update catalogue will not poll.`);
}

// The process's ONE `UpdateIntentLog`, beside `poolEdgeLog` and for its reason:
// `CoordStore.setIntent` appends to it INSIDE its transaction, so the intent
// route must share this instance rather than construct its own (design
// 2026-09-20 §6).
const updateIntentLog = new UpdateIntentLog(defaultUpdateIntentLogPath(cfg.ccrcDir));

// The collector switch's ONE generation journal and this process's ONE boot nonce (path-identity spec 2026-10-12
// §5.2, §5.6), beside `updateIntentLog` and for its reason: `CoordStore.setCollectLane` appends to the journal INSIDE
// its transaction, so the route and the collector's latch share this instance. The journal resolves through
// `cfg.ccrcDir`. The nonce is minted once per process and read only by the route's confirm key, so a key minted
// before a restart never confirms after it; it never enters L1 state.
const collectLane: CollectLaneDeps = {
  journal: collectLaneJournalAt(defaultCollectLaneJournalPath(cfg.ccrcDir)),
  bootNonce: randomUUID(),
};

// ONE queue, above the mode branch, so both modes and both consumers get the
// same object. Serialising the naming sweep's rename against
// POST /workspace/reap is the point; a per-consumer queue would serialise a
// call only against itself.
const queue = new KeyedQueue();

// The one agent connection, hoisted out of the remote arm so the `ready`
// hook below can reach it once the watcher exists. Null in local mode.
let fleetClient: FleetClient | null = null;
const perf = new PerfRecorder();   // console speed S1: timers that change nothing; started beside the watcher, stopped by `watcher.stop()`
let deps: Deps;
if (cfg.fleetMode === 'remote') {
  if (!cfg.agentUrl || !cfg.agentToken) {
    console.error('ccrc-server: CCRC_FLEET=remote requires CCRC_AGENT_URL and CCRC_AGENT_TOKEN');
    process.exit(1);
  }
  const fleet = connectFleet({ url: cfg.agentUrl, token: cfg.agentToken, onRoundTrip: (op, ms) => perf.link(op, ms), peerSeams: realPeerSeams() });
  fleetClient = fleet.client;
  // The composition root is the ONLY place a raw `Runner` is in scope: it binds
  // one into `runCcd` and hands the other to `Tmux`'s constructor. Nothing
  // downstream holds a runner, which is what makes `CcdArgv` total (task 13S).
  deps = {
    cfg, perf, build, runCcd: ccdRunner(fleet.runner, cfg), tmux: new Tmux(fleet.runner), io: fleet.io,
    spawnPty: fleet.spawnPty, fleetState: fleet.state, push, notifyLog, viewers, queue, time, mailToken, coord,
    poolEdgeLog,
    catalogue,
    updateIntentLog,
    collectLane,
    updateRunner: localUpdateSpawnFor(cfg.home),
    sendUpdateOp: (tag, kind) => fleet.client.request({ t: 'req', op: 'update', tag, kind }, UPDATE_OP_TIMEOUT_MS),
    fleetIdentity: fleet.identity,
    refreshCaps: makeRefreshCaps(fleet.client, fleet.state, fleet.identity, recordCcdVerbs),
  };
} else {
  // Fix round 3 (task 14, Important #3): real evidence, not an absent
  // `fleetState` — `stopSurfaceSupported` (and any future capability that
  // adopts its inverted, refuse-on-no-evidence default) would otherwise be
  // permanently dead in this, the DEFAULT deployment mode.
  //
  // NOT AWAITED (fix round 4, task 14, Important #1): `readLocalCcdCaps` is
  // bounded (`LOCAL_CAPS_TIMEOUT_MS`), but bounded is still a delay on the
  // boot path if this line blocks on it — measured against a `ccd` stub
  // that merely sleeps: the whole point of NOT gating `app.listen()` on
  // this is that the server should be answering `/health` immediately,
  // with `ccdVerbs: null` (no evidence — the honest, already-safe answer
  // both `verbSupported` and `stopSurfaceSupported` give it) until the
  // real read resolves and mutates this object in place — the exact
  // pattern `refreshcaps.ts`'s `makeRefreshCaps` already uses for the
  // remote-mode timer, applied once here instead of on a schedule.
  const fleetState = {
    connected: true, downSince: null, ccdVerbs: null as string[] | null,
    // `rosterFp` stays null in local mode BY MEASUREMENT, not by omission:
    // there is no second box, so there is no installed projection to compare
    // ours against, and `rosterAgreement` maps null to `'unknown'` — never
    // `'divergent'`. Reporting a digest here would be reporting agreement
    // with ourselves, which is the one answer the banner must not show.
    rosterFp: null as string | null,
    // Null for the same reason, one comparison down: `build` on this object
    // means "what the OTHER box reported", and in local mode there is no other
    // box. Putting this process's own stamp here would make `buildAgreement`
    // compare it with itself and answer `'agreed'` — a green tick for a check
    // that never ran, and the one answer worse than saying nothing.
    build: null as BuildInfo | null,
    // `observedEpoch` is OMITTED entirely (review T8-R1, F6), not set to an
    // explicit `null` the way `rosterFp`/`build` are just above — and this is
    // a DIFFERENT reason, not the same one restated. Those two are
    // cross-box COMPARISONS with no second box to compare against in local
    // mode, so `null` there is a considered "not applicable". `observedEpoch`
    // is not a comparison — it is a fact about what pool epoch THIS box
    // holds, which this box, running its own `ccd` locally, could in
    // principle answer. Nothing here reads `~/.cc-sessions/pool-epoch` to
    // populate it, so the omission is an honest gap (no evidence gathered),
    // not a decided absence — `fleetstate.ts`'s own comment on this field
    // says the same. `FleetState` declares the field OPTIONAL, so the
    // omitted key reads as `undefined` on access either way.
  };
  // Local mode's epoch is 0 (the cell below is never invalidated), so the one read asks and lands under epoch 0:
  // the measured rule then writes only a non-null list (D-7079).
  void readLocalCcdCaps(cfg.ccdBin).then((verbs) => {
    recordCcdVerbs(fleetState, { from: 'measured', verbs, askedEpoch: 0, epochNow: () => 0 });
  });
  // Path-identity spec 2026-10-12 §5.2, local mode. There is no agent connection, so nothing invalidates this cell
  // and its epoch stays 0. The inventory's own sweep publishes THIS box's directly read node-id into it
  // (`runInventory`'s `ownIdentity`), because in local mode this box is the fleet node. A box whose node-id cannot
  // be read stays unmeasured; the connection label is never an identity.
  const localFleetIdentity = new FleetIdentityCell();
  deps = {
    cfg, perf, build, runCcd: ccdRunner(realRunner, cfg), tmux: new Tmux(realRunner), io: localIOFor(cfg.home),
    spawnPty: attachPty, push, notifyLog, viewers, queue, time, mailToken, coord,
    poolEdgeLog,
    catalogue,
    updateIntentLog,
    collectLane,
    updateRunner: localUpdateSpawnFor(cfg.home),
    fleetIdentity: localFleetIdentity,
    // `connected`/`downSince` are inert for local mode — every reader of
    // them is gated on `cfg.fleetMode === 'remote'` first (server.ts,
    // watch.ts) — so `true`/`null` are placeholders, never read as a claim
    // about remote fleet reachability. `ccdVerbs` is the one field this
    // object exists to carry — `rosterFp` is inert here for the reason
    // stated at its own initializer above.
    fleetState,
  };
}

// The isolation word (Overlord W1, §7.4, H28): the server's own facts measured once, here, over every path it holds; the
// reader reads them with the live fleet state on each call. The log holder logs the reading at boot and after each change
// of the link, by word and cause only.
deps.isolation = wireIsolation(cfg.fleetMode, measureServerFacts(cfg, codeRootOf(fileURLToPath(import.meta.url))),
  cfg.agentToken, cfg.fleetMode === 'remote' ? fleetClient : null, (line) => console.warn(line));

// Loaded before anything that could touch it (the watcher's first tick can
// fire a push the instant it starts) — a load racing a record would let a
// freshly-minted epoch silently supersede the one events were just recorded
// under.
await notifyLog.load();

const bus = new Bus();
const watcher = new FleetWatcher(deps, bus);
// Mid-turn mail (plan Task 4.4): a landed ack kicks the mailhold projection, so a released hold clears at the next tick.
deps.onMailAcked = () => watcher.kick(MAIL_HOLD_LANE_ROW);

// Design 2026-09-20 §8: a `ready` frame measures the fleet node at once. The
// handshake is when an agent that just restarted — a self-update among the
// reasons — becomes measurable, and a minute is too long to show the old
// build. A `ready` that fired before this line (the client connects while
// `notifyLog.load()` is awaited above) is covered by the first tick: the
// inventory lane's clock starts at 0.
fleetClient?.onConnected(() => watcher.triggerInventory());

// The box-token driver (spec §5): its own unref'd 60 s timer, never a lane in
// watch.ts. Built before buildServer so the claim door and the rotate route read
// it from `deps.tokenDriver`; started after listen. `lastReadyAt` is the time
// of the last agent handshake, which re-probes a learned hold and resets backoff.
let lastReadyAt: number | null = null;
fleetClient?.onConnected(() => { lastReadyAt = Date.now(); });
const tokenStore = fileTokenStore(tokenPaths(cfg.mailTokenPath, cfg.home));
const tokenDriver = new BoxTokenDriver({
  store: tokenStore, holder: tokenBoot.holder,
  link: fleetClient === null ? null : tokenSyncLinkOver(fleetClient),
  generation: fleetClient === null ? null : generationReaderOver(deps.io, cfg.ccrcDir, Date.now),
  rows: gateRowsOver(coord, () => cfg.fleetMode === 'remote' && (deps.fleetState?.connected ?? false), () => lastReadyAt),
  env: { fleetMode: cfg.fleetMode, role: cfg.role, roleSource: cfg.roleSource, agentEnvMarksFleet: tokenBoot.agentEnvMarksFleet },
  bothWriter: tokenBoot.bothWriterArmed ? fileBothRoleWriter(tokenStore.paths) : null,
}, tokenBoot);
deps.tokenDriver = tokenDriver;
// The ONE Linear rate service (D-7670, R4; spec §6.7, #1444), on the wall clock: every caller of Linear asks it before
// each call, so nothing else holds a bucket. Its state lives in memory and starts each lane at a quarter on a restart.
const linearRate = new LinearRateService(Date.now);
deps.linearRate = linearRate;
// The ONE background refresher (D-7668; spec §4.3), over the same rate service: it alone asks Linear for a slot's teams
// after a routing miss, a slot at a time, on each slot's floor, never inside a request.
const linearRefresher = new LinearRefresher({ ccrcDir: cfg.ccrcDir, rate: linearRate });
deps.linearRefresher = linearRefresher;

// The account audit (D-5516) over the one coord.db, and the ONE `AccountOps` arm (spec §13.2, G13), chosen by
// `cfg.fleetMode` ONLY: in remote mode the local spawner is never constructed, so `ccrc account` can never run on
// the controller. Built before `buildServer`, which hands the audit to the step-up lock and the arm to the account
// routes (A14 onward).
const accountAudit = new AccountAudit(coord.db);
deps.accountAudit = accountAudit;
// The test box ledger (D-8166) over the same coord.db, and the ONE `TestboxAdminOps` arm, chosen by `cfg.fleetMode` ONLY as the
// account arm is: a remote fleet gets the agent's `testbox-admin` op, and the local spawner is never constructed there.
const testboxAudit = new TestboxAudit(coord.db);
deps.testboxAudit = testboxAudit;
deps.testboxAdmin = testboxAdminOpsFor(cfg, deps.io);
// D-8289: the capture queue's transport, over the fleet connection's `testbox-capture` op (build capture runner spec §2.5).
deps.buildCapture = testboxCaptureTransport(() => deps.io);
// Spec §2.2: the copy the lane asks for after a `build-absent`, over the same one admin lane arm.
deps.buildCopy = testboxBuildCopy(() => deps.testboxAdmin);
// The Linear write journal (D-7671) over the same coord.db, its one instance, and the policy point's default (D-7672):
// both handed to the proxy and Settings routes that journal and ask (LK9, LK11; #1444).
const linearJournal = new LinearJournal(coord.db);
deps.linearJournal = linearJournal;
// The plan tables through their port (D-8181), built once beside the journal: the plan routes' only door to them.
deps.plan = planStorePort(coord.db);
// D-9205: the automatic-ticket setting's row is seeded once from the app clock (the migration seeds nothing), so nothing seen before the install is filed.
try { deps.plan.seedAutoTicketSetting(Date.now()); } catch (err) { console.warn(`ccrc-server: automatic tickets: the setting's seed failed: ${(err as Error).message}`); }
// The weekly replay quiz lane's port (Overlord W1a), over the same coord.db; it raises nothing until the record path ships.
deps.quiz = quizLanePortOf(coord, QUIZ_RECORD_READY);
// The ladder's condition inputs, composed ONCE here, at the composition root, for every reader of the effective rung: the ladder's
// doors and the gate in `server.ts` take `deps.ladderInputs` before their own fallback (kept for tests that build no root), and the
// follow-up lane reads the same object. Each input reads its source at call time, so the witness wired later is seen.
const ladderInputs = deps.ladderInputs ?? ladderConditionInputs({ coord, serverCaps: deps.ladderServerCaps ?? SERVER_CAPS, sidecar: (id) => watcher.currentUsage().get(id), isolation: deps.isolation, accountFacts: () => { const l = watcher.currentLimits(); return l === null ? null : loadFactsOf(cfg.roster, l.limits, coord.accountPoolEdges(), Math.floor(deps.time.clock.wall() / 1000), coord.accountHolds()); }, noWitnessSinceBoot: () => deps.overlordAuthorityExchange?.noWitnessSinceBoot() ?? 'unmeasured' });
deps.ladderInputs = ladderInputs;
// The follow-up lane's port (Overlord W2 follow-up): the request store's readers and transactions over the same coord.db, and the
// ladder read over the one composition above for the Overlord's effective rung.
deps.followUps = followUpLanePortOf({ coord, ladder: () => ladderRead(coord, ladderInputs, deps.ladderWitness ?? deps.overlordAuthorityExchange ?? NO_WITNESS_YET, deps.ladderServerCaps ?? SERVER_CAPS) });
// The forecast lane's port (Overlord W2 forecasts A): the store's own delegates, over the same coord.db.
deps.forecasts = coord;
// The done-test lane's port (Overlord W2 done tests B): the same coord.db, and the store as the reader's port.
deps.doneTests = { db: coord.db, reads: coord };
// The limit sampler's store (Overlord W1 serviceability PR B): `limit_samples` over the same coord.db.
deps.limitSamples = coord;
// The decision model's anchor-set lane and its ports (Overlord W2, plan `w2-decision-model.md` Task 9), over the same coord.db and
// authority journal. Every row ships `off`, so the lane asks nothing until the operator switches one on.
/** The hosted egress screen (question 9; review 2418 F2): the private-name list through its one reader. */
const egressScreen: DecisionEgress['screen'] = (texts) => decisionEgressOf(texts, readPrivateNameList(operatorModel.store, cfg.ccrcDir));
/** Every address a host name resolves to, built once (review 2418 F9): the key door and the adapter use it. */
const decisionResolve = async (name: string): Promise<readonly string[]> => (await lookup(name, { all: true })).map((a) => a.address);
/** The measured labels (the label queue, LQ8): none until its PR B adds `operator-answer` and `routed-to`. */
const labelMeasured: MeasuredLabels = { labelsFor: () => [] };
/** The labelled cases (question 8): the operator's card labels and the measured ones, through the label queue's store. */
const labelledCases: LabelledCases = labelledCasesOf(coordDb, labelMeasured);
/** The weekly label lane's ports: coord.db, and the owners' facts reads for whether a card's refs still exist. */
deps.labelQueue = { reads: labelLaneReadsOf(coordDb, labelMeasured), refs: labelRefFactsOf(operatorModel.store, coord) };
/** State reads over inline fields and `programme` refs (a slug is its own text) only: a `message`, `goals-version` or `mail` ref
 *  reads `unresolvable` here. */
const inlineStateReads: DecisionStateReads = {
  fieldsOf: (row, refs, inline) => {
    const kindOf = (name: string): string | undefined => DECISION_QUESTIONS[row].fields.find((f) => f.name === name)?.refKind;
    if (Object.keys(refs).some((name) => kindOf(name) !== 'programme')) return 'unresolvable';
    return { ...refs, ...inline };
  },
};
/** The lane's state reads (W2 state reads): a `message` or `mail` ref through the one lane reader, over the private store's by-id
 *  read and the coordination store's one-row mail read, and every other case through the inline reader above. The lane never asks it
 *  for a private-state row on a hosted host, and an off-the-record message is never returned; a message's text is otherwise read
 *  only inside a route handler (`operator-message-readers.test.ts`). */
const decisionStateReads: DecisionStateReads = privateStateReadsOf(operatorModel.store, coord, inlineStateReads);
const decisionFetch: DecisionFetch = async (url, init) => { const r = await fetch(url, init); return { status: r.status, body: r.body as AsyncIterable<Uint8Array> | null }; };
const decisionArming = decisionArmingStore(coordDb, overlordAuthority);
const decisionHostNow = (): { kind: DecisionHostKind; endpoint: string; origin: string; modelId: string } | null => {
  const h = decisionArming.hostRead();
  return h.kind === 'host' ? { kind: h.host.kind, endpoint: h.host.endpoint, origin: h.host.origin, modelId: h.host.modelId } : null;
};
deps.decisions = {
  store: decisionArming, labels: labelledCases, states: decisionStateReads, resolve: decisionResolve,
  ask: {
    store: decisionAskStore(coordDb), time,
    arming: (row) => decisionArming.rowSide(row),
    currentLine: (row, h) => {
      const l = decisionArming.currentLine(row, { hostKind: h.kind, origin: h.origin, modelId: h.modelId, revision: DECISION_QUESTIONS[row].revision });
      return l === null ? null : { id: l.id, line: l.line };
    },
    host: decisionHostNow,
    keySet: (origin) => readDecisionModelKey(cfg.ccrcDir, origin).kind === 'value',
    modelFor: (h) => createHttpDecisionModel(h, (origin) => readDecisionModelKey(cfg.ccrcDir, origin), {
      fetch: decisionFetch, resolve: decisionResolve, time, isPrivateAddress,
    }),
    egress: egressScreen,
    stateHash: (state) => createHash('sha256').update(canonicalJson(state) ?? JSON.stringify(state)).digest('hex'),
  },
};
// A crash's unsettled reservations are released at boot, counted as maintenance (spend is over-counted, never under-counted).
try {
  const released = releaseDecisionReservations(coordDb);
  if (released > 0) console.warn(`ccrc-server: decision model: released ${released} reserved call(s) a crash left unsettled`);
} catch (err) {
  console.warn(`ccrc-server: decision model: the boot release of stale reservations failed: ${err instanceof Error ? err.message : String(err)}`);
}
deps.linearPolicy = allowAll;
deps.skillRolloutRevision = COORDINATOR_SKILL_REVISION;   // D-8126 (A9-3): the watcher's `skillRollout` lane runs only where this is set
// The Linear plan sync (D-8182): the one writer of ccrc's own Linear objects, ticked by the watcher's `linearPlanSync` lane.
deps.planSync = planSyncFor({
  coord, plan: deps.plan, ccrcDir: cfg.ccrcDir, rate: linearRate, journal: linearJournal, policy: allowAll, refresher: linearRefresher,
  privateTrackerKeys: cfg.privateTrackerKeys, readLinearStore: () => readLinearStore(cfg.ccrcDir),
  currentFleet: () => watcher.currentFleet(), presenceOf: (id) => coordinatorPresenceIn(watcher.currentFleet(), watcher.currentRegistryIds(), id),
});
// The Linear drift pass (D-8183): reads a managed team's changes and has the sync put the plan's values back; ticked by the watcher's `linearDrift` lane.
deps.driftPass = driftPassFor({
  coord, plan: deps.plan, planSync: deps.planSync, ccrcDir: cfg.ccrcDir, rate: linearRate, journal: linearJournal, policy: allowAll,
  readLinearStore: () => readLinearStore(cfg.ccrcDir), currentFleet: () => watcher.currentFleet(), viaFleet: (ids) => linearJournal.viaFleet(ids),
  presenceOf: (id) => coordinatorPresenceIn(watcher.currentFleet(), watcher.currentRegistryIds(), id), directory: linearRefresher.directory,
});
// The per-team migration (D-8186): ticked by the watcher's `linearMigration` lane; `plan map-propose` and the hierarchy doors reach it.
deps.linearMigration = linearMigrationFor({
  coord, plan: deps.plan, planSync: deps.planSync, ccrcDir: cfg.ccrcDir, rate: linearRate, journal: linearJournal, policy: allowAll,
  readLinearStore: () => readLinearStore(cfg.ccrcDir), directory: linearRefresher.directory,
  presenceOf: (id) => coordinatorPresenceIn(watcher.currentFleet(), watcher.currentRegistryIds(), id), privateTrackerKeys: cfg.privateTrackerKeys,
  // The automatic rollout (D-9221): the journal's `viaFleet` for a share, the feed sink for its lines, the release source for its pilot.
  rollout: { viaFleet: (ids) => linearJournal.viaFleet(ids), notice: (e, mode, opts) => noticeSink(deps)(e, mode, opts), releaseSource: cfg.releaseSource },
});
// The fleet-ticket lane (D-9206): files and settles a ticket for a pull request with no run; ticked by the watcher's `fleetTickets` lane.
const linearMigration = deps.linearMigration;
deps.fleetTickets = linearMigration == null ? null : fleetTicketLaneFor({
  plan: deps.plan, coord, sessions: () => watcher.prSessionsForTickets(), runCcd: deps.runCcd, ...(deps.fleetState ? { fleetState: deps.fleetState } : {}),
  teamRoutes: async () => {
    const store = await readLinearStore(cfg.ccrcDir).catch(() => null);
    return store === null ? null : measuredTeamRoutes(store);
  },
  privateTrackerKeys: cfg.privateTrackerKeys, now: () => time.clock.wall(), warn: (l) => { console.warn(l); },
});
// Wrapped once for reconcile and the roster reload (D-5518, accounts plan Task A12): every answer that carries a
// roster feeds `reloadRoster`, which ingests its fingerprints into the masker's table; an op whose outcome is unknown
// runs the `roster` sub and writes a `reconcile` row. `masker` is read only when an answer lands, after it exists.
const accountOps = reconcilingAccountOps(accountOpsFor(cfg, { client: fleetClient }), {
  reload: (stdout) => {
    const a = rosterAnswerOf(stdout, fingerprintAnswerOf);
    return a === null ? null : reloadRoster(cfg, a, {
      fleetIdentity: () => knownFleetIdentity(deps.fleetIdentity),
      fingerprints: { offer: (f, keep) => masker.offer(f, keep) },
    });
  },
  audit: accountAudit,
  fleetIdentity: () => knownFleetIdentity(deps.fleetIdentity),
  actor: actorOf('ccrc server', ''),
});
deps.accountOps = accountOps;
// A roster the fleet holds that is not this server's (its `ready` frame's fingerprint) is reconciled once per
// disagreement (spec §3.9: "whenever FleetHostBanner sees a roster mismatch"). The ready frame also invalidates the
// fleet identity, which `reloadRoster` needs, so the check runs again when the inventory publishes it (D-6057 (6)).
const reconcileRosterDivergence = (): void => {
  const fleetFp = deps.fleetState?.rosterFp ?? null;
  if (fleetFp !== null && fleetFp !== bodyDigest(generateAccountsSh(cfg.roster))) void accountOps.reconcileDivergence(fleetFp);
};
fleetClient?.onConnected(reconcileRosterDivergence);
if (fleetClient !== null) fleetClient.identity.onKnown(reconcileRosterDivergence);
// The egress mask (D-5513, accounts plan Task A10) over the same coord.db and the box token's holder: every server
// egress of session-derived text passes it. It follows the holder's current value, keeps every previous generation
// whose rows it holds in memory across a rotation, and asks for the re-keying `roster` sub, whose answer it ingests,
// retrying with backoff until it lands (D-5995); A12's `reloadRoster` ingests every other answer's fingerprints.
let operatorFingerprintsReady = false;
const masker = new SecretMasker({
  db: coord.db,
  token: () => mailToken.currentValue(),
  operatorFingerprintsReady: () => operatorFingerprintsReady,
  requestRekey: async () => {
    const r = await deps.accountOps?.run('roster', null, {});
    const fromBox = r?.kind === 'exited' && r.code === 0 ? fingerprintAnswerOf(r.stdout) : null;
    // The operator's pasted secrets (plan PL6) are held here, not on the box, so the box's answer never carries them: their
    // rows are re-keyed under the current token beside it, or a rotation would leave them stale (and the re-key retrying).
    const token = mailToken.currentValue();
    if (token === null || token === '') return fromBox;
    const listed = await operatorSecretRows(cfg.ccrcDir, (laneId, value) => fingerprintRow(token, laneId, value));
    // A slot that could not be read is not named, so its rows stay under their old generation and the re-key retries them.
    // The warn is fixed text: it names no slot and no value (departure pl6f-rekey-unreadable-warn, review 1391 A-12).
    if (listed.unreadable) console.warn('ccrc-server: the operator-secrets store could not be read whole; its unread slots are re-keyed on a later pass');
    // A save that lands while this re-key is in flight keeps its own row: the masker adds the row read here beside an operator
    // lane's current-token rows and drops its older ones, and never writes one the operator removed meanwhile (`ingest`'s
    // `rekey`, reviews 1391 F1 and 1418 F1).
    return withOperatorSecretRows(fromBox, fingerprintGeneration(token), listed.rows);
  },
});
// Old slot rows have only their raw fingerprints. Reuse the re-key reader and beside-write at boot so the research
// lookup starts with their folded spellings too. If the read or write is incomplete, only research storage fails closed.
const bootFingerprintToken = mailToken.currentValue();
if (bootFingerprintToken !== null && bootFingerprintToken !== '') {
  try {
    const listed = await operatorSecretRows(cfg.ccrcDir, (laneId, value) => fingerprintRow(bootFingerprintToken, laneId, value));
    operatorFingerprintsReady = !listed.unreadable && (listed.rows.length === 0 || masker.ingest(
      { gen: fingerprintGeneration(bootFingerprintToken), rows: listed.rows }, { rekey: true },
    ));
  } catch {
    operatorFingerprintsReady = false;
  }
  if (!operatorFingerprintsReady) console.warn('ccrc-server: research storage could not refresh operator fingerprints at boot');
}

deps.masker = masker;
push?.setMasker(masker);
deps.operatorModel = operatorModel.store;
// The audit's 365-day retention, at boot and then daily on its own unref'd timer (D-5620). The Linear journal's 365 days
// ride the same beat (D-7671). Not a row of `LANE_SCHEDULE`: this root holds the three stores, none of them is a watcher
// lane, and the sweep runs before the server listens and whether or not the tick does. A recorded exception (D-8614).
accountAudit.sweep(Date.now());
testboxAudit.sweep(Date.now());
linearJournal.sweep(Date.now());
setInterval(() => { accountAudit.sweep(Date.now()); testboxAudit.sweep(Date.now()); linearJournal.sweep(Date.now()); }, 86_400_000).unref();

deps.overlordAuthority = overlordAuthority;
deps.overlordAuthorityGuard = overlordAuthorityGuard;
// The authority witness exchange (Overlord W1, Task 6, §7.6): built after the guard and the agent link. Its privacy port reads the
// private store's head and digests (`empty` is a wired journal with no record); its boot nonce is the collector switch's.
// The Isolation reader measures the agent's relation against the live link facts, never against a configured fleet mode.
const privacyHead: PrivacyJournalHead = {
  read: () => {
    const h = operatorModel.store.privacyJournalHead();
    if (h.kind === 'unmeasured') return { kind: 'unmeasured', why: h.why };
    if (h.value === 'empty') return { kind: 'empty' };
    return {
      kind: 'head', sequence: h.value.sequence, digest: h.value.digest, highestMessageId: h.value.highestId,
      digestAt: (n) => { const d = operatorModel.store.privacyJournalDigestAt(n); return d.kind === 'unmeasured' ? 'unmeasured' : d.value; },
    };
  },
};
const overlordAuthorityExchange = new OverlordAuthorityExchange({
  journal: overlordAuthority, guard: overlordAuthorityGuard, privacy: privacyHead, boot: collectLane.bootNonce,
  committedRows: () => coordDb.isTransaction ? { kind: 'unmeasured' } : overlordAuthority.readRows(coordDb),
  agent: fleetClient === null ? null : { held: () => fleetClient!.state.authorityWitness, link: witnessLinkOver(fleetClient) },
  relationOf: () => {
    const isolation = deps.isolation;
    return fleetClient === null || isolation === undefined ? 'unmeasured' : isolation.relationOf(isolation.linkOf(fleetClient.state));
  },
  warn: (line) => console.warn(line),
});
fleetClient?.onConnected(() => overlordAuthorityExchange.nudge());
overlordAuthorityGuard.onAppended(() => overlordAuthorityExchange.nudge());
deps.overlordAuthorityExchange = overlordAuthorityExchange;
readWitnessedMessageIds = () => overlordAuthorityExchange.witnessHighestIds();
// Confirm reads the same journal and guard, using the real exchange for its witness facts.
const overlordRestore = new OverlordRestoreState({
  db: coordDb, journal: overlordAuthority, guard: overlordAuthorityGuard, witness: overlordAuthorityExchange,
});
deps.overlordRestore = overlordRestore;
// The invariant monitor (§10.4): its reads and its findings over the same coord.db, journal and guard; shadow until armed.
deps.invariantMonitor = invariantMonitorOver({
  db: coordDb, coord, journal: overlordAuthority, readJournal: () => overlordAuthority.readVerified(), guardState: () => overlordAuthorityGuard.state(),
  clock: time.clock, entropy: time.entropy, log: (line) => console.warn(line),
});
deps.overlordReadiness = readinessLaneOver({ db: coordDb, coord, deps, operatorModel: operatorModel.store, limits: () => watcher.currentLimits() });   // the readiness word (§6.4)
// The act journal's signed head (W2 act journal A): the lane's pass and the head read, over the journal, coord.db and the server's
// one signing key, loaded once on first use (a key that cannot be loaded records the head unsigned, `key-unavailable`).
let actHeadKey: ApprovalSigner | null | undefined;
const actHeadSigner = (): ApprovalSigner | null => {
  if (actHeadKey === undefined) { try { actHeadKey = loadOrCreateApprovalSigner(cfg.ccrcDir); } catch { actHeadKey = null; } }
  return actHeadKey;
};
deps.actHead = {
  pass: (now) => runActHeadSignPass({
    db: () => coordDb, journal: overlordActs, signer: actHeadSigner, approvalsDisabled: () => serverApprovalsDisabled(cfg.ccrcDir),
    isolation: () => deps.isolation?.read() ?? { kind: 'unmeasured', why: 'not-wired' },
    dayOf: (t) => digestDayFor(t, readDigestHour(cfg.ccrcDir)), warn: (line) => console.warn(line),
  }, now),
  read: (at) => readActHeadAnswer({ db: () => coordDb, journal: overlordActs, publicKeyPem: () => actHeadSigner()?.publicKeyPem() ?? null }, at),
};
deps.responseStamp = () => responseStampNow(responseBoot, overlordRestore.restoreGeneration());
// The reply arm of I8 (Overlord W1 chat, PR B): a recorded reply a crash left with no response row gets one, once the stamp exists.
{ const rb = runReplyResponseBoot({ store: operatorModel.store, coordDb, stamp: deps.responseStamp, now: () => time.clock.wall() });
  console.warn(`ccrc-server: ${replyBootSummary(rb.counts)}`); for (const line of rb.lines) console.warn(`ccrc-server: ${line}`); }
const app = await buildServer(deps, bus, watcher);
watcher.start();
perf.start();
// X5 A1.3 (html-artifacts design section 2.2): the artifact listener first, on loopback. It never throws: a failed listen
// writes one warning and turns the tier off (`artifact-listener-down`), and the console's listen below still runs.
if (app.artifactServer !== null && cfg.artifact.state === 'on') await listenArtifactServer(app, cfg.artifact.port);
await app.listen({ host: cfg.host, port: cfg.port });
tokenDriver.start();
console.log(`ccrc-server on ${cfg.host}:${cfg.port} (fleet=${cfg.fleetMode})`);

// Said once at boot, beside the line above: a role DERIVED because CCRC_ROLE
// is absent or invalid (D-3174) is visible nowhere else — the
// inventory's server row carries the role, never where it came from.
const roleNote = derivedRoleNote(cfg);
if (roleNote !== null) console.warn(roleNote);

// A clean shutdown seals the dead-coordinator breaker's typed state (D-4916): the one signal handler this process has. It
// stops the watcher, seals within one bound, says a refusal in one warn line and re-raises the signal (`shutdownseal.ts`).
installShutdownSeal(watcher);
