// The Overlord's designation doors (Overlord W1, designation A, plan Task 5, and designation C, Tasks 8 and 9; spec §3.1, §3.2
// C2, §3.4 C45, C46, C56). Ring L4, context C5: seven routes, `GET /api/overlord/designation`, `POST /api/overlord/designate`,
// `DELETE /api/overlord/designate`, designation B's `POST /api/overlord/rebind` and `POST /api/overlord/restart`, and the Settings doors `POST /api/overlord/model` and `POST /api/overlord/account-set`. Each is the operator's door, session-gated with NO box token (`OVERLORD_OPERATOR_DOORS`): it asks
// the account gate first (the two writes with a step-up), then runs its body on the coordination serialiser, reads its facts,
// asks its decider (`overlordDesignation.ts`, L1) and acts. The door decides nothing: every refusal word is a decider's, and the
// only tables here are the authority-error map and the order of the create's steps.
//
// THE CREATE'S ORDER (plan Task 5 with the 2026-11-16 rulings): `designatePending`, `body.ensureProject()`, `body.create(…)`
// (its route carries `class`, `profile` and `profiledigest`, never `poolset` or `acctorder`), `bindPendingGeneration`,
// `body.writeSet({poolset, acctorder})`, `body.keepAwake(id, 'on')`, then the first prompt. `acctorder` is written in the same
// act as keep-awake on, and a retire clears both (`drainOwedStops`). Any failure from `designatePending` on, a failed keep-awake
// included (slug `keep-awake-failure-fails-the-create`), records `create-failed`, owes the stop of whatever may exist, drains it
// (an `unknown` create answer is recorded owed and left undrained, review 2366 N2) and answers 502. A keep-awake that reports
// a FOREIGN marker (`kept-foreign`, rc 0) succeeds and raises one operator item that names it. A failed first prompt does not fail the door: the answer says `prompted: false` and the attempt stays pending.
//
// THE PORT. `OverlordBody` is declared here by its consumer; its adapter over ccd is a later task (`overlordBody.ts`), so a test
// hands a fake. No method throws: every failure is an answer.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { BuildAgreement, RouteFields } from '../../../shared/api.js';
import { STATE_DEADLINE_S } from '../../../shared/continuity.js';
import {
  OVERLORD_PROJECT, parseAccountSetBody, parseDesignateBody, parseModelBody, parseRebindBody,
  type DesignateBody, type OverlordModelClass, type RebindSaw, type SettleFact,
} from '../../../shared/overlord-designation.js';
import type { OverlordLanePort } from '../continuity/renewalActs.js';
import type { Roster } from '../../../shared/roster.js';
import { workspaceId } from '../../../shared/slug.js';
import type { AccountGate } from '../accounts/gate.js';
import type { CallerIdentity, ConsoleCaller, RecordedActor } from '../auth/callerIdentity.js';
import type { ActorFlags } from '../ccdargv.js';
import { launchDigestOf } from '../continuity/launchProfile.js';
import type { SessionHost } from '../continuity/sessionHost.js';
import { laneFactsOf, projectHome, type AccountLimits } from '../limits.js';
import { poolRostered, type parsePoolAnswer } from '../poolrule.js';
import { refuseRoute } from '../refuse.js';
import { shareFor, type SharesRead } from '../shares.js';
import type { Clock, Entropy } from '../time/ports.js';
import type { LaneFacts } from '../../../shared/serviceability.js';
import type { CoordStore } from './store.js';
import type { CoordRoutesHandle } from './routes.js';
import type { AuthorityAppendError } from './overlordAuthorityJournal.js';
import type { AuthorityState } from './overlordAuthorityCoherence.js';
import {
  accountSetStepUp, accountSetVerdict, designateVerdict, modelClassVerdict, modelStepUp, overlordAccounts, rebindMovedDetail, rebindVerdict, restartVerdict,
  renewalSetOf, retireVerdict, routeOf, DESIGNATE_LANES, laneReadingOf, type AccountFacts, type DesignateVerdict, type HistoryAgentFact, type OldBodyState,
  type OverlordBodyState,
} from './overlordDesignation.js';
import { consentDoorVerdict, parseConsentBody, retireConsentVerdict } from './overlordConsent.js';
import { laneArmRowViewOf } from './laneArm.js';
import { ANCHOR_SLOT_LANE, type LaneArmLane, type LaneArmRowView } from '../../../shared/lane-arm.js';
import type { ActorRefused, AuthorityAppender, AuthorityRefused, RowUnreadable } from './overlordDesignationStore.js';
import { ladderRead, ladderWire, NO_WITNESS_YET, type LadderConditionInputs, type NarrowingWitness } from './overlordLadderRead.js';
import { isRung, isLadderCauseKey, type Rung } from '../../../shared/overlord-ladder.js';
import type { ReadinessLane } from './overlordReadinessLane.js';
import type { SpendUsageRead } from './portfolioStore.js';
import { overlordSpendOf } from './spend.js';
import type { ReadinessWithSpend } from '../../../shared/overlordSpend.js';
import type { readActHeadAnswer } from './overlordActHeadLane.js';
import { INVARIANTS_READ_ROWS_MAX, invariantsReadAnswer, type FindingsRead, type InvariantPassFact } from './overlordSequenceDoor.js';
import type { FindingMode, FindingTally } from './invariantFindingsStore.js';
import type { SequenceRead } from './overlordSequenceStore.js';
import { rungMoveVerdict, narrowingState, type LadderWriterRefusal } from './overlordLadder.js';
import { LadderStampRefused, type LadderWrite } from './overlordLadderStore.js';
import type { OverlordAuthorityExchange } from './overlordAuthorityExchange.js';
import type { OverlordRestoreState } from './overlordRestoreState.js';
import { readChatEarlierQuery, readChatThreadQuery } from '../../../shared/overlordChat.js';
import type { FleetIO } from '../io.js';
import { composeChat } from './overlordChat.js';
import {
  CHAT_EARLIER_PAGEABLE, CHAT_PAGE_ROWS, chatDesignation, chatThreadComposed, earlierComposed, earlierStep, generationsFact, messagesFact,
  pageByCursor, readinessFact, repliesFact, responsesFact, type GenerationsRead, type MessagesPageRead, type ReadinessChangesRead,
  type RepliesPageRead, type ReplyResponsesRead,
} from './overlordChatDoor.js';
import { historyAgentFor, historyDoorAnswer, type HistoryLink } from './overlordHistory.js';
import type { runOverlordRead } from './overlordRead.js';

// ── the port ──────────────────────────────────────────────────────────────────────────────────────────────────────────

export type BodyAnswer = { ok: true } | { ok: false; detail: string };

/** What a stop answers: `absent` is no registry row for the id, which the drain reads as stopped. */
export type StopAnswer = { ok: true; absent: boolean } | { ok: false; detail: string };

/** `ccd keep-awake` answers `kept-foreign <marker>` with rc 0 when a marker someone else wrote stands: `ok` with each `foreign` marker named. A
 *  marker it cannot read, or a lost answer, is `ok: false`. */
export type KeepAwakeAnswer = { ok: true; foreign: readonly string[] } | { ok: false; detail: string };

/** What the create learned: the incarnation, or why not and whether ccd may have made the session. `unknown` is read as `yes`. */
export type CreateAnswer =
  | { ok: true; generation: string }
  | { ok: false; detail: string; created: 'yes' | 'no' | 'unknown' };

/** The Overlord's body, as the doors need it: every ccd call, behind one port (declared by its consumer; ring L2). */
export interface OverlordBody {
  /** `project-add --empty overlord` when the project is absent (a listing that fails is not "absent": it refuses). */
  ensureProject(): Promise<BodyAnswer>;
  /** `ws-add --title Overlord --wrapper <w> --route class=…,profile=overlord,profiledigest=… overlord <slug>`. */
  create(slug: string, id: string, wrapper: string, route: RouteFields, dec: ActorFlags | null): Promise<CreateAnswer>;
  /** `ccd route --session <id> --set poolset=… --set acctorder=…`; the empty values clear. */
  writeSet(id: string, set: { poolset: string; acctorder: string }): Promise<BodyAnswer>;
  /** `ccd route --session <id> --set class=…`: the model class Settings door's write (C45). */
  writeClass(id: string, cls: OverlordModelClass): Promise<BodyAnswer>;
  /** `profiledigest=` (an empty value clears it). */
  clearProfile(id: string): Promise<BodyAnswer>;
  /** `ccd pool-answer --session <id>`, parsed. */
  poolAnswer(id: string): Promise<ReturnType<typeof parsePoolAnswer>>;
  /** `ccd keep-awake --session <id> --state on|off`. */
  keepAwake(id: string, state: 'on' | 'off'): Promise<KeepAwakeAnswer>;
  /** `ccd ensure <id>`, the resume path (Restart, C23), with the ensure route's asked wake recorded first. */
  ensure(id: string): Promise<BodyAnswer>;
  /** The stop route's own path (`stopCreated`); never throws. */
  stop(id: string): Promise<StopAnswer>;
}

// ── the dependencies ──────────────────────────────────────────────────────────────────────────────────────────────────

