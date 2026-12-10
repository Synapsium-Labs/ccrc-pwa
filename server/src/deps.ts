// The ports the composition root hands the delivery layer (ARCH-03, #541; D-6003): `Deps`, the one bag `index.ts`
// builds and `buildServer` and `FleetWatcher` take, and `CollectLaneDeps`, one of its members. They are declared here,
// not in `server.ts`, so a consumer below L4 that takes `Deps` (`commands.ts`) reads inward only. This file is
// type-only and emits nothing: a composition-root type, not a domain layer. `server.ts` re-exports both names, so
// every caller that imports them from there still compiles. `WatcherDeps` (D-7579) is `Deps` with `coord` narrowed to
// the watcher's store port, for `FleetWatcher` alone.
import type { CcrcConfig } from './config.js';
import type { BuildInfo } from './buildinfo.js';
import type { Tmux } from './exec.js';
import type { FleetIO } from './io.js';
import type { FleetState } from './fleetstate.js';
import type { CcdArgv } from './ccdargv.js';
import type { CcdResult } from './lifecycle.js';
import type { SpawnPty } from './pty.js';
import type { SecretMasker } from './accounts/mask.js';
import type { FleetIdentityCell } from './fleetidentity.js';
import type { KeyedQueue } from './inject/queue.js';
import type { TimePorts } from './time/ports.js';
import type { PushService } from './push.js';
import type { NotifyLog } from './notifylog.js';
import type { Viewers } from './viewer.js';
import type { ChildReclaimOutcome, ChildReclaimRequest } from './coord/childReclaim.js';
import type { BoxTokenHolder } from './coord/token.js';
import type { TokenRouteDriver } from './token/routes.js';
import type { CoordStore } from './coord/store.js';
import type { OperatorModelStore } from './operatorModel/store.js';
import type { PlanStorePort } from './coord/planStore.js';
import type { PlanSync } from './linear/planSync.js';
import type { DriftPass } from './linear/driftPass.js';
import type { LinearMigration } from './linear/migration.js';
import type { ClaudeCodeOwnLists } from '../../shared/overlord-sandbox.js';
import type { SettleOutcome } from './continuity/routes.js';
import type { FollowUpLanePort } from './coord/followUpLane.js';
import type { QuizLanePort } from './continuity/quizLane.js';
import type { DoneTestLanePort } from './coord/doneTestLane.js';
import type { ForecastLanePort } from './coord/forecastLane.js';
import type { LimitSampleStore } from './limitSampler.js';
import type { DecisionDeps } from './coord/decisionModelLane.js';
import type { LabelLaneDeps } from './coord/labelQueueLane.js';
import type { OverlordAuthorityJournal } from './coord/overlordAuthorityJournal.js';
import type { OverlordAuthorityGuard } from './coord/overlordAuthorityGuard.js';
import type { OverlordAuthorityExchange } from './coord/overlordAuthorityExchange.js';
import type { OverlordRestoreState } from './coord/overlordRestoreState.js';
import type { InvariantMonitor } from './coord/invariantLane.js';
import type { ReadinessLane } from './coord/overlordReadinessLane.js';
import type { LadderConditionInputs, NarrowingWitness } from './coord/overlordLadderRead.js';
import type { WatcherCoordPort } from './coord/ports.js';
import type { PoolEdgeLog } from './coord/pooledgelog.js';
import type { CataloguePoller } from './update/catalogue.js';
import type { UpdateIntentLog } from './coord/updateintentlog.js';
import type { CollectLaneJournal } from './collectLane.js';
import type { LocalUpdateSpawn, SendUpdateOp } from './update/converge.js';
import type { AccountAudit } from './accounts/audit.js';
import type { TestboxAudit } from './testboxAudit.js';
import type { TestboxAdminOps } from './testboxAdmin.js';
import type { BuildCaptureTransport, BuildCopyTransport } from './buildCaptureLane.js';
import type { AccountOps } from './accounts/ops.js';
import type { AuthAttempts } from './accounts/attempts.js';
import type { FetchLike } from './linear/client.js';
import type { LinearJournal } from './linear/journal.js';
import type { LinearWritePolicy } from './linear/policy.js';
import type { LinearRateService } from './linear/rate.js';
import type { LinearRefresher } from './linear/refresher.js';
import type { PerfRecorder } from './perf/recorder.js';
import type { IsolationReader } from './isolationFacts.js';
import type { readActHeadAnswer } from './coord/overlordActHeadLane.js';
import type { ReviewFs, ReviewStore } from './review/store.js';
import type { ResponseStamp } from '../../shared/responses.js';