/** The coordination store's members the doors call (one `Pick`, so a test hands the real store over an in-memory database). */
export type OverlordCoord = Pick<CoordStore,
  'designationRead' | 'designatePending' | 'rebindPending' | 'bindPendingGeneration' | 'failPending' | 'retire' | 'stopDone'
  | 'raiseItem' | 'accountPoolEdges' | 'accountHolds'
  | 'setModelClass' | 'setAccountSet'
  // The start consent (auto-start PR 1): its one reader and its two door writers (`overlordConsentStore.ts`).
  | 'consentRead' | 'setConsent' | 'requestTryAgain'
  // The store's one reader of a lane-arm row (overlord-v1's guard): the lanes a start needs, read by Start and Rebind, and the
  // anchor slot, read by Restart (call 1941).
  | 'laneArmSetting'>;

export interface OverlordRouteDeps {
  /** The account gate (D-5511): its `actor` is the row's, recorded through `identity` (gates A). */
  readonly gate: AccountGate;
  /** The caller identity port (gates A, Q17): the gate's actor minted at `operator` strength, the one actor a writer takes. */
  readonly identity: Pick<CallerIdentity, 'operator' | 'console'>;
  /** The coordination serialiser: every write door's body runs inside it, so a designate and a retire never interleave. */
  readonly serial: CoordRoutesHandle['serial'];
  readonly coord: OverlordCoord;
  readonly ladder?: { readonly coord: Pick<CoordStore, 'ladderRows' | 'ladderRungRead' | 'setRung' | 'clearLatch'>; readonly inputs: LadderConditionInputs; readonly witness?: NarrowingWitness; readonly serverCaps: readonly string[]; readonly journal?: AuthorityAppender };
  /** The readiness word's read (`ReadinessLane.read`, §6.4), called per request; null when no lane is wired (a test, a script). */
  readonly readiness?: () => ReturnType<ReadinessLane['read']> | null;
  /** The usage sweep's reading of a session, for the Overlord's own spend beside the readiness word (home requests A, HQ9). Absent
   *  (a test, a script): the readiness answer carries no `spend`, as an older server's does not. */
  readonly liveSpend?: SpendUsageRead;
  /** The act journal's signed head read (W2 act journal A, `coord/overlordActHeadLane.ts#readActHeadAnswer`); absent when the
   *  journal is not wired (a test, a script), and the door answers `unavailable`. */
  readonly actHead?: (at: number | null) => ReturnType<typeof readActHeadAnswer>;
  /** The operator's read of the invariant monitor (sequence C): its mode and last pass, and the findings store's reads, each list
   *  asked for one row past the cut so a cut can be told. Absent (no monitor, no store, a test): the read answers 503. */
  readonly invariants?: {
    readonly mode: () => FindingMode; readonly last: () => InvariantPassFact | null;
    readonly open: (limit: number) => FindingsRead; readonly resolved: (limit: number) => FindingsRead;
    readonly counts: () => SequenceRead<{ readonly live: FindingTally; readonly shadow: FindingTally }>;
  };
  /** The authority witness exchange's console arm (Overlord W1 authority journal, Task 6). Absent (a test, a script): the witness door answers 503. */
  readonly exchange?: Pick<OverlordAuthorityExchange, 'exchangeConsole'>;
  readonly consoleFacts?: (req: FastifyRequest) => { readonly armed: boolean; readonly device: string | null };
  /** Confirm the restore (authority journal C, `overlordRestoreState.ts`): its one transaction and the guard's state. Absent (a test
   *  server, a script): both of its doors answer `unavailable` after the gate. */
  readonly restore?: Pick<OverlordRestoreState, 'confirm' | 'authority'>;
  /** The authority journal (`AuthorityAppender`), handed to the writers that append. */
  readonly journal: AuthorityAppender;
  /** The chat's two reads (Overlord W1 chat, Tasks 2 and 3): the one read runner, in its operator mode; the private store's page of
   *  messages (the store itself, so the words are read in the door's handler: `operator-message-readers`), absent without a store;
   *  one identity's generations; the readiness changes; and the history door's agent links and port. Absent (a test server, a
   *  script): both doors answer 503 `unavailable` after the gate and the designation. PR B adds the replies' page (the same store)
   *  and the replies' response rows (text-free, over the coordination database). */
  readonly chat?: {
    readonly readRunner: ReturnType<typeof runOverlordRead>;
    readonly messages: {
      messagesPage(beforeId: number | null, limit: number): MessagesPageRead;
      repliesPage(beforeId: number | null, limit: number): RepliesPageRead;
    } | undefined;
    readonly generationsOf: (identity: string) => GenerationsRead;
    readonly readinessChanges: (sinceMs: number, untilMs: number) => ReadinessChangesRead;
    readonly replyResponses: (replyIds: readonly number[]) => ReplyResponsesRead;
    readonly links: () => readonly HistoryLink[];
    readonly io: Pick<FleetIO, 'overlordHistory'>;
  };
  readonly body: OverlordBody;
  /** The create's route with the Overlord's kit added (Kit W3; `kit/kitDispatch.ts#routeWithKit`, bound by the server). Absent:
   *  no kit is minted, which is the `kit-launch-overlord` row minting nothing, never a wrong kit. */
  readonly kitRoute?: (route: RouteFields) => RouteFields;
  /** The first prompt goes through the renewal lane's port (X4). */
  readonly host: Pick<SessionHost, 'deliver'>;
  readonly clock: Pick<Clock, 'wall'>;
  readonly entropy: Pick<Entropy, 'uuid' | 'hex'>;
  /** The actor flags `ws-add` declares, or null for a ccd that does not know them (`pwaDec(req)`). */
  readonly dec: (req: FastifyRequest) => ActorFlags | null;
  /** The facts the decider reads, each read at request time. */
  readonly facts: {
    /** The fleet state's `ccdVerbs`; null is no evidence. */
    readonly ccdWords: () => readonly string[] | null;
    /** `SERVER_CAPS`. */
    readonly serverWords: readonly string[];
    /** `fleetstate.ts#inventoryBuildAgreement`. */
    readonly builds: () => BuildAgreement;
    readonly roster: () => Roster;
    readonly limits: () => Promise<Record<string, AccountLimits>>;
    readonly shares: () => Promise<SharesRead>;
    /** The authority guard's state (review 2349 F9). `index.ts` wires the guard with the journal, so only a test server omits it. */
    readonly authority?: () => AuthorityState;
    /** Rebind's re-measurement of the bound body (`reclaim.ts#measureClaimant`'s `state`). Absent: `unmeasurable`, which refuses. */
    readonly oldBody?: (sessionId: string) => Promise<OldBodyState>;
    /** Restart's reading of the bound body (`overlordBodyOf` over the watcher's last listing and fleet). Absent: unmeasured. */
    readonly body?: (sessionId: string) => OverlordBodyState;
    /** The server's fleet mode, from its configuration (`config.ts#FleetMode`; `server.ts` hands `deps.cfg.fleetMode`): a start asks
     *  the history op in remote mode only (call 1941, review 4172 F1). Absent (a test server, a script): local, as a server with no
     *  fleet link by configuration, so a rig that hands none is not asked. */
    readonly fleetMode?: () => 'local' | 'remote';
  };
}

/** What a server with no coordination store or no authority journal registers the doors over (a test server, a script): the doors
 *  still exist and still ask the gate first, and every read answers `unmeasured`, which each door refuses as `unavailable` before
 *  any writer is reached. A writer here is unreachable and throws if a later change reaches it; the journal refuses every append. */
const unreachable = (): never => { throw new Error('the Overlord designation store is absent: no door reaches a writer'); };
export const NO_OVERLORD_STORE: { readonly coord: OverlordCoord; readonly journal: AuthorityAppender } = {
  coord: {
    designationRead: () => ({ kind: 'unmeasured', why: 'this server has no coordination store or authority journal' }),
    laneArmSetting: () => ({ kind: 'unreadable', detail: 'this server has no coordination store' }),
    accountPoolEdges: () => new Map(),
    accountHolds: () => ({ ok: false, detail: 'this server has no coordination store' }),
    designatePending: unreachable, rebindPending: unreachable, bindPendingGeneration: unreachable, failPending: unreachable, retire: unreachable,
    stopDone: unreachable, raiseItem: unreachable,
    setModelClass: unreachable, setAccountSet: unreachable,
    // The consent door's `on`, and Retire's `off` (which Retire writes before it reads the designation), reach this writer
    // without a read that could stop them first, so it refuses as the journal here does, never throws.
    consentRead: () => ({ word: 'unmeasured', detail: 'this server has no coordination store' }),
    setConsent: () => ({ ok: false, authority: 'authority-unmeasured', detail: 'this server has no authority journal' }),
    requestTryAgain: unreachable,
  },
  journal: { appendInTx: () => ({ ok: false, error: 'authority-unmeasured', detail: 'this server has no authority journal' }) },
};

// ── tables ────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** The pending attempt's deadline, set once at the create (plan question 5, slug `pending-deadline-covers-the-first-turn`):
 *  derived from the continuity states a healthy first start passes through, never a new literal. */
const PENDING_DEADLINE_MS = (STATE_DEADLINE_S.clearing + STATE_DEADLINE_S.carded + STATE_DEADLINE_S.probing) * 1000;

/** How a refused authority append reaches the wire (X2): the rolled-back word as itself, every other error, `bad-entry` and
 *  `authority-unmeasured` included, as `journal-unreadable`. A table, so a new error word is a compile error here. */
const AUTHORITY_REFUSAL: Readonly<Record<AuthorityAppendError, 'authority-rolled-back' | 'journal-unreadable'>> = {
  'authority-rolled-back': 'authority-rolled-back',
  'authority-unmeasured': 'journal-unreadable',
  'bad-entry': 'journal-unreadable',
  'not-in-transaction': 'journal-unreadable',
  'journal-append': 'journal-unreadable',
};