/** The collector switch's composition (path-identity spec 2026-10-12 §5.2, §5.6), built once in `index.ts`: the ONE
 *  generation journal `CoordStore.setCollectLane` appends to inside its transaction, and this process's boot nonce,
 *  which only the switch route's confirm key reads. One object, so "no journal" has one spelling: `Deps.collectLane`
 *  absent. */
export interface CollectLaneDeps { readonly journal: CollectLaneJournal; readonly bootNonce: string }

export interface Deps {
  cfg: CcrcConfig;
  /** Draft review's fixture seam: hand in the open store or the filesystem with which to open it. */
  review?: { store?: ReviewStore; fs?: ReviewFs };
  /** The PWA root's seam (draft review X3 R2.2): absent means `findPwaRoot()`, the built `dist-pwa/` beside the
   *  server; `null` means API-only (no static files, and `GET /review` answers 404); a string is a test's built tree
   *  or a fixture root holding a stand-in `review.html`. Type-only: nothing reads it from the environment. */
  pwaRoot?: string | null;
  /** The timing recorder (console speed S1): absent in tests; `index.ts` builds one. It changes no behaviour. */
  perf?: PerfRecorder;
  /** The deploy's build stamp (buildinfo.ts, read once at boot from
   *  `cfg.buildInfoPath`). `null` on a dev checkout or an unstamped box;
   *  absent has the same meaning — `/health` treats both as null, and so does
   *  `/api/fleet/health` when no coordination database is wired, where this
   *  is the OWN side of the two-box skew comparison (`buildAgreement`,
   *  against `fleetState.build`); with one, the inventory's server row is
   *  (design 2026-09-20 §14). Either way an unstamped server answers
   *  `'unknown'` rather than manufacturing a disagreement with the fleet host
   *  out of a stamp it never had. */
  build?: BuildInfo | null;
  /** The ONLY path to `ccd`. There is deliberately no raw `run` here: with one,
   *  "every ccd argv is built in ccdargv.ts" is enforceable only by scanning
   *  source text, which was defeated four times in four rounds. The parameter
   *  type is the enforcement now — see task 13S and `CcdArgv`. */
  runCcd: (argv: CcdArgv) => Promise<CcdResult>;
  tmux: Tmux; io: FleetIO; spawnPty?: SpawnPty;
  /** The egress mask (D-5513, accounts plan Task A10): every server egress of session-derived text passes it. Absent
   *  (a test, mainly): `SHAPE_ONLY_MASKER`, so the shapes are masked even where nothing wires the table. */
  masker?: SecretMasker;
  /** The response record's stamp (Overlord W1, `responses/stamp.ts#responseStampNow`): set once by `index.ts` from this
   *  boot's `response_boots` row. Absent (a narrow test), a push is sent with no response row and no push id (slug
   *  no-stamp-no-response-row). */
  responseStamp?: () => ResponseStamp;
  /** Remote-mode reachability, straight from `connectFleet().state` — its
   *  `connected`/`downSince` fields are ignored in local mode (the fleet is
   *  always "connected" there; every reader gates on `cfg.fleetMode ===
   *  'remote'` first). `ccdVerbs`, though, is populated in BOTH modes as of
   *  fix round 3 (task 14): `index.ts`'s local branch measures its own
   *  box's `ccd caps` at boot (`localcaps.ts`) rather than leaving this
   *  whole object absent, which is what made `stopSurfaceSupported`'s
   *  inverted no-evidence default a dead feature in local mode before this
   *  fix. Genuinely absent only if a caller builds `Deps` some OTHER way
   *  (a test, mainly) and omits it outright. */
  fleetState?: FleetState;
  /** Remote mode only — local mode measures its ccd ONCE, at boot
   *  (`index.ts`), rather than on a timer, so it has nothing to refresh;
   *  its absence is still the local/remote mode test for THIS field, even
   *  though `fleetState` itself is no longer the same tell. */
  refreshCaps?: () => Promise<void>;
  /** The connection-bound fleet node identity (path-identity spec 2026-10-12 §5.2).
   *  - Remote mode: the agent client's own cell (`fleet.identity`). It is invalidated on every ready and close, and
   *    only the inventory's fleet sweep publishes into it, under the epoch it captured.
   *  - Local mode: a cell nothing invalidates (epoch 0). The server row's own sweep publishes into it, because this
   *    box is the fleet node.
   *  It is optional so that the hand-built Deps in tests stay valid. A reader of an absent cell uses
   *  `NO_FLEET_IDENTITY`, which is never known, so nothing arms through it. Production carries it in both arms
   *  (text pins over index.ts). */
  fleetIdentity?: FleetIdentityCell;
  /** The ONE per-session write queue for the process. Built in `index.ts` and
   *  handed to both `buildServer` and `FleetWatcher`, because the naming
   *  sweep's `ws-rename` has to serialise against `POST /workspace/reap` — and
   *  two `KeyedQueue`s serialise nothing at all. Required, not optional: an
   *  absent field with a local fallback is exactly how a second queue gets
   *  built with every suite green. */
  queue: KeyedQueue;
  /** The process's one set of time ports (Overlord spec §11.5): its clock, one-shot scheduler and chance, built once
   *  by `index.ts` from `time/system.ts` and handed on here; a test hands `fakeTime().ports`. Required, so the
   *  composition root cannot omit it (D-8226). Nothing reads it yet; new Overlord and continuity code takes its time
   *  and chance from here, never ambiently. `monotonicMs` below carries the monotonic clock too until it is folded
   *  into `time.clock` (D-8227). */
  time: TimePorts;
  /** Override for tests; defaults to `fleetstate.ts`'s `defaultCachePath()`. */
  stateCachePath?: string;
  /** Web Push — present only when VAPID keys are configured. */
  push?: PushService;
  /** The seq+epoch record of what was actually pushed, so a reconnecting
   *  client can catch up on what it missed. Independent of `push`: it is
   *  useful even on a box with no VAPID keys configured. */
  notifyLog?: NotifyLog;
  /** Which sessions a human is currently looking at, so `FleetWatcher` can
   *  suppress a push for the pane already on screen. */
  viewers?: Viewers;
  /** The child-reclaim sweep's call into wave 3's executor, as a SEAM
   *  (child-reclamation wave 4). Production leaves it UNSET: the watcher then
   *  composes the one executor both triggers share — `reclaimChild` on the
   *  session's own `KeyedQueue` — so a close and a sweep reclaim identically.
   *  A test sets it to assert what the lane asks for without a fleet box. */
  childReclaimExec?: (req: ChildReclaimRequest) => Promise<ChildReclaimOutcome>;
  /** The process's monotonic clock in ms, read by the child-reclaim sweep lane alone. Unset in production: the lane
   *  reads `performance.now()`. A test sets it. */
  monotonicMs?: () => number;
  /** The box token every fleet->server POST must carry (coord/token.ts).
   *  Optional the same way `push`/`notifyLog` are in what a test must supply: a
   *  box with none configured (no holder, or a holder with no current value
   *  because its mint failed) refuses every box-token lane with a 401, verdict
   *  `unconfigured`, and boot says so; there is no unauthenticated mode. NOT optional the
   *  way `queue` refuses to be — there is no fallback here that could quietly
   *  construct a second, different token. A `BoxTokenHolder` since the box-token
   *  lifecycle (spec 4.2): the process's one accept-set, mutated in place by the
   *  driver, so every lane reads it here at request time and a rotation needs no
   *  restart. A literal string is what tests inject, with today's meaning. */
  mailToken?: string | BoxTokenHolder | null;
  /** The box-token driver as the token routes see it (`token/routes.ts`): the
   *  claim door, the hand-out commit, "Rotate now" and the view. Read at request
   *  time. Absent (tests, or a box whose driver was not built) means the claim
   *  door answers `404 no-claim` and the rotate route `501 not-configured`. */
  tokenDriver?: TokenRouteDriver;
  /** The coordination database (Build 7). Optional exactly like `push` and
   *  `notifyLog`: absent means the coord routes answer 501 and the mail lane
   *  never runs, which is what a box with no coordination configured should
   *  do. */
  coord?: CoordStore;
  /** The Overlord's private store (`operator-model.db`, context C11), opened at the root after `coord`. Absent in a test
   *  that builds no store; nothing in PR A reads it. */
  operatorModel?: OperatorModelStore;
  /** The flat-file journal under `pool_edges`/`pool_epoch` (account-pool
   *  membership, design 2026-09-18 §5.2). Constructed in `index.ts` beside
   *  `coord`, not inside a route: `CoordStore.setAccountPools` calls
   *  `PoolEdgeLog.append` INSIDE its transaction, so the route needs the
   *  process's one instance, not a fixture-homed one — same shape as `coord`
   *  itself. Optional the same way `coord` is: a box with no coordination
   *  configured serves no pool-membership routes either. */
  poolEdgeLog?: PoolEdgeLog;
  /** The release-catalogue poller (design 2026-09-20 §7, `update/catalogue.ts`).
   *  Constructed in `index.ts` beside `coord`, whose one catalogue writer it
   *  calls; `FleetWatcher` polls it on its own 30-minute clock and
   *  `POST /api/updates/refresh` on demand. Optional the way `coord` is:
   *  absent, the lane never runs and the update routes read "never checked". */
  catalogue?: CataloguePoller;
  /** The flat-file journal under `update_intent`/`update_epoch` (design
   *  2026-09-20 §6), `poolEdgeLog`'s twin and for its reason:
   *  `CoordStore.setIntent` appends to it INSIDE its transaction, so
   *  `POST /api/updates/intent` needs the process's one instance, built in
   *  `index.ts` beside `coord`. Optional the same way `coord` is: absent, the
   *  intent route answers `501 not-configured`. */
  updateIntentLog?: UpdateIntentLog;
  /** The collector switch's journal and boot nonce (`CollectLaneDeps`), `updateIntentLog`'s twin for the journal's
   *  reason: the route and the collector's latch share the process's one instance. Optional the way `coord` is.
   *  Absent: `GET` and `POST /api/coord/collect-lane` answer `501 not-configured`, and the collector reads its control
   *  state as `journal-not-configured`, never as a missing journal, which would be the bootstrap. */
  collectLane?: CollectLaneDeps;
  /** Design 2026-09-20 §10 (wave 5): the SERVER-role node's own move, spawned on this box with the same absolute
   *  argv the agent uses. A two-template capability, never a raw `Runner` — a runner here would give every
   *  route a way around `runCcd` (D-3397). `localUpdateSpawnFor(realRunner, cfg.home)` in
   *  `index.ts`, both arms; absent → the dispatcher notes the server row and moves nothing there. */
  updateRunner?: LocalUpdateSpawn;
  /** Design 2026-09-20 §10 (wave 5): the fleet link's `request()` narrowed to the `update` op, with
   *  `UPDATE_OP_TIMEOUT_MS`. Remote mode only — in local mode no node is link-reached. */
  sendUpdateOp?: SendUpdateOp;
  /** D-5516 (accounts plan Task A7): the account audit over this process's one coord.db, built in `index.ts`.
   *  Absent → no row is written (a test, a script). */
  accountAudit?: AccountAudit;
  /** D-7671 (#1444, spec §7): the Linear write journal over this process's one coord.db, built in `index.ts`. Its
   *  consumers are the proxy's write routes and the Settings key routes (LK9, LK11). Absent (a test, a script): a
   *  route that needs it answers `linear-unavailable` before any other work, and nothing calls Linear (D-7684). */
  linearJournal?: LinearJournal;
  /** D-8181: the plan tables through their port (`planStorePort(coord.db)`), built once in `index.ts`; the plan routes' store. Absent (a test, a script): they answer `unavailable`. */
  plan?: PlanStorePort;
  /** The follow-up lane's port (Overlord W2 follow-up, `coord/followUpLane.ts#followUpLanePortOf`), built once in `index.ts` over the
   *  coordination database. Absent (a test, a script): the lane does not run. */
  followUps?: FollowUpLanePort;
  /** The weekly replay quiz lane's port (Overlord W1a, `continuity/quizStore.ts#quizLanePortOf`), built once in `index.ts`.
   *  Absent (a test, a script): the lane does not run. */
  quiz?: QuizLanePort;
  /** The forecast lane's port (Overlord W2 forecasts A, `coord/forecastLane.ts`): the coordination store itself, set in
   *  `index.ts`. Absent: the lane does not run. */
  forecasts?: ForecastLanePort;
  /** The done-test lane's port (Overlord W2 done tests B, `coord/doneTestLane.ts`): the coordination database and the store as
   *  the reader's port, set in `index.ts`. Absent (a test, a script): the lane does not run. */
  doneTests?: DoneTestLanePort;
  /** The limit sampler's store (Overlord W1 serviceability PR B, `limitSampler.ts`): the coordination store, set in `index.ts`.
   *  Absent: the `limitSamples` lane does not run. */
  limitSamples?: LimitSampleStore;
  /** The decision model's anchor-set lane and its ports (Overlord W2, `coord/decisionModelLane.ts`), built once in `index.ts` over
   *  coord.db and the authority journal. Absent (a test, a script): the lane does not run. */
  decisions?: DecisionDeps;
  /** The weekly label lane's ports (Overlord W2, the label queue, `coord/labelQueueLane.ts`), built once in `index.ts` over
   *  coord.db and the owners' facts reads. Absent (a test, a script): the lane does not run. */
  labelQueue?: Pick<LabelLaneDeps, 'reads' | 'refs'>;
  /** D-8182: the Linear plan sync, built once in `index.ts` beside the journal; the watcher's `linearPlanSync` lane ticks it. Absent (a test, a script): the lane does nothing. */
  planSync?: PlanSync | null;
  /** D-8183: the Linear drift pass, built once in `index.ts` after `planSync`; the watcher's `linearDrift` lane ticks it and the item route's `hand`/`keep` reach `act`. Absent (a test, a script): the lane does nothing and the acts are `unavailable`. */
  driftPass?: DriftPass | null;
  /** D-8126 (A9-3): the coordinator skill revision the rollout lane announces (`coord/skillRolloutLane.ts`), set in `index.ts`. Absent (a test, a script): the lane does not run. */
  skillRolloutRevision?: string;
  /** D-8186: the per-team migration, built once in `index.ts` after `planSync`; the watcher's `linearMigration` lane ticks it, the
   *  plan routes' `plan map-propose` and the hierarchy routes' doors reach it. Absent (a test, a script): the lane does nothing and
   *  its doors are `unavailable`. */
  linearMigration?: LinearMigration | null;
  /** D-9206: the fleet-ticket lane (`coord/fleetTicketLane.ts`), built once in `index.ts`; the watcher's `fleetTickets` lane ticks it. Absent (a test, a script): the lane does nothing. */
  fleetTickets?: { tick(): Promise<void> } | null;
  /** The Overlord authority journal and its guard (Overlord W1, authority journal plan Tasks 3 and 4), built once in `index.ts`
   *  over `~/.ccrc/overlord-authority.jsonl`, the guard passed to the journal as its `AuthorityGuardPort`. The designation and
   *  ladder stores append through `overlordAuthority.appendInTx`; gates B's step 3 reads `overlordAuthorityGuard.state()`.
   *  Absent (a test, a script): nothing appends an authority record, and a door that needs one refuses. */
  overlordAuthority?: OverlordAuthorityJournal;
  overlordAuthorityGuard?: OverlordAuthorityGuard;
  /** The authority witness exchange (Overlord W1, Task 6), built in `index.ts` after the guard and the agent link: the console door's
   *  `exchange`, the watcher's `authorityWitness` lane's nudge, and PR C's Confirm reads. Absent (a test, a script): the door answers 503 and the lane does nothing. */
  overlordAuthorityExchange?: OverlordAuthorityExchange;
  /** Confirm the restore, the restore generation and `termRaised` (authority journal C, `coord/overlordRestoreState.ts`), built
   *  once in `index.ts` over the same journal and guard. Absent (a test, a script): the Confirm door answers `unavailable`. */
  overlordRestore?: OverlordRestoreState;
  /** The invariant monitor (Overlord W1, §10.4, `coord/invariantLane.ts`), built once in `index.ts` over `coord.db`, the same
   *  journal and guard and the ladder; the watcher's `invariants` lane runs its pass. Absent (a test, a script): the lane does nothing. */
  invariantMonitor?: InvariantMonitor;
  /** The Overlord's readiness word (§6.4, C23, H20; `coord/overlordReadinessLane.ts`), built once in `index.ts` over `coord.db`
   *  and each producer's reader; the watcher's `overlordReadiness` lane runs its pass, and `GET /api/overlord/readiness` serves its
   *  read. Absent (a test, a script): no pass runs, and the read door answers `unavailable`. */
  overlordReadiness?: ReadinessLane;
  /** The act journal's signed head (Overlord W2, act journal A, `coord/overlordActHeadLane.ts`), built once in `index.ts`: the
   *  watcher's `actHeadSign` lane runs `pass`, and `GET /api/overlord/act-head` serves `read`. Absent (a test, a script): no pass
   *  runs, and the read door answers `unavailable`. */
  actHead?: { pass(now: number): unknown; read(at: number | null): ReturnType<typeof readActHeadAnswer> };
  /** Optional future authority witness and condition seams; absence uses the W1 defaults. */
  ladderWitness?: NarrowingWitness;
  ladderInputs?: LadderConditionInputs;
  /** The isolation word's one reader (Overlord W1, §7.4, H28), built once in `index.ts` over the server's boot facts and the
   *  live fleet state. Absent (a test, a script): the ladder's `shared-user` input reads `unmeasured: not-wired`, which caps. */
  isolation?: IsolationReader;
  ladderServerCaps?: readonly string[];
  /** The sandbox settle step's test seams (W1 sandbox B, review 3325 F4 and F6): isolated own lists in place of the release's
   *  (`CLAUDE_CODE_OWN_LISTS`, which lists no build), and a completion signal per settle. Absent: the release's lists, no signal. */
  overlordSandbox?: { readonly ownLists?: ClaudeCodeOwnLists; readonly settled?: (o: SettleOutcome) => void };
  /** D-7672 (#1444, spec §8): the policy decision point on Linear writes; `index.ts` wires `allowAll`. Absent: as
   *  `linearJournal`. Never a grant by actor. */
  linearPolicy?: LinearWritePolicy;
  /** Spec §13.2, G13 (accounts plan Task A7): the ONE `AccountOps` arm, chosen in `index.ts` by `cfg.fleetMode` only
   *  (`accountOpsFor`). The account routes (A14 onward) are its consumers. */
  accountOps?: AccountOps;
  /** D-8166 (test box connect plan TC12): the test box ledger over this process's one coord.db, built in `index.ts`. Absent
   *  (a test, a script): no row is written. */
  testboxAudit?: TestboxAudit;
  /** D-8166 (plan TC12): the ONE `TestboxAdminOps` arm, chosen in `index.ts` by `cfg.fleetMode` only (`testboxAdminOpsFor`).
   *  The test box admin routes are its consumer; absent, they answer `fleetFailed` once the gate passes. */
  testboxAdmin?: TestboxAdminOps;
  /** D-8289: the capture queue's transport to the test box, built in `index.ts`. Absent (a test, a script): builds are
   *  recorded and no job is sent. */
  buildCapture?: BuildCaptureTransport;
  /** Build capture runner spec 2026-11-22 §2.2: the copy of a build the test box refused `build-absent`, over the admin lane,
   *  built in `index.ts`. Absent (a test, a script): such a refusal is recorded `no-admin-lane`, and nothing is copied. */
  buildCopy?: BuildCopyTransport;
  /** Mid-turn mail (plan Task 4.4): called by `POST /api/mail/:id/ack` after an ack lands, never awaited; `index.ts`
   *  composes it as the watcher's kick of the mailhold row, so a released hold's marker clears at the next tick. Absent
   *  (a test, a script): nothing is kicked, and the projection's own beat clears it. */
  onMailAcked?: () => void;
  /** The Linear lookup's test seams (named workspaces S4/S5): the network call and its deadline, read by the preview
   *  route and the workspace create alike so a test reaches neither the network nor an 8 s wait. Absent in
   *  production, where the client's own `fetch` and `LINEAR_TIMEOUT_MS` apply. */
  linear?: { fetch?: FetchLike; timeoutMs?: number };
  /** D-7670, R4 (#1444, spec §6.7): the ONE Linear rate service, built in `index.ts` and passed through by `server.ts`
   *  to every caller of Linear (today the legacy Check again and Connect, and the title lookups). Absent (a test, a
   *  script): nothing calls Linear: a title is the offline one and those two routes answer `linear-unavailable`
   *  (D-7684). `server.ts` never builds a default. */
  linearRate?: LinearRateService;
  /** D-7668 (#1444, spec §4.3): the ONE background refresher of what each Linear slot knows, built in `index.ts` over
   *  the one rate service and passed through by `server.ts` to the routes that need it (today the legacy Check again,
   *  whose check counts as its slot's refresh). Absent (a test, a script): those routes answer `linear-unavailable`
   *  before any Linear call (D-7684). `server.ts` never builds a default. */
  linearRefresher?: LinearRefresher;
  /** The in-memory sign-in attempts (accounts plan Task A21, D-7793): a test's store over its own clock. Absent (production):
   *  `buildServer` makes one per server on the real clock, and disarms its timers when the server closes. */
  authAttempts?: AuthAttempts;
}

/** D-7579 (increment 7, WP2): `Deps` with `coord` narrowed to the watcher's one store port, `WatcherCoordPort`. From
 *  WP10 on, `FleetWatcher`'s constructor takes this in place of `Deps`, so the watcher and its lane files hold no
 *  path to the whole store; until then nothing names it. A `Deps` is assignable to it, so `index.ts` hands the same
 *  bag on. */
export type WatcherDeps = Omit<Deps, 'coord' | 'operatorModel'> & {
  coord?: WatcherCoordPort;
  /** The mail lane's operator-message branch moves one row, `deliver`, and nothing else on the private store; the inbox wake
   *  reads its unsettled facts, text-free; the renewal readings count the messages since a start (`turns`); the name pool's
   *  ask lane reads the private-name list through `readPrivateNameList` (its two reads), for the generation the pool serves; the
   *  response lane's pass deletes the research rows past retention (Overlord W2r PR 3, `deleteResearchThrough`). */
  operatorModel?: Pick<OperatorModelStore, 'moveMessage' | 'messageStateOf' | 'unsettledFacts' | 'messagesSince' | 'privateNamesRead' | 'privateNamesGeneration'
    | 'deleteResearchThrough'>;
};