const LADDER_AUTHORITY_REFUSAL: Readonly<Record<AuthorityAppendError | LadderWriterRefusal, 'authority-rolled-back' | 'journal-unreadable' | 'unavailable'>> = {
  'row-changed': 'unavailable',
  'authority-rolled-back': 'authority-rolled-back', 'authority-unmeasured': 'authority-rolled-back',
  'bad-entry': 'journal-unreadable', 'not-in-transaction': 'journal-unreadable', 'journal-append': 'journal-unreadable',
};
const RUNG_REFUSAL_DETAIL = {
  'capability-missing': (v: Extract<ReturnType<typeof rungMoveVerdict>, { kind: 'refuse' }>) => ({ detail: `the rung needs ${'needs' in v ? v.needs : ''}`, ...('needs' in v ? { needs: v.needs } : {}) }),
  unavailable: () => ({ detail: "the operator's rung could not be read: only off lands" }),
};
const UNREADABLE = 'the designation row could not be read';

/** What a row writer refuses with: the journal's refusal, a row it cannot narrow, a row that already holds an attempt (designate's
 *  `exists`, rebind's `attempt-pending`), or no row to act on. */
type Failure = AuthorityRefused | RowUnreadable | ActorRefused | { readonly ok: false; readonly reason: 'exists' | 'not-found' | 'attempt-pending' };

// ── the drain ─────────────────────────────────────────────────────────────────────────────────────────────────────────

/** What a drain did: the ids stopped (an absent one included) and the ids that stay owed. */
export interface DrainResult { readonly stopped: readonly string[]; readonly owed: readonly string[] }

/** The one drain (review 2349 F5, F6; review 2366 N1): for each id, put the markers off FIRST, clear the set and the profile
 *  digest only when that succeeded, then ALWAYS stop. An `ok` stop, or `absent`, after an `off` that succeeded ends with
 *  `stopDone(id)`. A failed `off` leaves the id owed with its `poolset` and `acctorder` in place, so a later drain retries `off`,
 *  but the body is still stopped; a failed stop leaves the id owed too. `stopped` is the ids this call stopped and cleared. The
 *  route clears are best effort: a stopped body's route record is inert, and an owed id is stopped again by the next drain.
 *  `unrecorded` (review 2366 N4) names ids no row owes: a failure on one is logged as the residual it is, never as owed. */
export async function drainOwedStops(
  deps: { readonly body: OverlordBody; readonly coord: Pick<OverlordCoord, 'stopDone'> }, ids: readonly string[], unrecorded: ReadonlySet<string> = new Set(),
): Promise<DrainResult> {
  const stopped: string[] = [];
  const owed: string[] = [];
  for (const id of [...new Set(ids)]) {
    const off = await deps.body.keepAwake(id, 'off');
    if (off.ok) {
      await deps.body.writeSet(id, { poolset: '', acctorder: '' });
      await deps.body.clearProfile(id);
    }
    const s = await deps.body.stop(id);
    if (s.ok && off.ok) { deps.coord.stopDone(id); stopped.push(id); continue; }
    const why = off.ok ? `could not be stopped: ${s.ok ? '' : s.detail}` : `kept its keep-awake markers${s.ok ? ' (stopped)' : ''}: ${off.detail}`;
    if (unrecorded.has(id)) {
      console.warn(`ccrc-server: the Overlord's body ${id} ${why}; no row owes it, the pending row still names it and the next retire stops it`);
      continue;
    }
    owed.push(id);
    console.warn(`ccrc-server: the Overlord's body ${id} ${why}; it stays owed`);
  }
  return { stopped, owed };
}

/** Everything `overlordAccounts` and the placement read, once per call, the standing account holds among them (renewal readings
 *  PR H: the list leaves a held account out). A read that throws is the caller's to answer, never an empty list. */
async function readAccountFacts(d: { facts: Pick<OverlordRouteDeps['facts'], 'roster' | 'limits' | 'shares'>;
  coord: Pick<OverlordCoord, 'accountPoolEdges' | 'accountHolds'>; clock: Pick<Clock, 'wall'> }): Promise<AccountFacts & { shares: SharesRead }> {
  const roster = d.facts.roster();
  const [limits, shares] = await Promise.all([d.facts.limits(), d.facts.shares()]);
  const edges = d.coord.accountPoolEdges();
  const lanes: Record<string, LaneFacts> = {};
  for (const a of roster.accounts) lanes[a.id] = laneFactsOf(a, limits, shares);
  return { roster, limits, edges, lanes, nowS: Math.floor(d.clock.wall() / 1000), shares, held: d.coord.accountHolds() };
}

// ── the lane port (designation B, plan Tasks 7 and 10) ───────────────────────────────────────────────────────────────

/** What the lane port reaches: the doors' serialiser, store, body and account facts, and the settle step's two entries. */
export interface OverlordLaneDeps extends Pick<OverlordRouteDeps, 'serial' | 'body' | 'clock'> {
  readonly coord: Pick<OverlordCoord, 'designationRead' | 'failPending' | 'stopDone' | 'accountPoolEdges' | 'accountHolds'>;
  readonly facts: Pick<OverlordRouteDeps['facts'], 'roster' | 'limits' | 'shares'>;
  /** `continuity/routes.ts#settleFactOf` and `#settleLoads` over the loads door's own settle port (one settle path). */
  readonly settle: {
    fact(sessionId: string): Promise<SettleFact>;
    again(sessionId: string, startId: number): Promise<{ readonly act: string }>;
  };
}

/** The watcher's port into the designation (designation B): the deadline sweep's facts and its three acts
 *  (`renewalActs.ts#OverlordLanePort`), and the write-set step before each renewal of the Overlord (`beforeRenew`). Every
 *  write runs on the coordination serialiser, so none interleaves with a door; `again` is the settle step, which takes the
 *  serialiser itself. It decides nothing: `pendingDeadlineOf` and `renewalSetOf` do. */
export function overlordLanePortOf(d: OverlordLaneDeps): OverlordLanePort {
  const drainIds = (ids: readonly string[]) => drainOwedStops(d, ids);
  return {
    facts: async () => {
      const read = d.coord.designationRead();
      const pending = read.kind === 'unmeasured' ? null : read.row?.pending ?? null;
      return { read, settle: pending === null ? { kind: 'no-report' } : await d.settle.fact(pending.sessionId) };
    },
    resettle: (id, startId) => d.settle.again(id, startId),
    expire: (id, outcome) => d.serial(async () => {
      const f = d.coord.failPending(id, outcome, d.clock.wall(), true);
      if (!f.ok) throw new Error(`the expired attempt of ${id} could not be recorded (${'detail' in f ? f.detail : f.reason})`);
      const standing = d.coord.designationRead();
      await drainIds(standing.kind === 'unmeasured' || standing.row === null ? [id] : standing.row.stopsOwed);
      return { changed: f.changed };
    }),
    drain: (ids) => d.serial(() => drainIds(ids)),
    beforeRenew: (id) => d.serial(async () => {
      const v = renewalSetOf(d.coord.designationRead(), id, await readAccountFacts(d));
      if (!v.ok) return v;
      const set = await d.body.writeSet(id, { poolset: v.poolset, acctorder: v.acctorder });
      if (!set.ok) return set;
      return d.body.writeClass(id, v.model);
    }),
  };
}

// ── the routes ────────────────────────────────────────────────────────────────────────────────────────────────────────

export function registerOverlordRoutes(app: FastifyInstance, deps: OverlordRouteDeps): void {
  const { coord, body, facts } = deps;
  /** Eight lowercase hex characters from the entropy port: the workspace slug. */
  const shortId = (): string => deps.entropy.uuid().slice(0, 8);
  /** An authority record's operation key, minted by the door (X2). */
  const opKeyOf = (door: 'designate' | 'retire' | 'model' | 'account-set' | 'consent'): string => `${door}-${deps.entropy.hex(16)}`;

  /** Everything `overlordAccounts` and the placement read, once per request. A read that throws is the caller's 503, never an
   *  empty list. */
  const accountFactsOf = (): Promise<AccountFacts & { shares: SharesRead }> => readAccountFacts(deps);

  /** One lane's view by the lane-arm owner's own function over the store's one reader; a read that throws is the owner's
   *  unreadable row. The one caller of that reader in this file, asked by a start (the three lanes) and by Restart (the anchor
   *  slot only, call 1941). */
  const laneViewOf = (lane: LaneArmLane): LaneArmRowView => {
    try { return laneArmRowViewOf(lane, coord.laneArmSetting(lane)); } catch (err) {
      return laneArmRowViewOf(lane, { kind: 'unreadable', detail: err instanceof Error ? err.message : String(err) });
    }
  };
  /** What a start needs beside the words (overlord-v1's guard, calls 1887 and 1941), read once per Start or Rebind and decided by
   *  the decider: each lane's view, the server's fleet mode from its configuration, and the history op through the history door's
   *  own chooser over the same agent links. The decider asks the op in remote mode only. */
  const startFactsOf = (): { lanes: readonly LaneArmRowView[]; fleetMode: 'local' | 'remote'; historyAgent: HistoryAgentFact } => ({
    lanes: DESIGNATE_LANES.map((lane) => laneViewOf(lane)),
    fleetMode: facts.fleetMode?.() ?? 'local',
    historyAgent: historyAgentFor(deps.chat?.links() ?? []).kind,
  });
  /** A refused start names each unread lane by its reading only; the store's own words go to this one log line (call 1887). */
  const logUnreadLanes = (door: 'Start' | 'Rebind' | 'Restart', lanes: readonly LaneArmRowView[]): void => {
    for (const v of lanes) {
      if (laneReadingOf(v) !== 'unread') continue;
      const why = v.detail ?? (v.stored === 'unknown' ? 'it holds a token this build does not know' : `it reads ${v.stored}`);
      console.warn(`ccrc-server: ${door} the Overlord refused: the lane-arm row of ${v.lane} could not be read: ${why.replace(/\s+/g, ' ')}`);
    }
  };

  const authorityRefusal = (reply: FastifyReply, f: { authority: AuthorityAppendError; detail: string }): FastifyReply =>
    refuseRoute(reply, AUTHORITY_REFUSAL[f.authority], { detail: f.detail });

  /** A writer's refusal as the wire answers it: the authority map, the row it cannot narrow, or the attempt it did not find. */
  const writerRefusal = (reply: FastifyReply, r: Failure): FastifyReply => {
    if ('authority' in r) return authorityRefusal(reply, r);
    if (r.reason === 'exists') return refuseRoute(reply, 'overlord-exists', { detail: 'an Overlord is already designated or being started' });
    if (r.reason === 'attempt-pending') return refuseRoute(reply, 'overlord-attempt-pending', { detail: 'an attempt is already pending on the designation' });
    if (r.reason === 'actor') return refuseRoute(reply, 'internal', { detail: 'the door handed the writer an actor the identity port did not mint' });
    if (r.reason === 'not-found') return refuseRoute(reply, 'not-found', { detail: 'no Overlord designation row' });
    return refuseRoute(reply, 'unavailable', { detail: UNREADABLE });
  };

  const warnFail = (id: string, err: unknown): void =>
    console.warn(`ccrc-server: the failed Overlord attempt ${id} could not be written: ${err instanceof Error ? err.message : String(err)}`);

  // GET: the row's view, the C56 list and the counted accounts under the row's set and class, and `unknown-pool` warnings.
  app.get('/api/overlord/designation', async (req, reply) => {
    if (!deps.gate(req, reply, { cap: null }).pass) return reply;
    const read = coord.designationRead();
    if (read.kind === 'unmeasured') return refuseRoute(reply, 'unavailable', { detail: UNREADABLE });
    const row = read.row;
    if (row === null) return { ok: true, designation: null };
    try {
      const f = await accountFactsOf();
      const accounts = overlordAccounts(row.accountPools, row.model, f);
      const warnings = row.accountPools.pools.filter((p) => !poolRostered(f.roster, p)).map((pool) => ({ warning: 'unknown-pool' as const, pool }));
      return { ok: true, designation: row, accounts, warnings };
    } catch (err) {
      return refuseRoute(reply, 'unavailable', { detail: err instanceof Error ? err.message : String(err) });
    }
  });

  // POST: Start the Overlord.
  app.post('/api/overlord/designate', async (req, reply) => {
    const g = deps.gate(req, reply, { cap: null, stepUp: true });
    if (!g.pass) return reply;
    const parsed = parseDesignateBody(req.body);
    if (parsed === null) return refuseRoute(reply, 'bad-request', { detail: 'body' });
    const actor = deps.identity.operator(g.actor);
    const dec = deps.dec(req);
    return deps.serial(() => designate(reply, parsed, actor, dec));
  });

  async function designate(reply: FastifyReply, parsed: DesignateBody, actor: RecordedActor, dec: ActorFlags | null): Promise<FastifyReply | Record<string, unknown>> {
    // A re-designate over a retired row journals both records as narrowings while the journal is not coherent, and builds a body
    // that cannot go live: refuse before any row write or ccd call (review 2349 F9).
    const auth = facts.authority?.() ?? { kind: 'coherent' };
    if (auth.kind === 'rolled-back') return refuseRoute(reply, 'authority-rolled-back', { detail: `the authority journal reads rolled-back: ${auth.cause}` });
    if (auth.kind === 'unmeasured') return refuseRoute(reply, 'journal-unreadable', { detail: `the authority journal reads unmeasured: ${auth.why}` });
    const slug = shortId();
    const id = workspaceId(OVERLORD_PROJECT, slug);
    // The probe asks about the id the door will create (plan question 2): no session exists yet, and the agent's answer to the
    // verb, `no such session` included, is what says the word is present.
    const probe = await body.poolAnswer(id);
    let verdict: ReturnType<typeof designateVerdict>;
    let start: ReturnType<typeof startFactsOf> | null = null;
    try {
      const f = await accountFactsOf();
      const set = { state: 'set', set: parsed.accountPools } as const;
      start = startFactsOf();
      verdict = designateVerdict({
        read: coord.designationRead(), ccdWords: facts.ccdWords(), serverWords: facts.serverWords, builds: facts.builds(), probe,
        model: parsed.model, accountPools: parsed.accountPools, accounts: f,
        home: projectHome(f.roster, f.limits, set, f.edges, parsed.model, f.shares, f.nowS), ...start,
      });
    } catch (err) {
      return refuseRoute(reply, 'unavailable', { detail: err instanceof Error ? err.message : String(err) });
    }
    if (verdict.act === 'unmeasured') return refuseRoute(reply, 'unavailable', { detail: UNREADABLE });
    if (verdict.act === 'refuse-input') return refuseRoute(reply, 'bad-request', { detail: 'accountPools' });
    if (verdict.act === 'refuse') {
      if (verdict.lanes !== undefined) logUnreadLanes('Start', start?.lanes ?? []);
      return refuseRoute(reply, verdict.word, {
        detail: verdict.detail, ...(verdict.needs === undefined ? {} : { needs: verdict.needs }),
        ...(verdict.count === undefined ? {} : { count: verdict.count }), ...(verdict.lanes === undefined ? {} : { lanes: verdict.lanes }),
      });
    }

    const at = deps.clock.wall();
    const deadlineAt = at + PENDING_DEADLINE_MS;
    const pending = coord.designatePending(deps.journal, {
      sessionId: id, deadlineAt, model: parsed.model, accountPools: parsed.accountPools, actor, at, opKey: opKeyOf('designate'),
    });
    if (!pending.ok) return writerRefusal(reply, pending);
    const made = await createBody(reply, { id, slug, verdict, model: parsed.model, dec });
    if (!made.ok) return made.reply;
    const f = await accountFactsOf().catch(() => null);
    const warnings = f === null ? [] : parsed.accountPools.pools.filter((p) => !poolRostered(f.roster, p)).map((pool) => ({ warning: 'unknown-pool' as const, pool }));
    return { ok: true, state: 'pending', sessionId: id, deadlineAt, warnings, awake: true, prompted: made.prompted };
  }

  /** The create's steps after the pending row (designate's, and a rebind's for its new body, plan Task 6): the project, the named
   *  create, the generation bound, the set and the list, keep-awake on, then the first prompt (X4). Any failure from here ends the
   *  attempt, owes and drains only what this create may have made, and answers 502 (`fail`, below). */
  async function createBody(reply: FastifyReply, c: { id: string; slug: string; verdict: Extract<DesignateVerdict, { act: 'create' }>;
    model: OverlordModelClass; dec: ActorFlags | null }): Promise<{ ok: true; prompted: boolean } | { ok: false; reply: FastifyReply }> {
    const { id, slug, verdict, dec } = c;

    /** Any failure after the row is written ends the attempt: record it, owe the stop of what may exist, drain, answer 502. The
     *  id is stopped even when the row no longer names it (a retire that ran between the steps), so nothing runs with no row.
     *  `owes` is whether ccd may have made the body: `yes`, `no`, or `unknown` (a lost `ws-add` answer re-measured absent). */
    const fail = async (detail: string, owes: 'yes' | 'no' | 'unknown'): Promise<FastifyReply> => {
      // A `failPending` that throws (a busy database) must not skip the drain: the pending row then stands and the id is drained
      // from here, and a stop that fails retries the write once so the id lands on `stopsOwed` (review 2349 F7).
      // An `unknown` id is recorded owed and NEVER drained in this call (review 2366 N2, the Global Constraint): ccd may still be
      // making it, so a stop answering `absent` now would clear a debt that is still real. A later drain (a DELETE, the next
      // designate, or designation B's deadline sweep, which re-drains `stopsOwed`) finds it absent or stops it.
      // A `failPending` that answers `unmeasured` recorded nothing (review 2366 N4, a residual): the pending row still names the
      // id and the next retire stops it, so a failure here is not logged as owed.
      let written = true;
      let recorded = true;
      try { recorded = coord.failPending(id, 'create-failed', deps.clock.wall(), owes !== 'no').ok; } catch (err) { written = false; warnFail(id, err); }
      if (owes === 'unknown' && !written) {
        try { coord.failPending(id, 'create-failed', deps.clock.wall(), true); } catch (err) { warnFail(id, err); }
      }
      const standing = coord.designationRead();
      const owed = standing.kind === 'unmeasured' || standing.row === null ? [] : standing.row.stopsOwed;
      const mine = owes === 'yes' || (owes === 'no' && !written) ? [id] : [];
      const ids = [...mine, ...owed].filter((x) => owes !== 'unknown' || x !== id);
      const drained = await drainOwedStops(deps, ids, recorded ? new Set() : new Set([id]));
      if (!written && owes !== 'unknown' && drained.owed.includes(id)) {
        try { coord.failPending(id, 'create-failed', deps.clock.wall(), true); } catch (err) { warnFail(id, err); }
      }
      return refuseRoute(reply, 'fleetFailed', { detail, sessionId: id });
    };
    const failed = async (detail: string, owes: 'yes' | 'no' | 'unknown') => ({ ok: false as const, reply: await fail(detail, owes) });

    const project = await body.ensureProject();
    if (!project.ok) return failed(project.detail, 'no');
    const profiled: RouteFields = { class: c.model, profile: 'overlord', profiledigest: launchDigestOf('overlord') };
    const route = deps.kitRoute?.(profiled) ?? profiled;
    const made = await body.create(slug, id, verdict.wrapper, route, dec);
    if (!made.ok) return failed(made.detail, made.created);
    const bound = coord.bindPendingGeneration(id, made.generation, deps.clock.wall());
    if (!bound.ok) return failed(bound.reason === 'unmeasured' ? bound.detail : `the attempt is no longer pending (${bound.reason})`, 'yes');
    const set = await body.writeSet(id, { poolset: verdict.poolset, acctorder: verdict.acctorder });
    if (!set.ok) return failed(set.detail, 'yes');
    const awake = await body.keepAwake(id, 'on');
    if (!awake.ok) return failed(awake.detail, 'yes');
    if (awake.foreign.length > 0) raiseForeignMarker(id, awake.foreign);
    const sent = await deps.host.deliver(id, 'overlord-first-prompt');
    return { ok: true, prompted: sent.kind === 'sent' };
  }

  // POST: Rebind the Overlord (designation B, plan Task 6): a replacement for a lost body, pending beside the live binding.
  // A call that names the binding its caller saw (home C, slug forced-rebind-names-the-session-it-stops) is compared with the
  // designation behind the plain gate and BEFORE the step-up, so a binding that moved is refused before the operator is asked to
  // confirm an act that would then be refused; and again on the serialiser, where nothing can move it between the read and the
  // stop. The pair is only compared: the door acts on what it read itself. A call with no pair behaves as before.
  app.post('/api/overlord/rebind', async (req, reply) => {
    const parsed = parseRebindBody(req.body);
    if (parsed?.saw !== undefined) {
      if (!deps.gate(req, reply, { cap: null }).pass) return reply;
      const moved = rebindMovedDetail(coord.designationRead(), parsed.saw);
      if (moved !== null) return refuseRoute(reply, 'stale-designation', { detail: moved });
    }
    const g = deps.gate(req, reply, { cap: null, stepUp: true });
    if (!g.pass) return reply;
    if (parsed === null) return refuseRoute(reply, 'bad-request', { detail: 'body' });
    const actor = deps.identity.operator(g.actor);
    const dec = deps.dec(req);
    return deps.serial(() => rebind(reply, parsed.force, parsed.saw, actor, dec));
  });

  async function rebind(reply: FastifyReply, force: boolean, saw: RebindSaw | undefined, actor: RecordedActor, dec: ActorFlags | null): Promise<FastifyReply | Record<string, unknown>> {
    // A rebind's go-live is a widening the journal must record: refuse before any stop or create while it is not coherent.
    const auth = facts.authority?.() ?? { kind: 'coherent' };
    if (auth.kind === 'rolled-back') return refuseRoute(reply, 'authority-rolled-back', { detail: `the authority journal reads rolled-back: ${auth.cause}` });
    if (auth.kind === 'unmeasured') return refuseRoute(reply, 'journal-unreadable', { detail: `the authority journal reads unmeasured: ${auth.why}` });
    const read = coord.designationRead();
    const moved = saw === undefined ? null : rebindMovedDetail(read, saw);
    if (moved !== null) return refuseRoute(reply, 'stale-designation', { detail: moved });
    const oldId = read.kind === 'designated' ? read.sessionId : null;
    const slug = shortId();
    const id = workspaceId(OVERLORD_PROJECT, slug);
    const probe = await body.poolAnswer(id);
    let verdict: ReturnType<typeof rebindVerdict>;
    let start: ReturnType<typeof startFactsOf> | null = null;
    try {
      const old = oldId === null ? 'unmeasurable' : await (facts.oldBody?.(oldId) ?? Promise.resolve('unmeasurable' as const));
      const f = await accountFactsOf();
      const row = read.kind === 'designated' ? read.row : null;
      start = startFactsOf();
      verdict = rebindVerdict({
        read, ccdWords: facts.ccdWords(), serverWords: facts.serverWords, builds: facts.builds(), probe, accounts: f, old, force,
        home: row === null ? null : projectHome(f.roster, f.limits, { state: 'set', set: row.accountPools }, f.edges, row.model, f.shares, f.nowS),
        ...start,
      });
    } catch (err) {
      return refuseRoute(reply, 'unavailable', { detail: err instanceof Error ? err.message : String(err) });
    }
    if (verdict.act === 'unmeasured') return refuseRoute(reply, 'unavailable', { detail: UNREADABLE });
    if (verdict.act === 'refuse-input') return refuseRoute(reply, 'bad-request', { detail: 'accountPools' });
    if (verdict.act === 'refuse') {
      if ('lanes' in verdict && verdict.lanes !== undefined) logUnreadLanes('Rebind', start?.lanes ?? []);
      return refuseRoute(reply, verdict.word, {
        detail: verdict.detail, ...('needs' in verdict && verdict.needs !== undefined ? { needs: verdict.needs } : {}),
        ...('count' in verdict && verdict.count !== undefined ? { count: verdict.count } : {}),
        ...('lanes' in verdict && verdict.lanes !== undefined ? { lanes: verdict.lanes } : {}),
      });
    }
    // `create` means a live binding stood (`rebindVerdict` refused every other row), so `oldId` is that binding's.
    const model = read.kind === 'designated' ? read.row.model : 'opus';
    // Only after every verdict refusal (review F7): a forced rebind stops the old body first; a stop that fails refuses and
    // creates nothing, so neither a verdict refusal nor a failed stop leaves the Overlord stopped. A forced rebind that fails
    // after its stop (the pending write, the create, or the attempt later) leaves the binding naming the stopped body, with
    // nothing owing it. Restart brings it back once the attempt has ended, and past the deadline it ends the attempt itself
    // (`forced-rebind-may-leave-the-bound-body-stopped`, `restart-ends-an-overdue-attempt`).
    if (force) {
      const stopped = await body.stop(oldId!);
      if (!stopped.ok) return refuseRoute(reply, 'overlord-body-alive', { detail: `the forced stop failed: ${stopped.detail}` });
    }
    const at = deps.clock.wall();
    const deadlineAt = at + PENDING_DEADLINE_MS;
    const pending = coord.rebindPending({ sessionId: id, deadlineAt, actor, at });
    if (!pending.ok) return writerRefusal(reply, pending);
    const made = await createBody(reply, { id, slug, verdict, model, dec });
    if (!made.ok) return made.reply;
    return { ok: true, state: 'pending', kind: 'rebind', sessionId: id, previous: oldId, forced: force, deadlineAt, awake: true, prompted: made.prompted };
  }

  // POST: Restart the Overlord (designation B, plan Task 7; §6.4 C23): the same session id again, by the resume path. A recovery
  // that changes no authority, so no step-up (`restart-needs-no-step-up`).
  app.post('/api/overlord/restart', async (req, reply) => {
    const g = deps.gate(req, reply, { cap: null, stepUp: false });
    if (!g.pass) return reply;
    // It acts on the Overlord's body, so the act is attributed through the identity port (gates B). It writes the row in two ways
    // only, each through the existing writer: it ends an overdue attempt through `failPending`, whose line carries the attempt's
    // actor as that writer records it, and its drain clears each stop it carries out through `stopDone`.
    const actor = deps.identity.operator(g.actor);
    return deps.serial(async () => {
      const read = coord.designationRead();
      if (read.kind === 'unmeasured') return refuseRoute(reply, 'unavailable', { detail: UNREADABLE });
      const p = read.kind === 'designated' ? read.row.pending : null;
      const binding = read.kind === 'designated' ? { sessionId: read.sessionId, pending: p === null ? null : { sessionId: p.sessionId, deadlineAt: p.deadlineAt } } : null;
      const state = binding === null ? null : facts.body?.(binding.sessionId) ?? null;
      const now = deps.clock.wall();
      // The anchor slot only (call 1941): the one lane whose absence changes what a revived body is told it is.
      const anchor = laneViewOf(ANCHOR_SLOT_LANE);
      const v = restartVerdict(binding, state ?? { kind: 'unmeasured', why: 'the fleet has not been read' }, now, anchor);
      if (!v.ok) {
        if (v.error === 'not-found') return refuseRoute(reply, 'not-found', { detail: 'no Overlord is bound, so there is nothing to restart' });
        if (v.error === 'overlord-attempt-pending') return refuseRoute(reply, 'overlord-attempt-pending', { detail: 'an attempt is pending on the designation' });
        if (v.error === 'overlord-lanes-unarmed') {
          logUnreadLanes('Restart', [anchor]);
          return refuseRoute(reply, 'overlord-lanes-unarmed', { detail: v.detail, lanes: v.lanes });
        }
        return refuseRoute(reply, 'overlord-body-alive', { detail: v.detail });
      }
      const id = binding!.sessionId;
      if (v.endAttempt !== null) {
        // An attempt past its deadline is over (`restart-ends-an-overdue-attempt`): failed through its one writer, in this hold,
        // its body's stop owed. A writer that throws answers a refusal word, as the create path's calls do (review 3754 F4).
        let ended: ReturnType<typeof coord.failPending>;
        try { ended = coord.failPending(v.endAttempt, 'deadline-passed', now, true); } catch (err) {
          return refuseRoute(reply, 'unavailable', { detail: `the overdue attempt of ${v.endAttempt} could not be ended: ${err instanceof Error ? err.message : String(err)}` });
        }
        if (!ended.ok) return refuseRoute(reply, 'unavailable', { detail: `the overdue attempt of ${v.endAttempt} could not be ended` });
        console.warn(`ccrc-server: Restart the Overlord: the attempt of ${v.endAttempt} was past its deadline and is failed (deadline-passed)`);
      }
      // Restart never starts the bound body while a stop is owed on the slot (review 3754 F1): every owed stop is drained first,
      // the ended attempt's included, and the result read. One still owed refuses as a failed forced stop does; the attempt stays
      // ended and the id stays owed, so the next Restart drains it again (`restart-starts-nothing-while-a-stop-is-owed`).
      const standing = coord.designationRead();
      if (standing.kind === 'unmeasured') return refuseRoute(reply, 'unavailable', { detail: UNREADABLE });
      const owedIds = standing.row?.stopsOwed ?? [];
      if (owedIds.length > 0) {
        const drained = await drainOwedStops({ body, coord }, owedIds);
        if (drained.owed.length > 0) {
          return refuseRoute(reply, 'overlord-body-alive', { detail: `a stop the Overlord owes failed: ${drained.owed.join(', ')}; nothing was started` });
        }
      }
      console.warn(`ccrc-server: Restart the Overlord: ensuring ${id}, asked by ${actor.subject}`);
      const ensured = await body.ensure(id);
      if (!ensured.ok) return refuseRoute(reply, 'fleetFailed', { detail: ensured.detail, sessionId: id });
      // The markers are guards, never the fact (C4): a failed keep-awake or first prompt is said in the answer, not refused.
      const awake = await body.keepAwake(id, 'on');
      if (awake.ok && awake.foreign.length > 0) raiseForeignMarker(id, awake.foreign);
      const sent = await deps.host.deliver(id, 'overlord-first-prompt');
      return { ok: true, sessionId: id, awake: awake.ok, prompted: sent.kind === 'sent' };
    });
  });

  /** A marker someone else wrote (`.no-hibernate`, `.no-roll` or both) stands on the new body: it keeps working, and ONE item names
   *  each foreign marker (review 2349 F8). */
  function raiseForeignMarker(id: string, markers: readonly string[]): void {
    try {
      coord.raiseItem({
        program: OVERLORD_PROJECT, runId: null, raisedBy: 'ccrc', kind: 'do',
        title: `The new Overlord body ${id} carries a keep-awake marker Overlord did not write`,
        why: `Starting the Overlord asked for its keep-awake marker, and ccd found one it did not write (${markers.join(', ')}). The Overlord is running; `
          + 'the marker is left where it is.',
        how: ['Look at who put the marker there.', 'Remove it if it is not wanted: the Overlord is kept awake by its own marker.'],
        options: null, neededBy: 'soon', soonLabel: 'keep awake', secretSlot: null,
        // The ask list (collaboration spec §4.3, D-9315): an item with no action names its class; removing a marker someone
        // else wrote overrides that person.
        operatorClass: 'O6',
      }, deps.clock.wall(), 'ccrc');
    } catch (err) {
      console.warn(`ccrc-server: the foreign keep-awake marker on ${id} could not be raised as an item: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // DELETE: retire. Question 8's three cases, then the drain of everything owed (a row that binds nothing drains too).
  app.delete('/api/overlord/designate', async (req, reply) => {
    const g = deps.gate(req, reply, { cap: null, stepUp: true });
    if (!g.pass) return reply;
    const actor = deps.identity.operator(g.actor);
    return deps.serial(async () => {
      // Retire always turns the start consent off (§3.2.1, C84; auto-start PR 1 Task 7), in a transaction of its own BEFORE the
      // designation's retire, whatever the designation's state; over a consent already off it writes nothing. `off` narrows, so
      // it lands row-only while the journal is not coherent, and with no consent row it then writes nothing and reads `kept`
      // (review 4831 F2); a refusal of it still lets the retire go on, named in the answer.
      const consentWrite = retireConsentVerdict(coord.consentRead(), opKeyOf('consent'));
      let consent: 'kept' | 'off' | { refused: string } = 'kept';
      if (consentWrite.act === 'write') {
        const c = coord.setConsent(deps.journal, { write: consentWrite, actor, at: deps.clock.wall() });
        consent = c.ok ? (c.changed ? 'off' : 'kept') : { refused: 'authority' in c ? c.authority : c.reason };
        if (!c.ok) console.warn(`ccrc-server: Retire could not turn the start consent off: ${'authority' in c ? `${c.authority}: ${c.detail}` : c.reason}`);
      }
      const answered = await retireDesignation();
      return typeof answered === 'object' && answered !== null && 'ok' in answered && consent !== 'kept' ? { ...answered, consent } : answered;
    });
    async function retireDesignation() {
      const verdict = retireVerdict(coord.designationRead());
      if (verdict.act === 'unmeasured') return refuseRoute(reply, 'unavailable', { detail: UNREADABLE });
      if (verdict.act === 'none') {
        // Nothing to retire writes nothing, but a stop an earlier attempt still owes is drained here (review F5).
        const standing = coord.designationRead();
        const owedIds = standing.kind === 'unmeasured' || standing.row === null ? [] : standing.row.stopsOwed;
        if (owedIds.length === 0) return { ok: true, changed: false };
        return { ok: true, changed: false, ...(await drainOwedStops(deps, owedIds)) };
      }
      const at = deps.clock.wall();
      const r = coord.retire(deps.journal, { actor, at, opKey: opKeyOf('retire') });
      if (!r.ok) return writerRefusal(reply, r);
      if (!r.changed) return { ok: true, changed: false };
      const standing = coord.designationRead();
      const owedIds = standing.kind === 'unmeasured' || standing.row === null ? r.owed : standing.row.stopsOwed;
      const drained = await drainOwedStops(deps, owedIds);
      return { ok: true, changed: true, term: r.term, stopped: drained.stopped, owed: drained.owed };
    }
  });

  // POST: the start consent (§3.2.1, C84; auto-start PR 1 Task 6). Exactly one of three bodies (open choice 4): `on` widens, so
  // it asks the step-up and records a new `authority-consent` record under a fresh key; `off` narrows and Try again sets a flag,
  // so neither asks it. The verdict is made on the serialiser over the read made there; the writers check the actor again.
  app.post('/api/overlord/auto-start', async (req, reply) => {
    const parsed = parseConsentBody(req.body);
    const g = deps.gate(req, reply, { cap: null, stepUp: parsed === null || ('state' in parsed && parsed.state === 'on') });
    if (!g.pass) return reply;
    if (parsed === null) return refuseRoute(reply, 'bad-request', { detail: 'body' });
    const actor = deps.identity.operator(g.actor);
    return deps.serial(async () => {
      const v = consentDoorVerdict(parsed, coord.consentRead(), opKeyOf('consent'));
      if (v.act === 'refuse') return refuseRoute(reply, v.word, { detail: v.detail });
      if (v.act === 'unchanged') return { ok: true, changed: false, state: 'off' };
      if (v.act === 'try-again') {
        const t = coord.requestTryAgain({ actor, at: deps.clock.wall() });
        if (t.ok) return { ok: true, changed: true, tryAgain: true };
        if (t.reason === 'actor') return writerRefusal(reply, t);
        return refuseRoute(reply, t.reason, { detail: t.detail });
      }
      const r = coord.setConsent(deps.journal, { write: v, actor, at: deps.clock.wall() });
      if (!r.ok) return writerRefusal(reply, r);
      if (!r.changed) return { ok: true, changed: false, state: v.state };
      return { ok: true, changed: true, state: v.state, journalled: r.journalled };
    });
  });

  // The chat's thread (Overlord W1 chat, Task 2): the account gate with no cap (refused while sign-in is off, before any read), the
  // query, the designation's three arms, then the read runner in its operator mode, door `chat`: the console's ceiling, the facts
  // each read once, and one line. No designation is a measured absence: 200, no read, no line.
  app.get('/api/overlord/chat', async (req, reply) => {
    if (!deps.gate(req, reply, { cap: null }).pass) return reply;
    const q = readChatThreadQuery(req.query);
    if (!q.ok) return refuseRoute(reply, 'bad-request', { detail: q.detail });
    const d = chatDesignation(coord.designationRead());
    if (d.kind === 'refuse') return refuseRoute(reply, d.word, { detail: d.detail });
    if (d.kind === 'none') return d.thread;
    const chat = deps.chat;
    if (chat === undefined) return refuseRoute(reply, 'unavailable', { detail: 'the chat reads are not wired on this server' });
    return chat.readRunner(req, reply, {
      door: 'chat', caller: 'operator',
      compose: () => {
        const noStore = { kind: 'unmeasured', why: 'no private store' } as const;
        const empty = { kind: 'measured', value: { rows: [], more: false } } as const;
        const store = chat.messages;
        const replies = repliesFact(pageByCursor(q.replyBefore, (b) => store?.repliesPage(b, CHAT_PAGE_ROWS) ?? noStore, empty));
        return chatThreadComposed(composeChat({
          designation: { kind: 'designated', sessionId: d.sessionId, term: d.term },
          messages: messagesFact(pageByCursor(q.before, (b) => store?.messagesPage(b, CHAT_PAGE_ROWS) ?? noStore, empty)),
          replies,
          responses: responsesFact(chat.replyResponses(replies.kind === 'rows' ? replies.rows.map((r) => r.id) : [])),
          generations: generationsFact(chat.generationsOf(d.identity)),
          readiness: readinessFact(chat.readinessChanges(0, Number.MAX_SAFE_INTEGER)),
          pageable: CHAT_EARLIER_PAGEABLE,
        }));
      },
    });
  });

  // An earlier generation's page (Overlord W1 chat, Task 3), through the history door's own choice and mapping: the gate, the
  // query, the designation, then the runner's operator mode, door `chat-history`. No designation has no generation to read: 400
  // `no-generation`, with no line because no read is attempted and nothing is counted (slug `earlier-door-none-is-no-generation`).
  app.get('/api/overlord/chat/earlier', async (req, reply) => {
    if (!deps.gate(req, reply, { cap: null }).pass) return reply;
    const q = readChatEarlierQuery(req.query);
    if (!q.ok) return refuseRoute(reply, 'bad-request', { detail: q.detail });
    const d = chatDesignation(coord.designationRead());
    if (d.kind === 'refuse') return refuseRoute(reply, d.word, { detail: d.detail });
    if (d.kind === 'none') return refuseRoute(reply, 'bad-request', { detail: 'no-generation' });
    const chat = deps.chat;
    if (chat === undefined) return refuseRoute(reply, 'unavailable', { detail: 'the chat reads are not wired on this server' });
    const ac = new AbortController();
    reply.raw.once('close', () => { if (!reply.raw.writableFinished) ac.abort(); });
    const { gen, around } = q.req;
    return chat.readRunner(req, reply, {
      door: 'chat-history', caller: 'operator',
      compose: async () => {
        const step = earlierStep(generationsFact(chat.generationsOf(d.identity)), gen, around, CHAT_EARLIER_PAGEABLE);
        if (step.kind === 'composed') return step.composed;
        const choice = historyAgentFor(chat.links());
        return earlierComposed(gen, historyDoorAnswer(choice.kind === 'agent' ? await chat.io.overlordHistory(step.request, ac.signal) : choice), step.scope);
      },
    });
  });

  app.get('/api/overlord/ladder', async (_req, reply) => {
    const ladder = deps.ladder;
    if (ladder === undefined) return refuseRoute(reply, 'unavailable', { detail: 'the ladder could not be read' });
    const read = ladderRead(ladder.coord, ladder.inputs, ladder.witness ?? NO_WITNESS_YET, ladder.serverCaps);
    if (read.kind === 'unmeasured') return refuseRoute(reply, 'unavailable', { detail: 'the ladder could not be read' });
    return ladderWire(read, ladder.serverCaps);
  });

  // The readiness word (Overlord §6.4, C23, H20): session-gated, no box token, masked like the ladder (`why` carries a producer's
  // detail). An unreadable store or no lane wired is the same 503 the ladder's read gives.
  app.get('/api/overlord/readiness', async (_req, reply) => {
    const read = deps.readiness?.() ?? null;
    if (read === null || !read.ok) return refuseRoute(reply, 'unavailable', { detail: 'the readiness word could not be read' });
    // The Overlord's own spend beside the word (home requests A, HQ9): additive, decided by `overlordSpendOf`, absent unwired.
    if (deps.liveSpend === undefined) return read.wire;
    const d = deps.coord.designationRead();
    const answer: ReadinessWithSpend = { ...read.wire, spend: overlordSpendOf(d, d.kind === 'designated' ? deps.liveSpend(d.sessionId) : 'not-asked') };
    return answer;
  });

  // The act journal's signed head (W2 act journal A, §7.6): session-gated, no box token, no step-up, a read that writes nothing.
  // `at` is the head the console kept; its digest is answered, `absent` past the head, or `unmeasured`. Ids, words and hashes only.
  app.get('/api/overlord/act-head', async (req, reply) => {
    const q = (req.query ?? {}) as { at?: unknown };
    if (q.at !== undefined && (typeof q.at !== 'string' || !/^[1-9][0-9]{0,15}$/.test(q.at))) return refuseRoute(reply, 'bad-request');
    const read = deps.actHead?.(q.at === undefined ? null : Number(q.at)) ?? null;
    if (read === null || !read.ok) return refuseRoute(reply, 'unavailable', { detail: read === null ? 'the act journal is not wired on this server' : read.why });
    return read.wire;
  });

  // The operator's read of the invariant monitor (sequence C; §10.4, question 18): session-gated, no box token, no step-up. Before
  // the first pass `no-pass-yet`, never an empty list; a findings or count read that failed is 503 `unavailable` naming it.
  app.get('/api/overlord/invariants', async (_req, reply) => {
    const inv = deps.invariants;
    if (inv === undefined) return refuseRoute(reply, 'unavailable', { detail: 'the invariant monitor is not running on this server' });
    const a = invariantsReadAnswer({
      mode: inv.mode(), last: inv.last(), open: inv.open(INVARIANTS_READ_ROWS_MAX + 1), resolved: inv.resolved(INVARIANTS_READ_ROWS_MAX + 1),
      counts: inv.counts(),
    });
    if (a.kind === 'unmeasured') return refuseRoute(reply, 'unavailable', { detail: a.why });
    return a;
  });

  // The ladder's operator doors share the serialiser and the store used by its read.
  const ladderUnavailable = (reply: FastifyReply): FastifyReply => refuseRoute(reply, 'unavailable', { detail: 'the ladder could not be read' });
  const ladderRefusal = (reply: FastifyReply, result: Extract<LadderWrite, { ok: false }>): FastifyReply => {
    if ('reason' in result) return refuseRoute(reply, 'internal', { detail: 'the door handed the writer an actor the identity port did not mint' });
    const state = facts.authority?.();
    const detail = state?.kind === 'rolled-back' ? state.cause : state?.kind === 'unmeasured' ? state.why : result.error;
    return refuseRoute(reply, LADDER_AUTHORITY_REFUSAL[result.error], { detail });
  };
  // A refused ladder line: the store rolled the row back (and fenced the guard when a journal record preceded it); the door answers it
  // as it answers the ladder's other store failures, with its typed refusal (review 3852).
  const ladderLineRefused = (reply: FastifyReply): FastifyReply => refuseRoute(reply, 'unavailable', { detail: 'the ladder line could not be written' });
  const measuredLadder = (ladder: NonNullable<OverlordRouteDeps['ladder']>): boolean =>
    ladderRead(ladder.coord, ladder.inputs, ladder.witness ?? NO_WITNESS_YET, ladder.serverCaps).kind === 'measured';
  const moveRung = (req: FastifyRequest, reply: FastifyReply, ask: { kind: 'set'; to: Rung } | { kind: 'pause' }) => deps.serial(async () => {
    const ladder = deps.ladder;
    if (ladder === undefined) return ladderUnavailable(reply);
    const current = ladder.coord.ladderRungRead();
    if (current.kind === 'unmeasured') return ladderUnavailable(reply);
    const verdict = rungMoveVerdict(current.current, ask, ladder.serverCaps);
    if (verdict.kind === 'same') return { ok: true, changed: false, rung: verdict.rung };
    if (verdict.kind === 'refuse') return refuseRoute(reply, verdict.word, RUNG_REFUSAL_DETAIL[verdict.word](verdict));
    let actor: RecordedActor | ConsoleCaller;
    if (verdict.kind === 'raise') {
      const g = deps.gate(req, reply, { cap: null, stepUp: true });
      if (!g.pass) return reply;
      actor = deps.identity.operator(g.actor);
      if (!measuredLadder(ladder)) return ladderUnavailable(reply);
    } else {
      if (deps.consoleFacts === undefined) return ladderUnavailable(reply);
      const facts = deps.consoleFacts(req);
      actor = deps.identity.console(facts.armed, facts.device);
    }
    // W1 Pause and off change only the rung. W2 cancels undelivered mail/kickoffs and nudges,
    // moves requests to needs-you and settles pending acts; W3 releases holds with one push.
    let result: LadderWrite;
    try {
      result = ladder.coord.setRung(ladder.journal ?? deps.journal, { from: verdict.from, to: verdict.to, actor, at: deps.clock.wall(), opKey: `rung-${deps.entropy.hex(16)}` });
    } catch (e) { if (e instanceof LadderStampRefused) return ladderLineRefused(reply); throw e; }
    if (!result.ok) return ladderRefusal(reply, result);
    if (!result.changed) return { ok: true, changed: false, rung: verdict.to };
    let held: 'held' | 'not-yet' | 'unmeasured' = 'not-yet';
    if (verdict.kind === 'lower' && result.recordSequence !== null) {
      try { held = (ladder.witness ?? NO_WITNESS_YET).heldFor(result.recordSequence); } catch { held = 'unmeasured'; }
    }
    return { ...result, rung: verdict.to, narrowing: verdict.kind === 'lower' ? narrowingState(result.recordSequence, held) : null };
  });
  // POST: the console's witness exchange (Overlord W1 authority journal, Task 6, §7.6). Session-gated through the account gate with no
  // step-up and no box token, so it refuses `auth-off` while sign-in is dark (no Overlord without sign-in). The body is `{ held }`: the
  // tuple the console keeps, or null. It answers the current tuple to keep; the exchange judges what the console held. A narrowing-free
  // read of the server's facts. The wrong outer body shape is a 400; an admitted tuple object that does not parse is the exchange's
  // `malformed` word.
  app.post('/api/overlord/witness', async (req, reply) => {
    const g = deps.gate(req, reply, { cap: null });
    if (!g.pass) return reply;
    const b = req.body;
    const shaped = typeof b === 'object' && b !== null && !Array.isArray(b) && Object.keys(b).length === 1 && 'held' in b
      && ((b as { held: unknown }).held === null || (typeof (b as { held: unknown }).held === 'object' && !Array.isArray((b as { held: unknown }).held)));
    if (!shaped) return refuseRoute(reply, 'bad-request', { detail: 'body' });
    const answer = deps.exchange?.exchangeConsole(g.actor.toString(), (b as { held: unknown }).held);
    if (answer === undefined) return refuseRoute(reply, 'authority-rolled-back', { cause: 'unmeasured: exchange' });
    if (answer.kind === 'unmeasured') return refuseRoute(reply, 'authority-rolled-back', { cause: `unmeasured: ${answer.why}` });
    if (answer.kind === 'rolled-back') return refuseRoute(reply, 'authority-rolled-back', { cause: answer.cause });
    return { offer: answer.tuple };
  });

  app.post('/api/overlord/rung', async (req, reply) => {
    const body = req.body as { rung?: unknown } | null;
    if (body === null || typeof body !== 'object' || !isRung(body.rung)) return refuseRoute(reply, 'bad-request', { detail: 'rung' });
    return moveRung(req, reply, { kind: 'set', to: body.rung });
  });
  app.post('/api/overlord/pause', async (req, reply) => moveRung(req, reply, { kind: 'pause' }));
  app.post('/api/overlord/latches/:cause/clear', async (req, reply) => {
    const { cause } = req.params as { cause: string };
    if (!isLadderCauseKey(cause)) return refuseRoute(reply, 'bad-request', { detail: 'cause' });
    const g = deps.gate(req, reply, { cap: null, stepUp: true });
    if (!g.pass) return reply;
    return deps.serial(async () => {
      const ladder = deps.ladder;
      if (ladder === undefined || !measuredLadder(ladder)) return ladderUnavailable(reply);
      let result: LadderWrite;
      try {
        result = ladder.coord.clearLatch(ladder.journal ?? deps.journal, { cause, actor: deps.identity.operator(g.actor), at: deps.clock.wall(), opKey: `latch-clear-${deps.entropy.hex(16)}` });
      } catch (e) { if (e instanceof LadderStampRefused) return ladderLineRefused(reply); throw e; }
      if (!result.ok) return ladderRefusal(reply, result);
      return result;
    });
  });

  // ── the Settings doors (designation C, plan Tasks 8 and 9) ──────────────────────────────────────────────────────────

  /** Each body the row names takes the write; one that fails is reported (`route: 'failed'`), never fatal: the row is the fact.
   *  Nothing on this tip rewrites the route record after a failed write. Designation B's write-set step (plan Task 10) is to
   *  rewrite `class`, `poolset` and `acctorder` from the row before every renewal (C44: the change lands at the next renewal);
   *  the Overlord cannot go Live before B lands, so the gap has no live window (review 2410 F1, carried to designation B). */
  async function writeEach(ids: readonly string[], write: (id: string) => Promise<{ ok: true } | { ok: false; detail: string }>) {
    const written: ({ sessionId: string; ok: true } | { sessionId: string; ok: false; detail: string })[] = [];
    for (const sessionId of ids) {
      const w = await write(sessionId);
      written.push(w.ok ? { sessionId, ok: true } : { sessionId, ok: false, detail: w.detail });
    }
    return written;
  }

  // POST: the model class (C45). `fable` asks the step-up, `opus` none (§11.2); the class rides one route write per body.
  app.post('/api/overlord/model', async (req, reply) => {
    const model = parseModelBody(req.body);
    const g = deps.gate(req, reply, { cap: null, stepUp: model === null || modelStepUp(model) });
    if (!g.pass) return reply;
    if (model === null) return refuseRoute(reply, 'bad-request', { detail: 'body' });
    const actor = deps.identity.operator(g.actor);
    return deps.serial(async () => {
      let f: AccountFacts;
      try { f = await accountFactsOf(); } catch (err) {
        return refuseRoute(reply, 'unavailable', { detail: err instanceof Error ? err.message : String(err) });
      }
      const v = modelClassVerdict(coord.designationRead(), model, f);
      if (v.act === 'unmeasured') return refuseRoute(reply, 'unavailable', { detail: UNREADABLE });
      if (v.act === 'not-found') return refuseRoute(reply, 'not-found', { detail: 'no Overlord designation row' });
      if (v.act === 'refuse') return refuseRoute(reply, v.word, { detail: v.detail, count: v.count });
      if (v.act === 'none') return { ok: true, changed: false, model };
      const r = coord.setModelClass(deps.journal, { model, actor, at: deps.clock.wall(), opKey: opKeyOf('model') });
      if (!r.ok) return writerRefusal(reply, r);
      if (!r.changed) return { ok: true, changed: false, model };
      const written = await writeEach(v.bodies, (id) => body.writeClass(id, model));
      return { ok: true, changed: true, model, journalled: r.journalled, warnings: v.warnings, route: routeOf(written), written };
    });
  });

  // POST: the account set (C46, C56). A widening asks the step-up, a narrowing or a reorder none; the decider re-checks it on the
  // serialiser against the row it reads there.
  app.post('/api/overlord/account-set', async (req, reply) => {
    const next = parseAccountSetBody(req.body);
    // The row is read before the gate only to choose the step-up; `stepped` is what the gate was asked, and nothing else.
    const stepped = next === null || accountSetStepUp(coord.designationRead(), next);
    const g = deps.gate(req, reply, { cap: null, stepUp: stepped });
    if (!g.pass) return reply;
    if (next === null) return refuseRoute(reply, 'bad-request', { detail: 'body' });
    const actor = deps.identity.operator(g.actor);
    return deps.serial(async () => {
      let f: AccountFacts;
      try { f = await accountFactsOf(); } catch (err) {
        return refuseRoute(reply, 'unavailable', { detail: err instanceof Error ? err.message : String(err) });
      }
      const v = accountSetVerdict(coord.designationRead(), next, f, stepped);
      if (v.act === 'unmeasured') return refuseRoute(reply, 'unavailable', { detail: UNREADABLE });
      if (v.act === 'not-found') return refuseRoute(reply, 'not-found', { detail: 'no Overlord designation row' });
      if (v.act === 'refuse-input') return refuseRoute(reply, 'bad-request', { detail: 'accountPools' });
      if (v.act === 'refuse') return refuseRoute(reply, v.word, { detail: v.detail, ...(v.count === undefined ? {} : { count: v.count }) });
      const answer = { accountPools: next, accounts: v.accounts, warnings: v.warnings, orgSpread: v.orgSpread };
      if (v.act === 'none') return { ok: true, changed: false, ...answer };
      const r = coord.setAccountSet(deps.journal, { accountPools: next, actor, at: deps.clock.wall(), opKey: opKeyOf('account-set') });
      if (!r.ok) return writerRefusal(reply, r);
      if (!r.changed) return { ok: true, changed: false, ...answer };
      const written = await writeEach(v.bodies, (id) => body.writeSet(id, { poolset: v.poolset, acctorder: v.acctorder }));
      return { ok: true, changed: true, journalled: r.journalled, ...answer, route: routeOf(written), written };
    });
  });
  // ── Confirm the restore (authority journal C, plan Task 8; spec §7.6, §11.2) ─────────────────────────────────────────
  // The read answers the guard's state (the banner's), behind the gate with no step-up. The door is the operator's, behind the
  // step-up, on the coordination serialiser; `OverlordRestoreState.confirm` runs its one transaction and decides nothing here:
  // every refusal word is its answer's. A binding it cleared owes its body's stop, drained as the retire door drains it.
  const NO_RESTORE = 'this server has no authority journal';
  app.get('/api/overlord/restore', async (req, reply) => {
    if (!deps.gate(req, reply, { cap: null }).pass) return reply;
    if (deps.restore === undefined) return refuseRoute(reply, 'unavailable', { detail: NO_RESTORE });
    return { ok: true, authority: deps.restore.authority() };
  });
  app.post('/api/overlord/restore/confirm', async (req, reply) => {
    const g = deps.gate(req, reply, { cap: null, stepUp: true });
    if (!g.pass) return reply;
    const actor = deps.identity.operator(g.actor);
    return deps.serial(async () => {
      if (deps.restore === undefined) return refuseRoute(reply, 'unavailable', { detail: NO_RESTORE });
      const a = deps.restore.confirm(actor, `restore-confirm-${deps.entropy.hex(16)}`, deps.clock.wall());
      if (!a.ok) return refuseRoute(reply, a.refusal, { detail: a.detail });
      if (!a.changed || a.owed.length === 0) return a;
      return { ...a, ...(await drainOwedStops(deps, a.owed)) };
    });
  });
}
